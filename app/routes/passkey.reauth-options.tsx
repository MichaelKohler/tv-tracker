import type { LoaderFunctionArgs } from "react-router";
import { data } from "react-router";
import { generateAuthenticationOptions } from "@simplewebauthn/server";

import {
  requireUser,
  sessionStorage,
  setPasskeyReauthChallenge,
} from "../session.server";
import { getRelyingPartyConfig } from "../config.server";
import { logInfo } from "../logger.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  logInfo("Passkey reauth options requested", {});

  await requireUser(request);

  const relyingParty = getRelyingPartyConfig();
  const options = await generateAuthenticationOptions({
    rpID: relyingParty.id,
    allowCredentials: [],
    userVerification: "required",
  });

  const session = await setPasskeyReauthChallenge(request, options.challenge);

  return data(options, {
    headers: {
      "Set-Cookie": await sessionStorage.commitSession(session),
    },
  });
};
