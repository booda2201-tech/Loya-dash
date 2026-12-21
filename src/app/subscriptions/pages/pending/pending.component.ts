import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Payment } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { TableCol } from '../../ui/table.component';

/** Cashier pending requests. A pending row is not a paid subscription and does not reserve a card. */
@Component({
  selector: 'sx-pending-requests-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'pending.title' | t" [subtitle]="'pending.subtitle' | t" icon="payments" [count]="list.total ? (list.total | snum) : ''"></sx-head>
      <div class="sx-banner tone-warn" *ngIf="noBranch"><sx-icon name="info"></sx-icon><span>{{ 'cashier.noBranchOps' | t }}</span></div>
      <div class="sx-banner tone-warn" *ngIf="needsBranch"><sx-icon name="info"></sx-icon><span>{{ 'cashier.branchRequired' | t }}</span></div>
      <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'pending.subtitle' | t }}</span></div>

      <div class="sx-toolbar card">
        <div class="sx-filters">
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'pending.search' | t" />
          </label>
          <div class="sx-field is-inline">
            <app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick>
          </div>
          <button type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
        </div>
      </div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <span *ngSwitchCase="'customer'">{{ row.customerName || '—' }}</span>
            <span *ngSwitchCase="'phone'" dir="ltr">{{ row.phone || '—' }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
            <span *ngSwitchCase="'date'">{{ row.date | sdatetime }}</span>
            <span *ngSwitchCase="'stock'">{{ row.availableCards == null ? '—' : (row.availableCards | snum) }}<ng-container *ngIf="row.stockStatus"> · {{ row.stockStatus }}</ng-container></span>
            <span *ngSwitchCase="'amount'">{{ row.amount | money }}</span>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button type="button" class="btn sx-touch" [disabled]="noBranch || needsBranch" (click)="confirm(row)">{{ 'ops.confirmPayment.confirm' | t }}</button>
          <button type="button" class="btn btn-ghost sx-touch" (click)="cancel(row)">{{ 'ops.cancelPending.confirm' | t }}</button>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec">
            <div class="sx-rec-top">
              <div class="sx-rec-title"><b>{{ row.customerName || '—' }}</b><small dir="ltr">{{ row.phone || '—' }}</small></div>
            </div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ row.plan | loc }}</dd></div>
              <div><dt>{{ 'common.date' | t }}</dt><dd>{{ row.date | sdatetime }}</dd></div>
              <div><dt>{{ 'pending.stock' | t }}</dt><dd>{{ row.availableCards == null ? '—' : (row.availableCards | snum) }}</dd></div>
              <div><dt>{{ 'common.amount' | t }}</dt><dd>{{ row.amount | money }}</dd></div>
            </dl>
            <p class="sx-hint">{{ 'pending.assignmentHint' | t }}</p>
            <footer class="sx-rec-foot">
              <div class="sx-row-actions">
                <button type="button" class="btn sx-touch" [disabled]="noBranch || needsBranch" (click)="confirm(row)">{{ 'ops.confirmPayment.confirm' | t }}</button>
                <button type="button" class="btn btn-ghost sx-touch" (click)="cancel(row)">{{ 'ops.cancelPending.confirm' | t }}</button>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class PendingRequestsPageComponent implements OnInit {
  readonly list: PagedList<Payment>;
  cols: TableCol[] = [];
  planOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly lookups: SubLookupsService,
    private readonly i18n: I18nService,
    readonly session: SubSessionService,
    readonly scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.pendingPayments(query), destroyRef, scope, { merchant: true, dates: true }, { planId: 'all' });
  }

  get noBranch(): boolean {
    return this.session.isCashier && !(this.session.profile?.branches.length);
  }

  get needsBranch(): boolean {
    return this.session.isCashier && !this.noBranch && this.scope.branchId === 'all';
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'customer', label: t('common.customer') },
      { key: 'phone', label: t('common.phone') },
      { key: 'plan', label: t('common.plan') },
      { key: 'date', label: t('common.date'), nowrap: true },
      { key: 'stock', label: t('pending.stock') },
      { key: 'amount', label: t('common.amount'), align: 'end' },
    ];
    this.lookups.ready().subscribe(() => {
      this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
    });
    this.list.start();
  }

  confirm(row: Payment): void {
    void this.ops.confirmPayment(row).then((ok) => {
      if (ok) this.list.reload();
    });
  }

  cancel(row: Payment): void {
    void this.ops.cancelPending(row).then((ok) => {
      if (ok) this.list.reload();
    });
  }
}
