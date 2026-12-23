import { Component, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { attemptKey, clearAttempt, isUnresolvedFailure, markUnresolved, unresolvedConflict } from '../../core/attempt-key';
import { SubLookupsService } from '../../core/lookups.service';
import { ActivationQuote, ActivationResult, AssignmentMode, CustomerLookup, Payment } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { FinderComponent } from '../../ui/finder.component';

type Step = 1 | 2 | 3;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d{10,15}$/;

@Component({
  selector: 'sx-activate-page',
  styles: [`
    tr.is-selected td { background: color-mix(in srgb, var(--primary) 12%, transparent); }
    .sx-applicants { display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1.25rem; }
    .sx-alloc { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
    .sx-alloc-btn {
      display: flex; flex-direction: column; align-items: flex-start; gap: 0.35rem;
      min-height: 6.4rem; padding: 1rem 1.05rem; border: 1px solid var(--line); border-radius: 1.1rem;
      background: var(--surface); color: inherit; text-align: start; cursor: pointer;
    }
    .sx-alloc-btn b { font-size: 1rem; }
    .sx-alloc-btn small { color: var(--muted); line-height: 1.45; }
    .sx-alloc-btn.is-on { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 10%, var(--surface)); }
    .sx-alloc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .sx-activate-card { max-width: 22rem; margin-inline: auto; }
    .sx-activate-card .sx-pcard-stage { cursor: default; }
    @media (max-width: 640px) { .sx-alloc { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="sx-page is-narrow">
      <sx-head [title]="'activate.title' | t" [subtitle]="'activate.subtitle' | t"></sx-head>

      <ol class="sx-steps" aria-label="steps">
        <li *ngFor="let label of stepLabels; let i = index" [class.is-current]="step === i + 1" [class.is-done]="step > i + 1">
          <span>{{ step > i + 1 ? '✓' : i + 1 }}</span>{{ label | t }}
        </li>
      </ol>

      <!-- 1 · Customer -->
      <ng-container *ngIf="step === 1">
        <article class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'activate.customer' | t }}</h2></div>
          <div class="sx-banner tone-warn" *ngIf="session.isCashier && !session.profile?.branches?.length"><sx-icon name="info"></sx-icon><span>{{ 'cashier.noBranchOps' | t }}</span></div>
          <div class="sx-banner tone-warn" *ngIf="session.isCashier && session.profile?.branches?.length && !branchChosen"><sx-icon name="info"></sx-icon><span>{{ 'cashier.branchRequired' | t }}</span></div>
          <section class="sx-applicants" *ngIf="session.isCashier">
            <h3 class="sx-section-title">{{ 'activate.applicants' | t }}</h3>
            <p class="sx-hint">{{ 'activate.applicantsHint' | t }}</p>
            <a class="btn btn-ghost" routerLink="/subscriptions/pending">{{ 'activate.openPending' | t }}</a>
            <label class="sx-search">
              <sx-icon name="search"></sx-icon>
              <input type="search" [(ngModel)]="applicantPhone" name="applicantPhone" (ngModelChange)="loadApplicants()" [placeholder]="'pending.search' | t" />
            </label>
            <div *ngIf="applicantsLoading" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>
            <sx-state *ngIf="applicantsError as err" [compact]="true" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="loadApplicants()"></sx-state>
            <sx-state *ngIf="!applicantsLoading && !applicantsError && !applicants.length" [compact]="true" code="EMPTY"></sx-state>
            <div class="sx-inbox-grid sx-applicant-grid" *ngIf="applicants.length">
              <article *ngFor="let row of applicants" class="sx-ticket is-pick" [class.is-selected]="row.id === selectedApplicantId" tabindex="0" role="button" (click)="pickApplicant(row)" (keydown.enter)="pickApplicant(row)">
                <div class="sx-ticket-top">
                  <sx-ident [seed]="row.id" [name]="row.customerName || '—'" [sub]="applicantsHavePhone ? (row.phone || '') : ''"></sx-ident>
                  <span class="sx-ticket-amount sx-num">{{ row.amount | money }}</span>
                </div>
                <div class="sx-ticket-meta">
                  <span class="sx-chip"><sx-icon name="plans"></sx-icon>{{ row.plan | loc }}</span>
                  <span class="sx-chip is-time"><sx-icon name="calendar"></sx-icon>{{ row.date | sdate }}</span>
                  <span class="sx-chip is-ok" *ngIf="row.id === selectedApplicantId"><sx-icon name="check"></sx-icon>{{ 'common.selected' | t }}</span>
                </div>
              </article>
            </div>
          </section>
          <form class="sx-form" (ngSubmit)="toCard()" novalidate>
            <p class="sx-hint" *ngIf="selectedApplicant">{{ 'activate.applicantKnown' | t }}</p>
            <div class="sx-field" *ngIf="!selectedApplicant">
              <label for="a-phone">{{ 'activate.phone' | t }} *</label>
              <div class="sx-finder-row">
                <input id="a-phone" class="sx-input sx-input-xl" dir="ltr" name="phone" inputmode="tel" [(ngModel)]="phone" (ngModelChange)="onPhoneEdit()" (blur)="lookup()" [placeholder]="'lookup.placeholder' | t" autocomplete="off" />
                <span class="sx-lookup-state" *ngIf="looking"><i class="sx-spinner"></i>{{ 'activate.checking' | t }}</span>
              </div>
              <small class="sx-error" *ngIf="phoneError">{{ phoneError }}</small>
            </div>

            <sx-state *ngIf="lookupResult?.conflict" [compact]="true" code="CONFLICTING_PHONE" [message]="lookupResult?.message || ''"></sx-state>

            <div class="sx-banner tone-ok" *ngIf="lookupResult?.found">
              <sx-icon name="checkCircle"></sx-icon>
              <span>{{ 'activate.existing' | t }}</span>
            </div>
            <div class="sx-banner tone-info" *ngIf="lookupResult && !lookupResult.found && !lookupResult.conflict">
              <sx-icon name="info"></sx-icon><span>{{ 'activate.newCustomer' | t }}</span>
            </div>

            <div class="sx-form-grid" *ngIf="!selectedApplicant && ((lookupResult && !lookupResult.conflict) || (!lookupResult && customerName))">
              <div class="sx-field">
                <label for="a-name">{{ 'activate.name' | t }} *</label>
                <input id="a-name" class="sx-input" [class.sx-input-xl]="!!lookupResult?.found" name="name" [(ngModel)]="customerName" (ngModelChange)="onNameEdit()" autocomplete="name" [readonly]="!!lookupResult?.found" />
                <small class="sx-error" *ngIf="nameError">{{ nameError }}</small>
              </div>
              <div class="sx-field" *ngIf="!lookupResult?.found">
                <label for="a-email">{{ 'activate.email' | t }}</label>
                <input id="a-email" class="sx-input" type="email" dir="ltr" name="email" inputmode="email" [(ngModel)]="email" (ngModelChange)="emailError = ''" autocomplete="email" [placeholder]="'activate.emailHint' | t" />
                <small class="sx-error" *ngIf="emailError">{{ emailError }}</small>
              </div>
            </div>

            <div class="sx-form-actions">
              <button type="submit" class="btn" [disabled]="looking || lookupResult?.conflict">{{ 'common.next' | t }}<sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon></button>
            </div>
          </form>
        </article>
      </ng-container>

      <!-- 2 · Card and confirm -->
      <ng-container *ngIf="step === 2">
        <div class="sx-banner tone-ok">
          <sx-icon name="user"></sx-icon>
          <span>{{ 'activate.forCustomer' | t }}: <b>{{ customerLabel }}</b><ng-container *ngIf="phone.trim()"> · <span dir="ltr">{{ phone.trim() }}</span></ng-container></span>
        </div>

        <article class="card sx-panel">
          <div class="sx-panel-head"><h2>{{ 'activate.allocation' | t }}</h2></div>
          <div class="sx-alloc" role="group" [attr.aria-label]="'activate.allocation' | t">
            <button type="button" class="sx-alloc-btn" [class.is-on]="allocation === 'physical'" [disabled]="!allowsPhysical" (click)="setAllocation('physical')">
              <b>{{ 'activate.physical' | t }}</b>
              <small>{{ 'activate.physicalHint' | t }}</small>
            </button>
            <button type="button" class="sx-alloc-btn" [class.is-on]="allocation === 'digital'" [disabled]="!allowsDigital" (click)="setAllocation('digital')">
              <b>{{ 'activate.digital' | t }}</b>
              <small>{{ 'activate.digitalHint' | t }}</small>
            </button>
          </div>
          <p class="sx-hint" *ngIf="quote as q">{{ 'plans.assignment' | t }}: {{ ('plans.mode.' + q.plan.assignmentMode) | t }}</p>
          <p class="sx-hint" *ngIf="stockLabel">{{ 'activate.stock' | t }}: {{ stockLabel }}</p>
        </article>

        <sx-finder *ngIf="allocation === 'physical'" #finder [busy]="validating" [label]="'activate.cardLabel' | t" [submitLabel]="'activate.validate' | t" (search)="validate($event)"></sx-finder>
        <div class="sx-field" *ngIf="allocation === 'digital' && !selectedApplicant">
          <label>{{ 'common.plan' | t }} *</label>
          <app-pick [options]="planOptions" [(ngModel)]="planId" (ngModelChange)="choosePlan($event)" name="plan" [placeholder]="'common.choose' | t"></app-pick>
        </div>
        <div *ngIf="validating" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>
        <sx-state *ngIf="cardError as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="validate(cardNumber)"></sx-state>

        <article class="card sx-panel" *ngIf="quote as q">
          <div class="sx-panel-head">
            <h2>{{ 'activate.cardPreview' | t }}</h2>
            <sx-badge kind="card" [value]="q.card.status"></sx-badge>
          </div>
          <article class="sx-pcard sx-activate-card">
            <div class="sx-pcard-stage">
              <div class="sx-pcard-body">
                <div class="sx-pcard-face is-front">
                  <i class="sx-pcard-bar is-tl" aria-hidden="true"></i>
                  <i class="sx-pcard-bar is-br" aria-hidden="true"></i>
                  <img class="sx-pcard-ghost" src="assets/brand/loya-mark.png" alt="" aria-hidden="true" />
                  <img class="sx-pcard-logo" src="assets/brand/loya-logo.png" alt="Loya" />
                  <b class="sx-pcard-plan">{{ q.plan.name | loc }}</b>
                  <span class="sx-pcard-pill">{{ 'cards.membership' | t }}</span>
                  <p class="sx-pcard-issued">{{ 'cards.issuedBy' | t }} <b>{{ q.card.merchant | loc }}</b></p>
                  <code class="sx-pcard-num" dir="ltr">{{ q.card.cardNumber || ('activate.systemCard' | t) }}</code>
                  <span class="sx-pcard-glare" aria-hidden="true"></span>
                </div>
              </div>
            </div>
          </article>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.price' | t }}</dt><dd class="sx-big">{{ q.price | money }}</dd></div>
            <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: q.durationDays } }}</dd></div>
            <div *ngIf="q.startDate"><dt>{{ 'activate.starts' | t }}</dt><dd>{{ q.startDate | sdate }}</dd></div>
            <div *ngIf="q.endDate"><dt>{{ 'activate.ends' | t }}</dt><dd>{{ q.endDate | sdate }}</dd></div>
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ customerLabel }}</dd></div>
            <div><dt>{{ 'common.branch' | t }}</dt><dd>{{ branchName || '—' }}</dd></div>
          </dl>
          <div class="sx-form-actions">
            <button type="button" class="btn btn-ghost" (click)="detailsOpen = true">{{ 'activate.showDetails' | t }}</button>
          </div>
          <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'activate.readonly' | t }}</span></div>
          <div class="sx-field" *ngIf="!session.isCashier">
            <label>{{ 'common.branch' | t }} *</label>
            <app-pick [options]="branchOptions" [(ngModel)]="branchId" name="branch" [placeholder]="'common.choose' | t"></app-pick>
          </div>
          <div class="sx-amount-due"><small>{{ 'activate.amountDue' | t }}</small><b>{{ q.price | money }}</b></div>
          <div class="sx-banner tone-warn"><sx-icon name="info"></sx-icon><span>{{ 'activate.collect' | t }}</span></div>
          <div class="sx-banner tone-bad" *ngIf="submitError as err" role="alert">
            <sx-icon name="xCircle"></sx-icon><span>{{ err.message || ('error.generic' | t) }}</span>
          </div>
        </article>

        <div class="sx-form-actions">
          <button type="button" class="btn btn-ghost" (click)="step = 1" [disabled]="submitting">{{ 'common.back' | t }}</button>
          <button type="button" class="btn" [disabled]="!canConfirm || submitting" (click)="submit()">
            <i class="sx-spinner" *ngIf="submitting"></i>{{ submitting ? ('common.working' | t) : (submitError ? ('common.retry' | t) : ('activate.confirmBtn' | t)) }}
          </button>
        </div>
      </ng-container>

      <!-- 3 · Result -->
      <ng-container *ngIf="step === 3 && result as r">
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
            <button type="button" class="btn btn-ghost" *ngIf="session.isManager" [routerLink]="['/subscriptions/subscriptions', r.subscription.id]">{{ 'cards.openSubscription' | t }}</button>
            <button type="button" class="btn" (click)="reset()"><sx-icon name="activate"></sx-icon>{{ 'activate.another' | t }}</button>
          </div>
        </article>
      </ng-container>

      <sx-modal [open]="detailsOpen && !!quote" [title]="'activate.planDetails' | t" size="xl" (closed)="detailsOpen = false">
        <sx-plan-content *ngIf="quote as q" [plan]="q.plan" [branches]="branchChoices(q.plan.merchantId || q.card.merchantId)"></sx-plan-content>
        <div sx-footer><button type="button" class="btn" (click)="detailsOpen = false">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class ActivatePageComponent implements OnInit {
  @ViewChild('finder') private finder?: FinderComponent;

  readonly stepLabels = ['activate.step1', 'activate.step2', 'activate.step3'];
  step: Step = 1;

  allocation: 'physical' | 'digital' = 'physical';
  planId = '';
  planOptions: PickOption[] = [];
  cardNumber = '';
  validating = false;
  quote: ActivationQuote | null = null;
  planMode: AssignmentMode | null = null;
  cardError: ApiError | null = null;
  branchId = '';
  branchOptions: PickOption[] = [];
  detailsOpen = false;

  phone = '';
  customerName = '';
  email = '';
  looking = false;
  phoneError = '';
  nameError = '';
  emailError = '';
  lookupResult: CustomerLookup | null = null;
  private nameFromLookup = false;
  applicants: Payment[] = [];
  applicantsLoading = false;
  applicantsError: ApiError | null = null;
  applicantPhone = '';
  stockLabel = '';
  selectedApplicantId = '';
  selectedApplicant: Payment | null = null;

  get applicantsHavePhone(): boolean {
    return this.applicants.some((row) => !!row.phone);
  }
  private lookedUp = '';
  private lookupTimer?: ReturnType<typeof setTimeout>;
  private continueAfterLookup = false;

  submitting = false;
  submitError: ApiError | null = null;
  result: ActivationResult | null = null;
  /** Identity of the activation or confirmation currently on screen. The key itself lives in the attempt store. */
  private attemptId = '';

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
    return this.session.isCashier ? this.scope.branchId !== 'all' && !!this.session.profile?.branches.length : !!this.branchId;
  }

  get allowsPhysical(): boolean {
    return this.planMode !== 'digitalOnly';
  }

  get allowsDigital(): boolean {
    return this.planMode !== 'physicalOnly';
  }

  get canConfirm(): boolean {
    if (!this.quote || !this.branchChosen) {
      return false;
    }
    return this.allocation === 'digital' || !!this.quote.card.cardNumber;
  }

  get branchName(): string {
    const id = this.session.isCashier ? this.scope.branchId : this.branchId;
    return this.i18n.loc(this.lookups.data.branches.find((item) => item.id === id)?.name);
  }

  branchChoices(merchantId: string): { id: string; name: { ar: string; en: string } }[] {
    return this.lookups.branchesOf(merchantId).map((branch) => ({ id: branch.id, name: branch.name }));
  }

  get customerLabel(): string {
    return this.lookupResult?.found ? this.lookupResult.customer?.name ?? '' : this.customerName.trim();
  }

  ngOnInit(): void {
    this.lookups.load().subscribe(() => {
      const merchantId = this.session.isCashier ? this.scope.merchantId : 'all';
      this.planOptions = this.lookups.planOptions(merchantId === 'all' ? 'all' : merchantId, false);
    });
    // A card link (from the card list) is kept until the customer step is done.
    this.cardNumber = this.route.snapshot.queryParamMap.get('card') ?? '';
    if (this.session.isCashier) {
      this.loadApplicants();
    }
  }

  /** One server page of pending requests. Phone search is sent when the cashier typed a number. */
  loadApplicants(): void {
    this.applicantsLoading = true;
    this.applicantsError = null;
    this.api.pendingPayments({ page: 1, pageSize: 12, search: this.applicantPhone.trim() || undefined }).subscribe({
      next: (page) => {
        this.applicantsLoading = false;
        this.applicants = page.items;
      },
      error: (error: unknown) => {
        this.applicantsLoading = false;
        this.applicantsError = asApiError(error);
      },
    });
  }

  pickApplicant(row: Payment): void {
    if (this.selectedApplicantId === row.id) {
      this.selectedApplicant = null;
      this.selectedApplicantId = '';
      this.customerName = '';
      return;
    }
    this.selectedApplicant = row;
    this.selectedApplicantId = row.id;
    this.customerName = row.customerName;
    this.phone = row.phone || '';
    this.email = '';
    this.nameFromLookup = false;
    this.nameError = '';
    this.emailError = '';
    this.phoneError = '';
    this.lookupResult = null;
    this.lookedUp = '';
    this.quote = null;
  }

  toCard(): void {
    if (this.selectedApplicant) {
      this.allocation = 'digital';
      if (this.selectedApplicant.planId) {
        this.planId = this.selectedApplicant.planId;
        this.choosePlan(this.selectedApplicant.planId);
      }
      this.step = 2;
      return;
    }
    if (!this.phone.trim()) {
      this.phoneError = this.i18n.t('validation.required');
      return;
    }
    if (this.lookupResult?.conflict) {
      return;
    }
    if (!this.lookupResult) {
      this.continueAfterLookup = true;
      this.lookup();
      return;
    }
    const isNew = !this.lookupResult.found;
    this.nameError = isNew && this.customerName.trim().length < 2 ? this.i18n.t('validation.required') : '';
    this.emailError = isNew && this.email.trim() && !EMAIL.test(this.email.trim()) ? this.i18n.t('validation.email') : '';
    if (this.nameError || this.emailError) {
      return;
    }
    this.step = 2;
    setTimeout(() => {
      if (!this.finder || !this.cardNumber) {
        return;
      }
      this.finder.value = this.cardNumber;
      if (!this.quote && !this.validating) {
        this.validate(this.cardNumber);
      }
    });
  }

  setAllocation(mode: 'physical' | 'digital'): void {
    if (mode === 'physical' && !this.allowsPhysical) {
      return;
    }
    if (mode === 'digital' && !this.allowsDigital) {
      return;
    }
    this.allocation = mode;
    this.quote = null;
    this.cardError = null;
    this.stockLabel = '';
    this.submitError = null;
    this.detailsOpen = false;
    if (!this.selectedApplicant) {
      this.planMode = null;
    }
    if (mode === 'digital' && this.selectedApplicant?.planId) {
      this.planId = this.selectedApplicant.planId;
      this.choosePlan(this.planId);
      return;
    }
    this.planId = '';
  }

  private applyPlanMode(mode: string): void {
    if (mode === 'digitalOnly') this.allocation = 'digital';
    if (mode === 'physicalOnly') this.allocation = 'physical';
  }

  private loadStock(planId: string): void {
    this.stockLabel = '';
    this.api.inventory({ page: 1, pageSize: 1, planId }).subscribe({
      next: (rows) => {
        const row = rows.find((item) => item.planId === planId) ?? rows[0];
        this.stockLabel = row ? (row.availableCards == null ? '—' : this.i18n.num(row.availableCards)) : '—';
      },
      error: () => {
        this.stockLabel = '—';
      },
    });
  }

  choosePlan(planId: string): void {
    const plan = this.lookups.data.plans.find((item) => item.id === planId);
    if (!plan) {
      this.quote = null;
      return;
    }
    this.api.plan(plan.id).subscribe({
      next: (chosen) => {
        this.planMode = chosen.assignmentMode;
        this.applyPlanMode(chosen.assignmentMode);
        this.branchOptions = this.lookups.branchOptions(chosen.merchantId, false).filter((option) => !!option.value);
        this.loadStock(chosen.id);
        if (this.allocation === 'physical') {
          this.quote = null;
          return;
        }
        this.quote = {
          card: {
            id: '',
            cardNumber: '',
            merchantId: chosen.merchantId,
            merchant: chosen.merchant,
            plan: chosen.name,
            customerName: null,
            customerId: null,
            subscriptionId: null,
            status: 'unassigned',
            createdAt: '',
            activationDate: null,
            expirationDate: null,
            batchCode: '',
            assignment: 'digital',
            flags: {
              canActivate: false,
              canRenew: false,
              canRedeem: false,
              canSuspend: false,
              canResume: false,
              canTerminate: false,
              canBlockCard: false,
              canUnblockCard: false,
              canBlockAndSuspend: false,
              canReplaceCard: false,
            },
          },
          plan: chosen,
          price: chosen.price,
          durationDays: chosen.durationDays,
          startDate: '',
          endDate: '',
        };
      },
      error: (error: unknown) => {
        this.cardError = asApiError(error);
      },
    });
  }

  validate(number: string): void {
    this.cardNumber = number;
    this.validating = true;
    this.cardError = null;
    this.quote = null;
    this.api.activationQuote(number).subscribe({
      next: (quote) => {
        this.validating = false;
        if (quote.card.status && quote.card.status !== 'unassigned') {
          this.quote = null;
          this.cardError = new ApiError('CONFLICT', this.i18n.t('activate.cardNotEligible'));
          return;
        }
        if (this.selectedApplicant?.planId && quote.plan.id !== this.selectedApplicant.planId) {
          this.quote = null;
          this.cardError = new ApiError('VALIDATION', this.i18n.t('activate.cardPlanMismatch'));
          return;
        }
        this.planMode = quote.plan.assignmentMode;
        if (quote.plan.assignmentMode === 'digitalOnly') {
          this.quote = null;
          this.cardError = new ApiError('VALIDATION', this.i18n.t('activate.modeBlocked'));
          return;
        }
        this.quote = quote;
        this.applyPlanMode(quote.plan.assignmentMode);
        this.loadStock(quote.plan.id);
        this.branchOptions = this.lookups.branchOptions(quote.card.merchantId, false).filter((option) => !!option.value);
        if (!this.session.isCashier) {
          const scoped = this.scope.branchId;
          this.branchId = this.branchOptions.some((option) => option.value === scoped) ? scoped : '';
        }
      },
      error: (error: unknown) => {
        this.validating = false;
        this.cardError = asApiError(error);
      },
    });
  }

  /** A name typed for a new customer stays. A name filled from a lookup is cleared when the phone changes. */
  onPhoneEdit(): void {
    this.lookupResult = null;
    this.lookedUp = '';
    this.phoneError = '';
    this.continueAfterLookup = false;
    if (this.nameFromLookup) {
      this.customerName = '';
      this.nameFromLookup = false;
    }
    clearTimeout(this.lookupTimer);
    if (PHONE.test(this.cleanPhone)) {
      this.lookupTimer = setTimeout(() => this.lookup(), 600);
    }
  }

  onNameEdit(): void {
    this.nameError = '';
    this.nameFromLookup = false;
  }

  private get cleanPhone(): string {
    return this.phone.replace(/[\s-]/g, '');
  }

  /** Read-only check of the phone number; never creates or changes a customer. */
  lookup(): void {
    clearTimeout(this.lookupTimer);
    const phone = this.cleanPhone;
    if (this.looking || !phone || phone === this.lookedUp) {
      return;
    }
    this.phoneError = '';
    this.looking = true;
    this.api.lookupCustomer(this.phone.trim()).subscribe({
      next: (result) => {
        this.looking = false;
        if (phone !== this.cleanPhone) {
          return;
        }
        this.lookedUp = phone;
        this.lookupResult = result;
        if (result.found && result.customer?.name) {
          this.customerName = result.customer.name;
          this.nameFromLookup = true;
        } else if (this.nameFromLookup) {
          this.customerName = '';
          this.nameFromLookup = false;
        }
        if (this.continueAfterLookup) {
          this.continueAfterLookup = false;
          this.toCard();
        }
      },
      error: (error: unknown) => {
        this.looking = false;
        this.continueAfterLookup = false;
        this.lookupResult = null;
        this.phoneError = asApiError(error).message;
      },
    });
  }

  submit(): void {
    if (this.submitting || !this.canConfirm || !this.quote) {
      return;
    }
    const phone = this.phone.trim();
    const customerName = this.customerLabel.trim();
    if (!this.selectedApplicant && !customerName) {
      this.submitError = new ApiError('VALIDATION', this.i18n.t('validation.required'), 400);
      return;
    }
    const assignment = this.allocation === 'digital' ? 'Digital' : 'Physical';
    const cardCode = this.allocation === 'digital' ? '' : this.quote.card.cardNumber;
    const identity = this.selectedApplicant
      ? `confirm:${this.selectedApplicant.id}:${assignment}:${cardCode}`
      : `activate:${this.phone.trim()}:${this.quote.plan.id}:${assignment}:${cardCode}`;
    const prefix = this.selectedApplicant ? `confirm:${this.selectedApplicant.id}:` : `activate:${this.phone.trim()}:${this.quote.plan.id}:`;
    if (unresolvedConflict(prefix, identity)) {
      this.submitError = new ApiError('CONFLICT', this.i18n.t('ops.unresolvedConflict'), 409);
      return;
    }
    this.attemptId = identity;
    const key = attemptKey(identity);
    this.submitting = true;
    this.submitError = null;
    if (this.selectedApplicant) {
      const applicant = this.selectedApplicant;
      const quote = this.quote;
      this.api
        .confirmPayment(applicant.id, {
          idempotencyKey: key,
          assignment: this.allocation === 'digital' ? 'Digital' : 'Physical',
          cardCode: this.allocation === 'digital' ? undefined : this.quote.card.cardNumber,
          branchId: this.session.isCashier ? this.scope.branchId : this.branchId,
        })
        .subscribe({
          next: (result) => {
            clearAttempt(identity);
            this.submitting = false;
            this.result = {
              message: result.message || this.i18n.t('toast.paymentConfirmed'),
              newCustomer: false,
              subscription: {
                id: applicant.id,
                customerId: '',
                customerName: applicant.customerName,
                phone: applicant.phone || '',
                merchantId: quote.card.merchantId,
                merchant: quote.card.merchant,
                planId: quote.plan.id,
                plan: quote.plan.name,
                planStatus: 'active',
                cardNumber: this.allocation === 'physical' ? quote.card.cardNumber : '',
                cardStatus: 'active',
                startDate: '',
                endDate: '',
                remainingDays: 0,
                paidAmount: quote.price,
                status: 'active',
                flags: quote.card.flags,
              },
              payment: { ...applicant, amount: quote.price },
            };
            this.step = 3;
            this.toast.success(result.message || this.i18n.t('toast.paymentConfirmed'));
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
      return;
    }
    this.api
      .activate({
        idempotencyKey: key,
        cardNumber: this.allocation === 'digital' ? '' : this.quote.card.cardNumber,
        subscriptionPlanId: this.quote.plan.id,
        assignment: this.allocation === 'digital' ? 'Digital' : 'Physical',
        phone,
        customerName,
        email: this.lookupResult?.found ? null : this.email.trim() || null,
        branchId: this.session.isCashier ? this.scope.branchId : this.branchId,
      })
      .subscribe({
          next: (result) => {
          // Only a success response completes the activation.
          clearAttempt(identity);
          this.submitting = false;
          this.result = result;
          this.step = 3;
          this.toast.success(result.message || this.i18n.t('toast.activated'));
          void this.ops.revealPassword(result.tempPassword);
        },
        error: (error: unknown) => {
          this.submitting = false;
          const failure = asApiError(error);
          if (failure.code === 'INVALID_EMAIL') {
            this.emailError = failure.message;
            this.step = 1;
            return;
          }
          if (failure.code === 'INVALID_PHONE' || failure.code === 'CONFLICTING_PHONE') {
            this.phoneError = failure.message;
            this.step = 1;
            return;
          }
          if (isUnresolvedFailure(failure)) {
            markUnresolved(identity);
            this.submitError = new ApiError(failure.code, `${failure.message} ${this.i18n.t('ops.unresolved')}`, failure.status);
            return;
          }
          this.submitError = failure;
        },
      });
  }

  reset(): void {
    this.step = 1;
    this.quote = null;
    this.planMode = null;
    this.cardNumber = '';
    this.phone = '';
    this.customerName = '';
    this.nameFromLookup = false;
    this.selectedApplicant = null;
    this.selectedApplicantId = '';
    this.email = '';
    this.emailError = '';
    this.lookupResult = null;
    this.lookedUp = '';
    this.phoneError = '';
    this.nameError = '';
    this.continueAfterLookup = false;
    this.detailsOpen = false;
    clearTimeout(this.lookupTimer);
    this.result = null;
    this.submitError = null;
    this.branchId = '';
    this.cardError = null;
    this.attemptId = '';
    this.allocation = 'physical';
    this.planId = '';
  }
}
