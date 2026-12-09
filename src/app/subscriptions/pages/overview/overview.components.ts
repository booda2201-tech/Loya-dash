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
  `,
})
export class OverviewPageComponent {}

interface Kpi {
  key: string;
  label: string;
  icon: string;
  value: string;
  hero?: boolean;
  hint?: string;
  tone?: 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'brand';
}

@Component({
  selector: 'sx-admin-overview',
  template: `
    <div class="sx-page">
      <sx-head [title]="'overview.title' | t" [subtitle]="'overview.subtitle' | t"></sx-head>
      <sx-scope></sx-scope>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <section class="sx-kpis" [attr.aria-busy]="loader.loading">
          <ng-container *ngIf="kpis.length; else skeletonKpis">
            <sx-stat *ngFor="let kpi of kpis" [label]="kpi.label" [value]="kpi.value" [icon]="kpi.icon" [hero]="!!kpi.hero" [hint]="kpi.hint || ''" [tone]="kpi.tone || ''" [loading]="loader.loading && !loader.data"></sx-stat>
          </ng-container>
          <ng-template #skeletonKpis>
            <sx-stat *ngFor="let i of placeholders" label="" [loading]="true"></sx-stat>
          </ng-template>
        </section>

        <section class="sx-grid sx-grid-2">
          <article class="card sx-panel">
            <div class="sx-panel-head">
              <h2>{{ 'overview.trend' | t }}</h2>
              <span>{{ 'overview.trendHint' | t }}</span>
            </div>
            <sx-line-chart *ngIf="!loader.loading || loader.data; else chartSkel" [labels]="labels" [series]="series" [label]="'overview.trend' | t"></sx-line-chart>
            <ng-template #chartSkel><i class="sx-skel sx-skel-chart"></i></ng-template>
          </article>

          <article class="card sx-panel">
            <div class="sx-panel-head">
              <h2>{{ 'overview.merchants' | t }}</h2>
              <span>{{ 'overview.merchantsHint' | t }}</span>
            </div>
            <sx-compare *ngIf="!loader.loading || loader.data; else chartSkel2" [rows]="merchantRows"></sx-compare>
            <ng-template #chartSkel2><i class="sx-skel sx-skel-chart"></i></ng-template>
          </article>
        </section>

        <article class="card sx-panel">
          <div class="sx-panel-head">
            <h2>{{ 'overview.branches' | t }}</h2>
            <span>{{ 'overview.branchesHint' | t }}</span>
          </div>
          <sx-compare *ngIf="!loader.loading || loader.data; else chartSkel3" [rows]="branchRows"></sx-compare>
          <ng-template #chartSkel3><i class="sx-skel sx-skel-chart"></i></ng-template>
        </article>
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

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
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
      { key: 'rev', label: t('kpi.totalRevenue'), icon: 'payments', value: this.i18n.money(data.totalRevenue), hero: true, tone: 'brand' },
      { key: 'today', label: t('kpi.todayRevenue'), icon: 'spark', value: this.i18n.money(data.todayRevenue), tone: 'brand' },
      { key: 'active', label: t('kpi.active'), icon: 'subscriptions', value: n(data.activeSubscriptions), tone: 'ok' },
      { key: 'new', label: t('kpi.new'), icon: 'activate', value: n(data.newSubscriptions), tone: 'brand' },
      { key: 'renewed', label: t('kpi.renewed'), icon: 'renew', value: n(data.renewedSubscriptions), tone: 'info' },
      { key: 'expired', label: t('kpi.expired'), icon: 'calendar', value: n(data.expiredSubscriptions), tone: 'warn' },
      { key: 'suspended', label: t('kpi.suspended'), icon: 'pause', value: n(data.suspendedSubscriptions), tone: 'mute' },
      { key: 'soon', label: t('kpi.expiringSoon'), icon: 'alert', value: n(data.expiringSoon), hint: t('kpi.next7'), tone: 'warn' },
      { key: 'cards', label: t('kpi.totalCards'), icon: 'card', value: n(data.totalCards), tone: 'brand' },
      { key: 'avail', label: t('kpi.availableCards'), icon: 'inbox', value: n(data.availableCards), tone: 'ok' },
      { key: 'sold', label: t('kpi.soldCards'), icon: 'tag', value: n(data.soldCards), tone: 'info' },
      { key: 'reds', label: t('kpi.todayRedemptions'), icon: 'redeem', value: n(data.todayRedemptions), tone: 'ok' },
    ];
    this.labels = data.series.map((point) => this.i18n.dayMonth(point.date));
    this.series = [
      { name: t('kpi.new'), color: 'var(--sx-pink)', values: data.series.map((point) => point.sales) },
      { name: t('kpi.renewed'), color: 'var(--sx-blue)', values: data.series.map((point) => point.renewals) },
      { name: t('nav.redemptions'), color: 'var(--sx-green)', values: data.series.map((point) => point.redemptions) },
    ];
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
        { name: revenue, color: 'var(--sx-pink)', value: row.revenue, text: this.i18n.money(row.revenue) },
        { name: t('nav.redemptions'), color: 'var(--sx-green)', value: row.redemptions, text: n(row.redemptions) },
      ],
    }));
  }
}

@Component({
  selector: 'sx-cashier-overview',
  template: `
    <div class="sx-page">
      <sx-head [title]="'cashierOverview.title' | t" [subtitle]="'cashierOverview.subtitle' | t"></sx-head>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <section class="sx-kpis sx-kpis-4">
          <sx-stat [label]="'cashierOverview.activations' | t" [value]="i18n.num(loader.data?.activations)" icon="activate" [hero]="true" tone="brand" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.renewals' | t" [value]="i18n.num(loader.data?.renewals)" icon="renew" tone="info" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.payments' | t" [value]="i18n.num(loader.data?.confirmedPayments)" icon="digital" tone="brand" [loading]="loader.loading && !loader.data"></sx-stat>
          <sx-stat [label]="'cashierOverview.redemptions' | t" [value]="i18n.num(loader.data?.redemptions)" icon="redeem" tone="ok" [loading]="loader.loading && !loader.data"></sx-stat>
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

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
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
