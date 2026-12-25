// oxlint-disable import/first
import "./instrumentation.server";

import * as Sentry from "@sentry/react-router";
import { createReadableStreamFromReadable } from "@react-router/node";

import { ServerRouter } from "react-router";
import { renderToPipeableStream } from "react-dom/server";

import { getRelyingPartyConfig } from "./config.server";

getRelyingPartyConfig();

export const streamTimeout = 5_000;

export default Sentry.createSentryHandleRequest({
  ServerRouter,
  renderToPipeableStream,
  createReadableStreamFromReadable,
});

export const instrumentations = [Sentry.createSentryServerInstrumentation()];

export const handleError = Sentry.createSentryHandleError({
  logErrors: false,
});
