import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { AuditEntry, CashierTransaction, PhoneIssue, Redemption, TransactionType, auditFamilyOf } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

// ─────────────────────────────── Redemptions (Super Admin) ───────────────────────────────

@Component({
  selector: 'sx-redemptions-page',
  template: `
    <div class="sx-page page-violet">
      <sx-head [title]="'redemptions.title' | t" [subtitle]="('redemptions.subtitle' | t) + ' ' + ('redemptions.rule' | t)" icon="redeem" [count]="list.total ? (list.total | snum) : ''"></sx-head>
      <div class="sx-toolbar card">
        <sx-scope [branch]="true" [dates]="true"></sx-scope>
        <div class="sx-filters">
          <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
          <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)"></app-pick></div>
          <div class="sx-field is-inline"><app-pick [options]="sortOptions" [ngModel]="list.filters['sort']" (ngModelChange)="list.setFilter('sort', $event)" [placeholder]="'reports.sort' | t"></app-pick></div>
          <div class="sx-field is-inline" *ngIf="list.filters['sort'] && list.filters['sort'] !== 'all'"><app-pick [options]="directionOptions" [ngModel]="list.filters['sortDirection']" (ngModelChange)="list.setFilter('sortDirection', $event)" [placeholder]="'reports.direction' | t"></app-pick></div>
          <button type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
        </div>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #card let-row>
          <article class="sx-rec is-click" [class.is-quiet]="row.status === 'cancelled'" tabindex="0" (click)="detail = row" (keydown.enter)="detail = row">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="redeem"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.customerName || '—' }}</b><small>{{ row.at | sdatetime }}</small></div>
              <sx-badge class="sx-rec-end" kind="redemption" [value]="row.status"></sx-badge>
            </div>
            <dl class="sx-rec-facts">
              <div class="is-wide">
                <dt>{{ 'benefit.one' | t }}</dt>
                <dd><span class="sx-benefit-inline" *ngIf="row.benefit; else noBenefit"><sx-badge *ngIf="row.benefitType" kind="benefitType" [value]="row.benefitType"></sx-badge>{{ row.benefit | loc }}</span><ng-template #noBenefit>—</ng-template></dd>
              </div>
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ row.plan | loc }}</dd></div>
              <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ (row.branch | loc) || '—' }}</dd></div>
            </dl>
            <p class="sx-rec-note" *ngIf="row.cancelReason">{{ row.cancelReason }}</p>
            <footer class="sx-rec-foot">
              <span>{{ row.merchant | loc }} · {{ row.performedBy }}</span>
              <button type="button" class="btn btn-ghost sx-view-btn" (click)="detail = row; $event.stopPropagation()"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="'redemptions.title' | t" size="md" (closed)="detail = null">
        <div class="sx-audit-story" *ngIf="detail as r">
          <header>
            <span class="sx-audit-mark tone-brand"><sx-icon name="redeem"></sx-icon></span>
            <div>
              <b>{{ r.customerName || '—' }}</b>
              <small>{{ r.at | sdatetime }}</small>
            </div>
            <sx-badge kind="redemption" [value]="r.status"></sx-badge>
          </header>
          <dl class="sx-kv">
            <div *ngIf="r.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ r.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ r.merchant | loc }}</dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ r.plan | loc }}</dd></div>
            <div><dt>{{ 'benefit.one' | t }}</dt><dd>{{ r.benefit ? (r.benefit | loc) : '—' }}</dd></div>
            <div><dt>{{ 'redemptions.quantity' | t }}</dt><dd>{{ r.quantity | snum }}</dd></div>
            <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ (r.branch | loc) || '—' }}</dd></div>
            <div><dt>{{ 'common.by' | t }}</dt><dd>{{ r.performedBy || '—' }}</dd></div>
            <div><dt>{{ 'redemptions.source' | t }}</dt><dd>{{ r.sourceType || '—' }}</dd></div>
            <div><dt>{{ 'redemptions.version' | t }}</dt><dd>{{ r.offerVersionId || '—' }}</dd></div>
            <div *ngIf="r.cancelReason"><dt>{{ 'dialog.reason' | t }}</dt><dd>{{ r.cancelReason }}</dd></div>
          </dl>
        </div>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="detail = null">{{ 'common.close' | t }}</button>
          <button *ngIf="detail?.canCancel" type="button" class="btn btn-ghost tone-danger" (click)="cancel(detail!)">{{ 'ops.cancelRedemption.confirm' | t }}</button>
          <a *ngIf="detail" class="btn" [routerLink]="['/subscriptions/subscriptions', detail.subscriptionId]" (click)="detail = null">{{ 'cards.openSubscription' | t }}</a>
        </div>
      </sx-modal>
    </div>
  `,
})
export class RedemptionsPageComponent implements OnInit {
  readonly list: PagedList<Redemption>;
  detail: Redemption | null = null;
  cols: TableCol[] = [];
  planOptions: PickOption[] = [];
  statusOptions: PickOption[] = [];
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
    this.list = new PagedList((query) => this.api.redemptions(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { planId: 'all', status: 'all', sort: 'all', sortDirection: 'desc' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'at', label: t('common.dateTime'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'benefit', label: t('benefit.one') },
      { key: 'source', label: t('redemptions.source'), hide: 'md' },
      { key: 'version', label: t('redemptions.version'), hide: 'lg' },
      { key: 'qty', label: t('redemptions.quantity'), hide: 'lg' },
      { key: 'place', label: t('common.branch'), hide: 'md' },
      { key: 'by', label: t('common.by'), hide: 'lg' },
      { key: 'card', label: t('common.cardNumber'), hide: 'md' },
      { key: 'status', label: t('common.status') },
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'completed', label: t('status.redemption.completed') },
      { value: 'cancelled', label: t('status.redemption.cancelled') },
    ];
    this.sortOptions = [
      { value: 'all', label: t('reports.sort.default') },
      { value: 'redeemedat', label: t('reports.sort.redeemedat') },
      { value: 'id', label: t('reports.sort.id') },
    ];
    this.directionOptions = [
      { value: 'desc', label: t('reports.direction.desc') },
      { value: 'asc', label: t('reports.direction.asc') },
    ];
    this.lookups.load().subscribe(() => (this.planOptions = this.lookups.planOptions(this.scope.merchantId, true)));
    this.list.start();
  }

  async cancel(redemption: Redemption): Promise<void> {
    if (await this.ops.cancelRedemption(redemption)) {
      this.detail = null;
      this.list.reload();
    }
  }
}

// ─────────────────────────────── My Transactions (Cashier) ───────────────────────────────

const TX_ICON: Record<string, string> = { activation: 'activate', renewal: 'renew', paymentConfirmation: 'payments', redemption: 'redeem' };

const TRANSACTION_TYPES: TransactionType[] = ['activation', 'renewal', 'paymentConfirmation', 'redemption'];

@Component({
  selector: 'sx-transactions-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'transactions.title' | t" [subtitle]="'transactions.subtitle' | t"></sx-head>
      <div class="sx-toolbar card">
        <sx-scope></sx-scope>
        <div class="sx-filters">
          <div class="sx-field is-inline"><app-pick [options]="typeOptions" [ngModel]="list.filters['type']" (ngModelChange)="list.setFilter('type', $event)"></app-pick></div>
        </div>
      </div>
      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #card let-row>
          <article class="sx-rec is-click" [class.is-quiet]="row.status === 'cancelled'" tabindex="0" (click)="detail = row" (keydown.enter)="detail = row">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon [name]="txIcon(row.type)"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.customerName || ('status.tx.' + row.type | t) }}</b><small>{{ row.at | sdatetime }}</small></div>
              <sx-badge class="sx-rec-end" kind="tx" [value]="row.type"></sx-badge>
            </div>
            <div class="sx-rec-price" *ngIf="row.amount !== null"><b class="sx-num">{{ row.amount | money }}</b></div>
            <dl class="sx-rec-facts">
              <div *ngIf="row.benefit || row.plan"><dt>{{ (row.benefit ? 'benefit.one' : 'transactions.plan') | t }}</dt><dd>{{ row.benefit ? (row.benefit | loc) : (row.plan | loc) }}</dd></div>
              <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ (row.branch | loc) || '—' }}</dd></div>
              <div *ngIf="row.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ row.cardNumber }}</code></dd></div>
            </dl>
            <footer class="sx-rec-foot">
              <sx-badge kind="redemption" [value]="row.status"></sx-badge>
              <button type="button" class="btn btn-ghost sx-view-btn" (click)="detail = row; $event.stopPropagation()"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
            </footer>
          </article>
        </ng-template>      </sx-table>

      <sx-modal [open]="!!detail" [title]="'transactions.title' | t" size="md" (closed)="detail = null">
        <div class="sx-audit-story" *ngIf="detail as r">
          <header>
            <span class="sx-audit-mark tone-brand"><sx-icon [name]="txIcon(r.type)"></sx-icon></span>
            <div>
              <b>{{ 'status.tx.' + r.type | t }}</b>
              <small>{{ r.at | sdatetime }}</small>
            </div>
            <sx-badge kind="redemption" [value]="r.status"></sx-badge>
          </header>
          <dl class="sx-kv">
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ r.customerName || '—' }}</dd></div>
            <div *ngIf="r.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ r.cardNumber }}</code></dd></div>
            <div *ngIf="r.benefit"><dt>{{ 'benefit.one' | t }}</dt><dd>{{ r.benefit | loc }}</dd></div>
            <div><dt>{{ 'transactions.plan' | t }}</dt><dd>{{ r.plan ? (r.plan | loc) : '—' }}</dd></div>
            <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ (r.branch | loc) || '—' }}</dd></div>
            <div><dt>{{ 'common.amount' | t }}</dt><dd>{{ r.amount === null ? '—' : (r.amount | money) }}</dd></div>
            <div *ngIf="r.paymentId"><dt>{{ 'transactions.paymentId' | t }}</dt><dd>{{ r.paymentId }}</dd></div>
            <div *ngIf="r.redemptionId"><dt>{{ 'transactions.redemptionId' | t }}</dt><dd>{{ r.redemptionId }}</dd></div>
          </dl>
        </div>
        <div sx-footer><button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class TransactionsPageComponent implements OnInit {
  readonly list: PagedList<CashierTransaction>;
  detail: CashierTransaction | null = null;

  txIcon(type: string): string {
    return TX_ICON[type] ?? 'history';
  }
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
      { key: 'benefit', label: t('benefit.one'), hide: 'md' },
      { key: 'plan', label: t('transactions.plan'), hide: 'md' },
      { key: 'branch', label: t('common.branch'), hide: 'md' },
      { key: 'amount', label: t('common.amount'), align: 'end' },
      { key: 'paymentId', label: t('transactions.paymentId'), hide: 'lg' },
      { key: 'redemptionId', label: t('transactions.redemptionId'), hide: 'lg' },
      { key: 'status', label: t('common.status'), hide: 'md' },
    ];
    this.list.start();
  }
}

// ─────────────────────────────── Audit Logs (view only) ───────────────────────────────

const AUDIT_ICON: Record<string, string> = {
  plans: 'plans',
  cards: 'card',
  subscriptions: 'subscriptions',
  money: 'payments',
  staff: 'cashier',
};

const AUDIT_TONE: Record<string, string> = {
  plans: 'info',
  cards: 'brand',
  subscriptions: 'ok',
  money: 'warn',
  staff: 'info',
};

const AUDIT_DANGER = new Set(['terminateSubscription', 'disableCashier', 'cancelRedemption', 'blockCard', 'blockAndSuspend', 'deactivatePlan']);
const AUDIT_WARN = new Set(['suspendSubscription', 'disableCard', 'replaceCard']);

@Component({
  selector: 'sx-audit-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'audit.title' | t" [subtitle]="'audit.hint' | t" icon="audit" [count]="list.total ? (list.total | snum) : ''"></sx-head>
      <div class="sx-toolbar card">
        <sx-scope></sx-scope>
        <div class="sx-filters">
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="customerId" (ngModelChange)="onCustomer()" [placeholder]="'audit.customerId' | t" />
          </label>
          <button type="button" class="btn btn-ghost" (click)="resetFilters()">{{ 'reports.reset' | t }}</button>
        </div>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #card let-row>
          <article class="sx-rec sx-log is-click" [ngClass]="'tone-' + toneOf(row)" tabindex="0" (click)="detail = row" (keydown.enter)="detail = row">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon [name]="iconOf(row)"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ 'audit.op.' + row.operation | t }}</b><small>{{ row.at | sdatetime }}</small></div>
            </div>
            <div class="sx-log-who" *ngIf="row.customerName || row.cardNumber">
              <b *ngIf="row.customerName">{{ row.customerName }}</b>
              <code class="sx-code-tag" dir="ltr" *ngIf="row.cardNumber">{{ row.cardNumber }}</code>
            </div>
            <span class="sx-audit-trail" *ngIf="row.previousStatus || row.newStatus">{{ row.previousStatus | statusText }} → {{ row.newStatus | statusText }}</span>
            <footer class="sx-rec-foot">
              <span>{{ row.performedBy }}<ng-container *ngIf="row.merchant"> · {{ row.merchant | loc }}</ng-container></span>
              <button type="button" class="btn btn-ghost sx-view-btn" (click)="detail = row; $event.stopPropagation()"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="detail ? ('audit.op.' + detail.operation | t) : ''" size="md" (closed)="detail = null">
        <div class="sx-audit-story" *ngIf="detail as e">
          <header>
            <span class="sx-audit-mark" [ngClass]="'tone-' + toneOf(e)"><sx-icon [name]="iconOf(e)"></sx-icon></span>
            <div>
              <b>{{ 'audit.op.' + e.operation | t }}</b>
              <small>{{ e.at | sdatetime }}</small>
            </div>
          </header>
          <dl class="sx-kv">
            <div><dt>{{ 'audit.actor' | t }}</dt><dd>{{ e.performedBy }}</dd></div>
            <div *ngIf="e.customerName"><dt>{{ 'common.customer' | t }}</dt><dd>{{ e.customerName }}</dd></div>
            <div *ngIf="e.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ e.cardNumber }}</code></dd></div>
            <div *ngIf="e.merchant"><dt>{{ 'common.merchant' | t }}</dt><dd>{{ e.merchant | loc }}</dd></div>
            <div *ngIf="e.branch"><dt>{{ 'common.branch' | t }}</dt><dd>{{ e.branch | loc }}</dd></div>
            <div *ngIf="e.previousStatus || e.newStatus"><dt>{{ 'audit.change' | t }}</dt><dd>{{ e.previousStatus | statusText }} → {{ e.newStatus | statusText }}</dd></div>
            <div *ngIf="e.reason"><dt>{{ 'dialog.reason' | t }}</dt><dd>{{ e.reason }}</dd></div>
            <div *ngIf="e.planName"><dt>{{ 'audit.historicalPlan' | t }}</dt><dd>{{ e.planName | loc }}</dd></div>
            <div *ngIf="e.currentPlanName"><dt>{{ 'audit.currentPlan' | t }}</dt><dd>{{ e.currentPlanName }}</dd></div>
            <div *ngIf="e.benefitName"><dt>{{ 'benefit.one' | t }}</dt><dd>{{ e.benefitName | loc }}</dd></div>
            <div *ngIf="e.sourceType"><dt>{{ 'audit.sourceType' | t }}</dt><dd>{{ e.sourceType }}</dd></div>
            <div *ngIf="e.paymentId"><dt>{{ 'audit.paymentId' | t }}</dt><dd>{{ e.paymentId }}</dd></div>
            <div *ngIf="e.redemptionId"><dt>{{ 'audit.redemptionId' | t }}</dt><dd>{{ e.redemptionId }}</dd></div>
            <div *ngIf="e.categoryId"><dt>{{ 'audit.categoryId' | t }}</dt><dd>{{ e.categoryId }}</dd></div>
            <div *ngIf="e.offerId"><dt>{{ 'audit.offerId' | t }}</dt><dd>{{ e.offerId }}</dd></div>
            <div *ngIf="e.offerVersionId"><dt>{{ 'audit.offerVersionId' | t }}</dt><dd>{{ e.offerVersionId }}</dd></div>
            <div *ngIf="e.periodBenefitId"><dt>{{ 'audit.periodBenefitId' | t }}</dt><dd>{{ e.periodBenefitId }}</dd></div>
            <div *ngIf="e.sourcePlanBenefitId"><dt>{{ 'audit.sourcePlanBenefitId' | t }}</dt><dd>{{ e.sourcePlanBenefitId }}</dd></div>
            <div *ngIf="e.subscriptionRef"><dt>{{ 'audit.entity' | t }}</dt><dd>{{ e.subscriptionRef }}</dd></div>
          </dl>
        </div>
        <div sx-footer><button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class AuditPageComponent implements OnInit {
  readonly list: PagedList<AuditEntry>;
  cols: TableCol[] = [];
  detail: AuditEntry | null = null;
  customerId = '';
  private readonly customerTyping = new Subject<void>();

  constructor(
    private readonly api: SubscriptionsApi,
    readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.audit(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, { family: 'all' });
    this.list.pageSize = 12;
    this.customerTyping.pipe(debounceTime(320), takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.list.setFilter('customerId', this.customerId.trim());
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'when', label: t('common.dateTime'), nowrap: true },
      { key: 'operation', label: t('common.operation') },
      { key: 'actor', label: t('audit.actor') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'branch', label: t('common.branch'), hide: 'lg' },
      { key: 'entity', label: t('audit.entity'), hide: 'md' },
    ];
    this.list.start();
  }

  onCustomer(): void {
    this.customerTyping.next();
  }

  resetFilters(): void {
    this.customerId = '';
    this.list.clear();
  }

  entityOf(row: AuditEntry): string {
    return row.paymentId || row.redemptionId || row.subscriptionRef || row.cardNumber || row.categoryId || row.offerId || '—';
  }

  iconOf(row: AuditEntry): string {
    return AUDIT_ICON[auditFamilyOf(row.operation)] ?? 'audit';
  }

  toneOf(row: AuditEntry): string {
    if (AUDIT_DANGER.has(row.operation)) {
      return 'danger';
    }
    if (AUDIT_WARN.has(row.operation)) {
      return 'warn';
    }
    return AUDIT_TONE[auditFamilyOf(row.operation)] ?? 'mute';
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
      <sx-table [list]="list" [cols]="[]">
        <ng-template #card let-row>
          <article class="sx-issue" [ngClass]="'is-' + row.kind">
            <header class="sx-issue-head">
              <strong dir="ltr" class="sx-num sx-issue-phone">{{ row.phone }}</strong>
              <sx-badge kind="issue" [value]="row.kind"></sx-badge>
            </header>
            <p class="sx-issue-note">{{ row.note | loc }}</p>
            <div class="sx-issue-accounts" *ngIf="row.accounts.length">
              <span class="sx-issue-label">{{ 'phones.accounts' | t }} · {{ row.accounts.length | snum }}</span>
              <a class="sx-issue-account" *ngFor="let a of row.accounts" [routerLink]="['/subscriptions/customers', a.id]">
                <i class="sx-issue-avatar" aria-hidden="true">{{ a.name.charAt(0) }}</i>
                <span class="sx-issue-name">{{ a.name }}</span>
                <small>{{ a.merchant | loc }}</small>
              </a>
            </div>
            <footer class="sx-issue-foot">{{ 'phones.detected' | t }}: {{ row.detectedAt | sdate }}</footer>
          </article>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class PhoneReviewPageComponent implements OnInit {
  readonly list: PagedList<PhoneIssue>;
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
    this.list.start();
  }
}
