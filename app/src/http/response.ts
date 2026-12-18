import { AppError, type ErrorCode } from "@/domain/errors";

export interface SuccessEnvelope<T> {
  ok: true;
  data: T;
}

export interface ErrorDetail {
  code: ErrorCode;
  message: string;
}

export interface ErrorEnvelope {
  ok: false;
  error: ErrorDetail;
}

export type Envelope<T> = SuccessEnvelope<T> | ErrorEnvelope;

/** Wrap successful payload data in the contract success envelope. */
export function ok<T>(data: T): SuccessEnvelope<T> {
  return { ok: true, data };
}

/** Build the contract error envelope from a code and message. */
export function fail(code: ErrorCode, message: string): ErrorEnvelope {
  return { ok: false, error: { code, message } };
}

/** Convert an AppError into the contract error envelope. */
export function failFromError(error: AppError): ErrorEnvelope {
  return fail(error.code, error.message);
}

/**
 * Map any failure to a contract-safe Response. Unexpected errors are collapsed
 * to a generic invalid_request so no stack trace, path, or internal detail leaks.
 */
export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json(failFromError(error), { status: error.status });
  }
  return Response.json(fail("invalid_request", "Request could not be processed."), {
    status: 400,
  });
}
