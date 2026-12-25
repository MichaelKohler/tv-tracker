import * as Sentry from "@sentry/react-router";

import {
  SENTRY_DSN,
  SENTRY_TRACES_SAMPLE_RATE,
  withoutPostgresIntegration,
} from "./sentry-config";
import { getSentryEnvironment } from "./config.server";
import { resetTokenScrubbingIntegration } from "./sentry-scrubbing";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: getSentryEnvironment(),
  tracesSampleRate: SENTRY_TRACES_SAMPLE_RATE,
  integrations: (defaultIntegrations) => [
    ...withoutPostgresIntegration(defaultIntegrations),
    Sentry.prismaIntegration(),
    resetTokenScrubbingIntegration(),
  ],
});
