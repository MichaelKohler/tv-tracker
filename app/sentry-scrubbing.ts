const RESET_TOKEN_PATTERN = /((?:^|[?&])token=)[^&#\s"']+/gi;

export const FILTERED_VALUE = "[Filtered]";

export const scrubResetToken = (value: string): string =>
  value.replace(RESET_TOKEN_PATTERN, `$1${FILTERED_VALUE}`);

export const scrubResetTokens = <T>(value: T): T => {
  if (typeof value === "string") {
    return scrubResetToken(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map(scrubResetTokens) as T;
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        key === "token" && typeof entry === "string"
          ? FILTERED_VALUE
          : scrubResetTokens(entry),
      ])
    ) as T;
  }

  return value;
};

export const resetTokenScrubbingIntegration = () => ({
  name: "ResetTokenScrubbing",
  processEvent: <T>(event: T): T => scrubResetTokens(event),
  processSpan: <T extends object>(span: T): void => {
    Object.assign(span, scrubResetTokens(span));
  },
});
