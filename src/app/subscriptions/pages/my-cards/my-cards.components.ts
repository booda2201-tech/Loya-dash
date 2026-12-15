import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { toDataURL } from 'qrcode';
import { ActivatedRoute } from '@angular/router';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { MemberCard, MemberSubscription } from '../../core/models';
import { ToastService } from '../../core/toast.service';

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
        <div class="cx-cards">
          <article *ngFor="let c of cards; trackBy: trackCard" class="cx-pass" [class.is-quiet]="c.subscriptionStatus && c.subscriptionStatus !== 'active'">
            <span class="cx-pass-top">
              <span class="cx-logo">
                <img *ngIf="c.merchantLogo; else initial" [src]="c.merchantLogo" alt="" />
                <ng-template #initial>{{ (c.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <span>
                <b>{{ c.merchant | loc }}</b>
                <small>{{ c.plan | loc }}</small>
              </span>
              <sx-badge *ngIf="c.subscriptionStatus; else cardOnly" kind="subscription" [value]="c.subscriptionStatus"></sx-badge>
              <ng-template #cardOnly><sx-badge kind="card" [value]="c.cardStatus"></sx-badge></ng-template>
            </span>
            <code *ngIf="c.cardNumber" dir="ltr">{{ c.cardNumber }}</code>
            <span class="cx-pass-meta" *ngIf="c.endDate">{{ 'subs.end' | t }} · {{ c.endDate | sdate }}</span>
            <span class="cx-actions">
              <button *ngIf="c.qrCode || c.qrImage" type="button" class="cx-cta" (click)="qrFor = c">{{ 'myCards.showQr' | t }}</button>
              <a *ngIf="c.subscriptionId" class="cx-quiet" [routerLink]="['/subscriptions/my-cards', c.subscriptionId]">{{ 'myCards.details' | t }}</a>
            </span>
          </article>
        </div>
      </ng-container>

      <sx-modal [open]="!!qrFor" [title]="'myCards.showQr' | t" size="md" (closed)="qrFor = null">
        <sx-member-qr *ngIf="qrFor" [card]="qrFor"></sx-member-qr>
        <div sx-footer><button type="button" class="cx-cta" (click)="qrFor = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class MyCardsPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberCard[]>();
  qrFor: MemberCard | null = null;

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
    this.loader.run(this.api.myCards());
  }

  trackCard(index: number, card: MemberCard): string {
    return card.id || `${index}`;
  }
}

/** Draws the cashier-scannable QR from the Backend hex. The payload is never invented here. */
@Component({
  selector: 'sx-member-qr',
  template: `
    <div class="cx-qr">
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
      width: 320,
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
            <img *ngIf="s.coverUrl" class="cx-cover" [src]="s.coverUrl" alt="" />
            <span class="cx-pass-top">
              <span class="cx-logo">
                <img *ngIf="s.merchantLogo; else initial" [src]="s.merchantLogo" alt="" />
                <ng-template #initial>{{ (s.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <span>
                <b>{{ s.merchant | loc }}</b>
                <small>{{ s.plan | loc }}</small>
              </span>
            </span>
            <code *ngIf="s.cardLinked && s.cardNumber && !s.qrCode && !s.qrImage" dir="ltr">{{ s.cardNumber }}</code>
            <sx-member-qr *ngIf="s.qrCode || s.qrImage" [card]="s"></sx-member-qr>
            <p *ngIf="s.subscriptionStatus === 'pendingPayment'">{{ 'customer.pendingNoCard' | t }}</p>
            <p *ngIf="s.subscriptionStatus !== 'pendingPayment' && s.cardsUnavailable">{{ 'customer.cardsUnavailable' | t }}</p>
            <p *ngIf="s.subscriptionStatus !== 'pendingPayment' && !s.cardsUnavailable && s.cardLinked === false">{{ 'customer.noCard' | t }}</p>
            <p *ngIf="s.cardLinked && !s.cardNumber && s.cardStatus === 'unassigned'">{{ 'customer.cardUnassigned' | t }}</p>
          </article>
          <article class="cx-sheet">
            <div class="cx-row">
              <h2>{{ s.plan | loc }}</h2>
              <sx-badge *ngIf="s.subscriptionStatus" kind="subscription" [value]="s.subscriptionStatus"></sx-badge>
            </div>
            <p>{{ s.merchant | loc }}</p>
            <p *ngIf="s.cardLinked && s.cardNumber"><sx-badge kind="card" [value]="s.cardStatus"></sx-badge></p>
            <p *ngIf="s.startDate || s.endDate">{{ s.startDate | sdate }} – {{ s.endDate | sdate }}</p>
            <p *ngIf="s.remainingDays !== null">{{ 'subs.remaining' | t }} · {{ 'common.days' | t: { n: s.remainingDays } }}</p>
            <p *ngIf="s.subscriptionStatus === 'expired'">{{ s.canRenew === true ? ('customer.canRenew' | t) : s.canRenew === false ? ('customer.renewClosed' | t) : ('customer.renewUnknown' | t) }}</p>
            <p *ngIf="s.subscriptionStatus === 'suspended'">{{ 'customer.suspended' | t }}</p>
            <button *ngIf="s.subscriptionStatus === 'pendingPayment'" type="button" class="cx-quiet" (click)="cancel(s)">{{ 'customer.cancelRequest' | t }}</button>
            <div class="cx-table" *ngIf="s.payments?.length">
              <h3>{{ 'customer.payments' | t }}</h3>
              <div *ngFor="let payment of s.payments">
                <b>{{ payment.amount === null ? '—' : (payment.amount | money) }}</b>
                <small>{{ payment.at | sdatetime }} · {{ payment.kind || '—' }}</small>
              </div>
            </div>
          </article>
        </div>

        <section>
          <h3>{{ 'myCards.benefits' | t }}</h3>
          <p class="cx-note">{{ 'myCards.howToUse' | t }}</p>
          <sx-state *ngIf="s.benefits === null" [compact]="true" code="UNKNOWN" [message]="'subs.benefitsUnavailable' | t"></sx-state>
          <sx-state *ngIf="s.benefits?.length === 0" [compact]="true" code="EMPTY" [message]="'subs.noCurrentPeriod' | t"></sx-state>
          <div class="cx-cards" *ngIf="s.benefits?.length">
            <sx-benefit-card *ngFor="let b of s.benefits" [benefit]="b"></sx-benefit-card>
          </div>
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

        <article class="cx-sheet" *ngIf="s.periods.length">
          <h2>{{ 'subs.tab.periods' | t }}</h2>
          <div class="cx-table">
            <div *ngFor="let p of s.periods">
              <b>{{ p.startDate | sdate }} – {{ p.endDate | sdate }}</b>
              <sx-badge kind="period" [value]="p.kind"></sx-badge>
            </div>
          </div>
        </article>
        </div>
      </ng-container>
    </div>
  `,
})
export class MyCardDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberSubscription>();
  private id = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
  ) {}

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
    this.loader.run(this.api.mySubscription(this.id));
  }

  /** For the bar only: the Backend owns the dates and the remaining days. */
  progress(s: MemberSubscription): number {
    const start = Date.parse(s.startDate ?? '');
    const end = Date.parse(s.endDate ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)));
  }
}
