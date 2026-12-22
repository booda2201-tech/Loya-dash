import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { toDataURL } from 'qrcode';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/services/auth.service';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { SubSessionService } from '../../core/session.service';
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
    <div class="sx-page cx">
      <sx-head [title]="'myCards.title' | t" icon="card" [count]="loader.data?.length ? ((loader.data?.length ?? 0) | snum) : ''"></sx-head>
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="cx-skel" aria-busy="true"></div>

      <ng-container *ngIf="loader.data as cards">
        <sx-state *ngIf="!cards.length" code="EMPTY" [message]="'myCards.empty' | t"></sx-state>
        <section *ngFor="let group of groups(cards); trackBy: trackGroup">
          <h3 class="cx-group">{{ ('myCards.group.' + group.key) | t }}<em class="sx-num">{{ group.cards.length | snum }}</em></h3>
          <div class="cx-pcards">
            <sx-pass-card *ngFor="let c of group.cards; trackBy: trackCard" [card]="c" [holder]="holder" [benefits]="c.subscriptionId && contents[c.subscriptionId] ? (contents[c.subscriptionId].benefits?.length || 0) : null"></sx-pass-card>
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
    private readonly auth: AuthService,
    private readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  get holder(): string {
    return this.session.profile?.name || this.auth.user?.name || '—';
  }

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

  private groupsFor: MemberCard[] | null = null;
  private groupsCache: { key: string; cards: MemberCard[] }[] = [];

  /**
   * Memoised per cards array: it is read from the template on every change detection, and tilting the card
   * fires one on each pointer move. A fresh array each time made ngFor rebuild every card (flicker + lag).
   */
  groups(cards: MemberCard[]): { key: string; cards: MemberCard[] }[] {
    if (this.groupsFor !== cards) {
      this.groupsFor = cards;
      this.groupsCache = this.buildGroups(cards);
    }
    return this.groupsCache;
  }

  trackGroup(_index: number, group: { key: string }): string {
    return group.key;
  }

  private buildGroups(cards: MemberCard[]): { key: string; cards: MemberCard[] }[] {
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

/** One member card drawn as the real card, front and back. Shared by the home page and "My cards". */
@Component({
  selector: 'sx-pass-card',
  host: { class: 'sx-pass-host' },
  template: `
    <ng-container *ngIf="card as c">
        <article class="sx-pcard" [class.is-forto]="isForto(c)" [class.is-flipped]="flipped" [class.is-quiet]="c.cardStatus !== 'active'" (pointermove)="tilt($event)" (pointerleave)="untilt($event)">
          <div class="sx-pcard-stage" role="button" tabindex="0" [attr.aria-label]="c.cardNumber" (click)="flip()" (keydown.enter)="flip()">
            <div class="sx-pcard-body">
              <div class="sx-pcard-face is-front is-forto" *ngIf="isForto(c)">
                <div class="sx-fp-brand">
                  <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                  <div class="sx-fp-title"><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></div>
                </div>
                <i class="sx-fp-chip" aria-hidden="true"></i>
                <b class="sx-fp-plan">{{ (c.plan | loc) || '—' }}</b>
                <svg class="sx-fp-nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7c2 3 2 7 0 10M11 5c3 4 3 10 0 14M15 3c4 5 4 13 0 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
                <div class="sx-fp-member"><small>MEMBER</small><b>{{ holder }}</b></div>
                <div class="sx-fp-no"><small>CARD NO.</small><code dir="ltr">{{ c.cardNumber }}</code></div>
                <i class="sx-fp-strip" aria-hidden="true"></i>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-back is-forto" *ngIf="isForto(c)">
                <div class="sx-fp-brand is-small">
                  <svg class="sx-fp-shield" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
                  <div class="sx-fp-title"><b>FORTO <em>PASS</em></b></div>
                </div>
                <div class="sx-pcard-id"><small>CARD NO.</small><code dir="ltr">{{ c.cardNumber }}</code></div>
                <dl>
                  <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ holder }}</dd></div>
                  <div><dt>{{ 'cards.validity' | t }}</dt><dd class="sx-num">{{ c.startDate || c.endDate ? ((c.startDate | sdate) + ' – ' + (c.endDate | sdate)) : '—' }}</dd></div>
                </dl>
                <i class="sx-fp-strip" aria-hidden="true"></i>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-front" *ngIf="!isForto(c)">
                <i class="sx-pcard-bar is-tl" aria-hidden="true"></i>
                <i class="sx-pcard-bar is-br" aria-hidden="true"></i>
                <img class="sx-pcard-ghost" src="assets/brand/loya-mark.png" alt="" aria-hidden="true" />
                <span class="sx-pcard-days" *ngIf="c.remainingDays !== null"><sx-icon name="calendar"></sx-icon><b class="sx-num">{{ c.remainingDays | snum }}</b><small>{{ 'cards.daysShort' | t }}</small></span>
                <img class="sx-pcard-logo" src="assets/brand/loya-logo.png" alt="Loya" />
                <b class="sx-pcard-plan">{{ (c.plan | loc) || '—' }}</b>
                <span class="sx-pcard-pill">{{ 'cards.membership' | t }}</span>
                <p class="sx-pcard-issued">{{ 'cards.issuedBy' | t }} <b>{{ c.merchant | loc }}</b></p>
                <code class="sx-pcard-num" dir="ltr">{{ c.cardNumber }}</code>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
              <div class="sx-pcard-face is-back" *ngIf="!isForto(c)">
                <img class="sx-pcard-logo is-brand" src="assets/brand/loya-logo.png" alt="Loya" />
                <div class="sx-pcard-id"><small>{{ 'common.cardNumber' | t }}</small><code dir="ltr">{{ c.cardNumber }}</code></div>
                <dl>
                  <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ holder }}</dd></div>
                  <div><dt>{{ 'cards.validity' | t }}</dt><dd class="sx-num">{{ c.startDate || c.endDate ? ((c.startDate | sdate) + ' – ' + (c.endDate | sdate)) : '—' }}</dd></div>
                </dl>
                <span class="sx-pcard-glare" aria-hidden="true"></span>
              </div>
            </div>
          </div>
          <footer class="sx-pcard-meta">
            <div class="sx-pcard-who">
              <b>{{ c.merchant | loc }}</b>
              <sx-badge kind="card" [value]="c.cardStatus"></sx-badge>
            </div>
            <div class="sx-row-actions">
              <button type="button" class="btn btn-icon" [attr.title]="'cards.flip' | t" [attr.aria-label]="'cards.flip' | t" (click)="flip()"><sx-icon name="swap"></sx-icon></button>
              <a *ngIf="c.subscriptionId" class="btn btn-ghost sx-view-btn" [routerLink]="['/subscriptions/my-cards', c.subscriptionId]"><sx-icon name="eye"></sx-icon>{{ 'common.view' | t }}</a>
            </div>
          </footer>
          <p class="cx-pcard-note" *ngIf="c.remainingDays !== null || c.canRenew === true || c.canRenew === false">
            <span *ngIf="c.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: c.remainingDays } }}</span>
            <span *ngIf="c.canRenew === true || c.canRenew === false">{{ c.canRenew ? ('customer.canRenew' | t) : ('customer.renewClosed' | t) }}</span>
            <span *ngIf="benefits !== null">{{ 'content.membership' | t }} · {{ benefits }}</span>
          </p>
        </article>
    </ng-container>
  `,
})
export class PassCardComponent {
  @Input() card!: MemberCard;
  @Input() holder = '';
  @Input() benefits: number | null = null;
  flipped = false;

  isForto(card: MemberCard): boolean {
    return /forto|فورتو/i.test(`${card.merchant?.ar ?? ''} ${card.merchant?.en ?? ''}`);
  }

  flip(): void {
    this.flipped = !this.flipped;
  }

  /** Card tilts toward the pointer and the glare follows it. Pure presentation. */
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
    <div class="cx cx-detail" [class.is-forto]="!!loader.data && isForto(loader.data)">
      <a class="cx-back" routerLink="/subscriptions/my-cards"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'myCards.back' | t }}</a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="cx-skel" aria-busy="true"></div>

      <ng-container *ngIf="loader.data as s">
        <header class="cxd-hero" [class.is-forto]="isForto(s)" [class.is-quiet]="s.subscriptionStatus === 'suspended'" [style.--cx-accent]="isForto(s) ? null : (s.accent || null)">
          <img *ngIf="s.coverUrl && !isForto(s)" class="cxd-cover" [src]="s.coverUrl" alt="" loading="lazy" decoding="async" />
          <i class="cxe-forto-strip" *ngIf="isForto(s)" aria-hidden="true"></i>
          <div class="cxd-hero-main">
            <span class="cxd-forto" *ngIf="isForto(s)">
              <svg viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 9v16c0 9-8 16-17 19C11 41 3 34 3 25V9z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 14h3.2v3h2.3v-3h4v3h2.3v-3h3.2v7l-2.2 2.2V33H14.7V23.2L12.5 21z" fill="currentColor"/><path d="M18 33v-5a2 2 0 0 1 4 0v5z" fill="#14110f"/></svg>
              <span><b>FORTO <em>PASS</em></b><small>CAR CENTER MEMBERSHIP</small></span>
            </span>
            <span class="cxd-merchant" *ngIf="!isForto(s)">
              <span class="cx-logo">
                <img *ngIf="s.merchantLogo; else initial" [src]="s.merchantLogo" alt="" loading="lazy" decoding="async" />
                <ng-template #initial>{{ (s.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <b>{{ s.merchant | loc }}</b>
            </span>
            <h1>{{ s.plan | loc }}</h1>
            <div class="cxd-pills">
              <sx-badge *ngIf="s.subscriptionStatus" kind="subscription" [value]="s.subscriptionStatus"></sx-badge>
              <sx-badge *ngIf="s.cardLinked && s.cardNumber" kind="card" [value]="s.cardStatus"></sx-badge>
              <span class="cxd-pill" *ngIf="s.canRenew === true || s.canRenew === false">{{ s.canRenew ? ('customer.canRenew' | t) : ('customer.renewClosed' | t) }}</span>
            </div>
            <code class="cxd-num" *ngIf="s.cardLinked && s.cardNumber" dir="ltr">{{ s.cardNumber }}</code>
            <p class="cxd-msg" *ngIf="s.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }}</p>
            <p class="cxd-msg" *ngIf="s.subscriptionStatus !== 'pendingPayment' && s.cardsUnavailable">{{ 'customer.cardsUnavailable' | t }}</p>
            <p class="cxd-msg" *ngIf="s.subscriptionStatus !== 'pendingPayment' && !s.cardsUnavailable && s.cardLinked === false">{{ 'customer.noCard' | t }}</p>
            <p class="cxd-msg" *ngIf="s.cardLinked && !s.cardNumber && s.cardStatus === 'unassigned'">{{ 'customer.cardUnassigned' | t }}</p>
            <p class="cxd-msg" *ngIf="s.cardLinked && !canShowQr(s) && s.cardStatus !== 'unassigned'">{{ 'myCards.qrHidden' | t }}</p>
          </div>
          <div class="cxd-hero-side">
            <div class="cxd-ring" *ngIf="progress(s) !== null" [style.--p]="progress(s)">
              <b class="sx-num">{{ s.remainingDays | snum }}</b>
              <small>{{ 'cards.daysShort' | t }}</small>
            </div>
            <div class="cxd-qr" *ngIf="canShowQr(s)">
              <sx-member-qr [card]="s"></sx-member-qr>
              <button type="button" class="cxd-qr-btn" (click)="qrOpen = true">{{ 'myCards.enlargeQr' | t }}</button>
            </div>
          </div>
        </header>

        <div class="cxd-stats">
          <div *ngIf="s.startDate || s.endDate"><small>{{ 'cards.validity' | t }}</small><b class="sx-num">{{ s.startDate | sdate }} – {{ s.endDate | sdate }}</b></div>
          <div *ngIf="s.remainingDays !== null"><small>{{ 'subs.remaining' | t }}</small><b>{{ 'common.days' | t: { n: s.remainingDays } }}</b></div>
          <div *ngIf="s.recordedPrice != null"><small>{{ 'customer.recordedPrice' | t }}</small><b>{{ s.recordedPrice | money }}</b></div>
          <div *ngIf="s.recordedDurationDays != null"><small>{{ 'customer.recordedDuration' | t }}</small><b>{{ 'common.days' | t: { n: s.recordedDurationDays } }}</b></div>
          <div *ngIf="s.agreementStatus"><small>{{ 'customer.agreement' | t }}</small><b>{{ s.agreementStatus }}</b></div>
          <div *ngIf="s.subscriptionId"><small>{{ 'customer.subscriptionRef' | t }}</small><b dir="ltr">{{ s.subscriptionId }}</b></div>
        </div>

        <div class="cxd-notes" *ngIf="s.renewalUnavailableReason || s.renewedFromSubscriptionId || s.nextSubscriptionId || s.subscriptionStatus === 'suspended' || s.subscriptionStatus === 'pendingPayment'">
          <span *ngIf="s.renewalUnavailableReason">{{ s.renewalUnavailableReason }}</span>
          <span *ngIf="s.renewedFromSubscriptionId">{{ 'customer.renewedFrom' | t }}: {{ s.renewedFromSubscriptionId }}</span>
          <span *ngIf="s.nextSubscriptionId">{{ 'customer.renewedTo' | t }}: {{ s.nextSubscriptionId }}</span>
          <span *ngIf="s.subscriptionStatus === 'suspended'">{{ 'customer.suspended' | t }}</span>
          <button *ngIf="s.subscriptionStatus === 'pendingPayment'" type="button" class="cx-quiet" (click)="cancel(s)">{{ 'customer.cancelRequest' | t }}</button>
        </div>

        <section class="cxd-card cxd-content" [class.is-forto]="isForto(s)">
          <h3>{{ 'content.membership' | t }}</h3>
          <p class="cx-note">{{ 'myCards.howToUse' | t }}</p>
          <sx-state *ngIf="s.benefits === null" [compact]="true" code="UNKNOWN" [message]="'subs.benefitsUnavailable' | t"></sx-state>
          <sx-state *ngIf="s.benefits && !s.benefits.length" [compact]="true" code="EMPTY" [message]="'subs.noCurrentPeriod' | t"></sx-state>
          <sx-membership-content *ngIf="s.benefits?.length" [benefits]="s.benefits" [branches]="branchChoices"></sx-membership-content>
        </section>

        <article class="cxd-card cxd-activity">
          <nav class="cxd-tabs" role="tablist">
            <button type="button" role="tab" [class.on]="tab === 'usage'" [attr.aria-selected]="tab === 'usage'" (click)="tab = 'usage'">{{ 'myCards.history' | t }}<em *ngIf="s.history?.length">{{ s.history?.length | snum }}</em></button>
            <button type="button" role="tab" [class.on]="tab === 'payments'" [attr.aria-selected]="tab === 'payments'" (click)="tab = 'payments'">{{ 'customer.payments' | t }}<em *ngIf="payments?.length">{{ payments?.length | snum }}</em></button>
            <button type="button" role="tab" [class.on]="tab === 'periods'" [attr.aria-selected]="tab === 'periods'" (click)="tab = 'periods'">{{ 'subs.tab.periods' | t }}<em *ngIf="periods?.length">{{ periods?.length | snum }}</em></button>
          </nav>

          <ng-container *ngIf="tab === 'usage'">
            <p class="cx-note" *ngIf="s.history === null">{{ 'customer.historyMissing' | t }}</p>
            <div class="cx-table" *ngIf="s.history?.length">
              <div *ngFor="let u of s.history">
                <b>{{ u.benefit | loc }}</b>
                <small>{{ u.at | sdatetime }} · {{ u.branch | loc }}</small>
                <sx-badge kind="redemption" [value]="u.status"></sx-badge>
              </div>
            </div>
            <sx-state *ngIf="s.history && !s.history.length" [compact]="true" code="EMPTY"></sx-state>
          </ng-container>

          <ng-container *ngIf="tab === 'payments'">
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
          </ng-container>

          <ng-container *ngIf="tab === 'periods'">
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
          </ng-container>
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
  tab: 'usage' | 'payments' | 'periods' = 'usage';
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

  /** Share of the paid period still left, 0 to 100, for the countdown ring. Null when it cannot be computed. */
  progress(card: MemberSubscription): number | null {
    const total = card.totalDays ?? card.recordedDurationDays ?? null;
    if (card.remainingDays === null || card.remainingDays === undefined || !total || total <= 0) return null;
    return Math.max(0, Math.min(100, Math.round((card.remainingDays / total) * 100)));
  }
  isForto(card: MemberCard): boolean {
    return /forto|فورتو/i.test(`${card.merchant?.ar ?? ''} ${card.merchant?.en ?? ''}`);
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
