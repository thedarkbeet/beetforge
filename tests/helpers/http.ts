import { inject } from "vitest";

export type FetchOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Sent verbatim as a JSON request, e.g. malformed JSON. Overrides `body`. */
  rawBody?: string;
  cookie?: string;
  headers?: Record<string, string>;
  /**
   * `Origin` header. Defaults to the test server's own origin, as a browser
   * sends on a same-origin write; null omits it (BF-14).
   */
  origin?: string | null;
  /** `Content-Type` for a body. Defaults to application/json; null omits it. */
  contentType?: string | null;
};

export type ApiResponse<T = unknown> = {
  status: number;
  data: T;
  headers: Headers;
  setCookie: string | null;
};

/**
 * Performs a fetch request to the test API server.
 * Automatically serializes body as JSON and injects session cookie if provided.
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: FetchOptions = {},
): Promise<ApiResponse<T>> {
  const baseUrl = inject("baseUrl");
  const { method = "GET", body, rawBody, cookie, headers = {}, origin = baseUrl, contentType = "application/json" } = options;

  const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

  const reqHeaders: Record<string, string> = {};
  if (origin !== null && method !== "GET") {
    reqHeaders.Origin = origin;
  }

  const payload = rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined);
  if (payload !== undefined && contentType !== null) {
    reqHeaders["Content-Type"] = contentType;
  }
  Object.assign(reqHeaders, headers);

  if (cookie) {
    reqHeaders.Cookie = cookie;
  }

  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: payload,
    redirect: "manual",
  });

  const data = await res.json().catch(() => ({})) as T;
  const setCookie = res.headers.get("set-cookie");

  return {
    status: res.status,
    data,
    headers: res.headers,
    setCookie,
  };
}
