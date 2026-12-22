import { Role } from '../models';

export const TOKEN_KEY = 'loya-token';

export interface ApiMerchant {
  id: number;
  userId?: string;
  businessNameEn: string;
  businessNameAr: string;
  category?: number;
  categoryId?: number;
  categoryName?: string;
  logoUrl?: string;
  coverImageUrl?: string;
  descriptionEn?: string;
  descriptionAr?: string;
  phone?: string;
  businessEmail?: string;
  website?: string;
  application?: string;
  instagram?: string;
  facebook?: string;
  cityId?: number;
  cityNameAr?: string;
  cityNameEn?: string;
  isCompleted?: boolean;
}

export function unwrap<T>(payload: unknown): T {
  if (Array.isArray(payload)) {
    return payload as T;
  }
  if (payload && typeof payload === 'object') {
    const row = payload as Record<string, unknown>;
    const nested = row['data'] ?? row['result'] ?? row['value'] ?? row['items'] ?? row['payload'];
    if (nested !== undefined) {
      return nested as T;
    }
  }
  return payload as T;
}

export function unwrapList<T>(payload: unknown): T[] {
  const value = unwrap<unknown>(payload);
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (value && typeof value === 'object') {
    return [value as T];
  }
  return [];
}

export function unwrapOne<T>(payload: unknown): T {
  return unwrapList<T>(payload)[0] ?? (unwrap<T>(payload) as T);
}

export function apiMessage(error: unknown, fallback: string): string {
  const err = error as { error?: unknown; message?: string; status?: number };
  const status = err?.status ?? 0;
  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return fallback;
  }
  const body = err?.error;
  if (typeof body === 'string' && body.trim()) {
    const raw = body.trim();
    if (raw.startsWith('<') || /<!DOCTYPE/i.test(raw) || /<html[\s>]/i.test(raw)) {
      return err.status === 404 ? 'السيرفر ماعرفش المسار ده.' : fallback;
    }
    const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (
      !text ||
      text.length > 280 ||
      /cannot (get|post|put|delete)/i.test(text) ||
      text.startsWith('DOCTYPE') ||
      /ANCM|ASP\.NET Core|Out-Of-Process|HTTP Error 50[234]/i.test(text) ||
      err.status === 404
    ) {
      return err.status === 404
        ? 'السيرفر ماعرفش المسار ده.'
        : fallback;
    }
    return text;
  }
  if (body && typeof body === 'object') {
    const row = body as Record<string, unknown>;
    if (typeof row['message'] === 'string' && row['message']) {
      return row['message'];
    }
    if (typeof row['title'] === 'string' && row['title']) {
      return row['title'];
    }
    const errors = row['errors'];
    if (Array.isArray(errors)) {
      const text = errors.filter((item) => typeof item === 'string' && item.trim()).join(' ');
      if (text) return text;
    }
    if (errors && typeof errors === 'object') {
      const first = Object.values(errors as Record<string, unknown>)[0];
      if (Array.isArray(first) && typeof first[0] === 'string') {
        return first[0];
      }
    }
  }
  return fallback;
}

export function asId(value: unknown): string {
  return String(value ?? '');
}

export function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.trim() || 'ل';
}

/** Strongest role wins when a token carries several (e.g. ["User", "Admin"] is an admin). */
const ROLE_NAMES: [Role, string[]][] = [
  ['admin', ['admin', 'administrator', 'admins', 'superadmin']],
  ['merchant', ['merchant', 'merchants', 'partner']],
  ['cashier', ['cashier', 'cashiers', 'staff']],
  ['customer', ['customer', 'customers', 'user', 'users', 'member']],
];

/** Recognized backend roles only. An unknown or missing role is null — never Admin. */
export function mapRole(raw: unknown): Role | null {
  const parts = (Array.isArray(raw) ? raw : [raw])
    .map((part) => String(part ?? '').trim().toLowerCase())
    .filter((lower) => lower && !lower.includes('@') && lower.length <= 48);
  const found = ROLE_NAMES.find(([, names]) => parts.some((part) => names.includes(part)));
  return found ? found[0] : null;
}

export function roleFromAuth(profile: Record<string, unknown>, jwt: Record<string, unknown>): Role | null {
  const keys = [
    'role',
    'roles',
    'Role',
    'Roles',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ];
  const all = [profile, jwt].flatMap((source) => {
    const value = claim(source, ...keys);
    return Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  });
  return mapRole(all);
}

export function extractToken(payload: unknown): string | null {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim().replace(/^"|"$/g, '') || null;
  }
  const value = unwrap<unknown>(payload);
  if (typeof value === 'string' && value.trim()) {
    return value.trim().replace(/^"|"$/g, '') || null;
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  const bag = value as Record<string, unknown>;
  const token =
    bag['token'] ??
    bag['accessToken'] ??
    bag['jwt'] ??
    bag['access_token'] ??
    bag['Token'] ??
    bag['AccessToken'];
  return typeof token === 'string' && token ? token : null;
}

export function decodeJwt(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1];
    if (!payload) {
      return {};
    }
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(normalized)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function claim(bag: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (bag[key] != null && bag[key] !== '') {
      return bag[key];
    }
  }
  return undefined;
}
