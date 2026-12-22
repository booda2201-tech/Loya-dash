import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { SubSessionService } from '../../core/session.service';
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

/** A stable hue per name, so every merchant keeps its own tint across the customer pages. */
export function hueOf(text: string): number {
  let hash = 0;
  for (const ch of text || '') hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return (hash * 7 + 320) % 360;
}

export function initialOf(text: string): string {
  return (text || '—').trim().charAt(0).toUpperCase();
}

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
    <div class="sx-page sx-dash cx">
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loader.loading && !loader.data" class="cx-skel" aria-busy="true"></div>
      <ng-container *ngIf="loader.data as data">
        <section class="sx-hello">
          <div class="sx-hello-copy">
            <span class="sx-hello-kicker"><i class="sx-pulse" aria-hidden="true"></i>{{ todayText }}</span>
            <h1>{{ firstName ? ('overview.hello' | t: { name: firstName }) : ('overview.helloNoName' | t) }}</h1>
            <a class="btn sx-hello-cta" routerLink="/subscriptions/explore"><sx-icon name="store"></sx-icon>{{ 'nav.explore' | t }}</a>
          </div>
          <dl class="sx-hello-counters">
            <div class="sx-hello-counter tone-ok">
              <dt><span class="sx-hello-ico"><sx-icon name="subscriptions"></sx-icon></span><span class="sx-hello-label">{{ 'customer.memberships' | t }}</span></dt>
              <dd><b class="sx-num" [sxCountUp]="active.length"></b></dd>
            </div>
            <div class="sx-hello-counter tone-warn">
              <dt><span class="sx-hello-ico"><sx-icon name="history"></sx-icon></span><span class="sx-hello-label">{{ 'customer.tab.pending' | t }}</span></dt>
              <dd><b class="sx-num" [sxCountUp]="pending.length"></b></dd>
            </div>
            <div class="sx-hello-counter tone-brand">
              <dt><span class="sx-hello-ico"><sx-icon name="gift"></sx-icon></span><span class="sx-hello-label">{{ 'customer.availableBenefits' | t }}</span></dt>
              <dd><b class="sx-num" [sxCountUp]="benefits.length"></b></dd>
            </div>
            <div class="sx-hello-counter tone-info">
              <dt><span class="sx-hello-ico"><sx-icon name="card"></sx-icon></span><span class="sx-hello-label">{{ 'nav.myCards' | t }}</span></dt>
              <dd><b class="sx-num" [sxCountUp]="data.cards?.length ?? 0"></b></dd>
            </div>
          </dl>
        </section>

        <a class="sx-banner tone-warn" *ngIf="pending.length" routerLink="/subscriptions/history" [queryParams]="{ tab: 'pending' }">
          <sx-icon name="alert"></sx-icon>
          <span><strong>{{ 'customer.pendingBanner' | t: { n: pending.length } }}</strong> · {{ 'customer.action.viewRequest' | t }}</span>
        </a>

        <div class="cx-home">
          <div class="cx-home-main">
            <section>
              <div class="cx-row">
                <h3>{{ 'customer.memberships' | t }}</h3>
              </div>
              <sx-state *ngIf="!active.length" [compact]="true" code="EMPTY" [message]="'customer.noMemberships' | t"></sx-state>
              <div class="cx-pcards" *ngIf="active.length">
                <sx-pass-card *ngFor="let row of active" [card]="row" [holder]="name"></sx-pass-card>
              </div>
            </section>

            <section *ngIf="benefits.length || benefitsUnavailable">
              <div class="cx-row">
                <h3>{{ 'customer.availableBenefits' | t }}</h3>
              </div>
              <p class="cx-note" *ngIf="benefitsUnavailable">{{ 'subs.benefitsUnavailable' | t }}</p>
              <div class="cx-benefits">
                <a class="cx-benefit" *ngFor="let item of benefits.slice(0, 6)" [style.--hue]="hue(item.merchant)" [routerLink]="['/subscriptions/my-cards', item.subscriptionId]">
                  <span class="cx-benefit-dot"><sx-icon name="gift"></sx-icon></span>
                  <span class="cx-benefit-body">
                    <b>{{ item.benefit.name | loc }}</b>
                    <small>{{ item.merchant }}</small>
                  </span>
                  <em [class.is-off]="!item.benefit.canUse">{{ item.benefit.canUse ? ('content.eligible' | t) : (item.benefit.message || ('status.benefit.unavailable' | t)) }}</em>
                </a>
              </div>
            </section>
          </div>

          <aside class="cx-home-side">
            <section class="cx-panel">
              <div class="cx-row">
                <h3>{{ 'customer.recentRedemptions' | t }}</h3>
                <a routerLink="/subscriptions/history" [queryParams]="{ tab: 'redemptions' }">{{ 'nav.history' | t }}</a>
              </div>
              <p class="cx-note" *ngIf="data.recent === null">{{ 'customer.historyUnavailable' | t }}</p>
              <sx-state *ngIf="data.recent && !data.recent.length" [compact]="true" code="EMPTY"></sx-state>
              <ol class="cx-timeline" *ngIf="data.recent?.length">
                <li *ngFor="let row of data.recent" [class.is-off]="row.isCancelled">
                  <i></i>
                  <b>{{ row.benefit | loc }}</b>
                  <small>{{ row.merchant | loc }} · {{ row.redeemedAt | sdatetime }}</small>
                  <small *ngIf="row.isCancelled">{{ 'customer.cancelledRedemption' | t }}</small>
                </li>
              </ol>
            </section>

            <section class="cx-panel" *ngIf="expired.length">
              <div class="cx-row"><h3>{{ 'customer.expired' | t }}</h3></div>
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
          </aside>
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

  readonly hue = hueOf;
  readonly initial = initialOf;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly auth: AuthService,
    private readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  get name(): string {
    return this.session.profile?.name || this.auth.user?.name || '';
  }

  get firstName(): string {
    return this.name.trim().split(/\s+/)[0] ?? '';
  }

  get todayText(): string {
    if (this.today.lang !== this.i18n.lang) {
      const locale = this.i18n.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
      const text = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }).format(new Date());
      this.today = { lang: this.i18n.lang, text };
    }
    return this.today.text;
  }

  private today = { lang: '', text: '' };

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
    <div class="sx-page cx">
      <sx-head [title]="'customer.exploreTitle' | t" [subtitle]="'customer.payAtCashier' | t" icon="store" [count]="merchant || plan ? '' : (merchants.length ? (merchants.length | snum) : '')"></sx-head>
      <sx-state *ngIf="error" code="UNKNOWN" [message]="error" [retryable]="true" (retry)="loadMerchants()"></sx-state>
      <div *ngIf="loading" class="cx-skel" aria-busy="true"></div>

      <div class="cx-pcards" *ngIf="!merchant && !plan && merchants.length">
        <article *ngFor="let row of merchants" class="sx-pcard" [class.is-forto]="isFortoName(row.name)" [class.is-flipped]="flipped.has(row.id)" (pointermove)="tilt($event)" (pointerleave)="untilt($event)">
          <div class="sx-pcard-stage" role="button" tabindex="0" [attr.aria-label]="row.name | loc" (click)="openMerchant(row)" (keydown.enter)="openMerchant(row)">
            <div class="sx-pcard-body">
              <div class="sx-pcard-face is-front is-forto" *ngIf="isFortoName(row.name)">
                <div class="sx-fp-brand">
                  <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                  <div class="sx-fp-title"><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></div>
                </div>
                <i class="sx-fp-chip" aria-hidden="true"></i>
                <b class="sx-fp-plan">{{ row.name | loc }}</b>
                <svg class="sx-fp-nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7c2 3 2 7 0 10M11 5c3 4 3 10 0 14M15 3c4 5 4 13 0 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
                <div class="sx-fp-member"><small>MEMBER</small><b>{{ row.category || ('cards.membership' | t) }}</b></div>
                <div class="sx-fp-no"><small>CITY</small><code>{{ row.city || '—' }}</code></div>
                <i class="sx-fp-strip" aria-hidden="true"></i>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-back is-forto" *ngIf="isFortoName(row.name)">
                <div class="sx-fp-brand is-small">
                  <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                  <div class="sx-fp-title"><b>FORTO <em>PASS</em></b></div>
                </div>
                <div class="sx-pcard-id"><small>{{ 'common.merchant' | t }}</small><code>{{ row.name | loc }}</code></div>
                <dl>
                  <div *ngIf="row.category"><dt>{{ 'merchants.category' | t }}</dt><dd>{{ row.category }}</dd></div>
                  <div *ngIf="row.city"><dt>{{ 'merchants.city' | t }}</dt><dd>{{ row.city }}</dd></div>
                </dl>
                <i class="sx-fp-strip" aria-hidden="true"></i>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-front" *ngIf="!isFortoName(row.name)">
                <i class="sx-pcard-bar is-tl" aria-hidden="true"></i>
                <i class="sx-pcard-bar is-br" aria-hidden="true"></i>
                <img class="sx-pcard-ghost" src="assets/brand/loya-mark.png" alt="" aria-hidden="true" />
                <img class="sx-pcard-logo" src="assets/brand/loya-logo.png" alt="Loya" />
                <b class="sx-pcard-plan">{{ row.name | loc }}</b>
                <span class="sx-pcard-pill">{{ 'cards.membership' | t }}</span>
                <p class="sx-pcard-issued" *ngIf="row.category || row.city">{{ row.category }}<span *ngIf="row.city"> · {{ row.city }}</span></p>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-back" *ngIf="!isFortoName(row.name)">
                <img class="sx-pcard-logo is-brand" src="assets/brand/loya-logo.png" alt="Loya" />
                <div class="sx-pcard-id"><small>{{ 'common.merchant' | t }}</small><code>{{ row.name | loc }}</code></div>
                <dl>
                  <div *ngIf="row.category"><dt>{{ 'merchants.category' | t }}</dt><dd>{{ row.category }}</dd></div>
                  <div *ngIf="row.city"><dt>{{ 'merchants.city' | t }}</dt><dd>{{ row.city }}</dd></div>
                </dl>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
            </div>
          </div>
          <footer class="sx-pcard-meta">
            <div class="sx-pcard-who">
              <b>{{ row.name | loc }}</b>
              <span class="cx-pcard-note" *ngIf="row.category || row.city">{{ row.category }}<span *ngIf="row.city"> · {{ row.city }}</span></span>
            </div>
            <div class="sx-row-actions">
              <button type="button" class="btn btn-icon" [attr.title]="'cards.flip' | t" [attr.aria-label]="'cards.flip' | t" (click)="flip(row.id); $event.stopPropagation()"><sx-icon name="swap"></sx-icon></button>
              <button type="button" class="btn btn-ghost sx-view-btn" (click)="openMerchant(row)"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
            </div>
          </footer>
        </article>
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
        <div class="cx-pcards">
          <article *ngFor="let row of plans" class="sx-pcard" [class.is-forto]="isFortoName(merchant.name)" [class.is-flipped]="flipped.has(row.id)" (pointermove)="tilt($event)" (pointerleave)="untilt($event)">
            <div class="sx-pcard-stage" role="button" tabindex="0" [attr.aria-label]="row.name | loc" (click)="openPlan(row)" (keydown.enter)="openPlan(row)">
              <div class="sx-pcard-body">
                <div class="sx-pcard-face is-front is-forto" *ngIf="isFortoName(merchant.name)">
                  <div class="sx-fp-brand">
                    <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                    <div class="sx-fp-title"><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></div>
                  </div>
                  <i class="sx-fp-chip" aria-hidden="true"></i>
                  <b class="sx-fp-plan">{{ row.name | loc }}</b>
                  <svg class="sx-fp-nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7c2 3 2 7 0 10M11 5c3 4 3 10 0 14M15 3c4 5 4 13 0 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
                  <div class="sx-fp-member"><small>MEMBER</small><b>{{ merchant.name | loc }}</b></div>
                  <div class="sx-fp-no"><small>PRICE</small><code>{{ row.price | money }}</code></div>
                  <i class="sx-fp-strip" aria-hidden="true"></i>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-back is-forto" *ngIf="isFortoName(merchant.name)">
                  <div class="sx-fp-brand is-small">
                    <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                    <div class="sx-fp-title"><b>FORTO <em>PASS</em></b></div>
                  </div>
                  <div class="sx-pcard-id"><small>{{ 'common.plan' | t }}</small><code>{{ row.name | loc }}</code></div>
                  <dl>
                    <div><dt>{{ 'common.price' | t }}</dt><dd>{{ row.price | money }}</dd></div>
                    <div><dt>{{ 'cards.validity' | t }}</dt><dd>{{ 'common.days' | t: { n: row.durationDays } }}</dd></div>
                  </dl>
                  <i class="sx-fp-strip" aria-hidden="true"></i>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-front" *ngIf="!isFortoName(merchant.name)">
                  <i class="sx-pcard-bar is-tl" aria-hidden="true"></i>
                  <i class="sx-pcard-bar is-br" aria-hidden="true"></i>
                  <img class="sx-pcard-ghost" src="assets/brand/loya-mark.png" alt="" aria-hidden="true" />
                  <span class="sx-pcard-days"><sx-icon name="calendar"></sx-icon><b class="sx-num">{{ row.durationDays | snum }}</b><small>{{ 'cards.daysShort' | t }}</small></span>
                  <img class="sx-pcard-logo" src="assets/brand/loya-logo.png" alt="Loya" />
                  <b class="sx-pcard-plan">{{ row.name | loc }}</b>
                  <span class="sx-pcard-pill">{{ 'cards.membership' | t }}</span>
                  <p class="sx-pcard-issued">{{ 'cards.issuedBy' | t }} <b>{{ merchant.name | loc }}</b></p>
                  <code class="sx-pcard-num">{{ row.price | money }}</code>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
                <div class="sx-pcard-face is-back" *ngIf="!isFortoName(merchant.name)">
                  <img class="sx-pcard-logo is-brand" src="assets/brand/loya-logo.png" alt="Loya" />
                  <div class="sx-pcard-id"><small>{{ 'common.plan' | t }}</small><code>{{ row.name | loc }}</code></div>
                  <dl>
                    <div><dt>{{ 'common.price' | t }}</dt><dd>{{ row.price | money }}</dd></div>
                    <div><dt>{{ 'cards.validity' | t }}</dt><dd>{{ 'common.days' | t: { n: row.durationDays } }}</dd></div>
                  </dl>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
              </div>
            </div>
            <footer class="sx-pcard-meta">
              <div class="sx-pcard-who">
                <b>{{ row.price | money }}</b>
                <span class="cx-pcard-note">{{ 'common.days' | t: { n: row.durationDays } }} · {{ actionLabel(row) }}</span>
              </div>
              <div class="sx-row-actions">
                <button type="button" class="btn btn-icon" [attr.title]="'cards.flip' | t" [attr.aria-label]="'cards.flip' | t" (click)="flip(row.id); $event.stopPropagation()"><sx-icon name="swap"></sx-icon></button>
                <button type="button" class="btn btn-ghost sx-view-btn" (click)="openPlan(row)"><sx-icon name="eye"></sx-icon>{{ actionLabel(row) }}</button>
              </div>
            </footer>
          </article>
        </div>
      </ng-container>

      <ng-container *ngIf="merchant && plan as current">
        <button type="button" class="cx-back" (click)="plan = null"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ merchant.name | loc }}</button>
        <header class="cxd-hero cxe-plan-hero" [class.is-forto]="isFortoName(merchant.name)" [style.--cx-accent]="isFortoName(merchant.name) ? null : (current.primaryColor || null)">
          <img *ngIf="current.cardCoverImageUrl && !isFortoName(merchant.name)" class="cxd-cover" [src]="current.cardCoverImageUrl" alt="" loading="lazy" decoding="async" />
          <i class="cxe-forto-strip" *ngIf="isFortoName(merchant.name)" aria-hidden="true"></i>
          <div class="cxd-hero-main">
            <span class="cxd-forto" *ngIf="isFortoName(merchant.name)">
              <svg viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
              <span><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></span>
            </span>
            <span class="cxd-merchant" *ngIf="!isFortoName(merchant.name)">
              <span class="cx-logo">
                <img *ngIf="merchant.logoUrl; else mark" [src]="merchant.logoUrl" alt="" loading="lazy" decoding="async" />
                <ng-template #mark>{{ (merchant.name | loc).charAt(0) }}</ng-template>
              </span>
              <b>{{ merchant.name | loc }}</b>
            </span>
            <h1>{{ current.name | loc }}</h1>
            <p class="cxd-msg" *ngIf="current.description.ar || current.description.en">{{ current.description | loc }}</p>
            <div class="cxd-pills">
              <span class="cxd-pill">{{ 'plans.assignment' | t }}: {{ ('plans.mode.' + current.assignmentMode) | t }}</span>
              <span class="cxd-pill" *ngIf="actionOf(current).kind === 'suspended'">{{ 'customer.suspended' | t }}</span>
              <span class="cxd-pill" *ngIf="expiredOf(current) as old">{{ renewalText(old) }}</span>
            </div>
          </div>
          <div class="cxd-hero-side">
            <div class="cxe-buy">
              <div class="cxe-buy-price">
                <b class="sx-num">{{ current.price | money }}</b>
                <small>{{ 'common.days' | t: { n: current.durationDays } }}</small>
              </div>
              <div class="cx-banner is-ok" *ngIf="requested"><span>{{ 'customer.requested' | t }}</span></div>
              <div class="cx-banner is-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
              <button *ngIf="actionOf(current).kind === 'subscribe' && !keepsCurrentCard(current) && !requested" type="button" class="cx-cta" [disabled]="saving" (click)="request(current)">{{ 'customer.request' | t }}</button>
              <a *ngIf="expiredOf(current) as old" class="cx-quiet" [routerLink]="['/subscriptions/my-cards', old.subscriptionId]">{{ 'customer.action.viewMembership' | t }}</a>
              <a *ngIf="actionOf(current).row?.subscriptionId && actionOf(current).kind !== 'subscribe'" class="cx-cta" [routerLink]="['/subscriptions/my-cards', actionOf(current).row!.subscriptionId]">{{ actionLabel(current) }}</a>
            </div>
          </div>
        </header>
        <sx-plan-content class="cxe-content" [class.is-forto]="isFortoName(merchant.name)" [plan]="current" [branches]="merchant?.branches || []"></sx-plan-content>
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

  readonly hue = hueOf;
  readonly initial = initialOf;
  readonly flipped = new Set<string>();

  ngOnInit(): void {
    this.loadMerchants();
  }

  isFortoName(name: { ar?: string; en?: string } | string | null | undefined): boolean {
    const text = typeof name === 'string' ? name : `${name?.ar ?? ''} ${name?.en ?? ''}`;
    return /forto|فورتو/i.test(text);
  }

  flip(id: string): void {
    if (!this.flipped.delete(id)) this.flipped.add(id);
  }

  tilt(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    const stage = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.sx-pcard-stage');
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    stage.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
    stage.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`);
    stage.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    stage.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  }

  untilt(event: PointerEvent): void {
    const stage = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.sx-pcard-stage');
    stage?.style.removeProperty('--ry');
    stage?.style.removeProperty('--rx');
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
    <div class="sx-page cx">
      <sx-head [title]="'customer.historyTitle' | t" [subtitle]="'customer.historySubtitle' | t" icon="history"></sx-head>
      <nav class="sx-tabs is-pills" role="tablist">
        <button type="button" role="tab" *ngFor="let item of tabs" [class.on]="tab === item" (click)="setTab(item)">{{ ('customer.tab.' + item) | t }}</button>
      </nav>

      <ng-container *ngIf="tab === 'subscriptions' || tab === 'pending'">
        <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
        <div *ngIf="loader.loading && !loader.data" class="cx-skel" aria-busy="true"></div>
        <sx-state *ngIf="loader.data && !visibleRows.length" code="EMPTY" [message]="(tab === 'pending' ? 'customer.noPending' : 'customer.noMemberships') | t"></sx-state>
        <div class="cx-cards cx-grid" *ngIf="visibleRows.length">
          <article class="sx-rec" *ngFor="let row of visibleRows" [style.--acc]="'hsl(' + hue(i18n.loc(row.merchant)) + ' 75% 52%)'">
            <div class="sx-rec-top">
              <span class="sx-rec-mark">{{ initial(i18n.loc(row.merchant)) }}</span>
              <div class="sx-rec-title"><b>{{ row.plan | loc }}</b><small>{{ row.merchant | loc }}</small></div>
              <sx-badge *ngIf="row.subscriptionStatus" class="sx-rec-end" kind="subscription" [value]="row.subscriptionStatus"></sx-badge>
            </div>
            <p class="sx-rec-note" *ngIf="row.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }} {{ 'customer.pendingSteps' | t }}</p>
            <dl class="sx-rec-facts">
              <div *ngIf="row.recordedPrice != null"><dt>{{ 'customer.recordedPrice' | t }}</dt><dd>{{ row.recordedPrice | money }}</dd></div>
              <div *ngIf="row.subscriptionStatus === 'pendingPayment' && row.listedPrice != null && row.listedPrice !== row.recordedPrice"><dt>{{ 'customer.listedPrice' | t }}</dt><dd>{{ row.listedPrice | money }}</dd></div>
              <div *ngIf="row.recordedDurationDays != null"><dt>{{ 'customer.recordedDuration' | t }}</dt><dd>{{ 'common.days' | t: { n: row.recordedDurationDays } }}</dd></div>
              <div *ngIf="row.requestedAt"><dt>{{ 'customer.requestedAt' | t }}</dt><dd>{{ row.requestedAt | sdatetime }}</dd></div>
              <div *ngIf="row.startDate || row.endDate"><dt>{{ 'subs.start' | t }} – {{ 'subs.end' | t }}</dt><dd>{{ row.startDate | sdate }} – {{ row.endDate | sdate }}</dd></div>
              <div *ngIf="row.remainingDays !== null"><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: row.remainingDays } }}</dd></div>
              <div *ngIf="row.agreementStatus"><dt>{{ 'customer.agreement' | t }}</dt><dd>{{ row.agreementStatus }}</dd></div>
              <div *ngIf="row.canRenew !== null && row.canRenew !== undefined" class="is-wide"><dt>{{ 'customer.canRenew' | t }}</dt><dd>{{ renewalText(row) }}</dd></div>
            </dl>
            <p class="sx-rec-note" *ngIf="row.renewalUnavailableReason">{{ row.renewalUnavailableReason }}</p>
            <footer class="sx-rec-foot">
              <button *ngIf="row.subscriptionStatus === 'pendingPayment' && row.subscriptionId; else noCancel" type="button" class="btn btn-ghost" (click)="cancel(row)">{{ 'customer.cancelRequest' | t }}</button>
              <ng-template #noCancel><span></span></ng-template>
              <button type="button" class="btn btn-ghost sx-view-btn" (click)="detail = row"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</button>
            </footer>
          </article>
        </div>
      </ng-container>

      <ng-container *ngIf="tab === 'redemptions' || tab === 'payments' || tab === 'periods'">
        <div class="sx-toolbar card cx-filters">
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

        <div class="cx-cards cx-grid" *ngIf="tab === 'redemptions' && !historyLoading">
          <article class="sx-rec" [class.is-quiet]="row.isCancelled" *ngFor="let row of redemptions" [style.--acc]="'hsl(' + hue(i18n.loc(row.merchant)) + ' 75% 52%)'">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="redeem"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.benefit | loc }}</b><small>{{ row.merchant | loc }} · {{ row.redeemedAt | sdatetime }}</small></div>
              <sx-badge class="sx-rec-end" kind="redemption" [value]="row.isCancelled ? 'cancelled' : 'completed'"></sx-badge>
            </div>
            <div class="sx-rec-price" *ngIf="row.specialPrice != null || row.originalPrice != null">
              <b class="sx-num">{{ (row.specialPrice != null ? row.specialPrice : row.originalPrice) | money }}</b>
              <span class="cx-was" *ngIf="row.originalPrice != null && row.specialPrice != null">{{ row.originalPrice | money }}</span>
            </div>
            <dl class="sx-rec-facts">
              <div class="is-wide"><dt>{{ 'common.plan' | t }}</dt><dd>{{ row.plan | loc }}</dd></div>
              <div *ngIf="row.branch.ar || row.branch.en"><dt>{{ 'common.branch' | t }}</dt><dd>{{ row.branch | loc }}</dd></div>
              <div *ngIf="row.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code" dir="ltr">{{ row.cardNumber }}</code></dd></div>
              <div *ngIf="row.quantity != null && row.quantity !== 1"><dt>{{ 'customer.quantity' | t }}</dt><dd>{{ row.quantity | snum }}</dd></div>
            </dl>
            <p class="sx-rec-note" *ngIf="!row.cardNumber && !row.cardId">{{ 'customer.noHistoricalCard' | t }}</p>
            <p class="sx-rec-note" *ngIf="row.isCancelled && row.cancelledAt">{{ 'customer.cancelledRedemption' | t }} · {{ row.cancelledAt | sdatetime }}</p>
          </article>
        </div>

        <div class="cx-cards cx-grid" *ngIf="tab === 'payments' && !historyLoading">
          <article class="sx-rec" *ngFor="let row of payments" [style.--acc]="'hsl(' + hue(i18n.loc(row.merchant)) + ' 75% 52%)'">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="payments"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.operationType || '—' }}</b><small>{{ row.paidAt | sdatetime }}</small></div>
            </div>
            <div class="sx-rec-price"><b class="sx-num">{{ row.amount == null ? '—' : (row.amount | money) }}</b></div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ row.merchant | loc }}</dd></div>
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ row.plan | loc }}</dd></div>
              <div *ngIf="row.branch.ar || row.branch.en"><dt>{{ 'common.branch' | t }}</dt><dd>{{ row.branch | loc }}</dd></div>
              <div *ngIf="row.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code" dir="ltr">{{ row.cardNumber }}</code></dd></div>
            </dl>
            <p class="sx-rec-note" *ngIf="!row.cardNumber && !row.cardId">{{ 'customer.noHistoricalCard' | t }}</p>
            <footer class="sx-rec-foot" *ngIf="row.paymentId">
              <span>{{ 'customer.paymentId' | t }}: {{ row.paymentId }}</span>
            </footer>
          </article>
        </div>

        <div class="cx-cards cx-grid" *ngIf="tab === 'periods' && !historyLoading">
          <article class="sx-rec" *ngFor="let row of periods" [style.--acc]="'hsl(' + hue(i18n.loc(row.merchant)) + ' 75% 52%)'">
            <div class="sx-rec-top">
              <span class="sx-rec-mark">{{ initial(i18n.loc(row.merchant)) }}</span>
              <div class="sx-rec-title"><b>{{ row.plan | loc }}</b><small>{{ row.merchant | loc }}</small></div>
              <span class="sx-tag sx-rec-end">{{ row.status }}</span>
            </div>
            <dl class="sx-rec-facts">
              <div class="is-wide"><dt>{{ 'subs.start' | t }} – {{ 'subs.end' | t }}</dt><dd>{{ row.startsAt | sdate }} – {{ row.endsAt | sdate }}</dd></div>
              <div *ngIf="row.recordedPrice != null"><dt>{{ 'customer.recordedPrice' | t }}</dt><dd>{{ row.recordedPrice | money }}</dd></div>
              <div *ngIf="row.recordedDurationDays != null"><dt>{{ 'customer.recordedDuration' | t }}</dt><dd>{{ 'common.days' | t: { n: row.recordedDurationDays } }}</dd></div>
              <div *ngIf="row.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code" dir="ltr">{{ row.cardNumber }}</code></dd></div>
              <div *ngIf="row.agreementStatus"><dt>{{ 'customer.agreement' | t }}</dt><dd>{{ row.agreementStatus }}</dd></div>
              <div *ngIf="row.renewedFromSubscriptionId"><dt>{{ 'customer.renewedFrom' | t }}</dt><dd>{{ row.renewedFromSubscriptionId }}</dd></div>
              <div *ngIf="row.nextSubscriptionId"><dt>{{ 'customer.renewedTo' | t }}</dt><dd>{{ row.nextSubscriptionId }}</dd></div>
            </dl>
            <p class="sx-rec-note" *ngFor="let payment of row.payments">{{ payment.amount == null ? '—' : (payment.amount | money) }} · {{ payment.paidAt | sdatetime }}</p>
            <footer class="sx-rec-foot">
              <span></span>
              <a class="btn btn-ghost sx-view-btn" [routerLink]="['/subscriptions/my-cards', row.subscriptionId]"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</a>
            </footer>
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
      <sx-modal [open]="!!detail" [title]="'customer.subscriptions' | t" size="md" (closed)="detail = null">
        <div class="sx-audit-story" *ngIf="detail as r">
          <header>
            <span class="sx-audit-mark tone-brand"><sx-icon name="subscriptions"></sx-icon></span>
            <div>
              <b>{{ r.plan | loc }}</b>
              <small>{{ r.merchant | loc }}</small>
            </div>
            <sx-badge *ngIf="r.subscriptionStatus" kind="subscription" [value]="r.subscriptionStatus"></sx-badge>
          </header>
          <p class="sx-rec-note" *ngIf="r.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }} {{ 'customer.pendingSteps' | t }}</p>
          <dl class="sx-kv">
            <div *ngIf="r.cardNumber"><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code" dir="ltr">{{ r.cardNumber }}</code></dd></div>
            <div *ngIf="r.cardStatus"><dt>{{ 'common.status' | t }}</dt><dd><sx-badge kind="card" [value]="r.cardStatus"></sx-badge></dd></div>
            <div *ngIf="r.startDate"><dt>{{ 'subs.start' | t }}</dt><dd>{{ r.startDate | sdate }}</dd></div>
            <div *ngIf="r.endDate"><dt>{{ 'subs.end' | t }}</dt><dd>{{ r.endDate | sdate }}</dd></div>
            <div *ngIf="r.remainingDays !== null"><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: r.remainingDays } }}</dd></div>
            <div *ngIf="r.recordedPrice != null"><dt>{{ 'customer.recordedPrice' | t }}</dt><dd>{{ r.recordedPrice | money }}</dd></div>
            <div *ngIf="r.subscriptionStatus === 'pendingPayment' && r.listedPrice != null && r.listedPrice !== r.recordedPrice"><dt>{{ 'customer.listedPrice' | t }}</dt><dd>{{ r.listedPrice | money }}</dd></div>
            <div *ngIf="r.recordedDurationDays != null"><dt>{{ 'customer.recordedDuration' | t }}</dt><dd>{{ 'common.days' | t: { n: r.recordedDurationDays } }}</dd></div>
            <div *ngIf="r.requestedAt"><dt>{{ 'customer.requestedAt' | t }}</dt><dd>{{ r.requestedAt | sdatetime }}</dd></div>
            <div *ngIf="r.agreementStatus"><dt>{{ 'customer.agreement' | t }}</dt><dd>{{ r.agreementStatus }}</dd></div>
            <div *ngIf="r.canRenew !== null && r.canRenew !== undefined"><dt>{{ 'customer.canRenew' | t }}</dt><dd>{{ renewalText(r) }}</dd></div>
            <div *ngIf="r.renewalUnavailableReason"><dt>{{ 'dialog.reason' | t }}</dt><dd>{{ r.renewalUnavailableReason }}</dd></div>
          </dl>
        </div>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="detail = null">{{ 'common.close' | t }}</button>
          <button *ngIf="detail?.subscriptionStatus === 'pendingPayment' && detail?.subscriptionId" type="button" class="btn btn-ghost tone-danger" (click)="cancel(detail!); detail = null">{{ 'customer.cancelRequest' | t }}</button>
          <a *ngIf="detail?.subscriptionId" class="btn" [routerLink]="['/subscriptions/my-cards', detail!.subscriptionId]" (click)="detail = null">{{ 'myCards.details' | t }}</a>
        </div>
      </sx-modal>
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
  detail: MemberCard | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
    private readonly route: ActivatedRoute,
  ) {}

  readonly hue = hueOf;
  readonly initial = initialOf;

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
    <div class="sx-page cx">
      <sx-head [title]="'customer.profileTitle' | t" [subtitle]="'customer.profileSubtitle' | t" icon="user"></sx-head>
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
