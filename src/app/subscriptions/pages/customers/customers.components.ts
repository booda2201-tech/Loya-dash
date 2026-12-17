import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SubscriptionsApi, ApiError, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { Customer, CustomerDetail, CustomerLookup, ScanResult, SubscriptionRow } from '../../core/models';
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
        </div></div>

        <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'customers.readOnly' | t }}</span></div>

        <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)" [note]="'lists.loadedNote' | t">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <strong *ngSwitchCase="'name'">{{ row.name }}</strong>
              <span *ngSwitchCase="'phone'" dir="ltr" class="sx-num">{{ row.phone || '—' }}</span>
              <span *ngSwitchCase="'merchants'" class="sx-tags"><span class="sx-tag" *ngFor="let m of row.merchants">{{ m | loc }}</span></span>
              <span *ngSwitchCase="'subs'" class="sx-num">{{ row.subscriptionsCount | snum }}</span>
              <span *ngSwitchCase="'cards'" class="sx-num">{{ row.cardsCount | snum }}</span>
              <span *ngSwitchCase="'created'">{{ row.createdAt | sdate }}</span>
            </ng-container>
          </ng-template>
          <ng-template #actions let-row>
            <button type="button" class="btn btn-icon" [attr.aria-label]="'common.view' | t" (click)="open(row)"><sx-icon name="eye"></sx-icon></button>
          </ng-template>
          <ng-template #card let-row>
            <article class="sx-rec is-click" tabindex="0" (click)="open(row)" (keydown.enter)="open(row)">
              <div class="sx-rec-top">
                <i class="sx-rec-mark" aria-hidden="true">{{ row.name.charAt(0) }}</i>
                <div class="sx-rec-title"><b>{{ row.name }}</b><small dir="ltr" class="sx-num">{{ row.phone }}</small></div>
              </div>
              <dl class="sx-rec-facts">
                <div><dt>{{ 'customers.subscriptions' | t }}</dt><dd class="sx-num">{{ row.subscriptionsCount | snum }}</dd></div>
                <div><dt>{{ 'customers.cards' | t }}</dt><dd class="sx-num">{{ row.cardsCount | snum }}</dd></div>
                <div class="is-wide"><dt>{{ 'common.merchant' | t }}</dt><dd><span class="sx-tags"><span class="sx-tag" *ngFor="let m of row.merchants">{{ m | loc }}</span></span></dd></div>
              </dl>
              <footer class="sx-rec-foot">
                <span>{{ 'common.created' | t }}: {{ row.createdAt | sdate }}</span>
                <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                  <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="open(row)"><sx-icon name="eye"></sx-icon></button>
                </div>
              </footer>
            </article>
          </ng-template>
        </sx-table>
      </ng-container>

      <!-- Cashier: lookup by phone only -->
      <ng-container *appCan="'customers.lookup'">
        <sx-head [title]="'lookup.title' | t" [subtitle]="'lookup.subtitle' | t" icon="customers"></sx-head>
        <section class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'customers.known' | t }}</h2></div>
          <p class="sx-hint">{{ 'customers.knownHint' | t }}</p>
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="directoryQuery" name="directory" [placeholder]="'customers.filterName' | t" />
          </label>
          <sx-state *ngIf="directoryLoading" [compact]="true" code="EMPTY" [message]="'common.loading' | t"></sx-state>
          <sx-state *ngIf="directoryError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="loadDirectory()"></sx-state>
          <div class="sx-scroll" *ngIf="!directoryLoading && directoryRows.length">
            <table class="sx-table">
              <thead>
                <tr>
                  <th>{{ 'common.name' | t }}</th>
                  <th>{{ 'common.plan' | t }}</th>
                  <th>{{ 'common.status' | t }}</th>
                  <th>{{ 'subs.end' | t }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let row of directoryRows">
                  <td>{{ row.customerName || '—' }}</td>
                  <td>{{ row.plan | loc }}</td>
                  <td><sx-badge kind="subscription" [value]="row.status"></sx-badge></td>
                  <td>{{ row.endDate | sdate }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <sx-state *ngIf="!directoryLoading && !directoryError && !directoryRows.length" [compact]="true" code="EMPTY"></sx-state>
        </section>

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
          <p class="sx-hint" *ngIf="loadingCards">{{ 'common.loading' | t }}</p>
          <div class="sx-cardlist" *ngIf="cards.length">
            <a *ngFor="let item of cards" class="sx-cardrow" [routerLink]="['/subscriptions/scan']" [queryParams]="{ q: item.card?.cardNumber }">
              <code class="sx-code">{{ item.card?.cardNumber }}</code>
              <span>{{ item.plan?.name | loc }}</span>
              <sx-badge kind="card" [value]="item.card?.status"></sx-badge>
              <sx-badge *ngIf="item.subscription" kind="subscription" [value]="item.subscription.status"></sx-badge>
              <small *ngIf="item.subscription">{{ 'subs.end' | t }}: {{ item.subscription.endDate | sdate }}</small>
              <sx-icon name="chevronEnd"></sx-icon>
            </a>
          </div>
          <sx-state *ngIf="!loadingCards && !cards.length" [compact]="true" code="EMPTY"></sx-state>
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
    } else if (this.session.can('customers.lookup')) {
      this.loadDirectory();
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
        if (result.customer) {
          this.loadCards(result.customer.phone);
        }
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

type CustomerTab = 'subscriptions' | 'cards' | 'payments' | 'redemptions';

@Component({
  selector: 'sx-customer-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/customers"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'customers.back' | t }}</a>
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as c">
        <header class="sx-record">
          <div>
            <h1>{{ c.name }}</h1>
            <p dir="ltr">{{ c.phone || '—' }}</p>
            <p class="sx-tags"><span class="sx-tag" *ngFor="let m of c.merchants">{{ m | loc }}</span></p>
          </div>
          <dl class="sx-metric-list">
            <div><dt>{{ 'customers.subscriptions' | t }}</dt><dd>{{ c.subscriptionsCount | snum }}</dd></div>
            <div><dt>{{ 'customers.cards' | t }}</dt><dd>{{ c.cardsCount | snum }}</dd></div>
            <div><dt>{{ 'nav.payments' | t }}</dt><dd>{{ c.payments.length | snum }}</dd></div>
            <div><dt>{{ 'nav.redemptions' | t }}</dt><dd>{{ c.redemptions.length | snum }}</dd></div>
          </dl>
        </header>
        <p class="sx-hint">{{ 'lists.loadedNote' | t }}</p>
        <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'customers.readOnly' | t }}</span></div>

        <nav class="sx-tabs" role="tablist">
          <button *ngFor="let item of tabs" type="button" role="tab" [class.on]="tab === item" (click)="tab = item">{{ 'customers.tab.' + item | t }}</button>
        </nav>

        <article class="card sx-panel" [ngSwitch]="tab">
          <div class="sx-scroll" *ngSwitchCase="'subscriptions'">
            <table class="sx-table" *ngIf="c.subscriptions.length; else none">
              <thead><tr><th>{{ 'common.merchant' | t }}</th><th>{{ 'common.plan' | t }}</th><th>{{ 'common.cardNumber' | t }}</th><th>{{ 'subs.end' | t }}</th><th>{{ 'subs.status' | t }}</th><th></th></tr></thead>
              <tbody><tr *ngFor="let s of c.subscriptions"><td>{{ s.merchant | loc }}</td><td>{{ s.plan | loc }}</td><td>{{ s.cardNumber || '—' }}</td><td>{{ s.endDate | sdate }}</td><td><sx-badge kind="subscription" [value]="s.status"></sx-badge></td><td class="col-actions"><a class="btn btn-icon" [routerLink]="['/subscriptions/subscriptions', s.id]" [attr.aria-label]="'common.view' | t"><sx-icon name="eye"></sx-icon></a></td></tr></tbody>
            </table>
          </div>
          <div class="sx-scroll" *ngSwitchCase="'cards'">
            <table class="sx-table" *ngIf="c.cards.length; else none">
              <thead><tr><th>{{ 'common.cardNumber' | t }}</th><th>{{ 'common.plan' | t }}</th><th>{{ 'common.status' | t }}</th><th>{{ 'cards.activation' | t }}</th></tr></thead>
              <tbody><tr *ngFor="let card of c.cards"><td>{{ card.cardNumber || '—' }}</td><td>{{ card.plan | loc }}</td><td><sx-badge kind="card" [value]="card.status"></sx-badge></td><td>{{ card.activationDate | sdate }}</td></tr></tbody>
            </table>
          </div>
          <div class="sx-scroll" *ngSwitchCase="'payments'">
            <table class="sx-table" *ngIf="c.payments.length; else none">
              <thead><tr><th>{{ 'common.reference' | t }}</th><th>{{ 'common.date' | t }}</th><th>{{ 'common.operation' | t }}</th><th class="align-end">{{ 'common.amount' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
              <tbody><tr *ngFor="let p of c.payments"><td><code class="sx-code">{{ p.reference }}</code></td><td>{{ p.date | sdatetime }}</td><td><sx-badge kind="operation" [value]="p.operation"></sx-badge></td><td class="align-end">{{ p.amount | money }}</td><td><sx-badge kind="payment" [value]="p.status"></sx-badge></td></tr></tbody>
            </table>
          </div>
          <div class="sx-scroll" *ngSwitchCase="'redemptions'">
            <table class="sx-table" *ngIf="c.redemptions.length; else none">
              <thead><tr><th>{{ 'common.dateTime' | t }}</th><th>{{ 'benefit.one' | t }}</th><th>{{ 'common.cardNumber' | t }}</th><th>{{ 'common.branch' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
              <tbody><tr *ngFor="let r of c.redemptions"><td>{{ r.at | sdatetime }}</td><td>{{ r.benefit ? (r.benefit | loc) : '—' }}</td><td>{{ r.cardNumber || '—' }}</td><td>{{ (r.branch | loc) || '—' }}</td><td><sx-badge kind="redemption" [value]="r.status"></sx-badge></td></tr></tbody>
            </table>
          </div>
          <ng-template #none><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
        </article>
      </ng-container>
    </div>
  `,
})
export class CustomerDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<CustomerDetail>();
  readonly tabs: CustomerTab[] = ['subscriptions', 'cards', 'payments', 'redemptions'];
  tab: CustomerTab = 'subscriptions';
  private id = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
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
    this.loader.run(this.api.customer(this.id));
  }
}
