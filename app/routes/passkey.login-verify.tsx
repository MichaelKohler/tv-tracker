import type { ActionFunctionArgs } from "react-router";
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";
import { data } from "react-router";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";

import { checkRateLimit, getClientIp } from "../rate-limiter.server";
import {
  clearPasskeyChallenge,
  createUserSession,
  getPasskeyChallenge,
  sessionStorage,
} from "../session.server";
import {
  consumePasskeyChallenge,
  getPasskeyByCredentialId,
  updatePasskeyCounter,
} from "../models/passkey.server";
import { CREDENTIAL_CHANGED_ERROR } from "../models/session.server";
import { logInfo } from "../logger.server";
import { readJsonObject } from "../json-body.server";
import { safeRedirect } from "../utils";
import { withRequestContext } from "../request-handler.server";

export const action = withRequestContext(
  async ({ request }: ActionFunctionArgs) => {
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

    if (!credential || !credential.id) {
      return data({ error: "Invalid credential" }, { status: 400 });
    }

    try {
      const passkey = await getPasskeyByCredentialId(credential.id);

      if (!passkey) {
        return data({ error: "Passkey not found" }, { status: 404 });
      }

      const verification = await verifyAuthenticationResponse({
        response: credential,
        expectedChallenge: challenge,
        expectedOrigin: process.env.RP_ORIGIN || "http://localhost:5173",
        expectedRPID: process.env.RP_ID || "localhost",
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: Number(passkey.counter),
          transports: passkey.transports as
            | (
                | "ble"
                | "cable"
                | "hybrid"
                | "internal"
                | "nfc"
                | "smart-card"
                | "usb"
              )[]
            | undefined,
        },
      });

      if (!verification.verified) {
        return data({ error: "Verification failed" }, { status: 400 });
      }

      if (!(await consumePasskeyChallenge(challenge))) {
        return data({ error: "Challenge already used" }, { status: 400 });
      }

      await updatePasskeyCounter(
        passkey.id,
        BigInt(verification.authenticationInfo.newCounter)
      );

      const session = await clearPasskeyChallenge(request);

      return await createUserSession({
        request: new Request(request.url, {
          headers: {
            Cookie: await sessionStorage.commitSession(session),
          },
        }),
        userId: passkey.userId,
        remember: remember ?? false,
        redirectTo: safeRedirect(redirectTo, "/tv"),
        credential: { passkeyId: passkey.id },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === CREDENTIAL_CHANGED_ERROR
      ) {
        return data({ error: "Passkey not found" }, { status: 404 });
      }

      console.error("Passkey authentication error:", error);
      return data({ error: "Failed to authenticate passkey" }, { status: 500 });
    }
  }
);
