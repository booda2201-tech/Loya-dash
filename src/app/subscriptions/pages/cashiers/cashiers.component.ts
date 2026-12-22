import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Branch, CashierAccount, CashierTransaction } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { MenuAction } from '../../ui/menu.component';
import { ViewStyleService } from '../../ui/luxe.components';
import { TableCol } from '../../ui/table.component';

type FormMode = 'create' | 'edit' | 'branches';

@Component({
  selector: 'sx-cashiers-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'cashiers.title' | t" [subtitle]="'cashiers.subtitle' | t">
        <button type="button" class="btn" (click)="openCreate()"><sx-icon name="plus"></sx-icon>{{ 'cashiers.add' | t }}</button>
      </sx-head>

      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'cashiers.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)"></app-pick></div>
        <sx-view-style></sx-view-style>
      </div>

      <sx-table class="is-gallery" [attr.data-view]="view.value" [list]="list" [cols]="cols">
        <ng-template #card let-row>
          <article class="sx-rec is-ribbon has-menu" [class.is-quiet]="row.accountStatus === 'disabled'">
            <div class="sx-rec-top">
              <i class="sx-rec-mark is-solid" aria-hidden="true">{{ row.name | slice: 0 : 1 }}</i>
              <div class="sx-rec-title"><b>{{ row.name }}</b><small dir="ltr">{{ row.login }}</small></div>
              <sx-badge class="sx-rec-end" kind="account" [value]="row.accountStatus"></sx-badge>
            </div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ row.merchant | loc }}</dd></div>
              <div><dt>{{ 'cashiers.assignment' | t }}</dt><dd><sx-badge kind="assignment" [value]="row.assignmentStatus"></sx-badge></dd></div>
              <div class="is-wide">
                <dt>{{ 'cashiers.branches' | t }}</dt>
                <dd>
                  <span class="sx-tags"><span class="sx-tag" *ngFor="let b of row.branches">{{ b.name | loc }}</span></span>
                  <span *ngIf="!row.branches.length">—</span>
                </dd>
              </div>
            </dl>
            <footer class="sx-rec-foot">
              <span>{{ 'common.created' | t }}: {{ row.createdAt ? (row.createdAt | sdate) : '—' }}</span>
              <div class="sx-row-actions"><sx-menu [actions]="actionsFor(row)" (pick)="onAction($event, row)"></sx-menu></div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <!-- Create / edit / assign branches -->
      <sx-modal [drawer]="true" [open]="mode !== null" [title]="modalTitle" size="md" [busy]="saving" (closed)="closeForm()">
        <form class="sx-form" id="cashier-form" (ngSubmit)="save()" novalidate>
          <div class="sx-field" *ngIf="mode !== 'branches'">
            <label for="c-name">{{ 'cashiers.name' | t }} *</label>
            <input id="c-name" class="sx-input" name="name" [(ngModel)]="form.name" [disabled]="saving" autocomplete="off" />
            <small class="sx-error" *ngIf="errors['name']">{{ errors['name'] }}</small>
          </div>
          <div class="sx-field" *ngIf="mode !== 'branches'">
            <label for="c-login">{{ 'cashiers.login' | t }} *</label>
            <input id="c-login" class="sx-input" dir="ltr" name="login" [(ngModel)]="form.login" [disabled]="saving" autocomplete="off" />
            <small class="sx-error" *ngIf="errors['login']">{{ errors['login'] }}</small>
          </div>
          <div class="sx-field" *ngIf="mode === 'create'">
            <label for="c-password">{{ 'cashiers.password' | t }} *</label>
            <input id="c-password" class="sx-input" dir="ltr" type="password" name="password" [(ngModel)]="form.password" [disabled]="saving" autocomplete="new-password" />
            <small class="sx-error" *ngIf="errors['password']">{{ errors['password'] }}</small>
          </div>
          <div class="sx-field" *ngIf="mode === 'create' && session.isAdmin">
            <label>{{ 'common.merchant' | t }} *</label>
            <app-pick [options]="merchantOptions" [(ngModel)]="form.merchantId" name="merchant" (ngModelChange)="onMerchant()" [disabled]="saving" [placeholder]="'common.choose' | t"></app-pick>
            <small class="sx-error" *ngIf="errors['merchantId']">{{ errors['merchantId'] }}</small>
          </div>
          <fieldset class="sx-field" *ngIf="mode === 'create' || mode === 'branches'">
            <legend>{{ 'cashiers.branches' | t }} *</legend>
            <div class="sx-checks">
              <label class="sx-check" *ngFor="let b of branchChoices">
                <input type="checkbox" [name]="'b-' + b.id" [checked]="form.branchIds.includes(b.id)" [disabled]="saving" (change)="toggleBranch(b.id)" />
                <span>{{ b.name | loc }}</span>
              </label>
              <small *ngIf="!branchChoices.length">{{ 'cashiers.noBranches' | t }}</small>
            </div>
            <small class="sx-error" *ngIf="errors['branchIds']">{{ errors['branchIds'] }}</small>
          </fieldset>
          <div class="sx-banner tone-bad" *ngIf="saveError as err" role="alert"><sx-icon name="xCircle"></sx-icon><span>{{ err.message }}</span></div>
          <div class="sx-banner tone-info" *ngIf="mode === 'create'"><sx-icon name="key"></sx-icon><span>{{ 'cashiers.passwordNote' | t }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="closeForm()" [disabled]="saving">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="cashier-form" class="btn" [disabled]="saving"><i class="sx-spinner" *ngIf="saving"></i>{{ saving ? ('common.working' | t) : ('common.save' | t) }}</button>
        </div>
      </sx-modal>

      <!-- Transactions of one cashier -->
      <sx-modal [open]="!!txFor" [title]="txFor ? (('cashiers.transactionsOf' | t) + ' ' + txFor.name) : ''" size="xl" (closed)="txFor = null">
        <div *ngIf="txLoading" class="sx-skel-stack"><i class="sx-skel sx-skel-chart"></i></div>
        <sx-state *ngIf="txError as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="txFor && openTransactions(txFor)"></sx-state>
        <ng-container *ngIf="!txLoading && !txError">
          <div class="sx-filters">
            <div class="sx-field is-inline"><app-pick [options]="txTypeOptions" [(ngModel)]="txType" (ngModelChange)="txFor && resetTx()"></app-pick></div>
            <small class="sx-hint">{{ 'pager.showing' | t: { from: i18n.num(txRows.length ? (txPage - 1) * txPageSize + 1 : 0), to: i18n.num((txPage - 1) * txPageSize + txRows.length), total: i18n.num(txTotal) } }}</small>
          </div>
          <div class="sx-scroll">
            <table class="sx-table" *ngIf="txRows.length; else noOps">
              <thead><tr><th>{{ 'common.dateTime' | t }}</th><th>{{ 'transactions.type' | t }}</th><th>{{ 'common.customer' | t }}</th><th>{{ 'common.cardNumber' | t }}</th><th>{{ 'benefit.one' | t }}</th><th>{{ 'common.branch' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let op of txRows">
                  <td>{{ op.at | sdatetime }}</td>
                  <td><sx-badge kind="tx" [value]="op.type"></sx-badge></td>
                  <td>{{ op.customerName || '—' }}</td>
                  <td><code class="sx-code">{{ op.cardNumber }}</code></td>
                  <td>{{ op.benefit ? (op.benefit | loc) : '—' }}</td>
                  <td>{{ op.branch | loc }}</td>
                  <td class="align-end">{{ op.amount === null ? '—' : (op.amount | money) }}</td>
                  <td><sx-badge kind="redemption" [value]="op.status"></sx-badge></td>
                </tr>
              </tbody>
            </table>
            <ng-template #noOps><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
          </div>
          <footer class="sx-pager" *ngIf="txTotal > 0">
            <nav class="sx-pager-nav">
              <button type="button" class="btn btn-icon" [disabled]="txPage <= 1 || txLoading" (click)="goTx(txPage - 1)"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon></button>
              <span class="sx-pager-page">{{ 'pager.page' | t: { page: txPage, pages: txPages } }}</span>
              <button type="button" class="btn btn-icon" [disabled]="txPage >= txPages || txLoading" (click)="goTx(txPage + 1)"><sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
            </nav>
          </footer>
        </ng-container>
        <div sx-footer><button type="button" class="btn" (click)="txFor = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class CashiersPageComponent implements OnInit {
  readonly list: PagedList<CashierAccount>;
  cols: TableCol[] = [];
  statusOptions: PickOption[] = [];
  merchantOptions: PickOption[] = [];
  branchChoices: Branch[] = [];

  mode: FormMode | null = null;
  editing: CashierAccount | null = null;
  form = { name: '', login: '', password: '', merchantId: '', branchIds: [] as string[] };
  errors: Record<string, string> = {};
  saving = false;
  saveError: ApiError | null = null;

  txFor: CashierAccount | null = null;
  txLoading = false;
  txError: ApiError | null = null;
  txRows: CashierTransaction[] = [];
  txTotal = 0;
  txPage = 1;
  readonly txPageSize = 20;
  txType = 'all';
  txTypeOptions: PickOption[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
    readonly view: ViewStyleService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.cashiers(query), destroyRef, scope, { merchant: true }, { status: 'all' });
  }

  get modalTitle(): string {
    switch (this.mode) {
      case 'create':
        return this.i18n.t('cashiers.add');
      case 'edit':
        return this.i18n.t('cashiers.edit');
      case 'branches':
        return this.i18n.t('cashiers.assign');
      default:
        return '';
    }
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'enabled', label: t('status.account.enabled') },
      { value: 'disabled', label: t('status.account.disabled') },
    ];
    this.cols = [
      { key: 'name', label: t('cashiers.name') },
      { key: 'merchant', label: t('common.merchant'), hide: 'lg' },
      { key: 'branches', label: t('cashiers.branches'), hide: 'md' },
      { key: 'account', label: t('cashiers.account') },
      { key: 'assignment', label: t('cashiers.assignment'), hide: 'lg' },
      { key: 'created', label: t('common.created'), hide: 'lg' },
    ];
    this.txTypeOptions = [
      { value: 'all', label: t('transactions.allTypes') },
      ...(['activation', 'renewal', 'paymentConfirmation', 'redemption'] as const).map((value) => ({ value, label: t(`status.tx.${value}`) })),
    ];
    this.lookups.ready().subscribe(() => {
      this.merchantOptions = this.lookups.merchantOptions(false);
    });
    this.list.start();
  }

  openCreate(): void {
    this.begin('create', null);
    this.form.merchantId = this.session.isMerchant
      ? (this.scope.hasMerchant ? this.scope.merchantId : this.lookups.data.branches[0]?.merchantId ?? '')
      : (this.scope.merchantId !== 'all' ? this.scope.merchantId : '');
    this.onMerchant();
  }

  openEdit(row: CashierAccount): void {
    this.begin('edit', row);
    this.form = { name: row.name, login: row.login, password: '', merchantId: this.merchantOf(row), branchIds: row.branches.map((b) => b.id) };
  }

  openBranches(row: CashierAccount): void {
    this.begin('branches', row);
    const merchantId = this.merchantOf(row);
    this.form = { name: row.name, login: row.login, password: '', merchantId, branchIds: row.branches.map((b) => b.id) };
    this.branchChoices = this.lookups.branchesOf(merchantId).filter((b) => b.active || this.form.branchIds.includes(b.id));
  }

  private merchantOf(row: CashierAccount): string {
    if (row.merchantId) return row.merchantId;
    const fromBranch = this.lookups.data.branches.find((branch) => row.branches.some((item) => item.id === branch.id));
    if (fromBranch?.merchantId) return fromBranch.merchantId;
    return this.scope.hasMerchant ? this.scope.merchantId : '';
  }

  private begin(mode: FormMode, row: CashierAccount | null): void {
    this.mode = mode;
    this.editing = row;
    this.errors = {};
    this.saveError = null;
    this.saving = false;
    this.form = { name: '', login: '', password: '', merchantId: '', branchIds: [] };
    this.branchChoices = [];
  }

  onMerchant(): void {
    this.form.branchIds = [];
    this.branchChoices = this.lookups.branchesOf(this.form.merchantId).filter((b) => b.active);
  }

  toggleBranch(id: string): void {
    this.form.branchIds = this.form.branchIds.includes(id) ? this.form.branchIds.filter((x) => x !== id) : [...this.form.branchIds, id];
  }

  closeForm(): void {
    if (!this.saving) {
      this.mode = null;
    }
  }

  private validPassword(password: string): boolean {
    return password.length >= 6 && /[0-9]/.test(password) && /[a-z]/.test(password) && /[A-Z]/.test(password);
  }

  private validate(): boolean {
    const t = (key: string) => this.i18n.t(key);
    const errors: Record<string, string> = {};
    if (this.mode !== 'branches') {
      if (this.form.name.trim().length < 2) {
        errors['name'] = t('validation.required');
      }
      if (this.form.login.trim().length < 3) {
        errors['login'] = t('validation.required');
      }
    }
    if (this.mode === 'create' && !this.validPassword(this.form.password)) {
      errors['password'] = t('cashiers.passwordRule');
    }
    if (this.mode === 'create' && this.session.isAdmin && !this.form.merchantId) {
      errors['merchantId'] = t('validation.required');
    }
    if ((this.mode === 'create' || this.mode === 'branches') && !this.form.branchIds.length) {
      errors['branchIds'] = t('cashiers.branchRequired');
    }
    if ((this.mode === 'create' || this.mode === 'branches') && this.form.branchIds.some((id) => !this.branchChoices.some((branch) => branch.id === id))) {
      errors['branchIds'] = t('cashiers.branchMerchant');
    }
    this.errors = errors;
    return Object.keys(errors).length === 0;
  }

  save(): void {
    if (this.saving || !this.validate()) {
      return;
    }
    this.saving = true;
    this.saveError = null;
    const done = (message: string | undefined, fallback: string, secret?: string) => {
      this.saving = false;
      this.mode = null;
      this.toast.success(message || this.i18n.t(fallback));
      this.list.reload();
      void this.ops.revealPassword(secret);
    };
    const fail = (error: unknown) => {
      this.saving = false;
      this.saveError = asApiError(error);
    };
    if (this.mode === 'branches' && this.editing) {
      this.api.assignBranches(this.editing.id, this.form.branchIds, this.form.merchantId).subscribe({ next: (r) => done(r.message, 'toast.branchesAssigned'), error: fail });
      return;
    }
    const merchantId = this.form.merchantId || (this.scope.hasMerchant ? this.scope.merchantId : '');
    const input = { name: this.form.name.trim(), login: this.form.login.trim(), password: this.form.password, merchantId, branchIds: this.form.branchIds };
    this.api.saveCashier(this.editing?.id ?? null, input).subscribe({
      next: (r) => done(r.message, this.editing ? 'toast.cashierUpdated' : 'toast.cashierCreated', this.editing ? r.tempPassword : undefined),
      error: fail,
    });
  }

  actionsFor(row: CashierAccount): MenuAction[] {
    const enabled = row.accountStatus === 'enabled';
    const actions: MenuAction[] = [
      { id: 'edit', label: 'common.edit', icon: 'edit' },
      { id: 'branches', label: 'cashiers.assign', icon: 'store' },
      { id: 'transactions', label: 'cashiers.transactions', icon: 'history' },
      { id: 'reset', label: 'ops.resetPassword.title', icon: 'key' },
    ];
    if (row.accountStatus === 'enabled' || row.accountStatus === 'disabled') {
      actions.push({ id: 'toggle', label: enabled ? 'ops.disableCashier.title' : 'ops.enableCashier.title', icon: enabled ? 'ban' : 'checkCircle', tone: enabled ? 'danger' : 'ok' });
    }
    return actions;
  }

  onAction(action: MenuAction, row: CashierAccount): void {
    switch (action.id) {
      case 'edit':
        this.openEdit(row);
        break;
      case 'branches':
        this.openBranches(row);
        break;
      case 'transactions':
        this.openTransactions(row);
        break;
      case 'reset':
        void this.reset(row);
        break;
      case 'toggle':
        void this.toggle(row);
        break;
    }
  }

  async toggle(row: CashierAccount): Promise<void> {
    if (row.accountStatus !== 'enabled' && row.accountStatus !== 'disabled') return;
    if (await this.ops.setCashierEnabled(row.id, row.name, row.accountStatus !== 'enabled')) {
      this.list.reload();
    }
  }

  async reset(row: CashierAccount): Promise<void> {
    await this.ops.resetPassword(row.id, row.name);
  }

  openTransactions(row: CashierAccount): void {
    this.txLoading = true;
    this.txError = null;
    if (this.txFor?.id !== row.id) {
      this.txType = 'all';
      this.txPage = 1;
    }
    this.txFor = row;
    const query = { page: this.txPage, pageSize: this.txPageSize, merchantId: row.merchantId, type: this.txType };
    this.api.cashierOperations(row.id, query).subscribe({
      next: (page) => {
        this.txRows = page.items;
        this.txTotal = page.total;
        this.txLoading = false;
      },
      error: (error: unknown) => {
        this.txLoading = false;
        this.txError = asApiError(error);
      },
    });
  }

  get txPages(): number {
    return Math.max(1, Math.ceil(this.txTotal / this.txPageSize));
  }

  goTx(page: number): void {
    if (!this.txFor) return;
    this.txPage = page;
    this.openTransactions(this.txFor);
  }

  resetTx(): void {
    this.txPage = 1;
    if (this.txFor) this.openTransactions(this.txFor);
  }
}
