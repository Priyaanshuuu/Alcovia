import { describe, expect, it } from "vitest";
import {
  idsEqual,
  nextSequentialId,
  normalizeId,
  normalizeText,
} from "@/services/ids";

describe("normalizeId", () => {
  it("uppercases and trims", () => {
    expect(normalizeId(" st003 ")).toBe("ST003");
  });
});

describe("idsEqual", () => {
  it("matches case-insensitively", () => {
    expect(idsEqual("st003", "ST003")).toBe(true);
    expect(idsEqual("P001", "p001")).toBe(true);
  });

  it("rejects different IDs", () => {
    expect(idsEqual("ST001", "ST002")).toBe(false);
  });
});

describe("normalizeText", () => {
  it("trims, collapses whitespace, and lowercases", () => {
    expect(normalizeText("  Aarav   Khanna ")).toBe("aarav khanna");
  });
});

describe("nextSequentialId", () => {
  it("starts at 0001 when no IDs exist", () => {
    expect(nextSequentialId("T-", [])).toBe("T-0001");
    expect(nextSequentialId("FB-", [])).toBe("FB-0001");
  });

  it("skips used IDs case-insensitively", () => {
    expect(nextSequentialId("T-", ["T-0001", "t-0002"])).toBe("T-0003");
  });
});
