import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers?: Record<string, string>;

  constructor(
    message: string,
    options: { status?: number; code?: string; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "AppError";
    this.status = options.status ?? 500;
    this.code = options.code ?? "internal_error";
    this.headers = options.headers;
  }
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  headers?: HeadersInit,
): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export function zodMessage(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Some details are missing or invalid.";
  return issue.message || "Some details are missing or invalid.";
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return jsonError(error.code, error.message, error.status, error.headers);
  }
  if (error instanceof ZodError) {
    return jsonError("validation_error", zodMessage(error), 422);
  }
  const maybe = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (
    maybe &&
    typeof maybe.status === "number" &&
    maybe.status >= 400 &&
    maybe.status < 600 &&
    typeof maybe.code === "string" &&
    typeof maybe.message === "string"
  ) {
    return jsonError(maybe.code, maybe.message, maybe.status);
  }
  // Never log the error message: it can contain user content or row values.
  const name = error instanceof Error ? error.name : typeof error;
  const code =
    error && typeof error === "object" && "code" in error && typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : undefined;
  console.error("[api] unexpected error", JSON.stringify({ name, code }));
  return jsonError("internal_error", "Something went wrong. Please try again.", 500);
}

export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("Send a valid JSON body.", { status: 400, code: "invalid_json" });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(zodMessage(parsed.error), { status: 422, code: "validation_error" });
  }
  return parsed.data;
}

export function requireQueryParam(url: URL, name: string): string {
  const value = url.searchParams.get(name)?.trim();
  if (!value) throw new AppError(`Add the ${name} query parameter.`, { status: 422, code: "validation_error" });
  return value;
}
