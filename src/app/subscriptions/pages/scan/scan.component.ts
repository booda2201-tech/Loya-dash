import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { ActionDef, SubActionRunner } from '../../core/actions';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { attemptKey, clearAttempt, isUnresolvedFailure, markUnresolved, unresolvedConflict } from '../../core/attempt-key';
import { SubLookupsService } from '../../core/lookups.service';
import { Loc, PeriodBenefit, ScanResult, ScanState } from '../../core/models';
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
 * Card scan is read-only. The cashier chooses a benefit or offer explicitly, then confirms redemption.
 * A phone search is read-only and never registers anything. Links that open this page only prefill it.
 */
@Component({
  selector: 'sx-scan-page',
  template: `
    <div class="sx-page sx-scan-page">
      <section class="sx-scan-focus">
        <header class="sx-scan-hero">
          <span class="sx-scan-glass" aria-hidden="true"><sx-icon name="scan"></sx-icon></span>
          <div class="sx-scan-hero-copy">
            <h1>
              <span>{{ (session.isCashier ? 'scan.titleCashier' : 'scan.title') | t }}</span>
              <sx-info [text]="(session.isCashier ? 'scan.subtitleCashier' : 'scan.subtitle') | t"></sx-info>
            </h1>
          </div>
        </header>

        <div class="sx-banner tone-warn" *ngIf="noAssignedBranch"><sx-icon name="info"></sx-icon><span>{{ 'cashier.noBranchOps' | t }}</span></div>

        <sx-finder #finder recentKey="scan" [submitLabel]="'scan.checkCard' | t" [busy]="loading || noAssignedBranch" (search)="find($event)">
          <div sx-finder-top class="sx-field sx-scan-branch" *ngIf="needsBranch && !noAssignedBranch">
            <label><sx-icon name="mapPin"></sx-icon>{{ 'scan.branch' | t }} *</label>
            <div class="sx-branch-chips" *ngIf="branchOptions.length && branchOptions.length <= 5; else branchDrop" role="radiogroup" [attr.aria-label]="'scan.branch' | t">
              <button
                *ngFor="let branch of branchOptions"
                type="button"
                class="sx-branch-chip"
                role="radio"
                [attr.aria-checked]="pickedBranch === branch.value"
                [class.is-on]="pickedBranch === branch.value"
                (click)="selectBranch(branch.value)"
              >
                <sx-icon name="mapPin"></sx-icon>
                <span>{{ branch.label }}</span>
              </button>
            </div>
            <ng-template #branchDrop>
              <div class="sx-pick-with-icon">
                <sx-icon name="mapPin"></sx-icon>
                <app-pick [options]="branchOptions" [(ngModel)]="pickedBranch" (ngModelChange)="branchError = ''" [ngModelOptions]="{ standalone: true }" [placeholder]="'common.choose' | t"></app-pick>
              </div>
            </ng-template>
            <small class="sx-error" *ngIf="branchError" role="alert">{{ branchError }}</small>
          </div>
        </sx-finder>
      </section>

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

          <section class="sx-scan-section" *ngIf="result.outcome === 'redeemed' && result.redeemedBenefit as used">
            <h3 class="sx-section-title">{{ 'scan.redeemedBenefit' | t }}</h3>
            <sx-benefit-card [benefit]="used" [branches]="branchChoices(result)"></sx-benefit-card>
          </section>

          <section class="sx-scan-section" *ngIf="membershipOf(result).length">
            <h3 class="sx-section-title">{{ 'content.membership' | t }}</h3>
            <sx-membership-content
              [benefits]="membershipOf(result)"
              [branches]="branchChoices(result)"
              [eligibleFirst]="true"
              [hint]="result.outcome === 'selectionRequired' ? ('scan.chooseHint' | t) : ''"
              [actionLabel]="canRegister && result.outcome === 'selectionRequired' && !isStale(result) ? ('scan.useBenefit' | t) : ''"
              [busy]="loading || redeeming"
              (use)="use(result, $event)"
            ></sx-membership-content>
          </section>

          <div class="sx-banner tone-info" *ngIf="isStale(result)">
            <sx-icon name="info"></sx-icon><span>{{ 'scan.staleBalances' | t }}</span>
          </div>

          <div class="sx-scan-body" *ngIf="result.card as card">
            <dl class="sx-kv is-grid">
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ card.cardNumber }}</code></dd></div>
              <div><dt>{{ 'subs.cardStatus' | t }}</dt><dd><sx-badge *ngIf="result.cardStatusKnown !== false" kind="card" [value]="card.status"></sx-badge><span *ngIf="result.cardStatusKnown === false">{{ 'scan.statusUnknown' | t }}</span></dd></div>
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ result.plan?.name | loc }}<sx-badge *ngIf="result.plan?.status === 'inactive'" kind="plan" value="inactive"></sx-badge></dd></div>
              <div *ngIf="!result.subscription && result.customer?.name"><dt>{{ 'common.customer' | t }}</dt><dd>{{ result.customer?.name }}</dd></div>
              <div *ngIf="!result.subscription && result.customer?.phone"><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ result.customer?.phone }}</span></dd></div>
              <div *ngIf="result.endsAt && !result.subscription?.endDate"><dt>{{ 'subs.end' | t }}</dt><dd>{{ result.endsAt | sdate }}</dd></div>
              <div *ngIf="result.remainingDays != null && !result.subscription"><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: result.remainingDays } }}</dd></div>
              <div>
                <dt>{{ 'scan.renewal' | t }}</dt>
                <dd *ngIf="result.canRenew === true">{{ 'scan.canRenew' | t }}</dd>
                <dd *ngIf="result.canRenew === false">{{ result.renewalUnavailableReason || ('scan.cannotRenew' | t) }}</dd>
                <dd *ngIf="result.canRenew == null">{{ 'scan.renewalUnknown' | t }}</dd>
              </div>
              <div *ngIf="session.isAdmin"><dt>{{ 'common.merchant' | t }}</dt><dd>{{ card.merchant | loc }}</dd></div>
              <ng-container *ngIf="result.subscription as sub">
                <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ sub.customerName || result.customer?.name || '—' }}</dd></div>
                <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ sub.phone || result.customer?.phone || '—' }}</span></dd></div>
                <div><dt>{{ 'subs.subStatus' | t }}</dt><dd><sx-badge kind="subscription" [value]="sub.status"></sx-badge></dd></div>
                <div><dt>{{ 'subs.start' | t }}</dt><dd>{{ sub.startDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ sub.endDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ sub.remainingDays === null ? '—' : ('common.days' | t: { n: sub.remainingDays }) }}</dd></div>
                <div *ngIf="sub.renewalUnavailableReason"><dt>{{ 'renew.eligibility' | t }}</dt><dd>{{ sub.renewalUnavailableReason }}</dd></div>
              </ng-container>
              <ng-container *ngIf="!result.subscription && result.plan as plan">
                <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: plan.durationDays } }}</dd></div>
              </ng-container>
            </dl>
            <sx-plan-content *ngIf="!result.subscription && !membershipOf(result).length && result.plan as plan" [plan]="plan" [branches]="branchChoices(result)"></sx-plan-content>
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
  private redeemTarget = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly ops: SubOpsService,
    private readonly dialog: DialogService,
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

  get noAssignedBranch(): boolean {
    return this.session.isCashier && !(this.session.profile?.branches.length);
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

  selectBranch(value: string): void {
    this.pickedBranch = value;
    this.branchError = '';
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
    if (this.noAssignedBranch) {
      this.branchError = this.i18n.t('cashier.noBranchOps');
      return;
    }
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
        rows.forEach((row) => this.attachPlan(row));
      },
      error: (error: unknown) => {
        this.results = [];
        this.error = asApiError(error);
        this.loading = false;
      },
    });
  }

  branchChoices(result: ScanResult): { id: string; name: Loc }[] {
    const merchantId = result.card?.merchantId || result.subscription?.merchantId || result.plan?.merchantId || '';
    return this.lookups.branchesOf(merchantId).map((branch) => ({ id: branch.id, name: branch.name }));
  }

  /** Unassigned scans have no membership snapshot, so the plan payload supplies the sale content. */
  private attachPlan(result: ScanResult): void {
    if (result.subscription || (result.plan?.benefits.length && result.plan.offers?.length) || !result.card?.cardNumber) {
      return;
    }
    const apply = (planId: string) => {
      if (!planId) return;
      this.api.plan(planId).subscribe({
        next: (plan) => {
          if (this.results.includes(result)) result.plan = plan;
        },
        error: () => undefined,
      });
    };
    if (result.plan?.id) {
      apply(result.plan.id);
      return;
    }
    this.api.inspect(result.card.cardNumber).subscribe({
      next: (rows) => apply(rows[0]?.plan?.id || ''),
      error: () => undefined,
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

  guaranteedOf(result: ScanResult): PeriodBenefit[] {
    return result.guaranteedBenefits?.length ? result.guaranteedBenefits : result.benefits.filter((item) => !item.offerId || item.offerId === '0');
  }

  offersOf(result: ScanResult): PeriodBenefit[] {
    return result.dynamicOffers?.length ? result.dynamicOffers : result.benefits.filter((item) => !!item.offerId && item.offerId !== '0');
  }

  membershipOf(result: ScanResult): PeriodBenefit[] {
    return [...this.guaranteedOf(result), ...this.offersOf(result)];
  }

  grouped(items: PeriodBenefit[]): { label: string; items: PeriodBenefit[] }[] {
    const groups = new Map<string, PeriodBenefit[]>();
    items.forEach((item) => {
      const label = item.categoryName ? this.i18n.loc(item.categoryName) : this.i18n.t('scan.uncategorized');
      const list = groups.get(label) ?? [];
      list.push(item);
      groups.set(label, list);
    });
    return [...groups.entries()].map(([label, rows]) => ({ label, items: rows }));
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

  /** Explicit selection, then confirmation. Scan itself never redeems. */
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
    this.redeemTarget = target;
    void this.confirmRedeem(result, benefit, card.cardNumber, branchId);
  }

  private async confirmRedeem(result: ScanResult, benefit: PeriodBenefit, cardNumber: string, branchId: string): Promise<void> {
    this.redeeming = true;
    const done = await this.dialog.confirm({
      title: this.i18n.t('ops.redeem.title'),
      message: this.i18n.t('ops.redeem.msg'),
      details: [
        { label: this.i18n.t('common.customer'), value: result.subscription?.customerName || result.customer?.name || '—' },
        { label: this.i18n.t('common.card'), value: cardNumber },
        { label: this.i18n.t('benefit.one'), value: this.i18n.loc(benefit.name) },
      ],
      reason: 'none',
      confirmLabel: this.i18n.t('ops.redeem.confirm'),
      run: () => {
        const identity = `redeem:${cardNumber}:${benefitKey(benefit)}:${branchId}`;
        if (unresolvedConflict(`redeem:${cardNumber}:${benefitKey(benefit)}:`, identity)) {
          return throwError(() => new ApiError('CONFLICT', this.i18n.t('ops.unresolvedConflict'), 409));
        }
        const idempotencyKey = attemptKey(identity);
        return this.api.redeem({
          code: cardNumber,
          periodBenefitId: benefit.periodBenefitId,
          offerId: benefit.offerId,
          offerVersionId: benefit.offerVersionId,
          sourceType: benefit.sourceType,
          branchId,
          idempotencyKey,
        }).pipe(
          tap(() => clearAttempt(identity)),
          catchError((error: unknown) => {
            if (isUnresolvedFailure(error)) {
              markUnresolved(identity);
            }
            return throwError(() => error);
          }),
        );
      },
    });
    this.redeeming = false;
    if (!done) {
      return;
    }
    this.redeemTarget = '';
    this.toast.success(done.message || this.i18n.t(done.replayed ? 'toast.redeemReplayed' : 'toast.redeemed'));
    this.refresh(result, cardNumber);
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
