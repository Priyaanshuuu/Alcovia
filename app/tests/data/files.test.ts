import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import {
  appendJsonLine,
  atomicWriteJson,
  fileExists,
  readJson,
  readJsonLines,
} from "@/data/files";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "alcovia-files-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("readJson", () => {
  it("parses a JSON file", async () => {
    const file = path.join(directory, "data.json");
    await writeFile(file, '{"a":1}', "utf8");

    expect(await readJson(file)).toEqual({ a: 1 });
  });

  it("throws an AppError with invalid_request on malformed JSON", async () => {
    const file = path.join(directory, "bad.json");
    await writeFile(file, "{not json", "utf8");

    await expect(readJson(file)).rejects.toMatchObject({
      code: "invalid_request",
      message: "Data store file contains invalid JSON.",
    });
    await expect(readJson(file)).rejects.toBeInstanceOf(AppError);
  });

  it("throws an AppError when the file cannot be read", async () => {
    await expect(readJson(path.join(directory, "missing.json"))).rejects.toMatchObject({
      code: "invalid_request",
      message: "Data store file could not be read.",
    });
  });
});

describe("atomicWriteJson", () => {
  it("writes valid JSON", async () => {
    const file = path.join(directory, "out.json");
    await atomicWriteJson(file, { ok: true });

    expect(await readJson(file)).toEqual({ ok: true });
  });

  it("leaves no temporary files behind", async () => {
    const file = path.join(directory, "out.json");
    await atomicWriteJson(file, [1, 2, 3]);

    expect(await readdir(directory)).toEqual(["out.json"]);
  });

  it("overwrites an existing file with the new value", async () => {
    const file = path.join(directory, "out.json");
    await atomicWriteJson(file, { version: 1 });
    await atomicWriteJson(file, { version: 2 });

    expect(await readJson(file)).toEqual({ version: 2 });
  });

  it("creates the parent directory when needed", async () => {
    const file = path.join(directory, "nested", "out.json");
    await atomicWriteJson(file, {});

    expect(await fileExists(file)).toBe(true);
  });
});

describe("JSONL helpers", () => {
  it("appends one compact JSON object per line", async () => {
    const file = path.join(directory, "compact.jsonl");
    await appendJsonLine(file, { n: 1 });

    expect(await readFile(file, "utf8")).toBe('{"n":1}\n');
  });

  it("appends lines that can be read back in order", async () => {
    const file = path.join(directory, "log.jsonl");
    await appendJsonLine(file, { n: 1 });
    await appendJsonLine(file, { n: 2 });

    expect(await readJsonLines(file)).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it("returns an empty array for a missing file", async () => {
    expect(await readJsonLines(path.join(directory, "missing.jsonl"))).toEqual([]);
  });

  it("skips blank and whitespace-only lines", async () => {
    const file = path.join(directory, "log.jsonl");
    await writeFile(file, '{"n":1}\n   \n{"n":2}\n', "utf8");

    expect(await readJsonLines(file)).toEqual([{ n: 1 }, { n: 2 }]);
  });
});

describe("fileExists", () => {
  it("is true for an existing file and false otherwise", async () => {
    const file = path.join(directory, "present.json");
    await writeFile(file, "{}", "utf8");

    expect(await fileExists(file)).toBe(true);
    expect(await fileExists(path.join(directory, "absent.json"))).toBe(false);
  });
});
