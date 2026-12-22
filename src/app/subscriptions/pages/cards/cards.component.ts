import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { ActionDef, ActionId, SubActionRunner } from '../../core/actions';
import { MenuAction } from '../../ui/menu.component';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { BatchExport, CardStatus, InventoryCard, InventoryPlan, PhysicalCard } from '../../core/models';
import { exportFormats } from '../batches/batches.component';
import { ToastService } from '../../core/toast.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

const STATUSES: CardStatus[] = ['unassigned', 'active', 'expired', 'disabled', 'blocked', 'replaced', 'revoked'];

@Component({
  selector: 'sx-cards-page',
  template: `
    <div class="sx-page page-teal">
      <sx-head [title]="'cards.title' | t" [subtitle]="('cards.subtitle' | t) + ' ' + ('cards.secretNote' | t)" icon="card" [count]="list.total ? (list.total | snum) : ''"></sx-head>

      <div class="sx-toolbar card is-stacked"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'cards.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="setPlan($event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="stockOptions" [ngModel]="stockFilter" (ngModelChange)="setStock($event)" [placeholder]="'cards.stockFilter' | t"></app-pick></div>
      </div>
      <sx-filter-pills [options]="statusOptions" [value]="list.filters['status']" [count]="list.total ? (list.total | snum) : ''" [label]="'common.status' | t" (valueChange)="list.setFilter('status', $event)"></sx-filter-pills>
      </div>

      <div class="sx-split" [class.has-rail]="stock.length > 0">
      <section class="sx-sec is-rail" *ngIf="stock.length">
      <div class="sx-sec-head"><h2>{{ 'cards.stockSummary' | t }}</h2></div>
      <div class="sx-stock-tiles" [attr.aria-label]="'cards.stockSummary' | t">
        <article class="sx-stock-tile card" *ngFor="let plan of stock; trackBy: trackStock" [class.is-low]="plan.stockStatus === 'LowStock' || plan.hasPotentialShortage" [class.is-on]="list.filters['planId'] === plan.planId">
          <header>
            <b [attr.title]="plan.name | loc">{{ plan.name | loc }}</b>
            <span class="sx-stock-state">{{ ('cards.stock.' + (plan.stockStatus || 'InStock')) | t }}</span>
          </header>
          <div class="sx-stock-main">
            <strong class="sx-num">{{ plan.availableCards | snum }}</strong>
            <small>{{ 'cards.availableCount' | t }}</small>
            <span class="sx-stock-ratio sx-num" *ngIf="stockTotal(plan) > 0">{{ 'cards.availableRatio' | t: { n: availablePercent(plan) } }}</span>
          </div>
          <div class="sx-stock-meter" *ngIf="stockTotal(plan) > 0" role="progressbar" [attr.aria-valuenow]="availablePercent(plan)" aria-valuemin="0" aria-valuemax="100">
            <span class="sx-stock-meter-avail" [style.width.%]="availablePercent(plan)"></span>
            <span class="sx-stock-meter-used" [style.width.%]="100 - availablePercent(plan)"></span>
          </div>
          <dl class="sx-stock-facts">
            <div><dt>{{ 'cards.digitalAssigned' | t }}</dt><dd class="sx-num">{{ plan.assignedDigital | snum }}</dd></div>
            <div><dt>{{ 'cards.physicalAssigned' | t }}</dt><dd class="sx-num">{{ plan.assignedPhysical | snum }}</dd></div>
            <div>
              <dt>{{ 'cards.pendingDemand' | t }}</dt>
              <dd class="sx-num">{{ plan.pendingRequests | snum }}<small *ngIf="plan.pendingWithoutStock"> · {{ 'cards.pendingShort' | t }} {{ plan.pendingWithoutStock | snum }}</small></dd>
            </div>
            <div><dt>{{ 'plans.lowStock' | t }}</dt><dd class="sx-num">{{ plan.lowStockThreshold | snum }}</dd></div>
          </dl>
          <p class="sx-stock-warn" *ngIf="plan.hasPotentialShortage"><sx-icon name="alert"></sx-icon>{{ 'cards.shortage' | t }}</p>
          <button type="button" class="btn btn-ghost sx-stock-filter" [class.is-on]="list.filters['planId'] === plan.planId" (click)="filterPlan(plan.planId)">
            <sx-icon name="filter"></sx-icon>{{ (list.filters['planId'] === plan.planId ? 'cards.planFiltered' : 'cards.showPlan') | t }}
          </button>
        </article>
      </div>
      </section>

      <section class="sx-sec sx-deck">
        <div class="sx-sec-head">
          <div class="sx-fpills sx-deck-tabs" role="tablist">
            <button type="button" role="tab" class="sx-fpill" [class.is-on]="view === 'registry'" [attr.aria-selected]="view === 'registry'" (click)="view = 'registry'">{{ 'cards.registry' | t }}<em class="sx-num" *ngIf="list.total">{{ list.total | snum }}</em></button>
            <button type="button" role="tab" class="sx-fpill" [class.is-on]="view === 'inventory'" [attr.aria-selected]="view === 'inventory'" (click)="view = 'inventory'">{{ 'cards.inventoryCatalog' | t }}<em class="sx-num" *ngIf="inventory.total">{{ inventory.total | snum }}</em></button>
          </div>
          <div class="sx-sec-tools" *ngIf="view === 'registry' && selectedIds.length">
            <button type="button" class="btn" (click)="exportSelected()">{{ 'cards.exportSelected' | t }} ({{ selectedIds.length | snum }})</button>
          </div>
          <div class="sx-sec-tools sx-field is-inline" *ngIf="view === 'inventory'"><app-pick [options]="assignmentOptions" [ngModel]="inventory.filters['assignmentType']" (ngModelChange)="inventory.setFilter('assignmentType', $event)" [placeholder]="'cards.assignment.all' | t"></app-pick></div>
        </div>
      <!-- The real card, front and back. One template serves both the registry and the catalog. -->
      <ng-template #pcardTpl let-row let-inv="inv">
          <article class="sx-pcard" [class.is-forto]="isForto(row)" [class.is-flipped]="flipped.has(row.id)" [class.is-quiet]="isQuiet(row)" [class.is-picked]="selectedIds.includes(row.id)" (pointermove)="tilt($event)" (pointerleave)="untilt($event)">
            <div class="sx-pcard-stage" role="button" tabindex="0" [attr.aria-label]="row.cardNumber" (click)="open(row)" (keydown.enter)="open(row)">
              <div class="sx-pcard-body">
                <div class="sx-pcard-face is-front is-forto" *ngIf="isForto(row)">
                  <div class="sx-fp-brand">
                    <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                    <div class="sx-fp-title"><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></div>
                  </div>
                  <i class="sx-fp-chip" aria-hidden="true"></i>
                  <b class="sx-fp-plan">{{ (row.plan | loc) || '—' }}</b>
                  <svg class="sx-fp-nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7c2 3 2 7 0 10M11 5c3 4 3 10 0 14M15 3c4 5 4 13 0 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
                  <div class="sx-fp-member"><small>MEMBER</small><b>{{ row.customerName || ('cards.noCustomer' | t) }}</b></div>
                  <div class="sx-fp-no"><small>CARD NO.</small><code dir="ltr">{{ row.cardNumber }}</code></div>
                  <i class="sx-fp-strip" aria-hidden="true"></i>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-back is-forto" *ngIf="isForto(row)">
                  <div class="sx-fp-brand is-small">
                    <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                    <div class="sx-fp-title"><b>FORTO <em>PASS</em></b></div>
                  </div>
                  <div class="sx-pcard-id"><small>CARD NO.</small><code dir="ltr">{{ row.cardNumber }}</code></div>
                  <dl>
                    <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ row.customerName || ('cards.noCustomer' | t) }}</dd></div>
                    <div><dt>{{ 'cards.validity' | t }}</dt><dd class="sx-num">{{ row.activationDate || row.expirationDate ? ((row.activationDate | sdate) + ' – ' + (row.expirationDate | sdate)) : '—' }}</dd></div>
                    <div><dt>{{ 'cards.batch' | t }}</dt><dd dir="ltr">{{ row.batchCode || '—' }}</dd></div>
                  </dl>
                  <i class="sx-fp-strip" aria-hidden="true"></i>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-front" *ngIf="!isForto(row)">
                  <i class="sx-pcard-bar is-tl" aria-hidden="true"></i>
                  <i class="sx-pcard-bar is-br" aria-hidden="true"></i>
                  <img class="sx-pcard-ghost" src="assets/brand/loya-mark.png" alt="" aria-hidden="true" />
                  <span class="sx-pcard-days" *ngIf="cardDays(row) as d"><sx-icon name="calendar"></sx-icon><b class="sx-num">{{ d | snum }}</b><small>{{ 'cards.daysShort' | t }}</small></span>
                  <img class="sx-pcard-logo" src="assets/brand/loya-logo.png" alt="Loya" />
                  <b class="sx-pcard-plan">{{ (row.plan | loc) || '—' }}</b>
                  <span class="sx-pcard-pill">{{ 'cards.membership' | t }}</span>
                  <p class="sx-pcard-issued">{{ 'cards.issuedBy' | t }} <b>{{ row.merchant | loc }}</b></p>
                  <code class="sx-pcard-num" dir="ltr">{{ row.cardNumber }}</code>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-back" *ngIf="!isForto(row)">
                  <img class="sx-pcard-logo is-brand" src="assets/brand/loya-logo.png" alt="Loya" />
                  <div class="sx-pcard-id"><small>{{ 'common.cardNumber' | t }}</small><code dir="ltr">{{ row.cardNumber }}</code></div>
                  <dl>
                    <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ row.customerName || ('cards.noCustomer' | t) }}</dd></div>
                    <div><dt>{{ 'cards.validity' | t }}</dt><dd class="sx-num">{{ row.activationDate || row.expirationDate ? ((row.activationDate | sdate) + ' – ' + (row.expirationDate | sdate)) : '—' }}</dd></div>
                    <div><dt>{{ 'cards.batch' | t }}</dt><dd dir="ltr">{{ row.batchCode || '—' }}</dd></div>
                  </dl>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
              </div>
            </div>
            <footer class="sx-pcard-meta">
              <input *ngIf="!inv" type="checkbox" class="sx-pcard-pick" [checked]="selectedIds.includes(row.id)" [attr.aria-label]="'cards.selected' | t" (change)="toggleSelect(row.id)" />
              <div class="sx-pcard-who">
                <b [class.sx-muted]="!row.customerName">{{ row.customerName || ('cards.noCustomer' | t) }}</b>
                <sx-badge kind="card" [value]="row.status"></sx-badge>
              </div>
              <div class="sx-row-actions">
                <button type="button" class="btn btn-icon" [attr.title]="'cards.flip' | t" [attr.aria-label]="'cards.flip' | t" (click)="flip(row.id)"><sx-icon name="swap"></sx-icon></button>
                <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="open(row)"><sx-icon name="eye"></sx-icon></button>
                <sx-menu *ngIf="!inv" [actions]="row.flags | actions: 'card'" (pick)="run($event, row)"></sx-menu>
              </div>
            </footer>
          </article>
        </ng-template>

      <sx-table class="is-gallery is-pcards" *ngIf="view === 'registry'" [list]="list" [cols]="cols">
        <ng-template #card let-row><ng-container *ngTemplateOutlet="pcardTpl; context: { $implicit: row, inv: false }"></ng-container></ng-template>
      </sx-table>
      <sx-table class="is-gallery is-pcards" *ngIf="view === 'inventory'" [list]="inventory" [cols]="inventoryCols">
        <ng-template #card let-row><ng-container *ngTemplateOutlet="pcardTpl; context: { $implicit: asCard(row), inv: true }"></ng-container></ng-template>
      </sx-table>
      </section>
      </div>

      <sx-modal [open]="!!detail" [drawer]="true" [kicker]="'cards.title' | t" [title]="detail?.cardNumber || ''" size="md" (closed)="closeDetail()">
        <ng-container *ngIf="detail as card">
          <div class="sx-detail-head">
            <sx-badge kind="card" [value]="card.status"></sx-badge>
            <span>{{ card.merchant | loc }}</span>
          </div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ card.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ card.plan | loc }}</dd></div>
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ card.customerName || '—' }}</dd></div>
            <div><dt>{{ 'cards.assignment' | t }}</dt><dd>{{ card.assignment ? (('cards.assignment.' + card.assignment) | t) : '—' }}</dd></div>
            <div><dt>{{ 'cards.batch' | t }}</dt><dd>{{ card.batchCode }}</dd></div>
            <div><dt>{{ 'common.created' | t }}</dt><dd>{{ card.createdAt | sdate }}</dd></div>
            <div><dt>{{ 'cards.activation' | t }}</dt><dd>{{ card.activationDate | sdate }}</dd></div>
            <div><dt>{{ 'cards.expiration' | t }}</dt><dd>{{ card.expirationDate | sdate }}</dd></div>
          </dl>
          <a *ngIf="card.subscriptionId" class="sx-link" [routerLink]="['/subscriptions/subscriptions', card.subscriptionId]">{{ 'cards.openSubscription' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          <p class="sx-footnote"><sx-icon name="shield"></sx-icon><span>{{ 'cards.secretNote' | t }}</span></p>
        </ng-container>
        <div sx-footer>
          <ng-container *ngIf="detail as card">
            <button *ngFor="let action of card.flags | actions: 'card'" type="button" class="btn btn-ghost" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="run(action, card)">
              <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
            </button>
            <button *ngIf="card.status === 'unassigned'" type="button" class="btn btn-ghost" (click)="startReassign(card)">{{ 'cards.reassign' | t }}</button>
            <button type="button" class="btn btn-ghost" (click)="download(card)">{{ 'cards.export' | t }}</button>
          </ng-container>
          <button type="button" class="btn" (click)="closeDetail()">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>

      <sx-modal [open]="!!reassign" [title]="'cards.reassign' | t" (closed)="reassign = null">
        <div class="sx-field" *ngIf="reassign">
          <label>{{ 'common.plan' | t }}</label>
          <app-pick [options]="reassignPlans" [(ngModel)]="reassignPlan" [placeholder]="'common.choose' | t"></app-pick>
        </div>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="reassign = null">{{ 'common.cancel' | t }}</button>
          <button type="button" class="btn" [disabled]="!reassignPlan || reassignPlan === 'all'" (click)="confirmReassign()">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class CardsPageComponent implements OnInit {
  readonly list: PagedList<PhysicalCard>;
  /** Which of the two card tables is on screen. */
  view: 'registry' | 'inventory' = 'registry';
  /** Cards turned over to show their back. */
  readonly flipped = new Set<string>();
  readonly inventory: PagedList<InventoryCard>;
  cols: TableCol[] = [];
  inventoryCols: TableCol[] = [];
  assignmentOptions: PickOption[] = [];
  selectedIds: string[] = [];
  planOptions: PickOption[] = [];

  get reassignPlans(): PickOption[] {
    return this.planOptions.filter((option) => option.value !== 'all');
  }
  statusOptions: PickOption[] = [];
  stockOptions: PickOption[] = [];
  stock: InventoryPlan[] = [];
  stockFilter = 'all';
  detail: PhysicalCard | null = null;
  /** Row the drawer was opened from, kept lit in the table. */
  detailRow: PhysicalCard | null = null;
  reassign: PhysicalCard | null = null;
  reassignPlan = '';
  copiedCode = '';
  private copyTimer = 0;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly runner: SubActionRunner,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    private readonly toast: ToastService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.cards(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all' });
    this.inventory = new PagedList((query) => this.api.inventoryCards(query), destroyRef, scope, { merchant: true }, { assignmentType: 'all', planId: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      // A plan belongs to one merchant, so a merchant change drops the plan filter.
      if (this.list.filters['planId'] !== 'all') {
        this.list.setFilter('planId', 'all');
      }
      if (this.inventory.filters['planId'] !== 'all') {
        this.inventory.setFilter('planId', 'all');
      }
      this.buildPlans();
      this.loadStock();
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'pick', label: t('cards.selected'), nowrap: true },
      { key: 'number', label: t('common.cardNumber'), nowrap: true },
      { key: 'plan', label: t('common.plan') },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'assignment', label: t('cards.assignment'), hide: 'md' },
      { key: 'status', label: t('common.status') },
      { key: 'dates', label: t('cards.validity'), hide: 'lg' },
    ];
    this.inventoryCols = [
      { key: 'number', label: t('common.cardNumber'), nowrap: true },
      { key: 'plan', label: t('common.plan') },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'status', label: t('common.status') },
      { key: 'assignment', label: t('cards.assignment') },
      { key: 'created', label: t('common.created'), hide: 'md' },
    ];
    this.assignmentOptions = [
      { value: 'all', label: t('cards.assignment.all') },
      { value: 'unassigned', label: t('cards.assignment.unassigned') },
      { value: 'digital', label: t('cards.assignment.digital') },
      { value: 'physical', label: t('cards.assignment.physical') },
    ];
    this.statusOptions = [{ value: 'all', label: t('common.allStatuses') }, ...STATUSES.map((value) => ({ value, label: t(`status.card.${value}`) }))];
    this.stockOptions = [
      { value: 'all', label: t('cards.stock.all') },
      { value: 'InStock', label: t('cards.stock.InStock') },
      { value: 'LowStock', label: t('cards.stock.LowStock') },
    ];
    this.lookups.load().subscribe(() => this.buildPlans());
    this.loadStock();
    this.list.start();
    this.inventory.start();
  }

  toggleSelect(id: string): void {
    this.selectedIds = this.selectedIds.includes(id) ? this.selectedIds.filter((item) => item !== id) : [...this.selectedIds, id];
  }

  async exportSelected(): Promise<void> {
    if (!this.selectedIds.length) return;
    const formats = this.selectedIds.length === 1 ? exportFormats() : exportFormats().filter((item) => item.value !== 'png');
    const file = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t('cards.exportSelected'),
      details: [{ label: this.i18n.t('cards.selected'), value: this.i18n.num(this.selectedIds.length) }],
      reason: 'none',
      fields: [{ key: 'format', label: this.i18n.t('batches.format'), type: 'pick', options: formats, value: this.selectedIds.length === 1 ? 'png' : 'pdf', required: true }],
      confirmLabel: this.i18n.t('cards.exportSelected'),
      run: (values) => this.api.exportCards(this.selectedIds, values['format'] || 'pdf'),
    });
    if (!file) return;
    const blob = file.blob ?? new Blob([file.content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
    this.toast.success(this.i18n.t('toast.fileExported'));
  }

  closeDetail(): void {
    this.detail = null;
    this.detailRow = null;
  }

  open(row: PhysicalCard): void {
    this.detail = row;
    this.detailRow = row;
    this.api.card(row.cardNumber).subscribe({
      next: (full) => {
        if (this.detail?.cardNumber === row.cardNumber) this.detail = { ...full, assignment: full.assignment ?? row.assignment };
      },
      error: () => undefined,
    });
  }

  /** Narrows both the cards list and the inventory catalog to one plan; a second click clears it. */
  filterPlan(planId: string): void {
    this.setPlan(this.list.filters['planId'] === planId ? 'all' : planId);
  }

  setPlan(planId: string): void {
    this.list.setFilter('planId', planId);
    this.inventory.setFilter('planId', planId);
  }

  planName(planId: string): string {
    const plan = this.lookups.plansOf('all').find((item) => item.id === planId);
    return plan ? this.i18n.loc(plan.name) : '—';
  }

  trackStock(_: number, plan: InventoryPlan): string {
    return plan.planId;
  }

  stockTotal(plan: InventoryPlan): number {
    return (plan.availableCards ?? 0) + (plan.assignedDigital ?? 0) + (plan.assignedPhysical ?? 0);
  }

  availablePercent(plan: InventoryPlan): number {
    const total = this.stockTotal(plan);
    return total > 0 ? Math.round(((plan.availableCards ?? 0) / total) * 100) : 0;
  }

  copyCode(code: string, event: MouseEvent): void {
    event.stopPropagation();
    if (!code) return;
    const done = () => {
      this.copiedCode = code;
      window.clearTimeout(this.copyTimer);
      this.copyTimer = window.setTimeout(() => (this.copiedCode = ''), 1600);
      this.toast.success(this.i18n.t('cards.copied'));
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(done, done);
    } else {
      done();
    }
  }

  setStock(value: string): void {
    this.stockFilter = value;
    this.loadStock();
  }

  startReassign(card: PhysicalCard): void {
    this.reassign = card;
    this.reassignPlan = '';
    this.closeDetail();
  }

  confirmReassign(): void {
    const card = this.reassign;
    if (!card || !this.reassignPlan || this.reassignPlan === 'all') return;
    this.api.reassignCard(card.id, this.reassignPlan).subscribe({
      next: () => {
        this.reassign = null;
        this.toast.success(this.i18n.t('cards.reassigned'));
        this.list.reload();
        this.loadStock();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  async download(card: PhysicalCard): Promise<void> {
    const file = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t('cards.export'),
      details: [{ label: this.i18n.t('common.cardNumber'), value: card.cardNumber }],
      reason: 'none',
      fields: [{ key: 'format', label: this.i18n.t('batches.format'), type: 'pick', options: exportFormats(), value: 'png', required: true }],
      confirmLabel: this.i18n.t('cards.export'),
      run: (values) => this.api.exportCard(card.id, values['format'] || 'png'),
    });
    if (!file) return;
    const blob = file.blob ?? new Blob([file.content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
    this.toast.success(this.i18n.t('toast.fileExported'));
  }

  async run(action: MenuAction | ActionDef, card: PhysicalCard): Promise<void> {
    const changed = await this.runner.run(action.id as ActionId, {
      subscriptionId: card.subscriptionId,
      cardId: card.id,
      cardNumber: card.cardNumber,
      customerName: card.customerName ?? undefined,
      merchantId: card.merchantId,
    });
    if (changed) {
      this.closeDetail();
      this.list.reload();
    }
  }

  /** Forto cards wear the Forto Pass design; every other merchant gets the Loya card. */
  isForto(card: PhysicalCard): boolean {
    return /forto|فورتو/i.test(`${card.merchant?.ar ?? ''} ${card.merchant?.en ?? ''}`);
  }

  private readonly asCardCache = new WeakMap<InventoryCard, PhysicalCard>();

  /** A catalog entry drawn with the same card face as a registry card. */
  asCard(row: InventoryCard): PhysicalCard {
    let card = this.asCardCache.get(row);
    if (!card) {
      const plan = this.lookups.plansOf('all').find((item) => item.id === row.planId);
      const empty: PhysicalCard['flags'] = {} as PhysicalCard['flags'];
      card = {
        id: row.id,
        cardNumber: row.cardNumber,
        merchantId: row.merchantId,
        merchant: this.lookups.merchant(row.merchantId)?.name ?? { ar: '', en: '' },
        plan: plan?.name ?? null,
        customerName: row.customerName ?? null,
        customerId: null,
        subscriptionId: null,
        status: row.status,
        createdAt: row.createdAt,
        activationDate: null,
        expirationDate: null,
        batchCode: row.batchId ?? '',
        assignment: row.assignment,
        flags: empty,
      };
      this.asCardCache.set(row, card);
    }
    return card;
  }
  flip(id: string): void {
    if (!this.flipped.delete(id)) this.flipped.add(id);
  }

  /** Card tilts toward the pointer and the glare follows it. Pure presentation. */
  tilt(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    const stage = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.sx-pcard-stage');
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    stage.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
    stage.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`);
    stage.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    stage.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  }

  untilt(event: PointerEvent): void {
    const stage = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.sx-pcard-stage');
    stage?.style.removeProperty('--ry');
    stage?.style.removeProperty('--rx');
  }

  /** Validity length in days, when both dates are known. */
  cardDays(card: PhysicalCard): number | null {
    if (!card.activationDate || !card.expirationDate) return null;
    const days = Math.round((Date.parse(card.expirationDate) - Date.parse(card.activationDate)) / 86400000) + 1;
    return Number.isFinite(days) && days > 0 ? days : null;
  }

  /** Cards that can no longer be used are drawn in grey so live ones stand out. */
  isQuiet(card: PhysicalCard): boolean {
    return card.status === 'expired' || card.status === 'disabled' || card.status === 'blocked' || card.status === 'replaced' || card.status === 'revoked';
  }

  private buildPlans(): void {
    this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
  }

  private loadStock(): void {
    this.api.inventory({ page: 1, pageSize: 50, merchantId: this.scope.merchantId, stock: this.stockFilter }).subscribe({
      next: (rows) => (this.stock = rows),
      error: () => (this.stock = []),
    });
  }
}
