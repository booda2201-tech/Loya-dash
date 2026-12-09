import { Component, DestroyRef, OnInit } from '@angular/core';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Plan, PlanInput } from '../../core/models';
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
  benefitAr: string;
  benefitEn: string;
  durationDays: number | null;
  price: number | null;
}

const EMPTY_FORM: PlanForm = {
  id: null,
  merchantId: '',
  nameAr: '',
  nameEn: '',
  descAr: '',
  descEn: '',
  benefitAr: '',
  benefitEn: '',
  durationDays: 30,
  price: null,
};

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

      <sx-table [list]="list" [cols]="cols">
        <ng-template #card let-row>
          <article class="sx-rec is-click" [class.is-quiet]="row.status === 'inactive'" tabindex="0" (click)="view(row)" (keydown.enter)="view(row)">
            <div class="sx-rec-top">
              <i class="sx-rec-mark" aria-hidden="true">{{ (row.name | loc).charAt(0) }}</i>
              <div class="sx-rec-title"><b>{{ row.name | loc }}</b><small>{{ row.merchant | loc }}</small></div>
              <sx-badge *ngIf="session.isAdmin" class="sx-rec-end" kind="plan" [value]="row.status"></sx-badge>
            </div>
            <div class="sx-rec-price"><b class="sx-num">{{ row.price | money }}</b><span>/ {{ 'common.days' | t: { n: row.durationDays } }}</span></div>
            <p class="sx-rec-note" *ngIf="row.description | loc">{{ row.description | loc }}</p>
            <dl class="sx-rec-facts">
              <div class="is-wide"><dt>{{ 'plans.dailyBenefit' | t }}</dt><dd>{{ (row.dailyBenefit | loc) || '—' }}</dd></div>
            </dl>
            <footer class="sx-rec-foot">
              <span>{{ 'common.created' | t }}: {{ row.createdAt | sdate }}</span>
              <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="view(row)"><sx-icon name="eye"></sx-icon></button>
                <ng-container *appCan="'plans.manage'">
                  <button type="button" class="btn btn-icon" [attr.title]="'common.edit' | t" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
                  <button *ngIf="row.status === 'active'" type="button" class="btn btn-icon is-warn" [attr.title]="'plans.deactivate' | t" [attr.aria-label]="'plans.deactivate' | t" (click)="toggle(row, false)"><sx-icon name="pause"></sx-icon></button>
                  <button *ngIf="row.status === 'inactive'" type="button" class="btn btn-icon is-ok" [attr.title]="'plans.activate' | t" [attr.aria-label]="'plans.activate' | t" (click)="toggle(row, true)"><sx-icon name="play"></sx-icon></button>
                </ng-container>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <!-- Details -->
      <sx-modal [open]="!!detail" [title]="(detail?.name | loc) || ''" size="md" (closed)="detail = null">
        <ng-container *ngIf="detail as plan">
          <div class="sx-detail-head">
            <sx-badge kind="plan" [value]="plan.status"></sx-badge>
            <span>{{ plan.merchant | loc }}</span>
          </div>
          <p class="sx-lead">{{ plan.description | loc }}</p>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: plan.durationDays } }}</dd></div>
            <div><dt>{{ 'common.price' | t }}</dt><dd>{{ plan.price | money }}</dd></div>
            <div><dt>{{ 'plans.dailyBenefit' | t }}</dt><dd>{{ plan.dailyBenefit | loc }}</dd></div>
            <div *appCan="'plans.manage'"><dt>{{ 'plans.activeSubs' | t }}</dt><dd>{{ plan.activeSubscriptions | snum }}</dd></div>
            <div><dt>{{ 'common.created' | t }}</dt><dd>{{ plan.createdAt | sdate }}</dd></div>
          </dl>
          <div class="sx-banner tone-info" *ngIf="plan.status === 'inactive'">
            <sx-icon name="info"></sx-icon><span>{{ 'plans.inactiveNote' | t }}</span>
          </div>
        </ng-container>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="detail = null">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>

      <!-- Create / edit -->
      <sx-modal [open]="!!form" [title]="(form?.id ? 'plans.edit' : 'plans.create') | t" size="lg" [busy]="saving" (closed)="form = null">
        <form *ngIf="form as f" id="plan-form" (ngSubmit)="save()" novalidate class="sx-form">
          <div class="sx-field" *ngIf="!f.id">
            <label>{{ 'common.merchant' | t }} *</label>
            <app-pick [options]="merchantOptions" [(ngModel)]="f.merchantId" name="merchant" [placeholder]="'common.choose' | t"></app-pick>
            <small class="sx-error" *ngIf="errors['merchantId']">{{ errors['merchantId'] }}</small>
          </div>
          <div class="sx-form-grid">
            <div class="sx-field"><label for="p-name-ar">{{ 'plans.nameAr' | t }} *</label><input id="p-name-ar" class="sx-input" name="nameAr" [(ngModel)]="f.nameAr" [disabled]="saving" dir="rtl" /><small class="sx-error" *ngIf="errors['nameAr']">{{ errors['nameAr'] }}</small></div>
            <div class="sx-field"><label for="p-name-en">{{ 'plans.nameEn' | t }} *</label><input id="p-name-en" class="sx-input" name="nameEn" [(ngModel)]="f.nameEn" [disabled]="saving" dir="ltr" /><small class="sx-error" *ngIf="errors['nameEn']">{{ errors['nameEn'] }}</small></div>
            <div class="sx-field"><label for="p-desc-ar">{{ 'plans.descAr' | t }}</label><textarea id="p-desc-ar" class="sx-input" rows="2" name="descAr" [(ngModel)]="f.descAr" [disabled]="saving" dir="rtl"></textarea></div>
            <div class="sx-field"><label for="p-desc-en">{{ 'plans.descEn' | t }}</label><textarea id="p-desc-en" class="sx-input" rows="2" name="descEn" [(ngModel)]="f.descEn" [disabled]="saving" dir="ltr"></textarea></div>
            <div class="sx-field"><label for="p-ben-ar">{{ 'plans.benefitAr' | t }}</label><input id="p-ben-ar" class="sx-input" name="benefitAr" [(ngModel)]="f.benefitAr" [disabled]="saving" dir="rtl" /></div>
            <div class="sx-field"><label for="p-ben-en">{{ 'plans.benefitEn' | t }}</label><input id="p-ben-en" class="sx-input" name="benefitEn" [(ngModel)]="f.benefitEn" [disabled]="saving" dir="ltr" /></div>
            <div class="sx-field"><label for="p-days">{{ 'plans.duration' | t }} ({{ 'common.daysUnit' | t }}) *</label><input id="p-days" class="sx-input" type="number" min="1" name="days" [(ngModel)]="f.durationDays" [disabled]="saving" /><small class="sx-error" *ngIf="errors['durationDays']">{{ errors['durationDays'] }}</small></div>
            <div class="sx-field"><label for="p-price">{{ 'common.price' | t }} ({{ 'common.currency' | t }}) *</label><input id="p-price" class="sx-input" type="number" min="1" name="price" [(ngModel)]="f.price" [disabled]="saving" /><small class="sx-error" *ngIf="errors['price']">{{ errors['price'] }}</small></div>
          </div>
          <div class="sx-banner tone-warn" *ngIf="f.id"><sx-icon name="info"></sx-icon><span>{{ 'plans.editNote' | t }}</span></div>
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
  merchantOptions: PickOption[] = [];
  detail: Plan | null = null;
  form: PlanForm | null = null;
  saving = false;
  saveError = '';
  errors: Record<string, string> = {};

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly ops: SubOpsService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    destroyRef: DestroyRef,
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
      { key: 'benefit', label: t('plans.dailyBenefit'), hide: 'md' },
      ...(this.session.isAdmin ? [{ key: 'status', label: t('common.status') }] : []),
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'active', label: t('status.plan.active') },
      { value: 'inactive', label: t('status.plan.inactive') },
    ];
    this.lookups.load().subscribe(() => (this.merchantOptions = this.lookups.merchantOptions(false)));
    this.list.start();
  }

  view(plan: Plan): void {
    this.detail = plan;
  }

  openForm(plan: Plan | null): void {
    this.errors = {};
    this.saveError = '';
    this.form = plan
      ? {
          id: plan.id,
          merchantId: plan.merchantId,
          nameAr: plan.name.ar,
          nameEn: plan.name.en,
          descAr: plan.description.ar,
          descEn: plan.description.en,
          benefitAr: plan.dailyBenefit.ar,
          benefitEn: plan.dailyBenefit.en,
          durationDays: plan.durationDays,
          price: plan.price,
        }
      : { ...EMPTY_FORM, merchantId: this.scope.hasMerchant ? this.scope.merchantId : '' };
  }

  async toggle(plan: Plan, active: boolean): Promise<void> {
    if (await this.ops.setPlanActive(plan, active)) {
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
    this.errors = errors;
    if (Object.keys(errors).length) {
      return;
    }
    const input: PlanInput = {
      merchantId: f.merchantId,
      name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      dailyBenefit: { ar: f.benefitAr.trim(), en: f.benefitEn.trim() },
      durationDays: Number(f.durationDays),
      price: Number(f.price),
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
