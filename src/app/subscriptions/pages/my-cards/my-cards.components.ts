import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { toDataURL } from 'qrcode';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { groupByCategory } from '../../core/benefits';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { CustomerPaymentHistory, CustomerPeriodHistory, MemberCard, MemberSubscription, PeriodBenefit } from '../../core/models';
import { ToastService } from '../../core/toast.service';

const BLOCKED: MemberCard['cardStatus'][] = ['blocked', 'disabled', 'replaced', 'revoked'];

/**
 * Customer app. Read-only on purpose: a customer never registers a benefit, so there is no redeem action
 * anywhere here. The card is shown to the cashier, who scans it.
 */
@Component({
  selector: 'sx-my-cards-page',
  template: `
    <div class="cx">
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="cx-skel" aria-busy="true"></div>

      <ng-container *ngIf="loader.data as cards">
        <sx-state *ngIf="!cards.length" code="EMPTY" [message]="'myCards.empty' | t"></sx-state>
        <section *ngFor="let group of groups(cards)">
          <h3>{{ ('myCards.group.' + group.key) | t }}</h3>
          <div class="cx-cards">
            <article *ngFor="let c of group.cards; trackBy: trackCard" class="cx-pass" [style.--cx-accent]="c.accent || null" [class.is-quiet]="c.cardStatus !== 'active'">
              <img *ngIf="c.coverUrl" class="cx-cover" [src]="c.coverUrl" alt="" loading="lazy" decoding="async" />
              <span class="cx-pass-top">
                <span class="cx-logo">
                  <img *ngIf="c.merchantLogo; else initial" [src]="c.merchantLogo" alt="" loading="lazy" decoding="async" />
                  <ng-template #initial>{{ (c.merchant | loc).charAt(0) }}</ng-template>
                </span>
                <span>
                  <b>{{ c.merchant | loc }}</b>
                  <small>{{ c.plan | loc }}</small>
                </span>
                <sx-badge kind="card" [value]="c.cardStatus"></sx-badge>
              </span>
              <code *ngIf="c.cardNumber" dir="ltr">{{ c.cardNumber }}</code>
              <span class="cx-pass-meta" *ngIf="c.subscriptionStatus"><sx-badge kind="subscription" [value]="c.subscriptionStatus"></sx-badge></span>
              <span class="cx-pass-meta" *ngIf="c.subscriptionId">{{ 'customer.subscriptionRef' | t }}: {{ c.subscriptionId }}</span>
              <span class="cx-pass-meta" *ngIf="c.startDate">{{ 'subs.start' | t }} · {{ c.startDate | sdate }}</span>
              <span class="cx-pass-meta" *ngIf="c.endDate">{{ 'subs.end' | t }} · {{ c.endDate | sdate }}</span>
              <span class="cx-pass-meta" *ngIf="c.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: c.remainingDays } }}</span>
              <span class="cx-pass-meta" *ngIf="c.canRenew === true || c.canRenew === false">{{ c.canRenew ? ('customer.canRenew' | t) : ('customer.renewClosed' | t) }}</span>
              <span class="cx-pass-meta" *ngIf="c.renewalUnavailableReason">{{ c.renewalUnavailableReason }}</span>
              <span class="cx-actions">
                <a *ngIf="c.subscriptionId" class="cx-quiet" [routerLink]="['/subscriptions/my-cards', c.subscriptionId]">{{ 'myCards.details' | t }}</a>
              </span>
              <span class="cx-pass-meta" *ngIf="c.subscriptionId && contents[c.subscriptionId] as membership">
                {{ 'content.membership' | t }} · {{ membership.benefits?.length || 0 }}
              </span>
            </article>
          </div>
        </section>
      </ng-container>
    </div>
  `,
})
export class MyCardsPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberCard[]>();
  contents: Record<string, MemberSubscription> = {};

  constructor(
    private readonly api: SubscriptionsApi,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.contents = {};
    this.loader.run(this.api.myCards(), (cards) => this.loadContents(cards));
  }

  benefitGroups(sub: MemberSubscription, offers: boolean): { name: string; items: PeriodBenefit[] }[] {
    const rows = (sub.benefits ?? []).filter((benefit) => offers === !!benefit.offerId);
    return groupByCategory(rows, this.i18n, 'customer.uncategorized');
  }

  private loadContents(cards: MemberCard[]): void {
    const ids = cards.map((card) => card.subscriptionId).filter((id): id is string => !!id);
    if (!ids.length) return;
    forkJoin(ids.map((id) => this.api.mySubscription(id).pipe(catchError(() => of(null))))).subscribe((rows) => {
      const next: Record<string, MemberSubscription> = {};
      rows.forEach((row) => {
        if (row?.subscriptionId) next[row.subscriptionId] = row;
      });
      this.contents = next;
    });
  }

  groups(cards: MemberCard[]): { key: string; cards: MemberCard[] }[] {
    const active = cards.filter((card) => card.cardStatus === 'active');
    const expired = cards.filter((card) => card.cardStatus === 'expired');
    const blocked = cards.filter((card) => BLOCKED.includes(card.cardStatus));
    const other = cards.filter((card) => card.cardStatus !== 'active' && card.cardStatus !== 'expired' && !BLOCKED.includes(card.cardStatus));
    return [
      { key: 'active', cards: active },
      { key: 'expired', cards: expired },
      { key: 'blocked', cards: blocked },
      { key: 'other', cards: other },
    ].filter((group) => group.cards.length);
  }

  trackCard(index: number, card: MemberCard): string {
    return card.id || `${index}`;
  }
}

/** Draws the cashier-scannable QR from the Backend hex. The payload is never invented here. */
@Component({
  selector: 'sx-member-qr',
  template: `
    <div class="cx-qr" [class.is-large]="large">
      <img *ngIf="drawn || card.qrImage" [src]="drawn || card.qrImage" [attr.alt]="'myCards.qrAlt' | t" />
      <code *ngIf="!drawn && !card.qrImage && card.qrCode" dir="ltr">{{ card.qrCode }}</code>
      <p *ngIf="!card.qrImage && !card.qrCode">{{ 'myCards.noQr' | t }}</p>
      <code *ngIf="card.cardNumber" dir="ltr">{{ card.cardNumber }}</code>
      <small>{{ card.merchant | loc }} · {{ card.plan | loc }}</small>
      <p>{{ 'myCards.qrHint' | t }}</p>
    </div>
  `,
})
export class MemberQrComponent implements OnChanges {
  @Input() card!: MemberCard;
  @Input() large = false;
  drawn: string | null = null;

  ngOnChanges(): void {
    const payload = this.card?.qrCode ?? '';
    this.drawn = null;
    if (!payload) {
      return;
    }
    void toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: this.large ? 520 : 320,
      color: { dark: '#111111', light: '#ffffff' },
    }).then((url: string) => {
      if (this.card?.qrCode === payload) {
        this.drawn = url;
      }
    }).catch(() => {
      this.drawn = null;
    });
  }
}

@Component({
  selector: 'sx-my-card-detail-page',
  template: `
    <div class="cx">
      <a class="cx-back" routerLink="/subscriptions/my-cards"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'myCards.back' | t }}</a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="cx-skel" aria-busy="true"></div>

      <ng-container *ngIf="loader.data as s">
        <div class="cx-split">
          <article class="cx-pass" [style.--cx-accent]="s.accent || null">
            <img *ngIf="s.coverUrl" class="cx-cover" [src]="s.coverUrl" alt="" loading="lazy" decoding="async" />
            <span class="cx-pass-top">
              <span class="cx-logo">
                <img *ngIf="s.merchantLogo; else initial" [src]="s.merchantLogo" alt="" loading="lazy" decoding="async" />
                <ng-template #initial>{{ (s.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <span>
                <b>{{ s.merchant | loc }}</b>
                <small>{{ s.plan | loc }}</small>
              </span>
            </span>
            <code *ngIf="s.cardLinked && s.cardNumber" dir="ltr">{{ s.cardNumber }}</code>
            <sx-member-qr *ngIf="canShowQr(s)" [card]="s"></sx-member-qr>
            <button *ngIf="canShowQr(s)" type="button" class="cx-cta" (click)="qrOpen = true">{{ 'myCards.enlargeQr' | t }}</button>
            <p *ngIf="s.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }}</p>
            <p *ngIf="s.subscriptionStatus !== 'pendingPayment' && s.cardsUnavailable">{{ 'customer.cardsUnavailable' | t }}</p>
            <p *ngIf="s.subscriptionStatus !== 'pendingPayment' && !s.cardsUnavailable && s.cardLinked === false">{{ 'customer.noCard' | t }}</p>
            <p *ngIf="s.cardLinked && !s.cardNumber && s.cardStatus === 'unassigned'">{{ 'customer.cardUnassigned' | t }}</p>
            <p *ngIf="s.cardLinked && !canShowQr(s) && s.cardStatus !== 'unassigned'">{{ 'myCards.qrHidden' | t }}</p>
          </article>
          <article class="cx-sheet">
            <div class="cx-row">
              <h2>{{ s.plan | loc }}</h2>
              <sx-badge *ngIf="s.subscriptionStatus" kind="subscription" [value]="s.subscriptionStatus"></sx-badge>
            </div>
            <p>{{ s.merchant | loc }}</p>
            <p *ngIf="s.agreementStatus">{{ 'customer.agreement' | t }}: {{ s.agreementStatus }}</p>
            <p *ngIf="s.cardLinked && s.cardNumber"><sx-badge kind="card" [value]="s.cardStatus"></sx-badge></p>
            <p *ngIf="s.subscriptionId">{{ 'customer.subscriptionRef' | t }}: {{ s.subscriptionId }}</p>
            <p *ngIf="s.recordedPrice != null">{{ 'customer.recordedPrice' | t }}: {{ s.recordedPrice | money }}</p>
            <p *ngIf="s.recordedDurationDays != null">{{ 'customer.recordedDuration' | t }}: {{ 'common.days' | t: { n: s.recordedDurationDays } }}</p>
            <p *ngIf="s.startDate || s.endDate">{{ s.startDate | sdate }} – {{ s.endDate | sdate }}</p>
            <p *ngIf="s.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: s.remainingDays } }}</p>
            <p *ngIf="s.canRenew === true || s.canRenew === false">{{ s.canRenew ? ('customer.canRenew' | t) : ('customer.renewClosed' | t) }}</p>
            <p *ngIf="s.renewalUnavailableReason">{{ s.renewalUnavailableReason }}</p>
            <p *ngIf="s.renewedFromSubscriptionId">{{ 'customer.renewedFrom' | t }}: {{ s.renewedFromSubscriptionId }}</p>
            <p *ngIf="s.nextSubscriptionId">{{ 'customer.renewedTo' | t }}: {{ s.nextSubscriptionId }}</p>
            <p *ngIf="s.subscriptionStatus === 'suspended'">{{ 'customer.suspended' | t }}</p>
            <button *ngIf="s.subscriptionStatus === 'pendingPayment'" type="button" class="cx-quiet" (click)="cancel(s)">{{ 'customer.cancelRequest' | t }}</button>
          </article>
        </div>

        <section>
          <h3>{{ 'content.membership' | t }}</h3>
          <p class="cx-note">{{ 'myCards.howToUse' | t }}</p>
          <sx-state *ngIf="s.benefits === null" [compact]="true" code="UNKNOWN" [message]="'subs.benefitsUnavailable' | t"></sx-state>
          <sx-state *ngIf="s.benefits && !s.benefits.length" [compact]="true" code="EMPTY" [message]="'subs.noCurrentPeriod' | t"></sx-state>
          <sx-membership-content *ngIf="s.benefits?.length" [benefits]="s.benefits" [branches]="branchChoices"></sx-membership-content>
        </section>

        <div class="cx-split">
          <article class="cx-sheet">
            <h2>{{ 'myCards.history' | t }}</h2>
            <p class="cx-note" *ngIf="s.history === null">{{ 'customer.historyMissing' | t }}</p>
            <div class="cx-table" *ngIf="s.history?.length">
              <div *ngFor="let u of s.history">
                <b>{{ u.benefit | loc }}</b>
                <small>{{ u.at | sdatetime }} · {{ u.branch | loc }}</small>
                <sx-badge kind="redemption" [value]="u.status"></sx-badge>
              </div>
            </div>
            <sx-state *ngIf="s.history && !s.history.length" [compact]="true" code="EMPTY"></sx-state>
          </article>

          <article class="cx-sheet">
            <h2>{{ 'customer.payments' | t }}</h2>
            <div *ngIf="!paymentsReady" class="cx-skel" aria-busy="true"></div>
            <p class="cx-note" *ngIf="paymentsReady && payments === null">{{ 'customer.historyLoadFailed' | t }}</p>
            <div class="cx-table" *ngIf="paymentsReady && payments?.length">
              <div *ngFor="let payment of payments">
                <b>{{ payment.amount == null ? '—' : (payment.amount | money) }}</b>
                <small>{{ payment.paidAt | sdatetime }} · {{ payment.operationType || '—' }}</small>
                <small *ngIf="payment.cardNumber" dir="ltr">{{ payment.cardNumber }}</small>
              </div>
            </div>
            <sx-state *ngIf="paymentsReady && payments && !payments.length" [compact]="true" code="EMPTY"></sx-state>
            <a class="cx-quiet" routerLink="/subscriptions/history" [queryParams]="{ tab: 'payments', subscriptionId: s.subscriptionId }">{{ 'customer.moreHistory' | t }}</a>
          </article>
        </div>

        <article class="cx-sheet">
          <h2>{{ 'subs.tab.periods' | t }}</h2>
          <div *ngIf="!periodsReady" class="cx-skel" aria-busy="true"></div>
          <p class="cx-note" *ngIf="periodsReady && periods === null">{{ 'customer.historyLoadFailed' | t }}</p>
          <div class="cx-table" *ngIf="periodsReady && periods?.length">
            <div *ngFor="let p of periods">
              <b>{{ p.startsAt | sdate }} – {{ p.endsAt | sdate }}</b>
              <small *ngIf="p.subscriptionPeriodId">{{ 'customer.periodId' | t }}: {{ p.subscriptionPeriodId }}</small>
              <small *ngIf="p.recordedPrice != null">{{ p.recordedPrice | money }}</small>
              <small *ngIf="p.recordedDurationDays != null">{{ 'common.days' | t: { n: p.recordedDurationDays } }}</small>
              <small>{{ p.status }}</small>
            </div>
          </div>
          <sx-state *ngIf="periodsReady && periods && !periods.length" [compact]="true" code="EMPTY"></sx-state>
          <a class="cx-quiet" routerLink="/subscriptions/history" [queryParams]="{ tab: 'periods', subscriptionId: s.subscriptionId }">{{ 'customer.moreHistory' | t }}</a>
        </article>
      </ng-container>

      <sx-modal [open]="qrOpen" [title]="'myCards.showQr' | t" size="lg" (closed)="qrOpen = false">
        <sx-member-qr *ngIf="qrOpen && loader.data" [card]="loader.data" [large]="true"></sx-member-qr>
        <div sx-footer><button type="button" class="cx-cta" (click)="qrOpen = false">{{ 'common.close' | t }}</button></div>
      </sx-modal>

      <sx-modal [open]="!!openBenefit" [title]="openBenefit ? (openBenefit.name | loc) : ''" size="md" (closed)="openBenefit = null">
        <div class="cx-benefit-detail" *ngIf="openBenefit as b">
          <sx-image-preview *ngIf="b.imageUrl" [url]="b.imageUrl"></sx-image-preview>
          <p *ngIf="b.description.ar || b.description.en">{{ b.description | loc }}</p>
          <p *ngIf="b.terms && (b.terms.ar || b.terms.en)">{{ b.terms | loc }}</p>
          <p>{{ 'benefit.type' | t }}: {{ ('benefit.type.' + b.type) | t }}</p>
          <p *ngIf="b.categoryName">{{ 'benefit.category' | t }}: {{ b.categoryName | loc }}</p>
          <p>
            <span class="cx-was" *ngIf="b.originalPrice != null && b.specialPrice != null">{{ b.originalPrice | money }}</span>
            <span *ngIf="b.specialPrice != null">{{ b.specialPrice | money }}</span>
            <span *ngIf="b.percentage != null">{{ b.percentage | snum }}%</span>
            <span *ngIf="b.fixedAmount != null">{{ b.fixedAmount | money }}</span>
          </p>
          <p *ngIf="b.originalPrice != null" class="cx-note">{{ 'benefit.originalPrice' | t }}: {{ b.originalPrice | money }} · {{ 'customer.originalMarketing' | t }}</p>
          <p *ngIf="b.type === 'freeQuantity' && b.usageLimit != null">{{ 'benefit.freeQty' | t }}: {{ b.usageLimit | snum }}</p>
          <p>{{ 'benefit.limit' | t }}: {{ b.usageLimitType ? (('benefit.limitType.' + b.usageLimitType) | t) : '—' }}<span *ngIf="b.usageLimit != null"> · {{ b.usageLimit | snum }}</span></p>
          <p>{{ 'benefit.used' | t }}: {{ b.used === null ? '—' : (b.used | snum) }}</p>
          <p>{{ 'benefit.remaining' | t }}: {{ b.remaining === null ? '—' : (b.remaining | snum) }}</p>
          <p *ngIf="b.availableFrom || b.availableUntil">{{ b.availableFrom || '—' }} – {{ b.availableUntil || '—' }}</p>
          <p *ngIf="days(b)">{{ days(b) }}</p>
          <p *ngIf="b.startTime || b.endTime">{{ b.startTime || '—' }} – {{ b.endTime || '—' }}</p>
          <p *ngIf="b.eligibleBranchIds?.length">{{ 'benefit.branches' | t }}: {{ branchNames(b) }}</p>
          <p *ngIf="b.windowStart">{{ 'benefit.windowStarts' | t }}: {{ b.windowStart | sdate }}</p>
          <p *ngIf="b.windowEnd">{{ 'benefit.windowEnds' | t }}: {{ b.windowEnd | sdate }}</p>
          <p *ngIf="b.limitRenewsOn">{{ 'benefit.limitRenews' | t }}: {{ b.limitRenewsOn | sdate }}</p>
          <p *ngFor="let pool of b.sharedUsage">{{ 'benefit.sharedRemaining' | t: { name: i18n.loc(pool.name), left: i18n.num(pool.remainingCount), total: i18n.num(pool.usageLimit) } }}</p>
          <p>{{ (b.canRedeem ?? b.canUse) ? ('benefit.canRedeem' | t) : ('benefit.cannotRedeem' | t) }}</p>
          <p *ngIf="!(b.canRedeem ?? b.canUse) && (b.message || b.rejectionReason)">{{ b.message || b.rejectionReason }}</p>
          <p class="cx-note">{{ 'myCards.howToUse' | t }}</p>
        </div>
        <div sx-footer><button type="button" class="cx-cta" (click)="openBenefit = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class MyCardDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberSubscription>();
  qrOpen = false;
  openBenefit: PeriodBenefit | null = null;
  payments: CustomerPaymentHistory[] | null = null;
  periods: CustomerPeriodHistory[] | null = null;
  paymentsReady = false;
  periodsReady = false;
  private id = '';
  private branches = new Map<string, string>();
  branchChoices: { id: string; name: { ar: string; en: string } }[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
  ) {}

  branchNames(benefit: PeriodBenefit): string {
    return (benefit.eligibleBranchIds ?? []).map((id) => this.branches.get(id) || id).join(' · ');
  }

  days(benefit: PeriodBenefit): string {
    if (benefit.daysOfWeek == null) return '';
    return [0, 1, 2, 3, 4, 5, 6].filter((bit) => ((benefit.daysOfWeek ?? 0) & (1 << bit)) !== 0).map((bit) => this.i18n.t(`benefit.day.${bit}`)).join(' · ');
  }

  canShowQr(card: MemberCard): boolean {
    if (card.subscriptionStatus === 'pendingPayment') return false;
    if (card.cardStatus !== 'active' && card.cardStatus !== 'expired') return false;
    return !!(card.qrCode || card.qrImage);
  }

  benefitGroups(sub: MemberSubscription, offers: boolean): { name: string; items: PeriodBenefit[] }[] {
    const rows = (sub.benefits ?? []).filter((benefit) => offers === !!benefit.offerId);
    const groups = new Map<string, PeriodBenefit[]>();
    rows.forEach((benefit) => {
      const name = benefit.categoryName ? this.i18n.loc(benefit.categoryName) : this.i18n.t('customer.uncategorized');
      const list = groups.get(name) ?? [];
      list.push(benefit);
      groups.set(name, list);
    });
    return [...groups.entries()].map(([name, items]) => ({ name, items }));
  }

  cancel(card: MemberSubscription): void {
    if (!card.subscriptionId) return;
    this.api.cancelMyRequest(card.subscriptionId).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('customer.cancelled'));
        this.load();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.qrOpen = false;
    this.openBenefit = null;
    this.payments = null;
    this.periods = null;
    this.paymentsReady = false;
    this.periodsReady = false;
    this.loader.run(this.api.mySubscription(this.id), (detail) => {
      if (detail.merchantId) {
        this.api.merchantBranches(detail.merchantId).subscribe({
          next: (rows) => {
            this.branches = new Map(rows.map((branch) => [branch.id, this.i18n.loc(branch.name)]));
            this.branchChoices = rows;
          },
          error: () => undefined,
        });
      }
      if (!detail.subscriptionId) return;
      const query = { page: 1, pageSize: 20, subscriptionId: detail.subscriptionId };
      this.api.myPayments(query).subscribe({
        next: (page) => {
          this.payments = page.items;
          this.paymentsReady = true;
        },
        error: () => {
          this.payments = null;
          this.paymentsReady = true;
        },
      });
      this.api.myPeriods(query).subscribe({
        next: (page) => {
          this.periods = page.items;
          this.periodsReady = true;
        },
        error: () => {
          this.periods = null;
          this.periodsReady = true;
        },
      });
    });
  }
}
