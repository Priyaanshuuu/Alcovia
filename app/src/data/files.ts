import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/domain/errors";
import { DATA_ENCODING } from "./constants";

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readJson<T>(filePath: string): Promise<T> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, DATA_ENCODING);
  } catch {
    throw new AppError("invalid_request", "Data store file could not be read.");
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new AppError("invalid_request", "Data store file contains invalid JSON.");
  }
}

/** Write via temp file + rename so readers never observe partial JSON. */
export async function atomicWriteJson(
  filePath: string,
  value: unknown,
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${randomUUID()}`;
  try {
    await fs.writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, DATA_ENCODING);
    await fs.rename(tempPath, filePath);
  } finally {
    await fs.rm(tempPath, { force: true });
  }
}

export async function appendJsonLine(
  filePath: string,
  value: unknown,
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, `${JSON.stringify(value)}\n`, DATA_ENCODING);
}

export async function readJsonLines(filePath: string): Promise<unknown[]> {
  if (!(await fileExists(filePath))) {
    return [];
  }
  const raw = await fs.readFile(filePath, DATA_ENCODING);
  return raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown);
}
