export interface CashierBranch {
  id: string;
  label: string;
}

/** Branch ids are what the API stores; the server keeps the same whitelist. */
export const CASHIER_BRANCHES: CashierBranch[] = [
  { id: 'hadayek-ahram', label: 'حدائق الأهرام' },
  { id: 'fill-up', label: 'فيول اب' },
  { id: 'zewail', label: 'زويل' },
];

/** The cashier signs in on its own, apart from the Loya dashboard token (`loya-token`). */
export const CASHIER_TOKEN_KEY = 'loya-cashier-token';
export const CASHIER_NAME_KEY = 'loya-cashier-name';

export const CARD_PREFIX = 'BH';
export const VALIDITY_DAYS = 30;
export const CARD_PATTERN = /^BH\d{4,6}$/;
export const MOBILE_PATTERN = /^\+?\d{8,15}$/;

const CAIRO = 'Africa/Cairo';
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('ar-EG', { timeZone: CAIRO, hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('ar-EG-u-ca-gregory', {
  timeZone: CAIRO,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function branchLabel(id: string | null | undefined): string {
  return CASHIER_BRANCHES.find((branch) => branch.id === id)?.label ?? '';
}

export function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

export function normalizeCardId(value: string): string {
  return toLatinDigits(value).replace(/\s+/g, '').toUpperCase();
}

export function normalizeMobile(value: string): string {
  return toLatinDigits(value).replace(/[\s\-()]/g, '');
}

/** Pulls a card id out of whatever a barcode holds (plain id, URL, text). */
export function cardIdFromScan(raw: string): string {
  return /BH\d{4,6}/i.exec(toLatinDigits(raw))?.[0].toUpperCase() ?? '';
}

export function nextCardId(existing: string[]): string {
  const highest = existing.reduce((max, id) => {
    const match = /^BH(\d+)$/.exec(id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${CARD_PREFIX}${String(highest + 1).padStart(4, '0')}`;
}

/** Calendar day in Cairo as yyyy-MM-dd. */
export function cairoDate(at: Date = new Date()): string {
  return dateFormat.format(at);
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function cairoTime(iso: string | null | undefined): string {
  return iso ? timeFormat.format(new Date(iso)) : '';
}

export function cairoDay(value: string | null | undefined): string {
  return value ? dayFormat.format(new Date(value)) : '';
}
