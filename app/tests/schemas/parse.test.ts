import { describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import {
  describeZodError,
  parseArgs,
  parseEnvelope,
  parseRequest,
  parseWithSchema,
} from "@/schemas/parse";
import { envelopeSchema } from "@/schemas/envelope";
import { getProgressArgs, listStudentsArgs } from "@/schemas/tools";
import { sampleCall } from "../fixtures/sample-calls";

const sample = sampleCall("list_students").request;

describe("parseWithSchema", () => {
  it("returns parsed data on success", () => {
    expect(parseWithSchema(listStudentsArgs, { name: " aarav " })).toEqual({
      name: "aarav",
    });
  });

  it("throws an AppError with invalid_request on failure", () => {
    expect.assertions(2);
    try {
      parseWithSchema(listStudentsArgs, { name: 1 });
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("invalid_request");
    }
  });

  it("maps the HTTP status to 400", () => {
    try {
      parseWithSchema(listStudentsArgs, { name: 1 });
    } catch (error) {
      expect((error as AppError).status).toBe(400);
    }
  });
});

describe("describeZodError", () => {
  it("includes the field path when available", () => {
    const result = getProgressArgs.safeParse({ student_id: "ST001", from: "bad" });
    if (result.success) {
      throw new Error("expected failure");
    }

    expect(describeZodError(result.error)).toContain("from");
  });

  it("includes the unrecognized key name", () => {
    const result = listStudentsArgs.safeParse({ name: "x", injected: true });
    if (result.success) {
      throw new Error("expected failure");
    }

    expect(describeZodError(result.error)).toContain("injected");
  });

  it("never includes a stack trace or file path", () => {
    const result = listStudentsArgs.safeParse({ name: 1 });
    if (result.success) {
      throw new Error("expected failure");
    }
    const message = describeZodError(result.error);

    expect(message).not.toContain("\n");
    expect(message).not.toContain("at ");
    expect(message).not.toContain("node_modules");
    expect(message).not.toContain("src/");
  });
});

describe("parseEnvelope", () => {
  it("parses a valid envelope", () => {
    expect(parseEnvelope(sample)).toEqual(sample);
  });

  it("rejects an invalid role as invalid_request", () => {
    expect(() => parseEnvelope({ ...sample, role: "admin" })).toThrow(AppError);
  });

  it("rejects unknown top-level fields", () => {
    expect(() => parseEnvelope({ ...sample, extra: 1 })).toThrow(AppError);
  });
});

describe("parseArgs", () => {
  it("parses tool-specific args", () => {
    expect(parseArgs(listStudentsArgs, {})).toEqual({});
  });

  it("rejects unknown args", () => {
    expect(() => parseArgs(listStudentsArgs, { extra: 1 })).toThrow(AppError);
  });
});

describe("parseRequest", () => {
  it("parses envelope and args together", () => {
    const request = {
      caller_id: "P001",
      role: "parent",
      args: { name: "ishaan" },
    };

    expect(parseRequest(listStudentsArgs, request)).toEqual(request);
  });

  it("rejects an invalid arg even with a valid envelope", () => {
    const request = { caller_id: "P001", role: "parent", args: { name: 1 } };

    expect(() => parseRequest(listStudentsArgs, request)).toThrow(AppError);
  });

  it("rejects an invalid envelope even with valid args", () => {
    const request = { caller_id: "P001", role: "admin", args: {} };

    expect(() => parseRequest(listStudentsArgs, request)).toThrow(AppError);
  });
});

describe("envelopeSchema direct use", () => {
  it("is strict", () => {
    expect(envelopeSchema.safeParse({ ...sample, rogue: true }).success).toBe(false);
  });
});
