import {
  readSentryEnvironment,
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
