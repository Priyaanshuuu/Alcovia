import { z } from "zod";

/** Shared primitives. Every string field is trimmed and must be non-empty. */
export const nonEmptyString = z.string().trim().min(1);

/** IDs are case-insensitive at lookup time; validation only checks presence. */
export const idString = nonEmptyString;

/** Calendar date in YYYY-MM-DD form (Zod rejects impossible dates like 2026-02-30). */
export const dateString = z.iso.date();

/** ISO 8601 datetime with an explicit offset (`+05:30` or `Z`). */
export const isoDateTime = z.iso.datetime({ offset: true });

export const roleSchema = z.enum(["teen", "parent", "coach"]);

export const sessionStatusFilter = z.enum(["upcoming", "past"]);
