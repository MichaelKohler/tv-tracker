import {
  hashEmail,
  logError,
  logInfo,
  serializeLogData,
} from "./logger.server";

describe("hashEmail", () => {
  const originalSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    process.env.SESSION_SECRET = originalSecret;
  });

  it("returns a short hex hash that does not contain the email", () => {
    const hash = hashEmail("user@example.com");

    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(hash).not.toContain("user");
  });

  it("returns the same hash for the same email", () => {
    expect(hashEmail("user@example.com")).toBe(hashEmail("user@example.com"));
  });

  it("ignores case and surrounding whitespace", () => {
    expect(hashEmail("  User@Example.com ")).toBe(
      hashEmail("user@example.com")
    );
  });

  it("returns different hashes for different emails", () => {
    expect(hashEmail("user@example.com")).not.toBe(
      hashEmail("other@example.com")
    );
  });

  it("depends on the session secret", () => {
    const hash = hashEmail("user@example.com");
    process.env.SESSION_SECRET = "another-secret";

    expect(hashEmail("user@example.com")).not.toBe(hash);
  });

  it("throws when the session secret is missing", () => {
    delete process.env.SESSION_SECRET;

    expect(() => hashEmail("user@example.com")).toThrow(
      "SESSION_SECRET must be set"
    );
  });

  it("keeps the email out of log output", () => {
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});

    logInfo("User login attempt", {
      emailHash: hashEmail("user@example.com"),
    });

    expect(String(consoleLog.mock.calls[0]![0])).not.toContain(
      "user@example.com"
    );
    consoleLog.mockRestore();
  });
});

describe("serializeLogData", () => {
  it("writes the log entry on a single line", () => {
    expect(serializeLogData({ message: "hi", context: { a: 1 } })).toBe(
      '{"message":"hi","context":{"a":1}}'
    );
  });

  it("marks circular references instead of throwing", () => {
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;

    expect(JSON.parse(serializeLogData({ circular }))).toEqual({
      circular: { name: "loop", self: "[Circular]" },
    });
  });

  it("keeps repeated references that are not circular", () => {
    const shared = { value: 1 };

    expect(
      JSON.parse(serializeLogData({ first: shared, second: shared }))
    ).toEqual({
      first: { value: 1 },
      second: { value: 1 },
    });
  });

  it("writes bigint values as strings", () => {
    expect(serializeLogData({ counter: BigInt(5) })).toBe('{"counter":"5"}');
  });

  it("falls back to an error entry when serialization throws", () => {
    const throwing = {
      toJSON() {
        throw new Error("boom");
      },
    };

    expect(JSON.parse(serializeLogData(throwing))).toEqual({
      message: "Failed to serialize log data",
      error: "Error: boom",
    });
  });
});

describe("logError", () => {
  it("logs errors with a circular cause on a single line", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const inner = new Error("inner");
    const outer = new Error("outer", { cause: inner });
    inner.cause = outer;
    const circularCause: Record<string, unknown> = {};
    circularCause.self = circularCause;

    expect(() => logError("Failed", {}, outer)).not.toThrow();
    expect(() =>
      logError("Failed", {}, new Error("plain", { cause: circularCause }))
    ).not.toThrow();

    const output = String(consoleError.mock.calls[0]![0]);
    expect(output).not.toContain("\n  ");
    expect(JSON.parse(output).error).toMatchObject({
      message: "outer",
      cause: { message: "inner", cause: "[Circular]" },
    });
    expect(
      JSON.parse(String(consoleError.mock.calls[1]![0])).error.cause
    ).toEqual({ self: "[Circular]" });
    consoleError.mockRestore();
  });
});
