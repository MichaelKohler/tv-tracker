import { hashEmail, logInfo } from "./logger.server";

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
