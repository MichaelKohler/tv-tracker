import "@testing-library/jest-dom";
import {
  RouterContextProvider,
  createRoutesStub,
  createStaticHandler,
} from "react-router";
import { render, screen, waitFor } from "@testing-library/react";

import { FLAGS, evaluateBoolean } from "./flags.server";
import {
  getCorrelationId,
  memoizeSessionLookup,
} from "./request-context.server";
import { getUser, getUserId } from "./session.server";
import { useIsLoggedIn } from "./utils";

import DefaultApp, { ErrorBoundary, loader, middleware } from "./root";

vi.mock("./db.server");
vi.mock("./flags.server");
vi.mock("./session.server", async () => ({
  ...(await vi.importActual("./session.server")),
  getUser: vi.fn<typeof getUser>(),
  getUserId: vi.fn<typeof getUserId>(),
}));

const PLEX_TOKEN = "e4fe1d61-ab49-4e08-ace4-bc070821e9b1";

const user = {
  id: "user-1",
  email: "foo@example.com",
  plexToken: PLEX_TOKEN,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const request = new Request("http://localhost/");

const callLoader = () =>
  loader({
    request,
    context: new RouterContextProvider(),
    url: new URL(request.url),
    pattern: "",
    params: {},
  });

const LoginState = () => <p>{useIsLoggedIn() ? "logged in" : "logged out"}</p>;

const renderLoginState = () => {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      loader: callLoader,
      Component: LoginState,
    },
  ]);

  render(<Stub />);
};

describe("root loader", () => {
  it("reports a logged out visitor", async () => {
    vi.mocked(getUser).mockResolvedValue(null);

    const data = await callLoader();

    expect(data.isLoggedIn).toBe(false);
  });

  it("reports a logged in user without exposing the user record", async () => {
    vi.mocked(getUser).mockResolvedValue(user);

    const data = await callLoader();

    expect(data.isLoggedIn).toBe(true);
    expect(data).not.toHaveProperty("user");
    expect(JSON.stringify(data)).not.toContain(PLEX_TOKEN);
    expect(JSON.stringify(data)).not.toContain(user.email);
  });

  it("evaluates the feature flags for the logged in user", async () => {
    vi.mocked(getUserId).mockResolvedValueOnce(user.id);
    vi.mocked(getUser).mockResolvedValue(user);

    await callLoader();

    expect(evaluateBoolean).toHaveBeenCalledWith(
      FLAGS.MAINTENANCE_MODE_DISABLED,
      user.id
    );
    expect(evaluateBoolean).toHaveBeenCalledWith(FLAGS.STATS_ROUTE, user.id);
    expect(evaluateBoolean).toHaveBeenCalledWith(
      FLAGS.RECOMMENDATIONS,
      user.id
    );
  });

  it("propagates the forced logout for a session without a user", async () => {
    const forcedLogout = new Response(null, { status: 302 });
    vi.mocked(getUser).mockRejectedValue(forcedLogout);

    await expect(callLoader()).rejects.toBe(forcedLogout);
  });
});

describe("Sentry settings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("are rendered on the document for the client to read", async () => {
    vi.stubEnv("SENTRY_ENVIRONMENT", "staging");
    vi.stubEnv("SENTRY_TRACES_SAMPLE_RATE", "0");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getUser).mockResolvedValue(null);

    const Stub = createRoutesStub([
      { id: "root", path: "/", loader: callLoader, Component: DefaultApp },
    ]);

    render(<Stub />);

    await waitFor(() =>
      expect(document.querySelector("html")).toHaveAttribute(
        "data-sentry-environment",
        "staging"
      )
    );
    expect(document.querySelector("html")).toHaveAttribute(
      "data-sentry-traces-sample-rate",
      "0"
    );
  });
});

describe("root middleware", () => {
  it("shares one request context across parallel loaders", async () => {
    const correlationIds: string[] = [];
    const lookupSession = vi.fn<() => Promise<string | undefined>>(
      async () => "user-1"
    );
    const probeLoader = async () => {
      correlationIds.push(getCorrelationId());
      return memoizeSessionLookup("session-token", lookupSession);
    };
    const handler = createStaticHandler([
      {
        id: "root",
        path: "/",
        middleware,
        loader: probeLoader,
        children: [{ id: "child", index: true, loader: probeLoader }],
      },
    ]);

    await handler.query(request, {
      requestContext: new RouterContextProvider(),
      generateMiddlewareResponse: async (query) => {
        await query(request);
        return new Response();
      },
    });

    expect(correlationIds).toHaveLength(2);
    expect(correlationIds[0]).not.toBe("no-context");
    expect(correlationIds[1]).toBe(correlationIds[0]);
    expect(lookupSession).toHaveBeenCalledTimes(1);
  });
});

describe("useIsLoggedIn", () => {
  it("is true for a logged in user", async () => {
    vi.mocked(getUser).mockResolvedValue(user);

    renderLoginState();

    expect(await screen.findByText("logged in")).toBeInTheDocument();
  });

  it("is false for a logged out visitor", async () => {
    vi.mocked(getUser).mockResolvedValue(null);

    renderLoginState();

    expect(await screen.findByText("logged out")).toBeInTheDocument();
  });
});

describe("ErrorBoundary", () => {
  it("renders the error page when the root loader fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getUser).mockRejectedValue(new Error("database unreachable"));

    const Stub = createRoutesStub([
      {
        id: "root",
        path: "/",
        loader: callLoader,
        Component: LoginState,
        ErrorBoundary,
      },
    ]);

    render(<Stub />);

    expect(
      await screen.findByText("Something went wrong. Please try again.")
    ).toBeInTheDocument();
    expect(screen.queryByText("Maintenance mode")).not.toBeInTheDocument();
  });
});
