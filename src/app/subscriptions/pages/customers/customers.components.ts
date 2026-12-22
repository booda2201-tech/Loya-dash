import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SubscriptionsApi, ApiError, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { Customer, CustomerDetail, CustomerLookup, Payment, PhysicalCard, Redemption, ScanResult, SubscriptionRow } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { TableCol } from '../../ui/table.component';

@Component({
  selector: 'sx-customers-page',
  template: `
    <div class="sx-page page-blue">
      <!-- Super Admin: every customer linked to a subscription -->
      <ng-container *appCan="'customers.list'">
        <sx-head [title]="'customers.title' | t" [subtitle]="'customers.subtitle' | t" icon="customers" [count]="list.total ? (list.total | snum) : ''"></sx-head>

        <div class="sx-toolbar card"><div class="sx-filters">
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'customers.search' | t" />
          </label>
          <button type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
        </div></div>

        <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'customers.readOnly' | t }}</span></div>

        <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)">
          <ng-template #card let-row>
            <article class="sx-cust is-click" [style.--hue]="hueOf(row)" tabindex="0" (click)="open(row)" (keydown.enter)="open(row)">
              <header class="sx-cust-head">
                <span class="sx-cust-ava" aria-hidden="true"><i>{{ initialsOf(row.name) }}</i></span>
                <div class="sx-cust-id">
                  <b>{{ row.name }}</b>
                  <span dir="ltr" class="sx-num"><sx-icon name="phone"></sx-icon>{{ row.phone || '—' }}</span>
                </div>
              </header>
              <div class="sx-cust-stats">
                <div><b class="sx-num">{{ row.subscriptionsCount | snum }}</b><small>{{ 'customers.subscriptions' | t }}</small></div>
                <div><b class="sx-num">{{ row.cardsCount | snum }}</b><small>{{ 'customers.cards' | t }}</small></div>
              </div>
              <div class="sx-cust-shops" *ngIf="row.merchants.length">
                <span *ngFor="let m of row.merchants"><i></i>{{ m | loc }}</span>
              </div>
              <footer class="sx-cust-foot">
                <span><sx-icon name="calendar"></sx-icon>{{ row.createdAt | sdate }}</span>
                <button type="button" class="btn btn-ghost sx-view-btn" (click)="open(row); $event.stopPropagation()"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
              </footer>
            </article>
          </ng-template>
        </sx-table>
      </ng-container>

      <!-- Cashier: lookup by phone only -->
      <ng-container *appCan="'customers.lookup'">
        <sx-head [title]="'lookup.title' | t" [subtitle]="'lookup.subtitle' | t" icon="customers"></sx-head>
        <p class="sx-hint">{{ 'lookup.identityOnly' | t }}</p>

        <form class="sx-finder card" (ngSubmit)="lookup()" novalidate>
          <label class="sx-field">
            <span>{{ 'lookup.phone' | t }}</span>
            <div class="sx-finder-row">
              <input class="sx-input sx-input-xl" dir="ltr" name="phone" inputmode="tel" [(ngModel)]="phone" [placeholder]="'lookup.placeholder' | t" autocomplete="off" [disabled]="searching" />
              <button type="submit" class="btn" [disabled]="searching || !phone.trim()"><i class="sx-spinner" *ngIf="searching"></i><sx-icon *ngIf="!searching" name="search"></sx-icon>{{ searching ? ('common.working' | t) : ('lookup.search' | t) }}</button>
            </div>
          </label>
          <small class="sx-hint">{{ 'lookup.limited' | t }}</small>
        </form>

        <sx-state *ngIf="lookupError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="lookup()"></sx-state>
        <sx-state *ngIf="result?.conflict" code="CONFLICTING_PHONE" [message]="result?.message || ''"></sx-state>
        <sx-state *ngIf="result && !result.found && !result.conflict" code="NOT_FOUND" [message]="'lookup.notFound' | t"></sx-state>

        <article class="card sx-panel" *ngIf="result?.customer as customer">
          <div class="sx-panel-head"><h2>{{ customer.name }}</h2><span dir="ltr" class="sx-num">{{ customer.phone }}</span></div>
          <p class="sx-hint">{{ 'lookup.scanForMembership' | t }}</p>
          <a class="btn" routerLink="/subscriptions/scan">{{ 'nav.scanRedeem' | t }}</a>
        </article>
      </ng-container>
    </div>
  `,
})
export class CustomersPageComponent implements OnInit {
  readonly list: PagedList<Customer>;
  cols: TableCol[] = [];

  directory: SubscriptionRow[] = [];
  directoryQuery = '';
  directoryLoading = false;
  directoryError: ApiError | null = null;

  phone = '';
  searching = false;
  loadingCards = false;
  lookupError: ApiError | null = null;
  result: CustomerLookup | null = null;
  cards: ScanResult[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly router: Router,
    private readonly i18n: I18nService,
    private readonly session: SubSessionService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.customers(query), destroyRef, scope, { merchant: true });
  }

  private static readonly HUES = [330, 262, 199, 160, 38, 12, 222, 295];

  /** Stable colour per customer, same palette as the table avatars. */
  hueOf(customer: Customer): number {
    const key = customer.id || customer.name || '';
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return CustomersPageComponent.HUES[Math.abs(hash) % CustomersPageComponent.HUES.length];
  }

  initialsOf(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.length > 1 ? parts[0].charAt(0) + parts[1].charAt(0) : (parts[0] ?? '').slice(0, 2)).toUpperCase();
  }
  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'name', label: t('common.name') },
      { key: 'phone', label: t('common.phone') },
      { key: 'merchants', label: t('common.merchant'), hide: 'md' },
      { key: 'subs', label: t('customers.subscriptions'), align: 'end' },
      { key: 'cards', label: t('customers.cards'), align: 'end', hide: 'md' },
      { key: 'created', label: t('common.created'), hide: 'lg' },
    ];
    if (this.session.can('customers.list')) {
      this.list.start();
    }
  }

  get directoryRows(): SubscriptionRow[] {
    const query = this.directoryQuery.trim().toLowerCase();
    if (!query) {
      return this.directory;
    }
    return this.directory.filter((row) => `${row.customerName} ${row.plan.ar} ${row.plan.en}`.toLowerCase().includes(query));
  }

  /** Pending, active, and expired subscriptions for this cashier's merchant. Phone is not in this payload. */
  loadDirectory(): void {
    this.directoryLoading = true;
    this.directoryError = null;
    forkJoin(
      [1, 2, 3].map((status) =>
        this.api.merchantSubscriptions(status).pipe(
          catchError((error: unknown) => of({ failed: asApiError(error), rows: [] as SubscriptionRow[] })),
        ),
      ),
    ).subscribe((groups) => {
      this.directoryLoading = false;
      const failures = groups.filter((group): group is { failed: ApiError; rows: SubscriptionRow[] } => !Array.isArray(group));
      const rows = groups.flatMap((group) => (Array.isArray(group) ? group : group.rows));
      if (!rows.length && failures.length) {
        this.directoryError = failures[0].failed;
        return;
      }
      const seen = new Set<string>();
      this.directory = rows.filter((row) => {
        if (!row.id || seen.has(row.id)) {
          return false;
        }
        seen.add(row.id);
        return true;
      });
    });
  }

  open(row: Customer): void {
    void this.router.navigate(['/subscriptions/customers', row.id]);
  }

  lookup(): void {
    if (this.searching || !this.phone.trim()) {
      return;
    }
    this.searching = true;
    this.lookupError = null;
    this.result = null;
    this.cards = [];
    this.api.lookupCustomer(this.phone).subscribe({
      next: (result) => {
        this.searching = false;
        this.result = result;
        this.cards = [];
      },
      error: (error: unknown) => {
        this.searching = false;
        this.lookupError = asApiError(error);
      },
    });
  }

  private loadCards(phone: string): void {
    this.loadingCards = true;
    this.api.inspect(phone).subscribe({
      next: (rows) => {
        this.cards = rows;
        this.loadingCards = false;
      },
      error: () => {
        this.cards = [];
        this.loadingCards = false;
      },
    });
  }
}

type CustomerTab = 'overview' | 'subscriptions' | 'cards' | 'payments' | 'redemptions';

@Component({
  selector: 'sx-customer-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/customers"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'customers.back' | t }}</a>
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as c">
        <header class="sx-hero">
          <div class="sx-hero-top">
            <div class="sx-hero-id">
              <span class="sx-ava sx-hero-ava" [style.--hue]="hue(c.id)" aria-hidden="true">{{ initials(c.name) }}</span>
              <div class="sx-hero-text">
                <h1>{{ c.name || '—' }}</h1>
                <div class="sx-hero-meta">
                  <a *ngIf="c.phone" class="sx-hero-chip is-link" dir="ltr" [attr.href]="'tel:' + c.phone"><sx-icon name="phone"></sx-icon>{{ c.phone }}</a>
                  <span class="sx-hero-chip" *ngFor="let m of c.merchants"><sx-icon name="store"></sx-icon>{{ m | loc }}</span>
                </div>
              </div>
            </div>
            <span class="sx-hero-chip is-accent sx-hero-ro"><sx-icon name="shield"></sx-icon>{{ 'customers.readOnly' | t }}</span>
          </div>
        </header>

        <dl class="sx-stat-grid">
          <div><span class="sx-stat-ico"><sx-icon name="subscriptions"></sx-icon></span><dt>{{ 'customers.subscriptions' | t }}</dt><dd>{{ c.subscriptionsCount | snum }}</dd></div>
          <div><span class="sx-stat-ico"><sx-icon name="card"></sx-icon></span><dt>{{ 'customers.cards' | t }}</dt><dd>{{ c.cardsCount | snum }}</dd></div>
          <div><span class="sx-stat-ico"><sx-icon name="calendar"></sx-icon></span><dt>{{ 'common.created' | t }}</dt><dd>{{ c.createdAt | sdate }}</dd></div>
        </dl>

        <nav class="sx-tabs is-pills" role="tablist">
          <button *ngFor="let item of tabs" type="button" role="tab" [class.on]="tab === item" (click)="show(item)">{{ 'customers.tab.' + item | t }}</button>
        </nav>

        <article class="card sx-panel" *ngIf="tab === 'overview'">
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.name' | t }}</dt><dd>{{ c.name || '—' }}</dd></div>
            <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ c.phone || '—' }}</span></dd></div>
            <div><dt>{{ 'common.merchant' | t }}</dt><dd><span class="sx-tags"><span class="sx-tag" *ngFor="let m of c.merchants">{{ m | loc }}</span></span></dd></div>
            <div><dt>{{ 'common.created' | t }}</dt><dd>{{ c.createdAt | sdate }}</dd></div>
          </dl>
        </article>

        <sx-table *ngIf="tab === 'subscriptions'" [list]="subscriptions" [cols]="subCols">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <span *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</span>
              <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
              <ng-container *ngSwitchCase="'card'"><code *ngIf="row.cardNumber" class="sx-code-tag" dir="ltr">{{ row.cardNumber }}</code><span *ngIf="!row.cardNumber">—</span></ng-container>
              <span *ngSwitchCase="'end'">{{ row.endDate | sdate }}</span>
              <sx-badge *ngSwitchCase="'status'" kind="subscription" [value]="row.status"></sx-badge>
            </ng-container>
          </ng-template>
          <ng-template #actions let-row>
            <a class="btn btn-icon" [routerLink]="['/subscriptions/subscriptions', row.id]" [attr.aria-label]="'common.view' | t"><sx-icon name="eye"></sx-icon></a>
          </ng-template>
        </sx-table>

        <sx-table *ngIf="tab === 'cards'" [list]="cards" [cols]="cardCols">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <span *ngSwitchCase="'number'">{{ row.cardNumber || '—' }}</span>
              <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
              <sx-badge *ngSwitchCase="'status'" kind="card" [value]="row.status"></sx-badge>
              <span *ngSwitchCase="'activation'">{{ row.activationDate | sdate }}</span>
            </ng-container>
          </ng-template>
        </sx-table>

        <sx-table *ngIf="tab === 'payments'" [list]="payments" [cols]="payCols">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <span *ngSwitchCase="'reference'"><code class="sx-code">{{ row.reference }}</code></span>
              <span *ngSwitchCase="'date'">{{ row.date | sdatetime }}</span>
              <sx-badge *ngSwitchCase="'operation'" kind="operation" [value]="row.operation"></sx-badge>
              <span *ngSwitchCase="'amount'">{{ row.amount | money }}</span>
              <sx-badge *ngSwitchCase="'status'" kind="payment" [value]="row.status"></sx-badge>
            </ng-container>
          </ng-template>
        </sx-table>

        <sx-table *ngIf="tab === 'redemptions'" [list]="redemptions" [cols]="redCols">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <span *ngSwitchCase="'at'">{{ row.at | sdatetime }}</span>
              <span *ngSwitchCase="'benefit'">{{ row.benefit ? (row.benefit | loc) : '—' }}</span>
              <ng-container *ngSwitchCase="'card'"><code *ngIf="row.cardNumber" class="sx-code-tag" dir="ltr">{{ row.cardNumber }}</code><span *ngIf="!row.cardNumber">—</span></ng-container>
              <span *ngSwitchCase="'branch'">{{ (row.branch | loc) || '—' }}</span>
              <sx-badge *ngSwitchCase="'status'" kind="redemption" [value]="row.status"></sx-badge>
            </ng-container>
          </ng-template>
        </sx-table>
      </ng-container>
    </div>
  `,
})
export class CustomerDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<CustomerDetail>();
  readonly tabs: CustomerTab[] = ['overview', 'subscriptions', 'cards', 'payments', 'redemptions'];
  tab: CustomerTab = 'overview';
  subscriptions!: PagedList<SubscriptionRow>;
  cards!: PagedList<PhysicalCard>;
  payments!: PagedList<Payment>;
  redemptions!: PagedList<Redemption>;
  subCols: TableCol[] = [];
  cardCols: TableCol[] = [];
  payCols: TableCol[] = [];
  redCols: TableCol[] = [];
  private id = '';
  private started = { subscriptions: false, cards: false, payments: false, redemptions: false };

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    readonly i18n: I18nService,
    scope: SubScopeService,
    destroyRef: DestroyRef,
  ) {
    this.subscriptions = new PagedList((query) => this.api.subscriptions({ ...query, customerId: this.id }), destroyRef, scope, { merchant: true });
    this.cards = new PagedList((query) => this.api.cards({ ...query, customerId: this.id }), destroyRef, scope, { merchant: true });
    this.payments = new PagedList((query) => this.api.payments({ ...query, customerId: this.id }), destroyRef, scope, { merchant: true });
    this.redemptions = new PagedList((query) => this.api.redemptions({ ...query, customerId: this.id }), destroyRef, scope, { merchant: true });
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    const t = (key: string) => this.i18n.t(key);
    this.subCols = [
      { key: 'merchant', label: t('common.merchant') },
      { key: 'plan', label: t('common.plan') },
      { key: 'card', label: t('common.cardNumber') },
      { key: 'end', label: t('subs.end') },
      { key: 'status', label: t('subs.status') },
    ];
    this.cardCols = [
      { key: 'number', label: t('common.cardNumber') },
      { key: 'plan', label: t('common.plan') },
      { key: 'status', label: t('common.status') },
      { key: 'activation', label: t('cards.activation') },
    ];
    this.payCols = [
      { key: 'reference', label: t('common.reference') },
      { key: 'date', label: t('common.date') },
      { key: 'operation', label: t('common.operation') },
      { key: 'amount', label: t('common.amount') },
      { key: 'status', label: t('common.status') },
    ];
    this.redCols = [
      { key: 'at', label: t('common.dateTime') },
      { key: 'benefit', label: t('benefit.one') },
      { key: 'card', label: t('common.cardNumber') },
      { key: 'branch', label: t('common.branch') },
      { key: 'status', label: t('common.status') },
    ];
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.customer(this.id));
  }

  initials(name: string | null | undefined): string {
    const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
    return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '•';
  }

  /** Stable avatar tint per customer. */
  hue(seed: string): number {
    const hues = [330, 262, 199, 160, 38, 12, 222, 295];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    return hues[Math.abs(hash) % hues.length];
  }

  show(tab: CustomerTab): void {
    this.tab = tab;
    if (tab === 'overview' || this.started[tab]) return;
    this.started[tab] = true;
    if (tab === 'subscriptions') this.subscriptions.start();
    if (tab === 'cards') this.cards.start();
    if (tab === 'payments') this.payments.start();
    if (tab === 'redemptions') this.redemptions.start();
  }
}
