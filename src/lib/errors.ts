export type ErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "rate_limited"
  | "feature_disabled";

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export function httpStatus(code: ErrorCode): number {
  return {
    unauthenticated: 401,
    forbidden: 403,
    not_found: 404,
    invalid: 400,
    conflict: 409,
    rate_limited: 429,
    feature_disabled: 403,
  }[code];
}
