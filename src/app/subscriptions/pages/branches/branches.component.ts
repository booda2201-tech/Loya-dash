import { Component, DestroyRef, OnInit } from '@angular/core';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { BranchRecord } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { MenuAction } from '../../ui/menu.component';
import { ViewStyleService } from '../../ui/luxe.components';
import { TableCol } from '../../ui/table.component';

interface BranchForm {
  merchantId: string;
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
  phone: string;
  active: boolean;
}

const PHONE = /^\+?[\d\s-]{7,20}$/;

/** Branches of the signed-in merchant (Super Admin sees the merchant chosen in the scope bar). */
@Component({
  selector: 'sx-branches-page',
  template: `
    <div class="sx-page page-teal">
      <sx-head [title]="'branches.title' | t" [subtitle]="'branches.subtitle' | t" icon="store" [count]="list.total ? (list.total | snum) : ''">
        <button *ngIf="session.isMerchant" type="button" class="btn" (click)="openForm(null)"><sx-icon name="plus"></sx-icon>{{ 'branches.add' | t }}</button>
      </sx-head>

      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'branches.search' | t" />
        </label>
        <sx-view-style></sx-view-style>
      </div></div>

      <sx-table class="is-gallery" [attr.data-view]="view.value" [list]="list" [cols]="cols">
        <ng-template #card let-row>
          <article class="sx-rec is-ribbon has-menu" [class.is-quiet]="!row.active">
            <div class="sx-rec-top">
              <span class="sx-rec-mark is-solid"><sx-icon name="store"></sx-icon></span>
              <div class="sx-rec-title"><b>{{ row.name | loc }}</b><small *ngIf="session.isAdmin">{{ row.merchant | loc }}</small></div>
              <sx-badge class="sx-rec-end" kind="account" [value]="row.active ? 'enabled' : 'disabled'"></sx-badge>
            </div>
            <dl class="sx-rec-facts">
              <div class="is-wide"><dt>{{ 'branches.address' | t }}</dt><dd>{{ (row.address | loc) || '—' }}</dd></div>
              <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ row.phone || '—' }}</span></dd></div>
              <div><dt>{{ 'common.status' | t }}</dt><dd>{{ ('status.account.' + (row.active ? 'enabled' : 'disabled')) | t }}</dd></div>
            </dl>
            <footer class="sx-rec-foot">
              <span></span>
              <div class="sx-row-actions" *ngIf="session.isMerchant">
                <button type="button" class="btn btn-icon" [attr.title]="'common.edit' | t" [attr.aria-label]="'common.edit' | t" (click)="openForm(row)"><sx-icon name="edit"></sx-icon></button>
                <sx-menu [actions]="menuFor(row)" (pick)="onMenu(row, $event)"></sx-menu>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [drawer]="true" [open]="!!form" [title]="(editing ? 'branches.edit' : 'branches.add') | t" size="md" [busy]="saving" (closed)="closeForm()">
        <form class="sx-form" id="branch-form" *ngIf="form as f" (ngSubmit)="save()" novalidate>
          <div class="sx-form-grid">
            <div class="sx-field">
              <label for="br-ar">{{ 'branches.nameAr' | t }} *</label>
              <input id="br-ar" class="sx-input" name="nameAr" dir="rtl" [(ngModel)]="f.nameAr" [disabled]="saving" autocomplete="off" />
              <small class="sx-error" *ngIf="errors['nameAr']">{{ errors['nameAr'] }}</small>
            </div>
            <div class="sx-field">
              <label for="br-en">{{ 'branches.nameEn' | t }} *</label>
              <input id="br-en" class="sx-input" name="nameEn" dir="ltr" [(ngModel)]="f.nameEn" [disabled]="saving" autocomplete="off" />
              <small class="sx-error" *ngIf="errors['nameEn']">{{ errors['nameEn'] }}</small>
            </div>
            <div class="sx-field">
              <label for="br-addr-ar">{{ 'branches.addressAr' | t }}</label>
              <input id="br-addr-ar" class="sx-input" name="addressAr" dir="rtl" [(ngModel)]="f.addressAr" [disabled]="saving" autocomplete="off" />
            </div>
            <div class="sx-field">
              <label for="br-addr-en">{{ 'branches.addressEn' | t }}</label>
              <input id="br-addr-en" class="sx-input" name="addressEn" dir="ltr" [(ngModel)]="f.addressEn" [disabled]="saving" autocomplete="off" />
            </div>
            <div class="sx-field">
              <label for="br-phone">{{ 'common.phone' | t }}</label>
              <input id="br-phone" class="sx-input" name="phone" dir="ltr" inputmode="tel" [(ngModel)]="f.phone" [disabled]="saving" autocomplete="off" />
              <small class="sx-error" *ngIf="errors['phone']">{{ errors['phone'] }}</small>
            </div>
            <label class="sx-check">
              <input type="checkbox" name="active" [(ngModel)]="f.active" [disabled]="saving" />
              <span>{{ 'branches.active' | t }}</span>
            </label>
          </div>
          <small class="sx-error" *ngIf="errors['merchantId']">{{ errors['merchantId'] }}</small>
          <div class="sx-banner tone-bad" *ngIf="saveError as err" role="alert"><sx-icon name="xCircle"></sx-icon><span>{{ err.message }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="closeForm()" [disabled]="saving">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="branch-form" class="btn" [disabled]="saving"><i class="sx-spinner" *ngIf="saving"></i>{{ saving ? ('common.working' | t) : ('common.save' | t) }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class BranchesPageComponent implements OnInit {
  readonly list: PagedList<BranchRecord>;
  cols: TableCol[] = [];
  form: BranchForm | null = null;
  editing: BranchRecord | null = null;
  errors: Record<string, string> = {};
  saving = false;
  saveError: ApiError | null = null;
  private readonly menus = new Map<string, MenuAction[]>();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    readonly session: SubSessionService,
    readonly view: ViewStyleService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.branches(query), destroyRef, scope, { merchant: true });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'name', label: t('common.name') },
      { key: 'address', label: t('branches.address'), hide: 'md' },
      { key: 'phone', label: t('common.phone'), hide: 'md' },
      { key: 'status', label: t('common.status') },
    ];
    this.list.start();
  }

  openForm(row: BranchRecord | null): void {
    if (!this.session.isMerchant) {
      return;
    }
    this.editing = row;
    this.errors = {};
    this.saveError = null;
    this.form = row
      ? {
          merchantId: row.merchantId,
          nameAr: row.name.ar,
          nameEn: row.name.en,
          addressAr: row.address.ar,
          addressEn: row.address.en,
          phone: row.phone,
          active: row.active,
        }
      : {
          merchantId: this.scope.hasMerchant ? this.scope.merchantId : '',
          nameAr: '',
          nameEn: '',
          addressAr: '',
          addressEn: '',
          phone: '',
          active: true,
        };
  }

  menuFor(row: BranchRecord): MenuAction[] {
    const key = `${row.active}:${this.session.isMerchant}`;
    let actions = this.menus.get(key);
    if (!actions) {
      actions = [
        row.active
          ? { id: 'deactivate', label: 'branches.deactivate', icon: 'pause', tone: 'warn' as const }
          : { id: 'activate', label: 'branches.activate', icon: 'play', tone: 'ok' as const },
        ...(this.session.isMerchant ? [{ id: 'delete', label: 'branches.delete', icon: 'xCircle', tone: 'danger' as const }] : []),
      ];
      this.menus.set(key, actions);
    }
    return actions;
  }

  onMenu(row: BranchRecord, action: MenuAction): void {
    if (action.id === 'delete') void this.remove(row);
    else void this.toggle(row, action.id === 'activate');
  }

  /** Flips the active flag through the same upsert the edit form uses, keeping every other field. */
  async toggle(row: BranchRecord, active: boolean): Promise<void> {
    if (!this.session.isMerchant) return;
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t(active ? 'branches.activate' : 'branches.deactivate'),
      message: this.i18n.loc(row.name),
      tone: active ? 'default' : 'warn',
      reason: 'none',
      confirmLabel: this.i18n.t(active ? 'branches.activate' : 'branches.deactivate'),
      run: () =>
        this.api.saveBranch(row.id, {
          merchantId: row.merchantId,
          name: row.name,
          address: row.address,
          phone: row.phone,
          active,
        }),
    });
    if (!confirmed) return;
    this.toast.success(this.i18n.t('branches.statusSaved'));
    this.lookups.reset();
    this.lookups.load().subscribe();
    this.list.reload();
  }

  async remove(row: BranchRecord): Promise<void> {
    if (!this.session.isMerchant) return;
    const removed = await this.dialog.confirm({
      title: this.i18n.t('branches.deleteTitle'),
      message: this.i18n.t('branches.deleteMsg'),
      details: [{ label: this.i18n.t('common.branch'), value: this.i18n.loc(row.name) }],
      tone: 'danger',
      irreversible: true,
      reason: 'none',
      confirmLabel: this.i18n.t('branches.delete'),
      run: () => this.api.deleteBranch(row.id),
    });
    if (!removed) return;
    this.toast.success(this.i18n.t('toast.branchDeleted'));
    this.list.reload();
  }

  closeForm(): void {
    if (!this.saving) {
      this.form = null;
    }
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving || !this.session.isMerchant) {
      return;
    }
    const t = (key: string) => this.i18n.t(key);
    const errors: Record<string, string> = {};
    if (f.nameAr.trim().length < 2) {
      errors['nameAr'] = t('validation.required');
    }
    if (f.nameEn.trim().length < 2) {
      errors['nameEn'] = t('validation.required');
    }
    if (f.phone.trim() && !PHONE.test(f.phone.trim())) {
      errors['phone'] = t('validation.phone');
    }
    if (!this.session.isMerchant && !f.merchantId) {
      errors['merchantId'] = t('validation.merchantContext');
    }
    this.errors = errors;
    if (Object.keys(errors).length) {
      return;
    }
    this.saving = true;
    this.saveError = null;
    this.api
      .saveBranch(this.editing?.id ?? null, {
        merchantId: f.merchantId,
        name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
        address: { ar: f.addressAr.trim(), en: f.addressEn.trim() },
        phone: f.phone.trim(),
        active: f.active,
      })
      .subscribe({
        next: (result) => {
          this.saving = false;
          this.form = null;
          this.toast.success(result.message || t(this.editing ? 'toast.branchUpdated' : 'toast.branchCreated'));
          // Branch pickers elsewhere read the reference data, so it is reloaded with the change.
          this.lookups.reset();
          this.lookups.load().subscribe();
          this.list.reload();
        },
        error: (error: unknown) => {
          this.saving = false;
          this.saveError = asApiError(error);
        },
      });
  }
}
