import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { ActionDef, ActionId, SubActionRunner } from '../../core/actions';
import { MenuAction } from '../../ui/menu.component';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Loader } from '../../core/loader';
import { Loc, Payment, PeriodBenefit, Redemption, SubscriptionDetail, SubscriptionRow } from '../../core/models';
import { groupByCategory } from '../../core/benefits';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

@Component({
  selector: 'sx-subscriptions-page',
  template: `
    <div class="sx-page page-pink">
      <sx-head [title]="'subs.title' | t" [subtitle]="'subs.subtitle' | t" icon="subscriptions" [count]="list.total ? (list.total | snum) : ''"></sx-head>

      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'subs.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'subs.status' | t"></app-pick></div>
      </div></div>

      <section class="card sx-panel">
        <div class="sx-panel-head"><h2>{{ 'subs.pending' | t }}</h2><span>{{ pending.total | snum }}</span></div>
        <div class="sx-filters">
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="pending.search" (ngModelChange)="pending.onSearch()" [placeholder]="'pending.search' | t" />
          </label>
          <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="pending.filters['planId']" (ngModelChange)="pending.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        </div>
        <sx-state *ngIf="pending.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="pending.reload()"></sx-state>
        <sx-state *ngIf="pending.empty" [compact]="true" code="EMPTY"></sx-state>
        <article class="sx-rec" *ngFor="let row of pending.items">
          <div class="sx-rec-top">
            <div class="sx-rec-title"><b>{{ row.customerName }}</b><small>{{ row.plan | loc }}</small><small *ngIf="row.phone" dir="ltr">{{ row.phone }}</small></div>
            <b>{{ row.amount | money }}</b>
          </div>
          <p class="sx-hint" *ngIf="row.availableCards !== undefined">{{ 'pending.stock' | t }}: {{ row.availableCards | snum }}<ng-container *ngIf="row.stockStatus"> · {{ row.stockStatus }}</ng-container></p>
          <footer class="sx-rec-foot">
            <span>{{ row.date | sdatetime }}</span>
            <span class="sx-row-actions">
              <button *ngIf="row.canConfirm" type="button" class="btn btn-ghost" (click)="cancelPending(row)">{{ 'ops.cancelPending.confirm' | t }}</button>
              <button *ngIf="row.canConfirm" type="button" class="btn" (click)="confirm(row)">{{ 'ops.confirmPayment.confirm' | t }}</button>
            </span>
          </footer>
        </article>
        <footer class="sx-pager" *ngIf="pending.total > 0">
          <span class="sx-pager-info">{{ 'pager.showing' | t: { from: i18n.num((pending.page - 1) * pending.pageSize + 1), to: i18n.num(pending.page * pending.pageSize < pending.total ? pending.page * pending.pageSize : pending.total), total: i18n.num(pending.total) } }}</span>
          <nav class="sx-pager-nav">
            <button type="button" class="btn btn-icon" [disabled]="pending.page <= 1 || pending.loading" (click)="pending.goTo(pending.page - 1)"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon></button>
            <span class="sx-pager-page">{{ 'pager.page' | t: { page: pending.page, pages: pending.pages } }}</span>
            <button type="button" class="btn btn-icon" [disabled]="pending.page >= pending.pages || pending.loading" (click)="pending.goTo(pending.page + 1)"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
          </nav>
        </footer>
      </section>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <strong *ngSwitchCase="'customer'">{{ row.customerName || '—' }}</strong>
            <span *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}<small class="sx-sub" *ngIf="row.currentPlan">{{ 'subs.currentPlan' | t }}: {{ row.currentPlan | loc }}</small></span>
            <span *ngSwitchCase="'card'">{{ row.cardNumber || '—' }}</span>
            <span *ngSwitchCase="'period'">{{ row.startDate | sdate }} – {{ row.endDate | sdate }}<small class="sx-sub">{{ row.remainingDays === null ? '—' : ('common.days' | t: { n: row.remainingDays }) }}</small></span>
            <span *ngSwitchCase="'paid'">{{ row.paidAmount | money }}<small class="sx-sub" *ngIf="row.recordedPrice != null">{{ 'subs.recordedPrice' | t }}: {{ row.recordedPrice | money }}</small></span>
            <sx-badge *ngSwitchCase="'status'" kind="subscription" [value]="row.status"></sx-badge>
            <span *ngSwitchCase="'agreement'">{{ row.agreementStatus ? (('subs.agreement.' + row.agreementStatus) | t) : '—' }}</span>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <sx-menu [actions]="row.flags | actions: 'subscription'" (pick)="run($event, row)"></sx-menu>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec is-click has-menu" [class.is-quiet]="row.status === 'terminated' || row.status === 'expired'" tabindex="0" (click)="open(row)" (keydown.enter)="open(row)">
            <div class="sx-rec-top">
              <i class="sx-rec-mark" aria-hidden="true">{{ row.customerName.charAt(0) }}</i>
              <div class="sx-rec-title"><b>{{ row.customerName }}</b><small dir="ltr" class="sx-num">{{ row.phone }}</small></div>
              <sx-badge class="sx-rec-end" kind="subscription" [value]="row.status"></sx-badge>
              <small>{{ row.agreementStatus ? (('subs.agreement.' + row.agreementStatus) | t) : '—' }}</small>
            </div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ row.plan | loc }}</dd></div>
              <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ row.merchant | loc }}</dd></div>
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code" *ngIf="row.cardNumber; else missingCard">{{ row.cardNumber }}</code><ng-template #missingCard>—</ng-template></dd></div>
              <div><dt>{{ 'subs.paid' | t }}</dt><dd class="sx-num">{{ row.paidAmount | money }}</dd></div>
            </dl>
            <div class="sx-rec-meter">
              <span class="sx-meter" *ngIf="row.startDate && row.endDate" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="progress(row)"><i [style.width.%]="progress(row)"></i></span>
              <div>
                <span>{{ row.startDate | sdate }} – {{ row.endDate | sdate }}</span>
                <span>{{ 'subs.remaining' | t }}: <b>{{ row.remainingDays === null ? '—' : ('common.days' | t: { n: row.remainingDays }) }}</b></span>
              </div>
            </div>
            <footer class="sx-rec-foot">
              <span>{{ 'subs.end' | t }}: {{ row.endDate | sdate }}</span>
              <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <sx-menu [actions]="row.flags | actions: 'subscription'" (pick)="run($event, row)"></sx-menu>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class SubscriptionsPageComponent implements OnInit {
  readonly list: PagedList<SubscriptionRow>;
  readonly pending: PagedList<Payment>;
  cols: TableCol[] = [];
  planOptions: PickOption[] = [];
  statusOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly router: Router,
    readonly i18n: I18nService,
    private readonly ops: SubOpsService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.subscriptions(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all' });
    this.pending = new PagedList((query) => this.api.pendingPayments(query), destroyRef, scope, { merchant: true, dates: true }, { planId: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (this.list.filters['planId'] !== 'all') {
        this.list.setFilter('planId', 'all');
      }
      if (this.pending.filters['planId'] !== 'all') {
        this.pending.setFilter('planId', 'all');
      }
      this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
    });
  }

  confirm(row: Payment): void {
    void this.ops.confirmPayment(row).then((ok) => {
      if (ok) this.pending.reload();
    });
  }

  cancelPending(row: Payment): void {
    void this.ops.cancelPending(row).then((ok) => {
      if (ok) {
        this.pending.reload();
        this.list.reload();
      }
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'customer', label: t('subs.customerName') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'plan', label: t('subs.historicalPlan'), hide: 'md' },
      { key: 'card', label: t('common.cardNumber'), nowrap: true },
      { key: 'period', label: t('subs.period') },
      { key: 'paid', label: t('subs.paid'), hide: 'lg', align: 'end' },
      { key: 'status', label: t('subs.status') },
      { key: 'agreement', label: t('subs.agreement'), hide: 'md' },
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      ...(['pendingPayment', 'active', 'expired', 'cancelled', 'terminated'] as const).map((value) => ({ value, label: t(`status.subscription.${value}`) })),
    ];
    this.lookups.load().subscribe(() => (this.planOptions = this.lookups.planOptions(this.scope.merchantId, true)));
    this.list.start();
    this.pending.start();
  }

  open(row: SubscriptionRow): void {
    void this.router.navigate(['/subscriptions/subscriptions', row.id]);
  }

  /** Share of the period already used, for the bar only (the Backend owns the real dates). */
  progress(row: SubscriptionRow): number {
    const start = Date.parse(row.startDate);
    const end = Date.parse(row.endDate);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)));
  }

  async run(action: MenuAction | ActionDef, row: SubscriptionRow): Promise<void> {
    const card = await this.cardId(row);
    if (await this.runner.run(action.id as ActionId, { subscriptionId: row.id, cardId: card, cardNumber: row.cardNumber, customerName: row.customerName, merchantId: row.merchantId })) {
      this.list.reload();
    }
  }

  /** Subscription rows carry the card number only; card-level actions need its id, so it is resolved on demand. */
  private cardId(row: SubscriptionRow): Promise<string> {
    return new Promise((resolve) => this.api.subscription(row.id).subscribe({ next: (detail) => resolve(detail.card.id), error: () => resolve('') }));
  }
}

type DetailTab = 'overview' | 'benefits' | 'periods' | 'payments' | 'redemptions' | 'replacements' | 'activity';

@Component({
  selector: 'sx-subscription-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/subscriptions"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'subs.back' | t }}</a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <div *ngIf="!loader.data" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

        <ng-container *ngIf="loader.data as sub">
          <header class="sx-record">
            <div>
              <h1>{{ sub.customerName || '—' }}</h1>
              <p>{{ 'subs.historicalPlan' | t }}: {{ sub.plan | loc }} · {{ sub.merchant | loc }}</p>
              <p *ngIf="sub.currentPlan">{{ 'subs.currentPlan' | t }}: {{ sub.currentPlan | loc }}</p>
              <p dir="ltr">{{ sub.customer.phone || '—' }}</p>
            </div>
            <div class="sx-record-badges">
              <div><small>{{ 'subs.subStatus' | t }}</small><sx-badge kind="subscription" [value]="sub.status"></sx-badge></div>
              <div><small>{{ 'subs.agreement' | t }}</small><span>{{ sub.agreementStatus ? (('subs.agreement.' + sub.agreementStatus) | t) : '—' }}</span></div>
              <div><small>{{ 'subs.planStatus' | t }}</small><sx-badge kind="plan" [value]="sub.planStatus"></sx-badge></div>
              <div><small>{{ 'subs.cardStatus' | t }}</small><sx-badge *ngIf="sub.cardStatus; else missingStatus" kind="card" [value]="sub.cardStatus"></sx-badge><ng-template #missingStatus>—</ng-template></div>
            </div>
          </header>
          <section class="sx-dash-split">
            <dl class="sx-metric-list">
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd>{{ sub.cardNumber || '—' }}</dd></div>
              <div><dt>{{ 'subs.start' | t }}</dt><dd>{{ sub.startDate | sdate }}</dd></div>
              <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ sub.endDate | sdate }}</dd></div>
              <div><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ sub.remainingDays === null ? '—' : ('common.days' | t: { n: sub.remainingDays }) }}</dd></div>
              <div><dt>{{ 'subs.paid' | t }}</dt><dd>{{ sub.paidAmount | money }}</dd></div>
              <div><dt>{{ 'subs.recordedPrice' | t }}</dt><dd>{{ sub.recordedPrice | money }}</dd></div>
              <div><dt>{{ 'subs.recordedDuration' | t }}</dt><dd>{{ sub.recordedDurationDays == null ? '—' : ('common.days' | t: { n: sub.recordedDurationDays }) }}</dd></div>
              <div><dt>{{ 'subs.renewal' | t }}</dt><dd>{{ (sub.flags.canRenew ? 'subs.renewalYes' : 'subs.renewalNo') | t }}<small class="sx-sub" *ngIf="sub.renewalUnavailableReason">{{ sub.renewalUnavailableReason }}</small></dd></div>
            </dl>
            <div class="sx-action-row" *ngIf="(sub.flags | actions: 'subscription').length">
              <button *ngFor="let action of sub.flags | actions: 'subscription'" type="button" class="btn btn-ghost" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="run(action, sub)">
                <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
              </button>
            </div>
          </section>

          <div class="sx-banner" *ngFor="let reason of sub.reasons" [ngClass]="'tone-warn'"><sx-icon name="info"></sx-icon><span>{{ reason.message }}</span></div>

          <nav class="sx-tabs" role="tablist">
            <button *ngFor="let item of tabs" type="button" role="tab" [class.on]="tab === item" [attr.aria-selected]="tab === item" (click)="tab = item">{{ 'subs.tab.' + item | t }}</button>
          </nav>

          <ng-container [ngSwitch]="tab">
            <section *ngSwitchCase="'overview'" class="sx-grid sx-grid-2">
              <article class="card sx-panel">
                <div class="sx-panel-head"><h2>{{ 'subs.customerInfo' | t }}</h2></div>
                <dl class="sx-kv is-grid">
                  <div><dt>{{ 'common.name' | t }}</dt><dd>{{ sub.customer.name || '—' }}</dd></div>
                  <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ sub.customer.phone || '—' }}</span></dd></div>
                  <div><dt>{{ 'customers.subscriptions' | t }}</dt><dd>{{ sub.customer.subscriptionsCount | snum }}</dd></div>
                  <div><dt>{{ 'common.created' | t }}</dt><dd>{{ sub.customer.createdAt | sdate }}</dd></div>
                </dl>
                <a class="sx-link" [routerLink]="['/subscriptions/customers', sub.customer.id]">{{ 'subs.openCustomer' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
              </article>
              <article class="card sx-panel">
                <div class="sx-panel-head"><h2>{{ 'subs.cardInfo' | t }}</h2></div>
                <dl class="sx-kv is-grid">
                  <div><dt>{{ 'common.cardNumber' | t }}</dt><dd>{{ sub.card.cardNumber || '—' }}</dd></div>
                  <div><dt>{{ 'common.status' | t }}</dt><dd><sx-badge *ngIf="sub.card.status; else noCardStatus" kind="card" [value]="sub.card.status"></sx-badge><ng-template #noCardStatus>—</ng-template></dd></div>
                  <div><dt>{{ 'cards.batch' | t }}</dt><dd>{{ sub.card.batchCode || '—' }}</dd></div>
                  <div><dt>{{ 'cards.activation' | t }}</dt><dd>{{ sub.card.activationDate | sdate }}</dd></div>
                </dl>
                <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'subs.rules' | t }}</span></div>
              </article>
            </section>

            <!-- Read-only: benefits are registered only from a card scan. -->
            <section *ngSwitchCase="'benefits'" class="sx-stack">
              <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'subs.benefitsReadOnly' | t }}</span></div>
              <sx-state *ngIf="sub.benefits === null" [compact]="true" code="UNKNOWN" [message]="'subs.benefitsUnavailable' | t"></sx-state>
              <sx-state *ngIf="sub.benefits?.length === 0" [compact]="true" code="EMPTY" [message]="'subs.noCurrentPeriod' | t"></sx-state>
              <sx-membership-content *ngIf="sub.benefits?.length" [benefits]="sub.benefits" [branches]="branchChoices"></sx-membership-content>
            </section>

            <section *ngSwitchCase="'periods'" class="sx-stack">
              <article class="card sx-panel" *ngFor="let kind of periodKinds">
                <div class="sx-panel-head"><h2>{{ 'subs.period.' + kind | t }}</h2><span>{{ countOf(sub, kind) | snum }}</span></div>
                <div class="sx-scroll" *ngIf="countOf(sub, kind); else noPeriods">
                  <table class="sx-table">
                    <thead><tr><th>{{ 'subs.start' | t }}</th><th>{{ 'subs.end' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th><th>{{ 'benefit.title' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
                    <tbody>
                      <ng-container *ngFor="let p of sub.periods">
                        <tr *ngIf="p.kind === kind">
                          <td>{{ p.startDate | sdate }}</td><td>{{ p.endDate | sdate }}</td><td class="align-end">{{ p.amount | money }}</td>
                          <td>
                            <span class="sx-tags" *ngIf="p.benefits?.length; else noBenefits"><span class="sx-tag" *ngFor="let b of p.benefits">{{ b.name | loc }}</span></span>
                            <ng-template #noBenefits>—</ng-template>
                          </td>
                          <td><sx-badge kind="period" [value]="p.kind"></sx-badge></td>
                        </tr>
                      </ng-container>
                    </tbody>
                  </table>
                </div>
                <ng-template #noPeriods><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
              </article>
            </section>

            <article *ngSwitchCase="'payments'" class="card sx-panel">
              <sx-table [list]="payments" [cols]="payCols">
                <ng-template #cell let-row let-col="col">
                  <ng-container [ngSwitch]="col.key">
                    <span *ngSwitchCase="'reference'"><code class="sx-code">{{ row.reference }}</code></span>
                    <span *ngSwitchCase="'date'">{{ row.date | sdatetime }}</span>
                    <sx-badge *ngSwitchCase="'operation'" kind="operation" [value]="row.operation"></sx-badge>
                    <span *ngSwitchCase="'amount'">{{ row.amount | money }}</span>
                    <span *ngSwitchCase="'branch'">{{ row.branch | loc }}</span>
                    <span *ngSwitchCase="'by'">{{ row.performedBy || '—' }}</span>
                    <sx-badge *ngSwitchCase="'status'" kind="payment" [value]="row.status"></sx-badge>
                  </ng-container>
                </ng-template>
              </sx-table>
            </article>

            <article *ngSwitchCase="'redemptions'" class="card sx-panel">
              <sx-table [list]="redemptions" [cols]="redCols">
                <ng-template #cell let-row let-col="col">
                  <ng-container [ngSwitch]="col.key">
                    <span *ngSwitchCase="'at'">{{ row.at | sdatetime }}</span>
                    <span *ngSwitchCase="'benefit'">{{ row.benefit ? (row.benefit | loc) : '—' }}</span>
                    <span *ngSwitchCase="'branch'">{{ row.branch | loc }}</span>
                    <span *ngSwitchCase="'by'">{{ row.performedBy || '—' }}</span>
                    <span *ngSwitchCase="'card'">{{ row.cardNumber || '—' }}</span>
                    <sx-badge *ngSwitchCase="'status'" kind="redemption" [value]="row.status"></sx-badge>
                  </ng-container>
                </ng-template>
              </sx-table>
            </article>

            <article *ngSwitchCase="'replacements'" class="card sx-panel">
              <div class="sx-scroll" *ngIf="sub.replacements.length; else none">
                <table class="sx-table">
                  <thead><tr><th>{{ 'subs.oldCard' | t }}</th><th>{{ 'subs.newCard' | t }}</th><th>{{ 'common.reason' | t }}</th><th>{{ 'common.by' | t }}</th><th>{{ 'common.dateTime' | t }}</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let r of sub.replacements">
                      <td><code class="sx-code">{{ r.oldCardNumber }}</code></td><td><code class="sx-code">{{ r.newCardNumber }}</code></td><td>{{ r.reason }}</td><td>{{ r.performedBy }}</td><td>{{ r.at | sdatetime }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <ng-template #none><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
            </article>

            <article *ngSwitchCase="'activity'" class="card sx-panel">
              <ol class="sx-timeline" *ngIf="sub.activity.length; else none">
                <li *ngFor="let a of sub.activity">
                  <span class="dot"></span>
                  <div>
                    <b>{{ 'audit.op.' + a.operation | t }}</b>
                    <small>{{ a.at | sdatetime }} · {{ a.performedBy }}</small>
                    <p *ngIf="a.previousStatus || a.newStatus">{{ a.previousStatus | statusText }} → {{ a.newStatus | statusText }}</p>
                    <p *ngIf="a.reason" class="sx-reason">{{ a.reason }}</p>
                  </div>
                </li>
              </ol>
              <ng-template #none><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
            </article>
          </ng-container>
        </ng-container>
      </ng-container>
    </div>
  `,
})
export class SubscriptionDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<SubscriptionDetail>();
  readonly tabs: DetailTab[] = ['overview', 'benefits', 'periods', 'payments', 'redemptions', 'replacements', 'activity'];
  readonly periodKinds = ['current', 'future', 'previous'] as const;
  tab: DetailTab = 'overview';
  payments!: PagedList<Payment>;
  redemptions!: PagedList<Redemption>;
  payCols: TableCol[] = [];
  redCols: TableCol[] = [];
  branchChoices: { id: string; name: Loc }[] = [];
  private id = '';
  private historyStarted = false;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly runner: SubActionRunner,
    readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.payments = new PagedList((query) => this.api.payments({ ...query, subscriptionId: this.id }), destroyRef, scope, { merchant: true });
    this.redemptions = new PagedList((query) => this.api.redemptions({ ...query, subscriptionId: this.id }), destroyRef, scope, { merchant: true });
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    const t = (key: string) => this.i18n.t(key);
    this.payCols = [
      { key: 'reference', label: t('common.reference') },
      { key: 'date', label: t('common.date') },
      { key: 'operation', label: t('common.operation') },
      { key: 'amount', label: t('common.amount') },
      { key: 'branch', label: t('common.branch') },
      { key: 'by', label: t('common.by') },
      { key: 'status', label: t('common.status') },
    ];
    this.redCols = [
      { key: 'at', label: t('common.dateTime') },
      { key: 'benefit', label: t('benefit.one') },
      { key: 'branch', label: t('common.branch') },
      { key: 'by', label: t('common.by') },
      { key: 'card', label: t('common.cardNumber') },
      { key: 'status', label: t('common.status') },
    ];
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.subscription(this.id), (detail) => {
      if (!detail.merchantId) return;
      this.api.merchantBranches(detail.merchantId).subscribe({
        next: (rows) => (this.branchChoices = rows),
        error: () => (this.branchChoices = []),
      });
    });
    if (!this.historyStarted) {
      this.historyStarted = true;
      this.payments.start();
      this.redemptions.start();
    } else {
      this.payments.reload();
      this.redemptions.reload();
    }
  }

  /** Share of the current period already used, for the progress bar only (the Backend owns the real dates). */
  progress(sub: SubscriptionDetail): number {
    const start = Date.parse(sub.startDate);
    const end = Date.parse(sub.endDate);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)));
  }

  countOf(sub: SubscriptionDetail, kind: 'current' | 'future' | 'previous'): number {
    return sub.periods.filter((period) => period.kind === kind).length;
  }

  benefitGroups(sub: SubscriptionDetail, offers: boolean): { name: string; items: PeriodBenefit[] }[] {
    const rows = (sub.benefits ?? []).filter((benefit) => offers === !!benefit.offerId);
    return groupByCategory(rows, this.i18n, 'scan.uncategorized');
  }

  async run(action: MenuAction | ActionDef, sub: SubscriptionDetail): Promise<void> {
    if (await this.runner.run(action.id as ActionId, { subscriptionId: sub.id, cardId: sub.card.id, cardNumber: sub.cardNumber, customerName: sub.customerName, merchantId: sub.merchantId })) {
      this.load();
    }
  }
}
