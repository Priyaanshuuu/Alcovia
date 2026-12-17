import { describe, expect, it } from "vitest";
import {
  AppError,
  ERROR_CODES,
  forbidden,
  httpStatusFor,
  invalidRequest,
  isErrorCode,
  needsClarification,
  notFound,
  type ErrorCode,
} from "@/domain/errors";

describe("ERROR_CODES", () => {
  it("contains exactly the four contract codes", () => {
    expect([...ERROR_CODES]).toEqual([
      "forbidden",
      "not_found",
      "invalid_request",
      "needs_clarification",
    ]);
  });
});

describe("httpStatusFor", () => {
  it.each<[ErrorCode, number]>([
    ["invalid_request", 400],
    ["forbidden", 403],
    ["not_found", 404],
    ["needs_clarification", 409],
  ])("maps %s to %i", (code, status) => {
    expect(httpStatusFor(code)).toBe(status);
  });
});

describe("isErrorCode", () => {
  it.each(ERROR_CODES)("accepts %s", (code) => {
    expect(isErrorCode(code)).toBe(true);
  });

  it.each(["other", "", "FORBIDDEN", "forbidden "])("rejects %s", (value) => {
    expect(isErrorCode(value)).toBe(false);
  });

  it.each([null, undefined, 0, {}, []])("rejects non-string %s", (value) => {
    expect(isErrorCode(value)).toBe(false);
  });
});

describe("AppError", () => {
  it("stores code, message, status, and name", () => {
    const error = new AppError("forbidden", "no access");

    expect(error.code).toBe("forbidden");
    expect(error.message).toBe("no access");
    expect(error.status).toBe(403);
    expect(error.name).toBe("AppError");
  });

  it("is an Error instance", () => {
    expect(new AppError("not_found", "missing")).toBeInstanceOf(Error);
  });

  it("uses the mapped status for each code", () => {
    expect(new AppError("invalid_request", "x").status).toBe(400);
    expect(new AppError("forbidden", "x").status).toBe(403);
    expect(new AppError("not_found", "x").status).toBe(404);
    expect(new AppError("needs_clarification", "x").status).toBe(409);
  });
});

describe("error factories", () => {
  it.each<[() => AppError, ErrorCode]>([
    [() => invalidRequest("bad"), "invalid_request"],
    [() => forbidden("denied"), "forbidden"],
    [() => notFound("missing"), "not_found"],
    [() => needsClarification("ambiguous"), "needs_clarification"],
  ])("build the expected code", (build, code) => {
    expect(build().code).toBe(code);
  });

  it("preserves the message", () => {
    expect(forbidden("custom text").message).toBe("custom text");
  });
});
