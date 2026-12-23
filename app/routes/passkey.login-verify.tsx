import type { ActionFunctionArgs } from "react-router";
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";
import { data } from "react-router";

import {
  PASSKEY_NOT_FOUND_ERROR,
  verifyPasskeyLogin,
} from "../models/passkey.server";
import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import {
  clearPasskeyChallenge,
  createUserSession,
  getPasskeyChallenge,
} from "../session.server";
import { CREDENTIAL_CHANGED_ERROR } from "../models/session.server";
import { logInfo } from "../logger.server";
import { readJsonObject } from "../json-body.server";
import { safeRedirect } from "../utils";

export const action = async ({ request }: ActionFunctionArgs) => {
  logInfo("Passkey login verification started", {});

  const ip = getClientIp(request);
  const { limited, retryAfterSeconds } = checkRateLimit(
    `passkey-verify:${ip}`,
    5,
    15 * 60 * 1000
  );
  if (limited) {
    return data(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );
  }

  const challenge = await getPasskeyChallenge(request);

  if (!challenge) {
    return data({ error: "No challenge found" }, { status: 400 });
  }

  const body = await readJsonObject(request);

  if (!body) {
    return data({ error: "Invalid request body" }, { status: 400 });
  }

  const { credential, redirectTo, remember } = body as {
    credential: AuthenticationResponseJSON;
    redirectTo?: string;
    remember?: boolean;
  };

  try {
    const verification = await verifyPasskeyLogin(credential, challenge);

    if (!verification.success) {
      const status = verification.error === PASSKEY_NOT_FOUND_ERROR ? 404 : 400;
      return data({ error: verification.error }, { status });
    }

    return await createUserSession({
      session: await clearPasskeyChallenge(request),
      userId: verification.userId,
      remember: remember ?? false,
      redirectTo: safeRedirect(redirectTo, "/tv"),
      credential: { passkeyId: verification.passkeyId },
    });
  } catch (error) {
    if (error instanceof Error && error.message === CREDENTIAL_CHANGED_ERROR) {
      return data({ error: PASSKEY_NOT_FOUND_ERROR }, { status: 404 });
    }

    console.error("Passkey authentication error:", error);
    return data({ error: "Failed to authenticate passkey" }, { status: 500 });
  }
};
