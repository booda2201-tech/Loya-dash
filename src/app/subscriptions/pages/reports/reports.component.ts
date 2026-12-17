import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { SubLookupsService } from '../../core/lookups.service';
import { BENEFIT_TYPES, ListQuery, Loc, ReportColumn, ReportResult, ReportType } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';

const REPORTS: { type: ReportType; icon: string }[] = [
  { type: 'subscriptions', icon: 'subscriptions' },
  { type: 'payments', icon: 'payments' },
  { type: 'redemptions', icon: 'redeem' },
  { type: 'benefitUsage', icon: 'gift' },
  { type: 'cardInventory', icon: 'card' },
  { type: 'cardAllocation', icon: 'card' },
  { type: 'branchPerformance', icon: 'store' },
  { type: 'cashierPerformance', icon: 'cashier' },
];

const SORTS: Partial<Record<ReportType, string[]>> = {
  subscriptions: ['id', 'startsAt', 'endsAt'],
  payments: ['paidat', 'amount', 'id'],
  redemptions: ['redeemedat', 'id'],
  benefitUsage: ['total', 'active', 'periodbenefitid'],
  cardAllocation: ['id', 'createdAt', 'status', 'cardNumber'],
};

const BENEFIT_CODES: Record<string, string> = {
  percentageDiscount: '1',
  fixedDiscount: '2',
  freeQuantity: '3',
  specialPrice: '4',
};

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
        <div class="sx-report-tiles">
          <a *ngFor="let r of reports" [routerLink]="['/subscriptions/reports', r.type]" class="sx-report-tile" [class.on]="r.type === type">
            <sx-icon [name]="r.icon"></sx-icon>
            <span>{{ 'reports.' + r.type | t }}</span>
          </a>
        </div>
      </nav>

      <div class="sx-report-main">
      <sx-scope></sx-scope>
      <div class="sx-filters">
        <div class="sx-field is-inline">
          <app-pick [options]="planOptions" [ngModel]="planId" (ngModelChange)="setPlan($event)" [placeholder]="'common.plan' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('status')">
          <app-pick [options]="statusOptions" [ngModel]="status" (ngModelChange)="setStatus($event)" [placeholder]="'common.status' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('benefit')">
          <app-pick [options]="benefitOptions" [ngModel]="benefitType" (ngModelChange)="setBenefit($event)" [placeholder]="'benefit.type' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('cancelled')">
          <app-pick [options]="cancelledOptions" [ngModel]="cancelled" (ngModelChange)="setCancelled($event)" [placeholder]="'reports.cancelled' | t"></app-pick>
        </div>
        <label class="sx-search" *ngIf="shows('customer')">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="customerId" (ngModelChange)="onCustomer()" [placeholder]="'reports.customer' | t" />
        </label>
        <div class="sx-field is-inline" *ngIf="shows('sort')">
          <app-pick [options]="sortOptions" [ngModel]="sort" (ngModelChange)="setSort($event)" [placeholder]="'reports.sort' | t"></app-pick>
        </div>
        <div class="sx-field is-inline" *ngIf="shows('sort') && sort !== 'all'">
          <app-pick [options]="directionOptions" [ngModel]="direction" (ngModelChange)="setDirection($event)" [placeholder]="'reports.direction' | t"></app-pick>
        </div>
      </div>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as report">
        <div class="sx-banner tone-info" *ngIf="report.note || report.noteKey"><sx-icon name="info"></sx-icon><span><ng-container *ngIf="report.noteKey">{{ report.noteKey | t }} </ng-container>{{ report.note }}</span></div>
        <section class="sx-kpis sx-kpis-fit" *ngIf="report.summary.length" [class.is-busy]="loader.loading">
          <sx-stat *ngFor="let s of report.summary" [label]="s.label | loc" [value]="s.kind === 'money' ? i18n.money(s.value) : i18n.num(s.value)" icon="reports"></sx-stat>
        </section>

        <ng-container *ngIf="report.rows.length || report.title || report.sections?.length; else emptyAll">
          <article class="card sx-panel" *ngIf="report.rows.length || report.title" [class.is-busy]="loader.loading">
            <header class="sx-panel-head" *ngIf="report.title"><h3 class="sx-section-title">{{ report.title | loc }}</h3></header>
            <div class="sx-scroll" *ngIf="report.rows.length; else emptyTable">
              <table class="sx-table">
                <thead><tr><th *ngFor="let c of report.columns" [class.align-end]="isNumeric(c)">{{ c.label | loc }}</th></tr></thead>
                <tbody>
                  <tr *ngFor="let row of report.rows">
                    <td *ngFor="let c of report.columns" [class.align-end]="isNumeric(c)">{{ cell(row, c) }}</td>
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
                    <td *ngFor="let c of section.columns" [class.align-end]="isNumeric(c)">{{ cell(row, c) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ng-template #emptySection><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
          </article>
        </ng-container>
        <ng-template #emptyAll><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>

        <footer class="sx-pager" *ngIf="paged">
          <span class="sx-pager-info">{{ 'pager.showing' | t: { from: pageFrom, to: pageTo, total: i18n.num(report.total || 0) } }}</span>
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
  readonly reports = REPORTS;
  readonly loader = new Loader<ReportResult>();
  readonly pageSize = 50;
  type: ReportType = 'subscriptions';
  planId = 'all';
  status = 'all';
  benefitType = 'all';
  cancelled = 'all';
  customerId = '';
  sort = 'all';
  direction = 'desc';
  page = 1;

  private readonly customerTyping = new Subject<void>();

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
      this.load();
    });
    this.customerTyping.pipe(debounceTime(320), takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.page = 1;
      this.load();
    });
    destroyRef.onDestroy(() => this.loader.destroy());
  }

  ngOnInit(): void {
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

  get statusOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      ...SUBSCRIPTION_STATUSES.map(([value, key]) => ({ value, label: this.i18n.t(key) })),
    ];
  }

  get benefitOptions(): PickOption[] {
    return [
      { value: 'all', label: this.i18n.t('reports.allBenefits') },
      ...BENEFIT_TYPES.map((type) => ({ value: BENEFIT_CODES[type], label: this.i18n.t(`benefit.type.${type}`) })),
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

  get pages(): number {
    const total = this.loader.data?.total ?? 0;
    const size = this.loader.data?.pageSize || this.pageSize;
    return Math.max(1, Math.ceil(total / size));
  }

  get paged(): boolean {
    const total = this.loader.data?.total ?? 0;
    const size = this.loader.data?.pageSize || this.pageSize;
    return total > size;
  }

  get pageFrom(): number {
    const total = this.loader.data?.total ?? 0;
    if (!total) return 0;
    return (this.page - 1) * (this.loader.data?.pageSize || this.pageSize) + 1;
  }

  get pageTo(): number {
    const total = this.loader.data?.total ?? 0;
    const size = this.loader.data?.pageSize || this.pageSize;
    return Math.min(total, this.page * size);
  }

  shows(filter: 'status' | 'benefit' | 'cancelled' | 'customer' | 'sort'): boolean {
    if (filter === 'status') return this.type === 'subscriptions' || this.type === 'benefitUsage' || this.type === 'redemptions';
    if (filter === 'benefit') return this.type === 'benefitUsage' || this.type === 'redemptions';
    if (filter === 'cancelled') return this.type === 'redemptions';
    if (filter === 'customer') return this.type === 'subscriptions';
    return (SORTS[this.type]?.length ?? 0) > 0;
  }

  setPlan(value: string): void {
    this.planId = value;
    this.page = 1;
    this.load();
  }

  setStatus(value: string): void {
    this.status = value;
    this.page = 1;
    this.load();
  }

  setBenefit(value: string): void {
    this.benefitType = value;
    this.page = 1;
    this.load();
  }

  setCancelled(value: string): void {
    this.cancelled = value;
    this.page = 1;
    this.load();
  }

  setSort(value: string): void {
    this.sort = value;
    this.page = 1;
    this.load();
  }

  setDirection(value: string): void {
    this.direction = value;
    this.page = 1;
    this.load();
  }

  onCustomer(): void {
    this.customerTyping.next();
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
    if (scoped.branchId) query.branchId = scoped.branchId;
    if (scoped.from) query.from = scoped.from;
    if (scoped.to) query.to = scoped.to;
    if (this.planId && this.planId !== 'all') query['planId'] = this.planId;
    if (this.shows('status') && this.status !== 'all') query['subscriptionStatus'] = this.status;
    if (this.shows('benefit') && this.benefitType !== 'all') query['benefitType'] = this.benefitType;
    if (this.shows('cancelled') && this.cancelled !== 'all') query['cancelled'] = this.cancelled;
    if (this.shows('customer') && this.customerId.trim()) query['customerId'] = this.customerId.trim();
    if (this.shows('sort') && this.sort !== 'all') {
      query['sort'] = this.sort;
      if (this.direction === 'asc' || this.direction === 'desc') query['sortDirection'] = this.direction;
    }
    this.loader.run(this.api.report(this.type, query));
  }

  isNumeric(column: ReportColumn): boolean {
    return column.kind === 'number' || column.kind === 'money';
  }

  cell(row: Record<string, string | number | Loc>, column: ReportColumn): string {
    const named = this.named(row, column.key);
    if (named) return named;
    return this.format(row[column.key], column.kind);
  }

  private resolve(value: string | null): ReportType {
    if (value === 'sales' || value === 'revenue') return 'payments';
    if (value === 'renewals') return 'branchPerformance';
    return REPORTS.some((item) => item.type === value) ? (value as ReportType) : 'subscriptions';
  }

  private named(row: Record<string, string | number | Loc>, key: string): string | null {
    if (key === 'name' && row['unspecified'] === 1) return this.i18n.t('reports.unspecifiedBranch');
    if (key === 'name' || key === 'branch') {
      const branchId = String(row['branchId'] ?? '');
      const current = row[key];
      if (branchId && (current === undefined || current === '' || String(current) === branchId)) {
        const branch = this.lookups.data.branches.find((item) => item.id === branchId);
        if (branch) return this.i18n.loc(branch.name);
      }
    }
    if (key === 'name' && this.type === 'cashierPerformance') {
      const cashierId = String(row['cashierId'] ?? '');
      const userId = String(row['cashierUserId'] ?? '');
      const staff = this.lookups.data.staff.find((item) => item.id === cashierId || item.id === userId);
      if (staff) return staff.name;
    }
    if (key === 'plan') {
      const planId = String(row['planId'] ?? '');
      const current = row['plan'];
      if (planId && (current === undefined || String(current) === planId)) {
        const plan = this.lookups.data.plans.find((item) => item.id === planId);
        if (plan) return this.i18n.loc(plan.name);
      }
    }
    return null;
  }

  private format(value: string | number | Loc | undefined, kind: string): string {
    if (value === undefined || value === null || value === '') return '—';
    switch (kind) {
      case 'number':
        return this.i18n.num(Number(value));
      case 'money':
        return this.i18n.money(Number(value));
      case 'date':
        return this.i18n.date(String(value));
      case 'loc':
        return this.i18n.loc(value as Loc);
      default:
        return String(value);
    }
  }
}
