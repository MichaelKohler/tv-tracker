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

function formatError(
  error: unknown,
  seenErrors: Set<Error> = new Set()
): ErrorDetails {
  if (error instanceof Error) {
    seenErrors.add(error);
    const details: ErrorDetails = {
      message: error.message,
      stack: error.stack,
    };
    if ("cause" in error) {
      details.cause = formatCause(error.cause, seenErrors);
    }
    return details;
  }

  return {
    message: String(error),
  };
}

function formatCause(cause: unknown, seenErrors: Set<Error>): unknown {
  if (!(cause instanceof Error)) {
    return cause;
  }
  if (seenErrors.has(cause)) {
    return "[Circular]";
  }
  return formatError(cause, seenErrors);
}

export function serializeLogData(logData: unknown): string {
  const ancestors: unknown[] = [];

  try {
    return JSON.stringify(logData, function (this: unknown, _key, value) {
      if (typeof value === "bigint") {
        return value.toString();
      }
      if (typeof value !== "object" || value === null) {
        return value;
      }
      while (ancestors.length > 0 && ancestors.at(-1) !== this) {
        ancestors.pop();
      }
      if (ancestors.includes(value)) {
        return "[Circular]";
      }
      ancestors.push(value);
      return value;
    });
  } catch (error) {
    return JSON.stringify({
      message: "Failed to serialize log data",
      error: String(error),
    });
  }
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

  console.error(serializeLogData(logData));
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

  console.log(serializeLogData(logData));
}
