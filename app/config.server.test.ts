import { describe, expect, it } from "vitest";

import {
  getRelyingPartyConfig,
  getSentryEnvironment,
  getSentryTracesSampleRate,
} from "./config.server";

describe("getRelyingPartyConfig", () => {
  it("falls back to localhost defaults outside production", () => {
    expect(getRelyingPartyConfig({ NODE_ENV: "test" })).toEqual({
      name: "TV Tracker",
      id: "localhost",
      origin: "http://localhost:5173",
    });
  });

  it("reads the relying party from the environment", () => {
    expect(
      getRelyingPartyConfig({
        NODE_ENV: "production",
        RP_NAME: "Custom App",
        RP_ID: "example.com",
        RP_ORIGIN: "https://tv.example.com",
      })
    ).toEqual({
      name: "Custom App",
      id: "example.com",
      origin: "https://tv.example.com",
    });
  });

  it.each(["RP_ID", "RP_ORIGIN"])("requires %s in production", (missingKey) => {
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      RP_ID: "example.com",
      RP_ORIGIN: "https://example.com",
    };
    delete env[missingKey];

    expect(() => getRelyingPartyConfig(env)).toThrow(
      `${missingKey} must be set in production`
    );
  });

  it("rejects an origin that is not a URL", () => {
    expect(() =>
      getRelyingPartyConfig({ NODE_ENV: "test", RP_ORIGIN: "not a url" })
    ).toThrow("RP_ORIGIN must be a valid URL");
  });

  it.each(["https://example.com/", "https://example.com/app"])(
    "rejects an origin with a path: %s",
    (origin) => {
      expect(() =>
        getRelyingPartyConfig({
          NODE_ENV: "test",
          RP_ID: "example.com",
          RP_ORIGIN: origin,
        })
      ).toThrow("RP_ORIGIN must be a bare origin");
    }
  );

  it("rejects plain http for a public host", () => {
    expect(() =>
      getRelyingPartyConfig({
        NODE_ENV: "test",
        RP_ID: "example.com",
        RP_ORIGIN: "http://example.com",
      })
    ).toThrow("RP_ORIGIN must use https");
  });

  it("rejects an RP_ID that does not cover the origin hostname", () => {
    expect(() =>
      getRelyingPartyConfig({
        NODE_ENV: "test",
        RP_ID: "example.com",
        RP_ORIGIN: "https://example.org",
      })
    ).toThrow('RP_ID "example.com" must equal the RP_ORIGIN hostname');
  });

  it("rejects an RP_ID that only shares a suffix without a dot", () => {
    expect(() =>
      getRelyingPartyConfig({
        NODE_ENV: "test",
        RP_ID: "example.com",
        RP_ORIGIN: "https://badexample.com",
      })
    ).toThrow("must equal the RP_ORIGIN hostname");
  });
});

describe("getSentryEnvironment", () => {
  it("prefers SENTRY_ENVIRONMENT", () => {
    expect(
      getSentryEnvironment({
        NODE_ENV: "production",
        SENTRY_ENVIRONMENT: "staging",
      })
    ).toBe("staging");
  });

  it("falls back to NODE_ENV when SENTRY_ENVIRONMENT is empty", () => {
    expect(
      getSentryEnvironment({ NODE_ENV: "production", SENTRY_ENVIRONMENT: "" })
    ).toBe("production");
  });

  it("falls back to development when nothing is set", () => {
    expect(getSentryEnvironment({} as NodeJS.ProcessEnv)).toBe("development");
  });
});

describe("getSentryTracesSampleRate", () => {
  it("reads SENTRY_TRACES_SAMPLE_RATE", () => {
    expect(
      getSentryTracesSampleRate({
        NODE_ENV: "production",
        SENTRY_TRACES_SAMPLE_RATE: "0.25",
      })
    ).toBe(0.25);
  });

  it("defaults to 1", () => {
    expect(getSentryTracesSampleRate({ NODE_ENV: "production" })).toBe(1);
  });
});
