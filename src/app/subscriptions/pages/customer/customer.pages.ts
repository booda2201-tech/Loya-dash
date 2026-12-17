import { Component, OnDestroy, OnInit } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/services/auth.service';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { benefitValue } from '../../core/benefits';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { AccountProfile, CatalogMerchant, CatalogPlan, MemberCard, PlanBenefit, SubscriptionStatus } from '../../core/models';
import { ToastService } from '../../core/toast.service';

export type MembershipAction = 'subscribe' | 'pending' | 'active' | 'expired' | 'suspended';

const OPEN_FIRST: SubscriptionStatus[] = ['pendingPayment', 'suspended', 'active'];

/**
 * Pending, suspended, and still-active memberships block another request.
 * An expired membership does not: the backend accepts a new request once the paid period has finished.
 * Renewal itself stays with the cashier and is never started from here.
 */
export function membershipAction(rows: MemberCard[], planId: string): { kind: MembershipAction; row: MemberCard | null } {
  const mine = rows.filter((row) => row.planId === planId);
  for (const status of OPEN_FIRST) {
    const row = mine.find((item) => item.subscriptionStatus === status);
    if (!row) continue;
    if (status === 'pendingPayment') return { kind: 'pending', row };
    if (status === 'suspended') return { kind: 'suspended', row };
    return { kind: 'active', row };
  }
  return { kind: 'subscribe', row: null };
}

export function expiredMembership(rows: MemberCard[], planId: string): MemberCard | null {
  return rows.find((row) => row.planId === planId && row.subscriptionStatus === 'expired') ?? null;
}

@Component({
  selector: 'sx-customer-home',
  template: `
    <div class="cx">
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="cx-skel" aria-busy="true"></div>
      <ng-container *ngIf="loader.data as data">
        <header class="cx-hello">
          <div>
            <p>{{ 'customer.homeTitle' | t }}</p>
            <h2>{{ name }}</h2>
          </div>
          <a class="cx-quiet" routerLink="/subscriptions/explore">{{ 'nav.explore' | t }}</a>
        </header>

        <a class="cx-alert" *ngIf="pending.length" routerLink="/subscriptions/history">
          <strong>{{ 'customer.pendingBanner' | t: { n: pending.length } }}</strong>
          <small>{{ 'customer.action.viewRequest' | t }}</small>
        </a>

        <div class="cx-split">
        <section>
          <div class="cx-row">
            <h3>{{ 'customer.memberships' | t }}</h3>
            <a routerLink="/subscriptions/history">{{ 'nav.history' | t }}</a>
          </div>
          <sx-state *ngIf="!memberships.length" [compact]="true" code="EMPTY" [message]="'customer.noMemberships' | t"></sx-state>
          <div class="cx-list">
            <a class="cx-member" *ngFor="let row of memberships" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">
              <span class="cx-logo">
                <img *ngIf="row.merchantLogo; else mark" [src]="row.merchantLogo" alt="" />
                <ng-template #mark>{{ (row.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <span>
                <b>{{ row.plan | loc }}</b>
                <small>{{ row.merchant | loc }}</small>
              </span>
              <sx-badge *ngIf="row.subscriptionStatus" kind="subscription" [value]="row.subscriptionStatus"></sx-badge>
            </a>
          </div>
        </section>

        <section>
          <div class="cx-row">
            <h3>{{ 'customer.wallet' | t }}</h3>
            <a routerLink="/subscriptions/my-cards">{{ 'nav.myCards' | t }}</a>
          </div>
          <p class="cx-note" *ngIf="data.cards === null">{{ 'customer.cardsUnavailable' | t }}</p>
          <sx-state *ngIf="data.cards && !data.cards.length" [compact]="true" code="EMPTY" [message]="'myCards.empty' | t"></sx-state>
          <div class="cx-cards" *ngIf="data.cards?.length">
            <a class="cx-pass" *ngFor="let card of data.cards" [routerLink]="card.subscriptionId ? ['/subscriptions/my-cards', card.subscriptionId] : '/subscriptions/my-cards'">
              <span class="cx-pass-top">
                <b>{{ card.merchant | loc }}</b>
                <sx-badge *ngIf="card.subscriptionStatus" kind="subscription" [value]="card.subscriptionStatus"></sx-badge>
              </span>
              <span class="cx-pass-plan">{{ card.plan | loc }}</span>
              <code *ngIf="card.cardNumber" dir="ltr">{{ card.cardNumber }}</code>
              <small *ngIf="card.qrCode">{{ 'myCards.showQr' | t }}</small>
            </a>
          </div>
        </section>
        </div>
      </ng-container>
    </div>
  `,
})
export class CustomerHomeComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<{ cards: MemberCard[] | null; requests: MemberCard[] }>();
  memberships: MemberCard[] = [];
  pending: MemberCard[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly auth: AuthService,
  ) {}

  get name(): string {
    return this.auth.user?.name || '';
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(
      forkJoin({
        cards: this.api.myCards().pipe(catchError(() => of(null))),
        requests: this.api.myRequests(),
      }),
      (data) => {
        this.pending = data.requests.filter((row) => row.subscriptionStatus === 'pendingPayment');
        this.memberships = data.requests.filter((row) => row.subscriptionStatus === 'active' || row.subscriptionStatus === 'suspended' || row.subscriptionStatus === 'expired');
      },
    );
  }
}

@Component({
  selector: 'sx-explore-page',
  template: `
    <div class="cx">
      <p class="cx-note">{{ 'customer.payAtCashier' | t }}</p>
      <sx-state *ngIf="error" code="UNKNOWN" [message]="error" [retryable]="true" (retry)="loadMerchants()"></sx-state>
      <div *ngIf="loading" class="cx-skel" aria-busy="true"></div>

      <div class="cx-cards" *ngIf="!merchant && !plan && merchants.length">
        <button type="button" class="cx-member" *ngFor="let row of merchants" (click)="openMerchant(row)">
          <span class="cx-logo">
            <img *ngIf="row.logoUrl; else mark" [src]="row.logoUrl" alt="" />
            <ng-template #mark>{{ (row.name | loc).charAt(0) }}</ng-template>
          </span>
          <span><b>{{ row.name | loc }}</b><small>{{ row.category }}<span *ngIf="row.city"> · {{ row.city }}</span></small></span>
        </button>
      </div>
      <sx-state *ngIf="!loading && !error && !merchant && !merchants.length" code="EMPTY"></sx-state>

      <ng-container *ngIf="merchant && !plan">
        <button type="button" class="cx-back" (click)="closeMerchant()"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'customer.allMerchants' | t }}</button>
        <header class="cx-brand">
          <span class="cx-logo is-lg">
            <img *ngIf="merchant.logoUrl; else mark" [src]="merchant.logoUrl" alt="" />
            <ng-template #mark>{{ (merchant.name | loc).charAt(0) }}</ng-template>
          </span>
          <div>
            <h2>{{ merchant.name | loc }}</h2>
            <p>{{ merchant.category }}<span *ngIf="merchant.city"> · {{ merchant.city }}</span></p>
          </div>
        </header>
        <sx-state *ngIf="!plans.length && !loading" code="EMPTY" [message]="'customer.noPlans' | t"></sx-state>
        <div class="cx-cards">
          <button type="button" class="cx-plan" *ngFor="let row of plans" (click)="openPlan(row)">
            <span>
              <b>{{ row.name | loc }}</b>
              <small>{{ row.price | money }} · {{ 'common.days' | t: { n: row.durationDays } }}</small>
            </span>
            <em>{{ actionLabel(row) }}</em>
          </button>
        </div>
      </ng-container>

      <ng-container *ngIf="merchant && plan as current">
        <button type="button" class="cx-back" (click)="plan = null"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ merchant.name | loc }}</button>
        <div class="cx-split">
        <article class="cx-sheet">
          <h2>{{ current.name | loc }}</h2>
          <p *ngIf="current.description.ar || current.description.en">{{ current.description | loc }}</p>
          <p class="cx-price">{{ current.price | money }} <small>{{ 'common.days' | t: { n: current.durationDays } }}</small></p>
          <p class="cx-note" *ngIf="actionOf(current).kind === 'suspended'">{{ 'customer.suspended' | t }}</p>
          <p class="cx-note" *ngIf="expiredOf(current) as old">{{ renewalText(old) }}</p>
          <div class="cx-banner is-ok" *ngIf="requested"><span>{{ 'customer.requested' | t }}</span></div>
          <div class="cx-banner is-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
          <button *ngIf="actionOf(current).kind === 'subscribe' && !keepsCurrentCard(current) && !requested" type="button" class="cx-cta" [disabled]="saving" (click)="request(current)">{{ 'customer.request' | t }}</button>
          <a *ngIf="expiredOf(current) as old" class="cx-quiet" [routerLink]="['/subscriptions/my-cards', old.subscriptionId]">{{ 'customer.action.viewMembership' | t }}</a>
          <a *ngIf="actionOf(current).row?.subscriptionId && actionOf(current).kind !== 'subscribe'" class="cx-cta" [routerLink]="['/subscriptions/my-cards', actionOf(current).row!.subscriptionId]">{{ actionLabel(current) }}</a>
        </article>
        <div class="cx-stack">
        <section>
          <h3>{{ 'customer.guaranteed' | t }}</h3>
          <sx-state *ngIf="!current.benefits.length" [compact]="true" code="EMPTY"></sx-state>
          <div class="cx-cards">
          <article class="cx-sheet" *ngFor="let benefit of current.benefits">
            <h3>{{ benefit.name | loc }}</h3>
            <p *ngIf="benefit.description.ar || benefit.description.en">{{ benefit.description | loc }}</p>
            <p>{{ value(benefit) }} · {{ ('benefit.limitType.' + benefit.usageLimitType) | t }}<span *ngIf="benefit.usageLimit"> · {{ benefit.usageLimit | snum }}</span></p>
            <p class="cx-note">{{ schedule(benefit.availableFrom, benefit.availableUntil, benefit.daysOfWeek, benefit.startTime, benefit.endTime) }}</p>
          </article>
          </div>
        </section>
        <section *ngIf="current.offers.length">
          <h3>{{ 'customer.offers' | t }}</h3>
          <div class="cx-cards">
          <article class="cx-sheet" *ngFor="let offer of current.offers">
            <h3>{{ offer.name | loc }}</h3>
            <p *ngIf="offer.description.ar || offer.description.en">{{ offer.description | loc }}</p>
            <p>{{ ('benefit.type.' + offer.type) | t }} · {{ ('benefit.limitType.' + offer.usageLimitType) | t }}<span *ngIf="offer.usageLimit"> · {{ offer.usageLimit | snum }}</span></p>
            <p class="cx-note">{{ schedule(offer.availableFrom, offer.availableUntil, offer.daysOfWeek, offer.startTime, offer.endTime) }}</p>
          </article>
          </div>
        </section>
        </div>
        </div>
      </ng-container>
    </div>
  `,
})
export class ExplorePageComponent implements OnInit {
  merchants: CatalogMerchant[] = [];
  plans: CatalogPlan[] = [];
  memberships: MemberCard[] = [];
  merchant: CatalogMerchant | null = null;
  plan: CatalogPlan | null = null;
  loading = false;
  saving = false;
  requested = false;
  error = '';
  saveError = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.loadMerchants();
  }

  loadMerchants(): void {
    this.loading = true;
    this.error = '';
    forkJoin({
      merchants: this.api.catalogMerchants(),
      memberships: this.api.myRequests(),
    }).subscribe({
      next: ({ merchants, memberships }) => {
        this.merchants = merchants;
        this.memberships = memberships;
        this.loading = false;
      },
      error: (error: unknown) => {
        this.loading = false;
        this.error = asApiError(error).message;
      },
    });
  }

  openMerchant(row: CatalogMerchant): void {
    this.merchant = row;
    this.plan = null;
    this.plans = [];
    this.loading = true;
    this.api.catalogPlans(row.id).subscribe({
      next: (rows) => {
        this.plans = rows.filter((item) => item.status === 'active');
        this.loading = false;
      },
      error: (error: unknown) => {
        this.loading = false;
        this.error = asApiError(error).message;
      },
    });
  }

  openPlan(row: CatalogPlan): void {
    this.requested = false;
    this.saveError = '';
    this.plan = row;
  }

  closeMerchant(): void {
    this.merchant = null;
    this.plan = null;
    this.plans = [];
  }

  actionOf(plan: CatalogPlan): { kind: MembershipAction; row: MemberCard | null } {
    return membershipAction(this.memberships, plan.id);
  }

  actionLabel(plan: CatalogPlan): string {
    const kind = this.actionOf(plan).kind;
    const label = this.keepsCurrentCard(plan) ? 'viewMembership' : kind === 'subscribe' ? 'subscribe' : kind === 'pending' ? 'viewRequest' : kind === 'suspended' ? 'suspended' : 'viewMembership';
    return this.i18n.t(`customer.action.${label}`);
  }

  /** The backend can renew the card already on this membership, so a new request would assign another card. */
  keepsCurrentCard(plan: CatalogPlan): boolean {
    const expired = this.expiredOf(plan);
    if (!expired || this.actionOf(plan).kind !== 'subscribe') return false;
    return expired.canRenew === true || (expired.canRenew === null && expired.cardLinked === true);
  }

  expiredOf(plan: CatalogPlan): MemberCard | null {
    return expiredMembership(this.memberships, plan.id);
  }

  renewalText(row: MemberCard | null): string {
    if (row?.canRenew === true) return this.i18n.t('customer.canRenew');
    if (row?.canRenew === false) return this.i18n.t('customer.renewClosed');
    return this.i18n.t('customer.renewUnknown');
  }

  request(plan: CatalogPlan): void {
    if (this.saving || this.actionOf(plan).kind !== 'subscribe' || this.keepsCurrentCard(plan)) return;
    this.saving = true;
    this.saveError = '';
    this.api.subscribe(plan.id).subscribe({
      next: () => {
        this.saving = false;
        this.requested = true;
        this.toast.success(this.i18n.t('customer.requested'));
        this.api.myRequests().subscribe({
          next: (rows) => (this.memberships = rows),
          error: () => undefined,
        });
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
  }

  value(benefit: PlanBenefit): string {
    return benefitValue(this.i18n, benefit);
  }

  schedule(from: string | null | undefined, until: string | null | undefined, days: number | null | undefined, start: string | null | undefined, end: string | null | undefined): string {
    const names = [0, 1, 2, 3, 4, 5, 6].filter((bit) => ((days ?? 0) & (1 << bit)) !== 0).map((bit) => this.i18n.t(`benefit.day.${bit}`));
    return [from && until ? `${from} – ${until}` : from || until || '', names.join(' · '), start && end ? `${start}–${end}` : ''].filter(Boolean).join(' · ');
  }
}

@Component({
  selector: 'sx-customer-history',
  template: `
    <div class="cx">
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="cx-skel" aria-busy="true"></div>
      <sx-state *ngIf="loader.data && !rows.length" code="EMPTY" [message]="'customer.noMemberships' | t"></sx-state>
      <div class="cx-cards" *ngIf="rows.length">
        <article class="cx-sheet" *ngFor="let row of rows">
          <div class="cx-row">
            <h2>{{ row.plan | loc }}</h2>
            <sx-badge *ngIf="row.subscriptionStatus" kind="subscription" [value]="row.subscriptionStatus"></sx-badge>
          </div>
          <p>{{ row.merchant | loc }}</p>
          <p class="cx-note" *ngIf="row.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }}</p>
          <p class="cx-note" *ngIf="row.subscriptionStatus !== 'pendingPayment' && row.cardLinked === false">{{ 'customer.noCard' | t }}</p>
          <p *ngIf="row.startDate || row.endDate">{{ row.startDate | sdate }} – {{ row.endDate | sdate }}</p>
          <p *ngIf="row.subscriptionStatus === 'expired'">{{ row.canRenew === true ? ('customer.canRenew' | t) : row.canRenew === false ? ('customer.renewClosed' | t) : ('customer.renewUnknown' | t) }}</p>
          <div class="cx-actions">
            <a *ngIf="row.subscriptionId" class="cx-cta" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">{{ 'myCards.details' | t }}</a>
            <button *ngIf="row.subscriptionStatus === 'pendingPayment' && row.subscriptionId" type="button" class="cx-quiet" (click)="cancel(row)">{{ 'customer.cancelRequest' | t }}</button>
          </div>
        </article>
      </div>
    </div>
  `,
})
export class CustomerHistoryComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberCard[]>();
  rows: MemberCard[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly toast: ToastService,
    private readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.myRequests(), (rows) => (this.rows = rows));
  }

  cancel(row: MemberCard): void {
    if (!row.subscriptionId) return;
    this.api.cancelMyRequest(row.subscriptionId).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('customer.cancelled'));
        this.load();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }
}

@Component({
  selector: 'sx-customer-profile',
  template: `
    <div class="cx">
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div class="cx-split" *ngIf="loader.data as profile">
      <article class="cx-sheet">
        <span class="cx-avatar">{{ (profile.name || '—').charAt(0) }}</span>
        <h2>{{ profile.name || '—' }}</h2>
        <dl>
          <div><dt>{{ 'customer.phone' | t }}</dt><dd dir="ltr">{{ profile.phone || '—' }}</dd></div>
          <div><dt>{{ 'customer.email' | t }}</dt><dd dir="ltr">{{ profile.email || '—' }}</dd></div>
        </dl>
        <p class="cx-note">{{ 'customer.profileReadOnly' | t }}</p>
      </article>
      <form class="cx-sheet" (ngSubmit)="save()" novalidate>
        <h2>{{ 'customer.password' | t }}</h2>
        <label>{{ 'customer.currentPassword' | t }}<input type="password" name="current" [(ngModel)]="currentPassword" autocomplete="current-password" /></label>
        <label>{{ 'customer.newPassword' | t }}<input type="password" name="next" [(ngModel)]="newPassword" autocomplete="new-password" /></label>
        <p class="cx-banner is-bad" *ngIf="error">{{ error }}</p>
        <p class="cx-banner is-ok" *ngIf="saved">{{ 'customer.passwordSaved' | t }}</p>
        <button type="submit" class="cx-cta" [disabled]="saving">{{ 'common.save' | t }}</button>
      </form>
      </div>
      <button type="button" class="cx-quiet" (click)="auth.logout()">{{ 'nav.exit' | t }}</button>
    </div>
  `,
})
export class CustomerProfileComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<AccountProfile>();
  currentPassword = '';
  newPassword = '';
  saving = false;
  saved = false;
  error = '';

  constructor(
    private readonly api: SubscriptionsApi,
    readonly auth: AuthService,
    private readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.loader.run(this.api.account());
  }

  save(): void {
    this.error = '';
    this.saved = false;
    if (!this.currentPassword || !this.newPassword) {
      this.error = this.i18n.t('validation.required');
      return;
    }
    this.saving = true;
    this.api.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.saving = false;
        this.saved = true;
        this.currentPassword = '';
        this.newPassword = '';
      },
      error: (error: unknown) => {
        this.saving = false;
        this.error = asApiError(error).message;
      },
    });
  }
}
