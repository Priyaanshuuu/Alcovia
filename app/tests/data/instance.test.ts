import { afterEach, describe, expect, it } from "vitest";
import { getRuntimeStore, setRuntimeStore } from "@/data/instance";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture | null = null;

afterEach(async () => {
  setRuntimeStore(null);
  if (fixture) {
    await fixture.cleanup();
    fixture = null;
  }
});

describe("runtime store instance", () => {
  it("creates a store on first use and reuses it", async () => {
    setRuntimeStore(null);
    const first = getRuntimeStore();
    const second = getRuntimeStore();

    expect(first).not.toBeNull();
    expect(typeof first.getMeta).toBe("function");
    expect(second).toBe(first);
  });

  it("replaces the shared store when explicitly reset", async () => {
    setRuntimeStore(null);
    const first = getRuntimeStore();
    fixture = await createTempStore();
    setRuntimeStore(fixture.store);

    expect(getRuntimeStore()).toBe(fixture.store);
    expect(getRuntimeStore()).not.toBe(first);
  });
});
