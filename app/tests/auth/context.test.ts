import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("resolveCaller", () => {
  it("resolves a teen caller", async () => {
    const ctx = await resolveCaller(fixture.store, "ST001", "teen");

    expect(ctx.callerId).toBe("ST001");
    expect(ctx.role).toBe("teen");
    expect(ctx.caller.role).toBe("teen");
    if (ctx.caller.role === "teen") {
      expect(ctx.caller.record.student_id).toBe("ST001");
    }
  });

  it("resolves a parent caller", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");

    expect(ctx.callerId).toBe("P001");
    expect(ctx.caller.role).toBe("parent");
  });

  it("resolves a coach caller", async () => {
    const ctx = await resolveCaller(fixture.store, "C01", "coach");

    expect(ctx.callerId).toBe("C01");
    expect(ctx.caller.role).toBe("coach");
  });

  it("resolves a case-insensitive caller id and returns canonical id", async () => {
    const ctx = await resolveCaller(fixture.store, "p001", "parent");

    expect(ctx.callerId).toBe("P001");
  });

  it("trims a padded caller id before lookup", async () => {
    const ctx = await resolveCaller(fixture.store, "  p001  ", "parent");

    expect(ctx.callerId).toBe("P001");
  });

  it("rejects an unknown teen as invalid_request", async () => {
    await expect(resolveCaller(fixture.store, "ST999", "teen")).rejects.toMatchObject({
      code: "invalid_request",
      message: "Unknown caller_id for role 'teen'.",
    });
  });

  it("rejects an unknown parent as invalid_request", async () => {
    await expect(resolveCaller(fixture.store, "P999", "parent")).rejects.toMatchObject({
      code: "invalid_request",
      message: "Unknown caller_id for role 'parent'.",
    });
  });

  it("rejects an unknown coach as invalid_request", async () => {
    await expect(resolveCaller(fixture.store, "C999", "coach")).rejects.toMatchObject({
      code: "invalid_request",
      message: "Unknown caller_id for role 'coach'.",
    });
  });

  it("rejects a role mismatch (parent id as teen)", async () => {
    await expect(resolveCaller(fixture.store, "P001", "teen")).rejects.toMatchObject({
      code: "invalid_request",
    });
  });
});
