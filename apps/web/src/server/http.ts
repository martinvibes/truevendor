import "server-only";

import { NextResponse } from "next/server";

import type { ApiError } from "@/lib/api";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
} as const;

export function json<T>(body: T, init: { status?: number; headers?: Record<string, string> } = {}) {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { "Cache-Control": "no-store", ...init.headers },
  });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
) {
  return json<ApiError>({ error: { code, message } }, { status, headers });
}

export function tooManyRequests(retryAfter: number, headers: Record<string, string> = {}) {
  return apiError(429, "rate_limited", "Too many requests. Try again shortly.", {
    ...headers,
    "Retry-After": String(retryAfter),
  });
}

/** Parses a JSON body, returning `null` for anything that is not valid JSON. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
