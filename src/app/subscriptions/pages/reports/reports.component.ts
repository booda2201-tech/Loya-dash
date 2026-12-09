import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { ListQuery, Loc, ReportColumn, ReportResult, ReportType } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';
import { ChartSeries, CompareRow } from '../../ui/charts.component';

const REPORTS: { type: ReportType; icon: string }[] = [
  { type: 'sales', icon: 'payments' },
  { type: 'revenue', icon: 'spark' },
  { type: 'renewals', icon: 'renew' },
  { type: 'redemptions', icon: 'redeem' },
  { type: 'merchantPerformance', icon: 'store' },
  { type: 'branchPerformance', icon: 'store' },
  { type: 'cashierPerformance', icon: 'cashier' },
  { type: 'cardInventory', icon: 'card' },
  { type: 'expiring', icon: 'calendar' },
];

const REPORT_GROUPS: { id: string; types: ReportType[] }[] = [
  { id: 'sales', types: ['sales', 'revenue', 'renewals', 'redemptions'] },
  { id: 'performance', types: ['merchantPerformance', 'branchPerformance', 'cashierPerformance'] },
  { id: 'ops', types: ['cardInventory', 'expiring'] },
];

interface RankRow {
  label: string;
  hint: string;
  value: string;
  share: number;
  extras: { label: string; text: string }[];
}

@Component({
  selector: 'sx-reports-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'reports.title' | t" [subtitle]="'reports.subtitle' | t">
        <button type="button" class="btn btn-ghost" disabled [attr.title]="'reports.exportSoon' | t"><sx-icon name="download"></sx-icon>{{ 'reports.export' | t }}</button>
      </sx-head>

      <sx-scope></sx-scope>

      <nav class="sx-report-nav" aria-label="reports">
        <section *ngFor="let group of groups" class="sx-report-group">
          <small>{{ 'reports.group.' + group.id | t }}</small>
          <div class="sx-report-tiles">
            <a *ngFor="let r of ofGroup(group.types)" [routerLink]="['/subscriptions/reports', r.type]" class="sx-report-tile" [class.on]="r.type === type">
              <sx-icon [name]="r.icon"></sx-icon>
              <span>{{ 'reports.' + r.type | t }}</span>
            </a>
          </div>
        </section>
      </nav>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as report">
        <section class="sx-kpis sx-kpis-fit" *ngIf="report.summary.length" [class.is-busy]="loader.loading">
          <sx-stat *ngFor="let s of report.summary; let i = index" [label]="s.label | loc" [value]="s.kind === 'money' ? i18n.money(s.value) : i18n.num(s.value)" [icon]="currentIcon" [tone]="s.kind === 'money' ? 'brand' : (i ? 'ok' : 'info')"></sx-stat>
        </section>

        <article class="card sx-panel" *ngIf="metric && report.rows.length" [class.is-busy]="loader.loading">
          <div class="sx-panel-head">
            <h2>{{ metric.label | loc }}</h2>
            <nav class="sx-pills is-compact" *ngIf="metrics.length > 1" aria-label="metric">
              <button *ngFor="let m of metrics" type="button" class="sx-pill" [class.on]="m.key === metricKey" (click)="pickMetric(m.key)">{{ m.label | loc }}</button>
            </nav>
          </div>
          <sx-line-chart *ngIf="trend; else bars" [labels]="labels" [series]="series" [label]="metric.label | loc"></sx-line-chart>
          <ng-template #bars><sx-compare [rows]="compareRows"></sx-compare></ng-template>
        </article>

        <article class="card sx-panel" [class.is-busy]="loader.loading">
          <div class="sx-panel-head">
            <h2>{{ trend ? ('reports.byDay' | t) : ('reports.ranked' | t) }}</h2>
            <span>{{ i18n.num(report.rows.length) }} {{ 'reports.rows' | t }}</span>
          </div>
          <ol class="sx-rank" *ngIf="ranked.length; else empty">
            <li *ngFor="let row of pageRows; let i = index" [class.is-lead]="rankPage === 1 && i < 3">
              <span class="sx-rank-n">{{ i18n.num((rankPage - 1) * rankSize + i + 1) }}</span>
              <div class="sx-rank-who">
                <b>{{ row.label }}</b>
                <small *ngIf="row.hint">{{ row.hint }}</small>
              </div>
              <strong class="sx-rank-value">{{ row.value }}</strong>
              <span class="sx-meter"><i [style.width.%]="row.share"></i></span>
              <span class="sx-rank-extras" *ngIf="row.extras.length">
                <em *ngFor="let extra of row.extras">{{ extra.label }} <b>{{ extra.text }}</b></em>
              </span>
            </li>
          </ol>
          <footer class="sx-pager" *ngIf="rankPages > 1">
            <span class="sx-pager-info">{{ 'pager.showing' | t: { from: i18n.num((rankPage - 1) * rankSize + 1), to: i18n.num(min(ranked.length, rankPage * rankSize)), total: i18n.num(ranked.length) } }}</span>
            <nav class="sx-pager-nav" [attr.aria-label]="'pager.nav' | t">
              <button type="button" class="btn btn-icon" [disabled]="rankPage <= 1" (click)="rankPage = rankPage - 1" [attr.aria-label]="'pager.prev' | t">
                <sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>
              </button>
              <span class="sx-pager-page">{{ 'pager.page' | t: { page: rankPage, pages: rankPages } }}</span>
              <button type="button" class="btn btn-icon" [disabled]="rankPage >= rankPages" (click)="rankPage = rankPage + 1" [attr.aria-label]="'pager.next' | t">
                <sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon>
              </button>
            </nav>
          </footer>
          <ng-template #empty><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
        </article>
      </ng-container>
    </div>
  `,
})
export class ReportsPageComponent implements OnInit {
  readonly reports = REPORTS;
  readonly groups = REPORT_GROUPS;
  readonly loader = new Loader<ReportResult>();
  type: ReportType = 'sales';
  metrics: ReportColumn[] = [];
  metricKey = '';
  trend = false;
  peak = 1;
  labels: string[] = [];
  series: ChartSeries[] = [];
  compareRows: CompareRow[] = [];
  ranked: RankRow[] = [];
  rankPage = 1;
  readonly rankSize = 10;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly scope: SubScopeService,
    readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.load());
    destroyRef.onDestroy(() => this.loader.destroy());
  }

  get metric(): ReportColumn | undefined {
    return this.metrics.find((m) => m.key === this.metricKey);
  }

  get pageRows(): RankRow[] {
    return this.ranked.slice((this.rankPage - 1) * this.rankSize, this.rankPage * this.rankSize);
  }

  get rankPages(): number {
    return Math.max(1, Math.ceil(this.ranked.length / this.rankSize));
  }

  min(a: number, b: number): number {
    return Math.min(a, b);
  }

  get currentIcon(): string {
    return REPORTS.find((item) => item.type === this.type)?.icon ?? 'reports';
  }

  ofGroup(types: ReportType[]): { type: ReportType; icon: string }[] {
    return this.reports.filter((item) => types.includes(item.type));
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const value = params.get('type') as ReportType | null;
      this.type = REPORTS.some((r) => r.type === value) ? (value as ReportType) : 'sales';
      this.metricKey = '';
      this.loader.clear();
      this.load();
    });
  }

  load(): void {
    const scoped = this.scope.query();
    const query: ListQuery = { page: 1, pageSize: 100 };
    if (scoped.merchantId) {
      query.merchantId = scoped.merchantId;
    }
    if (scoped.branchId) {
      query.branchId = scoped.branchId;
    }
    if (scoped.from) {
      query.from = scoped.from;
    }
    if (scoped.to) {
      query.to = scoped.to;
    }
    this.loader.run(this.api.report(this.type, query), (report) => this.build(report));
  }

  pickMetric(key: string): void {
    this.metricKey = key;
    this.chart();
  }

  private build(report: ReportResult): void {
    this.metrics = report.columns.filter((c) => c.kind === 'money' || c.kind === 'number');
    if (!this.metrics.some((m) => m.key === this.metricKey)) {
      this.metricKey = (this.metrics.find((m) => m.kind === 'money') ?? this.metrics[0])?.key ?? '';
    }
    this.chart();
  }

  /** A report with a date column becomes a trend line; any other report becomes ranked bars. */
  private chart(): void {
    const report = this.loader.data;
    const metric = this.metric;
    this.labels = [];
    this.series = [];
    this.compareRows = [];
    this.ranked = [];
    this.rankPage = 1;
    this.peak = 1;
    if (!report || !metric) {
      return;
    }

    const color = 'var(--sx-pink)';
    const name = this.i18n.loc(metric.label);
    const valueOf = (row: ReportResult['rows'][number]) => Number(row[metric.key]) || 0;
    this.peak = Math.max(1, ...report.rows.map(valueOf));

    const dateColumn = report.columns.find((c) => c.kind === 'date');
    this.trend = !!dateColumn;
    const labelColumn = report.columns.find((c) => c.kind === 'text' || c.kind === 'loc');
    const hintColumn = report.columns.find((c) => c !== labelColumn && c !== dateColumn && (c.kind === 'text' || c.kind === 'loc'));
    const extraCols = report.columns.filter((c) => c.key !== metric.key && c !== labelColumn && c !== hintColumn && (c.kind === 'number' || c.kind === 'money'));
    const ordered = dateColumn
      ? [...report.rows].sort((a, b) => String(b[dateColumn.key]).localeCompare(String(a[dateColumn.key])))
      : [...report.rows].sort((a, b) => valueOf(b) - valueOf(a));

    this.ranked = ordered.map((row) => {
      const amount = valueOf(row);
      return {
        label: dateColumn ? this.format(row[dateColumn.key], 'date') : labelColumn ? this.format(row[labelColumn.key], labelColumn.kind) : '',
        hint: hintColumn ? this.format(row[hintColumn.key], hintColumn.kind) : '',
        value: this.format(row[metric.key], metric.kind),
        share: amount > 0 ? Math.max(6, (amount / this.peak) * 100) : 0,
        extras: extraCols.map((c) => ({ label: this.i18n.loc(c.label), text: this.format(row[c.key], c.kind) })),
      };
    });

    if (dateColumn) {
      const byDate = [...report.rows].sort((a, b) => String(a[dateColumn.key]).localeCompare(String(b[dateColumn.key])));
      this.labels = byDate.map((row) => this.i18n.dayMonth(String(row[dateColumn.key])));
      this.series = [{ name, color, values: byDate.map(valueOf) }];
      return;
    }

    this.compareRows = ordered.slice(0, 8).map((row) => ({
      label: labelColumn ? this.format(row[labelColumn.key], labelColumn.kind) : '',
      values: [{ name, color, value: valueOf(row), text: this.format(row[metric.key], metric.kind) }],
    }));
  }

  format(value: string | number | Loc | undefined, kind: string): string {
    if (value === undefined || value === null) {
      return '—';
    }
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
