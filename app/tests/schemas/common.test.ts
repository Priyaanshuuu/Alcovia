import { describe, expect, it } from "vitest";
import {
  dateString,
  idString,
  isoDateTime,
  nonEmptyString,
  roleSchema,
} from "@/schemas/common";

describe("nonEmptyString", () => {
  it("accepts a non-empty string", () => {
    expect(nonEmptyString.safeParse("hello").success).toBe(true);
  });

  it("trims surrounding whitespace", () => {
    expect(nonEmptyString.parse("  hello  ")).toBe("hello");
  });

  it("rejects empty and whitespace-only strings", () => {
    expect(nonEmptyString.safeParse("").success).toBe(false);
    expect(nonEmptyString.safeParse("   ").success).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(nonEmptyString.safeParse(123).success).toBe(false);
    expect(nonEmptyString.safeParse(null).success).toBe(false);
  });
});

describe("idString", () => {
  it("accepts canonical and lowercase IDs", () => {
    expect(idString.safeParse("ST001").success).toBe(true);
    expect(idString.safeParse("st003").success).toBe(true);
  });

  it("rejects an empty ID", () => {
    expect(idString.safeParse("").success).toBe(false);
  });
});

describe("dateString", () => {
  it.each(["2026-11-01", "2026-12-21", "2027-01-05"])("accepts %s", (value) => {
    expect(dateString.safeParse(value).success).toBe(true);
  });

  it.each(["2026-02-30", "2026/11/01", "2026-1-1", "2026-11-01T00:00:00Z"])(
    "rejects %s",
    (value) => {
      expect(dateString.safeParse(value).success).toBe(false);
    },
  );
});

describe("isoDateTime", () => {
  it.each(["2026-12-28T17:30:00+05:30", "2026-12-28T17:30:00Z"])(
    "accepts %s",
    (value) => {
      expect(isoDateTime.safeParse(value).success).toBe(true);
    },
  );

  it.each([
    "2026-12-28T17:30:00",
    "2026-12-28",
    "not-a-date",
    "2026-02-30T17:30:00Z",
  ])("rejects %s", (value) => {
    expect(isoDateTime.safeParse(value).success).toBe(false);
  });
});

describe("roleSchema", () => {
  it.each(["teen", "parent", "coach"])("accepts %s", (role) => {
    expect(roleSchema.safeParse(role).success).toBe(true);
  });

  it.each(["admin", "teacher", "TEEN", ""])("rejects %s", (role) => {
    expect(roleSchema.safeParse(role).success).toBe(false);
  });
});
