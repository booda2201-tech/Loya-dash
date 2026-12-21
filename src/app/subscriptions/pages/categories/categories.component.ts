import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { httpsImageUrl } from '../../core/marketing';
import { SubscriptionCategory, SubscriptionCategoryInput } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { TableCol } from '../../ui/table.component';

interface CategoryForm {
  id: string | null;
  merchantId: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  sortOrder: number | null;
  isActive: boolean;
  imageUrl: string;
  clearImageUrl: boolean;
  loadedImageUrl: string;
}

@Component({
  selector: 'sx-categories-page',
  template: `
    <div class="sx-page page-pink">
      <sx-head [title]="'categories.title' | t" [subtitle]="'categories.subtitle' | t" icon="tag" [count]="list.total ? (list.total | snum) : ''">
        <button type="button" class="btn" (click)="openForm(null)"><sx-icon name="plus"></sx-icon>{{ 'categories.create' | t }}</button>
      </sx-head>
      <sx-scope></sx-scope>
      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'categories.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['isActive']" (ngModelChange)="list.setFilter('isActive', $event)"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="sortOptions" [ngModel]="list.filters['sortBy']" (ngModelChange)="list.setFilter('sortBy', $event)"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="dirOptions" [ngModel]="list.filters['sortDir']" (ngModelChange)="list.setFilter('sortDir', $event)"></app-pick></div>
      </div></div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <strong *ngSwitchCase="'name'">{{ row.name | loc }}</strong>
            <span *ngSwitchCase="'merchant'">{{ merchantName(row.merchantId) }}</span>
            <span *ngSwitchCase="'sortOrder'">{{ row.sortOrder | snum }}</span>
            <sx-image-preview *ngSwitchCase="'image'" [url]="row.imageUrl"></sx-image-preview>
            <sx-badge *ngSwitchCase="'status'" kind="plan" [value]="row.isActive ? 'active' : 'inactive'"></sx-badge>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
          <button *ngIf="row.isActive" type="button" class="btn btn-icon" [attr.aria-label]="'categories.deactivate' | t" (click)="toggle(row, false)"><sx-icon name="pause"></sx-icon></button>
          <button *ngIf="!row.isActive" type="button" class="btn btn-icon" [attr.aria-label]="'categories.activate' | t" (click)="toggle(row, true)"><sx-icon name="play"></sx-icon></button>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec" [class.is-quiet]="!row.isActive">
            <div class="sx-rec-top">
              <span class="sx-rec-mark"><sx-icon name="tag"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.name | loc }}</b><small *ngIf="session.isAdmin">{{ merchantName(row.merchantId) }}</small></div>
              <sx-badge class="sx-rec-end" kind="plan" [value]="row.isActive ? 'active' : 'inactive'"></sx-badge>
            </div>
            <sx-image-preview [url]="row.imageUrl"></sx-image-preview>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'categories.sortOrder' | t }}</dt><dd>{{ row.sortOrder | snum }}</dd></div>
            </dl>
            <footer class="sx-rec-foot">
              <span></span>
              <div class="sx-row-actions">
                <button type="button" class="btn btn-icon" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
                <button *ngIf="row.isActive" type="button" class="btn btn-icon" [attr.aria-label]="'categories.deactivate' | t" (click)="toggle(row, false)"><sx-icon name="pause"></sx-icon></button>
                <button *ngIf="!row.isActive" type="button" class="btn btn-icon" [attr.aria-label]="'categories.activate' | t" (click)="toggle(row, true)"><sx-icon name="play"></sx-icon></button>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!form || formLoading" [title]="(form?.id ? 'categories.edit' : 'categories.create') | t" size="lg" [busy]="saving || formLoading" (closed)="closeForm()">
        <p class="sx-hint" *ngIf="formLoading">{{ 'common.loading' | t }}</p>
        <form *ngIf="form as f" id="category-form" class="sx-form" (ngSubmit)="save()" novalidate>
          <h3 class="sx-section-title">{{ 'forms.basic' | t }}</h3>
          <div class="sx-field" *ngIf="!f.id && session.isAdmin">
            <label>{{ 'common.merchant' | t }} *</label>
            <app-pick [options]="merchantOptions" [(ngModel)]="f.merchantId" name="merchant" [placeholder]="'common.choose' | t"></app-pick>
            <small class="sx-error" *ngIf="errors['merchantId']">{{ errors['merchantId'] }}</small>
          </div>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'categories.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="f.nameAr" [disabled]="saving" /><small class="sx-error" *ngIf="errors['nameAr']">{{ errors['nameAr'] }}</small></div>
            <div class="sx-field"><label>{{ 'categories.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="f.nameEn" [disabled]="saving" /><small class="sx-error" *ngIf="errors['nameEn']">{{ errors['nameEn'] }}</small></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><textarea class="sx-input" rows="2" dir="rtl" name="descAr" [(ngModel)]="f.descAr" [disabled]="saving"></textarea><small class="sx-error" *ngIf="errors['descAr']">{{ errors['descAr'] }}</small></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><textarea class="sx-input" rows="2" dir="ltr" name="descEn" [(ngModel)]="f.descEn" [disabled]="saving"></textarea><small class="sx-error" *ngIf="errors['descEn']">{{ errors['descEn'] }}</small></div>
            <div class="sx-field"><label>{{ 'categories.sortOrder' | t }} *</label><input class="sx-input" type="number" min="0" step="1" name="sortOrder" [(ngModel)]="f.sortOrder" [disabled]="saving" /><small class="sx-error" *ngIf="errors['sortOrder']">{{ errors['sortOrder'] }}</small></div>
            <div class="sx-field" *ngIf="!f.id">
              <label>{{ 'common.status' | t }}</label>
              <label class="sx-check"><input type="checkbox" name="isActive" [(ngModel)]="f.isActive" [disabled]="saving" /><span>{{ 'categories.active' | t }}</span></label>
            </div>
            <p class="sx-hint" *ngIf="f.id">{{ 'categories.statusHint' | t }}</p>
          </div>
          <h3 class="sx-section-title">{{ 'forms.marketing' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field">
              <label>{{ 'marketing.imageUrl' | t }}</label>
              <input class="sx-input" dir="ltr" name="imageUrl" [ngModel]="f.imageUrl" (ngModelChange)="onImage($event)" [disabled]="saving" />
              <p class="sx-hint">{{ 'marketing.imageHint' | t }}</p>
              <small class="sx-error" *ngIf="errors['imageUrl']">{{ errors['imageUrl'] }}</small>
              <button *ngIf="f.imageUrl || f.loadedImageUrl" type="button" class="btn btn-ghost" (click)="clearImage()" [disabled]="saving">{{ 'marketing.clearImage' | t }}</button>
            </div>
            <sx-image-preview [url]="f.clearImageUrl ? '' : f.imageUrl"></sx-image-preview>
          </div>
          <div class="sx-banner tone-bad" *ngIf="saveError" role="alert"><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="closeForm()" [disabled]="saving">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="category-form" class="btn" [disabled]="saving || formLoading">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class CategoriesPageComponent implements OnInit {
  readonly list: PagedList<SubscriptionCategory>;
  cols: TableCol[] = [];
  statusOptions: PickOption[] = [];
  sortOptions: PickOption[] = [];
  dirOptions: PickOption[] = [];
  merchantOptions: PickOption[] = [];
  form: CategoryForm | null = null;
  formLoading = false;
  saving = false;
  saveError = '';
  errors: Record<string, string> = {};

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly dialog: DialogService,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.categories(query), destroyRef, scope, { merchant: true }, { isActive: 'all', sortBy: 'sortOrder', sortDir: 'asc' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => undefined);
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'name', label: t('common.name') },
      ...(this.session.isAdmin ? [{ key: 'merchant', label: t('common.merchant'), hide: 'md' as const }] : []),
      { key: 'sortOrder', label: t('categories.sortOrder'), nowrap: true },
      { key: 'image', label: t('categories.image'), hide: 'lg' },
      { key: 'status', label: t('common.status') },
    ];
    this.statusOptions = [
      { value: 'all', label: t('common.allStatuses') },
      { value: 'true', label: t('categories.active') },
      { value: 'false', label: t('categories.inactive') },
    ];
    this.sortOptions = ['sortOrder', 'nameAr', 'nameEn', 'createdAt', 'isActive'].map((value) => ({ value, label: t(`categories.sort.${value}`) }));
    this.dirOptions = [
      { value: 'asc', label: t('categories.sortAsc') },
      { value: 'desc', label: t('categories.sortDesc') },
    ];
    this.lookups.load().subscribe(() => (this.merchantOptions = this.lookups.merchantOptions(false)));
    this.list.start();
  }

  merchantName(merchantId: string): string {
    const merchant = this.lookups.merchant(merchantId);
    return merchant ? this.i18n.loc(merchant.name) : '—';
  }

  openForm(row: SubscriptionCategory | null): void {
    this.errors = {};
    this.saveError = '';
    if (!row) {
      this.form = {
        id: null,
        merchantId: this.scope.hasMerchant ? this.scope.merchantId : '',
        nameAr: '',
        nameEn: '',
        descAr: '',
        descEn: '',
        sortOrder: 0,
        isActive: true,
        imageUrl: '',
        clearImageUrl: false,
        loadedImageUrl: '',
      };
      return;
    }
    this.formLoading = true;
    this.form = null;
    this.api.category(row.id).subscribe({
      next: (detail) => {
        this.formLoading = false;
        this.form = {
          id: detail.id,
          merchantId: detail.merchantId,
          nameAr: detail.name.ar,
          nameEn: detail.name.en,
          descAr: detail.description.ar,
          descEn: detail.description.en,
          sortOrder: detail.sortOrder,
          isActive: detail.isActive,
          imageUrl: detail.imageUrl ?? '',
          clearImageUrl: false,
          loadedImageUrl: detail.imageUrl ?? '',
        };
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

  async toggle(row: SubscriptionCategory, active: boolean): Promise<void> {
    if (!active) {
      const confirmed = await this.dialog.confirm({
        title: this.i18n.t('categories.deactivateTitle'),
        message: this.i18n.t('categories.deactivateMsg'),
        tone: 'warn',
        reason: 'none',
        confirmLabel: this.i18n.t('categories.deactivate'),
        run: () => this.api.setCategoryActive(row.id, false),
      });
      if (confirmed) this.list.reload();
      return;
    }
    this.api.setCategoryActive(row.id, true).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('categories.saved'));
        this.list.reload();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving) return;
    const required = this.i18n.t('validation.required');
    const errors: Record<string, string> = {};
    if (!f.id && this.session.isAdmin && !f.merchantId) errors['merchantId'] = this.i18n.t('validation.merchantContext');
    if (!f.nameAr.trim()) errors['nameAr'] = required;
    if (!f.nameEn.trim()) errors['nameEn'] = required;
    if (f.nameAr.trim().length > 150) errors['nameAr'] = this.i18n.t('validation.maxLength');
    if (f.nameEn.trim().length > 150) errors['nameEn'] = this.i18n.t('validation.maxLength');
    if (f.descAr.trim().length > 1000) errors['descAr'] = this.i18n.t('validation.maxLength');
    if (f.descEn.trim().length > 1000) errors['descEn'] = this.i18n.t('validation.maxLength');
    if (f.sortOrder === null || !Number.isInteger(Number(f.sortOrder)) || Number(f.sortOrder) < 0) {
      errors['sortOrder'] = this.i18n.t('validation.positiveIntOrZero');
    }
    if (f.clearImageUrl && f.imageUrl.trim()) errors['imageUrl'] = this.i18n.t('validation.clearConflict');
    else if (!f.clearImageUrl && f.imageUrl.trim() && !httpsImageUrl(f.imageUrl)) errors['imageUrl'] = this.i18n.t('validation.imageUrl');
    this.errors = errors;
    if (Object.keys(errors).length) return;

    const imageChanged = f.imageUrl.trim() !== f.loadedImageUrl;
    const input: SubscriptionCategoryInput = {
      merchantId: f.merchantId,
      name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      sortOrder: Number(f.sortOrder),
      isActive: f.isActive,
    };
    if (f.clearImageUrl) input.clearImageUrl = true;
    else if (!f.id && f.imageUrl.trim()) input.imageUrl = f.imageUrl.trim();
    else if (f.id && imageChanged && f.imageUrl.trim()) input.imageUrl = f.imageUrl.trim();

    this.saving = true;
    this.saveError = '';
    this.api.saveCategory(f.id, input).subscribe({
      next: () => {
        this.saving = false;
        this.closeForm();
        this.toast.success(this.i18n.t('categories.saved'));
        this.list.reload();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
  }
}
