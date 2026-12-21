import { I18nService } from './i18n.service';
import { httpsImageUrl, marketingPriceError, optionalMoney } from './marketing';
import { BenefitType, Loc, PeriodBenefit, PlanBenefit, PlanBenefitInput, SharedUsageRule, UsageLimitType } from './models';

/**
 * Display helpers for benefits. They only turn Backend values into words; balances, availability and
 * windows are never computed here.
 */

type BenefitShape = Pick<PlanBenefit, 'type' | 'percentage' | 'fixedAmount' | 'usageLimit'> & {
  usageLimitType: UsageLimitType | null;
  specialPrice?: number | null;
};

export const BENEFIT_ICON: Record<BenefitType, string> = {
  percentageDiscount: 'percent',
  fixedDiscount: 'wallet',
  freeQuantity: 'gift',
  specialPrice: 'tag',
};

export function benefitValue(i18n: I18nService, benefit: BenefitShape): string {
  switch (benefit.type) {
    case 'percentageDiscount':
      return i18n.t('benefit.value.percentage', { n: i18n.num(benefit.percentage) });
    case 'fixedDiscount':
      return i18n.t('benefit.value.fixed', { amount: i18n.money(benefit.fixedAmount) });
    case 'specialPrice':
      return i18n.t('benefit.value.special', { amount: i18n.money(benefit.specialPrice) });
    default:
      return i18n.t('benefit.value.free');
  }
}

export function weekdayText(i18n: I18nService, days: number | null | undefined): string {
  if (days == null) return '';
  return [0, 1, 2, 3, 4, 5, 6].filter((bit) => (days & (1 << bit)) !== 0).map((bit) => i18n.t(`benefit.day.${bit}`)).join(' · ');
}

export function hoursText(start: string | null | undefined, end: string | null | undefined): string {
  if (start && end) return `${start}–${end}`;
  return start || end || '';
}

export function scheduleText(
  i18n: I18nService,
  from: string | null | undefined,
  until: string | null | undefined,
  days: number | null | undefined,
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const names = days == null ? [] : [0, 1, 2, 3, 4, 5, 6].filter((bit) => (days & (1 << bit)) !== 0).map((bit) => i18n.t(`benefit.day.${bit}`));
  return [from && until ? `${from} – ${until}` : from || until || '', names.join(' · '), start && end ? `${start}–${end}` : start || end || ''].filter(Boolean).join(' · ');
}

export function branchText(i18n: I18nService, ids: string[] | null | undefined, branches: { id: string; name: Loc }[] = []): string {
  if (!ids?.length) return i18n.t('benefit.allBranches');
  return ids
    .map((id) => {
      const match = branches.find((branch) => branch.id === id);
      return match ? i18n.loc(match.name) : id;
    })
    .join(' · ');
}

export function sharedRuleText(i18n: I18nService, rule: SharedUsageRule): string {
  const limit = rule.usageLimitType === 'unlimited' || rule.usageLimit == null ? i18n.t('benefit.limit.unlimited') : i18n.t(`benefit.limit.${rule.usageLimitType}`, { n: i18n.num(rule.usageLimit) });
  const state = rule.isActive ? '' : ` · ${i18n.t('shared.inactive')}`;
  return `${i18n.loc(rule.name)} · ${limit}${state}`;
}

export function groupByCategory<T extends { categoryName?: Loc | null; categorySortOrder?: number | null }>(
  items: T[],
  i18n: I18nService,
  uncategorizedKey: string,
): { name: string; items: T[] }[] {
  const groups = new Map<string, { order: number; items: T[] }>();
  items.forEach((item) => {
    const name = item.categoryName ? i18n.loc(item.categoryName) : i18n.t(uncategorizedKey);
    const current = groups.get(name) ?? { order: item.categorySortOrder ?? Number.MAX_SAFE_INTEGER, items: [] };
    current.items.push(item);
    if (item.categorySortOrder != null) current.order = Math.min(current.order, item.categorySortOrder);
    groups.set(name, current);
  });
  return [...groups.entries()]
    .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0]))
    .map(([name, group]) => ({ name, items: group.items }));
}

export function usageText(i18n: I18nService, benefit: BenefitShape): string {
  if (!benefit.usageLimitType) return '—';
  if (benefit.usageLimitType === 'unlimited') {
    return i18n.t('benefit.limit.unlimited');
  }
  if (benefit.usageLimit === null || benefit.usageLimit === undefined) return '—';
  return i18n.t(`benefit.limit.${benefit.usageLimitType}`, { n: i18n.num(benefit.usageLimit) });
}

/** A missing balance stays blank. Unlimited is never shown as zero left. */
export function remainingText(i18n: I18nService, benefit: PeriodBenefit): string {
  if (!benefit.usageLimitType || benefit.usageLimitType === 'unlimited') {
    return benefit.usageLimitType === 'unlimited' ? i18n.t('benefit.unlimited') : '—';
  }
  if (benefit.remaining === null) {
    return '—';
  }
  return benefit.usageLimit
    ? i18n.t('benefit.remainingOf', { left: i18n.num(benefit.remaining), total: i18n.num(benefit.usageLimit) })
    : i18n.num(benefit.remaining);
}

/** Share of the limit already used, for the bar only. Null when there is nothing to draw. */
export function usedShare(benefit: PeriodBenefit): number | null {
  if (!benefit.usageLimitType || benefit.usageLimitType === 'unlimited' || !benefit.usageLimit || benefit.used === null) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round((benefit.used / benefit.usageLimit) * 100)));
}

export function emptyBenefit(sortOrder: number): PlanBenefitInput {
  return {
    id: null,
    name: { ar: '', en: '' },
    description: { ar: '', en: '' },
    type: 'percentageDiscount',
    percentage: null,
    fixedAmount: null,
    specialPrice: null,
    usageLimitType: 'unlimited',
    usageLimit: null,
    sortOrder,
    active: true,
    availableFrom: null,
    availableUntil: null,
    daysOfWeek: 127,
    startTime: null,
    endTime: null,
    eligibleBranchIds: [],
    originalPrice: null,
    imageUrl: null,
    categoryId: null,
    clearOriginalPrice: false,
    clearImageUrl: false,
    clearCategory: false,
  };
}

export function benefitInput(benefit: PlanBenefit): PlanBenefitInput {
  return {
    ...benefit,
    name: { ...benefit.name },
    description: { ...benefit.description },
    originalPrice: benefit.originalPrice ?? null,
    imageUrl: benefit.imageUrl ?? null,
    categoryId: benefit.categoryId ?? null,
    clearOriginalPrice: false,
    clearImageUrl: false,
    clearCategory: false,
  };
}

/** Values that do not belong to the chosen type or limit are cleared so they are never sent. */
export function cleanBenefit(benefit: PlanBenefitInput): PlanBenefitInput {
  return {
    ...benefit,
    name: { ar: benefit.name.ar.trim(), en: benefit.name.en.trim() },
    description: { ar: benefit.description.ar.trim(), en: benefit.description.en.trim() },
    percentage: benefit.type === 'percentageDiscount' ? Number(benefit.percentage) : null,
    fixedAmount: benefit.type === 'fixedDiscount' ? Number(benefit.fixedAmount) : null,
    specialPrice: benefit.type === 'specialPrice' ? Number(benefit.specialPrice) : null,
    usageLimit: benefit.usageLimitType === 'unlimited' ? null : Number(benefit.usageLimit),
    sortOrder: Number(benefit.sortOrder) || 0,
    availableFrom: benefit.availableFrom || null,
    availableUntil: benefit.availableUntil || null,
    daysOfWeek: Number(benefit.daysOfWeek) || 127,
    startTime: benefit.startTime || null,
    endTime: benefit.endTime || null,
    eligibleBranchIds: [...(benefit.eligibleBranchIds ?? [])],
    originalPrice: benefit.clearOriginalPrice ? undefined : benefit.originalPrice == null || (benefit.originalPrice as unknown) === '' ? undefined : Number(benefit.originalPrice),
    imageUrl: benefit.clearImageUrl ? undefined : benefit.imageUrl?.trim() || undefined,
    categoryId: benefit.clearCategory ? undefined : benefit.categoryId || undefined,
    clearOriginalPrice: !!benefit.clearOriginalPrice,
    clearImageUrl: !!benefit.clearImageUrl,
    clearCategory: !!benefit.clearCategory && !benefit.categoryId,
  };
}

export const WEEK_BITS = [1, 2, 4, 8, 16, 32, 64] as const;

export function dayChecked(mask: number | null | undefined, bit: number): boolean {
  return ((mask ?? 127) & bit) === bit;
}

/** Keeps the mask inside 1–127. Clearing the last day leaves the previous mask. */
export function toggleDay(mask: number | null | undefined, bit: number): number {
  const current = mask ?? 127;
  const next = current ^ bit;
  return next >= 1 && next <= 127 ? next : current;
}

/** Form checks only; the Backend validates again. Returns errors per benefit index and field. */
export function validateBenefits(
  i18n: I18nService,
  benefits: PlanBenefitInput[],
  planActive: boolean,
): { rows: Record<number, Record<string, string>>; list: string } {
  const rows: Record<number, Record<string, string>> = {};
  const set = (index: number, key: string, message: string) => ((rows[index] ??= {})[key] = message);
  benefits.forEach((benefit, index) => {
    if (!benefit.name.ar.trim()) set(index, 'nameAr', i18n.t('validation.required'));
    if (!benefit.name.en.trim()) set(index, 'nameEn', i18n.t('validation.required'));
    const percentage = Number(benefit.percentage);
    if (benefit.type === 'percentageDiscount' && (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100)) {
      set(index, 'percentage', i18n.t('validation.percentage'));
    }
    const amount = Number(benefit.fixedAmount);
    if (benefit.type === 'fixedDiscount' && (!Number.isFinite(amount) || amount <= 0)) {
      set(index, 'fixedAmount', i18n.t('validation.positive'));
    }
    const special = Number(benefit.specialPrice);
    if (benefit.type === 'specialPrice' && (!Number.isFinite(special) || special <= 0)) {
      set(index, 'specialPrice', i18n.t('validation.positive'));
    }
    const limit = Number(benefit.usageLimit);
    if (benefit.usageLimitType !== 'unlimited' && (!Number.isInteger(limit) || limit < 1)) {
      set(index, 'usageLimit', i18n.t('validation.positiveInt'));
    }
    if (!Number.isInteger(Number(benefit.sortOrder)) || Number(benefit.sortOrder) < 0) {
      set(index, 'sortOrder', i18n.t('validation.positiveIntOrZero'));
    }
    if (benefit.clearOriginalPrice && benefit.originalPrice != null && (benefit.originalPrice as unknown) !== '') {
      set(index, 'originalPrice', i18n.t('validation.clearConflict'));
    } else if (!benefit.clearOriginalPrice && !optionalMoney(benefit.originalPrice)) {
      set(index, 'originalPrice', i18n.t('validation.originalPrice'));
    }
    const priceError = marketingPriceError(
      i18n,
      benefit.type,
      benefit.clearOriginalPrice ? null : benefit.originalPrice,
      benefit.type === 'specialPrice' ? Number(benefit.specialPrice) : null,
      benefit.type === 'fixedDiscount' ? Number(benefit.fixedAmount) : null,
    );
    if (priceError && !rows[index]?.['originalPrice']) set(index, 'originalPrice', priceError);
    if (benefit.clearImageUrl && benefit.imageUrl?.trim()) {
      set(index, 'imageUrl', i18n.t('validation.clearConflict'));
    } else if (!benefit.clearImageUrl && !httpsImageUrl(benefit.imageUrl)) {
      set(index, 'imageUrl', i18n.t('validation.imageUrl'));
    }
    if (benefit.clearCategory && benefit.categoryId) {
      set(index, 'categoryId', i18n.t('validation.clearConflict'));
    }
  });
  const list = planActive && !benefits.some((benefit) => benefit.active) ? i18n.t('validation.benefitRequired') : '';
  return { rows, list };
}

export const LIMIT_NEEDS_COUNT = (type: UsageLimitType): boolean => type !== 'unlimited';
