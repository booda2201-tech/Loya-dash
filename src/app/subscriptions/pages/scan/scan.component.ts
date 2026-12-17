import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { ActionDef, SubActionRunner } from '../../core/actions';
import { I18nService } from '../../core/i18n.service';
import { newIdempotencyKey } from '../../core/idempotency';
import { SubLookupsService } from '../../core/lookups.service';
import { PeriodBenefit, ScanResult, ScanState } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { FinderComponent } from '../../ui/finder.component';

/** What to headline, most important first. Every other state still shows as a badge. */
const PRIORITY: ScanState[] = [
  'invalid', 'unassigned', 'blocked', 'replaced', 'terminated', 'revoked', 'disabled', 'suspended', 'expired', 'notStarted', 'active',
];

const HEADLINE_ICON: Record<ScanState, string> = {
  invalid: 'xCircle', unassigned: 'card', blocked: 'lock', replaced: 'swap', terminated: 'stop', revoked: 'stop', disabled: 'ban',
  suspended: 'pause', expired: 'calendar', notStarted: 'calendar', active: 'checkCircle',
};

const HEADLINE_TONE: Record<ScanState, string> = {
  invalid: 'bad', unassigned: 'info', blocked: 'bad', replaced: 'info', terminated: 'bad', revoked: 'bad', disabled: 'mute',
  suspended: 'warn', expired: 'warn', notStarted: 'info', active: 'ok',
};

const PHONE = /^\+?\d{7,15}$/;

interface Banner {
  tone: string;
  icon: string;
  title: string;
  message: string;
}

/**
 * Cashier scan. A card scan is sent once with the branch; the Backend either registers the only eligible
 * benefit itself (nothing else is sent), asks for a selection, or explains why nothing can be used.
 * A phone search is read-only and never registers anything. Links that open this page only prefill it.
 */
@Component({
  selector: 'sx-scan-page',
  template: `
    <div class="sx-page is-narrow">
      <sx-head [title]="(session.isCashier ? 'scan.titleCashier' : 'scan.title') | t" [subtitle]="(session.isCashier ? 'scan.subtitleCashier' : 'scan.subtitle') | t"></sx-head>

      <div class="sx-toolbar card" *ngIf="needsBranch">
        <div class="sx-filters">
          <div class="sx-field is-inline">
            <label>{{ 'scan.branch' | t }} *</label>
            <app-pick [options]="branchOptions" [(ngModel)]="pickedBranch" [placeholder]="'common.choose' | t"></app-pick>
          </div>
          <small class="sx-error" *ngIf="branchError" role="alert">{{ branchError }}</small>
        </div>
      </div>

      <sx-finder #finder [busy]="loading" (search)="find($event)"></sx-finder>

      <div *ngIf="loading && !results.length" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

      <sx-state *ngIf="error as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="retry()"></sx-state>

      <p class="sx-hint" *ngIf="phoneLookup && !loading && !error && results.length">{{ 'scan.phoneHint' | t }}</p>

      <ng-container *ngIf="!error">
        <article *ngFor="let result of results; trackBy: trackResult" class="card sx-scan" [ngClass]="'tone-' + banner(result).tone" [class.is-busy]="loading">
          <header class="sx-scan-banner">
            <span class="sx-scan-icon"><sx-icon [name]="banner(result).icon"></sx-icon></span>
            <div>
              <h2>{{ banner(result).title }}</h2>
              <p>{{ banner(result).message }}</p>
            </div>
            <div class="sx-scan-states">
              <sx-badge *ngFor="let s of result.states" kind="scan" [value]="s"></sx-badge>
            </div>
          </header>

          <ul class="sx-messages" *ngIf="extraMessages(result).length" aria-label="messages">
            <li *ngFor="let m of extraMessages(result)"><sx-icon name="info"></sx-icon><span>{{ m }}</span></li>
          </ul>

          <!-- Scenario A: the Backend already registered the benefit; nothing else is sent. -->
          <section class="sx-scan-section" *ngIf="result.outcome === 'redeemed' && result.redeemedBenefit as used">
            <h3 class="sx-section-title">{{ 'scan.redeemedBenefit' | t }}</h3>
            <sx-benefit-card [benefit]="used"></sx-benefit-card>
          </section>

          <!-- Scenario B: one tap registers the benefit at the current branch. -->
          <section class="sx-scan-section" *ngIf="result.outcome === 'selectionRequired'">
            <h3 class="sx-section-title">{{ 'scan.chooseBenefit' | t }}</h3>
            <p class="sx-hint">{{ 'scan.chooseHint' | t }}</p>
            <div class="sx-benefits-grid">
              <sx-benefit-card
                *ngFor="let b of result.benefits; trackBy: trackBenefit"
                [benefit]="b"
                [actionLabel]="canRegister && !isStale(result) ? ('scan.useBenefit' | t) : ''"
                [busy]="loading || redeeming"
                (use)="use(result, $event)"
              ></sx-benefit-card>
            </div>
          </section>

          <section class="sx-scan-section" *ngIf="result.outcome !== 'selectionRequired' && otherBenefits(result).length">
            <h3 class="sx-section-title">{{ 'scan.periodBenefits' | t }}</h3>
            <div class="sx-benefits-grid">
              <sx-benefit-card *ngFor="let b of otherBenefits(result); trackBy: trackBenefit" [benefit]="b"></sx-benefit-card>
            </div>
          </section>

          <div class="sx-banner tone-info" *ngIf="isStale(result)">
            <sx-icon name="info"></sx-icon><span>{{ 'scan.staleBalances' | t }}</span>
          </div>

          <div class="sx-scan-body" *ngIf="result.card as card">
            <dl class="sx-kv is-grid">
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ card.cardNumber }}</code></dd></div>
              <div><dt>{{ 'subs.cardStatus' | t }}</dt><dd><sx-badge kind="card" [value]="card.status"></sx-badge></dd></div>
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ result.plan?.name | loc }}<sx-badge *ngIf="result.plan?.status === 'inactive'" kind="plan" value="inactive"></sx-badge></dd></div>
              <div *ngIf="!result.subscription && result.customer?.name"><dt>{{ 'common.customer' | t }}</dt><dd>{{ result.customer?.name }}</dd></div>
              <div *ngIf="result.endsAt && !result.subscription?.endDate"><dt>{{ 'subs.end' | t }}</dt><dd>{{ result.endsAt | sdate }}</dd></div>
              <div *ngIf="session.isAdmin"><dt>{{ 'common.merchant' | t }}</dt><dd>{{ card.merchant | loc }}</dd></div>
              <ng-container *ngIf="result.subscription as sub">
                <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ sub.customerName || result.customer?.name || '—' }}</dd></div>
                <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ sub.phone || result.customer?.phone || '—' }}</span></dd></div>
                <div><dt>{{ 'subs.subStatus' | t }}</dt><dd><sx-badge kind="subscription" [value]="sub.status"></sx-badge></dd></div>
                <div><dt>{{ 'subs.start' | t }}</dt><dd>{{ sub.startDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ sub.endDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ sub.remainingDays === null ? '—' : ('common.days' | t: { n: sub.remainingDays }) }}</dd></div>
              </ng-container>
              <ng-container *ngIf="!result.subscription && result.plan as plan">
                <div><dt>{{ 'common.price' | t }}</dt><dd>{{ plan.price | money }}</dd></div>
                <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: plan.durationDays } }}</dd></div>
              </ng-container>
            </dl>
            <ng-container *ngIf="!result.subscription && result.plan as plan">
              <h3 class="sx-section-title" *ngIf="plan.benefits.length">{{ 'benefit.title' | t }}</h3>
              <sx-plan-benefits *ngIf="plan.benefits.length" [benefits]="plan.benefits" [activeOnly]="true"></sx-plan-benefits>
            </ng-container>
          </div>

          <footer class="sx-scan-actions" *ngIf="result.card">
            <button *ngIf="phoneLookup" type="button" class="btn" [disabled]="loading" (click)="scanCard(result.card.cardNumber)">
              <sx-icon name="scan"></sx-icon>{{ 'scan.scanThisCard' | t }}
            </button>
            <ng-container *ngIf="result.flags | actions: 'scan' as actions">
              <button
                *ngFor="let action of actions"
                type="button"
                class="btn btn-ghost"
                [ngClass]="action.tone ? 'tone-' + action.tone : ''"
                [disabled]="loading || redeeming"
                (click)="run(action, result)"
              >
                <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
              </button>
              <p class="sx-hint" *ngIf="!actions.length && !phoneLookup && result.outcome !== 'selectionRequired'">{{ 'scan.noActions' | t }}</p>
            </ng-container>
            <a *ngIf="session.isManager && result.subscription" class="sx-link" [routerLink]="['/subscriptions/subscriptions', result.subscription.id]">{{ 'cards.openSubscription' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          </footer>
        </article>
      </ng-container>
    </div>
  `,
})
export class ScanPageComponent implements OnInit, OnDestroy {
  @ViewChild('finder') private finder?: FinderComponent;

  query = '';
  loading = false;
  redeeming = false;
  phoneLookup = false;
  error: ApiError | null = null;
  results: ScanResult[] = [];
  branchOptions: PickOption[] = [];
  pickedBranch = '';
  branchError = '';
  private readonly stale = new Set<string>();
  private lastCall: (() => void) | null = null;
  private sub?: Subscription;
  /** Same key while the cashier retries one benefit, so a lost response is not recorded twice. */
  private redeemKey = '';
  private redeemTarget = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly ops: SubOpsService,
    private readonly toast: ToastService,
    private readonly route: ActivatedRoute,
    private readonly scope: SubScopeService,
    private readonly lookups: SubLookupsService,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  get needsBranch(): boolean {
    return this.scope.branchId === 'all';
  }

  get canRegister(): boolean {
    return this.session.can('redemptions.register');
  }

  private get branchId(): string {
    return this.needsBranch ? this.pickedBranch : this.scope.branchId;
  }

  ngOnInit(): void {
    this.lookups.ready().subscribe(() => (this.branchOptions = this.lookups.branchOptions(this.scope.merchantId, false)));
    // A link only fills the field: scanning registers benefits, so it always waits for the cashier.
    const q = this.route.snapshot.queryParamMap.get('q');
    if (q) {
      setTimeout(() => {
        if (this.finder) {
          this.finder.value = q;
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  find(query: string): void {
    const compact = query.replace(/[\s-]/g, '');
    if (PHONE.test(compact)) {
      this.lookupPhone(query);
    } else {
      this.scanCard(query);
    }
  }

  retry(): void {
    this.lastCall?.();
  }

  /** Read-only: lists the customer's cards; each one can then be scanned on purpose. */
  private lookupPhone(query: string): void {
    this.query = query;
    this.phoneLookup = true;
    this.branchError = '';
    this.lastCall = () => this.lookupPhone(query);
    this.load(this.api.inspect(query));
  }

  scanCard(code: string): void {
    this.query = code;
    if (!this.branchId || this.branchId === 'all') {
      this.branchError = this.i18n.t('scan.branchRequired');
      return;
    }
    this.branchError = '';
    this.phoneLookup = false;
    if (this.finder) {
      this.finder.value = code;
    }
    // A failed scan is not retried by itself: the cashier decides whether to scan again.
    this.lastCall = () => this.scanCard(code);
    this.load(this.api.scan(code, this.branchId));
  }

  private load(call: ReturnType<SubscriptionsApi['scan']>): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.stale.clear();
    this.sub = call.subscribe({
      next: (rows) => {
        this.results = rows;
        this.loading = false;
      },
      error: (error: unknown) => {
        this.results = [];
        this.error = asApiError(error);
        this.loading = false;
      },
    });
  }

  banner(result: ScanResult): Banner {
    if (result.outcome === 'redeemed' || (result.outcome === 'selectionRequired' && result.redemption)) {
      return { tone: 'ok', icon: 'checkCircle', title: this.i18n.t('scan.outcome.redeemed.title'), message: result.message || this.i18n.t('scan.outcome.redeemed.msg') };
    }
    if (result.outcome === 'selectionRequired') {
      return { tone: 'info', icon: 'redeem', title: this.i18n.t('scan.outcome.selection.title'), message: result.message || this.i18n.t('scan.outcome.selection.msg') };
    }
    const state = PRIORITY.find((item) => result.states.includes(item)) ?? (result.card ? 'active' : 'invalid');
    if (result.outcome === 'notAllowed' && state === 'active') {
      return { tone: 'warn', icon: 'info', title: this.i18n.t('scan.outcome.notAllowed.title'), message: result.message || this.i18n.t('scan.outcome.notAllowed.msg') };
    }
    return {
      tone: HEADLINE_TONE[state],
      icon: HEADLINE_ICON[state],
      title: this.i18n.t(`scan.state.${state}.title`),
      message: result.message || this.i18n.t(`scan.state.${state}.msg`),
    };
  }

  extraMessages(result: ScanResult): string[] {
    const shown = this.banner(result).message;
    return result.messages.map((item) => item.message).filter((text) => text && text !== shown);
  }

  otherBenefits(result: ScanResult): PeriodBenefit[] {
    const used = result.redeemedBenefit;
    if (!used) return result.benefits;
    const key = benefitKey(used);
    return result.benefits.filter((item) => benefitKey(item) !== key);
  }

  isStale(result: ScanResult): boolean {
    return this.stale.has(this.keyOf(result));
  }

  trackResult(index: number, result: ScanResult): string {
    return result.card?.id ?? `${index}`;
  }

  trackBenefit(index: number, benefit: PeriodBenefit): string {
    return benefitKey(benefit) || `${index}`;
  }

  /** Registers the chosen benefit. The branch is already selected, so there is no second confirmation. */
  use(result: ScanResult, benefit: PeriodBenefit): void {
    const card = result.card;
    const branchId = this.branchId;
    if (!card || this.redeeming || !benefit.canUse || !redeemable(benefit)) {
      return;
    }
    if (!branchId || branchId === 'all') {
      void this.useWithBranchDialog(result, benefit);
      return;
    }
    const target = redeemable(benefit) === 'offer'
      ? `${card.cardNumber}:offer:${benefit.offerId}:${benefit.offerVersionId}`
      : `${card.cardNumber}:benefit:${benefit.periodBenefitId}`;
    if (this.redeemTarget !== target) {
      this.redeemTarget = target;
      this.redeemKey = newIdempotencyKey();
    }
    this.redeeming = true;
    this.api
      .redeem({
        code: card.cardNumber,
        periodBenefitId: benefit.periodBenefitId,
        offerId: benefit.offerId,
        offerVersionId: benefit.offerVersionId,
        sourceType: benefit.sourceType,
        branchId,
        idempotencyKey: this.redeemKey,
      })
      .subscribe({
        next: (done) => {
          this.redeeming = false;
          this.redeemTarget = '';
          this.toast.success(done.message || this.i18n.t(done.replayed ? 'toast.redeemReplayed' : 'toast.redeemed'));
          this.refresh(result, card.cardNumber);
        },
        error: (error: unknown) => {
          this.redeeming = false;
          this.toast.error(asApiError(error).message || this.i18n.t('error.generic'));
        },
      });
  }

  private async useWithBranchDialog(result: ScanResult, benefit: PeriodBenefit): Promise<void> {
    const card = result.card;
    if (!card) {
      return;
    }
    this.redeeming = true;
    const done = await this.ops.redeemBenefit({
      code: card.cardNumber,
      merchantId: card.merchantId,
      benefit,
      branchId: this.branchId,
      customerName: result.subscription?.customerName || result.customer?.name,
      cardNumber: card.cardNumber,
    });
    this.redeeming = false;
    if (done) {
      this.refresh(result, card.cardNumber);
    }
  }

  private refresh(result: ScanResult, cardNumber: string): void {
    this.loading = true;
    this.api.scan(cardNumber, this.branchId).subscribe({
      next: (rows) => {
        this.results = rows.length ? rows : this.results;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.stale.add(this.keyOf(result));
      },
    });
  }

  async run(action: ActionDef, result: ScanResult): Promise<void> {
    const card = result.card;
    if (!card) {
      return;
    }
    const changed = await this.runner.run(action.id, {
      subscriptionId: result.subscription?.id ?? null,
      cardId: card.id,
      cardNumber: card.cardNumber,
      customerName: result.subscription?.customerName,
      merchantId: card.merchantId,
    });
    if (changed) {
      // Refresh with a read-only lookup: scanning again could register a benefit.
      this.api.inspect(card.cardNumber).subscribe({
        next: (rows) => {
          const fresh = rows[0];
          if (fresh) {
            this.results = this.results.map((item) => (item === result ? fresh : item));
          }
        },
        error: () => undefined,
      });
    }
  }

  private keyOf(result: ScanResult): string {
    return result.card?.id ?? result.query;
  }
}

function benefitKey(benefit: PeriodBenefit): string {
  return redeemable(benefit) === 'offer'
    ? `offer:${benefit.offerId}:${benefit.offerVersionId}`
    : benefit.periodBenefitId && benefit.periodBenefitId !== '0'
      ? `benefit:${benefit.periodBenefitId}`
      : '';
}

/** A guaranteed row needs its period id. An offer needs both ids. Zero is not an id. */
function redeemable(benefit: PeriodBenefit): 'benefit' | 'offer' | null {
  const offer = (benefit.sourceType || '').replace(/[\s_-]+/g, '').toLowerCase() === 'dynamicoffer';
  const offerId = benefit.offerId && benefit.offerId !== '0' ? benefit.offerId : '';
  const versionId = benefit.offerVersionId && benefit.offerVersionId !== '0' ? benefit.offerVersionId : '';
  const periodId = benefit.periodBenefitId && benefit.periodBenefitId !== '0' ? benefit.periodBenefitId : '';
  if (offer) return offerId && versionId ? 'offer' : null;
  return periodId ? 'benefit' : null;
}
