import * as Sentry from "@sentry/react-router";
import { StrictMode, startTransition } from "react";
import { HydratedRouter } from "react-router/dom";
import { hydrateRoot } from "react-dom/client";

import {
  resetTokenScrubbingIntegration,
  scrubResetTokens,
} from "./sentry-scrubbing";

Sentry.init({
  dsn: "https://98ad87a579a9e49c9c38b1207b520ff2@o4507469276512256.ingest.de.sentry.io/4507469276905552",
  environment: import.meta.env.MODE,
  tracesSampleRate: 1,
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
