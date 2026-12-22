import { NextResponse } from "next/server";

/** Stable error codes from docs/API.md. `error` stays human-readable. */
export type ApiErrorCode
  = | "INVALID_INPUT"
    | "UNAUTHORIZED"
    | "NOT_FOUND"
    | "ARCHIVED_RESOURCE"
    | "INTERNAL_ERROR";

const STATUS: Record<ApiErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  ARCHIVED_RESOURCE: 409,
  INTERNAL_ERROR: 500,
};

export function apiError(code: ApiErrorCode, error: string, field?: string) {
  return NextResponse.json(
    field ? { error, code, field } : { error, code },
    { status: STATUS[code] },
  );
}
