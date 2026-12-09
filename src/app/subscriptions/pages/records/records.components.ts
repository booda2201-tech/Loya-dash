import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { AuditEntry, CashierTransaction, PhoneIssue, Redemption, TransactionType } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

// ─────────────────────────────── Redemptions (Super Admin) ───────────────────────────────

@Component({
  selector: 'sx-redemptions-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'redemptions.title' | t" [subtitle]="'redemptions.subtitle' | t"></sx-head>
      <sx-scope></sx-scope>
      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'redemptions.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)"></app-pick></div>
      </div>
      <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'redemptions.rule' | t }}</span></div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'at'">{{ row.at | sdatetime }}</ng-container>
            <ng-container *ngSwitchCase="'customer'">{{ row.customerName }}</ng-container>
            <ng-container *ngSwitchCase="'card'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</ng-container>
            <ng-container *ngSwitchCase="'branch'">{{ row.branch | loc }}</ng-container>
            <ng-container *ngSwitchCase="'by'">{{ row.performedBy }}</ng-container>
            <ng-container *ngSwitchCase="'status'">
              <sx-badge kind="redemption" [value]="row.status"></sx-badge>
              <small class="sx-clamp" *ngIf="row.cancelReason" [attr.title]="row.cancelReason">{{ row.cancelReason }}</small>
            </ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <a class="btn btn-icon" [routerLink]="['/subscriptions/subscriptions', row.subscriptionId]" [attr.title]="'cards.openSubscription' | t" [attr.aria-label]="'cards.openSubscription' | t"><sx-icon name="eye"></sx-icon></a>
            <button *ngIf="row.canCancel" type="button" class="btn btn-icon tone-danger" [attr.title]="'ops.cancelRedemption.confirm' | t" [attr.aria-label]="'ops.cancelRedemption.confirm' | t" (click)="cancel(row)"><sx-icon name="xCircle"></sx-icon></button>
          </div>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class RedemptionsPageComponent implements OnInit {
  readonly list: PagedList<Redemption>;
  cols: TableCol[] = [];
  statusOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.redemptions(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { status: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'completed', label: t('status.redemption.completed') },
      { value: 'cancelled', label: t('status.redemption.cancelled') },
    ];
    this.cols = [
      { key: 'at', label: t('common.dateTime'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'card', label: t('common.cardNumber'), hide: 'md' },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'branch', label: t('common.branch'), hide: 'md' },
      { key: 'by', label: t('payments.by'), hide: 'lg' },
      { key: 'status', label: t('common.status') },
    ];
    this.list.start();
  }

  async cancel(redemption: Redemption): Promise<void> {
    if (await this.ops.cancelRedemption(redemption)) {
      this.list.reload();
    }
  }
}

// ─────────────────────────────── My Transactions (Cashier) ───────────────────────────────

const TRANSACTION_TYPES: TransactionType[] = ['activation', 'renewal', 'paymentConfirmation', 'redemption'];

@Component({
  selector: 'sx-transactions-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'transactions.title' | t" [subtitle]="'transactions.subtitle' | t"></sx-head>
      <sx-scope></sx-scope>
      <div class="sx-filters">
        <div class="sx-field is-inline"><app-pick [options]="typeOptions" [ngModel]="list.filters['type']" (ngModelChange)="list.setFilter('type', $event)"></app-pick></div>
      </div>
      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'at'">{{ row.at | sdatetime }}</ng-container>
            <ng-container *ngSwitchCase="'type'"><sx-badge kind="tx" [value]="row.type"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'customer'">{{ row.customerName }}</ng-container>
            <ng-container *ngSwitchCase="'card'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'branch'">{{ row.branch | loc }}</ng-container>
            <ng-container *ngSwitchCase="'amount'"><span class="sx-num">{{ row.amount === null ? '—' : (row.amount | money) }}</span></ng-container>
            <ng-container *ngSwitchCase="'status'"><sx-badge kind="redemption" [value]="row.status"></sx-badge></ng-container>
          </ng-container>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class TransactionsPageComponent implements OnInit {
  readonly list: PagedList<CashierTransaction>;
  cols: TableCol[] = [];
  typeOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.myTransactions(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { type: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.typeOptions = [
      { value: 'all', label: t('transactions.allTypes') },
      ...TRANSACTION_TYPES.map((value) => ({ value, label: t(`status.tx.${value}`) })),
    ];
    this.cols = [
      { key: 'at', label: t('common.dateTime'), nowrap: true },
      { key: 'type', label: t('transactions.type') },
      { key: 'customer', label: t('common.customer') },
      { key: 'card', label: t('common.cardNumber'), hide: 'md' },
      { key: 'branch', label: t('common.branch'), hide: 'md' },
      { key: 'amount', label: t('common.amount'), align: 'end' },
      { key: 'status', label: t('common.status'), hide: 'md' },
    ];
    this.list.start();
  }
}

// ─────────────────────────────── Audit Logs (view only) ───────────────────────────────

const AUDIT_OPERATIONS = [
  'createPlan', 'updatePlan', 'activatePlan', 'deactivatePlan', 'generateBatch', 'exportBatch', 'reexportBatch', 'activateCard', 'renewSubscription',
  'registerRedemption', 'cancelRedemption', 'confirmPayment', 'suspendSubscription', 'resumeSubscription', 'terminateSubscription', 'blockCard',
  'unblockCard', 'blockAndSuspend', 'replaceCard', 'createCashier', 'updateCashier', 'assignBranches', 'enableCashier', 'disableCashier', 'resetPassword',
];

@Component({
  selector: 'sx-audit-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'audit.title' | t" [subtitle]="'audit.subtitle' | t"></sx-head>
      <sx-scope></sx-scope>
      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'audit.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="operationOptions" [ngModel]="list.filters['operation']" (ngModelChange)="list.setFilter('operation', $event)"></app-pick></div>
      </div>
      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'at'">{{ row.at | sdatetime }}</ng-container>
            <ng-container *ngSwitchCase="'operation'"><strong>{{ 'audit.op.' + row.operation | t }}</strong></ng-container>
            <ng-container *ngSwitchCase="'by'">{{ row.performedBy }}</ng-container>
            <ng-container *ngSwitchCase="'target'">
              <span *ngIf="row.customerName">{{ row.customerName }}</span>
              <code class="sx-code" *ngIf="row.cardNumber">{{ row.cardNumber }}</code>
              <span *ngIf="!row.customerName && !row.cardNumber">—</span>
            </ng-container>
            <ng-container *ngSwitchCase="'scope'">{{ row.merchant | loc }}<small *ngIf="row.branch"> · {{ row.branch | loc }}</small></ng-container>
            <ng-container *ngSwitchCase="'change'"><span *ngIf="row.previousStatus || row.newStatus">{{ row.previousStatus | statusText }} → {{ row.newStatus | statusText }}</span></ng-container>
            <ng-container *ngSwitchCase="'reason'"><span class="sx-clamp" [attr.title]="row.reason">{{ row.reason || '—' }}</span></ng-container>
          </ng-container>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="detail ? ('audit.op.' + detail.operation | t) : ''" size="md" (closed)="detail = null">
        <dl class="sx-kv is-grid" *ngIf="detail as e">
          <div><dt>{{ 'common.dateTime' | t }}</dt><dd>{{ e.at | sdatetime }}</dd></div>
          <div><dt>{{ 'payments.by' | t }}</dt><dd>{{ e.performedBy }}</dd></div>
          <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ e.merchant | loc }}</dd></div>
          <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ e.branch | loc }}</dd></div>
          <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ e.customerName || '—' }}</dd></div>
          <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ e.cardNumber || '—' }}</code></dd></div>
          <div><dt>{{ 'audit.previous' | t }}</dt><dd>{{ e.previousStatus || '—' }}</dd></div>
          <div><dt>{{ 'audit.next' | t }}</dt><dd>{{ e.newStatus || '—' }}</dd></div>
          <div><dt>{{ 'dialog.reason' | t }}</dt><dd>{{ e.reason || '—' }}</dd></div>
        </dl>
        <div sx-footer><button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class AuditPageComponent implements OnInit {
  readonly list: PagedList<AuditEntry>;
  cols: TableCol[] = [];
  operationOptions: PickOption[] = [];
  detail: AuditEntry | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.audit(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { operation: 'all' });
    this.list.pageSize = 20;
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.operationOptions = [
      { value: 'all', label: t('audit.allOperations') },
      ...AUDIT_OPERATIONS.map((value) => ({ value, label: t(`audit.op.${value}`) })),
    ];
    this.cols = [
      { key: 'at', label: t('common.dateTime'), nowrap: true },
      { key: 'operation', label: t('common.operation') },
      { key: 'by', label: t('payments.by'), hide: 'md' },
      { key: 'target', label: t('audit.target') },
      { key: 'scope', label: t('audit.scope'), hide: 'lg' },
      { key: 'change', label: t('audit.change'), hide: 'lg' },
      { key: 'reason', label: t('dialog.reason'), hide: 'lg' },
    ];
    this.list.start();
  }
}

// ─────────────────────────────── Phone review (view only) ───────────────────────────────

@Component({
  selector: 'sx-phone-review-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'phones.title' | t" [subtitle]="'phones.subtitle' | t"></sx-head>
      <div class="sx-banner tone-warn"><sx-icon name="alert"></sx-icon><span>{{ 'phones.noAuto' | t }}</span></div>
      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'phones.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="kindOptions" [ngModel]="list.filters['kind']" (ngModelChange)="list.setFilter('kind', $event)"></app-pick></div>
      </div>
      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'phone'"><strong dir="ltr" class="sx-num sx-phone">{{ row.phone }}</strong><small class="sx-sub">{{ row.detectedAt | sdate }}</small></ng-container>
            <ng-container *ngSwitchCase="'kind'"><sx-badge kind="issue" [value]="row.kind"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'accounts'">
              <ul class="sx-plain sx-accounts">
                <li *ngFor="let a of row.accounts">
                  <a class="sx-link" [routerLink]="['/subscriptions/customers', a.id]">{{ a.name }}</a>
                  <span class="sx-tag">{{ a.merchant | loc }}</span>
                </li>
              </ul>
            </ng-container>
            <ng-container *ngSwitchCase="'note'"><span class="sx-note">{{ row.note | loc }}</span></ng-container>
            <ng-container *ngSwitchCase="'detected'">{{ row.detectedAt | sdate }}</ng-container>
          </ng-container>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class PhoneReviewPageComponent implements OnInit {
  readonly list: PagedList<PhoneIssue>;
  cols: TableCol[] = [];
  kindOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.phoneIssues(query), destroyRef, undefined, {}, { kind: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.kindOptions = [
      { value: 'all', label: t('phones.allKinds') },
      ...(['conflicting', 'invalid', 'review'] as const).map((value) => ({ value, label: t(`status.issue.${value}`) })),
    ];
    this.cols = [
      { key: 'phone', label: `${t('common.phone')} / ${t('phones.detected')}` },
      { key: 'kind', label: t('phones.kind') },
      { key: 'accounts', label: t('phones.accounts') },
      { key: 'note', label: t('phones.note') },
    ];
    this.list.start();
  }
}
