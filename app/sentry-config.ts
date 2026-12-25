export const SENTRY_DSN =
  "https://98ad87a579a9e49c9c38b1207b520ff2@o4507469276512256.ingest.de.sentry.io/4507469276905552";

export const SENTRY_TRACES_SAMPLE_RATE = 1;

export const readSentryEnvironment = (
  root: HTMLElement,
  fallback: string
): string => root.dataset.sentryEnvironment || fallback;

export const withoutPostgresIntegration = <T extends { name: string }>(
  integrations: T[]
): T[] => integrations.filter(({ name }) => name !== "Postgres");
