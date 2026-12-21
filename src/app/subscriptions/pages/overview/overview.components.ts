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
    <div class="sx-page sx-dash">
      <header class="sx-dash-head">
        <div>
          <h1>{{ 'overview.title' | t }}</h1>
          <p>{{ 'overview.subtitle' | t }}</p>
        </div>
        <div class="sx-action-row" *ngIf="session.isMerchant">
          <a class="btn" routerLink="/subscriptions/plans">{{ 'nav.plans' | t }}</a>
          <a class="btn btn-ghost" routerLink="/subscriptions/batches">{{ 'nav.batches' | t }}</a>
          <a class="btn btn-ghost" routerLink="/subscriptions/subscriptions">{{ 'kpi.pending' | t }}</a>
          <a class="btn btn-ghost" routerLink="/subscriptions/cashiers">{{ 'nav.cashiers' | t }}</a>
        </div>
      </header>
      <sx-scope></sx-scope>
      <p class="sx-context-note">{{ 'overview.metricsScope' | t }}</p>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <h2 class="sx-section-title">{{ 'overview.currentSection' | t }}</h2>
        <section class="sx-metric-row" [attr.aria-busy]="loader.loading">
          <article class="sx-metric" *ngFor="let kpi of primary">
            <span>{{ kpi.label }}</span>
            <strong>{{ kpi.value }}</strong>
            <small>{{ kpi.hint }}</small>
          </article>
        </section>
        <h2 class="sx-section-title">{{ 'overview.periodSection' | t }}</h2>
        <section class="sx-metric-row">
          <article class="sx-metric" *ngFor="let kpi of period">
            <span>{{ kpi.label }}</span>
            <strong>{{ kpi.value }}</strong>
            <small>{{ kpi.hint }}</small>
          </article>
        </section>

        <div class="sx-alert-row">
          <a class="sx-banner tone-warn" *ngIf="loader.data?.pendingRequests" routerLink="/subscriptions/subscriptions"><sx-icon name="digital"></sx-icon><span>{{ 'kpi.pending' | t }}: {{ loader.data!.pendingRequests | snum }}</span></a>
          <a class="sx-banner tone-warn" *ngIf="loader.data?.lowStockPlans" routerLink="/subscriptions/cards"><sx-icon name="alert"></sx-icon><span>{{ 'overview.lowStock' | t: { n: (loader.data!.lowStockPlans | snum) } }}</span></a>
        </div>

        <section class="sx-dash-split">
          <article class="sx-panel-plain">
            <h2>{{ 'overview.operations' | t }}</h2>
            <dl class="sx-metric-list">
              <div *ngFor="let kpi of operations"><dt>{{ kpi.label }}</dt><dd>{{ kpi.value }}<small>{{ kpi.hint }}</small></dd></div>
            </dl>
          </article>
          <article class="sx-panel-plain">
            <h2>{{ 'overview.cardStatuses' | t }}</h2>
            <p class="sx-hint">{{ 'overview.cardStatusesHint' | t }}</p>
            <sx-compare *ngIf="statusRows.length; else noData" [rows]="statusRows"></sx-compare>
            <dl class="sx-metric-list">
              <div *ngFor="let kpi of inventory"><dt>{{ kpi.label }}</dt><dd>{{ kpi.value }}</dd></div>
            </dl>
          </article>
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
  primary: Kpi[] = [];
  period: Kpi[] = [];
  operations: Kpi[] = [];
  inventory: Kpi[] = [];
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
    const n = (value: number | null) => this.i18n.num(value);
    this.kpis = [
      { key: 'rev', label: t('kpi.recorded'), icon: 'payments', value: this.i18n.money(data.totalRevenue), hint: t('overview.currentMetric') },
      ...(data.totalMerchants === null ? [] : [{ key: 'merchants', label: t('kpi.merchants'), icon: 'store', value: n(data.totalMerchants), hint: t('overview.currentMetric') }]),
      { key: 'today', label: t('kpi.todayRevenue'), icon: 'spark', value: this.i18n.money(data.todayRevenue), hint: t('overview.todayMetric') },
      { key: 'active', label: t('kpi.active'), icon: 'subscriptions', value: n(data.activeSubscriptions), hint: t('overview.currentMetric') },
      { key: 'pending', label: t('kpi.pending'), icon: 'digital', value: n(data.pendingRequests), hint: t('overview.currentMetric') },
      { key: 'new', label: t('kpi.new'), icon: 'activate', value: n(data.newSubscriptions), hint: t('overview.periodMetric') },
      { key: 'renewed', label: t('kpi.renewed'), icon: 'renew', value: n(data.renewedSubscriptions), hint: t('overview.periodMetric') },
      { key: 'expired', label: t('kpi.expired'), icon: 'calendar', value: n(data.expiredSubscriptions), hint: t('overview.currentMetric') },
      { key: 'suspended', label: t('kpi.suspended'), icon: 'pause', value: n(data.suspendedSubscriptions), hint: t('overview.currentMetric') },
      { key: 'low', label: t('kpi.lowStock'), icon: 'alert', value: n(data.lowStockPlans), hint: t('overview.currentMetric') },
      { key: 'soon', label: t('kpi.expiringSoon'), icon: 'alert', value: n(data.expiringSoon), hint: t('overview.currentMetric') },
      { key: 'cards', label: t('kpi.totalCards'), icon: 'card', value: n(data.totalCards), hint: t('overview.currentMetric') },
      { key: 'avail', label: t('kpi.availableCards'), icon: 'inbox', value: n(data.availableCards), hint: t('overview.currentMetric') },
      { key: 'sold', label: t('kpi.assignedCards'), icon: 'tag', value: n(data.assignedCards), hint: t('overview.currentMetric') },
      { key: 'reds', label: t('kpi.redemptions'), icon: 'redeem', value: n(data.totalRedemptions), hint: t('overview.currentMetric') },
      { key: 'todayReds', label: t('kpi.todayRedemptions'), icon: 'redeem', value: n(data.todayRedemptions), hint: t('overview.todayMetric') },
      { key: 'periodReds', label: t('kpi.periodRedemptions'), icon: 'redeem', value: n(data.periodRedemptions), hint: t('overview.periodMetric') },
    ];
    const pick = (...keys: string[]) => keys.map((key) => this.kpis.find((item) => item.key === key)).filter((item): item is Kpi => !!item);
    this.primary = pick('rev', 'active', 'expired', 'pending', 'avail', 'sold', 'low', 'reds', 'todayReds');
    this.period = pick('today', 'new', 'renewed', 'periodReds');
    this.operations = pick('new', 'renewed', 'expired', 'suspended', 'soon', 'periodReds');
    this.inventory = pick('cards', 'avail', 'sold', 'low');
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
        { name: t('kpi.active'), color: 'var(--sx-blue)', value: row.subscriptions ?? 0, text: n(row.subscriptions) },
      ],
    }));
    this.branchRows = data.branches.filter((row) => row.subscriptions !== null || row.redemptions !== null).map((row) => ({
      label: this.i18n.loc(row.name),
      values: [
        { name: t('kpi.new'), color: 'var(--sx-pink)', value: row.subscriptions ?? 0, text: n(row.subscriptions) },
        { name: t('nav.redemptions'), color: 'var(--sx-green)', value: row.redemptions ?? 0, text: n(row.redemptions) },
      ],
    }));
    const uses = t('overview.uses');
    this.benefitRows = data.benefitUsage.filter((row) => row.count !== null).map((row) => ({
      label: this.i18n.loc(row.name),
      values: [{ name: uses, color: 'var(--sx-green)', value: row.count ?? 0, text: n(row.count) }],
    }));
    this.cashierRows = data.cashiers.filter((row) => row.activations !== null || row.renewals !== null || row.redemptions !== null).map((row) => ({
      label: row.name,
      values: [
        { name: t('kpi.new'), color: 'var(--sx-pink)', value: row.activations ?? 0, text: n(row.activations) },
        { name: t('kpi.renewed'), color: 'var(--sx-blue)', value: row.renewals ?? 0, text: n(row.renewals) },
        { name: t('nav.redemptions'), color: 'var(--sx-green)', value: row.redemptions ?? 0, text: n(row.redemptions) },
      ],
    }));
    const cards = t('overview.cardsCount');
    this.statusRows = data.cardStatuses.filter((row) => row.count !== null).map((row) => ({
      label: t(`status.card.${row.status}`),
      values: [{ name: cards, color: 'var(--sx-blue)', value: row.count ?? 0, text: n(row.count) }],
    }));
  }
}

@Component({
  selector: 'sx-cashier-overview',
  template: `
    <div class="sx-page sx-cashier-home">
      <sx-head [title]="'cashierOverview.title' | t" [subtitle]="'cashierOverview.subtitle' | t"></sx-head>
      <sx-scope [branch]="false" [dates]="true"></sx-scope>

      <a class="btn sx-cashier-scan" routerLink="/subscriptions/scan" [class.is-disabled]="noBranch">
        <sx-icon name="scan"></sx-icon>{{ 'cashierOverview.scanPrimary' | t }}
      </a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div class="sx-banner tone-warn" *ngIf="noBranch"><sx-icon name="info"></sx-icon><span>{{ 'cashier.noBranchOps' | t }}</span></div>
      <div class="sx-banner tone-warn" *ngIf="needsBranch"><sx-icon name="info"></sx-icon><span>{{ 'cashier.branchRequired' | t }}</span></div>

      <ng-container *ngIf="!loader.error">
        <section>
          <h2 class="sx-section-title">{{ 'cashierOverview.quick' | t }}</h2>
          <div class="sx-quick">
            <a class="sx-quick-item card" routerLink="/subscriptions/scan"><span class="sx-quick-icon"><sx-icon name="scan"></sx-icon></span><div><strong>{{ 'nav.scanRedeem' | t }}</strong><small>{{ 'quick.scan' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/activate"><span class="sx-quick-icon"><sx-icon name="activate"></sx-icon></span><div><strong>{{ 'nav.activate' | t }}</strong><small>{{ 'quick.activate' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/pending"><span class="sx-quick-icon"><sx-icon name="payments"></sx-icon></span><div><strong>{{ 'nav.pending' | t }}</strong><small>{{ 'quick.confirm' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/renew"><span class="sx-quick-icon"><sx-icon name="renew"></sx-icon></span><div><strong>{{ 'nav.renew' | t }}</strong><small>{{ 'quick.renew' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/pending"><span class="sx-quick-icon"><sx-icon name="history"></sx-icon></span><div><strong>{{ 'quick.pending' | t }}</strong><small>{{ 'pending.subtitle' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/customers"><span class="sx-quick-icon"><sx-icon name="customers"></sx-icon></span><div><strong>{{ 'nav.lookup' | t }}</strong><small>{{ 'quick.lookup' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/plans"><span class="sx-quick-icon"><sx-icon name="plans"></sx-icon></span><div><strong>{{ 'nav.availablePlans' | t }}</strong><small>{{ 'quick.plans' | t }}</small></div></a>
            <a class="sx-quick-item card" routerLink="/subscriptions/transactions"><span class="sx-quick-icon"><sx-icon name="history"></sx-icon></span><div><strong>{{ 'nav.transactions' | t }}</strong><small>{{ 'quick.transactions' | t }}</small></div></a>
          </div>
        </section>

        <section>
          <h2 class="sx-section-title">{{ 'cashierOverview.current' | t }}</h2>
          <article class="card sx-panel">
            <h3 class="sx-section-title">{{ 'cashierOverview.branches' | t }}</h3>
            <ul class="sx-messages" *ngIf="loader.data?.branches?.length; else noBranches">
              <li *ngFor="let branch of loader.data?.branches"><sx-icon name="store"></sx-icon><span>{{ branch.name | loc }}</span></li>
            </ul>
            <ng-template #noBranches><p class="sx-hint">{{ 'cashier.branchesPending' | t }}</p></ng-template>
          </article>
          <article class="card sx-panel">
            <h3 class="sx-section-title">{{ 'cashierOverview.plans' | t }}</h3>
            <sx-state *ngIf="loader.data && !loader.data.plansOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
            <sx-state *ngIf="loader.data?.plansOk && !loader.data?.plans?.length" [compact]="true" code="EMPTY"></sx-state>
            <ul class="sx-messages" *ngIf="loader.data?.plans?.length">
              <li *ngFor="let plan of loader.data?.plans"><sx-icon name="plans"></sx-icon><span>{{ plan.name | loc }} · {{ plan.price | money }} · {{ 'common.days' | t: { n: plan.durationDays } }}</span></li>
            </ul>
          </article>
          <article class="card sx-panel">
            <h3 class="sx-section-title">{{ 'cashierOverview.inventory' | t }}</h3>
            <sx-state *ngIf="loader.data && !loader.data.inventoryOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
            <sx-state *ngIf="loader.data?.inventoryOk && !loader.data?.inventory?.length" [compact]="true" code="EMPTY"></sx-state>
            <ul class="sx-messages" *ngIf="loader.data?.inventory?.length">
              <li *ngFor="let row of loader.data?.inventory"><sx-icon name="card"></sx-icon><span>{{ row.name | loc }} · {{ row.availableCards === null ? '—' : (row.availableCards | snum) }} · {{ row.stockStatus || '—' }}</span></li>
            </ul>
          </article>
        </section>

        <section>
          <h2 class="sx-section-title">{{ 'cashierOverview.period' | t }}</h2>
          <p class="sx-hint">{{ loader.data?.dateNote || ('cashierOverview.periodNote' | t) }}</p>
          <div class="sx-kpis sx-kpis-4 sx-bento">
            <sx-stat [label]="'cashierOverview.activations' | t" [value]="i18n.num(loader.data?.activations)" icon="activate" [loading]="loader.loading && !loader.data"></sx-stat>
            <sx-stat [label]="'cashierOverview.payments' | t" [value]="i18n.num(loader.data?.confirmations)" icon="digital" [loading]="loader.loading && !loader.data"></sx-stat>
            <sx-stat [label]="'cashierOverview.newSubscriptions' | t" [value]="i18n.num(loader.data?.newSubscriptions)" icon="subscriptions" [loading]="loader.loading && !loader.data"></sx-stat>
            <sx-stat [label]="'cashierOverview.renewals' | t" [value]="i18n.num(loader.data?.renewals)" icon="renew" [loading]="loader.loading && !loader.data"></sx-stat>
            <sx-stat [label]="'cashierOverview.redemptions' | t" [value]="i18n.num(loader.data?.redemptions)" icon="redeem" [loading]="loader.loading && !loader.data"></sx-stat>
            <sx-stat [label]="'cashierOverview.recordedPayments' | t" [value]="i18n.num(loader.data?.recordedPayments)" icon="payments" [loading]="loader.loading && !loader.data"></sx-stat>
          </div>
          <p class="sx-hint">{{ 'cashierOverview.recordedMissing' | t }}</p>
        </section>

        <section>
          <h2 class="sx-section-title">{{ 'cashierOverview.recent' | t }}</h2>
          <sx-state *ngIf="loader.data && !loader.data.recentOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
          <sx-state *ngIf="loader.data?.recentOk && !loader.data?.recent?.length" [compact]="true" code="EMPTY"></sx-state>
          <div class="sx-scroll" *ngIf="loader.data?.recent?.length">
            <table class="sx-table">
              <thead>
                <tr>
                  <th>{{ 'transactions.type' | t }}</th>
                  <th>{{ 'common.customer' | t }}</th>
                  <th>{{ 'common.branch' | t }}</th>
                  <th>{{ 'common.amount' | t }}</th>
                  <th>{{ 'common.dateTime' | t }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let row of loader.data?.recent">
                  <td><sx-badge kind="tx" [value]="row.type"></sx-badge></td>
                  <td>{{ row.customerName || '—' }}</td>
                  <td>{{ row.branch | loc }}</td>
                  <td>{{ row.amount === null ? '—' : (row.amount | money) }}</td>
                  <td>{{ row.at | sdatetime }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </ng-container>
    </div>
  `,
})
export class CashierOverviewComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<CashierOverview>();

  get noBranch(): boolean {
    return !(this.session.profile?.branches.length);
  }

  get needsBranch(): boolean {
    return !this.noBranch && this.scope.branchId === 'all';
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
    this.loader.run(this.api.cashierOverview(this.scope.query()));
  }
}
