import { I18nService } from './i18n.service';
import { BenefitType, PeriodBenefit, PlanBenefit, PlanBenefitInput, UsageLimitType } from './models';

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
  };
}

export function benefitInput(benefit: PlanBenefit): PlanBenefitInput {
  return { ...benefit, name: { ...benefit.name }, description: { ...benefit.description } };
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
  });
  const list = planActive && !benefits.some((benefit) => benefit.active) ? i18n.t('validation.benefitRequired') : '';
  return { rows, list };
}

export const LIMIT_NEEDS_COUNT = (type: UsageLimitType): boolean => type !== 'unlimited';
