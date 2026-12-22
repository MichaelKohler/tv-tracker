import "@testing-library/jest-dom";
import * as React from "react";
import {
  RouterContextProvider,
  redirect,
  useActionData,
  useNavigation,
} from "react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Navigation } from "react-router";

import Login, { action, loader } from "./login";
import { assertIsDataWithResponseInit, captureLogOutput } from "../test-utils";
import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import { createUserSession, getUserId } from "../session.server";
import type { RateLimitResult } from "../rate-limiter.server";
import type { User } from "../models/user.server";
import { hashEmail } from "../logger.server";
import { validateEmail } from "../utils";
import { verifyLogin } from "../models/user.server";

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  useNavigation: vi.fn<() => Navigation>().mockReturnValue({} as Navigation),
  useActionData: vi.fn<() => unknown>(),
  useSearchParams: vi.fn<() => unknown>().mockReturnValue([
    {
      get: () => "dummySearchParamValue..",
    },
  ]),
  Form: ({ children }: { children: React.ReactNode }) => (
    <form>{children}</form>
  ),
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  getUserId: vi.fn<() => Promise<string | undefined>>(),
  createUserSession: vi
    .fn<() => Promise<Response>>()
    .mockImplementation(
      ((arg: unknown) => arg) as unknown as () => Promise<Response>
    ),
}));

vi.mock("../utils", async () => ({
  ...(await vi.importActual("../utils")),
  validateEmail: vi.fn<() => boolean>(),
}));

vi.mock("../models/user.server", () => ({
  verifyLogin: vi.fn<() => Promise<User | null>>(),
}));

vi.mock("../db.server");

vi.mock("../rate-limiter.server", () => ({
  checkRateLimit: vi
    .fn<() => RateLimitResult>()
    .mockReturnValue({ limited: false, retryAfterSeconds: 0 }),
  getClientIp: vi.fn<() => string>().mockReturnValue("127.0.0.1"),
}));

const stubCredentialRequest = (
  get: (options: CredentialRequestOptions) => Promise<Credential | null>
) => {
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: { get },
  });
};

describe("Login Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "credentials");
  });

  it("renders login form", () => {
    render(<Login />);

    expect(screen.getByText("Email address")).toBeInTheDocument();
    expect(screen.getByText("Password")).toBeInTheDocument();
    expect(screen.getByText("Log in")).toBeInTheDocument();
    expect(screen.getByText("Remember me")).toBeInTheDocument();
    expect(screen.getByText("Reset password")).toBeInTheDocument();
  });

  it("renders passkey login button", () => {
    render(<Login />);

    expect(screen.getByText("Sign in with Passkey")).toBeInTheDocument();
  });

  it("requests a passkey credential with the login options", async () => {
    const options = { challenge: "dGVzdA", rpId: "localhost" };
    const getCredential = vi
      .fn<(options: CredentialRequestOptions) => Promise<Credential | null>>()
      .mockRejectedValue(new DOMException("cancelled", "NotAllowedError"));
    vi.stubGlobal("PublicKeyCredential", vi.fn<() => void>());
    vi.stubGlobal(
      "fetch",
      vi.fn<() => Promise<Response>>().mockResolvedValue(Response.json(options))
    );
    stubCredentialRequest(getCredential);

    render(<Login />);
    fireEvent.click(screen.getByText("Sign in with Passkey"));

    await waitFor(() =>
      expect(getCredential).toHaveBeenCalledWith(
        expect.objectContaining({
          publicKey: expect.objectContaining({ rpId: "localhost" }),
        })
      )
    );
  });

  it("renders logging in on button while submitting form", () => {
    vi.mocked(useNavigation).mockReturnValue({
      formData: {} as FormData,
    } as Navigation);

    render(<Login />);

    expect(screen.getByText("Logging in...")).toBeInTheDocument();
  });

  it("renders error message for email", () => {
    vi.mocked(useActionData).mockReturnValue({
      errors: {
        email: "EMAIL_ERROR",
        password: null,
      },
    });

    render(<Login />);

    expect(screen.getByText("EMAIL_ERROR")).toBeInTheDocument();
  });

  it("renders error message for password", () => {
    vi.mocked(useActionData).mockReturnValue({
      errors: {
        email: null,
        password: "PASSWORD_ERROR",
      },
    });

    render(<Login />);

    expect(screen.getByText("PASSWORD_ERROR")).toBeInTheDocument();
  });

  it("loader redirects if there is a user", async () => {
    vi.mocked(getUserId).mockResolvedValue("123");

    const response = await loader({
      request: new Request("http://localhost:8080/login"),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(response).toStrictEqual(redirect("/"));
  });

  it("loader returns nothing if there is no user", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);

    const result = await loader({
      request: new Request("http://localhost:8080/login"),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(result).toStrictEqual({});
  });

  it("action should return if everything ok", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");
    formData.append("remember", "off");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ redirectTo: "/tv", remember: false })
    );
  });

  it("action logs a hash of the email instead of the email", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");

    const output = await captureLogOutput(() =>
      action({
        request: new Request("http://localhost:8080/login", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      })
    );

    expect(output).toContain(hashEmail("foo@example.com"));
    expect(output).not.toContain("foo@example.com");
  });

  it("action should show an error when the session can not be created", async () => {
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(createUserSession).mockRejectedValueOnce(new Error("db down"));

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foofoofoo");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(response).toMatchObject({
      data: { errors: { email: "Could not log you in. Please try again." } },
      init: { status: 500 },
    });
  });

  it("action should reject the login when the password changed before the session was created", async () => {
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(createUserSession).mockRejectedValueOnce(
      new Error("CREDENTIAL_CHANGED")
    );

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foofoofoo");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ credential: { password: "foofoofoo" } })
    );
    expect(response).toMatchObject({
      data: { errors: { email: "Invalid email or password" } },
      init: { status: 400 },
    });
  });

  it("action should return if everything ok with remember on", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");
    formData.append("remember", "on");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ remember: true })
    );
  });

  it("action should return if everything ok with custom redirect", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");
    formData.append("remember", "off");
    formData.append("redirectTo", "/customRedirectLocation");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ redirectTo: "/customRedirectLocation" })
    );
  });

  it("action should ignore a backslash redirect to another origin", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");
    formData.append("remember", "off");
    formData.append("redirectTo", "/\\evil.com");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(createUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ redirectTo: "/tv" })
    );
  });

  it("action should return error if email is invalid", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(false);

    const formData = new FormData();
    formData.append("email", "invalid");
    formData.append("password", "foo");
    formData.append("remember", "off");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    assertIsDataWithResponseInit(response);
    expect(response.data.errors.email).toBe("Email is invalid");
  });

  it("action should return error if no password", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "");
    formData.append("remember", "off");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    assertIsDataWithResponseInit(response);
    expect(response.data.errors.password).toBe("Password is required");
  });

  it("action should return 429 when rate limited", async () => {
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      limited: true,
      retryAfterSeconds: 900,
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    assertIsDataWithResponseInit(response);
    expect(response.init?.status).toBe(429);
    expect(response.data.errors.email).toBe(
      "Too many login attempts. Please try again later."
    );
  });

  it("action should use IP-based key for rate limiting", async () => {
    vi.mocked(getClientIp).mockReturnValue("10.0.0.1");
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(checkRateLimit).toHaveBeenCalledWith("login:10.0.0.1", 5, 900_000);
  });

  it("action should use normalized email as key for account rate limiting", async () => {
    vi.mocked(verifyLogin).mockResolvedValue(null);

    const formData = new FormData();
    formData.append("email", "Foo@Example.com");
    formData.append("password", "foo");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(checkRateLimit).toHaveBeenCalledWith(
      "login-account:foo@example.com",
      20,
      900_000
    );
  });

  it("action should return 429 without verifying the password when the account is rate limited", async () => {
    vi.mocked(checkRateLimit)
      .mockReturnValueOnce({ limited: false, retryAfterSeconds: 0 })
      .mockReturnValueOnce({ limited: true, retryAfterSeconds: 600 });

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    assertIsDataWithResponseInit(response);
    expect(response.init?.status).toBe(429);
    expect(new Headers(response.init?.headers).get("Retry-After")).toBe("600");
    expect(response.data.errors.email).toBe(
      "Too many login attempts. Please try again later."
    );
    expect(verifyLogin).not.toHaveBeenCalled();
  });

  it("action should not count invalid submissions against the account limit", async () => {
    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "");

    await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    expect(checkRateLimit).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).not.toHaveBeenCalledWith(
      "login-account:foo@example.com",
      20,
      900_000
    );
  });

  it("action should return error if verifyLogin fails", async () => {
    vi.mocked(getUserId).mockResolvedValue(undefined);
    vi.mocked(validateEmail).mockReturnValue(true);
    vi.mocked(verifyLogin).mockResolvedValue(null);

    const formData = new FormData();
    formData.append("email", "foo@example.com");
    formData.append("password", "foo");
    formData.append("remember", "off");

    const response = await action({
      request: new Request("http://localhost:8080/login", {
        method: "POST",
        body: formData,
      }),
      context: new RouterContextProvider(),
      url: new URL("http://localhost"),
      pattern: "",
      params: {},
    });

    assertIsDataWithResponseInit(response);
    expect(response.data.errors.email).toBe("Invalid email or password");
  });
});
