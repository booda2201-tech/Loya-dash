/**
 * A new key marks a new, deliberate operation. A retry of the same operation must reuse the key it
 * already has, so the Backend can recognise the repeat instead of charging twice.
 */
export function newIdempotencyKey(): string {
  const api = globalThis.crypto as Crypto | undefined;
  if (api?.randomUUID) {
    return api.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
