import * as Sentry from "@sentry/react-router";
import { StrictMode, startTransition } from "react";
import { HydratedRouter } from "react-router/dom";
import { hydrateRoot } from "react-dom/client";

import {
  SENTRY_DSN,
  readSentryEnvironment,
  readTracesSampleRate,
} from "./sentry-config";
import {
  resetTokenScrubbingIntegration,
  scrubResetTokens,
} from "./sentry-scrubbing";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: readSentryEnvironment(
    document.documentElement,
    import.meta.env.MODE
  ),
  tracesSampleRate: readTracesSampleRate(document.documentElement),
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1,
  beforeBreadcrumb: scrubResetTokens,

  integrations: [
    Sentry.reactRouterTracingIntegration(),
    Sentry.httpClientIntegration(),
    Sentry.replayIntegration({ beforeAddRecordingEvent: scrubResetTokens }),
    resetTokenScrubbingIntegration(),
  ],
});

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter
        instrumentations={[Sentry.createSentryClientInstrumentation()]}
      />
    </StrictMode>
  );
});
