import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { ActionDef, SubActionRunner } from '../../core/actions';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Loader } from '../../core/loader';
import { SubscriptionDetail, SubscriptionRow } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

@Component({
  selector: 'sx-subscriptions-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'subs.title' | t" [subtitle]="'subs.subtitle' | t"></sx-head>

      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'subs.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'subs.status' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="todayOptions" [ngModel]="list.filters['today']" (ngModelChange)="list.setFilter('today', $event)" [placeholder]="'subs.today' | t"></app-pick></div>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'customer'"><strong>{{ row.customerName }}</strong></ng-container>
            <ng-container *ngSwitchCase="'phone'"><span dir="ltr" class="sx-num">{{ row.phone }}</span></ng-container>
            <ng-container *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</ng-container>
            <ng-container *ngSwitchCase="'plan'">{{ row.plan | loc }}<sx-badge *ngIf="row.planStatus === 'inactive'" kind="plan" value="inactive"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'card'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'start'">{{ row.startDate | sdate }}</ng-container>
            <ng-container *ngSwitchCase="'end'">{{ row.endDate | sdate }}</ng-container>
            <ng-container *ngSwitchCase="'remaining'"><b>{{ row.remainingDays | snum }}</b></ng-container>
            <ng-container *ngSwitchCase="'paid'">{{ row.paidAmount | money }}</ng-container>
            <ng-container *ngSwitchCase="'status'"><sx-badge kind="subscription" [value]="row.status"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'today'"><sx-badge kind="today" [value]="row.todayRedemption"></sx-badge></ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="open(row)"><sx-icon name="eye"></sx-icon></button>
            <sx-menu [actions]="row.flags | actions: 'subscription'" (pick)="run($event, row)"></sx-menu>
          </div>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class SubscriptionsPageComponent implements OnInit {
  readonly list: PagedList<SubscriptionRow>;
  cols: TableCol[] = [];
  planOptions: PickOption[] = [];
  statusOptions: PickOption[] = [];
  todayOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly router: Router,
    private readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.subscriptions(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all', today: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (this.list.filters['planId'] !== 'all') {
        this.list.setFilter('planId', 'all');
      }
      this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'customer', label: t('subs.customerName') },
      { key: 'phone', label: t('common.phone'), hide: 'md' },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'plan', label: t('common.plan'), hide: 'md' },
      { key: 'card', label: t('common.cardNumber'), nowrap: true },
      { key: 'start', label: t('subs.start'), hide: 'lg' },
      { key: 'end', label: t('subs.end'), hide: 'md' },
      { key: 'remaining', label: t('subs.remaining'), align: 'end' },
      { key: 'paid', label: t('subs.paid'), hide: 'lg', align: 'end' },
      { key: 'status', label: t('subs.status') },
      { key: 'today', label: t('subs.today'), hide: 'md' },
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      ...(['notStarted', 'active', 'expired', 'suspended', 'terminated'] as const).map((value) => ({ value, label: t(`status.subscription.${value}`) })),
    ];
    this.todayOptions = [
      { value: 'all', label: t('subs.todayAll') },
      ...(['available', 'redeemed', 'unavailable'] as const).map((value) => ({ value, label: t(`status.today.${value}`) })),
    ];
    this.lookups.load().subscribe(() => (this.planOptions = this.lookups.planOptions(this.scope.merchantId, true)));
    this.list.start();
  }

  open(row: SubscriptionRow): void {
    void this.router.navigate(['/subscriptions/subscriptions', row.id]);
  }

  async run(action: ActionDef, row: SubscriptionRow): Promise<void> {
    const card = await this.cardId(row);
    if (await this.runner.run(action.id, { subscriptionId: row.id, cardId: card, cardNumber: row.cardNumber, customerName: row.customerName, merchantId: row.merchantId })) {
      this.list.reload();
    }
  }

  /** Subscription rows carry the card number only; card-level actions need its id, so it is resolved on demand. */
  private cardId(row: SubscriptionRow): Promise<string> {
    return new Promise((resolve) => this.api.subscription(row.id).subscribe({ next: (detail) => resolve(detail.card.id), error: () => resolve('') }));
  }
}

type DetailTab = 'overview' | 'periods' | 'payments' | 'redemptions' | 'replacements' | 'activity';

@Component({
  selector: 'sx-subscription-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/subscriptions"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'subs.back' | t }}</a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>

      <ng-container *ngIf="!loader.error">
        <div *ngIf="!loader.data" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

        <ng-container *ngIf="loader.data as sub">
          <sx-head [title]="sub.customerName" [subtitle]="(sub.merchant | loc) + ' · ' + (sub.plan | loc)">
            <sx-menu [actions]="sub.flags | actions: 'subscription'" (pick)="run($event, sub)"></sx-menu>
          </sx-head>

          <section class="sx-trio">
            <article class="card"><small>{{ 'subs.cardStatus' | t }}</small><sx-badge kind="card" [value]="sub.cardStatus"></sx-badge><p>{{ 'subs.cardStatusHint' | t }}</p></article>
            <article class="card"><small>{{ 'subs.subStatus' | t }}</small><sx-badge kind="subscription" [value]="sub.status"></sx-badge><p>{{ 'subs.subStatusHint' | t }}</p></article>
            <article class="card"><small>{{ 'subs.planStatus' | t }}</small><sx-badge kind="plan" [value]="sub.planStatus"></sx-badge><p>{{ 'subs.planStatusHint' | t }}</p></article>
          </section>

          <div class="sx-banner" *ngFor="let reason of sub.reasons" [ngClass]="'tone-warn'"><sx-icon name="info"></sx-icon><span>{{ reason.message }}</span></div>

          <div class="sx-actions-bar" *ngIf="(sub.flags | actions: 'subscription').length">
            <button *ngFor="let action of sub.flags | actions: 'subscription'" type="button" class="btn btn-ghost" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="run(action, sub)">
              <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
            </button>
          </div>

          <nav class="sx-tabs" role="tablist">
            <button *ngFor="let item of tabs" type="button" role="tab" [class.on]="tab === item" [attr.aria-selected]="tab === item" (click)="tab = item">{{ 'subs.tab.' + item | t }}</button>
          </nav>

          <ng-container [ngSwitch]="tab">
            <section *ngSwitchCase="'overview'" class="sx-grid sx-grid-2">
              <article class="card sx-panel">
                <div class="sx-panel-head"><h2>{{ 'subs.customerInfo' | t }}</h2></div>
                <dl class="sx-kv is-grid">
                  <div><dt>{{ 'common.name' | t }}</dt><dd>{{ sub.customer.name }}</dd></div>
                  <div><dt>{{ 'common.phone' | t }}</dt><dd dir="ltr" class="sx-num">{{ sub.customer.phone }}</dd></div>
                  <div><dt>{{ 'customers.subscriptions' | t }}</dt><dd>{{ sub.customer.subscriptionsCount | snum }}</dd></div>
                  <div><dt>{{ 'common.created' | t }}</dt><dd>{{ sub.customer.createdAt | sdate }}</dd></div>
                </dl>
                <a class="sx-link" [routerLink]="['/subscriptions/customers', sub.customer.id]">{{ 'subs.openCustomer' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
              </article>
              <article class="card sx-panel">
                <div class="sx-panel-head"><h2>{{ 'subs.cardInfo' | t }}</h2></div>
                <dl class="sx-kv is-grid">
                  <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ sub.card.cardNumber }}</code></dd></div>
                  <div><dt>{{ 'common.status' | t }}</dt><dd><sx-badge kind="card" [value]="sub.card.status"></sx-badge></dd></div>
                  <div><dt>{{ 'cards.batch' | t }}</dt><dd>{{ sub.card.batchCode }}</dd></div>
                  <div><dt>{{ 'cards.activation' | t }}</dt><dd>{{ sub.card.activationDate | sdate }}</dd></div>
                  <div><dt>{{ 'subs.start' | t }}</dt><dd>{{ sub.startDate | sdate }}</dd></div>
                  <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ sub.endDate | sdate }}</dd></div>
                  <div><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: sub.remainingDays } }}</dd></div>
                  <div><dt>{{ 'subs.paid' | t }}</dt><dd>{{ sub.paidAmount | money }}</dd></div>
                </dl>
                <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'subs.rules' | t }}</span></div>
              </article>
            </section>

            <section *ngSwitchCase="'periods'" class="sx-stack">
              <article class="card sx-panel" *ngFor="let kind of periodKinds">
                <div class="sx-panel-head"><h2>{{ 'subs.period.' + kind | t }}</h2><span>{{ countOf(sub, kind) | snum }}</span></div>
                <div class="sx-scroll" *ngIf="countOf(sub, kind); else noPeriods">
                  <table class="sx-table">
                    <thead><tr><th>{{ 'subs.start' | t }}</th><th>{{ 'subs.end' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
                    <tbody>
                      <ng-container *ngFor="let p of sub.periods">
                        <tr *ngIf="p.kind === kind"><td>{{ p.startDate | sdate }}</td><td>{{ p.endDate | sdate }}</td><td class="align-end">{{ p.amount | money }}</td><td><sx-badge kind="period" [value]="p.kind"></sx-badge></td></tr>
                      </ng-container>
                    </tbody>
                  </table>
                </div>
                <ng-template #noPeriods><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
              </article>
            </section>

            <article *ngSwitchCase="'payments'" class="card sx-panel">
              <div class="sx-scroll" *ngIf="sub.payments.length; else none">
                <table class="sx-table">
                  <thead><tr><th>{{ 'common.reference' | t }}</th><th>{{ 'common.date' | t }}</th><th>{{ 'common.operation' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th><th>{{ 'common.branch' | t }}</th><th>{{ 'common.by' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let p of sub.payments">
                      <td><code class="sx-code">{{ p.reference }}</code></td><td>{{ p.date | sdatetime }}</td>
                      <td><sx-badge kind="operation" [value]="p.operation"></sx-badge></td>
                      <td class="align-end">{{ p.amount | money }}</td><td>{{ p.branch | loc }}</td><td>{{ p.performedBy }}</td>
                      <td><sx-badge kind="payment" [value]="p.status"></sx-badge></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <ng-template #none><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
            </article>

            <article *ngSwitchCase="'redemptions'" class="card sx-panel">
              <div class="sx-scroll" *ngIf="sub.redemptions.length; else none">
                <table class="sx-table">
                  <thead><tr><th>{{ 'common.dateTime' | t }}</th><th>{{ 'common.branch' | t }}</th><th>{{ 'common.by' | t }}</th><th>{{ 'common.status' | t }}</th><th>{{ 'common.reason' | t }}</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let r of sub.redemptions">
                      <td>{{ r.at | sdatetime }}</td><td>{{ r.branch | loc }}</td><td>{{ r.performedBy }}</td>
                      <td><sx-badge kind="redemption" [value]="r.status"></sx-badge></td><td>{{ r.cancelReason || '—' }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <ng-template #none><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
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
  readonly tabs: DetailTab[] = ['overview', 'periods', 'payments', 'redemptions', 'replacements', 'activity'];
  readonly periodKinds = ['current', 'future', 'previous'] as const;
  tab: DetailTab = 'overview';
  private id = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly runner: SubActionRunner,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.subscription(this.id));
  }

  countOf(sub: SubscriptionDetail, kind: 'current' | 'future' | 'previous'): number {
    return sub.periods.filter((period) => period.kind === kind).length;
  }

  async run(action: ActionDef, sub: SubscriptionDetail): Promise<void> {
    if (await this.runner.run(action.id, { subscriptionId: sub.id, cardId: sub.card.id, cardNumber: sub.cardNumber, customerName: sub.customerName, merchantId: sub.merchantId })) {
      this.load();
    }
  }
}
