import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Payment, PaymentChannel, PaymentOperation, PaymentStatus } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

const STATUSES: PaymentStatus[] = ['confirmed', 'pending'];
const OPERATIONS: PaymentOperation[] = ['activation', 'renewal'];
const CHANNELS: PaymentChannel[] = ['cash', 'digital'];

function options(i18n: I18nService, kind: string, values: string[], allKey: string): PickOption[] {
  return [{ value: 'all', label: i18n.t(allKey) }, ...values.map((value) => ({ value, label: i18n.t(`status.${kind}.${value}`) }))];
}

/** Super Admin: every payment in the selected scope. Payments can be confirmed (if pending) but never edited or deleted. */
@Component({
  selector: 'sx-payments-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'payments.title' | t" [subtitle]="'payments.subtitle' | t"></sx-head>
      <sx-scope [branch]="true" [dates]="true"></sx-scope>

      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'payments.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="operationOptions" [ngModel]="list.filters['operation']" (ngModelChange)="list.setFilter('operation', $event)"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="channelOptions" [ngModel]="list.filters['channel']" (ngModelChange)="list.setFilter('channel', $event)"></app-pick></div>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'reference'"><code class="sx-code">{{ row.reference }}</code></ng-container>
            <ng-container *ngSwitchCase="'customer'">{{ row.customerName }}</ng-container>
            <ng-container *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</ng-container>
            <ng-container *ngSwitchCase="'branch'">{{ row.branch | loc }}</ng-container>
            <ng-container *ngSwitchCase="'card'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'amount'"><span class="sx-num">{{ row.amount | money }}</span></ng-container>
            <ng-container *ngSwitchCase="'operation'"><sx-badge kind="operation" [value]="row.operation"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'channel'"><sx-badge kind="channel" [value]="row.channel"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'status'"><sx-badge kind="payment" [value]="row.status"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'by'">{{ row.performedBy }}</ng-container>
            <ng-container *ngSwitchCase="'date'">{{ row.date | sdatetime }}</ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="detail = row"><sx-icon name="eye"></sx-icon></button>
            <button *ngIf="row.canConfirm" type="button" class="btn btn-icon" [attr.title]="'ops.confirmPayment.confirm' | t" [attr.aria-label]="'ops.confirmPayment.confirm' | t" (click)="confirm(row)"><sx-icon name="checkCircle"></sx-icon></button>
          </div>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="detail?.reference || ''" size="md" (closed)="detail = null">
        <ng-container *ngIf="detail as p">
          <div class="sx-detail-head"><sx-badge kind="payment" [value]="p.status"></sx-badge><sx-badge kind="channel" [value]="p.channel"></sx-badge></div>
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
  statusOptions: PickOption[] = [];
  operationOptions: PickOption[] = [];
  channelOptions: PickOption[] = [];
  detail: Payment | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.payments(query), destroyRef, scope, { merchant: true, branch: true, dates: true }, {
      status: 'all',
      operation: 'all',
      channel: 'all',
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.statusOptions = options(this.i18n, 'payment', STATUSES, 'common.allStatuses');
    this.operationOptions = options(this.i18n, 'operation', OPERATIONS, 'payments.allOperations');
    this.channelOptions = options(this.i18n, 'channel', CHANNELS, 'payments.allChannels');
    this.cols = [
      { key: 'reference', label: t('common.reference'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'branch', label: t('common.branch'), hide: 'md' },
      { key: 'card', label: t('common.cardNumber'), hide: 'md' },
      { key: 'amount', label: t('common.amount'), align: 'end' },
      { key: 'operation', label: t('common.operation'), hide: 'md' },
      { key: 'channel', label: t('payments.channel'), hide: 'lg' },
      { key: 'status', label: t('common.status') },
      { key: 'date', label: t('common.dateTime'), hide: 'lg' },
    ];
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

/** Cashier: digital payments waiting for confirmation. The amount is shown, never edited. */
@Component({
  selector: 'sx-digital-payments-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'digital.title' | t" [subtitle]="'digital.subtitle' | t"></sx-head>
      <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'digital.note' | t }}</span></div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'reference'"><code class="sx-code">{{ row.reference }}</code></ng-container>
            <ng-container *ngSwitchCase="'customer'">{{ row.customerName }}</ng-container>
            <ng-container *ngSwitchCase="'card'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'plan'">{{ row.plan | loc }}</ng-container>
            <ng-container *ngSwitchCase="'amount'"><strong class="sx-num">{{ row.amount | money }}</strong></ng-container>
            <ng-container *ngSwitchCase="'operation'"><sx-badge kind="operation" [value]="row.operation"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'date'">{{ row.date | sdatetime }}</ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <button *ngIf="row.canConfirm" type="button" class="btn" (click)="confirm(row)"><sx-icon name="checkCircle"></sx-icon>{{ 'ops.confirmPayment.confirm' | t }}</button>
          </div>
        </ng-template>
      </sx-table>
    </div>
  `,
})
export class DigitalPaymentsPageComponent implements OnInit {
  readonly list: PagedList<Payment>;
  cols: TableCol[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.pendingPayments(query), destroyRef, scope, { merchant: true, branch: true });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'reference', label: t('common.reference'), nowrap: true },
      { key: 'customer', label: t('common.customer') },
      { key: 'card', label: t('common.cardNumber'), hide: 'md' },
      { key: 'plan', label: t('common.plan'), hide: 'lg' },
      { key: 'amount', label: t('common.amount'), align: 'end' },
      { key: 'operation', label: t('common.operation'), hide: 'md' },
      { key: 'date', label: t('common.dateTime'), hide: 'lg' },
    ];
    this.list.start();
  }

  async confirm(payment: Payment): Promise<void> {
    if (await this.ops.confirmPayment(payment)) {
      this.list.reload();
    }
  }
}
