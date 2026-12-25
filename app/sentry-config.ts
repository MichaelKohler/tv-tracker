export const SENTRY_DSN =
  "https://98ad87a579a9e49c9c38b1207b520ff2@o4507469276512256.ingest.de.sentry.io/4507469276905552";

const DEFAULT_TRACES_SAMPLE_RATE = 1;

export const parseTracesSampleRate = (value: string | undefined): number => {
  if (!value?.trim()) {
    return DEFAULT_TRACES_SAMPLE_RATE;
  }

  const rate = Number(value);
  return rate >= 0 && rate <= 1 ? rate : DEFAULT_TRACES_SAMPLE_RATE;
};

export const readSentryEnvironment = (
  root: HTMLElement,
  fallback: string
): string => root.dataset.sentryEnvironment || fallback;

export const readTracesSampleRate = (root: HTMLElement): number =>
  parseTracesSampleRate(root.dataset.sentryTracesSampleRate);

export const withoutPostgresIntegration = <T extends { name: string }>(
  integrations: T[]
): T[] => integrations.filter(({ name }) => name !== "Postgres");
