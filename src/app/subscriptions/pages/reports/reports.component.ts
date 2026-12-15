import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { ListQuery, Loc, ReportResult, ReportType } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';

const REPORTS: { type: ReportType; icon: string }[] = [
  { type: 'sales', icon: 'payments' },
  { type: 'revenue', icon: 'spark' },
  { type: 'renewals', icon: 'renew' },
  { type: 'redemptions', icon: 'redeem' },
  { type: 'benefitUsage', icon: 'gift' },
  { type: 'merchantPerformance', icon: 'store' },
  { type: 'branchPerformance', icon: 'store' },
  { type: 'cashierPerformance', icon: 'cashier' },
  { type: 'cardInventory', icon: 'card' },
  { type: 'expiring', icon: 'calendar' },
];

@Component({
  selector: 'sx-reports-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'reports.title' | t" [subtitle]="'reports.subtitle' | t">
        <button type="button" class="btn btn-ghost" disabled [attr.title]="'reports.exportSoon' | t"><sx-icon name="download"></sx-icon>{{ 'reports.export' | t }}</button>
      </sx-head>

      <nav class="sx-report-nav" aria-label="reports">
        <div class="sx-report-tiles">
          <a *ngFor="let r of reports" [routerLink]="['/subscriptions/reports', r.type]" class="sx-report-tile" [class.on]="r.type === type">
            <sx-icon [name]="r.icon"></sx-icon>
            <span>{{ 'reports.' + r.type | t }}</span>
          </a>
        </div>
      </nav>

      <sx-scope></sx-scope>
      <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'reports.preliminary' | t }}</span></div>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as report">
        <section class="sx-kpis sx-kpis-fit" *ngIf="report.summary.length" [class.is-busy]="loader.loading">
          <sx-stat *ngFor="let s of report.summary" [label]="s.label | loc" [value]="s.kind === 'money' ? i18n.money(s.value) : i18n.num(s.value)" icon="reports"></sx-stat>
        </section>
        <article class="card sx-panel" [class.is-busy]="loader.loading">
          <div class="sx-scroll" *ngIf="report.rows.length; else empty">
            <table class="sx-table">
              <thead><tr><th *ngFor="let c of report.columns" [class.align-end]="c.kind === 'number' || c.kind === 'money'">{{ c.label | loc }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let row of report.rows">
                  <td *ngFor="let c of report.columns" [class.align-end]="c.kind === 'number' || c.kind === 'money'">{{ format(row[c.key], c.kind) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ng-template #empty><sx-state code="EMPTY_FILTERED"></sx-state></ng-template>
        </article>
      </ng-container>
    </div>
  `,
})
export class ReportsPageComponent implements OnInit {
  readonly reports = REPORTS;
  readonly loader = new Loader<ReportResult>();
  type: ReportType = 'sales';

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

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const value = params.get('type') as ReportType | null;
      this.type = REPORTS.some((r) => r.type === value) ? (value as ReportType) : 'sales';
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
    this.loader.run(this.api.report(this.type, query));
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
