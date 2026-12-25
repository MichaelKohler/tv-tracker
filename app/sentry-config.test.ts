import {
  parseTracesSampleRate,
  readSentryEnvironment,
  readTracesSampleRate,
  withoutPostgresIntegration,
} from "./sentry-config";

describe("readSentryEnvironment", () => {
  it("reads the environment rendered by the server", () => {
    const root = document.createElement("html");
    root.setAttribute("data-sentry-environment", "staging");

    expect(readSentryEnvironment(root, "production")).toBe("staging");
  });

  it("uses the fallback when the server rendered no environment", () => {
    const root = document.createElement("html");

    expect(readSentryEnvironment(root, "production")).toBe("production");
  });
});

describe("withoutPostgresIntegration", () => {
  it("removes only the Postgres integration", () => {
    expect(
      withoutPostgresIntegration([
        { name: "Http" },
        { name: "Postgres" },
        { name: "Prisma" },
      ])
    ).toEqual([{ name: "Http" }, { name: "Prisma" }]);
  });
});

describe("parseTracesSampleRate", () => {
  it.each([
    ["0", 0],
    ["0.1", 0.1],
    ["1", 1],
  ])("accepts %s", (value, expected) => {
    expect(parseTracesSampleRate(value)).toBe(expected);
  });

  it.each([undefined, "", " ", "abc", "-0.5", "10"])(
    "falls back to 1 for %j",
    (value) => {
      expect(parseTracesSampleRate(value)).toBe(1);
    }
  );
});

describe("readTracesSampleRate", () => {
  it("reads the rate rendered by the server", () => {
    const root = document.createElement("html");
    root.setAttribute("data-sentry-traces-sample-rate", "0");

    expect(readTracesSampleRate(root)).toBe(0);
  });

  it("uses the default when the server rendered no rate", () => {
    expect(readTracesSampleRate(document.createElement("html"))).toBe(1);
  });
});
