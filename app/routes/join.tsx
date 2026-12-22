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
  useLoaderData,
  useNavigation,
  useSearchParams,
} from "react-router";

import { FLAGS, evaluateBoolean } from "../flags.server";
import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import {
  createUser,
  createUserWithInvite,
  getUserByEmail,
} from "../models/user.server";
import {
  getPasswordValidationError,
  safeRedirect,
  validateAndSanitizeEmail,
} from "../utils";
import { getUserId, prepareUserSession } from "../session.server";
import { hashEmail, logError, logInfo } from "../logger.server";
import { withRequestContext } from "../request-handler.server";

export const loader = withRequestContext(
  async ({ request }: LoaderFunctionArgs) => {
    logInfo("Join page accessed", {});

    const userId = await getUserId(request);

    if (userId) {
      logInfo("User already logged in, redirecting to home", {});
      return redirect("/");
    }

    const signupDisabled = await evaluateBoolean(
      request,
      FLAGS.SIGNUP_DISABLED
    );

    return {
      features: {
        signup: !signupDisabled,
      },
    };
  }
);

export const action = withRequestContext(
  async ({ request }: ActionFunctionArgs) => {
    const formData = await request.formData();
    const emailInput = formData.get("email");
    const passwordInput = formData.get("password");
    const invite = formData.get("invite");
    const redirectTo = safeRedirect(formData.get("redirectTo"), "/tv");

    logInfo("User signup attempt", {
      emailHash: hashEmail(typeof emailInput === "string" ? emailInput : ""),
    });

    const errors = {
      email: null,
      password: null,
      invite: null,
    };

    const SIGNUP_RATE_LIMIT_PER_HOUR = process.env.CI ? 30 : 10;
    const ip = getClientIp(request);
    const { limited, retryAfterSeconds } = checkRateLimit(
      `signup:${ip}`,
      SIGNUP_RATE_LIMIT_PER_HOUR,
      60 * 60 * 1000
    );
    if (limited) {
      return data(
        {
          errors: {
            ...errors,
            email: "Too many signup attempts. Please try again later.",
          },
        },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
      );
    }

    const signupDisabled = await evaluateBoolean(
      request,
      FLAGS.SIGNUP_DISABLED
    );

    const email = validateAndSanitizeEmail(emailInput);
    if (!email) {
      return data(
        { errors: { ...errors, email: "Email is invalid" } },
        { status: 400 }
      );
    }

    if (typeof passwordInput !== "string") {
      return data(
        { errors: { ...errors, password: "Password is required" } },
        { status: 400 }
      );
    }

    const passwordError = getPasswordValidationError(passwordInput);
    if (passwordError) {
      return data(
        { errors: { ...errors, password: passwordError } },
        { status: 400 }
      );
    }

    const existingUser = await getUserByEmail(email);
    if (existingUser) {
      return data(
        {
          errors: { ...errors, email: "A user already exists with this email" },
        },
        { status: 400 }
      );
    }

    if (signupDisabled && (typeof invite !== "string" || invite.length === 0)) {
      return data(
        { errors: { ...errors, invite: "Invite code is required" } },
        { status: 400 }
      );
    }

    const { newSession, response } = await prepareUserSession({
      request,
      remember: false,
      redirectTo,
    });

    let user;
    try {
      user =
        signupDisabled && typeof invite === "string"
          ? await createUserWithInvite(email, passwordInput, invite, newSession)
          : await createUser(email, passwordInput, newSession);
    } catch (error) {
      logError("Failed to create user", {}, error);
      return data(
        {
          errors: {
            ...errors,
            email: "Could not create your account. Please try again.",
          },
        },
        { status: 500 }
      );
    }

    if (!user) {
      return data(
        { errors: { ...errors, invite: "Invite code is invalid" } },
        { status: 400 }
      );
    }

    logInfo("User created successfully", {
      emailHash: hashEmail(email),
      userId: user.id,
    });

    return response;
  }
);

export function meta(): ReturnType<MetaFunction> {
  return [
    {
      title: "Sign Up",
    },
  ];
}

export default function Join() {
  const data = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") ?? undefined;
  const actionData = useActionData();
  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  const inviteRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (actionData?.errors.email) {
      emailRef.current?.focus();
    } else if (actionData?.errors.password) {
      passwordRef.current?.focus();
    } else if (actionData?.errors.invite) {
      inviteRef.current?.focus();
    }
  }, [actionData]);

  return (
    <main className="mx-auto my-8 flex min-h-full w-full max-w-md flex-col px-8">
      {!data.features.signup && (
        <p className="mb-4">
          Signup is currently disabled. However, if you have an invite code, go
          ahead and paste it in below while signing up. General signup may be
          available soon.
        </p>
      )}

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
              autoComplete="new-password"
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
        </div>

        {!data.features.signup && (
          <div>
            <label
              htmlFor="invite"
              className="block text-sm font-medium text-mk-text"
            >
              Invite code
            </label>
            <div className="mt-1">
              <input
                ref={inviteRef}
                id="invite"
                required
                name="invite"
                type="text"
                aria-invalid={actionData?.errors.invite ? true : undefined}
                aria-describedby="invite-error"
                className="w-full rounded border border-mk-text px-2 py-1 text-lg"
              />
              {actionData?.errors.invite && (
                <div className="pt-1 text-mkerror" id="invite-error">
                  {actionData.errors.invite}
                </div>
              )}
            </div>
          </div>
        )}

        <input type="hidden" name="redirectTo" value={redirectTo} />
        <p className="text-sm font-medium text-mk-text">
          Creating an account means that you are accepting that data is
          forwarded to <a href="https://sentry.io">Sentry</a> which includes
          information about errors you encounter and profiling information such
          as timing information. This also includes information about your
          browser. There is no way to opt out of this. Don&apos;t use this
          website if you disagree with this.
        </p>
        <button
          type="submit"
          className="w-full rounded bg-mk px-4 py-2 text-white hover:bg-mk-tertiary focus:bg-mk-tertiary"
          disabled={!!navigation.formData}
        >
          {navigation.formData ? "Creating Account..." : "Create Account"}
        </button>
        <div className="flex items-center justify-center">
          <div className="text-center text-sm text-mk-text">
            Already have an account?{" "}
            <Link
              className="text-mk-text underline"
              to={{
                pathname: "/login",
                search: searchParams.toString(),
              }}
            >
              Log in
            </Link>
          </div>
        </div>
      </Form>
    </main>
  );
}
