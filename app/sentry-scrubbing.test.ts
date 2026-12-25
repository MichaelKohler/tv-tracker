import {
  FILTERED_VALUE,
  resetTokenScrubbingIntegration,
  scrubResetToken,
  scrubResetTokens,
} from "./sentry-scrubbing";

describe("scrubResetToken", () => {
  it("filters the token query parameter", () => {
    expect(scrubResetToken("https://example.com/account?token=abc123")).toBe(
      `https://example.com/account?token=${FILTERED_VALUE}`
    );
  });

  it("keeps other query parameters", () => {
    expect(scrubResetToken("/account?foo=bar&token=abc123&baz=1#top")).toBe(
      `/account?foo=bar&token=${FILTERED_VALUE}&baz=1#top`
    );
  });

  it("filters a bare query string", () => {
    expect(scrubResetToken("?token=abc123")).toBe(`?token=${FILTERED_VALUE}`);
  });

  it("does not touch parameters that only end in token", () => {
    expect(scrubResetToken("/account?plexToken=abc123")).toBe(
      "/account?plexToken=abc123"
    );
  });
});

describe("scrubResetTokens", () => {
  it("filters tokens in nested objects and arrays", () => {
    const event = {
      transaction: "/account",
      request: {
        url: "https://example.com/account?token=abc123",
        query_string: "token=abc123",
      },
      breadcrumbs: [{ data: { from: "/", to: "/account?token=abc123" } }],
      spans: [{ data: { "url.query": "?token=abc123", count: 2 } }],
      urls: ["https://example.com/account?token=abc123"],
    };

    expect(scrubResetTokens(event)).toEqual({
      transaction: "/account",
      request: {
        url: `https://example.com/account?token=${FILTERED_VALUE}`,
        query_string: `token=${FILTERED_VALUE}`,
      },
      breadcrumbs: [
        { data: { from: "/", to: `/account?token=${FILTERED_VALUE}` } },
      ],
      spans: [{ data: { "url.query": `?token=${FILTERED_VALUE}`, count: 2 } }],
      urls: [`https://example.com/account?token=${FILTERED_VALUE}`],
    });
  });

  it("filters values stored under a token key", () => {
    expect(scrubResetTokens({ query: { token: "abc123" } })).toEqual({
      query: { token: FILTERED_VALUE },
    });
  });

  it("keeps non-string values", () => {
    expect(scrubResetTokens({ a: null, b: 1, c: true })).toEqual({
      a: null,
      b: 1,
      c: true,
    });
  });
});

describe("resetTokenScrubbingIntegration", () => {
  it("scrubs events passed to processEvent", () => {
    const integration = resetTokenScrubbingIntegration();

    expect(
      integration.processEvent({ request: { url: "/account?token=abc123" } })
    ).toEqual({ request: { url: `/account?token=${FILTERED_VALUE}` } });
  });

  it("scrubs streamed spans in place", () => {
    const span = {
      name: "GET /account?token=abc123",
      attributes: { "url.full": "https://example.com/account?token=abc123" },
    };

    resetTokenScrubbingIntegration().processSpan(span);

    expect(span).toEqual({
      name: `GET /account?token=${FILTERED_VALUE}`,
      attributes: {
        "url.full": `https://example.com/account?token=${FILTERED_VALUE}`,
      },
    });
  });
});
