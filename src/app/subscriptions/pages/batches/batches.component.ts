import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { attemptKey, clearAttempt, isUnresolvedFailure, markUnresolved, unresolvedConflict } from '../../core/attempt-key';
import { BatchExport, CardBatch, PhysicalCard } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';
import { TableCol } from '../../ui/table.component';

const MAX_PER_BATCH = 200;

@Component({
  selector: 'sx-batches-page',
  template: `
    <div class="sx-page page-amber">
      <sx-head [title]="'batches.title' | t" [subtitle]="'batches.subtitle' | t" icon="batch"></sx-head>

      <section class="card sx-panel">
        <div class="sx-panel-head"><h2>{{ 'batches.generate' | t }}</h2><span>{{ 'batches.max' | t: { n: max } }}</span></div>
        <form class="sx-form sx-gen" (ngSubmit)="generate()" novalidate>
          <div class="sx-field" *ngIf="!scope.merchantLocked">
            <label>{{ 'common.merchant' | t }} *</label>
            <app-pick [options]="merchantOptions" [(ngModel)]="merchantId" name="merchant" (ngModelChange)="onMerchant()" [placeholder]="'common.choose' | t"></app-pick>
            <small class="sx-error" *ngIf="errors['merchant']">{{ errors['merchant'] }}</small>
          </div>
          <div class="sx-field">
            <label>{{ 'common.plan' | t }} *</label>
            <app-pick [options]="planOptions" [(ngModel)]="planId" name="plan" [disabled]="!merchantId" [placeholder]="'common.choose' | t"></app-pick>
            <small class="sx-error" *ngIf="errors['plan']">{{ errors['plan'] }}</small>
          </div>
          <div class="sx-field">
            <label for="b-qty">{{ 'batches.quantity' | t }} *</label>
            <input id="b-qty" class="sx-input" type="number" min="1" [max]="max" name="qty" [(ngModel)]="quantity" [disabled]="busy" />
            <small class="sx-error" *ngIf="errors['quantity']">{{ errors['quantity'] }}</small>
          </div>
          <div class="sx-form-actions">
            <button type="submit" class="btn" [disabled]="busy"><i class="sx-spinner" *ngIf="busy"></i><sx-icon *ngIf="!busy" name="batch"></sx-icon>{{ busy ? ('common.working' | t) : ('batches.generateBtn' | t) }}</button>
          </div>
        </form>
        <ul class="sx-rules is-chips">
          <li><sx-icon name="download"></sx-icon>{{ 'batches.rule.export' | t }}</li>
          <li><sx-icon name="renew"></sx-icon>{{ 'batches.rule.reexport' | t }}</li>
          <li><sx-icon name="lock"></sx-icon>{{ 'batches.rule.immutable' | t }}</li>
        </ul>

        <div class="sx-banner tone-ok" *ngIf="created as batch" role="status">
          <sx-icon name="checkCircle"></sx-icon>
          <span>{{ 'batches.created' | t: { code: batch.code, n: batch.quantity } }}</span>
          <button type="button" class="btn btn-ghost" (click)="exportBatch(batch)"><sx-icon name="download"></sx-icon>{{ 'batches.export' | t }}</button>
        </div>
      </section>

      <div class="sx-section-head"><h2>{{ 'batches.previous' | t }}<span class="sx-head-count" *ngIf="list.total">{{ list.total | snum }}</span></h2></div>
      <div class="sx-toolbar card">
        <div class="sx-filters">
          <label class="sx-search"><sx-icon name="search"></sx-icon><input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'batches.search' | t" /></label>
          <div class="sx-field is-inline"><app-pick [options]="filterPlans" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        </div>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <span *ngSwitchCase="'code'" dir="ltr">{{ row.code }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
            <span *ngSwitchCase="'quantity'">{{ row.quantity | snum }}</span>
            <span *ngSwitchCase="'eligible'">{{ row.eligibleForPrint | snum }}</span>
            <span *ngSwitchCase="'created'">{{ row.createdAt | sdatetime }}</span>
            <span *ngSwitchCase="'exports'">{{ row.exports | snum }}</span>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button type="button" class="btn btn-ghost" (click)="open(row)">{{ 'batches.details' | t }}</button>
          <button type="button" class="btn btn-ghost" (click)="exportBatch(row)"><sx-icon name="download"></sx-icon>{{ ((row.exports ?? 0) > 0 ? 'batches.reexport' : 'batches.export') | t }}</button>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="batch"></sx-icon></span>
              <div class="sx-rec-title"><b dir="ltr" class="sx-num">{{ row.code }}</b><small>{{ row.plan | loc }} · {{ row.merchant | loc }}</small></div>
              <span class="sx-chip sx-rec-end" *ngIf="(row.exports ?? 0) > 0" [attr.title]="'batches.exports' | t"><sx-icon name="download"></sx-icon>{{ row.exports | snum }}</span>
            </div>
            <div class="sx-rec-big"><strong>{{ row.quantity | snum }}</strong><span>{{ 'batches.quantity' | t }}</span></div>
            <div class="sx-rec-meter">
              <span class="sx-meter"><i [style.width.%]="row.quantity && row.eligibleForPrint != null ? (row.eligibleForPrint / row.quantity) * 100 : 0"></i></span>
              <div><span>{{ 'batches.eligible' | t }}</span><b dir="ltr">{{ row.eligibleForPrint | snum }} / {{ row.quantity | snum }}</b></div>
            </div>
            <footer class="sx-rec-foot is-stack">
              <span class="sx-rec-meta"><b>{{ row.createdAt | sdatetime }}</b><small>{{ row.createdBy }}</small></span>
              <button type="button" class="btn btn-ghost" (click)="open(row)">{{ 'batches.details' | t }}</button>
              <button type="button" class="btn btn-ghost" (click)="exportBatch(row)">
                <sx-icon name="download"></sx-icon>{{ ((row.exports ?? 0) > 0 ? 'batches.reexport' : 'batches.export') | t }}
              </button>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="detail?.code || ''" size="lg" (closed)="closeDetail()">
        <ng-container *ngIf="detail as batch">
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'batches.code' | t }}</dt><dd>{{ batch.code }}</dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ batch.plan | loc }}</dd></div>
            <div><dt>{{ 'batches.quantity' | t }}</dt><dd>{{ batch.quantity | snum }}</dd></div>
            <div><dt>{{ 'batches.eligible' | t }}</dt><dd>{{ batch.eligibleForPrint | snum }}</dd></div>
            <div><dt>{{ 'common.created' | t }}</dt><dd>{{ batch.createdAt | sdatetime }}</dd></div>
            <div><dt>{{ 'batches.exports' | t }}</dt><dd>{{ batch.exports | snum }}</dd></div>
          </dl>
          <h3 class="sx-section-title">{{ 'batches.cardsInside' | t }}</h3>
          <p class="sx-hint" *ngIf="cardsLoading">{{ 'common.loading' | t }}</p>
          <sx-state *ngIf="cardsError" [compact]="true" [code]="cardsError.code" [message]="cardsError.message"></sx-state>
          <div class="sx-scroll" *ngIf="!cardsLoading && batchCards.length">
            <table class="sx-table">
              <thead><tr><th>{{ 'common.cardNumber' | t }}</th><th>{{ 'common.status' | t }}</th><th>{{ 'cards.assignment' | t }}</th><th>{{ 'common.customer' | t }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let card of batchCards">
                  <td dir="ltr">{{ card.cardNumber }}</td>
                  <td><sx-badge kind="card" [value]="card.status"></sx-badge></td>
                  <td>{{ card.assignment ? (('cards.assignment.' + card.assignment) | t) : '—' }}</td>
                  <td>{{ card.customerName || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <sx-state *ngIf="!cardsLoading && !cardsError && !batchCards.length" [compact]="true" code="EMPTY"></sx-state>
        </ng-container>
        <div sx-footer>
          <button *ngIf="detail" type="button" class="btn btn-ghost" (click)="exportBatch(detail)">{{ 'batches.export' | t }}</button>
          <button type="button" class="btn" (click)="closeDetail()">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class BatchesPageComponent implements OnInit {
  readonly list: PagedList<CardBatch>;
  readonly max = MAX_PER_BATCH;
  cols: TableCol[] = [];
  merchantOptions: PickOption[] = [];
  planOptions: PickOption[] = [];
  filterPlans: PickOption[] = [];
  detail: CardBatch | null = null;
  batchCards: PhysicalCard[] = [];
  cardsLoading = false;
  cardsError: import('../../core/api').ApiError | null = null;
  merchantId = '';
  planId = '';
  quantity: number | null = 50;
  busy = false;
  errors: Record<string, string> = {};
  created: CardBatch | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.batches(query), destroyRef, scope, { merchant: true }, { planId: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'code', label: t('batches.code'), nowrap: true },
      { key: 'plan', label: t('common.plan') },
      { key: 'quantity', label: t('batches.quantity') },
      { key: 'eligible', label: t('batches.eligible'), hide: 'md' },
      { key: 'created', label: t('common.created'), hide: 'lg' },
      { key: 'exports', label: t('batches.exports'), hide: 'md' },
    ];
    this.lookups.load().subscribe(() => {
      this.merchantOptions = this.lookups.merchantOptions(false);
      this.filterPlans = this.lookups.planOptions(this.scope.merchantId, true);
      if (this.scope.hasMerchant) {
        this.merchantId = this.scope.merchantId;
        this.onMerchant();
      }
    });
    this.list.start();
  }

  open(row: CardBatch): void {
    this.detail = row;
    this.cardsLoading = true;
    this.cardsError = null;
    this.batchCards = [];
    this.api.batch(row.id).subscribe({
      next: (batch) => {
        if (this.detail?.id === row.id) this.detail = batch;
      },
      error: (error: unknown) => {
        this.cardsError = asApiError(error);
      },
    });
    this.api.batchCards(row.id).subscribe({
      next: (cards) => {
        this.batchCards = cards;
        this.cardsLoading = false;
      },
      error: (error: unknown) => {
        this.cardsLoading = false;
        this.cardsError = asApiError(error);
      },
    });
  }

  closeDetail(): void {
    this.detail = null;
    this.batchCards = [];
    this.cardsError = null;
  }

  onMerchant(): void {
    this.planId = '';
    this.planOptions = this.lookups
      .plansOf(this.merchantId || 'none')
      .filter((plan) => plan.active !== false)
      .map((plan) => ({ value: plan.id, label: this.i18n.loc(plan.name) }));
  }

  generate(): void {
    if (this.busy) {
      return;
    }
    const required = this.i18n.t('validation.required');
    const errors: Record<string, string> = {};
    if (!this.merchantId) {
      errors['merchant'] = this.i18n.t('validation.merchantContext');
    }
    if (!this.planId) {
      errors['plan'] = required;
    }
    const qty = Number(this.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_PER_BATCH) {
      errors['quantity'] = this.i18n.t('batches.quantityError', { n: MAX_PER_BATCH });
    }
    this.errors = errors;
    if (Object.keys(errors).length) {
      return;
    }
    const merchant = this.lookups.merchant(this.merchantId);
    const plan = this.lookups.data.plans.find((item) => item.id === this.planId);
    const identity = `batch:${this.merchantId}:${this.planId}:${qty}`;
    if (unresolvedConflict(`batch:${this.merchantId}:${this.planId}:`, identity)) {
      this.toast.error(this.i18n.t('ops.unresolvedConflict'));
      return;
    }
    const key = attemptKey(identity);
    this.busy = true;
    void this.dialog
      .confirm<CardBatch>({
        title: this.i18n.t('batches.confirmTitle'),
        message: this.i18n.t('batches.confirmMsg'),
        details: [
          { label: this.i18n.t('common.merchant'), value: this.i18n.loc(merchant?.name) },
          { label: this.i18n.t('common.plan'), value: this.i18n.loc(plan?.name) },
          { label: this.i18n.t('batches.quantity'), value: this.i18n.num(qty) },
        ],
        reason: 'none',
        confirmLabel: this.i18n.t('batches.generateBtn'),
        run: () => this.api.generateBatch({ merchantId: this.merchantId, planId: this.planId, quantity: qty, idempotencyKey: key }).pipe(
          tap(() => clearAttempt(identity)),
          catchError((error: unknown) => {
            if (isUnresolvedFailure(error)) markUnresolved(identity);
            return throwError(() => error);
          }),
        ),
      })
      .then((batch) => {
        this.busy = false;
        if (batch) {
          this.created = batch;
          this.toast.success(this.i18n.t('toast.batchGenerated'));
          this.list.reload();
        }
      });
  }

  async exportBatch(batch: CardBatch): Promise<void> {
    const reexport = (batch.exports ?? 0) > 0;
    const result = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t(reexport ? 'batches.reexportTitle' : 'batches.exportTitle'),
      message: this.i18n.t(reexport ? 'batches.reexportMsg' : 'batches.exportMsg'),
      details: [
        { label: this.i18n.t('batches.code'), value: batch.code },
        { label: this.i18n.t('batches.eligible'), value: this.i18n.num(batch.eligibleForPrint) },
      ],
      reason: 'none',
      fields: [{ key: 'format', label: this.i18n.t('batches.format'), type: 'pick', options: exportFormats(), value: 'csv', required: true }],
      confirmLabel: this.i18n.t(reexport ? 'batches.reexport' : 'batches.export'),
      run: (values) => this.api.exportBatch(batch.id, values['format'] || 'csv'),
    });
    if (!result) {
      return;
    }
    this.download(result);
    this.toast.success(result.rows ? this.i18n.t('toast.batchExported', { n: result.rows }) : this.i18n.t('toast.fileExported'));
    this.list.reload();
  }

  private download(file: BatchExport): void {
    try {
      // The BOM keeps Excel from mangling the file; the content itself is exactly what the Backend sent.
      const blob = file.blob ?? new Blob(['\ufeff', file.content], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      this.toast.error(asApiError(error).message || this.i18n.t('error.generic'));
    }
  }
}

export function exportFormats(): PickOption[] {
  return [
    { value: 'csv', label: 'CSV' },
    { value: 'xlsx', label: 'Excel' },
    { value: 'pdf', label: 'PDF' },
    { value: 'png', label: 'PNG' },
    { value: 'zip', label: 'ZIP' },
  ];
}
