/**
 * Safe structured logging. Never pass audio, transcripts, message bodies,
 * access tokens, cookies or API keys to this helper.
 */
type LogValue = string | number | boolean | null | undefined;

export function logInfo(scope: string, event: string, fields: Record<string, LogValue> = {}): void {
  const safe = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
  console.log(`[${scope}] ${event}`, JSON.stringify(safe));
}

export function logWarn(scope: string, event: string, fields: Record<string, LogValue> = {}): void {
  const safe = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
  console.warn(`[${scope}] ${event}`, JSON.stringify(safe));
}

export function logError(scope: string, event: string, fields: Record<string, LogValue> = {}): void {
  const safe = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
  console.error(`[${scope}] ${event}`, JSON.stringify(safe));
}

export function errorFields(error: unknown): Record<string, LogValue> {
  if (error && typeof error === "object") {
    const record = error as { name?: unknown; message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown };
    return {
      errorName: typeof record.name === "string" ? record.name : undefined,
      errorCode: typeof record.code === "string" ? record.code : undefined,
      status:
        typeof record.status === "number"
          ? record.status
          : typeof record.statusCode === "number"
            ? record.statusCode
            : undefined,
    };
  }
  return { errorName: typeof error };
}
