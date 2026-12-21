import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { benefitInput, cleanBenefit, emptyBenefit, validateBenefits } from '../../core/benefits';
import { categoryOptions, hexColor, httpsImageUrl, loadAllCategories } from '../../core/marketing';
import { AssignmentMode, Loc, Plan, PlanBenefitInput, PlanInput } from '../../core/models';
import { SubOpsService } from '../../core/ops.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { TableCol } from '../../ui/table.component';

interface PlanForm {
  id: string | null;
  merchantId: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  durationDays: number | null;
  price: number | null;
  active: boolean;
  assignmentMode: AssignmentMode;
  lowStockThreshold: number | null;
  benefits: PlanBenefitInput[];
  cardCoverImageUrl: string;
  primaryColor: string;
}

@Component({
  selector: 'sx-plans-page',
  template: `
    <div class="sx-page page-blue">
      <sx-head [title]="(session.isCashier ? 'plans.titleCashier' : 'plans.title') | t" [subtitle]="(session.isCashier ? 'plans.subtitleCashier' : 'plans.subtitle') | t" icon="plans" [count]="list.total ? (list.total | snum) : ''">
        <button *appCan="'plans.manage'" type="button" class="btn" (click)="openForm(null)"><sx-icon name="plus"></sx-icon>{{ 'plans.create' | t }}</button>
      </sx-head>

      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'plans.search' | t" />
        </label>
        <div class="sx-field is-inline" *appCan="'plans.manage'">
          <app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'common.status' | t"></app-pick>
        </div>
      </div></div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="view($event)">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <strong *ngSwitchCase="'name'">{{ row.name | loc }}</strong>
            <span *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</span>
            <span *ngSwitchCase="'description'">{{ (row.description | loc) || '—' }}</span>
            <span *ngSwitchCase="'duration'">{{ 'common.days' | t: { n: row.durationDays } }}</span>
            <span *ngSwitchCase="'price'">{{ row.price | money }}</span>
            <span *ngSwitchCase="'mode'">{{ ('plans.mode.' + row.assignmentMode) | t }}</span>
            <span *ngSwitchCase="'stock'">{{ stockOf(row.id) }}</span>
            <span *ngSwitchCase="'benefits'">{{ contentCount(row) }}</span>
            <sx-badge *ngSwitchCase="'status'" kind="plan" [value]="row.status"></sx-badge>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'common.view' | t" (click)="view(row)"><sx-icon name="eye"></sx-icon></button>
          <ng-container *appCan="'plans.manage'">
            <button type="button" class="btn btn-icon" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
            <button *ngIf="row.status === 'active'" type="button" class="btn btn-icon" [attr.aria-label]="'plans.deactivate' | t" (click)="toggle(row, false)"><sx-icon name="pause"></sx-icon></button>
            <button *ngIf="row.status === 'inactive'" type="button" class="btn btn-icon" [attr.aria-label]="'plans.activate' | t" (click)="toggle(row, true)"><sx-icon name="play"></sx-icon></button>
            <button *ngIf="session.isMerchant" type="button" class="btn btn-icon tone-danger" [attr.aria-label]="'plans.delete' | t" (click)="remove(row)"><sx-icon name="trash"></sx-icon></button>
          </ng-container>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec is-click" [class.is-quiet]="row.status === 'inactive'" tabindex="0" (click)="view(row)" (keydown.enter)="view(row)">
            <div class="sx-rec-top">
              <i class="sx-rec-mark" aria-hidden="true">{{ (row.name | loc).charAt(0) }}</i>
              <div class="sx-rec-title"><b>{{ row.name | loc }}</b><small *ngIf="has(row.merchant)">{{ row.merchant | loc }}</small></div>
              <sx-badge *ngIf="session.isManager" class="sx-rec-end" kind="plan" [value]="row.status"></sx-badge>
            </div>
            <div class="sx-rec-price"><b class="sx-num">{{ row.price | money }}</b><span>/ {{ 'common.days' | t: { n: row.durationDays } }}</span></div>
            <p class="sx-rec-note" *ngIf="session.isCashier">{{ ('plans.mode.' + row.assignmentMode) | t }} · {{ 'plans.stock' | t }}: {{ stockOf(row.id) }}</p>
            <p class="sx-rec-note" *ngIf="has(row.description)">{{ row.description | loc }}</p>
            <section class="sx-plan-perks">
              <header><span>{{ 'content.activeBenefits' | t }}</span><b class="sx-num">{{ activeCount(row) | snum }}</b></header>
              <sx-plan-benefits [benefits]="row.benefits" [max]="3" [compact]="true" [activeOnly]="!session.isManager"></sx-plan-benefits>
              <header><span>{{ 'content.publishedOffers' | t }}</span><b class="sx-num">{{ publishedCount(row) | snum }}</b></header>
            </section>
            <footer class="sx-rec-foot">
              <span>{{ hasDate(row.createdAt) ? ('common.created' | t) + ': ' + (row.createdAt | sdate) : '' }}</span>
              <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="view(row)"><sx-icon name="eye"></sx-icon></button>
                <ng-container *appCan="'plans.manage'">
                  <button type="button" class="btn btn-icon" [attr.title]="'common.edit' | t" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
                  <button *ngIf="row.status === 'active'" type="button" class="btn btn-icon is-warn" [attr.title]="'plans.deactivate' | t" [attr.aria-label]="'plans.deactivate' | t" (click)="toggle(row, false)"><sx-icon name="pause"></sx-icon></button>
                  <button *ngIf="row.status === 'inactive'" type="button" class="btn btn-icon is-ok" [attr.title]="'plans.activate' | t" [attr.aria-label]="'plans.activate' | t" (click)="toggle(row, true)"><sx-icon name="play"></sx-icon></button>
                  <button *ngIf="session.isMerchant" type="button" class="btn btn-icon tone-danger" [attr.title]="'plans.delete' | t" [attr.aria-label]="'plans.delete' | t" (click)="remove(row)"><sx-icon name="trash"></sx-icon></button>
                </ng-container>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <!-- Details -->
      <sx-modal [open]="!!detail" [title]="(detail?.name | loc) || ''" size="xl" (closed)="detail = null">
        <ng-container *ngIf="detail as plan">
          <div class="sx-detail-head">
            <sx-badge kind="plan" [value]="plan.status"></sx-badge>
            <span *ngIf="session.isAdmin && has(plan.merchant)">{{ plan.merchant | loc }}</span>
          </div>
          <p class="sx-lead" *ngIf="has(plan.description)">{{ plan.description | loc }}</p>
          <sx-image-preview *ngIf="plan.cardCoverImageUrl" [url]="plan.cardCoverImageUrl"></sx-image-preview>
          <p class="sx-hint" *ngIf="plan.primaryColor"><i class="sx-color-swatch" [style.background]="plan.primaryColor"></i> {{ plan.primaryColor }}</p>
          <div class="sx-plan-sum">
            <div class="is-price"><small>{{ 'common.price' | t }}</small><b class="sx-num">{{ plan.price | money }}</b><span>/ {{ 'common.days' | t: { n: plan.durationDays } }}</span></div>
            <div><small>{{ 'plans.assignment' | t }}</small><b>{{ ('plans.mode.' + plan.assignmentMode) | t }}</b></div>
            <div *ngIf="session.isCashier"><small>{{ 'plans.stock' | t }}</small><b>{{ stockOf(plan.id) }}</b></div>
            <div *appCan="'plans.manage'"><small>{{ 'plans.activeSubs' | t }}</small><b class="sx-num">{{ plan.activeSubscriptions | snum }}</b></div>
            <div *ngIf="hasDate(plan.createdAt)"><small>{{ 'common.created' | t }}</small><b>{{ plan.createdAt | sdate }}</b></div>
          </div>
          <sx-plan-content [plan]="plan" [manager]="session.isManager" [branches]="branchChoices(plan.merchantId)"></sx-plan-content>
          <div class="sx-banner tone-info" *ngIf="plan.status === 'inactive'">
            <sx-icon name="info"></sx-icon><span>{{ 'plans.inactiveNote' | t }}</span>
          </div>
        </ng-container>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="detail = null">{{ 'common.close' | t }}</button>
          <button *appCan="'plans.manage'" type="button" class="btn" (click)="editFromDetail()"><sx-icon name="edit"></sx-icon>{{ 'plans.manageBenefits' | t }}</button>
        </div>
      </sx-modal>

      <!-- Create / edit -->
      <sx-modal [open]="!!form || formLoading" [title]="(form?.id ? 'plans.edit' : 'plans.create') | t" size="xl" [busy]="saving || formLoading" (closed)="form = null; formLoading = false">
        <p class="sx-hint" *ngIf="formLoading">{{ 'common.loading' | t }}</p>
        <form *ngIf="form as f" id="plan-form" (ngSubmit)="save()" novalidate class="sx-form">
          <div class="sx-field" *ngIf="!f.id && session.isAdmin">
            <label>{{ 'common.merchant' | t }} *</label>
            <app-pick [options]="merchantOptions" [(ngModel)]="f.merchantId" name="merchant" [placeholder]="'common.choose' | t" (ngModelChange)="loadCategories(f.merchantId)"></app-pick>
            <small class="sx-error" *ngIf="errors['merchantId']">{{ errors['merchantId'] }}</small>
          </div>
          <h3 class="sx-section-title">{{ 'forms.identity' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label for="p-name-ar">{{ 'plans.nameAr' | t }} *</label><input id="p-name-ar" class="sx-input" name="nameAr" [(ngModel)]="f.nameAr" [disabled]="saving" dir="rtl" /><small class="sx-error" *ngIf="errors['nameAr']">{{ errors['nameAr'] }}</small></div>
            <div class="sx-field"><label for="p-name-en">{{ 'plans.nameEn' | t }} *</label><input id="p-name-en" class="sx-input" name="nameEn" [(ngModel)]="f.nameEn" [disabled]="saving" dir="ltr" /><small class="sx-error" *ngIf="errors['nameEn']">{{ errors['nameEn'] }}</small></div>
            <div class="sx-field"><label for="p-desc-ar">{{ 'plans.descAr' | t }}</label><textarea id="p-desc-ar" class="sx-input" rows="2" name="descAr" [(ngModel)]="f.descAr" [disabled]="saving" dir="rtl"></textarea></div>
            <div class="sx-field"><label for="p-desc-en">{{ 'plans.descEn' | t }}</label><textarea id="p-desc-en" class="sx-input" rows="2" name="descEn" [(ngModel)]="f.descEn" [disabled]="saving" dir="ltr"></textarea></div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.commercial' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label for="p-days">{{ 'plans.duration' | t }} ({{ 'common.daysUnit' | t }}) *</label><input id="p-days" class="sx-input" type="number" min="1" name="days" [(ngModel)]="f.durationDays" [disabled]="saving" /><small class="sx-error" *ngIf="errors['durationDays']">{{ errors['durationDays'] }}</small></div>
            <div class="sx-field"><label for="p-price">{{ 'common.price' | t }} ({{ 'common.currency' | t }}) *</label><input id="p-price" class="sx-input" type="number" min="1" name="price" [(ngModel)]="f.price" [disabled]="saving" /><small class="sx-error" *ngIf="errors['price']">{{ errors['price'] }}</small></div>
            <div class="sx-field">
              <label>{{ 'plans.assignment' | t }}</label>
              <app-pick [options]="modeOptions" [(ngModel)]="f.assignmentMode" name="assignmentMode" [disabled]="saving"></app-pick>
            </div>
            <div class="sx-field">
              <label for="p-stock">{{ 'plans.lowStock' | t }}</label>
              <input id="p-stock" class="sx-input" type="number" min="0" step="1" name="lowStock" [(ngModel)]="f.lowStockThreshold" [disabled]="saving" />
              <small class="sx-error" *ngIf="errors['lowStock']">{{ errors['lowStock'] }}</small>
            </div>
            <div class="sx-field">
              <label>{{ 'common.status' | t }}</label>
              <label class="sx-check"><input type="checkbox" name="active" [(ngModel)]="f.active" [disabled]="saving" /><span>{{ 'plans.availableForSale' | t }}</span></label>
            </div>
          </div>
          <h3 class="sx-section-title">{{ 'forms.marketing' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field">
              <label>{{ 'marketing.coverUrl' | t }}</label>
              <input class="sx-input" dir="ltr" name="cover" [(ngModel)]="f.cardCoverImageUrl" [disabled]="saving" />
              <p class="sx-hint">{{ 'marketing.imageHint' | t }}</p>
              <small class="sx-error" *ngIf="errors['cardCoverImageUrl']">{{ errors['cardCoverImageUrl'] }}</small>
              <button *ngIf="f.cardCoverImageUrl" type="button" class="btn btn-ghost" (click)="f.cardCoverImageUrl = ''" [disabled]="saving">{{ 'marketing.clearImage' | t }}</button>
            </div>
            <sx-image-preview [url]="f.cardCoverImageUrl"></sx-image-preview>
            <div class="sx-field">
              <label>{{ 'marketing.primaryColor' | t }}</label>
              <div class="sx-color-row">
                <i class="sx-color-swatch" [style.background]="hexColor(f.primaryColor) ? f.primaryColor : 'transparent'"></i>
                <input class="sx-input" dir="ltr" name="primaryColor" [(ngModel)]="f.primaryColor" [disabled]="saving" placeholder="#RRGGBB" />
              </div>
              <small class="sx-error" *ngIf="errors['primaryColor']">{{ errors['primaryColor'] }}</small>
            </div>
          </div>
          <h3 class="sx-section-title">{{ 'benefit.title' | t }}</h3>
          <sx-benefits-editor [benefits]="f.benefits" [branches]="branchesFor(f.merchantId)" [categories]="categoryChoices" [errors]="benefitErrors" [listError]="benefitListError" [disabled]="saving"></sx-benefits-editor>
          <p class="sx-edit-note" *ngIf="f.id"><sx-icon name="info"></sx-icon><span>{{ 'plans.editNote' | t }}</span></p>
          <div class="sx-banner tone-bad" *ngIf="saveError" role="alert"><sx-icon name="xCircle"></sx-icon><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="form = null" [disabled]="saving">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="plan-form" class="btn" [disabled]="saving"><i class="sx-spinner" *ngIf="saving"></i>{{ saving ? ('common.working' | t) : ('common.save' | t) }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class PlansPageComponent implements OnInit {
  readonly list: PagedList<Plan>;
  cols: TableCol[] = [];
  statusOptions: PickOption[] = [];
  modeOptions: PickOption[] = [];
  merchantOptions: PickOption[] = [];
  categoryChoices: PickOption[] = [];
  detail: Plan | null = null;
  form: PlanForm | null = null;
  formLoading = false;
  saving = false;
  saveError = '';
  errors: Record<string, string> = {};
  benefitErrors: Record<number, Record<string, string>> = {};
  benefitListError = '';
  private stock = new Map<string, number | null>();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly ops: SubOpsService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    private readonly destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.plans(query), destroyRef, scope, { merchant: true }, { status: 'all' });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'name', label: t('common.plan') },
      ...(this.session.isAdmin ? [{ key: 'merchant', label: t('common.merchant'), hide: 'md' as const }] : []),
      { key: 'description', label: t('common.description'), hide: 'lg' },
      { key: 'duration', label: t('plans.duration'), nowrap: true },
      { key: 'price', label: t('common.price'), nowrap: true },
      ...(this.session.isCashier ? [{ key: 'mode', label: t('plans.assignment'), hide: 'md' as const }, { key: 'stock', label: t('plans.stock'), hide: 'md' as const }] : []),
      { key: 'benefits', label: t('benefit.title'), hide: 'md' },
      ...(this.session.isManager ? [{ key: 'status', label: t('common.status') }] : []),
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'active', label: t('status.plan.active') },
      { value: 'inactive', label: t('status.plan.inactive') },
    ];
    this.modeOptions = (['both', 'digitalOnly', 'physicalOnly'] as AssignmentMode[]).map((value) => ({ value, label: t(`plans.mode.${value}`) }));
    this.lookups.load().subscribe(() => (this.merchantOptions = this.lookups.merchantOptions(false)));
    this.scope.changes$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadCategories(this.form?.merchantId || this.scope.merchantId));
    if (this.session.isCashier) {
      this.api.inventory({ page: 1, pageSize: 1 }).subscribe({
        next: (rows) => {
          this.stock = new Map(rows.map((row) => [row.planId, row.availableCards]));
        },
        error: () => {
          this.stock = new Map();
        },
      });
    }
    this.list.start();
  }

  stockOf(planId: string): string {
    if (!this.stock.has(planId)) return '—';
    const value = this.stock.get(planId);
    return value == null ? '—' : this.i18n.num(value);
  }

  hexColor(value: string): boolean {
    return hexColor(value);
  }

  loadCategories(merchantId: string): void {
    const scoped = merchantId && merchantId !== 'all' ? merchantId : this.scope.hasMerchant ? this.scope.merchantId : '';
    if (!scoped) {
      this.categoryChoices = categoryOptions(this.i18n, [], false);
      return;
    }
    loadAllCategories(this.api, scoped).subscribe({
      next: (rows) => (this.categoryChoices = categoryOptions(this.i18n, rows, false)),
      error: () => (this.categoryChoices = categoryOptions(this.i18n, [], false)),
    });
  }

  view(plan: Plan): void {
    this.detail = plan;
    this.api.plan(plan.id).subscribe({
      next: (detail) => {
        if (this.detail?.id === plan.id) this.detail = detail;
      },
      error: () => undefined,
    });
  }

  has(text: Loc | null | undefined): boolean {
    return !!(text && (text.ar?.trim() || text.en?.trim()));
  }

  /** The API may send an empty or placeholder date (year 1) for older plans. */
  hasDate(value: string | null | undefined): boolean {
    const time = Date.parse(value ?? '');
    return Number.isFinite(time) && new Date(time).getFullYear() > 2000;
  }

  branchesFor(merchantId: string): { id: string; label: string }[] {
    const scopeId = merchantId || (this.scope.hasMerchant ? this.scope.merchantId : '');
    return this.lookups.branchesOf(scopeId).map((branch) => ({ id: branch.id, label: this.i18n.loc(branch.name) }));
  }

  branchChoices(merchantId: string): { id: string; name: { ar: string; en: string } }[] {
    const scopeId = merchantId || (this.scope.hasMerchant ? this.scope.merchantId : '');
    return this.lookups.branchesOf(scopeId).map((branch) => ({ id: branch.id, name: branch.name }));
  }

  activeCount(plan: Plan): number {
    return plan.benefits.filter((item) => item.active).length;
  }

  publishedCount(plan: Plan): number {
    return (plan.offers ?? []).filter((item) => !item.status || item.status === 'published').length;
  }

  contentCount(plan: Plan): string {
    return `${this.i18n.num(this.activeCount(plan))} · ${this.i18n.num(this.publishedCount(plan))}`;
  }

  editFromDetail(): void {
    const plan = this.detail;
    this.detail = null;
    if (plan) {
      this.openForm(plan);
    }
  }

  openForm(plan: Plan | null): void {
    this.errors = {};
    this.benefitErrors = {};
    this.benefitListError = '';
    this.saveError = '';
    if (!plan) {
      this.form = {
        id: null,
        merchantId: this.scope.hasMerchant ? this.scope.merchantId : '',
        nameAr: '',
        nameEn: '',
        descAr: '',
        descEn: '',
        durationDays: 30,
        price: null,
        active: true,
        assignmentMode: 'both',
        lowStockThreshold: 0,
        benefits: [emptyBenefit(1)],
        cardCoverImageUrl: '',
        primaryColor: '',
      };
      this.loadCategories(this.form.merchantId);
      return;
    }
    this.formLoading = true;
    this.form = null;
    this.api.plan(plan.id).subscribe({
      next: (detail) => {
        this.formLoading = false;
        this.form = {
          id: detail.id,
          merchantId: detail.merchantId,
          nameAr: detail.name.ar,
          nameEn: detail.name.en,
          descAr: detail.description.ar,
          descEn: detail.description.en,
          durationDays: detail.durationDays,
          price: detail.price,
          active: detail.status === 'active',
          assignmentMode: detail.assignmentMode,
          lowStockThreshold: detail.lowStockThreshold,
          benefits: detail.benefits.map(benefitInput),
          cardCoverImageUrl: detail.cardCoverImageUrl ?? '',
          primaryColor: detail.primaryColor ?? '',
        };
        this.loadCategories(detail.merchantId);
      },
      error: (error: unknown) => {
        this.formLoading = false;
        this.toast.error(asApiError(error).message);
      },
    });
  }

  async toggle(plan: Plan, active: boolean): Promise<void> {
    if (await this.ops.setPlanActive(plan, active)) {
      this.list.reload();
    }
  }

  async remove(plan: Plan): Promise<void> {
    if (!this.session.isMerchant) return;
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t('plans.deleteTitle'),
      message: this.i18n.t('plans.deleteMsg'),
      details: [{ label: this.i18n.t('common.plan'), value: this.i18n.loc(plan.name) }],
      tone: 'danger',
      reason: 'none',
      confirmLabel: this.i18n.t('plans.delete'),
      run: () => this.api.deletePlan(plan.id),
    });
    if (confirmed) {
      this.toast.success(this.i18n.t('plans.delete'));
      this.list.reload();
    }
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving) {
      return;
    }
    const required = this.i18n.t('validation.required');
    const errors: Record<string, string> = {};
    if (!f.id && !f.merchantId) {
      errors['merchantId'] = this.i18n.t('validation.merchantContext');
    }
    if (!f.nameAr.trim()) {
      errors['nameAr'] = required;
    }
    if (!f.nameEn.trim()) {
      errors['nameEn'] = required;
    }
    if (!f.durationDays || f.durationDays < 1 || !Number.isInteger(f.durationDays)) {
      errors['durationDays'] = this.i18n.t('validation.positiveInt');
    }
    if (!f.price || f.price <= 0) {
      errors['price'] = this.i18n.t('validation.positive');
    }
    if (f.lowStockThreshold === null || f.lowStockThreshold < 0 || !Number.isInteger(Number(f.lowStockThreshold))) {
      errors['lowStock'] = this.i18n.t('validation.positiveIntOrZero');
    }
    if (f.cardCoverImageUrl.trim() && !httpsImageUrl(f.cardCoverImageUrl)) {
      errors['cardCoverImageUrl'] = this.i18n.t('validation.imageUrl');
    }
    if (!hexColor(f.primaryColor)) {
      errors['primaryColor'] = this.i18n.t('validation.hexColor');
    }
    const benefitCheck = validateBenefits(this.i18n, f.benefits, f.active);
    this.errors = errors;
    this.benefitErrors = benefitCheck.rows;
    this.benefitListError = benefitCheck.list;
    if (Object.keys(errors).length || Object.keys(benefitCheck.rows).length || benefitCheck.list) {
      return;
    }
    const input: PlanInput = {
      merchantId: f.merchantId,
      name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      durationDays: Number(f.durationDays),
      price: Number(f.price),
      active: f.active,
      assignmentMode: f.assignmentMode,
      lowStockThreshold: Number(f.lowStockThreshold),
      benefits: f.benefits.map(cleanBenefit),
      cardCoverImageUrl: f.cardCoverImageUrl.trim() || null,
      primaryColor: f.primaryColor.trim() || null,
    };
    this.saving = true;
    this.saveError = '';
    this.api.savePlan(f.id, input).subscribe({
      next: (result) => {
        this.saving = false;
        this.form = null;
        this.toast.success(result.message || this.i18n.t(f.id ? 'toast.planUpdated' : 'toast.planCreated'));
        this.list.reload();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message || this.i18n.t('error.generic');
      },
    });
  }
}
