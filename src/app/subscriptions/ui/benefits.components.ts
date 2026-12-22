import { Component, EventEmitter, Input, OnChanges, OnInit, Output } from '@angular/core';
import { PickOption } from '../../shared/pick/pick.component';
import { BENEFIT_ICON, WEEK_BITS, benefitValue, branchText, dayChecked, emptyBenefit, groupByCategory, remainingText, scheduleText, sharedRuleText, toggleDay, usageText, usedShare } from '../core/benefits';
import { I18nService } from '../core/i18n.service';
import { httpsPreview, imageFileError } from '../core/marketing';
import { BENEFIT_TYPES, CatalogOffer, Loc, PeriodBenefit, Plan, PlanBenefit, PlanBenefitInput, SharedUsageRule, USAGE_LIMIT_TYPES } from '../core/models';
import { periodContentCard } from './content.components';

@Component({
  selector: 'sx-image-preview',
  template: `
    <span class="sx-thumb" *ngIf="thumb; else full">
      <img *ngIf="src && !failed" [src]="src" alt="" loading="lazy" decoding="async" (error)="failed = true" />
      <sx-icon *ngIf="!src || failed" [name]="icon"></sx-icon>
    </span>
    <ng-template #full>
      <div class="sx-image-preview">
        <img *ngIf="src && !failed" [src]="src" alt="" loading="lazy" decoding="async" (error)="failed = true" />
        <span class="sx-image-empty" *ngIf="!src || failed">{{ 'marketing.noImage' | t }}</span>
      </div>
    </ng-template>
  `,
})
export class ImagePreviewComponent implements OnChanges {
  @Input() url: string | null | undefined = '';
  /** 36px rounded thumbnail for table rows; an icon stands in when there is no image. */
  @Input() thumb = false;
  @Input() icon = 'tag';
  failed = false;

  get src(): string | null {
    return httpsPreview(this.url);
  }

  ngOnChanges(): void {
    this.failed = false;
  }
}

@Component({
  selector: 'sx-image-pick',
  template: `
    <div class="sx-image-pick">
      <sx-image-preview *ngIf="preview" [url]="preview"></sx-image-preview>
      <div class="sx-image-pick-actions">
        <label class="btn btn-ghost">
          {{ 'marketing.chooseFile' | t }}
          <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" [disabled]="disabled" (change)="onFile($event)" />
        </label>
        <button *ngIf="preview" type="button" class="btn btn-ghost" (click)="clear()" [disabled]="disabled">{{ 'marketing.clearImage' | t }}</button>
        <p class="sx-hint">{{ 'marketing.imageHint' | t }}</p>
        <small class="sx-error" *ngIf="error">{{ error }}</small>
      </div>
    </div>
  `,
})
export class ImagePickComponent {
  @Input() url: string | null | undefined = '';
  @Input() file: File | null = null;
  @Input() disabled = false;
  @Output() fileChange = new EventEmitter<File | null>();
  @Output() cleared = new EventEmitter<void>();
  error = '';
  private objectUrl = '';

  constructor(private readonly i18n: I18nService) {}

  get preview(): string {
    return this.objectUrl || httpsPreview(this.url) || '';
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    const problem = imageFileError(file);
    if (problem) {
      this.error = this.i18n.t(problem === 'size' ? 'validation.imageSize' : 'validation.imageFile');
      return;
    }
    this.error = '';
    this.revoke();
    this.objectUrl = URL.createObjectURL(file);
    this.fileChange.emit(file);
  }

  clear(): void {
    this.error = '';
    this.revoke();
    this.fileChange.emit(null);
    this.cleared.emit();
  }

  private revoke(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';
  }
}

/* ───────────── One benefit of a period, with its Backend balance ───────────── */

@Component({
  selector: 'sx-benefit-card',
  template: `
    <sx-content-card [item]="card" [branches]="branches" [actionLabel]="actionLabel" [busy]="busy" (use)="use.emit($event)"></sx-content-card>
  `,
})
export class BenefitCardComponent {
  @Input() benefit!: PeriodBenefit;
  /** Shows the use button (cashier / manager) only when set and the Backend says the benefit is usable. */
  @Input() actionLabel = '';
  @Input() busy = false;
  @Input() branches: { id: string; name: Loc }[] = [];
  @Output() use = new EventEmitter<PeriodBenefit>();

  constructor(readonly i18n: I18nService) {}

  get card() {
    return periodContentCard(this.benefit);
  }

  get icon(): string {
    return BENEFIT_ICON[this.benefit.type];
  }

  get value(): string {
    return benefitValue(this.i18n, this.benefit);
  }

  get usage(): string {
    return usageText(this.i18n, this.benefit);
  }

  get remaining(): string {
    return remainingText(this.i18n, this.benefit);
  }

  get share(): number | null {
    return usedShare(this.benefit);
  }

  get description(): string {
    const text = this.benefit.description;
    return text.ar || text.en ? this.i18n.loc(text) : '';
  }

  get terms(): string {
    const text = this.benefit.terms;
    return text && (text.ar || text.en) ? this.i18n.loc(text) : '';
  }

  get schedule(): string {
    return scheduleText(this.i18n, this.benefit.availableFrom, this.benefit.availableUntil, this.benefit.daysOfWeek, this.benefit.startTime, this.benefit.endTime);
  }

  get branchesLabel(): string {
    return branchText(this.i18n, this.benefit.eligibleBranchIds, this.branches);
  }

  get rejection(): string {
    return this.benefit.message || this.benefit.rejectionReason || '';
  }
}

/* ───────────── Benefits of a plan (definition only, no balances) ───────────── */

@Component({
  selector: 'sx-plan-benefits',
  template: `
    <ul class="sx-plan-benefits" [class.is-compact]="compact" [class.is-tiles]="tiles">
      <li *ngFor="let b of shown" [class.is-off]="!b.active">
        <sx-image-preview *ngIf="tiles && b.imageUrl" [url]="b.imageUrl"></sx-image-preview>
        <span class="sx-benefit-icon is-sm" [ngClass]="'type-' + b.type"><sx-icon [name]="icon(b)"></sx-icon></span>
        <span class="sx-pb-text">
          <b>{{ b.name | loc }}</b>
          <small>{{ usage(b) }}</small>
          <small *ngIf="b.categoryName">{{ b.categoryName | loc }}<ng-container *ngIf="b.categoryIsActive === false"> · {{ 'categories.inactive' | t }}</ng-container></small>
          <small class="sx-pb-desc" *ngIf="tiles && description(b)">{{ description(b) }}</small>
          <small *ngIf="tiles && b.originalPrice != null">{{ 'benefit.originalPrice' | t }}: {{ b.originalPrice | money }}</small>
          <small *ngIf="tiles && b.specialPrice != null">{{ 'benefit.specialPrice' | t }}: {{ b.specialPrice | money }}</small>
          <small *ngIf="tiles && schedule(b)">{{ schedule(b) }}</small>
          <small *ngIf="tiles">{{ 'benefit.branches' | t }}: {{ branchesLabel(b.eligibleBranchIds) }}</small>
          <small *ngFor="let rule of tiles ? b.sharedUsageRules || [] : []">{{ 'benefit.shared' | t }}: {{ ruleText(rule) }}</small>
        </span>
        <span class="sx-pb-value" [ngClass]="'type-' + b.type">
          <span class="sx-was" *ngIf="b.originalPrice != null">{{ b.originalPrice | money }}</span>
          {{ value(b) }}
        </span>
        <sx-badge *ngIf="!b.active" kind="plan" value="inactive"></sx-badge>
        <small class="sx-tag" *ngIf="tiles && b.active">{{ 'benefit.active' | t }}</small>
      </li>
      <li *ngIf="hidden > 0" class="sx-pb-more">{{ 'benefit.more' | t: { n: hidden } }}</li>
      <li *ngIf="!visible.length" class="sx-pb-none">{{ (activeOnly ? 'benefit.none' : 'benefit.noneConfigured') | t }}</li>
    </ul>
  `,
})
export class PlanBenefitsComponent {
  @Input() benefits: PlanBenefit[] = [];
  /** 0 shows all. */
  @Input() max = 0;
  @Input() compact = false;
  /** Bordered tiles with descriptions, for detail views. */
  @Input() tiles = false;
  /** Sales screens list only what a new subscriber gets. */
  @Input() activeOnly = false;
  @Input() branches: { id: string; name: Loc }[] = [];

  constructor(private readonly i18n: I18nService) {}

  description(b: PlanBenefit): string {
    return b.description?.ar || b.description?.en ? this.i18n.loc(b.description) : '';
  }

  schedule(b: PlanBenefit): string {
    return scheduleText(this.i18n, b.availableFrom, b.availableUntil, b.daysOfWeek, b.startTime, b.endTime);
  }

  branchesLabel(ids: string[] | undefined): string {
    return branchText(this.i18n, ids, this.branches);
  }

  ruleText(rule: SharedUsageRule): string {
    return sharedRuleText(this.i18n, rule);
  }

  get visible(): PlanBenefit[] {
    return this.activeOnly ? this.benefits.filter((b) => b.active) : this.benefits;
  }

  get shown(): PlanBenefit[] {
    return this.max ? this.visible.slice(0, this.max) : this.visible;
  }

  get hidden(): number {
    return this.visible.length - this.shown.length;
  }

  icon(b: PlanBenefit): string {
    return BENEFIT_ICON[b.type];
  }

  value(b: PlanBenefit): string {
    return benefitValue(this.i18n, b);
  }

  usage(b: PlanBenefit): string {
    return usageText(this.i18n, b);
  }
}

/* ───────────── Dynamic benefits form (plan create / edit) ───────────── */

@Component({
  selector: 'sx-benefits-editor',
  template: `
    <section class="sx-beditor">
      <header class="sx-beditor-head">
        <h3>{{ 'benefit.title' | t }} <span class="sx-head-count">{{ benefits.length | snum }}</span></h3>
        <button type="button" class="btn btn-ghost" (click)="add()" [disabled]="disabled"><sx-icon name="plus"></sx-icon>{{ 'benefit.add' | t }}</button>
      </header>
      <small class="sx-error" *ngIf="listError" role="alert">{{ listError }}</small>
      <p class="sx-hint">{{ 'benefit.appliesLater' | t }}</p>
      <p class="sx-hint" *ngIf="!benefits.length">{{ 'benefit.emptyForm' | t }}</p>

      <article class="sx-beditor-row" *ngFor="let b of benefits; let i = index" [class.is-off]="!b.active">
        <header class="sx-beditor-row-head">
          <span class="sx-benefit-icon is-sm" [ngClass]="'type-' + b.type"><sx-icon [name]="icon(b)"></sx-icon></span>
          <b>{{ b.name.ar || b.name.en || ('benefit.untitled' | t) }}</b>
          <span class="sx-tag" *ngIf="!b.id">{{ 'benefit.new' | t }}</span>
          <label class="sx-check">
            <input type="checkbox" [name]="'b' + i + '-active'" [(ngModel)]="b.active" [disabled]="disabled" />
            <span>{{ 'benefit.active' | t }}</span>
          </label>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'benefit.up' | t" (click)="move(i, -1)" [disabled]="disabled || i === 0"><sx-icon name="chevronDown" style="transform: rotate(180deg)"></sx-icon></button>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'benefit.down' | t" (click)="move(i, 1)" [disabled]="disabled || i === benefits.length - 1"><sx-icon name="chevronDown"></sx-icon></button>
          <button *ngIf="!b.id" type="button" class="btn btn-icon tone-danger" [attr.aria-label]="'common.remove' | t" [attr.title]="'common.remove' | t" (click)="remove(i)" [disabled]="disabled"><sx-icon name="trash"></sx-icon></button>
        </header>

        <h4 class="sx-section-title">{{ 'forms.basic' | t }}</h4>
        <div class="sx-form-grid">
          <div class="sx-field">
            <label [for]="'b' + i + '-name-ar'">{{ 'benefit.nameAr' | t }} *</label>
            <input [id]="'b' + i + '-name-ar'" class="sx-input" dir="rtl" [name]="'b' + i + '-nameAr'" [(ngModel)]="b.name.ar" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'nameAr') as e">{{ e }}</small>
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-name-en'">{{ 'benefit.nameEn' | t }} *</label>
            <input [id]="'b' + i + '-name-en'" class="sx-input" dir="ltr" [name]="'b' + i + '-nameEn'" [(ngModel)]="b.name.en" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'nameEn') as e">{{ e }}</small>
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-desc-ar'">{{ 'benefit.descAr' | t }}</label>
            <input [id]="'b' + i + '-desc-ar'" class="sx-input" dir="rtl" [name]="'b' + i + '-descAr'" [(ngModel)]="b.description.ar" [disabled]="disabled" />
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-desc-en'">{{ 'benefit.descEn' | t }}</label>
            <input [id]="'b' + i + '-desc-en'" class="sx-input" dir="ltr" [name]="'b' + i + '-descEn'" [(ngModel)]="b.description.en" [disabled]="disabled" />
          </div>
        </div>
        <h4 class="sx-section-title">{{ 'forms.marketing' | t }}</h4>
        <div class="sx-form-grid">
          <div class="sx-field">
            <label>{{ 'nav.categories' | t }}</label>
            <app-pick [options]="categories" [name]="'b' + i + '-category'" [ngModel]="b.categoryId || ''" (ngModelChange)="onCategory(b, $event)" [disabled]="disabled"></app-pick>
            <button *ngIf="b.categoryId || b.clearCategory" type="button" class="btn btn-ghost" (click)="clearCategory(b)" [disabled]="disabled">{{ 'marketing.clearCategory' | t }}</button>
            <small class="sx-error" *ngIf="err(i, 'categoryId') as e">{{ e }}</small>
            <p class="sx-hint" *ngIf="categoryInactive(b)">{{ 'benefit.categoryInactive' | t }}</p>
          </div>
          <div class="sx-field">
            <label>{{ 'marketing.image' | t }}</label>
            <sx-image-pick [url]="b.clearImageUrl ? '' : b.imageUrl" [file]="b.imageFile || null" [disabled]="disabled" (fileChange)="onImageFile(b, $event)" (cleared)="clearImage(b)"></sx-image-pick>
            <small class="sx-error" *ngIf="err(i, 'imageUrl') as e">{{ e }}</small>
          </div>
        </div>
        <h4 class="sx-section-title">{{ 'forms.pricing' | t }}</h4>
        <div class="sx-form-grid">
          <div class="sx-field">
            <label>{{ 'benefit.type' | t }} *</label>
            <app-pick [options]="typeOptions" [name]="'b' + i + '-type'" [(ngModel)]="b.type" [disabled]="disabled"></app-pick>
          </div>
          <div class="sx-field" *ngIf="b.type === 'percentageDiscount'">
            <label [for]="'b' + i + '-pct'">{{ 'benefit.percentage' | t }} (%) *</label>
            <input [id]="'b' + i + '-pct'" class="sx-input" type="number" min="0.01" max="100" step="0.01" [name]="'b' + i + '-pct'" [(ngModel)]="b.percentage" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'percentage') as e">{{ e }}</small>
          </div>
          <div class="sx-field" *ngIf="b.type === 'fixedDiscount'">
            <label [for]="'b' + i + '-fixed'">{{ 'benefit.fixedAmount' | t }} ({{ 'common.currency' | t }}) *</label>
            <input [id]="'b' + i + '-fixed'" class="sx-input" type="number" min="0.01" step="0.01" [name]="'b' + i + '-fixed'" [(ngModel)]="b.fixedAmount" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'fixedAmount') as e">{{ e }}</small>
          </div>
          <div class="sx-field" *ngIf="b.type === 'specialPrice'">
            <label [for]="'b' + i + '-special'">{{ 'benefit.specialPrice' | t }} ({{ 'common.currency' | t }}) *</label>
            <input [id]="'b' + i + '-special'" class="sx-input" type="number" min="0.01" step="0.01" [name]="'b' + i + '-special'" [(ngModel)]="b.specialPrice" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'specialPrice') as e">{{ e }}</small>
            <p class="sx-hint" *ngIf="b.originalPrice != null && b.specialPrice != null">
              <span class="sx-was">{{ b.originalPrice | money }}</span>{{ b.specialPrice | money }}
            </p>
          </div>
          <div class="sx-field" *ngIf="b.type === 'freeQuantity'">
            <label>{{ 'benefit.value' | t }}</label>
            <p class="sx-hint">{{ 'benefit.freeHint' | t }}</p>
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-original'">{{ 'marketing.originalPrice' | t }}</label>
            <input [id]="'b' + i + '-original'" class="sx-input" type="number" min="0.01" step="0.01" [name]="'b' + i + '-original'" [ngModel]="b.originalPrice" (ngModelChange)="onOriginal(b, $event)" [disabled]="disabled" />
            <p class="sx-hint">{{ 'marketing.originalHint' | t }}</p>
            <button *ngIf="b.originalPrice != null || b.clearOriginalPrice" type="button" class="btn btn-ghost" (click)="clearOriginal(b)" [disabled]="disabled">{{ 'marketing.clearOriginal' | t }}</button>
            <small class="sx-error" *ngIf="err(i, 'originalPrice') as e">{{ e }}</small>
          </div>
        </div>
        <h4 class="sx-section-title">{{ 'forms.limits' | t }}</h4>
        <div class="sx-form-grid">
          <div class="sx-field">
            <label>{{ 'benefit.limitType' | t }} *</label>
            <app-pick [options]="limitOptions" [name]="'b' + i + '-limitType'" [(ngModel)]="b.usageLimitType" (ngModelChange)="onLimitType(b)" [disabled]="disabled"></app-pick>
          </div>
          <div class="sx-field" *ngIf="b.usageLimitType !== 'unlimited'">
            <label [for]="'b' + i + '-limit'">{{ 'benefit.usageLimit' | t }} *</label>
            <input [id]="'b' + i + '-limit'" class="sx-input" type="number" min="1" step="1" [name]="'b' + i + '-limit'" [(ngModel)]="b.usageLimit" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'usageLimit') as e">{{ e }}</small>
          </div>
        </div>
        <h4 class="sx-section-title">{{ 'forms.availability' | t }}</h4>
        <div class="sx-form-grid">
          <div class="sx-field">
            <label [for]="'b' + i + '-from'">{{ 'benefit.availableFrom' | t }}</label>
            <input [id]="'b' + i + '-from'" class="sx-input" type="date" [name]="'b' + i + '-from'" [(ngModel)]="b.availableFrom" [disabled]="disabled" />
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-until'">{{ 'benefit.availableUntil' | t }}</label>
            <input [id]="'b' + i + '-until'" class="sx-input" type="date" [name]="'b' + i + '-until'" [(ngModel)]="b.availableUntil" [disabled]="disabled" />
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-start'">{{ 'benefit.startTime' | t }}</label>
            <input [id]="'b' + i + '-start'" class="sx-input" type="time" [name]="'b' + i + '-start'" [(ngModel)]="b.startTime" [disabled]="disabled" />
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-end'">{{ 'benefit.endTime' | t }}</label>
            <input [id]="'b' + i + '-end'" class="sx-input" type="time" [name]="'b' + i + '-end'" [(ngModel)]="b.endTime" [disabled]="disabled" />
          </div>
          <div class="sx-field">
            <label>{{ 'benefit.days' | t }}</label>
            <div class="sx-checks">
              <label class="sx-check" *ngFor="let day of days">
                <input type="checkbox" [checked]="hasDay(b, day.bit)" (change)="flipDay(b, day.bit)" [disabled]="disabled" />
                <span>{{ day.label }}</span>
              </label>
            </div>
          </div>
        </div>
        <h4 class="sx-section-title" *ngIf="branches.length">{{ 'forms.audience' | t }}</h4>
        <div class="sx-field" *ngIf="branches.length">
          <label>{{ 'benefit.branches' | t }}</label>
          <p class="sx-hint">{{ 'benefit.branchesHint' | t }}</p>
          <div class="sx-checks">
            <label class="sx-check" *ngFor="let branch of branches">
              <input type="checkbox" [checked]="hasBranch(b, branch.id)" (change)="flipBranch(b, branch.id)" [disabled]="disabled" />
              <span>{{ branch.label }}</span>
            </label>
          </div>
        </div>
        <p class="sx-beditor-preview" *ngIf="b.name.ar || b.name.en"><sx-icon name="eye"></sx-icon>{{ preview(b) }}</p>
        <p class="sx-hint" *ngIf="b.id && !b.active">{{ 'benefit.inactiveHint' | t }}</p>
      </article>
    </section>
  `,
})
export class BenefitsEditorComponent implements OnInit {
  /** Edited in place; the parent owns the array. */
  @Input() benefits: PlanBenefitInput[] = [];
  @Input() errors: Record<number, Record<string, string>> = {};
  @Input() listError = '';
  @Input() disabled = false;
  @Input() branches: { id: string; label: string }[] = [];
  @Input() categories: PickOption[] = [];

  typeOptions: PickOption[] = [];
  limitOptions: PickOption[] = [];

  constructor(private readonly i18n: I18nService) {}

  ngOnInit(): void {
    this.typeOptions = BENEFIT_TYPES.map((value) => ({ value, label: this.i18n.t(`benefit.type.${value}`) }));
    this.limitOptions = USAGE_LIMIT_TYPES.map((value) => ({ value, label: this.i18n.t(`benefit.limitType.${value}`) }));
  }

  get days(): { bit: number; label: string }[] {
    return WEEK_BITS.map((bit, index) => ({ bit, label: this.i18n.t(`benefit.day.${index}`) }));
  }

  hasDay(benefit: PlanBenefitInput, bit: number): boolean {
    return dayChecked(benefit.daysOfWeek, bit);
  }

  flipDay(benefit: PlanBenefitInput, bit: number): void {
    benefit.daysOfWeek = toggleDay(benefit.daysOfWeek, bit);
  }

  hasBranch(benefit: PlanBenefitInput, branchId: string): boolean {
    return (benefit.eligibleBranchIds ?? []).includes(branchId);
  }

  flipBranch(benefit: PlanBenefitInput, branchId: string): void {
    const current = benefit.eligibleBranchIds ?? [];
    benefit.eligibleBranchIds = current.includes(branchId) ? current.filter((id) => id !== branchId) : [...current, branchId];
  }

  move(index: number, delta: number): void {
    const next = index + delta;
    if (next < 0 || next >= this.benefits.length) return;
    const [row] = this.benefits.splice(index, 1);
    this.benefits.splice(next, 0, row);
    this.benefits.forEach((item, order) => (item.sortOrder = order + 1));
  }

  add(): void {
    const next = this.benefits.reduce((max, b) => Math.max(max, Number(b.sortOrder) || 0), 0) + 1;
    this.benefits.push(emptyBenefit(next));
  }

  /** Only benefits not saved yet can be removed; saved ones are deactivated instead. */
  remove(index: number): void {
    if (!this.benefits[index]?.id) {
      this.benefits.splice(index, 1);
    }
  }

  onLimitType(b: PlanBenefitInput): void {
    if (b.usageLimitType === 'unlimited') {
      b.usageLimit = null;
    } else if (!b.usageLimit) {
      b.usageLimit = 1;
    }
  }

  onCategory(b: PlanBenefitInput, value: string): void {
    if (!value) {
      this.clearCategory(b);
      return;
    }
    b.categoryId = value;
    b.clearCategory = false;
  }

  clearCategory(b: PlanBenefitInput): void {
    b.categoryId = null;
    b.clearCategory = !!b.id;
  }

  onOriginal(b: PlanBenefitInput, value: number | string | null): void {
    if (value === null || value === undefined || value === '') {
      this.clearOriginal(b);
      return;
    }
    b.originalPrice = Number(value);
    b.clearOriginalPrice = false;
  }

  clearOriginal(b: PlanBenefitInput): void {
    b.originalPrice = null;
    b.clearOriginalPrice = !!b.id;
  }

  onImageFile(b: PlanBenefitInput, file: File | null): void {
    b.imageFile = file;
    if (file) b.clearImageUrl = false;
  }

  clearImage(b: PlanBenefitInput): void {
    b.imageFile = null;
    b.imageUrl = null;
    b.clearImageUrl = !!b.id;
  }

  categoryInactive(b: PlanBenefitInput): boolean {
    if (!b.categoryId) return false;
    const option = this.categories.find((item) => item.value === b.categoryId);
    return !!option && option.label.includes(this.i18n.t('categories.inactive'));
  }

  err(index: number, key: string): string {
    return this.errors[index]?.[key] ?? '';
  }

  icon(b: PlanBenefitInput): string {
    return BENEFIT_ICON[b.type];
  }

  preview(b: PlanBenefitInput): string {
    return `${this.i18n.loc(b.name)} · ${benefitValue(this.i18n, b)} · ${usageText(this.i18n, b)}`;
  }
}
