import { Component, DestroyRef, OnInit } from '@angular/core';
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

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <span *ngSwitchCase="'reference'" dir="ltr">{{ row.reference || '—' }}</span>
            <span *ngSwitchCase="'customer'">{{ row.customerName || '—' }}</span>
            <span *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
            <span *ngSwitchCase="'place'">{{ (row.branch | loc) || '—' }}</span>
            <span *ngSwitchCase="'by'">{{ row.performedBy || '—' }}</span>
            <span *ngSwitchCase="'card'">{{ row.cardNumber || '—' }}</span>
            <span *ngSwitchCase="'date'">{{ row.date | sdatetime }}</span>
            <span *ngSwitchCase="'amount'">{{ row.amount | money }}</span>
            <sx-badge *ngSwitchCase="'operation'" kind="operation" [value]="row.operation"></sx-badge>
            <sx-badge *ngSwitchCase="'status'" kind="payment" [value]="row.status"></sx-badge>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button *ngIf="row.canConfirm" type="button" class="btn" (click)="confirm(row)">{{ 'ops.confirmPayment.confirm' | t }}</button>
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
  cols: TableCol[] = [];
  detail: Payment | null = null;
  planOptions: PickOption[] = [];
  sortOptions: PickOption[] = [];
  directionOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly i18n: I18nService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.payments(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { planId: 'all', sort: 'all', sortDirection: 'desc' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'reference', label: t('common.reference'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'plan', label: t('common.plan'), hide: 'md' },
      { key: 'place', label: t('common.branch'), hide: 'md' },
      { key: 'amount', label: t('common.amount') },
      { key: 'operation', label: t('common.operation'), hide: 'md' },
      { key: 'by', label: t('common.by'), hide: 'lg' },
      { key: 'card', label: t('common.cardNumber'), hide: 'lg' },
      { key: 'date', label: t('common.date'), hide: 'md' },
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
  }

  async confirm(payment: Payment | null): Promise<void> {
    if (!payment) {
      return;
    }
    if (await this.ops.confirmPayment(payment)) {
      this.detail = null;
      this.list.reload();
    }
  }
}
