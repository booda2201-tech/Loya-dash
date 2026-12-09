import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { BatchExport, CardBatch } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';
import { TableCol } from '../../ui/table.component';

const MAX_PER_BATCH = 200;

@Component({
  selector: 'sx-batches-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'batches.title' | t" [subtitle]="'batches.subtitle' | t"></sx-head>

      <section class="card sx-panel">
        <div class="sx-panel-head"><h2>{{ 'batches.generate' | t }}</h2><span>{{ 'batches.max' | t: { n: max } }}</span></div>
        <form class="sx-form sx-form-grid is-3" (ngSubmit)="generate()" novalidate>
          <div class="sx-field">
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
        <ul class="sx-rules">
          <li>{{ 'batches.rule.export' | t }}</li>
          <li>{{ 'batches.rule.reexport' | t }}</li>
          <li>{{ 'batches.rule.immutable' | t }}</li>
        </ul>

        <div class="sx-banner tone-ok" *ngIf="created as batch" role="status">
          <sx-icon name="checkCircle"></sx-icon>
          <span>{{ 'batches.created' | t: { code: batch.code, n: batch.quantity } }}</span>
          <button type="button" class="btn btn-ghost" (click)="exportBatch(batch)"><sx-icon name="download"></sx-icon>{{ 'batches.export' | t }}</button>
        </div>
      </section>

      <div class="sx-section-head"><h2>{{ 'batches.previous' | t }}</h2></div>
      <div class="sx-filters">
        <label class="sx-search"><sx-icon name="search"></sx-icon><input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'batches.search' | t" /></label>
      </div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'code'"><code class="sx-code">{{ row.code }}</code></ng-container>
            <ng-container *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</ng-container>
            <ng-container *ngSwitchCase="'plan'">{{ row.plan | loc }}</ng-container>
            <ng-container *ngSwitchCase="'quantity'">{{ row.quantity | snum }}</ng-container>
            <ng-container *ngSwitchCase="'eligible'">{{ row.eligibleForPrint | snum }}</ng-container>
            <ng-container *ngSwitchCase="'created'">{{ row.createdAt | sdatetime }}</ng-container>
            <ng-container *ngSwitchCase="'by'">{{ row.createdBy }}</ng-container>
            <ng-container *ngSwitchCase="'exports'">{{ row.exports | snum }}</ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <button type="button" class="btn btn-ghost" (click)="exportBatch(row)">
              <sx-icon name="download"></sx-icon>{{ (row.exports ? 'batches.reexport' : 'batches.export') | t }}
            </button>
          </div>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class BatchesPageComponent implements OnInit {
  readonly list: PagedList<CardBatch>;
  readonly max = MAX_PER_BATCH;
  cols: TableCol[] = [];
  merchantOptions: PickOption[] = [];
  planOptions: PickOption[] = [];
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
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.batches(query), destroyRef, scope, { merchant: true });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'code', label: t('batches.code'), nowrap: true },
      { key: 'merchant', label: t('common.merchant'), hide: 'md' },
      { key: 'plan', label: t('common.plan') },
      { key: 'quantity', label: t('batches.quantity'), align: 'end' },
      { key: 'eligible', label: t('batches.eligible'), align: 'end', hide: 'md' },
      { key: 'created', label: t('common.created'), hide: 'lg' },
      { key: 'by', label: t('common.by'), hide: 'lg' },
      { key: 'exports', label: t('batches.exports'), align: 'end', hide: 'md' },
    ];
    this.lookups.load().subscribe(() => {
      this.merchantOptions = this.lookups.merchantOptions(false);
      if (this.scope.hasMerchant) {
        this.merchantId = this.scope.merchantId;
        this.onMerchant();
      }
    });
    this.list.start();
  }

  onMerchant(): void {
    this.planId = '';
    this.planOptions = this.lookups.planOptions(this.merchantId || 'none', false);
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
        run: () => this.api.generateBatch({ merchantId: this.merchantId, planId: this.planId, quantity: qty }),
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
    const reexport = batch.exports > 0;
    const result = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t(reexport ? 'batches.reexportTitle' : 'batches.exportTitle'),
      message: this.i18n.t(reexport ? 'batches.reexportMsg' : 'batches.exportMsg'),
      details: [
        { label: this.i18n.t('batches.code'), value: batch.code },
        { label: this.i18n.t('batches.eligible'), value: this.i18n.num(batch.eligibleForPrint) },
      ],
      reason: 'none',
      confirmLabel: this.i18n.t(reexport ? 'batches.reexport' : 'batches.export'),
      run: () => this.api.exportBatch(batch.id, reexport),
    });
    if (!result) {
      return;
    }
    this.download(result);
    this.toast.success(this.i18n.t('toast.batchExported', { n: result.rows }));
    this.list.reload();
  }

  private download(file: BatchExport): void {
    try {
      // The BOM keeps Excel from mangling the file; the content itself is exactly what the Backend sent.
      const blob = new Blob(['\ufeff', file.content], { type: 'text/csv;charset=utf-8' });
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
