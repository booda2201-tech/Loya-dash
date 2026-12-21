import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { SubLookupsService } from '../../core/lookups.service';
import { categoryOptions, loadAllCategories } from '../../core/marketing';
import { BENEFIT_TYPES, ListQuery, Loc, ReportCell, ReportColumn, ReportResult, ReportType, USAGE_LIMIT_TYPES } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';

const GROUPS: { key: string; items: { type: ReportType | 'audit'; icon: string; link: string[] }[] }[] = [
  { key: 'subscriptions', items: [{ type: 'subscriptions', icon: 'subscriptions', link: ['/subscriptions/reports', 'subscriptions'] }] },
  { key: 'payments', items: [{ type: 'payments', icon: 'payments', link: ['/subscriptions/reports', 'payments'] }] },
  {
    key: 'cards',
    items: [
      { type: 'cardInventory', icon: 'inbox', link: ['/subscriptions/reports', 'cardInventory'] },
      { type: 'cardAllocation', icon: 'card', link: ['/subscriptions/reports', 'cardAllocation'] },
    ],
  },
  { key: 'redemptions', items: [{ type: 'redemptions', icon: 'redeem', link: ['/subscriptions/reports', 'redemptions'] }] },
  { key: 'benefit', items: [{ type: 'benefitUsage', icon: 'gift', link: ['/subscriptions/reports', 'benefitUsage'] }] },
  { key: 'offers', items: [{ type: 'offerVersionUsage', icon: 'tag', link: ['/subscriptions/reports', 'offerVersionUsage'] }] },
  { key: 'shared', items: [{ type: 'sharedUsage', icon: 'gift', link: ['/subscriptions/reports', 'sharedUsage'] }] },
  { key: 'operations', items: [{ type: 'operations', icon: 'cashier', link: ['/subscriptions/reports', 'operations'] }] },
  { key: 'audit', items: [{ type: 'audit', icon: 'audit', link: ['/subscriptions/audit'] }] },
  { key: 'integrations', items: [{ type: 'integrations', icon: 'spark', link: ['/subscriptions/reports', 'integrations'] }] },
];

const REPORT_TYPES: ReportType[] = [
  'subscriptions',
  'payments',
  'cardInventory',
  'cardAllocation',
  'redemptions',
  'benefitUsage',
  'offerVersionUsage',
  'sharedUsage',
  'operations',
  'integrations',
];

const SORTS: Partial<Record<ReportType, string[]>> = {
  subscriptions: ['id', 'startsAt', 'endsAt'],
  payments: ['paidat', 'amount', 'id'],
  redemptions: ['redeemedat', 'redeemedon', 'id', 'offerid', 'offerversionid'],
  benefitUsage: ['total', 'active', 'periodbenefitid'],
  cardAllocation: ['id', 'createdAt', 'status', 'cardNumber'],
  offerVersionUsage: ['offerid', 'successful', 'cancelled', 'quantity'],
};

const BENEFIT_CODES: Record<string, string> = {
  percentageDiscount: '1',
  fixedDiscount: '2',
  freeQuantity: '3',
  specialPrice: '4',
};

const LIMIT_CODES: Record<string, string> = {
  unlimited: '1',
  daily: '2',
  weekly: '3',
  monthly: '4',
  perSubscription: '5',
};

const CARD_STATUS_CODES = [
  ['1', 'unassigned'],
  ['2', 'active'],
  ['3', 'expired'],
  ['4', 'disabled'],
  ['5', 'blocked'],
  ['6', 'replaced'],
  ['7', 'revoked'],
] as const;

const SUBSCRIPTION_STATUSES = [
  ['1', 'status.subscription.pendingPayment'],
  ['2', 'status.subscription.active'],
  ['3', 'status.subscription.expired'],
  ['4', 'status.subscription.cancelled'],
  ['5', 'status.subscription.terminated'],
] as const;

@Component({
  selector: 'sx-reports-page',
  template: `
    <div class="sx-page sx-report-layout">
      <sx-head [title]="'reports.title' | t" [subtitle]="'reports.subtitle' | t"></sx-head>

      <nav class="sx-report-nav" aria-label="reports">
        <div class="sx-report-group" *ngFor="let group of groups">
          <small>{{ 'reports.group.' + group.key | t }}</small>
          <div class="sx-report-tiles">
            <a *ngFor="let r of group.items" [routerLink]="r.link" class="sx-report-tile" [class.on]="r.type === type">
              <sx-icon [name]="r.icon"></sx-icon>
              <span>{{ (r.type === 'audit' ? 'audit.title' : 'reports.' + r.type) | t }}</span>
            </a>
          </div>
        </div>
      </nav>

      <div class="sx-report-main">
      <sx-scope [branch]="scopeBranch" [dates]="scopeDates"></sx-scope>
      <p class="sx-context-note" *ngIf="scopeNote">{{ scopeNote | t }}</p>
      <div class="sx-filters">
        <div class="sx-field is-inline" *ngIf="shows('plan')">
          <app-pick [options]="planOptions" [ngModel]="planId" (ngModelChange)="setPlan($event)" [placeholder]="'common.plan' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('cashier')">
          <app-pick [options]="cashierOptions" [ngModel]="cashierId" (ngModelChange)="setCashier($event)" [placeholder]="'reports.cashier' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('status')">
          <app-pick [options]="statusOptions" [ngModel]="status" (ngModelChange)="setStatus($event)" [placeholder]="'common.status' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('cardStatus')">
          <app-pick [options]="cardStatusOptions" [ngModel]="cardStatus" (ngModelChange)="setCardStatus($event)" [placeholder]="'reports.cardStatus' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('stock')">
          <app-pick [options]="stockOptions" [ngModel]="stock" (ngModelChange)="setStock($event)" [placeholder]="'reports.cardInventory' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('benefit')">
          <app-pick [options]="benefitOptions" [ngModel]="benefitType" (ngModelChange)="setBenefit($event)" [placeholder]="'benefit.type' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('limit')">
          <app-pick [options]="limitOptions" [ngModel]="usageLimitType" (ngModelChange)="setLimit($event)" [placeholder]="'reports.usageLimitType' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('source')">
          <app-pick [options]="sourceOptions" [ngModel]="sourceType" (ngModelChange)="setSource($event)" [placeholder]="'reports.sourceType' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('cancelled')">
          <app-pick [options]="cancelledOptions" [ngModel]="cancelled" (ngModelChange)="setCancelled($event)" [placeholder]="'reports.cancelled' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('category')">
          <app-pick [options]="categoryFilterOptions" [ngModel]="categoryId" (ngModelChange)="setCategory($event)" [placeholder]="'reports.category' | t"></app-pick>
        </div>
        <label class="sx-search" *ngIf="shows('customer')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="customerId" (ngModelChange)="onTyped()" [placeholder]="'reports.customer' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('offer')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="offerId" (ngModelChange)="onTyped()" [placeholder]="'reports.offerId' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('offerVersion')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="offerVersionId" (ngModelChange)="onTyped()" [placeholder]="'reports.offerVersionId' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('sourcePlanBenefit')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="sourcePlanBenefitId" (ngModelChange)="onTyped()" [placeholder]="'reports.sourcePlanBenefitId' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('periodBenefit')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="periodBenefitId" (ngModelChange)="onTyped()" [placeholder]="'reports.periodBenefitId' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('batch')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="batchId" (ngModelChange)="onTyped()" [placeholder]="'reports.batch' | t" />
        </label>
        <label class="sx-search" *ngIf="shows('expiring')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="expiringWithinDays" (ngModelChange)="onTyped()" [placeholder]="'reports.expiringWithinDays' | t" />
        </label>
        <div class="sx-field is-inline" *ngIf="shows('sort')">
          <app-pick [options]="sortOptions" [ngModel]="sort" (ngModelChange)="setSort($event)" [placeholder]="'reports.sort' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('sort') && sort !== 'all'">
          <app-pick [options]="directionOptions" [ngModel]="direction" (ngModelChange)="setDirection($event)" [placeholder]="'reports.direction' | t"></app-pick>
        </div>
        <button type="button" class="btn btn-ghost" (click)="resetFilters()">{{ 'reports.reset' | t }}</button>
      </div>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as report">
        <div class="sx-banner tone-info" *ngIf="report.note || report.noteKey"><sx-icon name="info"></sx-icon><span><ng-container *ngIf="report.noteKey">{{ report.noteKey | t }} </ng-container>{{ report.note }}</span></div>
        <section class="sx-kpis sx-kpis-fit" *ngIf="report.summary.length" [class.is-busy]="loader.loading">
          <sx-stat *ngFor="let s of report.summary" [label]="s.label | loc" [value]="summaryValue(s)" icon="reports"></sx-stat>
        </section>

        <ng-container *ngIf="report.rows.length || report.title || report.sections?.length; else emptyAll">
          <article class="card sx-panel" *ngIf="report.rows.length || report.title" [class.is-busy]="loader.loading">
            <header class="sx-panel-head" *ngIf="report.title"><h3 class="sx-section-title">{{ report.title | loc }}</h3></header>
            <div class="sx-scroll" *ngIf="report.rows.length; else emptyTable">
              <table class="sx-table">
                <thead><tr><th *ngFor="let c of report.columns" [class.align-end]="isNumeric(c)">{{ c.label | loc }}</th></tr></thead>
                <tbody>
                  <tr *ngFor="let row of report.rows">
                    <td *ngFor="let c of report.columns" [class.align-end]="isNumeric(c)">
                      <a *ngIf="c.key === 'history' && row['offerId']; else plain" [routerLink]="['/subscriptions/offers']" [queryParams]="{ offerId: row['offerId'] }">{{ 'reports.history' | t }}</a>
                      <ng-template #plain>{{ cell(row, c) }}</ng-template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ng-template #emptyTable><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
          </article>

          <article class="card sx-panel" *ngFor="let section of report.sections" [class.is-busy]="loader.loading">
            <header class="sx-panel-head"><h3 class="sx-section-title">{{ section.title | loc }}</h3></header>
            <p class="sx-muted" *ngIf="section.note">{{ section.note | loc }}</p>
            <div class="sx-scroll" *ngIf="section.rows.length; else emptySection">
              <table class="sx-table">
                <thead><tr><th *ngFor="let c of section.columns" [class.align-end]="isNumeric(c)">{{ c.label | loc }}</th></tr></thead>
                <tbody>
                  <tr *ngFor="let row of section.rows">
                    <td *ngFor="let c of section.columns" [class.align-end]="isNumeric(c)">
                      <a *ngIf="c.key === 'history' && row['offerId']; else plainSection" [routerLink]="['/subscriptions/offers']" [queryParams]="{ offerId: row['offerId'] }">{{ 'reports.history' | t }}</a>
                      <ng-template #plainSection>{{ cell(row, c) }}</ng-template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ng-template #emptySection><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
          </article>
        </ng-container>
        <ng-template #emptyAll><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>

        <footer class="sx-pager" *ngIf="paged">
          <span class="sx-pager-info">{{ pagerText }}</span>
          <nav class="sx-pager-nav" [attr.aria-label]="'pager.nav' | t">
            <button type="button" class="btn btn-ghost" (click)="go(-1)" [disabled]="page <= 1">{{ 'pager.prev' | t }}</button>
            <span class="sx-pager-page">{{ 'pager.page' | t: { page: page, pages: pages } }}</span>
            <button type="button" class="btn btn-ghost" (click)="go(1)" [disabled]="page >= pages">{{ 'pager.next' | t }}</button>
          </nav>
        </footer>
      </ng-container>
      </div>
    </div>
  `,
})
export class ReportsPageComponent implements OnInit {
  readonly groups = GROUPS;
  readonly loader = new Loader<ReportResult>();
  readonly pageSize = 50;
  type: ReportType = 'subscriptions';
  planId = 'all';
  cashierId = 'all';
  status = 'all';
  cardStatus = 'all';
  stock = 'all';
  benefitType = 'all';
  usageLimitType = 'all';
  sourceType = 'all';
  cancelled = 'all';
  categoryId = 'all';
  customerId = '';
  offerId = '';
  offerVersionId = '';
  sourcePlanBenefitId = '';
  periodBenefitId = '';
  batchId = '';
  expiringWithinDays = '';
  sort = 'all';
  direction = 'desc';
  page = 1;
  categoryFilterOptions: PickOption[] = [];

  private readonly typing = new Subject<void>();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly scope: SubScopeService,
    private readonly lookups: SubLookupsService,
    readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.page = 1;
      this.refreshCategories();
      this.load();
    });
    this.typing.pipe(debounceTime(320), takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.page = 1;
      this.load();
    });
    destroyRef.onDestroy(() => this.loader.destroy());
  }

  ngOnInit(): void {
    this.lookups.load().subscribe();
    this.refreshCategories();
    this.route.paramMap.subscribe((params) => {
      this.type = this.resolve(params.get('type'));
      if (!SORTS[this.type]?.includes(this.sort)) this.sort = 'all';
      this.page = 1;
      this.loader.clear();
      this.load();
    });
  }

  get planOptions(): PickOption[] {
    return this.lookups.planOptions(this.scope.merchantId, true);
  }

  get cashierOptions(): PickOption[] {
    return this.lookups.staffOptions(this.scope.merchantId, true);
  }

  get statusOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      ...SUBSCRIPTION_STATUSES.map(([value, key]) => ({ value, label: this.i18n.t(key) })),
    ];
  }

  get cardStatusOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      ...CARD_STATUS_CODES.map(([value, status]) => ({ value, label: this.i18n.t(`status.card.${status}`) })),
    ];
  }

  get stockOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      { value: 'InStock', label: this.i18n.t('cards.stock.InStock') },
      { value: 'LowStock', label: this.i18n.t('cards.stock.LowStock') },
    ];
  }

  get benefitOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('reports.allBenefits') },
      ...BENEFIT_TYPES.map((type) => ({ value: BENEFIT_CODES[type], label: this.i18n.t(`benefit.type.${type}`) })),
    ];
  }

  get limitOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      ...USAGE_LIMIT_TYPES.map((type) => ({ value: LIMIT_CODES[type], label: this.i18n.t(`benefit.limitType.${type}`) })),
    ];
  }

  get sourceOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      { value: 'Guaranteed', label: this.i18n.t('redemptions.source') + ' · Guaranteed' },
      { value: 'DynamicOffer', label: 'DynamicOffer' },
      { value: 'Legacy', label: 'Legacy' },
    ];
  }

  get cancelledOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      { value: 'true', label: this.i18n.t('reports.cancelled.yes') },
      { value: 'false', label: this.i18n.t('reports.cancelled.no') },
    ];
  }

  get sortOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('reports.sort.default') },
      ...(SORTS[this.type] ?? []).map((value) => ({ value, label: this.i18n.t(`reports.sort.${value}`) })),
    ];
  }

  get directionOptions(): PickOption[] {
    return [
      { value: 'asc', label: this.i18n.t('reports.direction.asc') },
      { value: 'desc', label: this.i18n.t('reports.direction.desc') },
    ];
  }

  get scopeBranch(): boolean {
    return this.type !== 'cardAllocation' && this.type !== 'cardInventory' && this.type !== 'integrations';
  }

  get scopeDates(): boolean {
    return this.type !== 'cardInventory';
  }

  get scopeNote(): string {
    if (this.type === 'cardAllocation') return 'reports.note.cardsScope';
    if (this.type === 'integrations') return 'reports.note.integrationsScope';
    if (this.type === 'cardInventory') return 'reports.note.inventoryScope';
    return '';
  }

  get pages(): number {
    const total = this.loader.data?.total;
    if (total === null || total === undefined) return 1;
    const size = this.loader.data?.pageSize || this.pageSize;
    return Math.max(1, Math.ceil(total / size));
  }

  get paged(): boolean {
    if (this.type === 'integrations' || this.type === 'cardInventory' || this.type === 'sharedUsage') return false;
    const total = this.loader.data?.total;
    const size = this.loader.data?.pageSize || this.pageSize;
    return total !== null && total !== undefined && total > size;
  }

  get pagerText(): string {
    const total = this.loader.data?.total;
    if (total === null || total === undefined) return this.i18n.t('reports.totalUnknown');
    const size = this.loader.data?.pageSize || this.pageSize;
    const from = total ? (this.page - 1) * size + 1 : 0;
    const to = Math.min(total, this.page * size);
    return this.i18n.t('pager.showing', { from: this.i18n.num(from), to: this.i18n.num(to), total: this.i18n.num(total) });
  }

  summaryValue(item: { value: number | string; kind: 'number' | 'money' }): string {
    if (typeof item.value !== 'number') return item.value;
    return item.kind === 'money' ? this.i18n.money(item.value) : this.i18n.num(item.value);
  }

  shows(filter: 'plan' | 'cashier' | 'status' | 'cardStatus' | 'stock' | 'benefit' | 'limit' | 'source' | 'cancelled' | 'category' | 'customer' | 'offer' | 'offerVersion' | 'sourcePlanBenefit' | 'periodBenefit' | 'batch' | 'expiring' | 'sort'): boolean {
    if (filter === 'plan') {
      return this.type === 'subscriptions' || this.type === 'payments' || this.type === 'cardInventory' || this.type === 'cardAllocation' || this.type === 'redemptions' || this.type === 'benefitUsage' || this.type === 'sharedUsage' || this.type === 'offerVersionUsage' || this.type === 'integrations';
    }
    if (filter === 'cashier') return this.type === 'subscriptions' || this.type === 'operations';
    if (filter === 'status') return this.type === 'subscriptions' || this.type === 'benefitUsage' || this.type === 'sharedUsage';
    if (filter === 'cardStatus' || filter === 'batch') return this.type === 'cardAllocation';
    if (filter === 'stock') return this.type === 'cardInventory';
    if (filter === 'benefit' || filter === 'limit') return this.type === 'benefitUsage' || this.type === 'sharedUsage';
    if (filter === 'source' || filter === 'offer') return this.type === 'redemptions' || (filter === 'offer' && this.type === 'offerVersionUsage');
    if (filter === 'sourcePlanBenefit' || filter === 'periodBenefit') return this.type === 'redemptions' || this.type === 'benefitUsage' || this.type === 'sharedUsage';
    if (filter === 'cancelled') return this.type === 'redemptions' || this.type === 'offerVersionUsage';
    if (filter === 'category') return this.type === 'redemptions' || this.type === 'benefitUsage' || this.type === 'sharedUsage' || this.type === 'offerVersionUsage';
    if (filter === 'customer') return this.type === 'subscriptions' || this.type === 'payments' || this.type === 'redemptions' || this.type === 'benefitUsage' || this.type === 'sharedUsage' || this.type === 'offerVersionUsage';
    if (filter === 'offerVersion') return this.type === 'redemptions' || this.type === 'offerVersionUsage';
    if (filter === 'expiring') return this.type === 'subscriptions';
    return (SORTS[this.type]?.length ?? 0) > 0;
  }

  setPlan(value: string): void { this.planId = value; this.reloadFromStart(); }
  setCashier(value: string): void { this.cashierId = value; this.reloadFromStart(); }
  setStatus(value: string): void { this.status = value; this.reloadFromStart(); }
  setCardStatus(value: string): void { this.cardStatus = value; this.reloadFromStart(); }
  setStock(value: string): void { this.stock = value; this.reloadFromStart(); }
  setBenefit(value: string): void { this.benefitType = value; this.reloadFromStart(); }
  setLimit(value: string): void { this.usageLimitType = value; this.reloadFromStart(); }
  setSource(value: string): void { this.sourceType = value; this.reloadFromStart(); }
  setCancelled(value: string): void { this.cancelled = value; this.reloadFromStart(); }
  setCategory(value: string): void { this.categoryId = value; this.reloadFromStart(); }
  setSort(value: string): void { this.sort = value; this.reloadFromStart(); }
  setDirection(value: string): void { this.direction = value; this.reloadFromStart(); }
  onTyped(): void { this.typing.next(); }

  resetFilters(): void {
    this.planId = 'all';
    this.cashierId = 'all';
    this.status = 'all';
    this.cardStatus = 'all';
    this.stock = 'all';
    this.benefitType = 'all';
    this.usageLimitType = 'all';
    this.sourceType = 'all';
    this.cancelled = 'all';
    this.categoryId = 'all';
    this.customerId = '';
    this.offerId = '';
    this.offerVersionId = '';
    this.sourcePlanBenefitId = '';
    this.periodBenefitId = '';
    this.batchId = '';
    this.expiringWithinDays = '';
    this.sort = 'all';
    this.direction = 'desc';
    this.reloadFromStart();
  }

  go(step: number): void {
    const next = this.page + step;
    if (next < 1 || next > this.pages) return;
    this.page = next;
    this.load();
  }

  load(): void {
    const scoped = this.scope.query();
    const query: ListQuery = { page: this.page, pageSize: this.pageSize };
    if (scoped.merchantId) query.merchantId = scoped.merchantId;
    if (this.scopeBranch && scoped.branchId) query.branchId = scoped.branchId;
    if (this.scopeDates && scoped.from) query.from = scoped.from;
    if (this.scopeDates && scoped.to) query.to = scoped.to;
    if (this.shows('plan') && this.planId !== 'all') query['planId'] = this.planId;
    if (this.shows('cashier') && this.cashierId !== 'all') query['cashierId'] = this.cashierId;
    if (this.shows('status') && this.status !== 'all') query['subscriptionStatus'] = this.status;
    if (this.shows('cardStatus') && this.cardStatus !== 'all') query['cardStatus'] = this.cardStatus;
    if (this.shows('stock') && this.stock !== 'all') query['stock'] = this.stock;
    if (this.shows('benefit') && this.benefitType !== 'all') query['benefitType'] = this.benefitType;
    if (this.shows('limit') && this.usageLimitType !== 'all') query['usageLimitType'] = this.usageLimitType;
    if (this.shows('source') && this.sourceType !== 'all') query['sourceType'] = this.sourceType;
    if (this.shows('cancelled') && this.cancelled !== 'all') query['cancelled'] = this.cancelled;
    if (this.shows('category') && this.categoryId !== 'all') query['categoryId'] = this.categoryId;
    if (this.shows('customer') && this.customerId.trim()) query['customerId'] = this.customerId.trim();
    if (this.shows('offer') && this.offerId.trim()) query['offerId'] = this.offerId.trim();
    if (this.shows('offerVersion') && this.offerVersionId.trim()) query['offerVersionId'] = this.offerVersionId.trim();
    if (this.shows('sourcePlanBenefit') && this.sourcePlanBenefitId.trim()) query['sourcePlanBenefitId'] = this.sourcePlanBenefitId.trim();
    if (this.shows('periodBenefit') && this.periodBenefitId.trim()) query['periodBenefitId'] = this.periodBenefitId.trim();
    if (this.shows('batch') && this.batchId.trim()) query['batchId'] = this.batchId.trim();
    if (this.shows('expiring') && this.expiringWithinDays.trim()) query['expiringWithinDays'] = this.expiringWithinDays.trim();
    if (this.shows('sort') && this.sort !== 'all') {
      query['sort'] = this.sort;
      if (this.direction === 'asc' || this.direction === 'desc') query['sortDirection'] = this.direction;
    }
    this.loader.run(this.api.report(this.type, query));
  }

  isNumeric(column: ReportColumn): boolean {
    return column.kind === 'number' || column.kind === 'money';
  }

  cell(row: Record<string, ReportCell>, column: ReportColumn): string {
    const named = this.named(row, column.key);
    if (named) return named;
    return this.format(row[column.key], column.kind);
  }

  private reloadFromStart(): void {
    this.page = 1;
    this.load();
  }

  private refreshCategories(): void {
    const merchantId = this.scope.merchantId !== 'all' ? this.scope.merchantId : undefined;
    loadAllCategories(this.api, merchantId).subscribe({
      next: (rows) => (this.categoryFilterOptions = categoryOptions(this.i18n, rows, true)),
      error: () => (this.categoryFilterOptions = categoryOptions(this.i18n, [], true)),
    });
  }

  private resolve(value: string | null): ReportType {
    if (value === 'sales' || value === 'revenue') return 'payments';
    if (value === 'renewals' || value === 'branchPerformance' || value === 'cashierPerformance') return 'operations';
    return REPORT_TYPES.includes(value as ReportType) ? (value as ReportType) : 'subscriptions';
  }

  private named(row: Record<string, ReportCell>, key: string): string | null {
    if (key === 'name' && row['unspecified'] === 1) return this.i18n.t('reports.unspecifiedBranch');
    if (key === 'name' || key === 'branch' || key === 'branchId') {
      const branchId = String(row['branchId'] ?? '');
      const current = row[key];
      if (branchId && (current === undefined || current === null || current === '' || String(current) === branchId)) {
        const branch = this.lookups.data.branches.find((item) => item.id === branchId);
        if (branch) return this.i18n.loc(branch.name);
      }
    }
    if (key === 'name' && this.type === 'operations') {
      const cashierId = String(row['cashierId'] ?? '');
      const staff = this.lookups.data.staff.find((item) => item.id === cashierId);
      if (staff) return staff.name;
    }
    if (key === 'plan' || key === 'planId' || key === 'currentPlan') {
      const planId = String(row['planId'] ?? '');
      const current = row[key];
      if (planId && (key === 'planId' || current === undefined || current === null || current === '' || String(current) === planId)) {
        const plan = this.lookups.data.plans.find((item) => item.id === planId);
        if (plan) return this.i18n.loc(plan.name);
      }
    }
    if (key === 'merchantId' || key === 'merchant') {
      const merchantId = String(row['merchantId'] ?? '');
      const current = row[key];
      if (merchantId && (current === undefined || current === null || current === '' || String(current) === merchantId)) {
        const merchant = this.lookups.data.merchants.find((item) => item.id === merchantId);
        if (merchant) return this.i18n.loc(merchant.name);
      }
    }
    return null;
  }

  private format(value: ReportCell | undefined, kind: string): string {
    if (value === undefined || value === null || value === '') return '—';
    switch (kind) {
      case 'number':
        return typeof value === 'number' ? this.i18n.num(value) : String(value);
      case 'money':
        return typeof value === 'number' ? this.i18n.money(value) : String(value);
      case 'date':
        return this.i18n.date(String(value));
      case 'loc':
        return typeof value === 'object' ? this.i18n.loc(value as Loc) : String(value);
      default:
        return String(value);
    }
  }
}
