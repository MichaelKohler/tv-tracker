import { createHmac } from "node:crypto";
import invariant from "tiny-invariant";

import { getCorrelationId, getUserId } from "./request-context.server";

const EMAIL_HASH_LENGTH = 16;

export function hashEmail(email: string): string {
  const secret = process.env.SESSION_SECRET;
  invariant(secret, "SESSION_SECRET must be set");

  return createHmac("sha256", secret)
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, EMAIL_HASH_LENGTH);
}

type LogContext = Record<string, unknown>;

interface ErrorDetails {
  message: string;
  stack?: string;
  cause?: unknown;
}

function formatError(error: unknown): ErrorDetails {
  if (error instanceof Error) {
    const details: ErrorDetails = {
      message: error.message,
      stack: error.stack,
    };
    if ("cause" in error) {
      details.cause = error.cause;
    }
    return details;
  }

  return {
    message: String(error),
  };
}

export function logError(
  message: string,
  context: LogContext = {},
  error?: unknown
): void {
  const correlationId = getCorrelationId();
  const userId = getUserId();

  const logData = {
    meta: {
      timestamp: new Date().toISOString(),
      level: "error",
      correlationId,
      environment: process.env.ENVIRONMENT_NAME || "development",
      ...(userId ? { userId } : {}),
    },
    message,
    context,
    ...(error ? { error: formatError(error) } : {}),
  };

  console.error(JSON.stringify(logData, null, 2));
}

export function logInfo(message: string, context: LogContext = {}): void {
  const correlationId = getCorrelationId();
  const userId = getUserId();

  const logData = {
    meta: {
      timestamp: new Date().toISOString(),
      level: "info",
      correlationId,
      environment: process.env.ENVIRONMENT_NAME || "development",
      ...(userId ? { userId } : {}),
    },
    message,
    context,
  };

  console.log(JSON.stringify(logData, null, 2));
}
