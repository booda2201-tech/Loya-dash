import { Component, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { newIdempotencyKey } from '../../core/idempotency';
import { SubLookupsService } from '../../core/lookups.service';
import { ActivationQuote, ActivationResult, CustomerLookup } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { FinderComponent } from '../../ui/finder.component';

type Step = 1 | 2 | 3 | 4;

@Component({
  selector: 'sx-activate-page',
  template: `
    <div class="sx-page is-narrow">
      <sx-head [title]="'activate.title' | t" [subtitle]="'activate.subtitle' | t"></sx-head>

      <ol class="sx-steps" aria-label="steps">
        <li *ngFor="let label of stepLabels; let i = index" [class.is-current]="step === i + 1" [class.is-done]="step > i + 1">
          <span>{{ step > i + 1 ? '✓' : i + 1 }}</span>{{ label | t }}
        </li>
      </ol>

      <!-- 1 · Card -->
      <ng-container *ngIf="step === 1">
        <sx-finder #finder [busy]="validating" [label]="'activate.cardLabel' | t" [submitLabel]="'activate.validate' | t" (search)="validate($event)"></sx-finder>
        <div *ngIf="validating" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>
        <sx-state *ngIf="cardError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="validate(cardNumber)"></sx-state>

        <article class="card sx-panel" *ngIf="quote as q">
          <div class="sx-panel-head"><h2>{{ 'activate.planDetails' | t }}</h2><sx-badge kind="card" [value]="q.card.status"></sx-badge></div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ q.card.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.merchant' | t }}</dt><dd>{{ q.card.merchant | loc }}</dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ q.plan.name | loc }}</dd></div>
            <div><dt>{{ 'common.price' | t }}</dt><dd class="sx-big">{{ q.price | money }}</dd></div>
            <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: q.durationDays } }}</dd></div>
            <div><dt>{{ 'plans.dailyBenefit' | t }}</dt><dd>{{ q.plan.dailyBenefit | loc }}</dd></div>
            <div><dt>{{ 'activate.starts' | t }}</dt><dd>{{ q.startDate | sdate }}</dd></div>
            <div><dt>{{ 'activate.ends' | t }}</dt><dd>{{ q.endDate | sdate }}</dd></div>
          </dl>
          <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'activate.readonly' | t }}</span></div>
          <div class="sx-field" *ngIf="session.isAdmin">
            <label>{{ 'common.branch' | t }} *</label>
            <app-pick [options]="branchOptions" [(ngModel)]="branchId" name="branch" [placeholder]="'common.choose' | t"></app-pick>
          </div>
          <div class="sx-form-actions">
            <button type="button" class="btn" [disabled]="!branchChosen" (click)="step = 2">{{ 'common.next' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
          </div>
        </article>
      </ng-container>

      <!-- 2 · Customer -->
      <ng-container *ngIf="step === 2">
        <article class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'activate.customer' | t }}</h2></div>
          <form class="sx-form" (ngSubmit)="lookup()" novalidate>
            <div class="sx-field">
              <label for="a-phone">{{ 'activate.phone' | t }} *</label>
              <div class="sx-finder-row">
                <input id="a-phone" class="sx-input sx-input-xl" dir="ltr" name="phone" inputmode="tel" [(ngModel)]="phone" (ngModelChange)="onPhoneEdit()" [placeholder]="'lookup.placeholder' | t" autocomplete="off" [disabled]="looking" />
                <button type="submit" class="btn btn-ghost" [disabled]="looking || !phone.trim()"><i class="sx-spinner" *ngIf="looking"></i>{{ looking ? ('common.working' | t) : ('activate.find' | t) }}</button>
              </div>
              <small class="sx-error" *ngIf="phoneError">{{ phoneError }}</small>
            </div>
          </form>

          <sx-state *ngIf="lookupResult?.conflict" [compact]="true" code="CONFLICTING_PHONE" [message]="lookupResult?.message || ''"></sx-state>

          <div class="sx-banner tone-ok" *ngIf="lookupResult?.found && lookupResult?.customer as c">
            <sx-icon name="checkCircle"></sx-icon>
            <span>{{ 'activate.existing' | t }}: <b>{{ c.name }}</b> · <span dir="ltr">{{ c.phone }}</span></span>
          </div>

          <div class="sx-field" *ngIf="lookupResult && !lookupResult.found && !lookupResult.conflict">
            <div class="sx-banner tone-info"><sx-icon name="info"></sx-icon><span>{{ 'activate.newCustomer' | t }}</span></div>
            <label for="a-name">{{ 'activate.name' | t }} *</label>
            <input id="a-name" class="sx-input" name="name" [(ngModel)]="customerName" autocomplete="off" />
            <small class="sx-error" *ngIf="nameError">{{ nameError }}</small>
          </div>

          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" (click)="step = 1">{{ 'common.back' | t }}</button>
            <button type="button" class="btn" [disabled]="!canContinue" (click)="toConfirm()">{{ 'common.next' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
          </div>
        </article>
      </ng-container>

      <!-- 3 · Confirm -->
      <ng-container *ngIf="step === 3 && quote as q">
        <article class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'activate.confirm' | t }}</h2></div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ q.card.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ q.plan.name | loc }}</dd></div>
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ lookupResult?.customer?.name || customerName }}<span class="sx-tag" *ngIf="!lookupResult?.found">{{ 'activate.newTag' | t }}</span></dd></div>
            <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ phone }}</span></dd></div>
            <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ branchName }}</dd></div>
            <div><dt>{{ 'activate.period' | t }}</dt><dd>{{ q.startDate | sdate }} → {{ q.endDate | sdate }}</dd></div>
          </dl>
          <div class="sx-amount-due"><small>{{ 'activate.amountDue' | t }}</small><b>{{ q.price | money }}</b></div>
          <div class="sx-banner tone-warn"><sx-icon name="info"></sx-icon><span>{{ 'activate.collect' | t }}</span></div>
          <div class="sx-banner tone-bad" *ngIf="submitError as err" role="alert">
            <sx-icon name="xCircle"></sx-icon><span>{{ err.message || ('error.generic' | t) }}</span>
          </div>
          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" (click)="step = 2" [disabled]="submitting">{{ 'common.back' | t }}</button>
            <button type="button" class="btn" (click)="submit()" [disabled]="submitting">
              <i class="sx-spinner" *ngIf="submitting"></i>{{ submitting ? ('common.working' | t) : (submitError ? ('common.retry' | t) : ('activate.confirmBtn' | t)) }}
            </button>
          </div>
        </article>
      </ng-container>

      <!-- 4 · Result -->
      <ng-container *ngIf="step === 4 && result as r">
        <article class="card sx-panel sx-success">
          <sx-state code="SUCCESS" [message]="r.message"></sx-state>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ r.subscription.customerName }}</dd></div>
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ r.subscription.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ r.subscription.plan | loc }}</dd></div>
            <div><dt>{{ 'activate.period' | t }}</dt><dd>{{ r.subscription.startDate | sdate }} → {{ r.subscription.endDate | sdate }}</dd></div>
            <div><dt>{{ 'common.reference' | t }}</dt><dd><code class="sx-code">{{ r.payment.reference }}</code></dd></div>
            <div><dt>{{ 'common.amount' | t }}</dt><dd>{{ r.payment.amount | money }}</dd></div>
          </dl>
          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" *ngIf="session.isAdmin" [routerLink]="['/subscriptions/subscriptions', r.subscription.id]">{{ 'cards.openSubscription' | t }}</button>
            <button type="button" class="btn" (click)="reset()"><sx-icon name="activate"></sx-icon>{{ 'activate.another' | t }}</button>
          </div>
        </article>
      </ng-container>
    </div>
  `,
})
export class ActivatePageComponent implements OnInit {
  @ViewChild('finder') private finder?: FinderComponent;

  readonly stepLabels = ['activate.step1', 'activate.step2', 'activate.step3', 'activate.step4'];
  step: Step = 1;

  cardNumber = '';
  validating = false;
  quote: ActivationQuote | null = null;
  cardError: ApiError | null = null;
  branchId = '';
  branchOptions: PickOption[] = [];

  phone = '';
  customerName = '';
  looking = false;
  phoneError = '';
  nameError = '';
  lookupResult: CustomerLookup | null = null;

  submitting = false;
  submitError: ApiError | null = null;
  result: ActivationResult | null = null;
  /** One key per deliberate activation attempt; reused when the same attempt is retried. */
  private key = newIdempotencyKey();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    private readonly ops: SubOpsService,
    private readonly toast: ToastService,
    private readonly scope: SubScopeService,
    private readonly lookups: SubLookupsService,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  get branchChosen(): boolean {
    return this.session.isCashier ? this.scope.branchId !== 'all' : !!this.branchId;
  }

  get branchName(): string {
    const id = this.session.isCashier ? this.scope.branchId : this.branchId;
    return this.i18n.loc(this.lookups.data.branches.find((item) => item.id === id)?.name);
  }

  get canContinue(): boolean {
    if (!this.lookupResult || this.lookupResult.conflict) {
      return false;
    }
    return this.lookupResult.found || this.customerName.trim().length >= 2;
  }

  ngOnInit(): void {
    this.lookups.load().subscribe();
    const card = this.route.snapshot.queryParamMap.get('card');
    if (card) {
      setTimeout(() => {
        if (this.finder) {
          this.finder.value = card;
        }
        this.validate(card);
      });
    }
  }

  validate(number: string): void {
    this.cardNumber = number;
    this.validating = true;
    this.cardError = null;
    this.quote = null;
    this.api.activationQuote(number).subscribe({
      next: (quote) => {
        this.quote = quote;
        this.validating = false;
        this.branchOptions = this.lookups.branchOptions(quote.card.merchantId, false).filter((option) => !!option.value);
        if (this.session.isAdmin) {
          this.branchId = '';
        }
      },
      error: (error: unknown) => {
        this.validating = false;
        this.cardError = asApiError(error);
      },
    });
  }

  onPhoneEdit(): void {
    this.lookupResult = null;
    this.phoneError = '';
    this.customerName = '';
  }

  lookup(): void {
    if (this.looking) {
      return;
    }
    this.phoneError = '';
    this.looking = true;
    this.api.lookupCustomer(this.phone).subscribe({
      next: (result) => {
        this.looking = false;
        this.lookupResult = result;
      },
      error: (error: unknown) => {
        this.looking = false;
        this.lookupResult = null;
        this.phoneError = asApiError(error).message;
      },
    });
  }

  toConfirm(): void {
    if (!this.lookupResult?.found && this.customerName.trim().length < 2) {
      this.nameError = this.i18n.t('validation.required');
      return;
    }
    this.nameError = '';
    this.submitError = null;
    this.step = 3;
  }

  submit(): void {
    if (this.submitting || !this.quote) {
      return;
    }
    const phone = this.phone.trim();
    this.submitting = true;
    this.submitError = null;
    this.api
      .activate({
        idempotencyKey: this.key,
        cardNumber: this.quote.card.cardNumber,
        phone,
        customerName: this.lookupResult?.found ? null : this.customerName.trim(),
        branchId: this.session.isCashier ? this.scope.branchId : this.branchId,
      })
      .subscribe({
        next: (result) => {
          // Only a success response completes the activation.
          this.submitting = false;
          this.result = result;
          this.step = 4;
          this.toast.success(result.message || this.i18n.t('toast.activated'));
          void this.ops.revealPassword(result.tempPassword);
        },
        error: (error: unknown) => {
          this.submitting = false;
          const failure = asApiError(error);
          if (failure.code === 'INVALID_PHONE' || failure.code === 'CONFLICTING_PHONE') {
            this.phoneError = failure.message;
            this.step = 2;
            return;
          }
          this.submitError = failure;
        },
      });
  }

  reset(): void {
    this.step = 1;
    this.quote = null;
    this.cardNumber = '';
    this.phone = '';
    this.customerName = '';
    this.lookupResult = null;
    this.result = null;
    this.submitError = null;
    this.branchId = '';
    // A new customer is a new operation, so it gets a new key.
    this.key = newIdempotencyKey();
    setTimeout(() => this.finder?.reset());
  }
}
