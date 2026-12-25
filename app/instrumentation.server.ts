import * as Sentry from "@sentry/react-router";

import { SENTRY_DSN, withoutPostgresIntegration } from "./sentry-config";
import {
  getSentryEnvironment,
  getSentryTracesSampleRate,
} from "./config.server";
import { resetTokenScrubbingIntegration } from "./sentry-scrubbing";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: getSentryEnvironment(),
  tracesSampleRate: getSentryTracesSampleRate(),
  integrations: (defaultIntegrations) => [
    ...withoutPostgresIntegration(defaultIntegrations),
    Sentry.prismaIntegration(),
    resetTokenScrubbingIntegration(),
  ],
});
