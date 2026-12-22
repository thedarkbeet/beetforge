import { NextResponse } from "next/server";

/** Stable error codes from docs/API.md. `error` stays human-readable. */
export type ApiErrorCode
  = | "INVALID_INPUT"
    | "UNAUTHORIZED"
    | "FORBIDDEN_ORIGIN"
    | "NOT_FOUND"
    | "ARCHIVED_RESOURCE"
    | "PAYLOAD_TOO_LARGE"
    | "UNSUPPORTED_MEDIA_TYPE"
    | "INTERNAL_ERROR";

const STATUS: Record<ApiErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN_ORIGIN: 403,
  NOT_FOUND: 404,
  ARCHIVED_RESOURCE: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INTERNAL_ERROR: 500,
};

export function apiError(code: ApiErrorCode, error: string, field?: string) {
  return NextResponse.json(
    field ? { error, code, field } : { error, code },
    { status: STATUS[code] },
  );
}
