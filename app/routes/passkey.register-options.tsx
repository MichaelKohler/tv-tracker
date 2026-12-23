import type { LoaderFunctionArgs } from "react-router";
import { data } from "react-router";
import { generateRegistrationOptions } from "@simplewebauthn/server";

import { FLAGS, evaluateBoolean } from "../flags.server";
import {
  getUserId,
  requireUser,
  sessionStorage,
  setPasskeyChallenge,
} from "../session.server";
import { getPasskeysByUserId } from "../models/passkey.server";
import { getRelyingPartyConfig } from "../config.server";
import { logInfo } from "../logger.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  logInfo("Passkey registration options requested", {});

  const passkeyRegistrationEnabled = await evaluateBoolean(
    FLAGS.PASSKEY_REGISTRATION,
    await getUserId(request)
  );

  if (!passkeyRegistrationEnabled) {
    return data(
      { error: "Passkey registration is currently disabled" },
      { status: 403 }
    );
  }

  const user = await requireUser(request);

  const existingPasskeys = await getPasskeysByUserId(user.id);

  const relyingParty = getRelyingPartyConfig();
  const options = await generateRegistrationOptions({
    rpName: relyingParty.name,
    rpID: relyingParty.id,
    userName: user.email,
    userDisplayName: user.email,
    attestationType: "none",
    excludeCredentials: existingPasskeys.map(
      (passkey: (typeof existingPasskeys)[number]) => ({
        id: passkey.credentialId,
        transports: passkey.transports,
      })
    ),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required",
    },
  });

  const session = await setPasskeyChallenge(request, options.challenge);

  return data(options, {
    headers: {
      "Set-Cookie": await sessionStorage.commitSession(session),
    },
  });
};
