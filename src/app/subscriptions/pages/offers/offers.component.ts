import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { WEEK_BITS, dayChecked, toggleDay } from '../../core/benefits';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { categoryOptions, httpsImageUrl, loadAllCategories, marketingPriceError, optionalMoney } from '../../core/marketing';
import { BENEFIT_TYPES, BenefitType, Offer, OfferAudienceName, OfferInput, OfferStatusName, OfferVersionView, USAGE_LIMIT_TYPES, UsageLimitType } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';
import { MenuAction } from '../../ui/menu.component';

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
  categoryId: string;
  originalPrice: number | null;
  imageUrl: string;
  clearCategory: boolean;
  clearOriginalPrice: boolean;
  clearImageUrl: boolean;
  loadedCategoryId: string;
  loadedOriginalPrice: number | null;
  loadedImageUrl: string;
  currentVersionNumber: number | null;
  draftVersionNumber: number | null;
}

@Component({
  selector: 'sx-offers-page',
  template: `
    <div class="sx-page page-pink">
      <sx-head [title]="'offers.title' | t" [subtitle]="('offers.subtitle' | t) + ' ' + ('offers.versionNote' | t)" icon="spark" [count]="list.total ? (list.total | snum) : ''">
        <button type="button" class="btn" (click)="open(null)"><sx-icon name="plus"></sx-icon>{{ 'offers.create' | t }}</button>
      </sx-head>
      <div class="sx-toolbar card">
        <div class="sx-filters">
          <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)"></app-pick></div>
          <div class="sx-field is-inline"><app-pick [options]="categoryFilterOptions" [ngModel]="list.filters['categoryId']" (ngModelChange)="list.setFilter('categoryId', $event)"></app-pick></div>
        </div>
        <sx-filter-pills [options]="statusOptions" [value]="list.filters['status']" [count]="list.total ? (list.total | snum) : ''" [label]="'offers.status' | t" (valueChange)="list.setFilter('status', $event)"></sx-filter-pills>
      </div>
      <sx-state *ngIf="list.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="list.reload()"></sx-state>
      <sx-state *ngIf="list.empty" code="EMPTY"></sx-state>
      <div class="sx-table-card card" *ngIf="!list.error && list.items.length">
        <div class="sx-scroll">
          <table class="sx-table">
            <thead>
              <tr>
                <th>{{ 'common.name' | t }}</th>
                <th>{{ 'offers.status' | t }}</th>
                <th class="hide-md">{{ 'offers.audience' | t }}</th>
                <th class="hide-lg">{{ 'benefit.limit' | t }}</th>
                <th class="hide-md">{{ 'offers.plans' | t }}</th>
                <th class="align-end">{{ 'benefit.value' | t }}</th>
                <th class="col-actions">{{ 'common.actions' | t }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let offer of list.items" class="is-clickable" [class.is-selected]="peek?.id === offer.id" (click)="peekOffer(offer)">
                <td>
                  <sx-ident
                    icon="spark"
                    [seed]="offer.id"
                    [name]="offer.name | loc"
                    [sub]="(offer.categoryName ? (offer.categoryName | loc) : (('benefit.type.' + offer.type) | t)) + (offer.categoryIsActive === false ? ' · ' + ('categories.inactive' | t) : '')"
                  ></sx-ident>
                </td>
                <td><sx-badge kind="offer" [value]="offer.status"></sx-badge></td>
                <td class="hide-md">{{ ('offers.audience.' + offer.audience) | t }}</td>
                <td class="hide-lg">{{ offer.usageLimitType ? (('benefit.limitType.' + offer.usageLimitType) | t) : '—' }}</td>
                <td class="hide-md">{{ offer.appliesToAllPlans ? ('offers.allPlans' | t) : (offer.planIds.length | snum) }}</td>
                <td class="align-end nowrap">
                  <span class="sx-was" *ngIf="offer.originalPrice != null">{{ offer.originalPrice | money }}</span>
                  <span class="sx-value-pill sx-num">{{ discount(offer) }}</span>
                </td>
                <td class="col-actions" (click)="$event.stopPropagation()">
                  <div class="sx-row-actions">
                    <button type="button" class="btn btn-icon" [attr.title]="'common.edit' | t" [attr.aria-label]="'common.edit' | t" (click)="open(offer)"><sx-icon name="edit"></sx-icon></button>
                    <sx-menu [actions]="menuFor(offer.status)" (pick)="onMenu(offer, $event)"></sx-menu>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer class="sx-pager" *ngIf="list.total > 0">
          <span class="sx-pager-info">{{ 'pager.showing' | t: { from: i18n.num((list.page - 1) * list.pageSize + 1), to: i18n.num(list.page * list.pageSize < list.total ? list.page * list.pageSize : list.total), total: i18n.num(list.total) } }}</span>
          <div class="sx-pager-size">
            <app-pick [options]="pageSizes" [ngModel]="'' + list.pageSize" (ngModelChange)="list.setPageSize(+$event)" [placeholder]="'pager.size' | t"></app-pick>
          </div>
          <nav class="sx-pager-nav" [attr.aria-label]="'pager.nav' | t">
            <button type="button" class="btn btn-icon" [disabled]="list.page <= 1 || list.loading" (click)="list.goTo(list.page - 1)" [attr.aria-label]="'pager.prev' | t">
              <sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>
            </button>
            <span class="sx-pager-page">{{ 'pager.page' | t: { page: list.page, pages: list.pages } }}</span>
            <button type="button" class="btn btn-icon" [disabled]="list.page >= list.pages || list.loading" (click)="list.goTo(list.page + 1)" [attr.aria-label]="'pager.next' | t">
              <sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon>
            </button>
          </nav>
        </footer>
      </div>

      <sx-modal [open]="!!peek" [drawer]="true" [kicker]="'offers.details' | t" [title]="peek ? (peek.name | loc) : ''" (closed)="peek = null">
        <ng-container *ngIf="peek as o">
          <div class="sx-detail-head">
            <sx-badge kind="offer" [value]="o.status"></sx-badge>
            <span class="sx-was" *ngIf="o.originalPrice != null">{{ o.originalPrice | money }}</span>
            <span class="sx-value-pill is-solid sx-num">{{ discount(o) }}</span>
          </div>
          <sx-image-preview *ngIf="o.imageUrl" [url]="o.imageUrl"></sx-image-preview>
          <dl class="sx-kv is-drawer">
            <div><dt>{{ 'common.description' | t }}</dt><dd>{{ o.description | loc }}</dd></div>
            <div><dt>{{ 'benefit.type' | t }}</dt><dd>{{ ('benefit.type.' + o.type) | t }}</dd></div>
            <div><dt>{{ 'nav.categories' | t }}</dt><dd>{{ o.categoryName ? (o.categoryName | loc) : '—' }}<ng-container *ngIf="o.categoryIsActive === false"> · {{ 'categories.inactive' | t }}</ng-container></dd></div>
            <div><dt>{{ 'offers.audience' | t }}</dt><dd>{{ ('offers.audience.' + o.audience) | t }}</dd></div>
            <div><dt>{{ 'benefit.limit' | t }}</dt><dd>{{ o.usageLimitType ? (('benefit.limitType.' + o.usageLimitType) | t) : '—' }}<ng-container *ngIf="o.usageLimit != null"> · {{ o.usageLimit | snum }}</ng-container></dd></div>
            <div><dt>{{ 'offers.plans' | t }}</dt><dd>{{ o.appliesToAllPlans ? ('offers.allPlans' | t) : (o.planIds.length | snum) }}</dd></div>
            <div><dt>{{ 'benefit.branches' | t }}</dt><dd>{{ branchNames(o.branchIds) }}</dd></div>
            <div><dt>{{ 'forms.availability' | t }}</dt><dd>{{ windowOf(o) }}</dd></div>
            <div *ngIf="o.currentVersionNumber"><dt>{{ 'offers.history' | t }}</dt><dd>{{ 'offers.currentVersion' | t: { n: o.currentVersionNumber } }}</dd></div>
          </dl>
        </ng-container>
        <div sx-footer>
          <ng-container *ngIf="peek as o">
            <button *ngFor="let action of menuFor(o.status)" type="button" class="btn btn-ghost" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="peekAction(o, action)">
              <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
            </button>
            <button type="button" class="btn" (click)="editFromPeek(o)"><sx-icon name="edit"></sx-icon>{{ 'common.edit' | t }}</button>
          </ng-container>
        </div>
      </sx-modal>

      <sx-modal [drawer]="true" [open]="!!form || formLoading" [title]="(form?.id ? 'offers.edit' : 'offers.create') | t" size="xl" [busy]="saving || formLoading" (closed)="closeForm()">
        <p class="sx-hint" *ngIf="formLoading">{{ 'common.loading' | t }}</p>
        <form *ngIf="form as f" id="offer-form" class="sx-form" (ngSubmit)="save()" novalidate>
          <p class="sx-hint" *ngIf="f.currentVersionNumber">{{ 'offers.currentVersion' | t: { n: f.currentVersionNumber } }}</p>
          <p class="sx-hint" *ngIf="f.draftVersionNumber">{{ 'offers.draftVersion' | t: { n: f.draftVersionNumber } }}</p>
          <h3 class="sx-section-title">{{ 'forms.basic' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="f.nameAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="f.nameEn" /></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><input class="sx-input" dir="rtl" name="descAr" [(ngModel)]="f.descAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><input class="sx-input" dir="ltr" name="descEn" [(ngModel)]="f.descEn" /></div>
            <div class="sx-field"><label>{{ 'offers.termsAr' | t }}</label><input class="sx-input" dir="rtl" name="termsAr" [(ngModel)]="f.termsAr" /></div>
            <div class="sx-field"><label>{{ 'offers.termsEn' | t }}</label><input class="sx-input" dir="ltr" name="termsEn" [(ngModel)]="f.termsEn" /></div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.marketing' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field">
              <label>{{ 'nav.categories' | t }}</label>
              <app-pick [options]="categoryChoices" name="category" [ngModel]="f.categoryId" (ngModelChange)="onCategory($event)"></app-pick>
              <button *ngIf="f.categoryId || f.clearCategory" type="button" class="btn btn-ghost" (click)="clearCategory()">{{ 'marketing.clearCategory' | t }}</button>
              <p class="sx-hint" *ngIf="selectedCategoryInactive()">{{ 'benefit.categoryInactive' | t }}</p>
            </div>
            <div class="sx-field">
              <label>{{ 'marketing.imageUrl' | t }}</label>
              <input class="sx-input" dir="ltr" name="imageUrl" [ngModel]="f.imageUrl" (ngModelChange)="onImage($event)" />
              <p class="sx-hint">{{ 'marketing.imageHint' | t }}</p>
              <button *ngIf="f.imageUrl || f.clearImageUrl" type="button" class="btn btn-ghost" (click)="clearImage()">{{ 'marketing.clearImage' | t }}</button>
              <small class="sx-error" *ngIf="errors['imageUrl']">{{ errors['imageUrl'] }}</small>
            </div>
            <sx-image-preview [url]="f.clearImageUrl ? '' : f.imageUrl"></sx-image-preview>
          </div>
          <h3 class="sx-section-title">{{ 'forms.pricing' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.type' | t }}</label><app-pick [options]="typeOptions" name="type" [(ngModel)]="f.type"></app-pick></div>
            <div class="sx-field" *ngIf="f.type === 'percentageDiscount'"><label>{{ 'benefit.percentage' | t }}</label><input class="sx-input" type="number" name="pct" [(ngModel)]="f.percentage" /></div>
            <div class="sx-field" *ngIf="f.type === 'fixedDiscount'"><label>{{ 'benefit.fixedAmount' | t }}</label><input class="sx-input" type="number" name="fixed" [(ngModel)]="f.fixedAmount" /></div>
            <div class="sx-field" *ngIf="f.type === 'specialPrice'">
              <label>{{ 'benefit.specialPrice' | t }}</label>
              <input class="sx-input" type="number" name="special" [(ngModel)]="f.specialPrice" />
              <p class="sx-hint" *ngIf="f.originalPrice != null && f.specialPrice != null"><span class="sx-was">{{ f.originalPrice | money }}</span>{{ f.specialPrice | money }}</p>
            </div>
            <div class="sx-field">
              <label>{{ 'marketing.originalPrice' | t }}</label>
              <input class="sx-input" type="number" name="original" [ngModel]="f.originalPrice" (ngModelChange)="onOriginal($event)" />
              <p class="sx-hint">{{ 'marketing.originalHint' | t }}</p>
              <button *ngIf="f.originalPrice != null || f.clearOriginalPrice" type="button" class="btn btn-ghost" (click)="clearOriginal()">{{ 'marketing.clearOriginal' | t }}</button>
              <small class="sx-error" *ngIf="errors['originalPrice']">{{ errors['originalPrice'] }}</small>
            </div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.limits' | t }}</h3>
          <div class="sx-form-grid">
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
          <div class="sx-checks">
            <label class="sx-check" *ngFor="let day of days">
              <input type="checkbox" [checked]="hasDay(day.bit)" (change)="flipDay(day.bit)" />
              <span>{{ day.label }}</span>
            </label>
          </div>
          <h3 class="sx-section-title">{{ 'forms.audience' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'offers.audience' | t }}</label><app-pick [options]="audienceOptions" name="audience" [(ngModel)]="f.audience"></app-pick></div>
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
          <p class="sx-hint" *ngIf="f.status && f.status !== 'draft'">{{ 'offers.savePublishes' | t }}</p>
          <p class="sx-hint" *ngIf="f.status && f.status !== 'draft'">{{ 'offers.categoryOnly' | t }}</p>
          <p class="sx-banner tone-warn" *ngIf="f.status === 'stopped'">{{ 'offers.stoppedTerms' | t }}</p>
          <div class="sx-banner tone-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="closeForm()">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="offer-form" class="btn" [disabled]="saving || formLoading">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>

      <sx-modal [open]="historyOpen" [title]="'offers.history' | t" size="lg" (closed)="historyOpen = false">
        <p class="sx-hint">{{ 'offers.historyReadonly' | t }}</p>
        <p class="sx-hint" *ngIf="historyLoading">{{ 'common.loading' | t }}</p>
        <sx-state *ngIf="historyError" [compact]="true" [code]="historyError.code" [message]="historyError.message"></sx-state>
        <sx-state *ngIf="!historyLoading && !historyError && !versions.length" [compact]="true" code="EMPTY"></sx-state>
        <article class="sx-version" *ngFor="let version of versions">
          <header class="sx-detail-head">
            <strong>{{ 'offers.version' | t: { n: version.versionNumber } }} — {{ version.name | loc }}</strong>
            <sx-badge kind="plan" [value]="version.current ? 'active' : 'inactive'"></sx-badge>
            <span>{{ ('offers.versionStatus.' + version.status) | t }}</span>
          </header>
          <dl>
            <div><dt>{{ 'common.description' | t }}</dt><dd>{{ (version.description | loc) || '—' }}</dd></div>
            <div><dt>{{ 'benefit.type' | t }}</dt><dd>{{ ('benefit.type.' + version.type) | t }}</dd></div>
            <div><dt>{{ 'marketing.originalPrice' | t }}</dt><dd>{{ version.originalPrice != null ? (version.originalPrice | money) : '—' }}</dd></div>
            <div><dt>{{ 'benefit.specialPrice' | t }}</dt><dd>{{ version.specialPrice != null ? (version.specialPrice | money) : '—' }}</dd></div>
            <div><dt>{{ 'benefit.value' | t }}</dt><dd>{{ discount(version) }}</dd></div>
            <div><dt>{{ 'nav.categories' | t }}</dt><dd>{{ version.categoryName ? (version.categoryName | loc) : '—' }}<ng-container *ngIf="version.categoryIsActive === false"> · {{ 'categories.inactive' | t }}</ng-container><small class="sx-sub" *ngIf="version.categoryName && version.categoryNameSource === 'CurrentCategory'">{{ 'offers.categoryCurrent' | t }}</small></dd></div>
            <div><dt>{{ 'benefit.limit' | t }}</dt><dd>{{ version.usageLimitType ? (('benefit.limitType.' + version.usageLimitType) | t) : '—' }}<ng-container *ngIf="version.usageLimit != null"> · {{ version.usageLimit | snum }}</ng-container></dd></div>
            <div><dt>{{ 'forms.availability' | t }}</dt><dd>{{ availability(version) }}</dd></div>
            <div><dt>{{ 'offers.publishedAt' | t }}</dt><dd>{{ version.publishedAt ? (version.publishedAt | sdatetime) : '—' }}</dd></div>
          </dl>
          <sx-image-preview [url]="version.imageUrl"></sx-image-preview>
        </article>
        <div sx-footer><button type="button" class="btn" (click)="historyOpen = false">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class OffersPageComponent implements OnInit {
  readonly list: PagedList<Offer>;
  /** Offer open in the side drawer. */
  peek: Offer | null = null;
  form: OfferForm | null = null;
  formLoading = false;
  saving = false;
  saveError = '';
  errors: Record<string, string> = {};
  historyOpen = false;
  historyLoading = false;
  historyError: ApiError | null = null;
  versions: OfferVersionView[] = [];
  planOptions: PickOption[] = [];
  planChoices: PickOption[] = [];
  statusOptions: PickOption[] = [];
  audienceOptions: PickOption[] = [];
  typeOptions: PickOption[] = [];
  limitOptions: PickOption[] = [];
  categoryFilterOptions: PickOption[] = [];
  categoryChoices: PickOption[] = [];
  readonly pageSizes: PickOption[] = ['12', '24', '48'].map((value) => ({ value, label: value }));
  branchChoices: { id: string; label: string }[] = [];
  private snapshot: OfferForm | null = null;
  private readonly menus: Record<string, MenuAction[]> = {
    draft: [
      { id: 'publish', label: 'offers.publish', icon: 'check', tone: 'ok' },
      { id: 'history', label: 'offers.history', icon: 'history' },
    ],
    published: [
      { id: 'stop', label: 'offers.stop', icon: 'pause', tone: 'warn' },
      { id: 'history', label: 'offers.history', icon: 'history' },
    ],
    stopped: [
      { id: 'reactivate', label: 'offers.reactivate', icon: 'play', tone: 'ok' },
      { id: 'history', label: 'offers.history', icon: 'history' },
    ],
    other: [{ id: 'history', label: 'offers.history', icon: 'history' }],
  };

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly dialog: DialogService,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
    private readonly route: ActivatedRoute,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.offers(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all', categoryId: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.refreshChoices());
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
    this.route.queryParamMap.subscribe((params) => {
      const offerId = params.get('offerId');
      if (offerId) this.history({ id: offerId } as Offer);
    });
  }

  get days(): { bit: number; label: string }[] {
    return WEEK_BITS.map((bit, index) => ({ bit, label: this.i18n.t(`benefit.day.${index}`) }));
  }

  refreshChoices(): void {
    const merchantId = this.scope.merchantId;
    this.planOptions = this.lookups.planOptions(merchantId, true);
    this.planChoices = this.lookups.planOptions(merchantId, false);
    this.branchChoices = this.lookups.branchesOf(merchantId).map((branch) => ({ id: branch.id, label: this.i18n.loc(branch.name) }));
    const scoped = merchantId !== 'all' ? merchantId : undefined;
    loadAllCategories(this.api, scoped).subscribe({
      next: (rows) => {
        this.categoryFilterOptions = categoryOptions(this.i18n, rows, true);
        if (!this.form?.merchantId) this.categoryChoices = categoryOptions(this.i18n, merchantId !== 'all' ? rows : [], false);
      },
      error: () => {
        this.categoryFilterOptions = categoryOptions(this.i18n, [], true);
        if (!this.form?.merchantId) this.categoryChoices = categoryOptions(this.i18n, [], false);
      },
    });
  }

  loadFormCategories(merchantId: string): void {
    if (!merchantId || merchantId === 'all') {
      this.categoryChoices = categoryOptions(this.i18n, [], false);
      return;
    }
    loadAllCategories(this.api, merchantId).subscribe({
      next: (rows) => (this.categoryChoices = categoryOptions(this.i18n, rows, false)),
      error: () => (this.categoryChoices = categoryOptions(this.i18n, [], false)),
    });
  }

  open(offer: Offer | null): void {
    this.refreshChoices();
    this.saveError = '';
    this.errors = {};
    if (!offer) {
      this.form = this.emptyForm();
      this.snapshot = null;
      this.loadFormCategories(this.form.merchantId);
      return;
    }
    this.formLoading = true;
    this.form = null;
    this.snapshot = null;
    this.api.offerDetails(offer.id).subscribe({
      next: (detail) => {
        this.formLoading = false;
        this.form = this.fromOffer(detail);
        this.snapshot = this.fromOffer(detail);
        this.loadFormCategories(detail.merchantId);
      },
      error: (error: unknown) => {
        this.formLoading = false;
        this.toast.error(asApiError(error).message);
      },
    });
  }

  closeForm(): void {
    this.form = null;
    this.formLoading = false;
    this.snapshot = null;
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

  onCategory(value: string): void {
    if (!this.form) return;
    if (!value) {
      this.clearCategory();
      return;
    }
    this.form.categoryId = value;
    this.form.clearCategory = false;
  }

  clearCategory(): void {
    if (!this.form) return;
    this.form.categoryId = '';
    this.form.clearCategory = !!this.form.id && !!this.form.loadedCategoryId;
  }

  onOriginal(value: number | string | null): void {
    if (!this.form) return;
    if (value === null || value === undefined || value === '') {
      this.clearOriginal();
      return;
    }
    this.form.originalPrice = Number(value);
    this.form.clearOriginalPrice = false;
  }

  clearOriginal(): void {
    if (!this.form) return;
    this.form.originalPrice = null;
    this.form.clearOriginalPrice = !!this.form.id && this.form.loadedOriginalPrice != null;
  }

  onImage(value: string): void {
    if (!this.form) return;
    this.form.imageUrl = value;
    this.form.clearImageUrl = false;
  }

  clearImage(): void {
    if (!this.form) return;
    this.form.imageUrl = '';
    this.form.clearImageUrl = !!this.form.id && !!this.form.loadedImageUrl;
  }

  selectedCategoryInactive(): boolean {
    const id = this.form?.categoryId;
    if (!id) return false;
    const option = this.categoryChoices.find((item) => item.value === id);
    return !!option && option.label.includes(this.i18n.t('categories.inactive'));
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving || !f.nameAr.trim() || !f.nameEn.trim() || !f.usageLimitType) {
      this.saveError = this.i18n.t('validation.required');
      return;
    }
    const errors: Record<string, string> = {};
    if (f.clearOriginalPrice && f.originalPrice != null) errors['originalPrice'] = this.i18n.t('validation.clearConflict');
    else if (!f.clearOriginalPrice && !optionalMoney(f.originalPrice)) errors['originalPrice'] = this.i18n.t('validation.originalPrice');
    const priceError = marketingPriceError(this.i18n, f.type, f.clearOriginalPrice ? null : f.originalPrice, f.type === 'specialPrice' ? Number(f.specialPrice) : null, f.type === 'fixedDiscount' ? Number(f.fixedAmount) : null);
    if (priceError && !errors['originalPrice']) errors['originalPrice'] = priceError;
    if (f.clearImageUrl && f.imageUrl.trim()) errors['imageUrl'] = this.i18n.t('validation.clearConflict');
    else if (!f.clearImageUrl && f.imageUrl.trim() && !httpsImageUrl(f.imageUrl)) errors['imageUrl'] = this.i18n.t('validation.imageUrl');
    this.errors = errors;
    if (Object.keys(errors).length) {
      this.saveError = Object.values(errors)[0];
      return;
    }

    const input = this.toInput(f);
    if (f.status === 'stopped' && this.termsChanged(f)) {
      this.saveError = this.i18n.t('offers.stoppedTerms');
      return;
    }
    const categoryOnly = !!f.id && !!f.status && f.status !== 'draft' && this.categoryChanged(f) && !this.termsChanged(f);
    this.saving = true;
    this.api.saveOffer(f.id, input, f.status, categoryOnly ? { terms: false } : undefined).subscribe({
      next: () => {
        this.saving = false;
        this.closeForm();
        this.toast.success(this.i18n.t('offers.saved'));
        this.list.reload();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
  }

  async act(offer: Offer, action: 'publish' | 'stop' | 'reactivate'): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t(`offers.${action}Title`),
      message: this.i18n.t(`offers.${action}Msg`),
      tone: action === 'stop' ? 'warn' : 'default',
      reason: 'none',
      confirmLabel: this.i18n.t(`offers.${action}`),
      run: () => this.api.setOfferStatus(offer.id, action),
    });
    if (confirmed) {
      this.toast.success(this.i18n.t('offers.saved'));
      this.list.reload();
    }
  }

  menuFor(status: string): MenuAction[] {
    return this.menus[status] ?? this.menus['other'];
  }

  peekOffer(offer: Offer): void {
    this.peek = offer;
  }

  editFromPeek(offer: Offer): void {
    this.peek = null;
    this.open(offer);
  }

  peekAction(offer: Offer, action: MenuAction): void {
    this.peek = null;
    this.onMenu(offer, action);
  }

  /** Dates, hours and days only; branches get their own row with names. */
  windowOf(offer: Offer): string {
    return this.availability({ ...offer, branchIds: [] });
  }

  branchNames(ids: string[]): string {
    if (!ids.length) return this.i18n.t('benefit.allBranches');
    const names = ids.map((id) => this.branchChoices.find((branch) => branch.id === id)?.label ?? id);
    return names.join('، ');
  }

  onMenu(offer: Offer, action: MenuAction): void {
    if (action.id === 'history') this.history(offer);
    else if (action.id === 'publish' || action.id === 'stop' || action.id === 'reactivate') void this.act(offer, action.id);
  }

  history(offer: Offer): void {
    this.versions = [];
    this.historyError = null;
    this.historyLoading = true;
    this.historyOpen = true;
    this.api.offerHistory(offer.id).subscribe({
      next: (rows) => {
        this.historyLoading = false;
        this.versions = rows;
      },
      error: (error: unknown) => {
        this.historyLoading = false;
        this.historyError = asApiError(error);
      },
    });
  }

  discount(version: Pick<OfferVersionView, 'type' | 'percentage' | 'fixedAmount' | 'specialPrice'>): string {
    if (version.type === 'percentageDiscount' && version.percentage != null) return `${version.percentage}%`;
    if (version.type === 'fixedDiscount' && version.fixedAmount != null) return this.i18n.money(version.fixedAmount);
    if (version.type === 'specialPrice' && version.specialPrice != null) return this.i18n.money(version.specialPrice);
    if (version.type === 'freeQuantity') return this.i18n.t('benefit.value.free');
    return '—';
  }

  availability(version: Pick<OfferVersionView, 'availableFrom' | 'availableUntil' | 'startTime' | 'endTime' | 'daysOfWeek' | 'branchIds'>): string {
    const parts = [
      version.availableFrom || version.availableUntil ? `${version.availableFrom || '—'} → ${version.availableUntil || '—'}` : '',
      version.startTime || version.endTime ? `${version.startTime || '—'}–${version.endTime || '—'}` : '',
      version.daysOfWeek != null ? this.days.filter((day) => dayChecked(version.daysOfWeek, day.bit)).map((day) => day.label).join(', ') : '',
      version.branchIds.length ? version.branchIds.join(', ') : '',
    ].filter(Boolean);
    return parts.join(' · ') || '—';
  }

  private emptyForm(): OfferForm {
    return {
      id: null,
      status: null,
      merchantId: this.scope.merchantId !== 'all' ? this.scope.merchantId : '',
      audience: 'currentAndFuture',
      appliesToAllPlans: true,
      planIds: [],
      nameAr: '',
      nameEn: '',
      descAr: '',
      descEn: '',
      termsAr: '',
      termsEn: '',
      type: 'percentageDiscount',
      percentage: null,
      fixedAmount: null,
      specialPrice: null,
      usageLimitType: 'unlimited',
      usageLimit: null,
      availableFrom: null,
      availableUntil: null,
      daysOfWeek: 127,
      startTime: null,
      endTime: null,
      branchIds: [],
      categoryId: '',
      originalPrice: null,
      imageUrl: '',
      clearCategory: false,
      clearOriginalPrice: false,
      clearImageUrl: false,
      loadedCategoryId: '',
      loadedOriginalPrice: null,
      loadedImageUrl: '',
      currentVersionNumber: null,
      draftVersionNumber: null,
    };
  }

  private fromOffer(offer: Offer): OfferForm {
    return {
      ...this.emptyForm(),
      id: offer.id,
      status: offer.status,
      merchantId: offer.merchantId,
      audience: offer.audience,
      appliesToAllPlans: offer.appliesToAllPlans,
      planIds: [...offer.planIds],
      nameAr: offer.name.ar,
      nameEn: offer.name.en,
      descAr: offer.description.ar,
      descEn: offer.description.en,
      termsAr: offer.terms.ar,
      termsEn: offer.terms.en,
      type: offer.type,
      percentage: offer.percentage,
      fixedAmount: offer.fixedAmount,
      specialPrice: offer.specialPrice,
      usageLimitType: offer.usageLimitType,
      usageLimit: offer.usageLimit,
      availableFrom: offer.availableFrom,
      availableUntil: offer.availableUntil,
      daysOfWeek: offer.daysOfWeek,
      startTime: offer.startTime,
      endTime: offer.endTime,
      branchIds: [...offer.branchIds],
      categoryId: offer.categoryId ?? '',
      originalPrice: offer.originalPrice ?? null,
      imageUrl: offer.imageUrl ?? '',
      loadedCategoryId: offer.categoryId ?? '',
      loadedOriginalPrice: offer.originalPrice ?? null,
      loadedImageUrl: offer.imageUrl ?? '',
      currentVersionNumber: offer.currentVersionNumber ?? null,
      draftVersionNumber: offer.draftVersionNumber ?? null,
    };
  }

  private toInput(f: OfferForm): OfferInput {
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
      usageLimitType: f.usageLimitType as UsageLimitType,
      usageLimit: f.usageLimitType === 'unlimited' ? null : Number(f.usageLimit),
      availableFrom: f.availableFrom || null,
      availableUntil: f.availableUntil || null,
      daysOfWeek: f.daysOfWeek,
      startTime: f.startTime || null,
      endTime: f.endTime || null,
      branchIds: f.branchIds,
    };
    if (f.clearCategory) input.clearCategory = true;
    else if (f.categoryId && (!f.id || f.categoryId !== f.loadedCategoryId)) input.categoryId = f.categoryId;
    else if (!f.id && f.categoryId) input.categoryId = f.categoryId;
    if (f.clearOriginalPrice) input.clearOriginalPrice = true;
    else if (f.originalPrice != null && (!f.id || f.originalPrice !== f.loadedOriginalPrice)) input.originalPrice = Number(f.originalPrice);
    else if (!f.id && f.originalPrice != null) input.originalPrice = Number(f.originalPrice);
    if (f.clearImageUrl) input.clearImageUrl = true;
    else if (f.imageUrl.trim() && (!f.id || f.imageUrl.trim() !== f.loadedImageUrl)) input.imageUrl = f.imageUrl.trim();
    else if (!f.id && f.imageUrl.trim()) input.imageUrl = f.imageUrl.trim();
    return input;
  }

  private categoryChanged(f: OfferForm): boolean {
    return f.clearCategory || f.categoryId !== f.loadedCategoryId;
  }

  private termsChanged(f: OfferForm): boolean {
    const base = this.snapshot;
    if (!base) return true;
    const keys: (keyof OfferForm)[] = ['nameAr', 'nameEn', 'descAr', 'descEn', 'termsAr', 'termsEn', 'type', 'percentage', 'fixedAmount', 'specialPrice', 'usageLimitType', 'usageLimit', 'availableFrom', 'availableUntil', 'daysOfWeek', 'startTime', 'endTime'];
    if (keys.some((key) => String(f[key] ?? '').trim() !== String(base[key] ?? '').trim())) return true;
    if (f.branchIds.join() !== base.branchIds.join()) return true;
    if (f.clearOriginalPrice || f.clearImageUrl) return true;
    if (Number(f.originalPrice ?? NaN) !== Number(base.originalPrice ?? NaN) && !(f.originalPrice == null && base.originalPrice == null)) return true;
    if (f.imageUrl.trim() !== base.imageUrl.trim()) return true;
    return false;
  }
}
