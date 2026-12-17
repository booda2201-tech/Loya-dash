import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { WEEK_BITS, dayChecked, toggleDay } from '../../core/benefits';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { BENEFIT_TYPES, BenefitType, Offer, OfferAudienceName, OfferInput, OfferStatusName, OfferVersionView, USAGE_LIMIT_TYPES, UsageLimitType } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';

interface OfferForm {
  id: string | null;
  status: OfferStatusName | null;
  merchantId: string;
  audience: OfferAudienceName;
  appliesToAllPlans: boolean;
  planIds: string[];
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  termsAr: string;
  termsEn: string;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  specialPrice: number | null;
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number;
  startTime: string | null;
  endTime: string | null;
  branchIds: string[];
}

@Component({
  selector: 'sx-offers-page',
  template: `
    <div class="sx-page page-pink">
      <sx-head [title]="'offers.title' | t" [subtitle]="'offers.subtitle' | t" icon="spark" [count]="list.total ? (list.total | snum) : ''">
        <button type="button" class="btn" (click)="open(null)"><sx-icon name="plus"></sx-icon>{{ 'offers.create' | t }}</button>
      </sx-head>
      <div class="sx-toolbar card"><div class="sx-filters">
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)"></app-pick></div>
      </div></div>
      <p class="sx-hint">{{ 'offers.versionNote' | t }}</p>
      <sx-state *ngIf="list.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="list.reload()"></sx-state>
      <sx-state *ngIf="list.empty" code="EMPTY"></sx-state>
      <div class="sx-table-card card" *ngIf="!list.error && list.items.length">
        <div class="sx-scroll">
          <table class="sx-table">
            <thead>
              <tr>
                <th>{{ 'common.name' | t }}</th>
                <th>{{ 'offers.status' | t }}</th>
                <th>{{ 'offers.audience' | t }}</th>
                <th>{{ 'benefit.limit' | t }}</th>
                <th>{{ 'offers.plans' | t }}</th>
                <th class="col-actions">{{ 'common.actions' | t }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let offer of list.items">
                <td><strong>{{ offer.name | loc }}</strong></td>
                <td>{{ ('offers.state.' + offer.status) | t }}</td>
                <td>{{ ('offers.audience.' + offer.audience) | t }}</td>
                <td>{{ offer.usageLimitType ? (('benefit.limitType.' + offer.usageLimitType) | t) : '—' }}</td>
                <td>{{ offer.appliesToAllPlans ? ('offers.allPlans' | t) : (offer.planIds.length | snum) }}</td>
                <td class="col-actions">
                  <button type="button" class="btn btn-ghost" (click)="open(offer)">{{ 'common.edit' | t }}</button>
                  <button type="button" class="btn btn-ghost" (click)="history(offer)">{{ 'offers.history' | t }}</button>
                  <button *ngIf="offer.status === 'draft'" type="button" class="btn" (click)="act(offer, 'publish')">{{ 'offers.publish' | t }}</button>
                  <button *ngIf="offer.status === 'published'" type="button" class="btn btn-ghost" (click)="act(offer, 'stop')">{{ 'offers.stop' | t }}</button>
                  <button *ngIf="offer.status === 'stopped'" type="button" class="btn" (click)="act(offer, 'reactivate')">{{ 'offers.reactivate' | t }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <sx-modal [open]="!!form" [title]="(form?.id ? 'offers.edit' : 'offers.create') | t" size="xl" [busy]="saving" (closed)="form = null">
        <form *ngIf="form as f" id="offer-form" class="sx-form" (ngSubmit)="save()" novalidate>
          <h3 class="sx-section-title">{{ 'forms.identity' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="f.nameAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="f.nameEn" /></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><input class="sx-input" dir="rtl" name="descAr" [(ngModel)]="f.descAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><input class="sx-input" dir="ltr" name="descEn" [(ngModel)]="f.descEn" /></div>
            <div class="sx-field"><label>{{ 'offers.termsAr' | t }}</label><input class="sx-input" dir="rtl" name="termsAr" [(ngModel)]="f.termsAr" /></div>
            <div class="sx-field"><label>{{ 'offers.termsEn' | t }}</label><input class="sx-input" dir="ltr" name="termsEn" [(ngModel)]="f.termsEn" /></div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.value' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'offers.audience' | t }}</label><app-pick [options]="audienceOptions" name="audience" [(ngModel)]="f.audience"></app-pick></div>
            <div class="sx-field"><label>{{ 'benefit.type' | t }}</label><app-pick [options]="typeOptions" name="type" [(ngModel)]="f.type"></app-pick></div>
            <div class="sx-field" *ngIf="f.type === 'percentageDiscount'"><label>{{ 'benefit.percentage' | t }}</label><input class="sx-input" type="number" name="pct" [(ngModel)]="f.percentage" /></div>
            <div class="sx-field" *ngIf="f.type === 'fixedDiscount'"><label>{{ 'benefit.fixedAmount' | t }}</label><input class="sx-input" type="number" name="fixed" [(ngModel)]="f.fixedAmount" /></div>
            <div class="sx-field" *ngIf="f.type === 'specialPrice'"><label>{{ 'benefit.specialPrice' | t }}</label><input class="sx-input" type="number" name="special" [(ngModel)]="f.specialPrice" /></div>
            <div class="sx-field"><label>{{ 'benefit.limitType' | t }}</label><app-pick [options]="limitOptions" name="limitType" [(ngModel)]="f.usageLimitType"></app-pick></div>
            <div class="sx-field" *ngIf="f.usageLimitType && f.usageLimitType !== 'unlimited'"><label>{{ 'benefit.usageLimit' | t }}</label><input class="sx-input" type="number" min="1" name="limit" [(ngModel)]="f.usageLimit" /></div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.availability' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.availableFrom' | t }}</label><input class="sx-input" type="date" name="from" [(ngModel)]="f.availableFrom" /></div>
            <div class="sx-field"><label>{{ 'benefit.availableUntil' | t }}</label><input class="sx-input" type="date" name="until" [(ngModel)]="f.availableUntil" /></div>
            <div class="sx-field"><label>{{ 'benefit.startTime' | t }}</label><input class="sx-input" type="time" name="start" [(ngModel)]="f.startTime" /></div>
            <div class="sx-field"><label>{{ 'benefit.endTime' | t }}</label><input class="sx-input" type="time" name="end" [(ngModel)]="f.endTime" /></div>
          </div>
          <label class="sx-check"><input type="checkbox" name="allPlans" [(ngModel)]="f.appliesToAllPlans" /><span>{{ 'offers.allPlans' | t }}</span></label>
          <div class="sx-checks" *ngIf="!f.appliesToAllPlans">
            <label class="sx-check" *ngFor="let plan of planChoices">
              <input type="checkbox" [checked]="f.planIds.includes(plan.value)" (change)="flipPlan(plan.value)" />
              <span>{{ plan.label }}</span>
            </label>
          </div>
          <p class="sx-hint">{{ 'benefit.branchesHint' | t }}</p>
          <div class="sx-checks">
            <label class="sx-check" *ngFor="let branch of branchChoices">
              <input type="checkbox" [checked]="f.branchIds.includes(branch.id)" (change)="flipBranch(branch.id)" />
              <span>{{ branch.label }}</span>
            </label>
          </div>
          <div class="sx-checks">
            <label class="sx-check" *ngFor="let day of days">
              <input type="checkbox" [checked]="hasDay(day.bit)" (change)="flipDay(day.bit)" />
              <span>{{ day.label }}</span>
            </label>
          </div>
          <p class="sx-hint" *ngIf="f.status && f.status !== 'draft'">{{ 'offers.savePublishes' | t }}</p>
          <div class="sx-banner tone-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="form = null">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="offer-form" class="btn" [disabled]="saving">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>

      <sx-modal [open]="historyOpen" [title]="'offers.history' | t" size="md" (closed)="historyOpen = false">
        <sx-state *ngIf="!versions.length" [compact]="true" code="EMPTY"></sx-state>
        <ul class="sx-messages" *ngIf="versions.length">
          <li *ngFor="let version of versions">
            <span>{{ 'offers.version' | t: { n: version.versionNumber } }} — {{ version.name | loc }}</span>
            <small *ngIf="version.publishedAt">{{ version.publishedAt | sdatetime }}</small>
            <sx-badge *ngIf="version.current" kind="plan" value="active"></sx-badge>
          </li>
        </ul>
        <div sx-footer><button type="button" class="btn" (click)="historyOpen = false">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class OffersPageComponent implements OnInit {
  readonly list: PagedList<Offer>;
  form: OfferForm | null = null;
  saving = false;
  saveError = '';
  historyOpen = false;
  versions: OfferVersionView[] = [];
  planOptions: PickOption[] = [];
  planChoices: PickOption[] = [];
  statusOptions: PickOption[] = [];
  audienceOptions: PickOption[] = [];
  typeOptions: PickOption[] = [];
  limitOptions: PickOption[] = [];
  branchChoices: { id: string; label: string }[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.offers(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'draft', label: t('offers.state.draft') },
      { value: 'published', label: t('offers.state.published') },
      { value: 'stopped', label: t('offers.state.stopped') },
    ];
    this.audienceOptions = (['currentAndFuture', 'futurePeriodsOnly'] as OfferAudienceName[]).map((value) => ({ value, label: t(`offers.audience.${value}`) }));
    this.typeOptions = BENEFIT_TYPES.map((value) => ({ value, label: t(`benefit.type.${value}`) }));
    this.limitOptions = USAGE_LIMIT_TYPES.map((value) => ({ value, label: t(`benefit.limitType.${value}`) }));
    this.lookups.load().subscribe(() => this.refreshChoices());
    this.list.start();
  }

  get days(): { bit: number; label: string }[] {
    return WEEK_BITS.map((bit, index) => ({ bit, label: this.i18n.t(`benefit.day.${index}`) }));
  }

  refreshChoices(): void {
    const merchantId = this.scope.merchantId;
    this.planOptions = this.lookups.planOptions(merchantId, true);
    this.planChoices = this.lookups.planOptions(merchantId, false);
    this.branchChoices = this.lookups.branchesOf(merchantId).map((branch) => ({ id: branch.id, label: this.i18n.loc(branch.name) }));
  }

  open(offer: Offer | null): void {
    this.refreshChoices();
    this.saveError = '';
    const merchantId = offer?.merchantId || (this.scope.merchantId !== 'all' ? this.scope.merchantId : '');
    this.form = {
      id: offer?.id ?? null,
      status: offer?.status ?? null,
      merchantId,
      audience: offer?.audience ?? 'currentAndFuture',
      appliesToAllPlans: offer?.appliesToAllPlans ?? true,
      planIds: [...(offer?.planIds ?? [])],
      nameAr: offer?.name.ar ?? '',
      nameEn: offer?.name.en ?? '',
      descAr: offer?.description.ar ?? '',
      descEn: offer?.description.en ?? '',
      termsAr: offer?.terms.ar ?? '',
      termsEn: offer?.terms.en ?? '',
      type: offer?.type ?? 'percentageDiscount',
      percentage: offer?.percentage ?? null,
      fixedAmount: offer?.fixedAmount ?? null,
      specialPrice: offer?.specialPrice ?? null,
      usageLimitType: offer ? offer.usageLimitType : 'unlimited',
      usageLimit: offer?.usageLimit ?? null,
      availableFrom: offer?.availableFrom ?? null,
      availableUntil: offer?.availableUntil ?? null,
      daysOfWeek: offer?.daysOfWeek ?? 127,
      startTime: offer?.startTime ?? null,
      endTime: offer?.endTime ?? null,
      branchIds: [...(offer?.branchIds ?? [])],
    };
  }

  hasDay(bit: number): boolean {
    return dayChecked(this.form?.daysOfWeek, bit);
  }

  flipDay(bit: number): void {
    if (this.form) this.form.daysOfWeek = toggleDay(this.form.daysOfWeek, bit);
  }

  flipPlan(planId: string): void {
    if (!this.form) return;
    this.form.planIds = this.form.planIds.includes(planId) ? this.form.planIds.filter((id) => id !== planId) : [...this.form.planIds, planId];
  }

  flipBranch(branchId: string): void {
    if (!this.form) return;
    this.form.branchIds = this.form.branchIds.includes(branchId) ? this.form.branchIds.filter((id) => id !== branchId) : [...this.form.branchIds, branchId];
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving || !f.nameAr.trim() || !f.nameEn.trim() || !f.usageLimitType) {
      this.saveError = this.i18n.t('validation.required');
      return;
    }
    const input: OfferInput = {
      merchantId: f.merchantId,
      audience: f.audience,
      appliesToAllPlans: f.appliesToAllPlans,
      planIds: f.appliesToAllPlans ? [] : f.planIds,
      name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      terms: { ar: f.termsAr.trim(), en: f.termsEn.trim() },
      type: f.type,
      percentage: f.type === 'percentageDiscount' ? Number(f.percentage) : null,
      fixedAmount: f.type === 'fixedDiscount' ? Number(f.fixedAmount) : null,
      specialPrice: f.type === 'specialPrice' ? Number(f.specialPrice) : null,
      usageLimitType: f.usageLimitType,
      usageLimit: f.usageLimitType === 'unlimited' ? null : Number(f.usageLimit),
      availableFrom: f.availableFrom || null,
      availableUntil: f.availableUntil || null,
      daysOfWeek: f.daysOfWeek,
      startTime: f.startTime || null,
      endTime: f.endTime || null,
      branchIds: f.branchIds,
    };
    this.saving = true;
    this.api.saveOffer(f.id, input, f.status).subscribe({
      next: () => {
        this.saving = false;
        this.form = null;
        this.toast.success(this.i18n.t('offers.saved'));
        this.list.reload();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
  }

  act(offer: Offer, action: 'publish' | 'stop' | 'reactivate'): void {
    this.api.setOfferStatus(offer.id, action).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('offers.saved'));
        this.list.reload();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  history(offer: Offer): void {
    this.versions = [];
    this.historyOpen = true;
    this.api.offerHistory(offer.id).subscribe({
      next: (rows) => (this.versions = rows),
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }
}
