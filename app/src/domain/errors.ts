/** The only error codes allowed by the assignment contract. */
export const ERROR_CODES = [
  "forbidden",
  "not_found",
  "invalid_request",
  "needs_clarification",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const HTTP_STATUS_BY_CODE: Record<ErrorCode, number> = {
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  needs_clarification: 409,
};

/** Stable HTTP status mapping for each contract error code. */
export function httpStatusFor(code: ErrorCode): number {
  return HTTP_STATUS_BY_CODE[code];
}

/** Type guard for validating an unknown value as an ErrorCode. */
export function isErrorCode(value: unknown): value is ErrorCode {
  return (
    typeof value === "string" &&
    (ERROR_CODES as readonly string[]).includes(value)
  );
}

/** Application error carrying a contract-safe code and a model-readable message. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = httpStatusFor(code);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/** Convenience factories keep call sites consistent and mutation-testable. */
export function invalidRequest(message: string): AppError {
  return new AppError("invalid_request", message);
}

export function forbidden(message: string): AppError {
  return new AppError("forbidden", message);
}

export function notFound(message: string): AppError {
  return new AppError("not_found", message);
}

export function needsClarification(message: string): AppError {
  return new AppError("needs_clarification", message);
}
