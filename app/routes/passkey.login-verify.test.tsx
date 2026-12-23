import type { ActionFunctionArgs } from "react-router";

import {
  type PasskeyVerification,
  verifyPasskeyLogin,
} from "../models/passkey.server";
import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import {
  clearPasskeyChallenge,
  createUserSession,
  getPasskeyChallenge,
} from "../session.server";
import type { RateLimitResult } from "../rate-limiter.server";
import { action } from "./passkey.login-verify";
import { assertIsDataWithResponseInit } from "../test-utils";

vi.mock("../db.server");

vi.mock("../rate-limiter.server", () => ({
  checkRateLimit: vi
    .fn<() => RateLimitResult>()
    .mockReturnValue({ limited: false, retryAfterSeconds: 0 }),
  getClientIp: vi.fn<() => string>().mockReturnValue("127.0.0.1"),
}));

vi.mock("../models/passkey.server", async () => ({
  ...(await vi.importActual("../models/passkey.server")),
  verifyPasskeyLogin: vi.fn<() => Promise<PasskeyVerification>>(),
}));

vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  getPasskeyChallenge: vi.fn<() => Promise<string | undefined>>(),
  clearPasskeyChallenge: vi.fn<() => Promise<unknown>>(),
  createUserSession: vi.fn<() => Promise<Response>>(),
}));

describe("Passkey Login Verify Route", () => {
  const successfulVerification = {
    success: true,
    passkeyId: "passkey-1",
    userId: "user-123",
  } as const;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyPasskeyLogin).mockResolvedValue(successfulVerification);
  });

  it("should return 429 when rate limited", async () => {
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      limited: true,
      retryAfterSeconds: 900,
    });

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: { id: "cred-123" } }),
    });

    const response = await action({ request } as ActionFunctionArgs);

    assertIsDataWithResponseInit(response);
    expect(response.init?.status).toBe(429);
    expect(response.data.error).toBe(
      "Too many requests. Please try again later."
    );
    expect(getPasskeyChallenge).not.toHaveBeenCalled();
  });

  it("should use IP-based key for rate limiting", async () => {
    vi.mocked(getClientIp).mockReturnValue("10.0.0.4");
    vi.mocked(getPasskeyChallenge).mockResolvedValue("test-challenge");

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: { id: "cred-123" } }),
    });

    await action({ request } as ActionFunctionArgs);

    expect(checkRateLimit).toHaveBeenCalledWith(
      "passkey-verify:10.0.0.4",
      5,
      900_000
    );
  });

  it("should return error if no challenge found", async () => {
    vi.mocked(getPasskeyChallenge).mockResolvedValue(undefined);

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: { id: "cred-123" },
      }),
    });

    const response = await action({
      request,
    } as ActionFunctionArgs);

    assertIsDataWithResponseInit(response);
    expect(response.data).toEqual({ error: "No challenge found" });
  });

  it("should return 400 for a malformed JSON body", async () => {
    vi.mocked(getPasskeyChallenge).mockResolvedValue("test-challenge");

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });

    const response = await action({
      request,
    } as ActionFunctionArgs);

    assertIsDataWithResponseInit(response);
    expect(response.init?.status).toBe(400);
    expect(response.data).toEqual({ error: "Invalid request body" });
  });

  it.each([
    ["Invalid credential", 400],
    ["Verification failed", 400],
    ["Challenge already used", 400],
    ["Passkey not found", 404],
  ])(
    "should not log in when verification reports %s",
    async (error, expectedStatus) => {
      vi.mocked(getPasskeyChallenge).mockResolvedValue("test-challenge");
      vi.mocked(verifyPasskeyLogin).mockResolvedValue({
        success: false,
        error,
      });

      const request = new Request(
        "http://localhost:3000/passkey/login-verify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: { id: "cred-123" } }),
        }
      );

      const response = await action({ request } as ActionFunctionArgs);

      assertIsDataWithResponseInit(response);
      expect(response.data).toEqual({ error });
      expect(response.init?.status).toBe(expectedStatus);
      expect(createUserSession).not.toHaveBeenCalled();
    }
  );

  it("should create a session for the verified passkey's user", async () => {
    const mockChallenge = "test-challenge-abc";
    const mockSession = { id: "session-123" };
    const mockCredential = {
      id: "cred-123",
      rawId: "cred-123",
      response: {},
      type: "public-key",
    };

    vi.mocked(getPasskeyChallenge).mockResolvedValue(mockChallenge);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(clearPasskeyChallenge).mockResolvedValue(mockSession as any);
    vi.mocked(createUserSession).mockResolvedValue(
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      Response.redirect("http://localhost:3000/tv") as any
    );

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: mockCredential,
        redirectTo: "/tv",
        remember: false,
      }),
    });

    await action({
      request,
    } as ActionFunctionArgs);

    expect(verifyPasskeyLogin).toHaveBeenCalledWith(
      mockCredential,
      mockChallenge
    );
    expect(clearPasskeyChallenge).toHaveBeenCalledWith(request);
    expect(createUserSession).toHaveBeenCalledWith({
      session: mockSession,
      userId: "user-123",
      remember: false,
      redirectTo: "/tv",
      credential: { passkeyId: "passkey-1" },
    });
  });

  it.each([
    ["CREDENTIAL_CHANGED", { error: "Passkey not found" }, 404],
    ["db down", { error: "Failed to authenticate passkey" }, 500],
  ])(
    "should report a session creation failure with %s",
    async (message, expectedData, expectedStatus) => {
      vi.mocked(getPasskeyChallenge).mockResolvedValue("test-challenge");
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(clearPasskeyChallenge).mockResolvedValue({} as any);
      vi.mocked(createUserSession).mockRejectedValueOnce(new Error(message));

      const request = new Request(
        "http://localhost:3000/passkey/login-verify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: { id: "cred-123" } }),
        }
      );

      const response = await action({ request } as ActionFunctionArgs);

      expect(createUserSession).toHaveBeenCalledWith(
        expect.objectContaining({ credential: { passkeyId: "passkey-1" } })
      );
      expect(response).toMatchObject({
        data: expectedData,
        init: { status: expectedStatus },
      });
    }
  );

  it("should use remember flag when provided", async () => {
    const mockChallenge = "test-challenge";
    const mockSession = { id: "session-123" };

    vi.mocked(getPasskeyChallenge).mockResolvedValue(mockChallenge);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(clearPasskeyChallenge).mockResolvedValue(mockSession as any);
    vi.mocked(createUserSession).mockResolvedValue(
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      Response.redirect("http://localhost:3000/tv") as any
    );

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: { id: "cred-123" },
        remember: true,
      }),
    });

    await action({ request } as ActionFunctionArgs);

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({
        remember: true,
      })
    );
  });

  it("should use default redirectTo when not provided", async () => {
    const mockChallenge = "test-challenge";
    const mockSession = { id: "session-123" };

    vi.mocked(getPasskeyChallenge).mockResolvedValue(mockChallenge);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(clearPasskeyChallenge).mockResolvedValue(mockSession as any);
    vi.mocked(createUserSession).mockResolvedValue(
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      Response.redirect("http://localhost:3000/tv") as any
    );

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: { id: "cred-123" },
      }),
    });

    await action({ request } as ActionFunctionArgs);

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({
        redirectTo: "/tv",
      })
    );
  });

  it("should handle verification errors gracefully", async () => {
    vi.mocked(getPasskeyChallenge).mockResolvedValue("test-challenge");
    vi.mocked(verifyPasskeyLogin).mockRejectedValue(
      new Error("Verification error")
    );

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: { id: "cred-123" },
      }),
    });

    const response = await action({
      request,
    } as ActionFunctionArgs);

    assertIsDataWithResponseInit(response);
    expect(response.data).toEqual({ error: "Failed to authenticate passkey" });
  });

  it("should sanitize redirectTo using safeRedirect", async () => {
    const mockChallenge = "test-challenge";
    const mockSession = { id: "session-123" };

    vi.mocked(getPasskeyChallenge).mockResolvedValue(mockChallenge);
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(clearPasskeyChallenge).mockResolvedValue(mockSession as any);
    vi.mocked(createUserSession).mockResolvedValue(
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
      Response.redirect("http://localhost:3000/tv") as any
    );

    const request = new Request("http://localhost:3000/passkey/login-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: { id: "cred-123" },
        redirectTo: "https://evil.com",
      }),
    });

    await action({ request } as ActionFunctionArgs);

    // safeRedirect should prevent external redirects
    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({
        redirectTo: "/tv", // defaults to /tv for unsafe URLs
      })
    );
  });
});
