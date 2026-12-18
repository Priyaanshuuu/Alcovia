/** Normalize IDs for comparison. Stored IDs may differ in case (e.g. `st003`). */
export function normalizeId(value: string): string {
  return value.trim().toUpperCase();
}

export function idsEqual(a: string, b: string): boolean {
  return normalizeId(a) === normalizeId(b);
}

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
