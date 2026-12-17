import { describe, expect, it } from "vitest";
import { Mutex, MutexSet } from "@/data/mutex";

const pause = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("Mutex", () => {
  it("returns the work result", async () => {
    const mutex = new Mutex();

    await expect(mutex.runExclusive(async () => 42)).resolves.toBe(42);
  });

  it("does not interleave two concurrent work functions", async () => {
    const mutex = new Mutex();
    const order: string[] = [];

    const first = mutex.runExclusive(async () => {
      order.push("first:start");
      await pause();
      order.push("first:end");
    });
    const second = mutex.runExclusive(async () => {
      order.push("second:start");
      await pause();
      order.push("second:end");
    });

    await Promise.all([first, second]);

    expect(order).toEqual(["first:start", "first:end", "second:start", "second:end"]);
  });

  it("releases the lock when work throws", async () => {
    const mutex = new Mutex();

    await expect(
      mutex.runExclusive(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    await expect(mutex.runExclusive(async () => "after")).resolves.toBe("after");
  });
});

describe("MutexSet", () => {
  it("returns the same mutex for the same resource", () => {
    const set = new MutexSet();

    expect(set.get("sessions")).toBe(set.get("sessions"));
  });

  it("returns different mutexes for different resources", () => {
    const set = new MutexSet();

    expect(set.get("sessions")).not.toBe(set.get("feedback"));
  });
});
