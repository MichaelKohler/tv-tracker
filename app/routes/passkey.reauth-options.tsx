import type { LoaderFunctionArgs } from "react-router";
import { data } from "react-router";
import { generateAuthenticationOptions } from "@simplewebauthn/server";

import {
  requireUser,
  sessionStorage,
  setPasskeyReauthChallenge,
} from "../session.server";
import { logInfo } from "../logger.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  logInfo("Passkey reauth options requested", {});

  await requireUser(request);

  const options = await generateAuthenticationOptions({
    rpID: process.env.RP_ID || "localhost",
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
