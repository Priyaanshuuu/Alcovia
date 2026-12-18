import { describe, expect, it } from "vitest";
import { DATA_ENCODING, LOCK_RESOURCES } from "@/data/constants";

describe("data constants", () => {
  it("uses UTF-8 for every runtime JSON file", () => {
    expect(DATA_ENCODING).toBe("utf8");
  });

  it("uses distinct, stable lock resource names", () => {
    expect(LOCK_RESOURCES).toEqual({
      actionsLog: "actions_log",
      reset: "reset",
      sessions: "sessions",
      escalations: "escalations",
      feedback: "feedback",
    });
    expect(new Set(Object.values(LOCK_RESOURCES)).size).toBe(5);
  });
});
