import { describe, expect, it } from "vitest";
import { idsEqual, normalizeId, normalizeText } from "@/services/ids";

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
