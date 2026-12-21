import { Component, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { attemptKey, clearAttempt, isUnresolvedFailure, markUnresolved } from '../../core/attempt-key';
import { SubLookupsService } from '../../core/lookups.service';
import { RenewalQuote, RenewalResult, ScanResult, SubscriptionRow } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { FinderComponent } from '../../ui/finder.component';

type Step = 1 | 2 | 3;

@Component({
  selector: 'sx-renew-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'renew.title' | t" [subtitle]="'renew.subtitle' | t"></sx-head>

      <ol class="sx-steps" aria-label="steps">
        <li *ngFor="let label of stepLabels; let i = index" [class.is-current]="step === i + 1" [class.is-done]="step > i + 1">
          <span>{{ step > i + 1 ? '✓' : i + 1 }}</span>{{ label | t }}
        </li>
      </ol>

      <!-- 1 · Search by card or phone. Ended subscriptions are paged, not dumped. -->
      <ng-container *ngIf="step === 1">
        <div class="sx-banner tone-warn" *ngIf="session.isCashier && !session.profile?.branches?.length"><sx-icon name="info"></sx-icon><span>{{ 'cashier.noBranchOps' | t }}</span></div>
        <div class="sx-banner tone-warn" *ngIf="session.isCashier && session.profile?.branches?.length && !branchChosen"><sx-icon name="info"></sx-icon><span>{{ 'cashier.branchRequired' | t }}</span></div>
        <p class="sx-hint">{{ 'renew.endedHint' | t }}</p>
        <sx-state *ngIf="endedLoading" [compact]="true" code="EMPTY" [message]="'common.loading' | t"></sx-state>
        <sx-state *ngIf="endedError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="loadEnded()"></sx-state>
        <div class="sx-cardlist" *ngIf="ended.length">
          <button type="button" class="sx-cardrow" *ngFor="let row of ended" (click)="choose(row)" [disabled]="loadingQuote">
            <span>{{ row.customerName || '—' }}</span>
            <span>{{ row.plan | loc }}</span>
            <sx-badge kind="subscription" [value]="row.status"></sx-badge>
            <small>{{ 'subs.end' | t }}: {{ row.endDate | sdate }}</small>
            <small *ngIf="!row.flags.canRenew">{{ row.renewalUnavailableReason || ('renew.cannot' | t) }}</small>
            <sx-icon name="chevronEnd"></sx-icon>
          </button>
        </div>
        <div class="sx-form-actions" *ngIf="endedTotal > ended.length">
          <button type="button" class="btn btn-ghost" [disabled]="endedLoading" (click)="loadEnded(endedPage + 1)">{{ 'common.next' | t }}</button>
        </div>
        <sx-finder #finder [busy]="searching" [label]="'renew.findLabel' | t" [submitLabel]="'renew.find' | t" (search)="find($event)"></sx-finder>
        <div *ngIf="searching" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>
        <sx-state *ngIf="findError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="find(query)"></sx-state>
        <sx-state *ngIf="loadingQuote" [compact]="true" code="EMPTY" [message]="'common.loading' | t"></sx-state>

        <ng-container *ngIf="matches.length">
          <p class="sx-hint">{{ 'renew.choose' | t }}</p>
          <div class="sx-cardlist">
            <button type="button" class="sx-cardrow" *ngFor="let m of matches" (click)="choose(m)" [disabled]="loadingQuote">
              <code class="sx-code">{{ m.cardNumber }}</code>
              <span>{{ m.customerName }} · {{ m.plan | loc }}</span>
              <sx-badge kind="subscription" [value]="m.status"></sx-badge>
              <small>{{ 'subs.end' | t }}: {{ m.endDate | sdate }}</small>
              <sx-icon name="chevronEnd"></sx-icon>
            </button>
          </div>
        </ng-container>
      </ng-container>

      <!-- 2 · Review the renewal the Backend proposes -->
      <ng-container *ngIf="step === 2 && quote as q">
        <article class="card sx-panel">
          <div class="sx-panel-head">
            <h2>{{ 'renew.review' | t }}</h2>
            <sx-badge kind="subscription" [value]="q.subscription.status"></sx-badge>
          </div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ q.subscription.customerName }}</dd></div>
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ q.subscription.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ q.plan.name | loc }}<sx-badge *ngIf="q.plan.status === 'inactive'" kind="plan" value="inactive"></sx-badge></dd></div>
            <div><dt>{{ 'renew.currentEnd' | t }}</dt><dd>{{ q.subscription.endDate | sdate }}</dd></div>
            <div *ngIf="q.newStart"><dt>{{ 'renew.newStart' | t }}</dt><dd>{{ q.newStart | sdate }}</dd></div>
            <div *ngIf="q.newEnd"><dt>{{ 'renew.newEnd' | t }}</dt><dd>{{ q.newEnd | sdate }}</dd></div>
            <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ q.durationDays == null ? '—' : ('common.days' | t: { n: q.durationDays }) }}</dd></div>
            <div><dt>{{ 'common.price' | t }}</dt><dd class="sx-big">{{ q.price | money }}</dd></div>
            <div><dt>{{ 'renew.eligibility' | t }}</dt><dd>{{ q.canRenew ? ('scan.canRenew' | t) : (q.subscription.renewalUnavailableReason || ('renew.cannot' | t)) }}</dd></div>
          </dl>
          <h3 class="sx-section-title">{{ 'renew.newBenefits' | t }}</h3>
          <sx-plan-content [plan]="q.plan" [branches]="branchChoices(q.plan.merchantId || q.subscription.merchantId)"></sx-plan-content>
          <div class="sx-banner tone-info"><sx-icon name="calendar"></sx-icon><span>{{ 'renew.earlyNote' | t }}</span></div>
          <div class="sx-banner tone-info"><sx-icon name="card"></sx-icon><span>{{ 'renew.sameCard' | t }}</span></div>
          <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'activate.readonly' | t }}</span></div>
          <ul class="sx-messages" *ngIf="q.reasons.length">
            <li *ngFor="let m of q.reasons"><sx-icon name="info"></sx-icon><span>{{ m.message }}</span></li>
          </ul>
          <div class="sx-field" *ngIf="!session.isCashier && q.canRenew">
            <label>{{ 'common.branch' | t }} *</label>
            <app-pick [options]="branchOptions" [(ngModel)]="branchId" name="branch" [placeholder]="'common.choose' | t"></app-pick>
          </div>
          <div class="sx-amount-due"><small>{{ 'activate.amountDue' | t }}</small><b>{{ q.price | money }}</b></div>
          <div class="sx-banner tone-warn" *ngIf="q.canRenew"><sx-icon name="info"></sx-icon><span>{{ 'renew.collect' | t }}</span></div>
          <div class="sx-banner tone-bad" *ngIf="submitError as err" role="alert">
            <sx-icon name="xCircle"></sx-icon>
            <span>{{ err.message || ('error.generic' | t) }}<br /><small *ngIf="err.code === 'NETWORK' || err.code === 'UNKNOWN'">{{ 'renew.retrySafe' | t }}</small></span>
          </div>
          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" (click)="restart()" [disabled]="submitting">{{ 'common.back' | t }}</button>
            <button type="button" class="btn" [disabled]="!q.canRenew || !branchChosen || submitting" (click)="submit()">
              <i class="sx-spinner" *ngIf="submitting"></i>{{ submitting ? ('common.working' | t) : (submitError ? ('common.retry' | t) : ('renew.confirmBtn' | t)) }}
            </button>
          </div>
        </article>
      </ng-container>

      <!-- 3 · Result -->
      <ng-container *ngIf="step === 3 && result as r">
        <article class="card sx-panel sx-success">
          <sx-state code="SUCCESS" [message]="r.message"></sx-state>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ r.subscription.customerName }}</dd></div>
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ r.subscription.cardNumber }}</code></dd></div>
            <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ r.subscription.endDate | sdate }}</dd></div>
            <div><dt>{{ 'common.reference' | t }}</dt><dd><code class="sx-code">{{ r.payment.reference }}</code></dd></div>
            <div><dt>{{ 'common.amount' | t }}</dt><dd>{{ r.payment.amount | money }}</dd></div>
          </dl>
          <div class="sx-banner tone-info" *ngIf="r.replayed"><sx-icon name="info"></sx-icon><span>{{ 'renew.replayed' | t }}</span></div>
          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" *ngIf="session.isManager" [routerLink]="['/subscriptions/subscriptions', r.subscription.id]">{{ 'cards.openSubscription' | t }}</button>
            <button type="button" class="btn" (click)="restart()"><sx-icon name="renew"></sx-icon>{{ 'renew.another' | t }}</button>
          </div>
        </article>
      </ng-container>
    </div>
  `,
})
export class RenewPageComponent implements OnInit {
  @ViewChild('finder') private finder?: FinderComponent;

  readonly stepLabels = ['renew.step1', 'renew.step3', 'renew.step4'];
  step: Step = 1;

  ended: SubscriptionRow[] = [];
  endedLoading = false;
  endedError: ApiError | null = null;
  endedPage = 1;
  endedTotal = 0;

  query = '';
  searching = false;
  findError: ApiError | null = null;
  matches: SubscriptionRow[] = [];

  loadingQuote = false;
  quote: RenewalQuote | null = null;
  branchId = '';
  branchOptions: PickOption[] = [];

  submitting = false;
  submitError: ApiError | null = null;
  result: RenewalResult | null = null;
  /** Subscription id of the renewal on screen. The key stays in the attempt store across a failed retry. */
  private renewingId = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly toast: ToastService,
    private readonly scope: SubScopeService,
    private readonly lookups: SubLookupsService,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  get branchChosen(): boolean {
    return this.session.isCashier ? this.scope.branchId !== 'all' && !!this.session.profile?.branches.length : !!this.branchId;
  }

  get branchName(): string {
    const id = this.session.isCashier ? this.scope.branchId : this.branchId;
    return this.i18n.loc(this.lookups.data.branches.find((item) => item.id === id)?.name);
  }

  branchChoices(merchantId: string): { id: string; name: { ar: string; en: string } }[] {
    return this.lookups.branchesOf(merchantId).map((branch) => ({ id: branch.id, name: branch.name }));
  }

  ngOnInit(): void {
    this.lookups.load().subscribe();
    this.loadEnded();
    const id = this.route.snapshot.queryParamMap.get('subscription');
    if (id) {
      this.loadQuote(id);
    }
  }

  /** One page of expired memberships. Renewal stays closed unless the row says it can be renewed. */
  loadEnded(page = 1): void {
    this.endedLoading = true;
    this.endedError = null;
    this.endedPage = page;
    this.api.operatorSubscriptions({ page, pageSize: 12, status: 'expired' }).subscribe({
      next: (result) => {
        this.endedLoading = false;
        this.ended = page === 1 ? result.items : [...this.ended, ...result.items];
        this.endedTotal = result.total;
      },
      error: (error: unknown) => {
        this.endedLoading = false;
        this.endedError = asApiError(error);
      },
    });
  }

  find(query: string): void {
    this.query = query;
    this.searching = true;
    this.findError = null;
    this.matches = [];
    const compact = query.replace(/[\s-]/g, '');
    const phone = /^\+?\d{7,15}$/.test(compact);
    // Read-only lookup: a scan here could register a benefit.
    if (phone) {
      this.api.operatorSubscriptions({ page: 1, pageSize: 12, search: compact, status: 'expired' }).subscribe({
        next: (page) => this.showMatches(page.items),
        error: (error: unknown) => this.failFind(error),
      });
      return;
    }
    this.api.inspect(query).subscribe({
      next: (rows: ScanResult[]) => this.showMatches(rows.map((row) => row.subscription).filter((row): row is SubscriptionRow => !!row)),
      error: (error: unknown) => this.failFind(error),
    });
  }

  private showMatches(rows: SubscriptionRow[]): void {
    this.searching = false;
    this.matches = rows;
    if (!this.matches.length) {
      this.findError = new ApiError('NOT_FOUND', this.i18n.t('renew.noSubscription'));
    }
  }

  private failFind(error: unknown): void {
    this.searching = false;
    this.findError = asApiError(error);
  }

  choose(row: SubscriptionRow): void {
    this.loadQuote(row.id);
  }

  private loadQuote(subscriptionId: string): void {
    this.loadingQuote = true;
    this.findError = null;
    this.api.renewalQuote(subscriptionId).subscribe({
      next: (quote) => {
        this.loadingQuote = false;
        this.quote = quote;
        this.renewingId = quote.subscription.id;
        this.submitError = null;
        this.branchOptions = this.lookups.branchOptions(quote.subscription.merchantId, false).filter((option) => !!option.value);
        const scoped = this.scope.branchId;
        this.branchId = this.branchOptions.some((option) => option.value === scoped) ? scoped : '';
        this.step = 2;
      },
      error: (error: unknown) => {
        this.loadingQuote = false;
        this.findError = asApiError(error);
      },
    });
  }

  submit(): void {
    if (this.submitting || !this.quote || !this.quote.canRenew) {
      return;
    }
    const identity = `renew:${this.quote.subscription.id}`;
    const key = attemptKey(identity);
    this.submitting = true;
    this.submitError = null;
    this.api.renew(this.quote.subscription.id, this.session.isCashier ? this.scope.branchId : this.branchId, key).subscribe({
      next: (result) => {
        // Only a success response completes the renewal.
        clearAttempt(identity);
        this.submitting = false;
        this.result = result;
        this.step = 3;
        this.toast.success(result.message || this.i18n.t('toast.renewed'));
      },
      error: (error: unknown) => {
        this.submitting = false;
        const failure = asApiError(error);
        if (isUnresolvedFailure(failure)) {
          markUnresolved(identity);
          this.submitError = new ApiError(failure.code, `${failure.message} ${this.i18n.t('ops.unresolved')}`, failure.status);
          return;
        }
        this.submitError = failure;
      },
    });
  }

  restart(): void {
    this.step = 1;
    this.quote = null;
    this.result = null;
    this.matches = [];
    this.findError = null;
    this.submitError = null;
    this.branchId = '';
    this.renewingId = '';
    this.loadEnded(1);
    setTimeout(() => this.finder?.reset());
  }
}
