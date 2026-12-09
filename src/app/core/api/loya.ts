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
  const body = err?.error;
  if (typeof body === 'string' && body.trim()) {
    const text = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/cannot (get|post|put|delete)/i.test(text) || text.startsWith('DOCTYPE') || err.status === 404) {
      return err.status === 404
        ? 'السيرفر ماعرفش المسار ده. لو لسه على localhost، لازم ng serve يشتغل بالـ proxy.'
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

export function mapRole(raw: unknown): Role {
  const parts = Array.isArray(raw) ? raw : [raw];
  for (const part of parts) {
    const lower = String(part ?? '')
      .trim()
      .toLowerCase();
    if (!lower || lower.includes('@') || lower.length > 48) {
      continue;
    }
    if (lower === 'admin' || lower === 'administrator' || lower === 'admins') {
      return 'admin';
    }
    if (lower === 'merchant' || lower === 'merchants' || lower === 'partner') {
      return 'merchant';
    }
  }
  return 'user';
}

export function roleFromAuth(profile: Record<string, unknown>, jwt: Record<string, unknown>): Role {
  const keys = [
    'role',
    'roles',
    'Role',
    'Roles',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ];
  for (const source of [profile, jwt]) {
    const mapped = mapRole(claim(source, ...keys));
    if (mapped !== 'user') {
      return mapped;
    }
  }
  return 'user';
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
