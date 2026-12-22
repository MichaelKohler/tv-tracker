import * as React from "react";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
} from "react-router";
import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useNavigation,
  useSearchParams,
} from "react-router";
import { startAuthentication } from "@simplewebauthn/browser";

import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import { createUserSession, getUserId } from "../session.server";
import { hashEmail, logError, logInfo } from "../logger.server";
import { safeRedirect, validateAndSanitizeEmail } from "../utils";
import { CREDENTIAL_CHANGED_ERROR } from "../models/session.server";
import { verifyLogin } from "../models/user.server";
import { withRequestContext } from "../request-handler.server";

export const loader = withRequestContext(
  async ({ request }: LoaderFunctionArgs) => {
    logInfo("Login page accessed", {});

    const userId = await getUserId(request);
    if (userId) {
      logInfo("User already logged in, redirecting to home", {});
      return redirect("/");
    }
    return {};
  }
);

export const action = withRequestContext(
  async ({ request }: ActionFunctionArgs) => {
    const formData = await request.formData();
    const emailInput = formData.get("email");
    const passwordInput = formData.get("password");
    const redirectTo = safeRedirect(formData.get("redirectTo"), "/tv");
    const remember = formData.get("remember");

    logInfo("User login attempt", {
      emailHash: hashEmail(typeof emailInput === "string" ? emailInput : ""),
    });

    const errors = {
      email: null,
      password: null,
    };

    const tooManyAttempts = (retryAfterSeconds: number) =>
      data(
        {
          errors: {
            ...errors,
            email: "Too many login attempts. Please try again later.",
          },
        },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
      );

    const ip = getClientIp(request);
    const ipLimit = checkRateLimit(`login:${ip}`, 5, 15 * 60 * 1000);
    if (ipLimit.limited) {
      return tooManyAttempts(ipLimit.retryAfterSeconds);
    }

    const email = validateAndSanitizeEmail(emailInput);
    if (!email) {
      return data(
        { errors: { ...errors, email: "Email is invalid" } },
        { status: 400 }
      );
    }

    if (typeof passwordInput !== "string" || passwordInput.length === 0) {
      return data(
        { errors: { ...errors, password: "Password is required" } },
        { status: 400 }
      );
    }

    const accountLimit = checkRateLimit(
      `login-account:${email}`,
      20,
      15 * 60 * 1000
    );
    if (accountLimit.limited) {
      return tooManyAttempts(accountLimit.retryAfterSeconds);
    }

    const user = await verifyLogin(email, passwordInput);

    if (!user) {
      return data(
        { errors: { ...errors, email: "Invalid email or password" } },
        { status: 400 }
      );
    }

    logInfo("User logged in successfully", {
      emailHash: hashEmail(email),
      userId: user.id,
    });

    try {
      return await createUserSession({
        request,
        userId: user.id,
        remember: remember === "on" ? true : false,
        redirectTo,
        credential: { password: passwordInput },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === CREDENTIAL_CHANGED_ERROR
      ) {
        return data(
          { errors: { ...errors, email: "Invalid email or password" } },
          { status: 400 }
        );
      }

      logError("Failed to create login session", { userId: user.id }, error);
      return data(
        {
          errors: {
            ...errors,
            email: "Could not log you in. Please try again.",
          },
        },
        { status: 500 }
      );
    }
  }
);

export function meta(): ReturnType<MetaFunction> {
  return [
    {
      title: "Login",
    },
  ];
}

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigation = useNavigation();
  const redirectTo = searchParams.get("redirectTo") || "/tv";
  const actionData = useActionData();
  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  const [isAuthenticating, setIsAuthenticating] = React.useState(false);
  const [passkeyError, setPasskeyError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (actionData?.errors.email) {
      emailRef.current?.focus();
    } else if (actionData?.errors.password) {
      passwordRef.current?.focus();
    }
  }, [actionData]);

  async function handlePasskeyLogin() {
    setIsAuthenticating(true);
    setPasskeyError(null);

    try {
      const optionsResponse = await fetch("/passkey/login-options");

      if (!optionsResponse.ok) {
        throw new Error("Failed to get authentication options");
      }

      const options = await optionsResponse.json();

      const credential = await startAuthentication({ optionsJSON: options });

      const rememberCheckbox = document.getElementById(
        "remember"
      ) as HTMLInputElement;
      const remember = rememberCheckbox?.checked ?? false;

      const verifyResponse = await fetch("/passkey/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credential,
          redirectTo,
          remember,
        }),
      });

      if (!verifyResponse.ok) {
        const result = await verifyResponse.json();
        throw new Error(result.error || "Authentication failed");
      }

      window.location.href = safeRedirect(redirectTo, "/tv");
    } catch (error) {
      const errorMessages: Record<string, string> = {
        NotAllowedError: "Authentication canceled or timed out",
        NotSupportedError: "Your browser doesn't support passkeys",
        AbortError: "Authentication was canceled",
      };

      setPasskeyError(
        error instanceof Error && error.name in errorMessages
          ? errorMessages[error.name]
          : error instanceof Error
            ? error.message
            : "Failed to authenticate with passkey. Please try again."
      );
    } finally {
      setIsAuthenticating(false);
    }
  }

  return (
    <main className="mx-auto my-8 flex min-h-full w-full max-w-md flex-col px-8">
      <Form method="post" className="space-y-6">
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-mk-text"
          >
            Email address
          </label>
          <div className="mt-1">
            <input
              ref={emailRef}
              id="email"
              required
              name="email"
              type="email"
              autoComplete="email"
              aria-invalid={actionData?.errors.email ? true : undefined}
              aria-describedby="email-error"
              className="w-full rounded border border-mk-text px-2 py-1 text-lg"
            />
            {actionData?.errors.email && (
              <div className="pt-1 text-mkerror" id="email-error">
                {actionData.errors.email}
              </div>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-mk-text"
          >
            Password
          </label>
          <div className="mt-1">
            <input
              id="password"
              ref={passwordRef}
              name="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={actionData?.errors.password ? true : undefined}
              aria-describedby="password-error"
              className="w-full rounded border border-mk-text px-2 py-1 text-lg"
            />
            {actionData?.errors.password && (
              <div className="pt-1 text-mkerror" id="password-error">
                {actionData.errors.password}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between mt-2">
            <div className="text-center text-sm text-mk-text">
              Forgot your password?{" "}
              <Link
                className="text-mk-text underline"
                to={{
                  pathname: "/password/reset",
                  search: searchParams.toString(),
                }}
              >
                Reset password
              </Link>
            </div>
          </div>
        </div>

        <input type="hidden" name="redirectTo" value={redirectTo} />

        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <input
              id="remember"
              name="remember"
              type="checkbox"
              className="h-4 w-4 rounded border-mk-text text-mk-text focus:ring-mk-text"
            />
            <label
              htmlFor="remember"
              className="ml-2 block text-sm text-mk-text"
            >
              Remember me
            </label>
          </div>
          <div className="text-center text-sm text-mk-text">
            Don&apos;t have an account?{" "}
            <Link
              className="text-mk-text underline"
              to={{
                pathname: "/join",
                search: searchParams.toString(),
              }}
            >
              Sign up
            </Link>
          </div>
        </div>

        <button
          type="submit"
          className="w-full rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary focus:bg-mk-tertiary"
          disabled={!!navigation.formData}
        >
          {navigation.formData ? "Logging in..." : "Log in"}
        </button>
      </Form>

      <button
        type="button"
        onClick={handlePasskeyLogin}
        disabled={isAuthenticating}
        className="w-full rounded border border-mk-text px-4 py-2 mt-4 hover:bg-gray-100 disabled:opacity-50"
      >
        {isAuthenticating ? "Authenticating..." : "Sign in with Passkey"}
      </button>
      {passkeyError && <p className="mt-2 text-mkerror">{passkeyError}</p>}
    </main>
  );
}
