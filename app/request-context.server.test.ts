import { RouterContextProvider, createStaticHandler } from "react-router";

import {
  getCorrelationId,
  memoizeSessionLookup,
  requestContextMiddleware,
} from "./request-context.server";

const SESSION_TOKEN = "session-token";

const createLoaderProbe = () => {
  const correlationIds: string[] = [];
  const lookupSession = vi.fn<() => Promise<string | undefined>>(
    async () => "user-1"
  );
  const loader = async () => {
    await Promise.resolve();
    correlationIds.push(getCorrelationId());
    return memoizeSessionLookup(SESSION_TOKEN, lookupSession);
  };
  return { correlationIds, lookupSession, loader };
};

const runRequest = async (
  loader: () => Promise<string | undefined>,
  headers: HeadersInit = {}
) => {
  const handler = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: [requestContextMiddleware],
      loader,
      children: [{ id: "child", index: true, loader }],
    },
  ]);
  const request = new Request("http://localhost/", { headers });

  await handler.query(request, {
    requestContext: new RouterContextProvider(),
    generateMiddlewareResponse: async (query) => {
      await query(request);
      return new Response();
    },
  });
};

describe("requestContextMiddleware", () => {
  it("shares one correlation ID across parallel loaders of a request", async () => {
    const { correlationIds, loader } = createLoaderProbe();

    await runRequest(loader);

    expect(correlationIds).toHaveLength(2);
    expect(correlationIds[0]).not.toBe("no-context");
    expect(correlationIds[1]).toBe(correlationIds[0]);
  });

  it("looks up the session once across parallel loaders of a request", async () => {
    const { lookupSession, loader } = createLoaderProbe();

    await runRequest(loader);

    expect(lookupSession).toHaveBeenCalledTimes(1);
  });

  it("uses the correlation ID from the request header", async () => {
    const { correlationIds, loader } = createLoaderProbe();

    await runRequest(loader, { "x-correlation-id": "incoming-id" });

    expect(correlationIds).toEqual(["incoming-id", "incoming-id"]);
  });

  it("gives each request its own context", async () => {
    const first = createLoaderProbe();
    const second = createLoaderProbe();

    await Promise.all([runRequest(first.loader), runRequest(second.loader)]);

    expect(first.correlationIds[0]).not.toBe(second.correlationIds[0]);
    expect(first.lookupSession).toHaveBeenCalledTimes(1);
    expect(second.lookupSession).toHaveBeenCalledTimes(1);
  });
});
