import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { AdminOverview, CashierOverview } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ChartSeries, CompareRow } from '../../ui/charts.component';

@Component({
  selector: 'sx-overview-page',
  template: `
    <sx-admin-overview *appCan="'overview.admin'"></sx-admin-overview>
    <sx-cashier-overview *appCan="'overview.cashier'"></sx-cashier-overview>
    <sx-customer-home *appCan="'customer.cards'"></sx-customer-home>
  `,
})
export class OverviewPageComponent {}

interface Kpi {
  key: string;
  label: string;
  icon: string;
  value: string;
  hint?: string;
}

@Component({
  selector: 'sx-admin-overview',
  template: `
    <div class="sx-page">
      <sx-head [title]="'overview.title' | t" [subtitle]="'overview.subtitle' | t"></sx-head>
      <sx-scope></sx-scope>
      <p class="sx-context-note">{{ 'overview.metricsScope' | t }}</p>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <a class="sx-banner tone-warn" *ngIf="loader.data?.lowStockPlans" routerLink="/subscriptions/cards"><sx-icon name="alert"></sx-icon><span>{{ 'overview.lowStock' | t: { n: (loader.data!.lowStockPlans | snum) } }}</span></a>

      <ng-container *ngIf="!loader.error">
        <!-- Phones only: the revenue headline as a digital loyalty pass. The first two KPIs live here, the other ten form the bento. -->
        <section class="sx-pass" [attr.aria-busy]="loader.loading">
          <div class="sx-pass-top">
            <span class="sx-pass-brand"><i>ل</i>{{ 'brand.name' | t }}</span>
            <span class="sx-pass-tag">{{ 'pass.title' | t }}</span>
          </div>
          <div class="sx-pass-main">
            <small>{{ 'kpi.recorded' | t }}</small>
            <strong class="sx-pass-amount" *ngIf="loader.data as data; else passSkel">{{ data.totalRevenue | money }}</strong>
            <ng-template #passSkel><i class="sx-skel sx-pass-skel"></i></ng-template>
          </div>
          <div class="sx-pass-foot">
            <div><small>{{ 'kpi.todayRevenue' | t }}</small><b>{{ loader.data?.todayRevenue === null || loader.data?.todayRevenue === undefined ? '—' : (loader.data!.todayRevenue | money) }}</b></div>
            <div><small>{{ 'kpi.active' | t }}</small><b>{{ loader.data ? (loader.data.activeSubscriptions | snum) : '—' }}</b></div>
            <span class="sx-pass-chip" aria-hidden="true"></span>
          </div>
        </section>

        <section class="sx-kpis sx-bento has-wide" [attr.aria-busy]="loader.loading">
          <ng-container *ngIf="kpis.length; else skeletonKpis">
            <sx-stat *ngFor="let kpi of kpis" [label]="kpi.label" [value]="kpi.value" [icon]="kpi.icon" [hint]="kpi.hint || ''" [loading]="loader.loading && !loader.data"></sx-stat>
          </ng-container>
          <ng-template #skeletonKpis>
            <sx-stat *ngFor="let i of placeholders" label="" [loading]="true"></sx-stat>
          </ng-template>
        </section>

        <section *ngIf="session.isMerchant">
          <h2 class="sx-section-title">{{ 'overview.quick' | t }}</h2>
          <div class="sx-quick">
            <a class="sx-quick-item card" routerLink="/subscriptions/plans">
              <span class="sx-quick-icon"><sx-icon name="plans"></sx-icon></span>
              <div><strong>{{ 'nav.plans' | t }}</strong><small>{{ 'overview.quickPlans' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/batches">
              <span class="sx-quick-icon"><sx-icon name="batch"></sx-icon></span>
              <div><strong>{{ 'nav.batches' | t }}</strong><small>{{ 'overview.quickBatches' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/subscriptions">
              <span class="sx-quick-icon"><sx-icon name="digital"></sx-icon></span>
              <div><strong>{{ 'kpi.pending' | t }}</strong><small>{{ 'overview.quickPending' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/cashiers">
              <span class="sx-quick-icon"><sx-icon name="cashier"></sx-icon></span>
              <div><strong>{{ 'nav.cashiers' | t }}</strong><small>{{ 'overview.quickCashiers' | t }}</small></div>
            </a>
          </div>
        </section>

        <section class="sx-grid sx-grid-2" *ngIf="series.length || merchantRows.length">
          <article class="card sx-panel" *ngIf="series.length">
            <div class="sx-panel-head">
              <h2>{{ 'overview.trend' | t }}</h2>
              <span>{{ 'overview.trendHint' | t }}</span>
            </div>
            <sx-line-chart [labels]="labels" [series]="series" [label]="'overview.trend' | t"></sx-line-chart>
          </article>

          <article class="card sx-panel" *ngIf="session.isAdmin && merchantRows.length">
            <div class="sx-panel-head">
              <h2>{{ 'overview.merchants' | t }}</h2>
              <span>{{ 'overview.merchantsHint' | t }}</span>
            </div>
            <sx-compare [rows]="merchantRows"></sx-compare>
          </article>
        </section>

        <section class="sx-grid sx-grid-2">
          <article class="card sx-panel">
            <div class="sx-panel-head">
              <h2>{{ 'overview.benefitUsage' | t }}</h2>
              <span>{{ 'overview.benefitUsageHint' | t }}</span>
            </div>
            <ng-container *ngIf="!loader.loading || loader.data; else chartSkel">
              <sx-compare *ngIf="benefitRows.length; else usageFallback" [rows]="benefitRows"></sx-compare>
            </ng-container>
          </article>

          <article class="card sx-panel">
            <div class="sx-panel-head">
              <h2>{{ 'overview.cashiers' | t }}</h2>
              <span>{{ 'overview.cashiersHint' | t }}</span>
            </div>
            <ng-container *ngIf="!loader.loading || loader.data; else chartSkel">
              <sx-compare *ngIf="cashierRows.length; else operationsFallback" [rows]="cashierRows"></sx-compare>
            </ng-container>
          </article>
        </section>

        <section class="sx-grid" [class.sx-grid-2]="session.isAdmin && branchRows.length">
          <article class="card sx-panel" *ngIf="branchRows.length">
            <div class="sx-panel-head">
              <h2>{{ 'overview.branches' | t }}</h2>
              <span>{{ 'overview.branchesHint' | t }}</span>
            </div>
            <sx-compare [rows]="branchRows"></sx-compare>
          </article>
          <ng-container *ngIf="session.isAdmin"><ng-container *ngTemplateOutlet="statusPanel"></ng-container></ng-container>
        </section>

        <article class="card sx-panel">
          <div class="sx-panel-head">
            <h2>{{ 'overview.recent' | t }}</h2>
            <a class="sx-link" routerLink="/subscriptions/redemptions">{{ 'nav.redemptions' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          </div>
          <div class="sx-scroll" *ngIf="loader.data?.recent?.length; else recentFallback">
            <table class="sx-table">
              <thead><tr><th>{{ 'common.dateTime' | t }}</th><th>{{ 'common.operation' | t }}</th><th>{{ 'common.customer' | t }}</th><th>{{ 'benefit.one' | t }}</th><th>{{ 'common.branch' | t }}</th><th>{{ 'common.by' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let op of loader.data!.recent">
                  <td>{{ op.at | sdatetime }}</td>
                  <td><sx-badge kind="tx" [value]="op.type"></sx-badge></td>
                  <td>{{ op.customerName }}<br /><code class="sx-code" *ngIf="op.cardNumber">{{ op.cardNumber }}</code></td>
                  <td>{{ op.benefit ? (op.benefit | loc) : '—' }}</td>
                  <td>{{ op.branch | loc }}</td>
                  <td>{{ op.performedBy }}</td>
                  <td class="align-end">{{ op.amount === null ? '—' : (op.amount | money) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>

        <ng-template #statusPanel>
          <article class="card sx-panel">
            <div class="sx-panel-head">
              <h2>{{ 'overview.cardStatuses' | t }}</h2>
              <span>{{ 'overview.cardStatusesHint' | t }}</span>
            </div>
            <ng-container *ngIf="!loader.loading || loader.data; else chartSkel">
              <sx-compare *ngIf="statusRows.length; else noData" [rows]="statusRows"></sx-compare>
            </ng-container>
          </article>
        </ng-template>
        <ng-template #usageFallback>
          <p class="sx-context-note" *ngIf="usageMissing">{{ 'overview.sectionFailed' | t }}</p>
          <sx-state *ngIf="!usageMissing" [compact]="true" code="EMPTY"></sx-state>
        </ng-template>
        <ng-template #operationsFallback>
          <p class="sx-context-note" *ngIf="operationsMissing">{{ 'overview.sectionFailed' | t }}</p>
          <sx-state *ngIf="!operationsMissing" [compact]="true" code="EMPTY"></sx-state>
        </ng-template>
        <ng-template #recentFallback>
          <p class="sx-context-note" *ngIf="recentMissing">{{ 'overview.sectionFailed' | t }}</p>
          <sx-state *ngIf="!recentMissing" [compact]="true" code="EMPTY"></sx-state>
        </ng-template>
        <ng-template #noData><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
        <ng-template #chartSkel><i class="sx-skel sx-skel-chart"></i></ng-template>
      </ng-container>
    </div>
  `,
})
export class AdminOverviewComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<AdminOverview>();
  readonly placeholders = Array.from({ length: 12 });
  kpis: Kpi[] = [];
  labels: string[] = [];
  series: ChartSeries[] = [];
  merchantRows: CompareRow[] = [];
  branchRows: CompareRow[] = [];
  benefitRows: CompareRow[] = [];
  cashierRows: CompareRow[] = [];
  statusRows: CompareRow[] = [];
  usageMissing = false;
  operationsMissing = false;
  recentMissing = false;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    readonly session: SubSessionService,
    destroyRef: DestroyRef,
  ) {
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.load());
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.adminOverview(this.scope.query()), (data) => this.build(data));
  }

  private build(data: AdminOverview): void {
    const t = (key: string) => this.i18n.t(key);
    const n = (value: number) => this.i18n.num(value);
    this.kpis = [
      { key: 'rev', label: t('kpi.recorded'), icon: 'payments', value: this.i18n.money(data.totalRevenue) },
      ...(data.totalMerchants === null ? [] : [{ key: 'merchants', label: t('kpi.merchants'), icon: 'store', value: n(data.totalMerchants) }]),
      ...(data.todayRevenue === null ? [] : [{ key: 'today', label: t('kpi.todayRevenue'), icon: 'spark', value: this.i18n.money(data.todayRevenue) }]),
      { key: 'active', label: t('kpi.active'), icon: 'subscriptions', value: n(data.activeSubscriptions) },
      { key: 'pending', label: t('kpi.pending'), icon: 'digital', value: n(data.pendingRequests) },
      ...(data.newSubscriptions === null ? [] : [{ key: 'new', label: t('kpi.new'), icon: 'activate', value: n(data.newSubscriptions) }]),
      ...(data.renewedSubscriptions === null ? [] : [{ key: 'renewed', label: t('kpi.renewed'), icon: 'renew', value: n(data.renewedSubscriptions) }]),
      { key: 'expired', label: t('kpi.expired'), icon: 'calendar', value: n(data.expiredSubscriptions) },
      { key: 'suspended', label: t('kpi.suspended'), icon: 'pause', value: n(data.suspendedSubscriptions) },
      { key: 'low', label: t('kpi.lowStock'), icon: 'alert', value: n(data.lowStockPlans) },
      { key: 'soon', label: t('kpi.expiringSoon'), icon: 'alert', value: n(data.expiringSoon), hint: t('kpi.next7') },
      { key: 'cards', label: t('kpi.totalCards'), icon: 'card', value: n(data.totalCards) },
      { key: 'avail', label: t('kpi.availableCards'), icon: 'inbox', value: n(data.availableCards) },
      { key: 'sold', label: t('kpi.soldCards'), icon: 'tag', value: n(data.soldCards) },
      {
        key: 'reds',
        label: t('kpi.redemptions'),
        icon: 'redeem',
        value: n(data.totalRedemptions),
        hint: this.i18n.t('kpi.todayCount', { n: n(data.todayRedemptions) }),
      },
    ];
    this.usageMissing = data.usageOk === false;
    this.operationsMissing = data.operationsOk === false;
    this.recentMissing = data.paymentsOk === false && data.redemptionsOk === false;
    this.labels = data.series.map((point) => this.i18n.dayMonth(point.date));
    this.series = data.series.length
      ? [
          { name: t('kpi.new'), color: 'var(--sx-pink)', values: data.series.map((point) => point.sales) },
          { name: t('kpi.renewed'), color: 'var(--sx-blue)', values: data.series.map((point) => point.renewals) },
          { name: t('nav.redemptions'), color: 'var(--sx-green)', values: data.series.map((point) => point.redemptions) },
        ]
      : [];
    const revenue = t('kpi.totalRevenue');
    this.merchantRows = data.merchants.map((row) => ({
      label: this.i18n.loc(row.name),
      values: [
        { name: revenue, color: 'var(--sx-pink)', value: row.revenue, text: this.i18n.money(row.revenue) },
        { name: t('kpi.active'), color: 'var(--sx-blue)', value: row.subscriptions, text: n(row.subscriptions) },
      ],
    }));
    this.branchRows = data.branches.map((row) => ({
      label: this.i18n.loc(row.name),
      values: [
        { name: t('kpi.new'), color: 'var(--sx-pink)', value: row.subscriptions, text: n(row.subscriptions) },
        { name: t('nav.redemptions'), color: 'var(--sx-green)', value: row.redemptions, text: n(row.redemptions) },
      ],
    }));
    const uses = t('overview.uses');
    this.benefitRows = data.benefitUsage.map((row) => ({
      label: this.i18n.loc(row.name),
      values: [{ name: uses, color: 'var(--sx-green)', value: row.count, text: n(row.count) }],
    }));
    this.cashierRows = data.cashiers.map((row) => ({
      label: row.name,
      values: [
        { name: t('kpi.new'), color: 'var(--sx-pink)', value: row.activations, text: n(row.activations) },
        { name: t('kpi.renewed'), color: 'var(--sx-blue)', value: row.renewals, text: n(row.renewals) },
        { name: t('nav.redemptions'), color: 'var(--sx-green)', value: row.redemptions, text: n(row.redemptions) },
      ],
    }));
    const cards = t('overview.cardsCount');
    this.statusRows = data.cardStatuses.map((row) => ({
      label: t(`status.card.${row.status}`),
      values: [{ name: cards, color: 'var(--sx-blue)', value: row.count, text: n(row.count) }],
    }));
  }
}

@Component({
  selector: 'sx-cashier-overview',
  template: `
    <div class="sx-page">
      <sx-head [title]="'cashierOverview.title' | t" [subtitle]="'cashierOverview.subtitle' | t"></sx-head>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div class="sx-banner tone-warn" *ngIf="!session.profile?.branches?.length"><sx-icon name="info"></sx-icon><span>{{ 'cashier.branchesPending' | t }}</span></div>

      <ng-container *ngIf="!loader.error">
        <!-- Phones only: today's activity as a digital loyalty pass. -->
        <section class="sx-pass" [attr.aria-busy]="loader.loading">
          <div class="sx-pass-top">
            <span class="sx-pass-brand"><i>ل</i>{{ 'brand.name' | t }}</span>
            <span class="sx-pass-tag">{{ 'pass.title' | t }}</span>
          </div>
          <div class="sx-pass-main">
            <small>{{ 'pass.opsToday' | t }}</small>
            <strong class="sx-pass-amount" *ngIf="loader.data as d; else passSkel">{{ i18n.num(d.activations + d.renewals + d.confirmedPayments + d.redemptions) }}</strong>
            <ng-template #passSkel><i class="sx-skel sx-pass-skel"></i></ng-template>
          </div>
          <div class="sx-pass-foot">
            <div><small>{{ 'common.merchant' | t }}</small><b>{{ session.profile?.merchant ? (session.profile!.merchant | loc) : '—' }}</b></div>
            <div><small>{{ 'common.branch' | t }}</small><b>{{ branchLabel }}</b></div>
            <span class="sx-pass-chip" aria-hidden="true"></span>
          </div>
        </section>

        <section class="sx-kpis sx-kpis-4 sx-bento">
          <sx-stat [label]="'cashierOverview.activations' | t" [value]="i18n.num(loader.data?.activations)" icon="activate" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.renewals' | t" [value]="i18n.num(loader.data?.renewals)" icon="renew" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.payments' | t" [value]="i18n.num(loader.data?.confirmedPayments)" icon="digital" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.redemptions' | t" [value]="i18n.num(loader.data?.redemptions)" icon="redeem" [loading]="loader.loading && !loader.data"></sx-stat>
        </section>

        <section>
          <h2 class="sx-section-title">{{ 'cashierOverview.quick' | t }}</h2>
          <div class="sx-quick">
            <a class="sx-quick-item card" routerLink="/subscriptions/scan">
              <span class="sx-quick-icon"><sx-icon name="scan"></sx-icon></span>
              <div><strong>{{ 'nav.scanRedeem' | t }}</strong>
              <small>{{ 'quick.scan' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/activate">
              <span class="sx-quick-icon"><sx-icon name="activate"></sx-icon></span>
              <div><strong>{{ 'nav.activate' | t }}</strong>
              <small>{{ 'quick.activate' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/renew">
              <span class="sx-quick-icon"><sx-icon name="renew"></sx-icon></span>
              <div><strong>{{ 'nav.renew' | t }}</strong>
              <small>{{ 'quick.renew' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/digital-payments">
              <span class="sx-quick-icon"><sx-icon name="digital"></sx-icon></span>
              <div><strong>{{ 'nav.digital' | t }}</strong>
              <small>{{ 'quick.digital' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/customers">
              <span class="sx-quick-icon"><sx-icon name="customers"></sx-icon></span>
              <div><strong>{{ 'nav.lookup' | t }}</strong>
              <small>{{ 'quick.lookup' | t }}</small></div>
            </a>
            <a class="sx-quick-item card" routerLink="/subscriptions/transactions">
              <span class="sx-quick-icon"><sx-icon name="history"></sx-icon></span>
              <div><strong>{{ 'nav.transactions' | t }}</strong>
              <small>{{ 'quick.transactions' | t }}</small></div>
            </a>
          </div>
        </section>
      </ng-container>
    </div>
  `,
})
export class CashierOverviewComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<CashierOverview>();

  get branchLabel(): string {
    const current = this.session.profile?.branches.find((branch) => branch.id === this.scope.branchId);
    if (current) return this.i18n.loc(current.name);
    const count = this.session.profile?.branches.length ?? 0;
    return count ? this.i18n.num(count) : '—';
  }

  constructor(
    private readonly api: SubscriptionsApi,
    readonly scope: SubScopeService,
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    destroyRef: DestroyRef,
  ) {
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.load());
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.cashierOverview(this.scope.branchId));
  }
}
