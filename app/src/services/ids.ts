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

/** Deterministic, collision-free server-generated ID (e.g. `T-0001`). */
export function nextSequentialId(
  prefix: string,
  existingIds: string[],
): string {
  const used = new Set(existingIds.map(normalizeId));
  let sequence = 1;
  while (used.has(`${prefix}${String(sequence).padStart(4, "0")}`)) {
    sequence += 1;
  }
  return `${prefix}${String(sequence).padStart(4, "0")}`;
}
