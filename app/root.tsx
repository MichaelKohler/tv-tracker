import * as Sentry from "@sentry/react-router";
import type {
  HeadersFunction,
  LinksFunction,
  LoaderFunctionArgs,
  MetaFunction,
} from "react-router";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useLoaderData,
  useRouteError,
  useRouteLoaderData,
} from "react-router";
import React from "react";

import { FLAGS, evaluateBoolean } from "./flags.server";
import {
  getSentryEnvironment,
  getSentryTracesSampleRate,
} from "./config.server";
import { getUser, getUserId } from "./session.server";
import Footer from "./components/footer";
import Header from "./components/header";
import { requestContextMiddleware } from "./request-context.server";
import tailwindStylesheetUrl from "./styles/tailwind.css?url";

export const middleware = [requestContextMiddleware];

export function headers(): ReturnType<HeadersFunction> {
  return {
    "Permissions-Policy":
      "accelerometer=(), ambient-light-sensor=(), battery=(), camera=(), microphone=(), geolocation=(), gyroscope=()",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}

export function links(): ReturnType<LinksFunction> {
  return [{ rel: "stylesheet", href: tailwindStylesheetUrl }];
}

export function meta(): ReturnType<MetaFunction> {
  return [
    {
      title: "tv-tracker",
    },
  ];
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const userId = await getUserId(request);
  const [
    maintenanceModeDisabled,
    upcomingRoute,
    recentlyWatchedRoute,
    statsRoute,
    archiveEnabled,
    recommendations,
  ] = await Promise.all([
    evaluateBoolean(FLAGS.MAINTENANCE_MODE_DISABLED, userId),
    evaluateBoolean(FLAGS.UPCOMING_ROUTE, userId),
    evaluateBoolean(FLAGS.RECENTLY_WATCHED_ROUTE, userId),
    evaluateBoolean(FLAGS.STATS_ROUTE, userId),
    evaluateBoolean(FLAGS.ARCHIVE, userId),
    evaluateBoolean(FLAGS.RECOMMENDATIONS, userId),
  ]);

  return {
    isLoggedIn: Boolean(await getUser(request)),
    sentryEnvironment: getSentryEnvironment(),
    sentryTracesSampleRate: getSentryTracesSampleRate(),
    features: {
      maintenanceMode: !maintenanceModeDisabled,
      upcomingRoute,
      recentlyWatchedRoute,
      statsRoute,
      archive: archiveEnabled,
      recommendations,
    },
  };
};

const FALLBACK_FEATURES = {
  maintenanceMode: false,
  upcomingRoute: false,
  recentlyWatchedRoute: false,
  statsRoute: false,
  archive: false,
  recommendations: false,
};

function App({
  features,
  renderLoginButtons = true,
  children,
}: {
  children?: React.ReactNode;
  features: {
    maintenanceMode: boolean;
    upcomingRoute: boolean;
    recentlyWatchedRoute: boolean;
    statsRoute: boolean;
    archive: boolean;
    recommendations: boolean;
  };
  renderLoginButtons?: boolean;
}) {
  const rootData = useRouteLoaderData<typeof loader>("root");

  return (
    <html
      lang="en"
      className="h-full"
      data-sentry-environment={rootData?.sentryEnvironment}
      data-sentry-traces-sample-rate={rootData?.sentryTracesSampleRate}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Dosis:wght@700&family=Raleway&display=swap"
          rel="stylesheet"
        />
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="h-full">
        <Header renderLoginButtons={renderLoginButtons} features={features} />
        {features.maintenanceMode ? (
          <main className="my-8 mx-auto flex min-h-full w-full max-w-md flex-col px-8">
            <h1 className="font-title text-3xl">Maintenance mode</h1>
            <p className="mt-4">
              We are currently working on some improvements. We will be back
              shortly!
            </p>
            <p className="mt-4">
              Any changes you may perform on data might not be persisted.
            </p>
          </main>
        ) : (
          <Outlet />
        )}
        {children}
        <Footer />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

function DefaultApp() {
  const { features } = useLoaderData<typeof loader>();

  return <App features={features} />;
}

export default DefaultApp;

export function ErrorBoundary() {
  const features =
    useRouteLoaderData<typeof loader>("root")?.features ?? FALLBACK_FEATURES;
  const error = useRouteError();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <App features={features}>
        <main className="flex h-full min-h-screen justify-center bg-white">
          <h1 className="mt-10 font-title text-3xl">Page not found</h1>
        </main>
      </App>
    );
  }

  console.error(error);
  Sentry.captureException(error);

  return (
    <App features={features} renderLoginButtons={false}>
      <main className="flex h-full min-h-screen justify-center bg-white">
        <h1 className="mt-10 font-title text-3xl">
          Something went wrong. Please try again.
        </h1>
      </main>
    </App>
  );
}
