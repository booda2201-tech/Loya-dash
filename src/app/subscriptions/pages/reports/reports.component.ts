import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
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
import { CapsuleBar } from '../../ui/charts.component';
import { ToggleCol } from '../../ui/luxe.components';

const REPORT_TABS: { type: ReportType | 'audit'; icon: string; link: string[] }[] = [
  { type: 'subscriptions', icon: 'subscriptions', link: ['/subscriptions/reports', 'subscriptions'] },
  { type: 'payments', icon: 'payments', link: ['/subscriptions/reports', 'payments'] },
  { type: 'cardInventory', icon: 'inbox', link: ['/subscriptions/reports', 'cardInventory'] },
  { type: 'cardAllocation', icon: 'card', link: ['/subscriptions/reports', 'cardAllocation'] },
  { type: 'redemptions', icon: 'redeem', link: ['/subscriptions/reports', 'redemptions'] },
  { type: 'benefitUsage', icon: 'gift', link: ['/subscriptions/reports', 'benefitUsage'] },
  { type: 'offerVersionUsage', icon: 'tag', link: ['/subscriptions/reports', 'offerVersionUsage'] },
  { type: 'sharedUsage', icon: 'spark', link: ['/subscriptions/reports', 'sharedUsage'] },
  { type: 'operations', icon: 'cashier', link: ['/subscriptions/reports', 'operations'] },
  { type: 'audit', icon: 'audit', link: ['/subscriptions/audit'] },
  { type: 'integrations', icon: 'globe', link: ['/subscriptions/reports', 'integrations'] },
];

const SUMMARY_ICONS: Partial<Record<ReportType, string[]>> = {
  subscriptions: ['subscriptions', 'digital', 'calendar', 'customers'],
  payments: ['payments', 'wallet', 'checkCircle', 'calendar'],
  cardInventory: ['card', 'inbox', 'alert', 'tag'],
  cardAllocation: ['card', 'checkCircle', 'swap', 'ban'],
  redemptions: ['redeem', 'gift', 'customers', 'xCircle'],
  benefitUsage: ['gift', 'customers', 'checkCircle', 'spark'],
  offerVersionUsage: ['tag', 'checkCircle', 'customers', 'xCircle'],
  sharedUsage: ['spark', 'gift', 'customers', 'subscriptions'],
  operations: ['cashier', 'activate', 'renew', 'redeem'],
  integrations: ['globe', 'customers', 'checkCircle', 'spark'],
};

const SUMMARY_TONES: ('brand' | 'ok' | 'violet' | 'warn')[] = ['brand', 'ok', 'violet', 'warn'];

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
    <div class="sx-page sx-reports-page">
      <sx-head [title]="'reports.title' | t" [subtitle]="('reports.hint.' + type) | t">
        <button type="button" class="btn sx-export-btn" [disabled]="!canExport" (click)="exportExcel()">
          <sx-icon name="download"></sx-icon>{{ 'reports.exportExcel' | t }}
        </button>
      </sx-head>

      <div class="sx-tabs-rail" [class.can-prev]="canPrev" [class.can-next]="canNext">
        <button type="button" class="sx-rail-btn is-prev" tabindex="-1" [attr.aria-label]="'reports.scrollPrev' | t" (click)="scrollTabs(-1)">
          <sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>
        </button>
        <nav #tabsNav class="sx-report-tabs" sxSlide [attr.aria-label]="'reports.title' | t" (scroll)="measureTabs()">
          <a *ngFor="let r of tabs" [routerLink]="r.link" class="sx-report-pill" [class.is-on]="r.type === type">
            <sx-icon [name]="r.icon"></sx-icon>
            <span>{{ (r.type === 'audit' ? 'audit.title' : 'reports.' + r.type) | t }}</span>
          </a>
        </nav>
        <button type="button" class="sx-rail-btn is-next" tabindex="-1" [attr.aria-label]="'reports.scrollNext' | t" (click)="scrollTabs(1)">
          <sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon>
        </button>
      </div>

      <div class="sx-toolbar card sx-report-toolbar">
        <div class="sx-report-toolbar-main">
          <sx-scope [branch]="scopeBranch" [dates]="scopeDates"></sx-scope>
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
            <div class="sx-field is-inline" *ngIf="shows('sort')">
              <app-pick [options]="sortOptions" [ngModel]="sort" (ngModelChange)="setSort($event)" [placeholder]="'reports.sort' | t"></app-pick>
            </div>
            <button
              *ngIf="hasAdvanced"
              type="button"
              class="btn btn-ghost sx-adv-toggle"
              [class.is-on]="advancedOpen || activeAdvancedCount > 0"
              [attr.aria-expanded]="advancedOpen"
              (click)="advancedOpen = !advancedOpen"
            >
              <sx-icon name="sliders"></sx-icon>
              <span>{{ 'reports.advancedFilters' | t }}</span>
              <em class="sx-adv-count" *ngIf="activeAdvancedCount">{{ activeAdvancedCount | snum }}</em>
            </button>
            <button type="button" class="btn btn-ghost" (click)="resetFilters()">{{ 'reports.reset' | t }}</button>
          </div>
        </div>

        <div class="sx-collapse" *ngIf="hasAdvanced" [class.is-open]="advancedOpen" [attr.inert]="advancedOpen ? null : ''">
        <div class="sx-collapse-inner">
        <div class="sx-filters sx-report-adv">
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
          <div class="sx-field is-inline" *ngIf="shows('sort') && sort !== 'all'">
            <app-pick [options]="directionOptions" [ngModel]="direction" (ngModelChange)="setDirection($event)" [placeholder]="'reports.direction' | t"></app-pick>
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
        </div>
        </div>
        </div>
      </div>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as report">
        <section class="sx-solo-kpi" *ngIf="report.summary.length === 1" [class.is-busy]="loader.loading">
          <div class="sx-solo-main">
            <span class="sx-solo-ico"><sx-icon [name]="summaryIcon(0)"></sx-icon></span>
            <div class="sx-solo-copy">
              <small>{{ report.summary[0].label | loc }}</small>
              <b class="sx-num" [sxCountUp]="summaryValue(report.summary[0])"></b>
            </div>
          </div>
          <div class="sx-solo-chart" *ngIf="soloBars(report) as bars">
            <sx-capsules *ngIf="bars.length > 1" [bars]="bars"></sx-capsules>
          </div>
        </section>

        <section class="sx-kpi-row" *ngIf="report.summary.length > 1" [class.is-busy]="loader.loading">
          <sx-stat
            *ngFor="let s of report.summary | slice: 0 : 4; let i = index"
            [label]="s.label | loc"
            [value]="summaryValue(s)"
            [icon]="summaryIcon(i)"
            [tone]="summaryTone(i)"
            [featured]="i === 0"
          ></sx-stat>
        </section>

        <section class="sx-statline card" *ngIf="report.summary.length > 4" [attr.aria-label]="'reports.moreMetrics' | t" [class.is-busy]="loader.loading">
          <div class="sx-statline-item" *ngFor="let s of report.summary | slice: 4">
            <span>{{ s.label | loc }}</span>
            <b class="sx-num">{{ summaryValue(s) }}</b>
          </div>
        </section>

        <ng-container *ngIf="report.rows.length || report.title || report.sections?.length; else emptyAll">
          <article class="card sx-panel" *ngIf="report.rows.length || report.title" [class.is-busy]="loader.loading">
            <ng-container *ngIf="grid('main', report.columns) as tb">
              <header class="sx-panel-head" *ngIf="report.title || tb.toggles.length">
                <h3 class="sx-section-title">{{ report.title ? (report.title | loc) : '' }}</h3>
                <sx-col-toggle *ngIf="tb.toggles.length && report.rows.length" [cols]="tb.toggles" [hidden]="tb.hidden" (hiddenChange)="setHidden('main', report.columns, $event)"></sx-col-toggle>
              </header>
              <div class="sx-scroll" *ngIf="report.rows.length; else emptyTable">
                <table class="sx-table">
                  <thead><tr><th *ngFor="let c of tb.visible" [class.align-end]="isNumeric(c)">{{ c.label | loc }}</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let row of report.rows" class="is-clickable" [class.is-selected]="peekRow === row" (click)="openRow(row, report.columns, report.title)">
                      <td *ngFor="let c of tb.visible" [class.align-end]="isNumeric(c)">
                        <ng-container *ngTemplateOutlet="cellTpl; context: { row: row, c: c, valueKey: tb.valueKey }"></ng-container>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </ng-container>
            <ng-template #emptyTable><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
          </article>

          <article class="card sx-panel" *ngFor="let section of report.sections; let si = index" [class.is-busy]="loader.loading">
            <ng-container *ngIf="grid('s' + si, section.columns) as tb">
              <header class="sx-panel-head">
                <h3 class="sx-section-title">{{ section.title | loc }}</h3>
                <sx-col-toggle *ngIf="tb.toggles.length && section.rows.length" [cols]="tb.toggles" [hidden]="tb.hidden" (hiddenChange)="setHidden('s' + si, section.columns, $event)"></sx-col-toggle>
              </header>
              <div class="sx-scroll" *ngIf="section.rows.length; else emptySection">
                <table class="sx-table">
                  <thead><tr><th *ngFor="let c of tb.visible" [class.align-end]="isNumeric(c)">{{ c.label | loc }}</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let row of section.rows" class="is-clickable" [class.is-selected]="peekRow === row" (click)="openRow(row, section.columns, section.title)">
                      <td *ngFor="let c of tb.visible" [class.align-end]="isNumeric(c)">
                        <ng-container *ngTemplateOutlet="cellTpl; context: { row: row, c: c, valueKey: tb.valueKey }"></ng-container>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </ng-container>
            <ng-template #emptySection><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
          </article>
        </ng-container>

        <ng-template #cellTpl let-row="row" let-c="c" let-valueKey="valueKey">
          <a *ngIf="c.key === 'history' && row['offerId']; else plain" [routerLink]="['/subscriptions/offers']" [queryParams]="{ offerId: row['offerId'] }" (click)="$event.stopPropagation()">{{ 'reports.history' | t }}</a>
          <ng-template #plain>
            <code *ngIf="isCodeCol(c.key) && cell(row, c) !== '—'; else plainText" class="sx-code-tag" dir="ltr">{{ cell(row, c) }}</code>
            <ng-template #plainText>
              <span *ngIf="c.key === valueKey && cell(row, c) !== '—'; else bare" class="sx-value-pill sx-num">{{ cell(row, c) }}</span>
              <ng-template #bare>{{ cell(row, c) }}</ng-template>
            </ng-template>
          </ng-template>
        </ng-template>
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

      <sx-modal [open]="!!peek" [drawer]="true" [title]="peek?.title || ''" [kicker]="peek?.kicker || ''" (closed)="closeRow()">
        <dl class="sx-kv is-drawer" *ngIf="peek as p">
          <div *ngFor="let item of p.items">
            <dt>{{ item.label }}</dt>
            <dd>
              <code *ngIf="item.code && item.value !== '—'; else plainValue" class="sx-code-tag" dir="ltr">{{ item.value }}</code>
              <ng-template #plainValue>{{ item.value }}</ng-template>
            </dd>
          </div>
        </dl>
        <div sx-footer>
          <a *ngIf="peek?.offerId" class="btn btn-ghost" [routerLink]="['/subscriptions/offers']" [queryParams]="{ offerId: peek?.offerId }">
            <sx-icon name="history"></sx-icon>{{ 'reports.history' | t }}
          </a>
          <button type="button" class="btn" (click)="closeRow()">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class ReportsPageComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly tabs = REPORT_TABS;
  readonly loader = new Loader<ReportResult>();
  readonly pageSize = 50;
  type: ReportType = 'subscriptions';
  advancedOpen = false;
  canPrev = false;
  canNext = false;
  peek: { title: string; kicker: string; items: { label: string; value: string; code: boolean }[]; offerId: string } | null = null;
  peekRow: Record<string, ReportCell> | null = null;
  @ViewChild('tabsNav', { static: true }) private tabsNav?: ElementRef<HTMLElement>;
  private tabsResize?: ResizeObserver;
  private grids: Record<string, ReportGrid> = {};
  private chosenHidden: Record<string, string[]> = {};
  private solo: { report: ReportResult | null; bars: CapsuleBar[] } = { report: null, bars: [] };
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
    private readonly zone: NgZone,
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
      this.closeRow();
      this.load();
      window.setTimeout(() => {
        this.tabsNav?.nativeElement.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      });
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
      { value: 'Guaranteed', label: this.i18n.t('enum.guaranteed') },
      { value: 'DynamicOffer', label: this.i18n.t('enum.dynamicOffer') },
      { value: 'Legacy', label: this.i18n.t('enum.legacy') },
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

  summaryIcon(index: number): string {
    const list = SUMMARY_ICONS[this.type] ?? ['reports', 'subscriptions', 'card', 'redeem'];
    return list[index % list.length];
  }

  summaryTone(index: number): 'brand' | 'ok' | 'violet' | 'warn' {
    return SUMMARY_TONES[index % SUMMARY_TONES.length];
  }

  isCodeCol(key: string): boolean {
    return key === 'cardNumber' || key === 'card' || key === 'batchCode' || key === 'id' || key === 'paymentId' || key === 'redemptionId';
  }

  get hasAdvanced(): boolean {
    return (
      this.shows('benefit') ||
      this.shows('limit') ||
      this.shows('source') ||
      this.shows('cancelled') ||
      this.shows('category') ||
      this.shows('customer') ||
      this.shows('offer') ||
      this.shows('offerVersion') ||
      this.shows('sourcePlanBenefit') ||
      this.shows('periodBenefit') ||
      this.shows('batch') ||
      this.shows('expiring') ||
      (this.shows('sort') && this.sort !== 'all')
    );
  }

  get activeAdvancedCount(): number {
    let n = 0;
    if (this.shows('benefit') && this.benefitType !== 'all') n++;
    if (this.shows('limit') && this.usageLimitType !== 'all') n++;
    if (this.shows('source') && this.sourceType !== 'all') n++;
    if (this.shows('cancelled') && this.cancelled !== 'all') n++;
    if (this.shows('category') && this.categoryId !== 'all') n++;
    if (this.shows('customer') && this.customerId.trim()) n++;
    if (this.shows('offer') && this.offerId.trim()) n++;
    if (this.shows('offerVersion') && this.offerVersionId.trim()) n++;
    if (this.shows('sourcePlanBenefit') && this.sourcePlanBenefitId.trim()) n++;
    if (this.shows('periodBenefit') && this.periodBenefitId.trim()) n++;
    if (this.shows('batch') && this.batchId.trim()) n++;
    if (this.shows('expiring') && this.expiringWithinDays.trim()) n++;
    return n;
  }

  get canExport(): boolean {
    const report = this.loader.data;
    if (!report || this.loader.loading) return false;
    return report.rows.length > 0 || (report.sections?.some((sec) => sec.rows.length > 0) ?? false);
  }

  exportExcel(): void {
    const report = this.loader.data;
    if (!report || !this.canExport) return;
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];
    const appendTable = (cols: ReportColumn[], rows: Record<string, ReportCell>[], title?: string) => {
      if (!rows.length) return;
      if (title) lines.push(esc(title));
      lines.push(cols.map((c) => esc(this.i18n.loc(c.label))).join(','));
      for (const row of rows) {
        lines.push(cols.map((c) => esc(this.cell(row, c))).join(','));
      }
      lines.push('');
    };
    appendTable(report.columns, report.rows, report.title ? this.i18n.loc(report.title) : undefined);
    for (const sec of report.sections ?? []) {
      appendTable(sec.columns, sec.rows, this.i18n.loc(sec.title));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loya-${this.type}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  ngAfterViewInit(): void {
    const nav = this.tabsNav?.nativeElement;
    if (!nav) return;
    if (typeof ResizeObserver !== 'undefined') {
      this.tabsResize = new ResizeObserver(() => this.zone.run(() => this.measureTabs()));
      this.tabsResize.observe(nav);
    }
    window.setTimeout(() => {
      nav.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      this.measureTabs();
    });
  }

  ngOnDestroy(): void {
    this.tabsResize?.disconnect();
  }

  /** Arrows and edge fades appear only on the side that still has hidden tabs. RTL scroll offsets are negative in Chromium. */
  measureTabs(): void {
    const nav = this.tabsNav?.nativeElement;
    if (!nav) return;
    const max = nav.scrollWidth - nav.clientWidth;
    const pos = Math.abs(nav.scrollLeft);
    const canPrev = pos > 2;
    const canNext = max > 2 && pos < max - 2;
    if (canPrev !== this.canPrev || canNext !== this.canNext) {
      this.canPrev = canPrev;
      this.canNext = canNext;
    }
  }

  scrollTabs(direction: 1 | -1): void {
    const nav = this.tabsNav?.nativeElement;
    if (!nav) return;
    const delta = direction * Math.max(160, nav.clientWidth * 0.6);
    nav.scrollBy({ left: this.i18n.isRtl ? -delta : delta, behavior: 'smooth' });
  }

  /** Visible columns, the "Columns" toggle list and the highlighted value column of one report table. Cached per column set. */
  grid(key: string, columns: ReportColumn[]): ReportGrid {
    const current = this.grids[key];
    if (current && current.columns === columns) return current;
    const signature = `${this.type}:${key}:${columns.map((c) => c.key).join('|')}`;
    const hidden = this.chosenHidden[signature] ?? columns.slice(MAX_VISIBLE_COLS).filter((c) => c.key !== 'history').map((c) => c.key);
    return (this.grids[key] = this.buildGrid(columns, hidden));
  }

  setHidden(key: string, columns: ReportColumn[], hidden: string[]): void {
    if (hidden.length >= columns.length - 1) return;
    this.chosenHidden[`${this.type}:${key}:${columns.map((c) => c.key).join('|')}`] = hidden;
    this.grids[key] = this.buildGrid(columns, hidden);
  }

  /** A single-figure report gets a small capsule chart of its first numeric column next to the figure. */
  soloBars(report: ReportResult): CapsuleBar[] {
    if (this.solo.report === report) return this.solo.bars;
    const source = report.rows.length ? { columns: report.columns, rows: report.rows } : report.sections?.find((section) => section.rows.length);
    const numeric = source?.columns.find((c) => this.isNumeric(c) && !this.isCodeCol(c.key));
    const name = source?.columns.find((c) => !this.isNumeric(c) && !this.isCodeCol(c.key) && c.key !== 'history');
    const bars: CapsuleBar[] = source && numeric
      ? source.rows.slice(0, 12).map((row, i) => {
          const raw = row[numeric.key];
          const value = typeof raw === 'number' ? raw : Number(raw) || 0;
          const title = name ? this.cell(row, name) : '';
          return { label: this.i18n.num(i + 1), value, text: title && title !== '—' ? `${title} · ${this.cell(row, numeric)}` : this.cell(row, numeric) };
        })
      : [];
    this.solo = { report, bars };
    return bars;
  }

  openRow(row: Record<string, ReportCell>, columns: ReportColumn[], title?: Loc | null): void {
    const first = columns.find((c) => c.key !== 'history');
    const heading = first ? this.cell(row, first) : '';
    this.peekRow = row;
    this.peek = {
      title: heading && heading !== '—' ? heading : this.i18n.t('reports.rowDetails'),
      kicker: title ? this.i18n.loc(title) : this.i18n.t(`reports.${this.type}`),
      items: columns.filter((c) => c.key !== 'history').map((c) => ({ label: this.i18n.loc(c.label), value: this.cell(row, c), code: this.isCodeCol(c.key) })),
      offerId: columns.some((c) => c.key === 'history') && row['offerId'] ? String(row['offerId']) : '',
    };
  }

  closeRow(): void {
    this.peek = null;
    this.peekRow = null;
  }

  private buildGrid(columns: ReportColumn[], hidden: string[]): ReportGrid {
    const visible = hidden.length ? columns.filter((c) => !hidden.includes(c.key)) : columns;
    const numeric = visible.filter((c) => this.isNumeric(c) && !this.isCodeCol(c.key));
    return {
      columns,
      visible,
      hidden,
      toggles: columns.length > 5 ? columns.slice(1).map((c) => ({ key: c.key, label: this.i18n.loc(c.label) })) : [],
      valueKey: numeric.length ? numeric[numeric.length - 1].key : '',
    };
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
        return typeof value === 'object' ? this.i18n.loc(value as Loc) : this.enumText(String(value));
      default:
        return this.enumText(String(value));
    }
  }

  /** Backend enum words ("Published", "InStock", "true") read in the page language. */
  private enumText(value: string): string {
    const key = ENUM_TEXT[value.trim().toLowerCase()];
    return key ? this.i18n.t(key) : value;
  }
}

const ENUM_TEXT: Record<string, string> = {
  published: 'status.offer.published',
  draft: 'status.offer.draft',
  stopped: 'status.offer.stopped',
  active: 'status.plan.active',
  inactive: 'status.plan.inactive',
  expired: 'status.card.expired',
  unassigned: 'status.card.unassigned',
  blocked: 'status.card.blocked',
  disabled: 'status.card.disabled',
  replaced: 'status.card.replaced',
  revoked: 'status.card.revoked',
  suspended: 'status.subscription.suspended',
  terminated: 'status.subscription.terminated',
  instock: 'cards.stock.InStock',
  lowstock: 'cards.stock.LowStock',
  outofstock: 'enum.outOfStock',
  guaranteed: 'enum.guaranteed',
  dynamicoffer: 'enum.dynamicOffer',
  legacy: 'enum.legacy',
  cash: 'enum.cash',
  digital: 'enum.digital',
  pending: 'enum.pending',
  completed: 'enum.completed',
  cancelled: 'enum.cancelled',
  canceled: 'enum.cancelled',
  confirmed: 'enum.confirmed',
  current: 'enum.current',
  future: 'enum.future',
  true: 'enum.yes',
  false: 'enum.no',
};

const MAX_VISIBLE_COLS = 7;

interface ReportGrid {
  columns: ReportColumn[];
  visible: ReportColumn[];
  hidden: string[];
  toggles: ToggleCol[];
  /** Column whose value is shown as the row's highlighted pill. */
  valueKey: string;
}
