import { z } from "zod";
import type { CallerContext } from "@/domain/types";
import { nonEmptyString, roleSchema } from "./common";

/** Generic args record used for the first pass before tool-specific validation. */
export const genericArgsSchema = z.record(z.string(), z.unknown());

export const envelopeSchema = z.strictObject({
  caller_id: nonEmptyString,
  role: roleSchema,
  args: genericArgsSchema,
});

export type EnvelopeInput = z.output<typeof envelopeSchema>;

/** Strict envelope bound to a concrete tool args schema (single-pass parsing). */
export function envelopeWithArgs<S extends z.ZodType>(argsSchema: S) {
  return z.strictObject({
    caller_id: nonEmptyString,
    role: roleSchema,
    args: argsSchema,
  });
}

export type ValidatedRequest<S extends z.ZodType> = CallerContext & {
  args: z.output<S>;
};
