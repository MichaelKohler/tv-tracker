import "@testing-library/jest-dom";
import * as React from "react";
import {
  RouterContextProvider,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
} from "react-router";
import { render, screen } from "@testing-library/react";
import type { Navigation } from "react-router";

import Join, { action, loader } from "./join";
import { assertIsDataWithResponseInit, captureLogOutput } from "../test-utils";
import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import {
  createUser,
  createUserWithInvite,
  getUserByEmail,
} from "../models/user.server";
import type { RateLimitResult } from "../rate-limiter.server";
import type { User } from "../models/user.server";
import { evaluateBoolean } from "../flags.server";
import { getUserId } from "../session.server";
import { hashEmail } from "../logger.server";
import { validateEmail } from "../utils";

vi.mock("react-router", async () => ({
  ...(await vi.importActual("react-router")),
  useNavigation: vi.fn<() => Navigation>().mockReturnValue({} as Navigation),
  useActionData: vi.fn<() => unknown>(),
  useLoaderData: vi.fn<() => unknown>(),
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

vi.mock("../db.server");

vi.mock("../rate-limiter.server", () => ({
  checkRateLimit: vi
    .fn<() => RateLimitResult>()
    .mockReturnValue({ limited: false, retryAfterSeconds: 0 }),
  getClientIp: vi.fn<() => string>().mockReturnValue("127.0.0.1"),
}));

vi.mock("../flags.server");

vi.mock("../session.server", async () => ({
  ...(await vi.importActual("../session.server")),
  getUserId: vi.fn<() => Promise<string | undefined>>(),
}));

vi.mock("../utils", async () => ({
  ...(await vi.importActual("../utils")),
  validateEmail: vi.fn<() => boolean>(),
}));

vi.mock("../models/user.server", () => ({
  createUser: vi.fn<() => Promise<User>>(),
  createUserWithInvite: vi.fn<() => Promise<User | null>>(),
  getUserByEmail: vi.fn<() => Promise<User | null>>(),
}));

describe("Join Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders join form", () => {
    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      features: {
        signup: true,
      },
    });

    render(<Join />);

    expect(screen.getByText("Email address")).toBeInTheDocument();
    expect(screen.getByText("Password")).toBeInTheDocument();
    expect(screen.getByText("Create Account")).toBeInTheDocument();
  });

  it("renders disabled join form with invite code input", () => {
    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      features: {
        signup: false,
      },
    });

    render(<Join />);

    expect(
      screen.getByText(/Signup is currently disabled/)
    ).toBeInTheDocument();
    expect(screen.getByText("Invite code")).toBeInTheDocument();
  });

  it("renders creating account on button while submitting form", () => {
    vi.mocked(useNavigation).mockReturnValue({
      formData: {} as FormData,
    } as Navigation);

    render(<Join />);

    expect(screen.getByText("Creating Account...")).toBeInTheDocument();
  });

  it("renders error message for email", () => {
    vi.mocked(useActionData).mockReturnValue({
      errors: {
        email: "EMAIL_ERROR",
        password: null,
        invite: null,
      },
    });

    render(<Join />);

    expect(screen.getByText("EMAIL_ERROR")).toBeInTheDocument();
  });

  it("renders error message for password", () => {
    vi.mocked(useActionData).mockReturnValue({
      errors: {
        email: null,
        password: "PASSWORD_ERROR",
        invite: null,
      },
    });

    render(<Join />);

    expect(screen.getByText("PASSWORD_ERROR")).toBeInTheDocument();
  });

  it("renders error message for invite code", () => {
    vi.mocked(useLoaderData<typeof loader>).mockReturnValue({
      features: {
        signup: false,
      },
    });
    vi.mocked(useActionData).mockReturnValue({
      errors: {
        email: null,
        password: null,
        invite: "INVALID_INVITE_ERROR",
      },
    });

    render(<Join />);

    expect(screen.getByText("INVALID_INVITE_ERROR")).toBeInTheDocument();
  });

  describe("loader", () => {
    it("redirects if there is a user", async () => {
      vi.mocked(getUserId).mockResolvedValue("123");

      const response = await loader({
        request: new Request("http://localhost:8080/join"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(response).toStrictEqual(redirect("/"));
    });

    it("returns features if there is no user", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);

      const result = await loader({
        request: new Request("http://localhost:8080/join"),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(result).toStrictEqual({
        features: {
          signup: true,
        },
      });
    });
  });

  describe("action", () => {
    it("should return if everything ok", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect((response as Response).headers.get("Location")).toBe("/tv");
      expect((response as Response).headers.get("Set-Cookie")).toContain(
        "Max-Age=86400"
      );
    });

    it("logs a hash of the email instead of the email", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false);
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      const output = await captureLogOutput(() =>
        action({
          request: new Request("http://localhost:8080/join", {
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

    it("shows an error and sends no cookie when the account can not be created", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false);
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockRejectedValue(new Error("db down"));

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(response).toMatchObject({
        data: {
          errors: {
            email: "Could not create your account. Please try again.",
          },
        },
        init: { status: 500 },
      });
      expect(
        (response as { init?: { headers?: unknown } }).init?.headers
      ).toBeUndefined();
    });

    it("should return if everything ok with custom redirect", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");
      formData.append("redirectTo", "/customRedirectLocation");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect((response as Response).headers.get("Location")).toBe(
        "/customRedirectLocation"
      );
    });

    it("should return 429 when rate limited", async () => {
      vi.mocked(checkRateLimit).mockReturnValueOnce({
        limited: true,
        retryAfterSeconds: 3600,
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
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
        "Too many signup attempts. Please try again later."
      );
    });

    it("should use IP-based key for rate limiting", async () => {
      vi.mocked(getClientIp).mockReturnValue("10.0.0.2");
      vi.mocked(evaluateBoolean).mockResolvedValue(false);
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUser).mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(checkRateLimit).toHaveBeenCalledWith(
        "signup:10.0.0.2",
        process.env.CI ? 30 : 10,
        3_600_000
      );
    });

    it("should return error if email is invalid", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(false);

      const formData = new FormData();
      formData.append("email", "invalid");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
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

    it("should return error if no password", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(true);

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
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

    it("should return error if password is too short", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(true);

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "short");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      assertIsDataWithResponseInit(response);
      expect(response.data.errors.password).toBe(
        "Password must be at least 8 characters long"
      );
    });

    it("should return error if user exists", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(false); // signup is enabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue({
        id: "123",
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const formData = new FormData();
      formData.append("email", "already-existing@example.com");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      assertIsDataWithResponseInit(response);
      expect(response.data.errors.email).toBe(
        "A user already exists with this email"
      );
    });

    it("should return error if invite code is missing for disabled signup", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(true); // signup is disabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      assertIsDataWithResponseInit(response);
      expect(response.data.errors.invite).toBe("Invite code is required");
    });

    it("should return error if invite code is invalid for disabled signup", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(true); // signup is disabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);

      vi.mocked(createUserWithInvite).mockResolvedValue(null);

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");
      formData.append("invite", "someInviteCode");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      assertIsDataWithResponseInit(response);
      expect(response.data.errors.invite).toBe("Invite code is invalid");
      expect(createUser).not.toHaveBeenCalled();
    });

    it("should create the user through the invite if signup is disabled", async () => {
      vi.mocked(getUserId).mockResolvedValue(undefined);
      vi.mocked(evaluateBoolean).mockResolvedValue(true); // signup is disabled
      vi.mocked(validateEmail).mockReturnValue(true);
      vi.mocked(getUserByEmail).mockResolvedValue(null);
      vi.mocked(createUserWithInvite).mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });

      const formData = new FormData();
      formData.append("email", "foo@example.com");
      formData.append("password", "foofoofoo");
      formData.append("invite", "someInviteCode");

      const response = await action({
        request: new Request("http://localhost:8080/join", {
          method: "POST",
          body: formData,
        }),
        context: new RouterContextProvider(),
        url: new URL("http://localhost"),
        pattern: "",
        params: {},
      });

      expect(createUserWithInvite).toHaveBeenCalledWith(
        "foo@example.com",
        "foofoofoo",
        "someInviteCode",
        expect.objectContaining({ tokenHash: expect.any(String) })
      );
      expect(createUser).not.toHaveBeenCalled();
      expect((response as Response).headers.get("Location")).toBe("/tv");
    });
  });
});
