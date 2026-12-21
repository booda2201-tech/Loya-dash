import { HttpHeaders } from '@angular/common/http';
import { Page } from './models';

export interface ListResponse {
  body: unknown;
  total: number | null;
  page: number | null;
  pageSize: number | null;
}

/** Reads a paging header. A missing or non-numeric header stays null. */
export function headerInt(headers: HttpHeaders, name: string): number | null {
  const raw = headers.get(name);
  if (raw == null || !raw.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function bodyTotal(body: unknown): number | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const row = body as Record<string, unknown>;
  for (const key of ['total', 'totalCount', 'count']) {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) return Number(value);
  }
  return null;
}

/**
 * Prefers X-Total-Count, then a paginated body total.
 * A full page with no total is not treated as the complete list.
 */
export function resolveTotal(headerTotal: number | null, body: unknown, itemCount: number, page: number, pageSize: number): number {
  if (headerTotal !== null) return headerTotal;
  const nested = bodyTotal(body);
  if (nested !== null) return nested;
  const safePage = page > 0 ? page : 1;
  const safeSize = pageSize > 0 ? pageSize : itemCount;
  if (itemCount < safeSize) return (safePage - 1) * safeSize + itemCount;
  return safePage * safeSize + 1;
}

export function toPage<T>(result: ListResponse, items: T[], page: number, pageSize: number): Page<T> {
  return {
    items,
    total: resolveTotal(result.total, result.body, items.length, result.page ?? page, result.pageSize ?? pageSize),
  };
}
