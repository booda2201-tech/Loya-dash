import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { PickOption } from '../../shared/pick/pick.component';
import { SubscriptionsApi } from './api';
import { I18nService } from './i18n.service';
import { BenefitType, SubscriptionCategory } from './models';

/** HTTPS image URL, Cloudinary included. Empty is allowed. */
export function httpsImageUrl(value: string | null | undefined): boolean {
  const url = (value ?? '').trim();
  if (!url) return true;
  if (url.length > 1000) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Preview source only when the URL is a usable HTTPS link. */
export function httpsPreview(value: string | null | undefined): string | null {
  const url = (value ?? '').trim();
  return url && httpsImageUrl(url) ? url : null;
}

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

/** JPEG, PNG, or WebP up to 5 MB. Empty is allowed. */
export function imageFileError(file: File | null | undefined): string {
  if (!file) return '';
  if (file.size > 5 * 1024 * 1024) return 'size';
  if (!IMAGE_TYPES.has(file.type) || !IMAGE_EXT.test(file.name)) return 'type';
  return '';
}

/** Optional marketing amount: empty is fine; otherwise greater than zero with at most two decimals. */
export function optionalMoney(value: number | null | undefined): boolean {
  if (value === null || value === undefined || (value as unknown) === '') return true;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  return Math.abs(Math.round(amount * 100) - amount * 100) < 1e-6;
}

export function hexColor(value: string | null | undefined): boolean {
  const color = (value ?? '').trim();
  return !color || /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color);
}

export function marketingPriceError(
  i18n: I18nService,
  type: BenefitType,
  originalPrice: number | null | undefined,
  specialPrice: number | null | undefined,
  fixedAmount: number | null | undefined,
): string {
  if (!optionalMoney(originalPrice)) return i18n.t('validation.originalPrice');
  const original = originalPrice == null || (originalPrice as unknown) === '' ? null : Number(originalPrice);
  if (original == null) return '';
  if (type === 'specialPrice' && specialPrice != null && Number(specialPrice) > original) {
    return i18n.t('validation.originalBelowSpecial');
  }
  if (type === 'fixedDiscount' && fixedAmount != null && Number(fixedAmount) > original) {
    return i18n.t('validation.discountExceedsOriginal');
  }
  return '';
}

export function categoryOptions(i18n: I18nService, rows: SubscriptionCategory[], withAll: boolean): PickOption[] {
  const items = rows.map((row) => ({
    value: row.id,
    label: row.isActive ? i18n.loc(row.name) : `${i18n.loc(row.name)} · ${i18n.t('categories.inactive')}`,
  }));
  return withAll
    ? [{ value: 'all', label: i18n.t('categories.all') }, ...items]
    : [{ value: '', label: i18n.t('categories.none') }, ...items];
}

/** Walks category pages of 100 so pickers include inactive rows that are still linked. */
export function loadAllCategories(api: SubscriptionsApi, merchantId?: string): Observable<SubscriptionCategory[]> {
  const pull = (page: number, acc: SubscriptionCategory[]): Observable<SubscriptionCategory[]> =>
    api.categories({ page, pageSize: 100, merchantId, sortBy: 'sortOrder', sortDir: 'asc' }).pipe(
      switchMap((result) => {
        const next = acc.concat(result.items);
        if (!result.items.length || next.length >= result.total || page >= 20) return of(next);
        return pull(page + 1, next);
      }),
    );
  return pull(1, []);
}
