import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { AdminOverview, CardStatus, CashierOverview, RecentOperation } from '../../core/models';
import { PendingCountService } from '../../core/pending-count.service';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { CapsuleBar, ChartSeries, CompareRow, RatioItem, StatusRingItem } from '../../ui/charts.component';

const CARD_RING_COLORS: Record<CardStatus, string> = {
  active: '#10B981',
  unassigned: '#94A3B8',
  expired: '#F59E0B',
  disabled: '#64748B',
  replaced: '#6366F1',
  blocked: '#F43F5E',
  revoked: '#E11D48',
};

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
  /** Raw figure; null means the dashboard did not return it, so the tile is left out. */
  raw: number | null;
  /** Time frame the figure covers: today, the selected period, or the current state. */
  tag: string;
  tone?: 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'brand' | 'violet' | '';
  featured?: boolean;
}

@Component({
  selector: 'sx-admin-overview',
  template: `
    <div class="sx-page sx-dash sx-livedash">
      <section class="sx-hello">
        <div class="sx-hello-copy">
          <span class="sx-hello-kicker"><i class="sx-pulse" aria-hidden="true"></i>{{ todayText }}</span>
          <h1>{{ firstName ? ('overview.hello' | t: { name: firstName }) : ('overview.helloNoName' | t) }}</h1>
          <div class="sx-hello-scope">
            <sx-scope></sx-scope>
            <sx-info [text]="'overview.metricsScope' | t"></sx-info>
          </div>
        </div>
        <dl class="sx-hello-counters" [attr.aria-busy]="loader.loading">
          <div *ngFor="let kpi of headline" class="sx-hello-counter" [ngClass]="'tone-' + (kpi.tone || 'brand')">
            <dt>
              <span class="sx-hello-ico"><sx-icon [name]="kpi.icon"></sx-icon></span>
              <span class="sx-hello-label">{{ kpi.label }}</span>
              <em class="sx-tag-scope">{{ kpi.tag }}</em>
            </dt>
            <dd>
              <b class="sx-num" *ngIf="loader.data || !loader.loading; else numSkel" [sxCountUp]="kpi.value"></b>
            </dd>
          </div>
        </dl>
      </section>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <sx-ratio-strip *ngIf="ratio.length" [items]="ratio"></sx-ratio-strip>

        <div class="sx-alert-row" *ngIf="loader.data?.pendingRequests || loader.data?.lowStockPlans">
          <a class="sx-banner tone-warn" *ngIf="loader.data?.pendingRequests" routerLink="/subscriptions/subscriptions"><sx-icon name="digital"></sx-icon><span>{{ 'kpi.pending' | t }}: {{ loader.data!.pendingRequests | snum }}</span></a>
          <a class="sx-banner tone-warn" *ngIf="loader.data?.lowStockPlans" routerLink="/subscriptions/cards"><sx-icon name="alert"></sx-icon><span>{{ 'overview.lowStock' | t: { n: (loader.data!.lowStockPlans | snum) } }}</span></a>
        </div>

        <section class="sx-live-grid">
          <article class="card sx-live-card sx-w-spark">
            <header class="sx-live-head">
              <span class="sx-live-ico"><sx-icon name="activate"></sx-icon></span>
              <h2>{{ 'kpi.new' | t }}</h2>
              <em class="sx-tag-scope">{{ spark.tag }}</em>
            </header>
            <div class="sx-spark-figure">
              <b class="sx-num" *ngIf="loader.data || !loader.loading; else numSkel" [sxCountUp]="spark.value"></b>
              <span class="sx-delta" *ngIf="spark.delta !== null" [class.is-down]="spark.delta < 0" [class.is-flat]="spark.delta === 0">{{ spark.deltaText }}</span>
            </div>
            <small class="sx-live-note" *ngIf="spark.delta !== null">{{ 'overview.vsPrev' | t }}</small>
            <sx-sparkline [values]="spark.values"></sx-sparkline>
          </article>

          <article class="card sx-live-card sx-w-gauge">
            <header class="sx-live-head">
              <h2>{{ 'overview.gauge' | t }}</h2>
              <a class="sx-link" routerLink="/subscriptions/cards" [attr.aria-label]="'nav.cards' | t"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
            </header>
            <sx-gauge *ngIf="loader.data || !loader.loading; else chartSkel" [value]="gaugeValue" [label]="'overview.gauge' | t" [caption]="gaugeCaption"></sx-gauge>
          </article>

          <article class="card sx-live-card sx-w-bars">
            <header class="sx-live-head">
              <h2>{{ 'overview.activity' | t }}</h2>
              <span class="sx-live-sub">{{ 'overview.activityHint' | t }}</span>
            </header>
            <ng-container *ngIf="loader.data || !loader.loading; else chartSkel">
              <sx-capsules *ngIf="bars.length; else noData" [bars]="bars"></sx-capsules>
            </ng-container>
          </article>

          <article class="sx-obsidian sx-w-recent">
            <header class="sx-obsidian-head">
              <div class="sx-obsidian-title">
                <small><i class="sx-pulse" aria-hidden="true"></i>{{ 'overview.live' | t }}</small>
                <h2>{{ 'overview.recent' | t }}</h2>
              </div>
              <span class="sx-obsidian-count sx-num" *ngIf="recentTotal">{{ recentShown.length | snum }}/{{ recentTotal | snum }}</span>
              <a class="sx-obsidian-link" routerLink="/subscriptions/redemptions" [attr.aria-label]="'nav.redemptions' | t"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
            </header>
            <ng-container *ngIf="loader.data || !loader.loading; else obsidianSkel">
              <ul class="sx-obsidian-list" *ngIf="recentShown.length; else recentFallback">
                <li *ngFor="let op of recentShown">
                  <span class="sx-obsidian-ico" [ngClass]="'is-' + op.type"><sx-icon [name]="txIcon(op.type)"></sx-icon></span>
                  <span class="sx-obsidian-text">
                    <b>{{ op.customerName || ('status.tx.' + op.type | t) }}</b>
                    <small>{{ 'status.tx.' + op.type | t }} · {{ op.at | sdatetime }}</small>
                  </span>
                  <span class="sx-obsidian-val sx-num" [class.is-quiet]="op.amount === null">{{ op.amount === null ? (op.branch | loc) : (op.amount | money) }}</span>
                </li>
              </ul>
            </ng-container>
          </article>

          <article class="card sx-panel sx-bento-ring sx-w-ring">
            <div class="sx-panel-head">
              <h2>{{ 'overview.cardStatuses' | t }}</h2>
              <a class="sx-link" routerLink="/subscriptions/cards">{{ 'nav.cards' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
            </div>
            <ng-container *ngIf="!loader.loading || loader.data; else chartSkel">
              <sx-status-ring *ngIf="statusRing.length; else noData" [items]="statusRing" [totalLabel]="'overview.totalCardsRing' | t"></sx-status-ring>
            </ng-container>
            <dl class="sx-facts" *ngIf="inventory.length">
              <div *ngFor="let kpi of inventory"><dt>{{ kpi.label }}</dt><dd class="sx-num">{{ kpi.value }}</dd></div>
            </dl>
          </article>

          <article class="card sx-panel sx-bento-ops sx-w-ops">
            <div class="sx-panel-head">
              <h2>{{ 'overview.operations' | t }}</h2>
              <a class="sx-link" routerLink="/subscriptions/subscriptions">{{ 'overview.reviewPending' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
            </div>
            <dl class="sx-facts">
              <div *ngFor="let kpi of operations">
                <dt>{{ kpi.label }} <em class="sx-tag-scope">{{ kpi.tag }}</em></dt>
                <dd class="sx-num">{{ kpi.value }}</dd>
              </div>
            </dl>
          </article>
        </section>

        <section class="sx-statline card" *ngIf="secondary.length" [attr.aria-label]="'overview.secondary' | t">
          <div class="sx-statline-item" *ngFor="let kpi of secondary">
            <span>{{ kpi.label }}</span>
            <b class="sx-num">{{ kpi.value }}</b>
            <em class="sx-tag-scope">{{ kpi.tag }}</em>
          </div>
        </section>

        <h2 class="sx-section-title" *ngIf="series.length || merchantRows.length || benefitRows.length || cashierRows.length || branchRows.length">{{ 'overview.insights' | t }}</h2>

        <section class="sx-grid sx-grid-2" *ngIf="series.length || (session.isAdmin && merchantRows.length)">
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

        <article class="card sx-panel" *ngIf="branchRows.length">
          <div class="sx-panel-head">
            <h2>{{ 'overview.branches' | t }}</h2>
            <span>{{ 'overview.branchesHint' | t }}</span>
          </div>
          <sx-compare [rows]="branchRows"></sx-compare>
        </article>

        <ng-template #usageFallback>
          <p class="sx-context-note" *ngIf="usageMissing">{{ 'overview.sectionFailed' | t }}</p>
          <sx-state *ngIf="!usageMissing" [compact]="true" code="EMPTY"></sx-state>
        </ng-template>
        <ng-template #operationsFallback>
          <p class="sx-context-note" *ngIf="operationsMissing">{{ 'overview.sectionFailed' | t }}</p>
          <sx-state *ngIf="!operationsMissing" [compact]="true" code="EMPTY"></sx-state>
        </ng-template>
        <ng-template #recentFallback>
          <p class="sx-obsidian-note" *ngIf="recentMissing">{{ 'overview.sectionFailed' | t }}</p>
          <div class="sx-recent-empty is-obsidian" *ngIf="!recentMissing">
            <span class="sx-recent-empty-ico"><sx-icon name="scan"></sx-icon></span>
            <p>{{ 'overview.recentEmpty' | t }}</p>
            <a class="btn sx-recent-empty-btn" routerLink="/subscriptions/scan">
              <sx-icon name="scan"></sx-icon>{{ 'overview.startScan' | t }}
            </a>
          </div>
        </ng-template>
        <ng-template #noData><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
        <ng-template #chartSkel><i class="sx-skel sx-skel-chart"></i></ng-template>
        <ng-template #obsidianSkel><div class="sx-skel-stack is-obsidian"><i class="sx-skel" *ngFor="let row of placeholders"></i></div></ng-template>
      </ng-container>
      <ng-template #numSkel><i class="sx-skel sx-skel-num"></i></ng-template>
    </div>
  `,
})
export class AdminOverviewComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<AdminOverview>();
  readonly placeholders = Array.from({ length: 6 });
  kpis: Kpi[] = [];
  /** The four tiles at the top. */
  headline: Kpi[] = [];
  operations: Kpi[] = [];
  inventory: Kpi[] = [];
  /** Everything else, in one compact strip. Figures the dashboard did not return are left out. */
  secondary: Kpi[] = [];
  labels: string[] = [];
  series: ChartSeries[] = [];
  merchantRows: CompareRow[] = [];
  branchRows: CompareRow[] = [];
  benefitRows: CompareRow[] = [];
  cashierRows: CompareRow[] = [];
  statusRing: StatusRingItem[] = [];
  ratio: RatioItem[] = [];
  bars: CapsuleBar[] = [];
  gaugeValue = 0;
  gaugeCaption = '';
  spark: { values: number[]; value: string; tag: string; delta: number | null; deltaText: string } = { values: [], value: '—', tag: '', delta: null, deltaText: '' };
  recentShown: RecentOperation[] = [];
  recentTotal = 0;
  usageMissing = false;
  operationsMissing = false;
  recentMissing = false;

  get firstName(): string {
    return (this.session.profile?.name ?? '').trim().split(/\s+/)[0] ?? '';
  }

  get todayText(): string {
    if (this.today.lang !== this.i18n.lang) {
      const locale = this.i18n.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
      const text = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }).format(new Date());
      this.today = { lang: this.i18n.lang, text };
    }
    return this.today.text;
  }

  private today = { lang: '', text: '' };

  txIcon(type: string): string {
    return TX_ICONS[type] ?? 'history';
  }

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
    this.loader.run(this.api.adminOverview(this.scope.query()), (data) => this.build(data));
  }

  private build(data: AdminOverview): void {
    const t = (key: string) => this.i18n.t(key);
    const n = (value: number | null) => this.i18n.num(value);
    const today = t('overview.tag.today');
    const current = t('overview.tag.current');
    const total = t('overview.tag.total');
    const period = t(`overview.tag.${this.scope.preset}`);
    const kpi = (key: string, label: string, icon: string, raw: number | null, tag: string, money = false): Kpi => ({
      key,
      label: t(label),
      icon,
      raw,
      tag,
      value: money ? this.i18n.money(raw) : n(raw),
    });
    this.kpis = [
      kpi('today', 'kpi.todayRevenue', 'payments', data.todayRevenue, today, true),
      kpi('active', 'kpi.active', 'subscriptions', data.activeSubscriptions, current),
      kpi('avail', 'kpi.availableCards', 'card', data.availableCards, current),
      kpi('todayReds', 'kpi.todayRedemptions', 'redeem', data.todayRedemptions, today),
      kpi('rev', 'kpi.recorded', 'wallet', data.totalRevenue, total, true),
      ...(data.totalMerchants === null ? [] : [kpi('merchants', 'kpi.merchants', 'store', data.totalMerchants, current)]),
      kpi('pending', 'kpi.pending', 'digital', data.pendingRequests, current),
      kpi('new', 'kpi.new', 'activate', data.newSubscriptions, period),
      kpi('renewed', 'kpi.renewed', 'renew', data.renewedSubscriptions, period),
      kpi('periodReds', 'kpi.periodRedemptions', 'redeem', data.periodRedemptions, period),
      kpi('expired', 'kpi.expired', 'calendar', data.expiredSubscriptions, current),
      kpi('suspended', 'kpi.suspended', 'pause', data.suspendedSubscriptions, current),
      kpi('soon', 'kpi.expiringSoon', 'alert', data.expiringSoon, current),
      kpi('low', 'kpi.lowStock', 'alert', data.lowStockPlans, current),
      kpi('cards', 'kpi.totalCards', 'card', data.totalCards, current),
      kpi('sold', 'kpi.assignedCards', 'tag', data.assignedCards, current),
      kpi('reds', 'kpi.redemptions', 'redeem', data.totalRedemptions, total),
    ];
    const pick = (...keys: string[]) => keys.map((key) => this.kpis.find((item) => item.key === key)).filter((item): item is Kpi => !!item);
    const tones: Record<string, { tone?: Kpi['tone']; featured?: boolean }> = {
      today: { featured: true, tone: 'brand' },
      active: { tone: 'ok' },
      avail: { tone: 'violet' },
      todayReds: { tone: 'warn' },
    };
    this.headline = pick('today', 'active', 'avail', 'todayReds').map((item) => ({ ...item, ...(tones[item.key] ?? {}) }));
    this.operations = pick('pending', 'new', 'renewed', 'soon', 'suspended', 'expired');
    this.inventory = pick('cards', 'sold', 'low').filter((item) => item.raw !== null);
    this.secondary = pick('rev', 'merchants', 'periodReds', 'reds').filter((item) => item.raw !== null);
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
    this.statusRing = data.cardStatuses.filter((row) => row.count !== null).map((row) => ({
      key: row.status,
      label: t(`status.card.${row.status}`),
      value: row.count ?? 0,
      text: n(row.count),
      color: CARD_RING_COLORS[row.status] ?? '#94A3B8',
    }));
    this.buildLive(data, period);
  }

  /** Figures for the living widgets: ratio strip, activation gauge, daily capsules, sparkline and the obsidian feed. */
  private buildLive(data: AdminOverview, period: string): void {
    const t = (key: string) => this.i18n.t(key);
    const count = (status: CardStatus) => data.cardStatuses.find((row) => row.status === status)?.count ?? 0;
    const held = count('disabled') + count('blocked') + count('replaced') + count('revoked');
    this.ratio = [
      { key: 'active', label: t('overview.ratio.active'), value: count('active'), tone: 'ink' as const },
      { key: 'available', label: t('overview.ratio.available'), value: count('unassigned'), tone: 'brand' as const },
      { key: 'expired', label: t('overview.ratio.expired'), value: count('expired'), tone: 'stripe' as const },
      { key: 'held', label: t('overview.ratio.held'), value: held, tone: 'soft' as const },
    ];

    const total = data.cardStatuses.reduce((sum, row) => sum + (row.count ?? 0), 0);
    this.gaugeValue = total > 0 ? (count('active') / total) * 100 : 0;
    this.gaugeCaption = this.i18n.t('overview.gaugeCaption', { a: this.i18n.num(count('active')), b: this.i18n.num(total) });

    const points = data.series.slice(-10);
    this.bars = points.map((point) => {
      const value = point.sales + point.renewals + point.redemptions;
      const day = Number(point.date.slice(8, 10));
      return {
        label: Number.isFinite(day) && day > 0 ? this.i18n.num(day) : this.i18n.dayMonth(point.date),
        value,
        text: `${this.i18n.t('overview.opsUnit', { n: this.i18n.num(value) })} · ${this.i18n.dayMonth(point.date)}`,
      };
    });

    const sales = data.series.map((point) => point.sales);
    const half = Math.floor(sales.length / 2);
    const before = sales.slice(0, half).reduce((sum, value) => sum + value, 0);
    const after = sales.slice(sales.length - half).reduce((sum, value) => sum + value, 0);
    const delta = half > 0 && before > 0 ? Math.round(((after - before) / before) * 100) : null;
    this.spark = {
      values: sales,
      value: this.i18n.num(data.newSubscriptions),
      tag: period,
      delta,
      deltaText: delta === null ? '' : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${this.i18n.num(Math.abs(delta))}%`,
    };

    this.recentShown = data.recent.slice(0, 6);
    this.recentTotal = data.recent.length;
  }
}

const TX_ICONS: Record<string, string> = {
  activation: 'activate',
  paymentConfirmation: 'payments',
  renewal: 'renew',
  redemption: 'redeem',
};

@Component({
  selector: 'sx-cashier-overview',
  template: `
    <div class="sx-page sx-dash sx-cashier-home">
      <section class="sx-hello">
        <div class="sx-hello-copy">
          <span class="sx-hello-kicker"><i class="sx-pulse" aria-hidden="true"></i>{{ todayText }}</span>
          <h1>{{ firstName ? ('overview.hello' | t: { name: firstName }) : ('overview.helloNoName' | t) }}</h1>
          <div class="sx-hello-scope">
            <sx-scope [branch]="false" [dates]="true"></sx-scope>
          </div>
        </div>
        <dl class="sx-hello-counters" [attr.aria-busy]="loader.loading">
          <div *ngFor="let kpi of headline" class="sx-hello-counter" [ngClass]="'tone-' + kpi.tone">
            <dt>
              <span class="sx-hello-ico"><sx-icon [name]="kpi.icon"></sx-icon></span>
              <span class="sx-hello-label">{{ kpi.label }}</span>
              <em class="sx-tag-scope">{{ periodTag }}</em>
            </dt>
            <dd>
              <b class="sx-num" *ngIf="loader.data || !loader.loading; else numSkel" [sxCountUp]="kpi.value"></b>
            </dd>
          </div>
        </dl>
      </section>
      <ng-template #numSkel><i class="sx-skel" style="display:block;width:3.4rem;height:1.9rem"></i></ng-template>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div class="sx-alert-row" *ngIf="noBranch || needsBranch">
        <span class="sx-banner tone-warn"><sx-icon name="info"></sx-icon><span>{{ (noBranch ? 'cashier.noBranchOps' : 'cashier.branchRequired') | t }}</span></span>
      </div>

      <ng-container *ngIf="!loader.error">
        <h2 class="sx-section-title">{{ 'cashierOverview.quick' | t }}</h2>
        <div class="sx-quick sx-quick-luxe">
          <a *ngFor="let q of quick" class="sx-quick-item" [routerLink]="q.link" [class.is-primary]="q.primary" [class.has-flag]="q.link === '/subscriptions/pending' && pending.count">
            <span class="sx-quick-icon"><sx-icon [name]="q.icon"></sx-icon></span>
            <div><strong>{{ q.title | t }}</strong><small>{{ q.hint | t }}</small></div>
            <span class="sx-flag" *ngIf="q.link === '/subscriptions/pending' && pending.count" [attr.aria-label]="'pending.flag' | t: { n: pending.count }">{{ pending.count > 99 ? '99+' : (pending.count | snum) }}</span>
          </a>
        </div>

        <h2 class="sx-section-title">{{ 'cashierOverview.current' | t }}</h2>
        <section class="sx-grid sx-grid-3 sx-cash-now">
          <article class="card sx-panel">
            <div class="sx-panel-head"><h2>{{ 'cashierOverview.branches' | t }}</h2></div>
            <div class="sx-cust-shops sx-cash-chips" *ngIf="loader.data?.branches?.length; else noBranches">
              <span *ngFor="let branch of loader.data?.branches"><i></i>{{ branch.name | loc }}</span>
            </div>
            <ng-template #noBranches><p class="sx-hint">{{ 'cashier.branchesPending' | t }}</p></ng-template>
          </article>
          <article class="card sx-panel">
            <div class="sx-panel-head"><h2>{{ 'cashierOverview.plans' | t }}</h2></div>
            <sx-state *ngIf="loader.data && !loader.data.plansOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
            <sx-state *ngIf="loader.data?.plansOk && !loader.data?.plans?.length" [compact]="true" code="EMPTY"></sx-state>
            <ul class="sx-cash-rows" *ngIf="loader.data?.plans?.length">
              <li *ngFor="let plan of loader.data?.plans">
                <span class="sx-cash-name"><sx-icon name="plans"></sx-icon>{{ plan.name | loc }}</span>
                <span class="sx-cash-val"><b class="sx-num">{{ plan.price | money }}</b><small>{{ 'common.days' | t: { n: plan.durationDays } }}</small></span>
              </li>
            </ul>
          </article>
          <article class="card sx-panel">
            <div class="sx-panel-head"><h2>{{ 'cashierOverview.inventory' | t }}</h2></div>
            <sx-state *ngIf="loader.data && !loader.data.inventoryOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
            <sx-state *ngIf="loader.data?.inventoryOk && !loader.data?.inventory?.length" [compact]="true" code="EMPTY"></sx-state>
            <ul class="sx-cash-rows" *ngIf="loader.data?.inventory?.length">
              <li *ngFor="let row of loader.data?.inventory">
                <span class="sx-cash-name"><sx-icon name="card"></sx-icon>{{ row.name | loc }}</span>
                <span class="sx-cash-val"><b class="sx-num">{{ row.availableCards === null ? '—' : (row.availableCards | snum) }}</b><small>{{ row.stockStatus || '—' }}</small></span>
              </li>
            </ul>
          </article>
        </section>

        <section class="sx-statline card" *ngIf="loader.data">
          <div class="sx-statline-item" *ngFor="let s of secondary">
            <span>{{ s.label }}</span>
            <b class="sx-num">{{ s.value }}</b>
            <em class="sx-tag-scope">{{ periodTag }}</em>
          </div>
        </section>
        <p class="sx-hint" *ngIf="loader.data">{{ loader.data.dateNote || ('cashierOverview.periodNote' | t) }} {{ 'cashierOverview.recordedMissing' | t }}</p>

        <h2 class="sx-section-title">{{ 'cashierOverview.recent' | t }}</h2>
        <sx-state *ngIf="loader.data && !loader.data.recentOk" [compact]="true" code="UNKNOWN" [message]="'error.generic' | t"></sx-state>
        <sx-state *ngIf="loader.data?.recentOk && !loader.data?.recent?.length" [compact]="true" code="EMPTY"></sx-state>
        <article class="sx-obsidian" *ngIf="loader.data?.recent?.length">
          <header class="sx-obsidian-head">
            <div class="sx-obsidian-title">
              <small><i class="sx-pulse" aria-hidden="true"></i>{{ 'overview.live' | t }}</small>
              <h2>{{ 'overview.recent' | t }}</h2>
            </div>
            <a class="sx-obsidian-link" routerLink="/subscriptions/transactions" [attr.aria-label]="'nav.transactions' | t"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
          </header>
          <ul class="sx-obsidian-list">
            <li *ngFor="let op of loader.data?.recent">
              <span class="sx-obsidian-ico" [ngClass]="'is-' + op.type"><sx-icon [name]="txIcon(op.type)"></sx-icon></span>
              <span class="sx-obsidian-text">
                <b>{{ op.customerName || ('status.tx.' + op.type | t) }}</b>
                <small>{{ 'status.tx.' + op.type | t }} · {{ op.at | sdatetime }}<ng-container *ngIf="op.branch"> · {{ op.branch | loc }}</ng-container></small>
              </span>
              <span class="sx-obsidian-val sx-num" [class.is-quiet]="op.amount === null">{{ op.amount === null ? '—' : (op.amount | money) }}</span>
            </li>
          </ul>
        </article>
      </ng-container>
    </div>
  `,
})
export class CashierOverviewComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<CashierOverview>();

  readonly quick = [
    { link: '/subscriptions/scan', icon: 'scan', title: 'nav.scanRedeem', hint: 'quick.scan', primary: true },
    { link: '/subscriptions/activate', icon: 'activate', title: 'nav.activate', hint: 'quick.activate', primary: false },
    { link: '/subscriptions/pending', icon: 'payments', title: 'nav.pending', hint: 'quick.confirm', primary: false },
    { link: '/subscriptions/renew', icon: 'renew', title: 'nav.renew', hint: 'quick.renew', primary: false },
    { link: '/subscriptions/customers', icon: 'customers', title: 'nav.lookup', hint: 'quick.lookup', primary: false },
    { link: '/subscriptions/plans', icon: 'plans', title: 'nav.availablePlans', hint: 'quick.plans', primary: false },
    { link: '/subscriptions/transactions', icon: 'history', title: 'nav.transactions', hint: 'quick.transactions', primary: false },
  ];

  /** The four figures in the hero strip, and the two quieter ones under the panels. */
  headline: { label: string; icon: string; value: string; tone: string }[] = [];
  secondary: { label: string; value: string }[] = [];

  get periodTag(): string {
    return this.i18n.t(`overview.tag.${this.scope.preset}`);
  }

  get firstName(): string {
    return (this.session.profile?.name ?? '').trim().split(/\s+/)[0] ?? '';
  }

  get todayText(): string {
    if (this.today.lang !== this.i18n.lang) {
      const locale = this.i18n.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
      const text = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }).format(new Date());
      this.today = { lang: this.i18n.lang, text };
    }
    return this.today.text;
  }

  private today = { lang: '', text: '' };

  txIcon(type: string): string {
    return TX_ICONS[type] ?? 'history';
  }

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
    readonly pending: PendingCountService,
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
    this.pending.refresh();
    this.loader.run(this.api.cashierOverview(this.scope.query()), (data) => this.build(data));
  }

  private build(data: CashierOverview): void {
    const t = (key: string) => this.i18n.t(key);
    const n = (value: number | null | undefined) => this.i18n.num(value);
    this.headline = [
      { label: t('cashierOverview.activations'), icon: 'activate', value: n(data.activations), tone: 'brand' },
      { label: t('cashierOverview.payments'), icon: 'payments', value: n(data.confirmations), tone: 'ok' },
      { label: t('cashierOverview.renewals'), icon: 'renew', value: n(data.renewals), tone: 'info' },
      { label: t('cashierOverview.redemptions'), icon: 'redeem', value: n(data.redemptions), tone: 'warn' },
    ];
    this.secondary = [
      { label: t('cashierOverview.newSubscriptions'), value: n(data.newSubscriptions) },
      { label: t('cashierOverview.recordedPayments'), value: n(data.recordedPayments) },
    ];
  }
}
