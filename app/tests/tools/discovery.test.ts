import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TOOL_NAMES } from "@/domain/types";
import { sampleCalls } from "../fixtures/sample-calls";
import { listToolDefinitions } from "@/tools/discovery";
import { getTool, hasTool, isToolName, listTools } from "@/tools/registry";

const INTERNAL_FIELD_NAMES = [
  "internal_note",
  "mentor_id",
  "logged_by",
  "phone",
  "parent_ids",
  "joined_on",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("GET /tools catalog", () => {
  it("returns exactly the 8 required tools in canonical order", () => {
    const tools = listToolDefinitions();

    expect(tools).toHaveLength(8);
    expect(tools.map((tool) => tool.name)).toEqual([...TOOL_NAMES]);
  });

  it("returns only name, description, and args_schema for each tool", () => {
    for (const tool of listToolDefinitions()) {
      expect(Object.keys(tool).sort()).toEqual([
        "args_schema",
        "description",
        "name",
      ]);
    }
  });

  it("provides a non-empty, model-facing description for each tool", () => {
    for (const tool of listToolDefinitions()) {
      expect(tool.description.trim().length).toBeGreaterThan(0);
      expect(tool.description).toMatch(/Use (only )?when|Use for/);
      for (const internal of INTERNAL_FIELD_NAMES) {
        expect(tool.description).not.toContain(internal);
      }
    }
  });

  it("returns a draft-agnostic object schema with allowed fields only", () => {
    for (const tool of listToolDefinitions()) {
      const schema = tool.args_schema;

      expect(schema).not.toHaveProperty("$schema");
      expect(schema.type).toBe("object");
      expect(isRecord(schema.properties)).toBe(true);
      expect(schema.additionalProperties).toBe(false);
      expect(Array.isArray(schema.required)).toBe(true);
    }
  });

  it("exposes argument schemas that match runtime validation keys", () => {
    const tools = listToolDefinitions();

    for (const call of sampleCalls) {
      const entry = tools.find((tool) => tool.name === call.tool);
      expect(entry).toBeDefined();

      const schema = entry!.args_schema;
      const properties = schema.properties as Record<string, unknown>;
      const required = schema.required as string[];

      // Every required schema field is present in the canonical sample call.
      for (const field of required) {
        expect(call.request.args).toHaveProperty(field);
      }
      // No sample argument is invisible to the discovery schema.
      for (const field of Object.keys(call.request.args)) {
        expect(properties).toHaveProperty(field);
      }
      // Discovery is derived from the exact schema used by runtime validation.
      const derived = z.toJSONSchema(
        getTool(call.tool).argsSchema,
      ) as Record<string, unknown>;
      delete derived.$schema;
      if (derived.type === "object" && !("required" in derived)) {
        derived.required = [];
      }
      expect(entry!.args_schema).toEqual(derived);
    }
  });

  it("documents optional filters as optional (not required)", () => {
    const byName = new Map(
      listToolDefinitions().map((tool) => [tool.name, tool]),
    );

    expect(byName.get("list_students")!.args_schema.required).toEqual([]);
    expect(byName.get("get_roadmap")!.args_schema.required).toEqual([
      "student_id",
    ]);
    expect(byName.get("get_progress")!.args_schema.required).toEqual([
      "student_id",
    ]);
    expect(byName.get("list_sessions")!.args_schema.required).toEqual([
      "student_id",
    ]);
  });

  it("includes property descriptions for model-facing guidance", () => {
    const byName = new Map(
      listToolDefinitions().map((tool) => [tool.name, tool]),
    );

    for (const name of TOOL_NAMES) {
      const properties = byName.get(name)!.args_schema.properties as Record<
        string,
        Record<string, unknown>
      >;
      for (const property of Object.values(properties)) {
        expect(typeof property.description).toBe("string");
        expect((property.description as string).length).toBeGreaterThan(0);
      }
    }
  });
});

describe("tool registry", () => {
  it("lists the same tools as discovery", () => {
    expect(listTools().map((tool) => tool.name)).toEqual([...TOOL_NAMES]);
  });

  it("recognizes only canonical tool names", () => {
    for (const name of TOOL_NAMES) {
      expect(isToolName(name)).toBe(true);
      expect(hasTool(name)).toBe(true);
    }

    expect(isToolName("list_students ")).toBe(false);
    expect(hasTool("LIST_STUDENTS")).toBe(false);
    expect(hasTool("unknown_tool")).toBe(false);
  });

  it("returns a tool by name", () => {
    expect(getTool("get_roadmap").name).toBe("get_roadmap");
  });

  it("throws not_found for an unknown tool", () => {
    expect(() => getTool("unknown_tool")).toThrowError(
      expect.objectContaining({ code: "not_found", message: "Unknown tool." }),
    );
  });

  it("uses a distinct schema per tool", () => {
    const schemas = listTools().map((tool) => tool.argsSchema);
    expect(new Set(schemas).size).toBe(TOOL_NAMES.length);
  });
});
