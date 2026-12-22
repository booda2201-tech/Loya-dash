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
        <ng-template #card let-row>
          <article class="sx-ticket">
            <div class="sx-ticket-top">
              <sx-ident [seed]="row.id" [name]="row.customerName || '—'" [sub]="row.phone || ''"></sx-ident>
              <span class="sx-ticket-amount sx-num">{{ row.amount | money }}</span>
            </div>
            <div class="sx-ticket-meta">
              <span class="sx-chip"><sx-icon name="plans"></sx-icon>{{ row.plan | loc }}</span>
              <span class="sx-chip is-time"><sx-icon name="calendar"></sx-icon>{{ row.date | sdatetime }}</span>
              <span class="sx-chip" *ngIf="row.availableCards != null"><sx-icon name="card"></sx-icon>{{ 'pending.stock' | t }}: {{ row.availableCards | snum }}</span>
            </div>
            <p class="sx-hint">{{ 'pending.assignmentHint' | t }}</p>
            <div class="sx-ticket-actions">
              <button type="button" class="btn btn-ghost sx-touch" (click)="cancel(row)">{{ 'ops.cancelPending.confirm' | t }}</button>
              <button type="button" class="btn sx-touch" [disabled]="noBranch || needsBranch" (click)="confirm(row)"><sx-icon name="check"></sx-icon>{{ 'ops.confirmPayment.confirm' | t }}</button>
            </div>
          </article>
        </ng-template>      </sx-table>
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
