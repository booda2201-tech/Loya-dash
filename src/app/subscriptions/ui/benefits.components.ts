import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { PickOption } from '../../shared/pick/pick.component';
import { BENEFIT_ICON, benefitValue, emptyBenefit, remainingText, usageText, usedShare } from '../core/benefits';
import { I18nService } from '../core/i18n.service';
import { BENEFIT_TYPES, PeriodBenefit, PlanBenefit, PlanBenefitInput, USAGE_LIMIT_TYPES } from '../core/models';

/* ───────────── One benefit of a period, with its Backend balance ───────────── */

@Component({
  selector: 'sx-benefit-card',
  template: `
    <article class="sx-benefit" [ngClass]="'is-' + benefit.status" [class.is-off]="!benefit.canUse">
      <header class="sx-benefit-head">
        <span class="sx-benefit-icon" [ngClass]="'type-' + benefit.type"><sx-icon [name]="icon"></sx-icon></span>
        <div class="sx-benefit-title">
          <b>{{ benefit.name | loc }}</b>
          <small>{{ value }}</small>
        </div>
        <sx-badge kind="benefit" [value]="benefit.status"></sx-badge>
      </header>
      <p class="sx-benefit-desc" *ngIf="description">{{ description }}</p>
      <dl class="sx-benefit-facts">
        <div><dt>{{ 'benefit.limit' | t }}</dt><dd>{{ usage }}</dd></div>
        <div><dt>{{ 'benefit.used' | t }}</dt><dd class="sx-num">{{ benefit.used | snum }}</dd></div>
        <div><dt>{{ 'benefit.remaining' | t }}</dt><dd>{{ remaining }}</dd></div>
      </dl>
      <span class="sx-meter" *ngIf="share !== null" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="share"><i [style.width.%]="share"></i></span>
      <p class="sx-benefit-note" *ngIf="benefit.nextAvailableAt && !benefit.canUse"><sx-icon name="calendar"></sx-icon>{{ 'benefit.nextAvailable' | t }}: {{ benefit.nextAvailableAt | sdatetime }}</p>
      <p class="sx-benefit-note" *ngIf="benefit.windowEnd && benefit.canUse && benefit.usageLimitType !== 'unlimited'"><sx-icon name="history"></sx-icon>{{ 'benefit.windowEnds' | t }}: {{ benefit.windowEnd | sdate }}</p>
      <p class="sx-benefit-note" *ngIf="benefit.lastUsedAt"><sx-icon name="check"></sx-icon>{{ 'benefit.lastUsed' | t }}: {{ benefit.lastUsedAt | sdatetime }}</p>
      <p class="sx-benefit-msg" *ngIf="!benefit.canUse && benefit.message"><sx-icon name="info"></sx-icon>{{ benefit.message }}</p>
      <footer class="sx-benefit-foot" *ngIf="actionLabel && benefit.canUse">
        <button type="button" class="btn" [disabled]="busy" (click)="use.emit(benefit)"><sx-icon name="redeem"></sx-icon>{{ actionLabel }}</button>
      </footer>
    </article>
  `,
})
export class BenefitCardComponent {
  @Input() benefit!: PeriodBenefit;
  /** Shows the use button (cashier / manager) only when set and the Backend says the benefit is usable. */
  @Input() actionLabel = '';
  @Input() busy = false;
  @Output() use = new EventEmitter<PeriodBenefit>();

  constructor(private readonly i18n: I18nService) {}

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
}

/* ───────────── Benefits of a plan (definition only, no balances) ───────────── */

@Component({
  selector: 'sx-plan-benefits',
  template: `
    <ul class="sx-plan-benefits" [class.is-compact]="compact" [class.is-tiles]="tiles">
      <li *ngFor="let b of shown" [class.is-off]="!b.active">
        <span class="sx-benefit-icon is-sm" [ngClass]="'type-' + b.type"><sx-icon [name]="icon(b)"></sx-icon></span>
        <span class="sx-pb-text">
          <b>{{ b.name | loc }}</b>
          <small>{{ usage(b) }}</small>
          <small class="sx-pb-desc" *ngIf="tiles && description(b)">{{ description(b) }}</small>
        </span>
        <span class="sx-pb-value" [ngClass]="'type-' + b.type">{{ value(b) }}</span>
        <sx-badge *ngIf="!b.active" kind="plan" value="inactive"></sx-badge>
      </li>
      <li *ngIf="hidden > 0" class="sx-pb-more">{{ 'benefit.more' | t: { n: hidden } }}</li>
      <li *ngIf="!visible.length" class="sx-pb-none">{{ 'benefit.none' | t }}</li>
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

  constructor(private readonly i18n: I18nService) {}

  description(b: PlanBenefit): string {
    return b.description?.ar || b.description?.en ? this.i18n.loc(b.description) : '';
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
          <button *ngIf="!b.id" type="button" class="btn btn-icon tone-danger" [attr.aria-label]="'common.remove' | t" [attr.title]="'common.remove' | t" (click)="remove(i)" [disabled]="disabled"><sx-icon name="trash"></sx-icon></button>
        </header>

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
          <div class="sx-field" *ngIf="b.type === 'freeQuantity'">
            <label>{{ 'benefit.value' | t }}</label>
            <p class="sx-hint">{{ 'benefit.freeHint' | t }}</p>
          </div>
          <div class="sx-field">
            <label>{{ 'benefit.limitType' | t }} *</label>
            <app-pick [options]="limitOptions" [name]="'b' + i + '-limitType'" [(ngModel)]="b.usageLimitType" (ngModelChange)="onLimitType(b)" [disabled]="disabled"></app-pick>
          </div>
          <div class="sx-field" *ngIf="b.usageLimitType !== 'unlimited'">
            <label [for]="'b' + i + '-limit'">{{ 'benefit.usageLimit' | t }} *</label>
            <input [id]="'b' + i + '-limit'" class="sx-input" type="number" min="1" step="1" [name]="'b' + i + '-limit'" [(ngModel)]="b.usageLimit" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'usageLimit') as e">{{ e }}</small>
          </div>
          <div class="sx-field">
            <label [for]="'b' + i + '-sort'">{{ 'benefit.sortOrder' | t }}</label>
            <input [id]="'b' + i + '-sort'" class="sx-input" type="number" min="0" step="1" [name]="'b' + i + '-sort'" [(ngModel)]="b.sortOrder" [disabled]="disabled" />
            <small class="sx-error" *ngIf="err(i, 'sortOrder') as e">{{ e }}</small>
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

  typeOptions: PickOption[] = [];
  limitOptions: PickOption[] = [];

  constructor(private readonly i18n: I18nService) {}

  ngOnInit(): void {
    this.typeOptions = BENEFIT_TYPES.map((value) => ({ value, label: this.i18n.t(`benefit.type.${value}`) }));
    this.limitOptions = USAGE_LIMIT_TYPES.map((value) => ({ value, label: this.i18n.t(`benefit.limitType.${value}`) }));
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
