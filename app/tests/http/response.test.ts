import { describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import { fail, failFromError, ok } from "@/http/response";

describe("ok", () => {
  it("wraps data in the success envelope", () => {
    expect(ok({ students: [] })).toEqual({ ok: true, data: { students: [] } });
  });

  it("preserves the exact payload object", () => {
    const data = { a: 1, nested: { b: 2 } };
    const result = ok(data);

    expect(result.data).toBe(data);
  });

  it("supports primitive payloads", () => {
    expect(ok(42)).toEqual({ ok: true, data: 42 });
  });
});

describe("fail", () => {
  it("builds the error envelope", () => {
    expect(fail("forbidden", "no access")).toEqual({
      ok: false,
      error: { code: "forbidden", message: "no access" },
    });
  });

  it.each(["forbidden", "not_found", "invalid_request", "needs_clarification"] as const)(
    "uses code %s verbatim",
    (code) => {
      expect(fail(code, "msg").error.code).toBe(code);
    },
  );
});

describe("failFromError", () => {
  it("copies code and message from an AppError", () => {
    const error = new AppError("not_found", "roadmap not found");

    expect(failFromError(error)).toEqual({
      ok: false,
      error: { code: "not_found", message: "roadmap not found" },
    });
  });

  it("does not include the HTTP status in the envelope", () => {
    const envelope = failFromError(new AppError("invalid_request", "bad"));

    expect(Object.keys(envelope.error)).toEqual(["code", "message"]);
  });
});
