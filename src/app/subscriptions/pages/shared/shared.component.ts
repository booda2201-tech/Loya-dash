import { Component, DestroyRef, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Offer, Plan, UsageGroup, UsageGroupInput, USAGE_LIMIT_TYPES, UsageLimitType } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { ToastService } from '../../core/toast.service';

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
      <sx-head [title]="'shared.title' | t" [subtitle]="'shared.subtitle' | t" icon="gift" [count]="list.total ? (list.total | snum) : ''">
        <button type="button" class="btn" (click)="open(null)"><sx-icon name="plus"></sx-icon>{{ 'shared.create' | t }}</button>
      </sx-head>
      <sx-scope></sx-scope>
      <p class="sx-hint">{{ 'shared.rules' | t }}</p>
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
                  <button type="button" class="btn btn-ghost" (click)="open(group)">{{ 'common.edit' | t }}</button>
                  <button type="button" class="btn btn-ghost" (click)="toggle(group)">{{ (group.active ? 'plans.deactivate' : 'plans.activate') | t }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <sx-modal [open]="!!form" [title]="(form?.id ? 'shared.edit' : 'shared.create') | t" size="lg" [busy]="saving" (closed)="form = null">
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
  private takenKeys = new Set<string>();

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
    private readonly toast: ToastService,
    readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.usageGroups(query), destroyRef, scope, { merchant: true });
  }

  ngOnInit(): void {
    this.limitOptions = SHARED_LIMITS.map((value) => ({ value, label: this.i18n.t(`benefit.limitType.${value}`) }));
    this.list.start();
  }

  open(group: UsageGroup | null): void {
    this.saveError = '';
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
