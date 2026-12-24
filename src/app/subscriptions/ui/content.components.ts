import { AfterViewChecked, Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from '@angular/core';
import { BENEFIT_ICON, benefitValue, branchText, hoursText, remainingText, sharedRuleText, usageText, weekdayText } from '../core/benefits';
import { I18nService } from '../core/i18n.service';
import { httpsPreview } from '../core/marketing';
import { BenefitType, CatalogOffer, Loc, PeriodBenefit, Plan, PlanBenefit, SharedUsage, SharedUsageRule, UsageLimitType } from '../core/models';

export type ContentKind = 'guaranteed' | 'offer';

export interface ContentCardModel {
  key: string;
  kind: ContentKind;
  name: Loc;
  description: Loc;
  terms?: Loc;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  specialPrice?: number | null;
  originalPrice?: number | null;
  imageUrl?: string | null;
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  availableFrom?: string | null;
  availableUntil?: string | null;
  daysOfWeek?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  eligibleBranchIds?: string[];
  categoryName?: Loc | null;
  categorySortOrder?: number | null;
  sharedUsageRules?: SharedUsageRule[];
  sharedUsage?: SharedUsage[];
  statusLabel?: string;
  canUse?: boolean | null;
  rejection?: string;
  used?: number | null;
  remaining?: number | null;
  period?: PeriodBenefit;
}

@Component({
  selector: 'sx-content-card',
  template: `
    <article class="sx-offer-card" [class.is-off]="item.canUse === false || item.statusLabel === 'inactive' || item.statusLabel === 'draft' || item.statusLabel === 'stopped'" [class.is-ready]="item.canUse === true">
      <img *ngIf="image" class="sx-offer-image" [src]="image" alt="" loading="lazy" decoding="async" (error)="imageFailed = true" />
      <div class="sx-offer-body">
        <header class="sx-offer-head">
          <span class="sx-benefit-icon is-sm" [ngClass]="'type-' + item.type"><sx-icon [name]="icon"></sx-icon></span>
          <div class="sx-offer-title">
            <b>{{ item.name | loc }}</b>
            <small>{{ (item.kind === 'offer' ? 'benefit.source.offer' : 'benefit.source.guaranteed') | t }}</small>
          </div>
          <span class="sx-offer-status" *ngIf="statusText">{{ statusText }}</span>
        </header>
        <p class="sx-offer-price">
          <span class="sx-was" *ngIf="crossedPrice">{{ item.originalPrice | money }}</span>
          <strong>{{ value }}</strong>
        </p>
        <div class="sx-offer-chips">
          <span>{{ usage }}</span>
          <span *ngIf="item.remaining != null">{{ remaining }}</span>
          <span *ngIf="weekdays">{{ weekdays }}</span>
          <span *ngIf="hours">{{ hours }}</span>
          <span>{{ branchesLabel }}</span>
        </div>
        <p class="sx-offer-reject" *ngIf="item.canUse === false && item.rejection">{{ item.rejection }}</p>
        <button type="button" class="sx-offer-more" *ngIf="hasDetails" (click)="open = !open">{{ (open ? 'content.hideDetails' : 'content.details') | t }}</button>
        <div class="sx-offer-details" *ngIf="open && hasDetails">
          <p *ngIf="description">{{ description }}</p>
          <p *ngIf="terms">{{ terms }}</p>
          <p *ngIf="item.availableFrom || item.availableUntil">{{ item.availableFrom || '—' }} – {{ item.availableUntil || '—' }}</p>
          <p *ngIf="item.used != null">{{ 'benefit.used' | t }}: {{ item.used | snum }}</p>
          <p *ngFor="let rule of item.sharedUsageRules || []">{{ ruleText(rule) }}</p>
          <p *ngFor="let pool of item.sharedUsage || []">{{ 'benefit.sharedRemaining' | t: { name: i18n.loc(pool.name), left: i18n.num(pool.remainingCount), total: i18n.num(pool.usageLimit) } }}</p>
        </div>
        <button *ngIf="actionLabel && item.canUse && item.period" type="button" class="btn sx-touch" [disabled]="busy" (click)="use.emit(item.period)">
          <sx-icon name="redeem"></sx-icon>{{ actionLabel }}
        </button>
      </div>
    </article>
  `,
})
export class ContentCardComponent {
  @Input() item!: ContentCardModel;
  @Input() branches: { id: string; name: Loc }[] = [];
  @Input() actionLabel = '';
  @Input() busy = false;
  @Output() use = new EventEmitter<PeriodBenefit>();
  open = false;
  imageFailed = false;

  constructor(readonly i18n: I18nService) {}

  get image(): string | null {
    return this.imageFailed ? null : httpsPreview(this.item.imageUrl);
  }

  get icon(): string {
    return BENEFIT_ICON[this.item.type];
  }

  get value(): string {
    return benefitValue(this.i18n, this.item);
  }

  get usage(): string {
    return usageText(this.i18n, this.item);
  }

  get remaining(): string {
    return this.item.period ? remainingText(this.i18n, this.item.period) : '';
  }

  get crossedPrice(): boolean {
    return this.item.originalPrice != null && (this.item.specialPrice != null || this.item.type !== 'specialPrice');
  }

  get weekdays(): string {
    return weekdayText(this.i18n, this.item.daysOfWeek);
  }

  get hours(): string {
    return hoursText(this.item.startTime, this.item.endTime);
  }

  get branchesLabel(): string {
    return branchText(this.i18n, this.item.eligibleBranchIds, this.branches);
  }

  get description(): string {
    return this.item.description?.ar || this.item.description?.en ? this.i18n.loc(this.item.description) : '';
  }

  get hasDetails(): boolean {
    return !!(
      this.description ||
      this.terms ||
      this.item.availableFrom ||
      this.item.availableUntil ||
      this.item.used != null ||
      (this.item.sharedUsageRules || []).length ||
      (this.item.sharedUsage || []).length
    );
  }

  get terms(): string {
    return this.item.terms && (this.item.terms.ar || this.item.terms.en) ? this.i18n.loc(this.item.terms) : '';
  }

  get statusText(): string {
    if (this.item.canUse === true) return this.i18n.t('content.eligible');
    if (this.item.canUse === false) return this.i18n.t('status.benefit.unavailable');
    if (this.item.statusLabel === 'inactive') return this.i18n.t('status.plan.inactive');
    if (this.item.statusLabel === 'active') return this.i18n.t('benefit.active');
    if (this.item.statusLabel === 'draft' || this.item.statusLabel === 'published' || this.item.statusLabel === 'stopped') {
      return this.i18n.t('offers.state.' + this.item.statusLabel);
    }
    return '';
  }

  ruleText(rule: SharedUsageRule): string {
    return sharedRuleText(this.i18n, rule);
  }
}

@Component({
  selector: 'sx-content-browser',
  template: `
    <div class="sx-content-browser">
      <div class="sx-content-toolbar">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="query" [placeholder]="'content.search' | t" />
        </label>
        <div class="sx-content-seg" role="tablist">
          <button type="button" role="tab" [class.is-on]="kind === 'all'" [attr.aria-selected]="kind === 'all'" (click)="kind = 'all'">{{ 'content.allKinds' | t }}<em>{{ kindCount('all') | snum }}</em></button>
          <button type="button" role="tab" [class.is-on]="kind === 'guaranteed'" [attr.aria-selected]="kind === 'guaranteed'" (click)="kind = 'guaranteed'">{{ 'customer.guaranteed' | t }}<em>{{ kindCount('guaranteed') | snum }}</em></button>
          <button type="button" role="tab" [class.is-on]="kind === 'offer'" [attr.aria-selected]="kind === 'offer'" (click)="kind = 'offer'">{{ 'scan.offers' | t }}<em>{{ kindCount('offer') | snum }}</em></button>
        </div>
        <div class="sx-content-cats" *ngIf="categories.length > 1">
          <button type="button" [class.is-on]="!category" (click)="category = ''">{{ 'content.allCategories' | t }}</button>
          <button type="button" *ngFor="let name of categories" [class.is-on]="category === name" (click)="category = name">{{ name }}<em>{{ categoryCount(name) | snum }}</em></button>
        </div>
      </div>
      <p class="sx-pb-none" *ngIf="!visible.length">{{ 'content.noMatch' | t }}</p>
      <div class="sx-content-grid" #grid>
        <sx-content-card
          *ngFor="let item of visible; trackBy: trackItem"
          [item]="item"
          [branches]="branches"
          [actionLabel]="actionLabel"
          [busy]="busy"
          (use)="use.emit($event)"
        ></sx-content-card>
      </div>
    </div>
  `,
})
export class ContentBrowserComponent implements AfterViewChecked {
  @Input() items: ContentCardModel[] = [];
  @Input() branches: { id: string; name: Loc }[] = [];
  @Input() actionLabel = '';
  @Input() busy = false;
  @Output() use = new EventEmitter<PeriodBenefit>();
  @ViewChild('grid') grid?: ElementRef<HTMLElement>;
  query = '';
  kind: 'all' | ContentKind = 'all';
  category = '';
  private equalizeQueued = false;
  private equalizedFor = '';

  constructor(private readonly i18n: I18nService) {}

  ngAfterViewChecked(): void {
    if (this.layoutSignature() === this.equalizedFor) return;
    this.queueEqualize();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.equalizedFor = '';
    this.queueEqualize();
  }

  private queueEqualize(): void {
    if (this.equalizeQueued) return;
    this.equalizeQueued = true;
    requestAnimationFrame(() => {
      this.equalizeQueued = false;
      this.equalizeCards();
    });
  }

  /** Scroll and other idle checks must not rewrite card heights, or the page jumps back up. */
  private layoutSignature(): string {
    const root = this.grid?.nativeElement;
    if (!root) return '';
    const cards = Array.from(root.querySelectorAll<HTMLElement>('.sx-offer-card'));
    return `${window.innerWidth}|${cards.length}|${cards.map((card) => `${card.offsetWidth}:${card.textContent?.length ?? 0}:${card.querySelector('.sx-offer-details') ? 1 : 0}`).join(',')}`;
  }

  /** Every card in this grid takes the height of the tallest one. */
  private equalizeCards(): void {
    const root = this.grid?.nativeElement;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>('.sx-offer-card'));
    const scroller = this.scrollParent(root);
    const scrollTop = scroller.scrollTop;
    cards.forEach((card) => {
      card.style.minHeight = '';
    });
    const tallest = cards.reduce((max, card) => Math.max(max, card.offsetHeight), 0);
    if (tallest) {
      const next = `${tallest}px`;
      cards.forEach((card) => {
        card.style.minHeight = next;
      });
    }
    scroller.scrollTop = scrollTop;
    this.equalizedFor = this.layoutSignature();
  }

  private scrollParent(start: HTMLElement): HTMLElement {
    let node: HTMLElement | null = start.parentElement;
    while (node) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
      node = node.parentElement;
    }
    return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
  }

  get categories(): string[] {
    const names = new Set<string>();
    this.items.forEach((item) => names.add(item.categoryName ? this.i18n.loc(item.categoryName) : this.i18n.t('scan.uncategorized')));
    return [...names];
  }

  kindCount(kind: 'all' | ContentKind): number {
    return kind === 'all' ? this.items.length : this.items.filter((item) => item.kind === kind).length;
  }

  categoryCount(name: string): number {
    return this.items.filter((item) => (item.categoryName ? this.i18n.loc(item.categoryName) : this.i18n.t('scan.uncategorized')) === name).length;
  }

  get visible(): ContentCardModel[] {
    const needle = this.query.trim().toLowerCase();
    return this.items.filter((item) => {
      if (this.kind !== 'all' && item.kind !== this.kind) return false;
      const category = item.categoryName ? this.i18n.loc(item.categoryName) : this.i18n.t('scan.uncategorized');
      if (this.category && category !== this.category) return false;
      if (!needle) return true;
      const hay = `${item.name.ar} ${item.name.en} ${item.description.ar} ${item.description.en} ${category}`.toLowerCase();
      return hay.includes(needle);
    });
  }

  trackItem(_index: number, item: ContentCardModel): string {
    return item.key;
  }
}

@Component({
  selector: 'sx-plan-content',
  template: `
    <div class="sx-plan-content">
      <div class="sx-plan-sum" *ngIf="showCounts">
        <div><small>{{ 'content.activeBenefits' | t }}</small><b class="sx-num">{{ activeBenefits | snum }}</b></div>
        <div *ngIf="manager"><small>{{ 'content.inactiveBenefits' | t }}</small><b class="sx-num">{{ inactiveBenefits | snum }}</b></div>
        <div><small>{{ 'content.publishedOffers' | t }}</small><b class="sx-num">{{ publishedOffers | snum }}</b></div>
        <div *ngIf="manager"><small>{{ 'content.draftOffers' | t }}</small><b class="sx-num">{{ draftOffers | snum }}</b></div>
        <div *ngIf="manager"><small>{{ 'content.stoppedOffers' | t }}</small><b class="sx-num">{{ stoppedOffers | snum }}</b></div>
      </div>
      <sx-content-browser [items]="cards" [branches]="branches"></sx-content-browser>
    </div>
  `,
})
export class PlanContentComponent {
  @Input() plan: Plan | null = null;
  @Input() manager = false;
  @Input() detailed = true;
  @Input() showCounts = true;
  @Input() branches: { id: string; name: Loc }[] = [];

  get cards(): ContentCardModel[] {
    const benefits = (this.plan?.benefits ?? []).filter((item) => this.manager || item.active).map((item) => benefitCard(item));
    const offers = (this.plan?.offers ?? [])
      .filter((item) => this.manager || !item.status || item.status === 'published')
      .map((item) => offerCard(item, this.manager));
    return [...benefits, ...offers];
  }

  get activeBenefits(): number {
    return (this.plan?.benefits ?? []).filter((item) => item.active).length;
  }

  get inactiveBenefits(): number {
    return (this.plan?.benefits ?? []).filter((item) => !item.active).length;
  }

  get publishedOffers(): number {
    return (this.plan?.offers ?? []).filter((item) => !item.status || item.status === 'published').length;
  }

  get draftOffers(): number {
    return (this.plan?.offers ?? []).filter((item) => item.status === 'draft').length;
  }

  get stoppedOffers(): number {
    return (this.plan?.offers ?? []).filter((item) => item.status === 'stopped').length;
  }
}

@Component({
  selector: 'sx-membership-content',
  template: `
    <div class="sx-plan-content">
      <p class="sx-hint" *ngIf="hint">{{ hint }}</p>
      <sx-content-browser [items]="cards" [branches]="branches" [actionLabel]="actionLabel" [busy]="busy" (use)="use.emit($event)"></sx-content-browser>
    </div>
  `,
})
export class MembershipContentComponent {
  @Input() benefits: PeriodBenefit[] | null = [];
  @Input() branches: { id: string; name: Loc }[] = [];
  @Input() actionLabel = '';
  @Input() busy = false;
  @Input() eligibleFirst = false;
  @Input() hint = '';
  @Output() use = new EventEmitter<PeriodBenefit>();

  get cards(): ContentCardModel[] {
    const rows = [...(this.benefits ?? [])].map(periodContentCard);
    if (!this.eligibleFirst) return rows;
    return rows.sort((a, b) => Number(b.canUse === true) - Number(a.canUse === true));
  }
}

function benefitCard(item: PlanBenefit): ContentCardModel {
  return {
    key: `benefit:${item.id}`,
    kind: 'guaranteed',
    name: item.name,
    description: item.description,
    type: item.type,
    percentage: item.percentage,
    fixedAmount: item.fixedAmount,
    specialPrice: item.specialPrice ?? null,
    originalPrice: item.originalPrice ?? null,
    imageUrl: item.imageUrl ?? null,
    usageLimitType: item.usageLimitType,
    usageLimit: item.usageLimit,
    availableFrom: item.availableFrom,
    availableUntil: item.availableUntil,
    daysOfWeek: item.daysOfWeek,
    startTime: item.startTime,
    endTime: item.endTime,
    eligibleBranchIds: item.eligibleBranchIds,
    categoryName: item.categoryName,
    categorySortOrder: item.categorySortOrder,
    sharedUsageRules: item.sharedUsageRules,
    statusLabel: item.active ? 'active' : 'inactive',
  };
}

function offerCard(item: CatalogOffer, manager: boolean): ContentCardModel {
  return {
    key: `offer:${item.id || item.name.en || item.name.ar}`,
    kind: 'offer',
    name: item.name,
    description: item.description,
    terms: item.terms,
    type: item.type,
    percentage: item.percentage ?? null,
    fixedAmount: item.fixedAmount ?? null,
    specialPrice: item.specialPrice ?? null,
    originalPrice: item.originalPrice ?? null,
    imageUrl: item.imageUrl ?? null,
    usageLimitType: item.usageLimitType,
    usageLimit: item.usageLimit,
    availableFrom: item.availableFrom,
    availableUntil: item.availableUntil,
    daysOfWeek: item.daysOfWeek,
    startTime: item.startTime,
    endTime: item.endTime,
    eligibleBranchIds: item.eligibleBranchIds,
    categoryName: item.categoryName,
    categorySortOrder: item.categorySortOrder,
    sharedUsageRules: item.sharedUsageRules,
    statusLabel: manager ? item.status || 'published' : undefined,
  };
}

export function periodContentCard(item: PeriodBenefit): ContentCardModel {
  const offer = !!item.offerId && item.offerId !== '0';
  return {
    key: offer ? `offer:${item.offerId}:${item.offerVersionId}` : `period:${item.periodBenefitId}`,
    kind: offer ? 'offer' : 'guaranteed',
    name: item.name,
    description: item.description,
    terms: item.terms,
    type: item.type,
    percentage: item.percentage,
    fixedAmount: item.fixedAmount,
    specialPrice: item.specialPrice ?? null,
    originalPrice: item.originalPrice ?? null,
    imageUrl: item.imageUrl ?? null,
    usageLimitType: item.usageLimitType,
    usageLimit: item.usageLimit,
    availableFrom: item.availableFrom,
    availableUntil: item.availableUntil,
    daysOfWeek: item.daysOfWeek,
    startTime: item.startTime,
    endTime: item.endTime,
    eligibleBranchIds: item.eligibleBranchIds,
    categoryName: item.categoryName,
    categorySortOrder: item.categorySortOrder,
    sharedUsage: item.sharedUsage,
    canUse: item.canUse,
    rejection: item.message || item.rejectionReason || '',
    used: item.used,
    remaining: item.remaining,
    period: item,
  };
}
