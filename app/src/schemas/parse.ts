import type { ZodError, ZodType, z } from "zod";
import { invalidRequest } from "@/domain/errors";
import {
  envelopeSchema,
  envelopeWithArgs,
  type EnvelopeInput,
} from "./envelope";

const MAX_MESSAGE_LENGTH = 200;

/**
 * Produce a short, model-readable message from the first Zod issue.
 * Never includes a stack trace, file path, or raw received value.
 */
export function describeZodError(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) {
    return "Invalid request.";
  }
  const location = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  const message = `Invalid request: ${location}${issue.message}`;
  return message.length > MAX_MESSAGE_LENGTH
    ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…`
    : message;
}

/** Validate with any Zod schema, mapping all failures to `invalid_request`. */
export function parseWithSchema<S extends ZodType>(
  schema: S,
  value: unknown,
): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) {
    return result.data;
  }
  throw invalidRequest(describeZodError(result.error));
}

export function parseEnvelope(value: unknown): EnvelopeInput {
  return parseWithSchema(envelopeSchema, value);
}

export function parseArgs<S extends ZodType>(schema: S, value: unknown): z.output<S> {
  return parseWithSchema(schema, value);
}

/** Strict one-pass parse of envelope + tool args. */
export function parseRequest<S extends ZodType>(argsSchema: S, value: unknown) {
  return parseWithSchema(envelopeWithArgs(argsSchema), value);
}
