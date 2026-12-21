import { newIdempotencyKey } from './idempotency';

interface Attempt {
  /** Hash of the operation identity. The raw identity is not stored. */
  id: string;
  /** Hashes of each colon-bounded prefix, so a different unresolved retry can be blocked. */
  prefixes: string[];
  key: string;
  unresolved: boolean;
}

const STORAGE = 'loya-attempts';
const LIMIT = 30;
const attempts = new Map<string, Attempt>();
let loaded = false;

/** In-memory plus this browser tab. A refresh keeps the same key; closing the tab clears it. */
function load(): void {
  if (loaded) return;
  loaded = true;
  for (const row of read()) {
    attempts.set(row.id, row);
  }
}

function read(): Attempt[] {
  try {
    const raw = sessionStorage.getItem(STORAGE);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row): row is Attempt => {
      const item = row as Attempt;
      return !!item && typeof item.id === 'string' && Array.isArray(item.prefixes) && typeof item.key === 'string' && typeof item.unresolved === 'boolean';
    });
  } catch {
    return [];
  }
}

function save(): void {
  const rows = [...attempts.values()].slice(-LIMIT);
  try {
    sessionStorage.setItem(STORAGE, JSON.stringify(rows));
  } catch {
    // Storage can be unavailable. The in-memory key still covers this page.
  }
}

function digest(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function attemptKey(identity: string): string {
  load();
  const id = digest(identity);
  const current = attempts.get(id);
  if (current) return current.key;
  const prefixes = identity
    .split(':')
    .map((_, index, parts) => digest(`${parts.slice(0, index + 1).join(':')}:`));
  const key = newIdempotencyKey();
  attempts.set(id, { id, prefixes, key, unresolved: false });
  save();
  return key;
}

export function markUnresolved(identity: string): void {
  load();
  const current = attempts.get(digest(identity));
  if (!current) return;
  current.unresolved = true;
  save();
}

export function clearAttempt(identity: string): void {
  load();
  attempts.delete(digest(identity));
  save();
}

/** Drop every pending attempt when the signed-in account changes. */
export function clearAttempts(): void {
  attempts.clear();
  loaded = true;
  try {
    sessionStorage.removeItem(STORAGE);
  } catch {
    // The in-memory map is already empty.
  }
}

/** True when this payment, activation, renewal, redemption, or batch already has a different unresolved attempt. */
export function unresolvedConflict(prefix: string, identity: string): boolean {
  load();
  const wanted = digest(prefix.endsWith(':') ? prefix : `${prefix}:`);
  const current = digest(identity);
  for (const attempt of attempts.values()) {
    if (attempt.unresolved && attempt.prefixes.includes(wanted) && attempt.id !== current) return true;
  }
  return false;
}

/** Network loss, timeout, and gateway failures do not prove the Backend skipped the operation. */
export function isUnresolvedFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const row = error as { code?: string; status?: number };
  if (row.code === 'NETWORK') return true;
  const status = row.status ?? 0;
  return status === 0 || status === 408 || status === 502 || status === 503 || status === 504 || status >= 500;
}
