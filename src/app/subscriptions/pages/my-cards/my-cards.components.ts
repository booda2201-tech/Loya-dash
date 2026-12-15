import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SubscriptionsApi } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { MemberCard, MemberSubscription } from '../../core/models';

/**
 * Customer app. Read-only on purpose: a customer never registers a benefit, so there is no redeem action
 * anywhere here. The card is shown to the cashier, who scans it.
 */
@Component({
  selector: 'sx-my-cards-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'myCards.title' | t" [subtitle]="'myCards.subtitle' | t" icon="card"></sx-head>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as cards">
        <sx-state *ngIf="!cards.length" code="EMPTY" [message]="'myCards.empty' | t"></sx-state>
        <div class="sx-member-grid">
          <article *ngFor="let c of cards; trackBy: trackCard" class="sx-member-card" [class.is-off]="c.subscriptionStatus !== 'active'">
            <header>
              <span class="sx-member-logo">
                <img *ngIf="c.merchantLogo; else initial" [src]="c.merchantLogo" alt="" />
                <ng-template #initial>{{ (c.merchant | loc).charAt(0) }}</ng-template>
              </span>
              <div class="sx-member-names">
                <b>{{ c.merchant | loc }}</b>
                <small>{{ c.plan | loc }}</small>
              </div>
              <sx-badge *ngIf="c.subscriptionStatus; else cardOnly" kind="subscription" [value]="c.subscriptionStatus"></sx-badge>
              <ng-template #cardOnly><sx-badge kind="card" [value]="c.cardStatus"></sx-badge></ng-template>
            </header>
            <code class="sx-member-number" dir="ltr">{{ c.cardNumber }}</code>
            <dl class="sx-member-facts">
              <div *ngIf="c.endDate"><dt>{{ 'subs.end' | t }}</dt><dd>{{ c.endDate | sdate }}</dd></div>
              <div *ngIf="c.remainingDays !== null"><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: c.remainingDays } }}</dd></div>
              <div><dt>{{ 'benefit.title' | t }}</dt><dd>{{ 'benefit.count' | t: { n: c.benefitsCount } }}</dd></div>
            </dl>
            <footer>
              <button type="button" class="btn btn-ghost" (click)="qrFor = c"><sx-icon name="qr"></sx-icon>{{ 'myCards.showQr' | t }}</button>
              <a *ngIf="c.subscriptionId" class="btn" [routerLink]="['/subscriptions/my-cards', c.subscriptionId]">{{ 'myCards.details' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></a>
            </footer>
          </article>
        </div>
      </ng-container>

      <sx-modal [open]="!!qrFor" [title]="'myCards.showQr' | t" size="md" (closed)="qrFor = null">
        <sx-member-qr *ngIf="qrFor" [card]="qrFor"></sx-member-qr>
        <div sx-footer><button type="button" class="btn" (click)="qrFor = null">{{ 'common.close' | t }}</button></div>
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

/** The card as the cashier should see it: the Backend's QR image when there is one, otherwise the number. */
@Component({
  selector: 'sx-member-qr',
  template: `
    <div class="sx-qr-box">
      <img *ngIf="card.qrImage; else numberOnly" [src]="card.qrImage" [attr.alt]="'myCards.qrAlt' | t" />
      <ng-template #numberOnly>
        <p class="sx-hint">{{ 'myCards.noQr' | t }}</p>
      </ng-template>
      <code class="sx-member-number" dir="ltr">{{ card.cardNumber }}</code>
      <small>{{ card.merchant | loc }} · {{ card.plan | loc }}</small>
      <p class="sx-hint">{{ 'myCards.qrHint' | t }}</p>
    </div>
  `,
})
export class MemberQrComponent {
  @Input() card!: MemberCard;
}

@Component({
  selector: 'sx-my-card-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/my-cards"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'myCards.back' | t }}</a>

      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

      <ng-container *ngIf="loader.data as s">
        <section class="card sx-hero" [ngClass]="'is-' + (s.subscriptionStatus || s.cardStatus)">
          <div class="sx-hero-main">
            <i class="sx-hero-avatar" aria-hidden="true">
              <img *ngIf="s.merchantLogo; else initial" [src]="s.merchantLogo" alt="" />
              <ng-template #initial>{{ (s.merchant | loc).charAt(0) }}</ng-template>
            </i>
            <div class="sx-hero-id">
              <h2 class="sx-hero-name">{{ s.plan | loc }}</h2>
              <p class="sx-hero-sub">{{ s.merchant | loc }}</p>
              <div class="sx-hero-chips">
                <span class="sx-meta"><sx-icon name="card"></sx-icon><code dir="ltr">{{ s.cardNumber }}</code></span>
              </div>
            </div>
          </div>
          <div class="sx-hero-states">
            <div><small>{{ 'subs.cardStatus' | t }}</small><sx-badge kind="card" [value]="s.cardStatus"></sx-badge></div>
            <div *ngIf="s.subscriptionStatus"><small>{{ 'subs.subStatus' | t }}</small><sx-badge kind="subscription" [value]="s.subscriptionStatus"></sx-badge></div>
          </div>
          <div class="sx-hero-period" *ngIf="s.startDate && s.endDate">
            <div class="sx-hero-days" *ngIf="s.remainingDays !== null">
              <b class="sx-num">{{ s.remainingDays | snum }}</b>
              <span>{{ 'common.daysUnit' | t }} · {{ 'subs.remaining' | t }}</span>
            </div>
            <div class="sx-meter" role="progressbar" [attr.aria-valuenow]="progress(s)" aria-valuemin="0" aria-valuemax="100"><i [style.width.%]="progress(s)"></i></div>
            <div class="sx-hero-dates"><span>{{ s.startDate | sdate }}</span><span>{{ s.endDate | sdate }}</span></div>
          </div>
          <div class="sx-actions-bar sx-hero-actions">
            <button type="button" class="btn" (click)="showQr = true"><sx-icon name="qr"></sx-icon>{{ 'myCards.showQr' | t }}</button>
          </div>
        </section>

        <section class="sx-stack">
          <h2 class="sx-section-title">{{ 'myCards.benefits' | t }}</h2>
          <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'myCards.howToUse' | t }}</span></div>
          <sx-state *ngIf="s.benefits === null" [compact]="true" code="UNKNOWN" [message]="'subs.benefitsUnavailable' | t"></sx-state>
          <sx-state *ngIf="s.benefits?.length === 0" [compact]="true" code="EMPTY" [message]="'subs.noCurrentPeriod' | t"></sx-state>
          <div class="sx-benefits-grid" *ngIf="s.benefits?.length">
            <sx-benefit-card *ngFor="let b of s.benefits" [benefit]="b"></sx-benefit-card>
          </div>
        </section>

        <article class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'myCards.history' | t }}</h2></div>
          <sx-state *ngIf="s.history === null" [compact]="true" code="UNKNOWN" [message]="'myCards.historyUnavailable' | t"></sx-state>
          <div class="sx-scroll" *ngIf="s.history?.length; else noHistory">
            <table class="sx-table">
              <thead><tr><th>{{ 'common.dateTime' | t }}</th><th>{{ 'benefit.one' | t }}</th><th>{{ 'common.branch' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let u of s.history"><td>{{ u.at | sdatetime }}</td><td>{{ u.benefit | loc }}</td><td>{{ u.branch | loc }}</td><td><sx-badge kind="redemption" [value]="u.status"></sx-badge></td></tr>
              </tbody>
            </table>
          </div>
          <ng-template #noHistory><sx-state *ngIf="s.history" [compact]="true" code="EMPTY"></sx-state></ng-template>
        </article>

        <article class="card sx-panel" *ngIf="s.periods.length">
          <div class="sx-panel-head"><h2>{{ 'subs.tab.periods' | t }}</h2></div>
          <div class="sx-scroll">
            <table class="sx-table">
              <thead><tr><th>{{ 'subs.start' | t }}</th><th>{{ 'subs.end' | t }}</th><th>{{ 'common.status' | t }}</th></tr></thead>
              <tbody><tr *ngFor="let p of s.periods"><td>{{ p.startDate | sdate }}</td><td>{{ p.endDate | sdate }}</td><td><sx-badge kind="period" [value]="p.kind"></sx-badge></td></tr></tbody>
            </table>
          </div>
        </article>

        <sx-modal [open]="showQr" [title]="'myCards.showQr' | t" size="md" (closed)="showQr = false">
          <sx-member-qr *ngIf="showQr" [card]="s"></sx-member-qr>
          <div sx-footer><button type="button" class="btn" (click)="showQr = false">{{ 'common.close' | t }}</button></div>
        </sx-modal>
      </ng-container>
    </div>
  `,
})
export class MyCardDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MemberSubscription>();
  showQr = false;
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
