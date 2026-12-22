import { Component, DestroyRef, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { Offer, Plan, UsageGroup, UsageGroupInput, USAGE_LIMIT_TYPES, UsageLimitType } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';
import { MenuAction } from '../../ui/menu.component';

interface MemberChoice {
  key: string;
  label: string;
  planBenefitId: string | null;
  offerId: string | null;
}

interface GroupForm {
  id: string | null;
  merchantId: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  members: string[];
}

const SHARED_LIMITS = USAGE_LIMIT_TYPES.filter((value) => value !== 'unlimited');

@Component({
  selector: 'sx-shared-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'shared.title' | t" [subtitle]="('shared.subtitle' | t) + ' ' + ('shared.rules' | t)" icon="gift" [count]="list.total ? (list.total | snum) : ''">
        <button type="button" class="btn" (click)="open(null)"><sx-icon name="plus"></sx-icon>{{ 'shared.create' | t }}</button>
      </sx-head>
      <div class="sx-toolbar card"><div class="sx-filters">
        <div class="sx-field is-inline"><app-pick [options]="activeOptions" [ngModel]="list.filters['active']" (ngModelChange)="list.setFilter('active', $event)" [placeholder]="'common.status' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="limitFilterOptions" [ngModel]="list.filters['usageLimitType']" (ngModelChange)="list.setFilter('usageLimitType', $event)" [placeholder]="'benefit.limitType' | t"></app-pick></div>
        <button type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
      </div></div>
      <sx-state *ngIf="list.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="list.reload()"></sx-state>
      <sx-state *ngIf="list.empty" code="EMPTY"></sx-state>
      <div class="sx-table-card card" *ngIf="!list.error && list.items.length">
        <div class="sx-scroll">
          <table class="sx-table">
            <thead>
              <tr>
                <th>{{ 'common.name' | t }}</th>
                <th>{{ 'common.status' | t }}</th>
                <th>{{ 'shared.allowance' | t }}</th>
                <th>{{ 'shared.member' | t }}</th>
                <th class="col-actions">{{ 'common.actions' | t }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let group of list.items">
                <td><strong>{{ group.name | loc }}</strong></td>
                <td><sx-badge kind="plan" [value]="group.active ? 'active' : 'inactive'"></sx-badge></td>
                <td>{{ ('benefit.limitType.' + group.usageLimitType) | t }} · {{ group.usageLimit | snum }}</td>
                <td>{{ group.members.length ? (group.members.length | snum) : ('shared.noMembers' | t) }}</td>
                <td class="col-actions">
                  <div class="sx-row-actions">
                    <button type="button" class="btn btn-icon" [attr.title]="'common.edit' | t" [attr.aria-label]="'common.edit' | t" (click)="open(group)"><sx-icon name="edit"></sx-icon></button>
                    <sx-menu [actions]="group.active ? activeMenu : inactiveMenu" (pick)="onMenu(group, $event)"></sx-menu>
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

      <sx-modal [drawer]="true" [open]="!!form" [title]="(form?.id ? 'shared.edit' : 'shared.create') | t" size="lg" [busy]="saving" (closed)="form = null">
        <form *ngIf="form as f" id="group-form" class="sx-form" (ngSubmit)="save()" novalidate>
          <h3 class="sx-section-title">{{ 'forms.identity' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="f.nameAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="f.nameEn" /></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><input class="sx-input" dir="rtl" name="descAr" [(ngModel)]="f.descAr" /></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><input class="sx-input" dir="ltr" name="descEn" [(ngModel)]="f.descEn" /></div>
          </div>
          <h3 class="sx-section-title">{{ 'shared.allowance' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.limitType' | t }}</label><app-pick [options]="limitOptions" name="limitType" [(ngModel)]="f.usageLimitType"></app-pick></div>
            <div class="sx-field"><label>{{ 'shared.allowance' | t }} *</label><input class="sx-input" type="number" min="1" name="limit" [(ngModel)]="f.usageLimit" /></div>
          </div>
          <p class="sx-hint">{{ 'shared.currentTerms' | t }}</p>
          <p class="sx-hint">{{ 'shared.paidTerms' | t }}</p>
          <p class="sx-hint">{{ 'shared.memberHint' | t }}</p>
          <div class="sx-checks">
            <label class="sx-check" *ngFor="let choice of choices">
              <input type="checkbox" [checked]="f.members.includes(choice.key)" [disabled]="taken(choice.key) && !f.members.includes(choice.key)" (change)="flip(choice.key)" />
              <span>{{ choice.label }}</span>
            </label>
          </div>
          <p class="sx-hint" *ngIf="!choices.length">{{ 'shared.noChoices' | t }}</p>
          <div class="sx-banner tone-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="form = null">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="group-form" class="btn" [disabled]="saving">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>

      <sx-modal [open]="!!detail" [title]="'shared.details' | t" size="lg" (closed)="detail = null">
        <ng-container *ngIf="detail as group">
          <p class="sx-hint">{{ 'shared.currentTerms' | t }}</p>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.name' | t }}</dt><dd>{{ group.name | loc }}</dd></div>
            <div><dt>{{ 'common.status' | t }}</dt><dd><sx-badge kind="plan" [value]="group.active ? 'active' : 'inactive'"></sx-badge></dd></div>
            <div><dt>{{ 'benefit.limitType' | t }}</dt><dd>{{ ('benefit.limitType.' + group.usageLimitType) | t }}</dd></div>
            <div><dt>{{ 'shared.allowance' | t }}</dt><dd>{{ group.usageLimit | snum }}</dd></div>
          </dl>
          <h3 class="sx-section-title">{{ 'shared.member' | t }}</h3>
          <ul><li *ngFor="let member of group.members">{{ member.nameAr || '—' }}</li></ul>
          <p class="sx-hint" *ngIf="!group.members.length">{{ 'shared.noMembers' | t }}</p>
          <h3 class="sx-section-title">{{ 'shared.relatedPlans' | t }}</h3>
          <p>{{ group.planIds.length ? group.planIds.join(', ') : '—' }}</p>
          <h3 class="sx-section-title">{{ 'shared.paidSnapshots' | t }}</h3>
          <p class="sx-hint">{{ 'shared.paidTerms' | t }}</p>
          <div class="sx-scroll" *ngIf="group.paidSnapshots.length; else noSnap">
            <table class="sx-table">
              <thead><tr><th>{{ 'common.name' | t }}</th><th>{{ 'benefit.limitType' | t }}</th><th>{{ 'shared.allowance' | t }}</th><th>{{ 'shared.member' | t }}</th><th>{{ 'common.dateTime' | t }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let snap of group.paidSnapshots">
                  <td>{{ snap.name | loc }}</td>
                  <td>{{ snap.usageLimitType ? (('benefit.limitType.' + snap.usageLimitType) | t) : '—' }}</td>
                  <td>{{ snap.usageLimit | snum }}</td>
                  <td>{{ snap.memberCount | snum }}</td>
                  <td>{{ snap.snapshottedAt | sdatetime }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ng-template #noSnap><sx-state [compact]="true" code="EMPTY"></sx-state></ng-template>
        </ng-container>
        <div sx-footer><button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button></div>
      </sx-modal>
    </div>
  `,
})
export class SharedGroupsPageComponent implements OnInit {
  readonly list: PagedList<UsageGroup>;
  form: GroupForm | null = null;
  saving = false;
  saveError = '';
  choices: MemberChoice[] = [];
  limitOptions: PickOption[] = [];
  limitFilterOptions: PickOption[] = [];
  activeOptions: PickOption[] = [];
  planOptions: PickOption[] = [];
  detail: UsageGroup | null = null;
  readonly pageSizes: PickOption[] = ['12', '24', '48'].map((value) => ({ value, label: value }));
  readonly activeMenu: MenuAction[] = [
    { id: 'details', label: 'shared.details', icon: 'eye' },
    { id: 'toggle', label: 'plans.deactivate', icon: 'pause', tone: 'warn' },
  ];
  readonly inactiveMenu: MenuAction[] = [
    { id: 'details', label: 'shared.details', icon: 'eye' },
    { id: 'toggle', label: 'plans.activate', icon: 'play', tone: 'ok' },
  ];
  private takenKeys = new Set<string>();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
    private readonly toast: ToastService,
    private readonly lookups: SubLookupsService,
    readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.usageGroups(query), destroyRef, scope, { merchant: true }, { active: 'all', planId: 'all', usageLimitType: 'all' });
  }

  ngOnInit(): void {
    this.limitOptions = SHARED_LIMITS.map((value) => ({ value, label: this.i18n.t(`benefit.limitType.${value}`) }));
    this.limitFilterOptions = [{ value: 'all', label: this.i18n.t('common.allLimitTypes') }, ...this.limitOptions];
    this.activeOptions = [
      { value: 'all', label: this.i18n.t('common.allStatuses') },
      { value: 'true', label: this.i18n.t('status.plan.active') },
      { value: 'false', label: this.i18n.t('status.plan.inactive') },
    ];
    this.lookups.load().subscribe(() => (this.planOptions = this.lookups.planOptions(this.scope.merchantId, true)));
    this.list.start();
  }

  onMenu(group: UsageGroup, action: MenuAction): void {
    if (action.id === 'details') this.view(group);
    else if (action.id === 'toggle') this.toggle(group);
  }

  view(group: UsageGroup): void {
    this.api.usageGroup(group.id).subscribe({
      next: (full) => (this.detail = full),
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  open(group: UsageGroup | null): void {
    this.saveError = '';
    if (group) {
      this.api.usageGroup(group.id).subscribe({
        next: (full) => this.fillForm(full),
        error: (error: unknown) => this.toast.error(asApiError(error).message),
      });
      return;
    }
    this.fillForm(null);
  }

  private fillForm(group: UsageGroup | null): void {
    const merchantId = group?.merchantId || (this.scope.merchantId !== 'all' ? this.scope.merchantId : '');
    this.form = {
      id: group?.id ?? null,
      merchantId,
      nameAr: group?.name.ar ?? '',
      nameEn: group?.name.en ?? '',
      descAr: group?.description.ar ?? '',
      descEn: group?.description.en ?? '',
      usageLimitType: group?.usageLimitType && group.usageLimitType !== 'unlimited' ? group.usageLimitType : 'daily',
      usageLimit: group?.usageLimit ?? 1,
      members: (group?.members ?? []).map((member) => (member.offerId ? `o:${member.offerId}` : `b:${member.planBenefitId}`)),
    };
    this.loadChoices(merchantId, group?.id ?? null);
  }

  taken(key: string): boolean {
    return this.takenKeys.has(key);
  }

  flip(key: string): void {
    if (!this.form || (this.taken(key) && !this.form.members.includes(key))) return;
    this.form.members = this.form.members.includes(key) ? this.form.members.filter((item) => item !== key) : [...this.form.members, key];
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving) return;
    if (!f.nameAr.trim() || !f.nameEn.trim() || !f.usageLimit || f.usageLimit < 1) {
      this.saveError = this.i18n.t('validation.required');
      return;
    }
    const input: UsageGroupInput = {
      merchantId: f.merchantId,
      name: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      usageLimitType: f.usageLimitType,
      usageLimit: Number(f.usageLimit),
      members: f.members
        .map((key) => this.choices.find((choice) => choice.key === key))
        .filter((choice): choice is MemberChoice => !!choice)
        .map((choice) => ({ planBenefitId: choice.planBenefitId, offerId: choice.offerId })),
    };
    this.saving = true;
    this.api.saveUsageGroup(f.id, input).subscribe({
      next: () => {
        this.saving = false;
        this.form = null;
        this.toast.success(this.i18n.t('shared.saved'));
        this.list.reload();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
  }

  toggle(group: UsageGroup): void {
    this.api.setUsageGroupActive(group.id, !group.active).subscribe({
      next: () => this.list.reload(),
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  private loadChoices(merchantId: string, editingId: string | null): void {
    const query = { page: 1, pageSize: 100, merchantId };
    forkJoin({ plans: this.api.plans(query), offers: this.api.offers(query), groups: this.api.usageGroups(query) }).subscribe({
      next: ({ plans, offers, groups }) => {
        this.takenKeys = new Set(
          groups.items
            .filter((group) => group.id !== editingId)
            .flatMap((group) => group.members.map((member) => (member.offerId ? `o:${member.offerId}` : `b:${member.planBenefitId}`))),
        );
        this.choices = [
          ...plans.items.flatMap((plan: Plan) =>
            plan.benefits.map((benefit) => ({
              key: `b:${benefit.id}`,
              label: `${this.i18n.loc(plan.name)} · ${this.i18n.loc(benefit.name)}`,
              planBenefitId: benefit.id,
              offerId: null,
            })),
          ),
          ...offers.items.map((offer: Offer) => ({
            key: `o:${offer.id}`,
            label: `${this.i18n.t('benefit.source.offer')} · ${this.i18n.loc(offer.name)}`,
            planBenefitId: null,
            offerId: offer.id,
          })),
        ];
      },
      error: () => (this.choices = []),
    });
  }
}
