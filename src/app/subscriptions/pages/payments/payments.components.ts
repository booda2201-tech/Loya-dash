import { Component, DestroyRef, OnInit } from '@angular/core';
import { map } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Payment } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

/** Super Admin: every payment in the selected scope. Payments can be confirmed (if pending) but never edited or deleted. */
@Component({
  selector: 'sx-payments-page',
  template: `
    <div class="sx-page page-green">
      <sx-head [title]="'payments.title' | t" [subtitle]="'payments.subtitle' | t" icon="payments" [count]="list.total ? (list.total | snum) : ''"></sx-head>
      <div class="sx-toolbar card">
      <sx-scope [branch]="true" [dates]="true"></sx-scope>
      <div class="sx-filters">
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="sortOptions" [ngModel]="list.filters['sort']" (ngModelChange)="list.setFilter('sort', $event)" [placeholder]="'reports.sort' | t"></app-pick></div>
        <div class="sx-field is-inline" *ngIf="list.filters['sort'] && list.filters['sort'] !== 'all'"><app-pick [options]="directionOptions" [ngModel]="list.filters['sortDirection']" (ngModelChange)="list.setFilter('sortDirection', $event)" [placeholder]="'reports.direction' | t"></app-pick></div>
        <button type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
      </div>
      </div>

      <div class="sx-split" [class.has-rail]="!pendingClear">
      <section class="sx-inbox" [class.is-clear]="pendingClear" [class.is-rail]="!pendingClear">
        <header class="sx-inbox-head">
          <span class="sx-inbox-pulse" [class.is-idle]="!pending.total" aria-hidden="true"></span>
          <h2>{{ 'subs.pending' | t }}</h2>
          <span class="sx-inbox-count sx-num">{{ pending.total | snum }}</span>
          <div class="sx-inbox-tools" *ngIf="!pendingClear">
            <label class="sx-search">
              <sx-icon name="search"></sx-icon>
              <input type="search" [(ngModel)]="pending.search" (ngModelChange)="pending.onSearch()" [placeholder]="'pending.search' | t" />
            </label>
          </div>
          <p class="sx-inbox-clear" *ngIf="pendingClear"><sx-icon name="check"></sx-icon>{{ 'subs.pendingClear' | t }}</p>
        </header>
        <sx-state *ngIf="pending.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="pending.reload()"></sx-state>
        <sx-state *ngIf="pending.empty && !pendingClear" [compact]="true" code="EMPTY"></sx-state>
        <div class="sx-inbox-grid" *ngIf="pending.items.length">
          <article class="sx-ticket" *ngFor="let row of pending.items">
            <div class="sx-ticket-top">
              <sx-ident [seed]="row.id" [name]="row.customerName || '—'" [sub]="row.reference || row.phone || ''"></sx-ident>
              <span class="sx-ticket-amount sx-num">{{ row.amount | money }}</span>
            </div>
            <div class="sx-ticket-meta">
              <span class="sx-chip"><sx-icon name="plans"></sx-icon>{{ row.plan | loc }}</span>
              <span class="sx-chip" *ngIf="row.branch"><sx-icon name="store"></sx-icon>{{ row.branch | loc }}</span>
              <span class="sx-chip is-time"><sx-icon name="calendar"></sx-icon>{{ row.date | sdatetime }}</span>
            </div>
            <div class="sx-ticket-actions" *ngIf="row.canConfirm">
              <button type="button" class="btn btn-ghost" (click)="cancelPending(row)">{{ 'ops.cancelPending.confirm' | t }}</button>
              <button type="button" class="btn" (click)="confirm(row)"><sx-icon name="check"></sx-icon>{{ 'ops.confirmPayment.confirm' | t }}</button>
            </div>
          </article>
        </div>
        <footer class="sx-pager" *ngIf="pending.total > pending.pageSize">
          <span class="sx-pager-info">{{ 'pager.showing' | t: { from: i18n.num((pending.page - 1) * pending.pageSize + 1), to: i18n.num(pending.page * pending.pageSize < pending.total ? pending.page * pending.pageSize : pending.total), total: i18n.num(pending.total) } }}</span>
          <nav class="sx-pager-nav">
            <button type="button" class="btn btn-icon" [disabled]="pending.page <= 1 || pending.loading" (click)="pending.goTo(pending.page - 1)"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon></button>
            <span class="sx-pager-page">{{ 'pager.page' | t: { page: pending.page, pages: pending.pages } }}</span>
            <button type="button" class="btn btn-icon" [disabled]="pending.page >= pending.pages || pending.loading" (click)="pending.goTo(pending.page + 1)"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
          </nav>
        </footer>
      </section>
      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <span *ngSwitchCase="'reference'" dir="ltr">{{ row.reference || '—' }}</span>
            <sx-ident *ngSwitchCase="'customer'" [seed]="row.customerName || row.id" [name]="row.customerName || '—'" [sub]="row.plan | loc"></sx-ident>
            <span *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
            <span *ngSwitchCase="'place'">{{ (row.branch | loc) || '—' }}</span>
            <span *ngSwitchCase="'by'">{{ row.performedBy || '—' }}</span>
            <ng-container *ngSwitchCase="'card'"><code *ngIf="row.cardNumber; else noPayCard" class="sx-code-tag" dir="ltr">{{ row.cardNumber }}</code><ng-template #noPayCard>—</ng-template></ng-container>
            <span *ngSwitchCase="'date'">{{ row.date | sdatetime }}</span>
            <span *ngSwitchCase="'amount'" class="sx-value-pill sx-num">{{ row.amount | money }}</span>
            <sx-badge *ngSwitchCase="'operation'" kind="operation" [value]="row.operation"></sx-badge>
            <sx-badge *ngSwitchCase="'status'" kind="payment" [value]="row.status"></sx-badge>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button *ngIf="row.canConfirm" type="button" class="btn" (click)="confirm(row)">{{ 'ops.confirmPayment.confirm' | t }}</button>
          <button *ngIf="!row.canConfirm" type="button" class="btn btn-ghost sx-view-btn" (click)="detail = row"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec is-click" [class.is-pending]="row.status === 'pending'" tabindex="0" (click)="detail = row" (keydown.enter)="detail = row">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="payments"></sx-icon></span>
              <div class="sx-rec-title"><b><code class="sx-code">{{ row.reference }}</code></b><small>{{ row.date | sdatetime }}</small></div>
              <sx-badge class="sx-rec-end" kind="payment" [value]="row.status"></sx-badge>
            </div>
            <div class="sx-rec-big"><strong>{{ row.amount | money }}</strong></div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ row.customerName }}</dd></div>
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ row.cardNumber }}</code></dd></div>
              <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ row.branch | loc }}</dd></div>
              <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ row.merchant | loc }}</dd></div>
            </dl>
            <footer class="sx-rec-foot">
              <div class="sx-pair"><sx-badge kind="operation" [value]="row.operation"></sx-badge><sx-badge *ngIf="row.channel" kind="channel" [value]="row.channel"></sx-badge></div>
              <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <button *ngIf="row.canConfirm" type="button" class="btn" (click)="confirm(row)"><sx-icon name="checkCircle"></sx-icon>{{ 'ops.confirmPayment.confirm' | t }}</button>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>
      </div>

      <sx-modal [open]="!!detail" [title]="detail?.reference || ''" size="md" (closed)="detail = null">
        <ng-container *ngIf="detail as p">
          <div class="sx-detail-head"><sx-badge kind="payment" [value]="p.status"></sx-badge><sx-badge *ngIf="p.channel" kind="channel" [value]="p.channel"></sx-badge></div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ p.customerName }}</dd></div>
            <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ p.merchant | loc }}</dd></div>
            <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ p.branch | loc }}</dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ p.plan | loc }}</dd></div>
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ p.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.operation' | t }}</dt><dd><sx-badge kind="operation" [value]="p.operation"></sx-badge></dd></div>
            <div><dt>{{ 'common.amount' | t }}</dt><dd class="sx-big">{{ p.amount | money }}</dd></div>
            <div><dt>{{ 'payments.by' | t }}</dt><dd>{{ p.performedBy }}</dd></div>
            <div><dt>{{ 'common.dateTime' | t }}</dt><dd>{{ p.date | sdatetime }}</dd></div>
          </dl>
          <a class="sx-link" [routerLink]="['/subscriptions/subscriptions', p.subscriptionId]">{{ 'cards.openSubscription' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'payments.immutable' | t }}</span></div>
        </ng-container>
        <div sx-footer>
          <button *ngIf="detail?.canConfirm" type="button" class="btn btn-ghost" (click)="confirm(detail)"><sx-icon name="checkCircle"></sx-icon>{{ 'ops.confirmPayment.confirm' | t }}</button>
          <button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class PaymentsPageComponent implements OnInit {
  readonly list: PagedList<Payment>;
  readonly pending: PagedList<Payment>;
  cols: TableCol[] = [];
  detail: Payment | null = null;
  planOptions: PickOption[] = [];
  sortOptions: PickOption[] = [];
  directionOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    readonly i18n: I18nService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.pending = new PagedList((query) => this.api.pendingPayments(query), destroyRef, scope, { merchant: true }, {});
    // Waiting payments live in the side inbox, so the register only lists the settled ones.
    this.list = new PagedList((query) => this.api.payments(query).pipe(map((page) => {
      const items = page.items.filter((row) => row.status !== 'pending');
      return { items, total: Math.max(0, page.total - (page.items.length - items.length)) };
    })), destroyRef, scope, { merchant: true, branch: true, dates: true }, { planId: 'all', sort: 'all', sortDirection: 'desc' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'reference', label: t('common.reference'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'amount', label: t('common.amount') },
      { key: 'operation', label: t('common.operation') },
      { key: 'date', label: t('common.date') },
      { key: 'status', label: t('common.status') },
    ];
    this.sortOptions = [
      { value: 'all', label: t('reports.sort.default') },
      { value: 'paidat', label: t('reports.sort.paidat') },
      { value: 'amount', label: t('reports.sort.amount') },
      { value: 'id', label: t('reports.sort.id') },
    ];
    this.directionOptions = [
      { value: 'desc', label: t('reports.direction.desc') },
      { value: 'asc', label: t('reports.direction.asc') },
    ];
    this.lookups.load().subscribe(() => (this.planOptions = this.lookups.planOptions(this.scope.merchantId, true)));
    this.list.start();
    this.pending.start();
  }

  get pendingClear(): boolean {
    return this.pending.empty && !this.pending.search;
  }

  async cancelPending(payment: Payment): Promise<void> {
    if (await this.ops.cancelPending(payment)) {
      this.pending.reload();
      this.list.reload();
    }
  }

  async confirm(payment: Payment | null): Promise<void> {
    if (!payment) {
      return;
    }
    if (await this.ops.confirmPayment(payment)) {
      this.detail = null;
      this.list.reload();
      this.pending.reload();
    }
  }
}
