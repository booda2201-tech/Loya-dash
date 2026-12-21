import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { benefitValue, branchText, groupByCategory, sharedRuleText } from '../../core/benefits';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import {
  AccountProfile,
  CatalogMerchant,
  CatalogOffer,
  CatalogPlan,
  CustomerHistoryQuery,
  CustomerPaymentHistory,
  CustomerPeriodHistory,
  CustomerRedemptionHistory,
  MemberCard,
  MemberSubscription,
  PeriodBenefit,
  PlanBenefit,
  SharedUsageRule,
  SubscriptionStatus,
} from '../../core/models';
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
        </header>

        <nav class="cx-quick" [attr.aria-label]="'customer.quick' | t">
          <a routerLink="/subscriptions/my-cards">{{ 'nav.myCards' | t }}</a>
          <a routerLink="/subscriptions/history">{{ 'customer.subscriptions' | t }}</a>
          <a routerLink="/subscriptions/explore">{{ 'nav.explore' | t }}</a>
          <a routerLink="/subscriptions/history" [queryParams]="{ tab: 'redemptions' }">{{ 'nav.history' | t }}</a>
        </nav>

        <a class="cx-alert" *ngIf="pending.length" routerLink="/subscriptions/history" [queryParams]="{ tab: 'pending' }">
          <strong>{{ 'customer.pendingBanner' | t: { n: pending.length } }}</strong>
          <small>{{ 'customer.action.viewRequest' | t }}</small>
        </a>

        <div class="cx-split">
          <section>
            <div class="cx-row">
              <h3>{{ 'customer.memberships' | t }}</h3>
              <a routerLink="/subscriptions/history">{{ 'customer.subscriptions' | t }}</a>
            </div>
            <sx-state *ngIf="!active.length" [compact]="true" code="EMPTY" [message]="'customer.noMemberships' | t"></sx-state>
            <div class="cx-list">
              <a class="cx-member" *ngFor="let row of active" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">
                <span class="cx-logo">
                  <img *ngIf="row.merchantLogo; else mark" [src]="row.merchantLogo" alt="" loading="lazy" decoding="async" />
                  <ng-template #mark>{{ (row.merchant | loc).charAt(0) }}</ng-template>
                </span>
                <span>
                  <b>{{ row.plan | loc }}</b>
                  <small>{{ row.merchant | loc }}</small>
                  <small *ngIf="row.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: row.remainingDays } }}</small>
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
              <a class="cx-pass" *ngFor="let card of data.cards" [style.--cx-accent]="card.accent || null" [routerLink]="card.subscriptionId ? ['/subscriptions/my-cards', card.subscriptionId] : '/subscriptions/my-cards'">
                <img *ngIf="card.coverUrl" class="cx-cover" [src]="card.coverUrl" alt="" loading="lazy" decoding="async" />
                <span class="cx-pass-top">
                  <b>{{ card.merchant | loc }}</b>
                  <sx-badge kind="card" [value]="card.cardStatus"></sx-badge>
                </span>
                <span class="cx-pass-plan">{{ card.plan | loc }}</span>
                <code *ngIf="card.cardNumber" dir="ltr">{{ card.cardNumber }}</code>
                <small *ngIf="card.remainingDays !== null">{{ 'common.days' | t: { n: card.remainingDays } }}</small>
              </a>
            </div>
          </section>
        </div>

        <section>
          <div class="cx-row">
            <h3>{{ 'customer.availableBenefits' | t }}</h3>
          </div>
          <p class="cx-note" *ngIf="benefitsUnavailable">{{ 'subs.benefitsUnavailable' | t }}</p>
          <sx-state *ngIf="!benefitsUnavailable && !benefits.length" [compact]="true" code="EMPTY" [message]="'customer.noBenefits' | t"></sx-state>
          <div class="sx-content-grid">
            <a class="sx-offer-card" *ngFor="let item of benefits" [routerLink]="['/subscriptions/my-cards', item.subscriptionId]">
              <img *ngIf="item.benefit.imageUrl" class="sx-offer-image" [src]="item.benefit.imageUrl" alt="" loading="lazy" decoding="async" />
              <span class="sx-offer-body">
                <b>{{ item.benefit.name | loc }}</b>
                <small>{{ item.merchant }} · {{ item.plan }}</small>
                <span class="sx-offer-price">
                  <span class="sx-was" *ngIf="item.benefit.originalPrice != null && item.benefit.specialPrice != null">{{ item.benefit.originalPrice | money }}</span>
                  <strong>{{ item.benefit.canUse ? ('content.eligible' | t) : (item.benefit.message || ('status.benefit.unavailable' | t)) }}</strong>
                </span>
              </span>
            </a>
          </div>
        </section>

        <div class="cx-split">
          <section>
            <div class="cx-row">
              <h3>{{ 'customer.expired' | t }}</h3>
            </div>
            <sx-state *ngIf="!expired.length" [compact]="true" code="EMPTY"></sx-state>
            <div class="cx-list">
              <a class="cx-member" *ngFor="let row of expired" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">
                <span>
                  <b>{{ row.plan | loc }}</b>
                  <small>{{ row.merchant | loc }}</small>
                  <small>{{ renewalText(row) }}</small>
                  <small *ngIf="row.renewalUnavailableReason">{{ row.renewalUnavailableReason }}</small>
                </span>
              </a>
            </div>
          </section>
          <section>
            <div class="cx-row">
              <h3>{{ 'customer.recentRedemptions' | t }}</h3>
              <a routerLink="/subscriptions/history" [queryParams]="{ tab: 'redemptions' }">{{ 'nav.history' | t }}</a>
            </div>
            <p class="cx-note" *ngIf="data.recent === null">{{ 'customer.historyUnavailable' | t }}</p>
            <sx-state *ngIf="data.recent && !data.recent.length" [compact]="true" code="EMPTY"></sx-state>
            <div class="cx-list" *ngIf="data.recent?.length">
              <article class="cx-member" *ngFor="let row of data.recent">
                <span>
                  <b>{{ row.benefit | loc }}</b>
                  <small>{{ row.merchant | loc }} · {{ row.redeemedAt | sdatetime }}</small>
                  <small *ngIf="row.isCancelled">{{ 'customer.cancelledRedemption' | t }}</small>
                </span>
              </article>
            </div>
          </section>
        </div>
      </ng-container>
    </div>
  `,
})
export class CustomerHomeComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<{ cards: MemberCard[] | null; requests: MemberCard[]; recent: CustomerRedemptionHistory[] | null }>();
  active: MemberCard[] = [];
  expired: MemberCard[] = [];
  pending: MemberCard[] = [];
  benefits: { subscriptionId: string; merchant: string; plan: string; benefit: PeriodBenefit }[] = [];
  benefitsUnavailable = false;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly auth: AuthService,
    private readonly i18n: I18nService,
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
    this.benefits = [];
    this.benefitsUnavailable = false;
    this.loader.run(
      forkJoin({
        cards: this.api.myCards().pipe(catchError(() => of(null))),
        requests: this.api.myRequests(),
        recent: this.api.myRedemptions({ page: 1, pageSize: 5 }).pipe(
          map((page) => page.items),
          catchError(() => of(null)),
        ),
      }),
      (data) => {
        this.pending = data.requests.filter((row) => row.subscriptionStatus === 'pendingPayment');
        this.active = data.requests.filter((row) => row.subscriptionStatus === 'active' || row.subscriptionStatus === 'suspended');
        this.expired = data.requests.filter((row) => row.subscriptionStatus === 'expired');
        this.loadBenefits(this.active);
      },
    );
  }

  renewalText(row: MemberCard): string {
    if (row.canRenew === true) return this.i18n.t('customer.canRenew');
    if (row.canRenew === false) return this.i18n.t('customer.renewClosed');
    return this.i18n.t('customer.renewUnknown');
  }

  private loadBenefits(rows: MemberCard[]): void {
    const ids = rows.map((row) => row.subscriptionId).filter((id): id is string => !!id);
    if (!ids.length) {
      return;
    }
    forkJoin(ids.map((id) => this.api.mySubscription(id).pipe(catchError(() => of(null))))).subscribe((details) => {
      const loaded = details.filter((row): row is MemberSubscription => !!row);
      this.benefitsUnavailable = loaded.length !== ids.length || loaded.some((row) => row.benefits === null);
      this.benefits = loaded.flatMap((row) =>
        (row.benefits ?? []).map((benefit) => ({
            subscriptionId: row.subscriptionId || '',
            merchant: this.i18n.loc(row.merchant),
            plan: this.i18n.loc(row.plan),
            benefit,
          })),
      );
    });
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
            <img *ngIf="row.logoUrl; else mark" [src]="row.logoUrl" alt="" loading="lazy" decoding="async" />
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
            <img *ngIf="merchant.logoUrl; else mark" [src]="merchant.logoUrl" alt="" loading="lazy" decoding="async" />
            <ng-template #mark>{{ (merchant.name | loc).charAt(0) }}</ng-template>
          </span>
          <div>
            <h2>{{ merchant.name | loc }}</h2>
            <p>{{ merchant.category }}<span *ngIf="merchant.city"> · {{ merchant.city }}</span></p>
            <p *ngIf="merchant.description && (merchant.description.ar || merchant.description.en)">{{ merchant.description | loc }}</p>
            <p *ngIf="merchant.phone" dir="ltr">{{ merchant.phone }}</p>
            <p *ngIf="merchant.branches?.length">{{ 'nav.branches' | t }}: {{ branchLine(merchant) }}</p>
          </div>
        </header>
        <img *ngIf="merchant.coverUrl" class="cx-cover" [src]="merchant.coverUrl" alt="" loading="lazy" decoding="async" />
        <sx-state *ngIf="!plans.length && !loading" code="EMPTY" [message]="'customer.noPlans' | t"></sx-state>
        <div class="cx-cards">
          <button type="button" class="cx-plan" *ngFor="let row of plans" [style.--cx-accent]="row.primaryColor || null" (click)="openPlan(row)">
            <img *ngIf="row.cardCoverImageUrl" class="cx-cover" [src]="row.cardCoverImageUrl" alt="" loading="lazy" decoding="async" />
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
        <article class="cx-sheet" [style.--cx-accent]="current.primaryColor || null">
          <img *ngIf="current.cardCoverImageUrl" class="cx-cover" [src]="current.cardCoverImageUrl" alt="" loading="lazy" decoding="async" />
          <h2>{{ current.name | loc }}</h2>
          <p *ngIf="current.description.ar || current.description.en">{{ current.description | loc }}</p>
          <p class="cx-price">{{ current.price | money }} <small>{{ 'common.days' | t: { n: current.durationDays } }}</small></p>
          <p class="cx-note">{{ 'plans.assignment' | t }}: {{ ('plans.mode.' + current.assignmentMode) | t }}</p>
          <p class="cx-note" *ngIf="actionOf(current).kind === 'suspended'">{{ 'customer.suspended' | t }}</p>
          <p class="cx-note" *ngIf="expiredOf(current) as old">{{ renewalText(old) }}</p>
          <div class="cx-banner is-ok" *ngIf="requested"><span>{{ 'customer.requested' | t }}</span></div>
          <div class="cx-banner is-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
          <button *ngIf="actionOf(current).kind === 'subscribe' && !keepsCurrentCard(current) && !requested" type="button" class="cx-cta" [disabled]="saving" (click)="request(current)">{{ 'customer.request' | t }}</button>
          <a *ngIf="expiredOf(current) as old" class="cx-quiet" [routerLink]="['/subscriptions/my-cards', old.subscriptionId]">{{ 'customer.action.viewMembership' | t }}</a>
          <a *ngIf="actionOf(current).row?.subscriptionId && actionOf(current).kind !== 'subscribe'" class="cx-cta" [routerLink]="['/subscriptions/my-cards', actionOf(current).row!.subscriptionId]">{{ actionLabel(current) }}</a>
        </article>
        <sx-plan-content [plan]="current" [branches]="merchant?.branches || []"></sx-plan-content>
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
    this.api.catalogMerchant(row.id).subscribe({
      next: (detail) => (this.merchant = detail),
      error: () => undefined,
    });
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
    this.api.catalogPlan(row.id).subscribe({
      next: (detail) => {
        if (this.plan?.id === detail.id) this.plan = detail;
      },
      error: () => undefined,
    });
  }

  branchLine(merchant: CatalogMerchant): string {
    return (merchant.branches ?? []).map((branch) => this.i18n.loc(branch.name)).filter(Boolean).join(' · ');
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

  offerValue(offer: CatalogOffer): string {
    if (offer.specialPrice != null) return this.i18n.money(offer.specialPrice);
    if (offer.percentage != null) return `${this.i18n.num(offer.percentage)}%`;
    if (offer.fixedAmount != null) return this.i18n.money(offer.fixedAmount);
    return this.i18n.t('benefit.type.' + offer.type);
  }

  schedule(from: string | null | undefined, until: string | null | undefined, days: number | null | undefined, start: string | null | undefined, end: string | null | undefined): string {
    const names = days == null ? [] : [0, 1, 2, 3, 4, 5, 6].filter((bit) => (days & (1 << bit)) !== 0).map((bit) => this.i18n.t(`benefit.day.${bit}`));
    return [from && until ? `${from} – ${until}` : from || until || '', names.join(' · '), start && end ? `${start}–${end}` : ''].filter(Boolean).join(' · ');
  }

  activeBenefits(plan: CatalogPlan): number {
    return plan.benefits.filter((item) => item.active).length;
  }

  publishedOffers(plan: CatalogPlan): number {
    return this.publishedOfferRows(plan).length;
  }

  publishedOfferRows(plan: CatalogPlan): CatalogOffer[] {
    return (plan.offers ?? []).filter((item) => !item.status || item.status === 'published');
  }

  benefitGroups(plan: CatalogPlan): { name: string; items: PlanBenefit[] }[] {
    return groupByCategory(plan.benefits.filter((item) => item.active), this.i18n, 'customer.uncategorized');
  }

  offerGroups(plan: CatalogPlan): { name: string; items: CatalogOffer[] }[] {
    return groupByCategory(this.publishedOfferRows(plan), this.i18n, 'customer.uncategorized');
  }

  branchNames(ids: string[] | undefined): string {
    return branchText(this.i18n, ids, this.merchant?.branches ?? []);
  }

  ruleText(rule: SharedUsageRule): string {
    return sharedRuleText(this.i18n, rule);
  }
}

type HistoryTab = 'subscriptions' | 'pending' | 'redemptions' | 'payments' | 'periods';

@Component({
  selector: 'sx-customer-history',
  template: `
    <div class="cx">
      <div class="cx-tabs" role="tablist">
        <button type="button" *ngFor="let item of tabs" [class.on]="tab === item" (click)="setTab(item)">{{ ('customer.tab.' + item) | t }}</button>
      </div>

      <ng-container *ngIf="tab === 'subscriptions' || tab === 'pending'">
        <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
        <div *ngIf="loader.loading && !loader.data" class="cx-skel" aria-busy="true"></div>
        <sx-state *ngIf="loader.data && !visibleRows.length" code="EMPTY" [message]="(tab === 'pending' ? 'customer.noPending' : 'customer.noMemberships') | t"></sx-state>
        <div class="cx-cards" *ngIf="visibleRows.length">
          <article class="cx-sheet" *ngFor="let row of visibleRows">
            <div class="cx-row">
              <h2>{{ row.plan | loc }}</h2>
              <sx-badge *ngIf="row.subscriptionStatus" kind="subscription" [value]="row.subscriptionStatus"></sx-badge>
            </div>
            <p>{{ row.merchant | loc }}</p>
            <p *ngIf="row.agreementStatus">{{ 'customer.agreement' | t }}: {{ row.agreementStatus }}</p>
            <p class="cx-note" *ngIf="row.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }}</p>
            <p class="cx-note" *ngIf="row.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingSteps' | t }}</p>
            <p *ngIf="row.recordedPrice != null">{{ 'customer.recordedPrice' | t }}: {{ row.recordedPrice | money }}</p>
            <p *ngIf="row.subscriptionStatus === 'pendingPayment' && row.listedPrice != null && row.listedPrice !== row.recordedPrice">{{ 'customer.listedPrice' | t }}: {{ row.listedPrice | money }}</p>
            <p *ngIf="row.recordedDurationDays != null">{{ 'customer.recordedDuration' | t }}: {{ 'common.days' | t: { n: row.recordedDurationDays } }}</p>
            <p *ngIf="row.requestedAt">{{ 'customer.requestedAt' | t }}: {{ row.requestedAt | sdatetime }}</p>
            <p *ngIf="row.startDate || row.endDate">{{ row.startDate | sdate }} – {{ row.endDate | sdate }}</p>
            <p *ngIf="row.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: row.remainingDays } }}</p>
            <p *ngIf="row.canRenew !== null && row.canRenew !== undefined">{{ renewalText(row) }}</p>
            <p *ngIf="row.renewalUnavailableReason">{{ row.renewalUnavailableReason }}</p>
            <div class="cx-actions">
              <a *ngIf="row.subscriptionId" class="cx-cta" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">{{ 'myCards.details' | t }}</a>
              <button *ngIf="row.subscriptionStatus === 'pendingPayment' && row.subscriptionId" type="button" class="cx-quiet" (click)="cancel(row)">{{ 'customer.cancelRequest' | t }}</button>
            </div>
          </article>
        </div>
      </ng-container>

      <ng-container *ngIf="tab === 'redemptions' || tab === 'payments' || tab === 'periods'">
        <div class="cx-filters">
          <app-pick [options]="merchantOptions" [(ngModel)]="merchantId" (ngModelChange)="reloadHistory()" [placeholder]="'scope.allMerchants' | t"></app-pick>
          <app-pick [options]="cardOptions" [(ngModel)]="cardId" (ngModelChange)="reloadHistory()" [placeholder]="'customer.allCards' | t"></app-pick>
          <app-pick [options]="subscriptionOptions" [(ngModel)]="subscriptionId" (ngModelChange)="reloadHistory()" [placeholder]="'customer.allSubscriptions' | t"></app-pick>
          <app-pick *ngIf="tab === 'redemptions'" [options]="sourceOptions" [(ngModel)]="sourceType" (ngModelChange)="reloadHistory()" [placeholder]="'customer.sourceAll' | t"></app-pick>
          <app-pick *ngIf="tab === 'redemptions'" [options]="cancelOptions" [(ngModel)]="cancelled" (ngModelChange)="reloadHistory()" [placeholder]="'customer.cancelAll' | t"></app-pick>
          <label>{{ 'customer.dateFrom' | t }}<input type="date" [(ngModel)]="dateFrom" (change)="reloadHistory()" /></label>
          <label>{{ 'customer.dateTo' | t }}<input type="date" [(ngModel)]="dateTo" (change)="reloadHistory()" /></label>
        </div>
        <sx-state *ngIf="historyError" code="UNKNOWN" [message]="historyError" [retryable]="true" (retry)="reloadHistory()"></sx-state>
        <div *ngIf="historyLoading" class="cx-skel" aria-busy="true"></div>

        <div class="cx-cards" *ngIf="tab === 'redemptions' && !historyLoading">
          <article class="cx-sheet" *ngFor="let row of redemptions">
            <h2>{{ row.benefit | loc }}</h2>
            <p>{{ row.merchant | loc }} · {{ row.plan | loc }}</p>
            <p *ngIf="row.branch.ar || row.branch.en">{{ row.branch | loc }}</p>
            <p *ngIf="row.sourceType">{{ row.sourceType }}</p>
            <p *ngIf="row.cardNumber" dir="ltr">{{ row.cardNumber }}</p>
            <p class="cx-note" *ngIf="!row.cardNumber && !row.cardId">{{ 'customer.noHistoricalCard' | t }}</p>
            <p>{{ 'customer.subscriptionRef' | t }}: {{ row.subscriptionId }}</p>
            <p *ngIf="row.quantity != null">{{ 'customer.quantity' | t }}: {{ row.quantity | snum }}</p>
            <p>{{ row.redeemedAt | sdatetime }}</p>
            <p *ngIf="row.originalPrice != null || row.specialPrice != null">
              <span class="cx-was" *ngIf="row.originalPrice != null && row.specialPrice != null">{{ row.originalPrice | money }}</span>
              <span *ngIf="row.specialPrice != null">{{ row.specialPrice | money }}</span>
              <span *ngIf="row.specialPrice == null && row.originalPrice != null">{{ row.originalPrice | money }}</span>
            </p>
            <p *ngIf="row.isCancelled">{{ 'customer.cancelledRedemption' | t }}<span *ngIf="row.cancelledAt"> · {{ row.cancelledAt | sdatetime }}</span></p>
          </article>
        </div>

        <div class="cx-cards" *ngIf="tab === 'payments' && !historyLoading">
          <article class="cx-sheet" *ngFor="let row of payments">
            <h2>{{ row.amount == null ? '—' : (row.amount | money) }}</h2>
            <p>{{ row.merchant | loc }} · {{ row.plan | loc }}</p>
            <p>{{ row.operationType || '—' }}</p>
            <p *ngIf="row.cardNumber" dir="ltr">{{ row.cardNumber }}</p>
            <p class="cx-note" *ngIf="!row.cardNumber && !row.cardId">{{ 'customer.noHistoricalCard' | t }}</p>
            <p>{{ 'customer.subscriptionRef' | t }}: {{ row.subscriptionId }}</p>
            <p *ngIf="row.branch.ar || row.branch.en">{{ row.branch | loc }}</p>
            <p>{{ row.paidAt | sdatetime }}</p>
            <p *ngIf="row.paymentId">{{ 'customer.paymentId' | t }}: {{ row.paymentId }}</p>
          </article>
        </div>

        <div class="cx-cards" *ngIf="tab === 'periods' && !historyLoading">
          <article class="cx-sheet" *ngFor="let row of periods">
            <h2>{{ row.plan | loc }}</h2>
            <p>{{ row.merchant | loc }}</p>
            <p *ngIf="row.subscriptionPeriodId">{{ 'customer.periodId' | t }}: {{ row.subscriptionPeriodId }}</p>
            <p>{{ row.startsAt | sdate }} – {{ row.endsAt | sdate }}</p>
            <p *ngIf="row.recordedPrice != null">{{ 'customer.recordedPrice' | t }}: {{ row.recordedPrice | money }}</p>
            <p *ngIf="row.recordedDurationDays != null">{{ 'customer.recordedDuration' | t }}: {{ 'common.days' | t: { n: row.recordedDurationDays } }}</p>
            <p>{{ row.status }}<span *ngIf="row.agreementStatus"> · {{ row.agreementStatus }}</span></p>
            <p *ngIf="row.cardNumber" dir="ltr">{{ row.cardNumber }}</p>
            <p *ngIf="row.renewedFromSubscriptionId">{{ 'customer.renewedFrom' | t }}: {{ row.renewedFromSubscriptionId }}</p>
            <p *ngIf="row.nextSubscriptionId">{{ 'customer.renewedTo' | t }}: {{ row.nextSubscriptionId }}</p>
            <div *ngFor="let payment of row.payments">
              <small>{{ payment.amount == null ? '—' : (payment.amount | money) }} · {{ payment.paidAt | sdatetime }}</small>
            </div>
            <a class="cx-quiet" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]">{{ 'myCards.details' | t }}</a>
          </article>
        </div>

        <sx-state *ngIf="!historyLoading && !historyError && historyEmpty" code="EMPTY"></sx-state>
        <div class="cx-actions" *ngIf="historyTotal !== null && historyTotal > pageSize">
          <button type="button" class="cx-quiet" [disabled]="page <= 1" (click)="goPage(page - 1)">{{ 'pager.prev' | t }}</button>
          <span>{{ page | snum }}</span>
          <button type="button" class="cx-quiet" [disabled]="page * pageSize >= historyTotal" (click)="goPage(page + 1)">{{ 'pager.next' | t }}</button>
        </div>
        <p class="cx-note" *ngIf="historyTotal !== null">{{ 'customer.totalRows' | t: { n: historyTotal } }}</p>
      </ng-container>
    </div>
  `,
})
export class CustomerHistoryComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberCard[]>();
  readonly tabs: HistoryTab[] = ['subscriptions', 'pending', 'redemptions', 'payments', 'periods'];
  readonly pageSize = 12;
  tab: HistoryTab = 'subscriptions';
  rows: MemberCard[] = [];
  redemptions: CustomerRedemptionHistory[] = [];
  payments: CustomerPaymentHistory[] = [];
  periods: CustomerPeriodHistory[] = [];
  merchantOptions: PickOption[] = [];
  cardOptions: PickOption[] = [];
  subscriptionOptions: PickOption[] = [];
  sourceOptions: PickOption[] = [];
  cancelOptions: PickOption[] = [];
  merchantId = '';
  cardId = '';
  subscriptionId = '';
  sourceType = '';
  cancelled = '';
  dateFrom = '';
  dateTo = '';
  page = 1;
  historyTotal: number | null = null;
  historyLoading = false;
  historyError = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly toast: ToastService,
    private readonly i18n: I18nService,
    private readonly route: ActivatedRoute,
  ) {}

  get visibleRows(): MemberCard[] {
    if (this.tab === 'pending') return this.rows.filter((row) => row.subscriptionStatus === 'pendingPayment');
    return this.rows;
  }

  get historyEmpty(): boolean {
    if (this.tab === 'redemptions') return !this.redemptions.length;
    if (this.tab === 'payments') return !this.payments.length;
    if (this.tab === 'periods') return !this.periods.length;
    return false;
  }

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'pending' || tab === 'redemptions' || tab === 'payments' || tab === 'periods' || tab === 'subscriptions') {
      this.tab = tab;
    }
    this.subscriptionId = this.route.snapshot.queryParamMap.get('subscriptionId') ?? '';
    this.sourceOptions = [
      { value: '', label: this.i18n.t('customer.sourceAll') },
      { value: 'Guaranteed', label: this.i18n.t('benefit.source.guaranteed') },
      { value: 'DynamicOffer', label: this.i18n.t('benefit.source.offer') },
    ];
    this.cancelOptions = [
      { value: '', label: this.i18n.t('customer.cancelAll') },
      { value: 'false', label: this.i18n.t('customer.notCancelled') },
      { value: 'true', label: this.i18n.t('customer.cancelledRedemption') },
    ];
    this.load();
    if (this.tab === 'redemptions' || this.tab === 'payments' || this.tab === 'periods') {
      this.reloadHistory();
    }
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  setTab(tab: HistoryTab): void {
    this.tab = tab;
    this.page = 1;
    if (tab === 'redemptions' || tab === 'payments' || tab === 'periods') {
      this.reloadHistory();
    }
  }

  load(): void {
    this.loader.run(this.api.myRequests(), (rows) => {
      this.rows = rows;
      const seen = new Set<string>();
      this.merchantOptions = [{ value: '', label: this.i18n.t('scope.allMerchants') }];
      this.subscriptionOptions = [{ value: '', label: this.i18n.t('customer.allSubscriptions') }];
      rows.forEach((row) => {
        if (row.subscriptionId) {
          this.subscriptionOptions.push({ value: row.subscriptionId, label: `${this.i18n.loc(row.plan)} · ${row.subscriptionId}` });
        }
        if (!row.merchantId || seen.has(row.merchantId)) return;
        seen.add(row.merchantId);
        this.merchantOptions.push({ value: row.merchantId, label: this.i18n.loc(row.merchant) });
      });
      this.api.myCards().subscribe({
        next: (cards) => {
          this.cardOptions = [{ value: '', label: this.i18n.t('customer.allCards') }, ...cards.filter((card) => card.id).map((card) => ({ value: card.id, label: card.cardNumber || card.id }))];
        },
        error: () => {
          this.cardOptions = [{ value: '', label: this.i18n.t('customer.allCards') }];
        },
      });
    });
  }

  reloadHistory(): void {
    this.page = 1;
    this.loadHistory();
  }

  goPage(page: number): void {
    this.page = page;
    this.loadHistory();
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

  renewalText(row: MemberCard): string {
    if (row.canRenew === true) return this.i18n.t('customer.canRenew');
    if (row.canRenew === false) return this.i18n.t('customer.renewClosed');
    return this.i18n.t('customer.renewUnknown');
  }

  private loadHistory(): void {
    const query: CustomerHistoryQuery = {
      page: this.page,
      pageSize: this.pageSize,
      merchantId: this.merchantId || undefined,
      cardId: this.cardId || undefined,
      subscriptionId: this.subscriptionId || undefined,
      dateFrom: this.dateFrom || undefined,
      dateTo: this.dateTo || undefined,
      sourceType: this.tab === 'redemptions' ? this.sourceType || undefined : undefined,
      isCancelled: this.tab === 'redemptions' && this.cancelled ? this.cancelled === 'true' : undefined,
    };
    this.historyLoading = true;
    this.historyError = '';
    const done = (total: number | null) => {
      this.historyTotal = total;
      this.historyLoading = false;
    };
    const fail = (error: unknown) => {
      this.historyLoading = false;
      this.historyError = asApiError(error).message;
      this.historyTotal = null;
    };
    if (this.tab === 'redemptions') {
      this.api.myRedemptions(query).subscribe({
        next: (page) => {
          this.redemptions = page.items;
          done(page.total);
        },
        error: fail,
      });
      return;
    }
    if (this.tab === 'payments') {
      this.api.myPayments(query).subscribe({
        next: (page) => {
          this.payments = page.items;
          done(page.total);
        },
        error: fail,
      });
      return;
    }
    this.api.myPeriods(query).subscribe({
      next: (page) => {
        this.periods = page.items;
        done(page.total);
      },
      error: fail,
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
          <div class="cx-actions">
            <button type="button" class="cx-quiet" (click)="i18n.toggle()">{{ i18n.lang === 'ar' ? 'English' : 'العربية' }}</button>
            <button type="button" class="cx-quiet" (click)="theme.toggle($event)">{{ (theme.theme === 'dark' ? 'customer.light' : 'customer.dark') | t }}</button>
          </div>
        </article>
        <form class="cx-sheet" (ngSubmit)="save()" novalidate>
          <h2>{{ 'customer.password' | t }}</h2>
          <label for="cx-current-password">{{ 'customer.currentPassword' | t }}<input id="cx-current-password" type="password" name="current" [(ngModel)]="currentPassword" autocomplete="current-password" /></label>
          <label for="cx-new-password">{{ 'customer.newPassword' | t }}<input id="cx-new-password" type="password" name="next" [(ngModel)]="newPassword" autocomplete="new-password" /></label>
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
    readonly i18n: I18nService,
    readonly theme: ThemeService,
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
