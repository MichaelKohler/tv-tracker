import {
  type AuthenticationResponseJSON,
  browserSupportsWebAuthn,
  startAuthentication,
} from "@simplewebauthn/browser";
import { useState } from "react";

const DEFAULT_ERROR_MESSAGE = "Passkey verification failed. Please try again.";
const UNSUPPORTED_ERROR_MESSAGE = "Your browser doesn't support passkeys";

const ERROR_MESSAGES_BY_NAME: Record<string, string> = {
  NotAllowedError: "Authentication canceled or timed out",
  NotSupportedError: UNSUPPORTED_ERROR_MESSAGE,
  AbortError: "Authentication was canceled",
};

interface PasskeyAuthenticationOptions {
  optionsUrl?: "/passkey/reauth-options" | "/passkey/login-options";
  initialError?: string | null;
}

type AuthenticatedCallback = (
  credential: AuthenticationResponseJSON
) => Promise<void> | void;

async function fetchAuthenticationOptions(optionsUrl: string) {
  const response = await fetch(optionsUrl);
  if (!response.ok) {
    throw new Error("Failed to get authentication options");
  }

  return response.json();
}

function createUnsupportedError() {
  const error = new Error(UNSUPPORTED_ERROR_MESSAGE);
  error.name = "NotSupportedError";
  return error;
}

function getRequestErrorMessage(error: unknown) {
  const errorName = error instanceof Error ? error.name : "";
  return ERROR_MESSAGES_BY_NAME[errorName] ?? DEFAULT_ERROR_MESSAGE;
}

async function requestPasskeyCredential(optionsUrl: string) {
  try {
    const optionsJSON = await fetchAuthenticationOptions(optionsUrl);
    if (!browserSupportsWebAuthn()) {
      throw createUnsupportedError();
    }

    return await startAuthentication({ optionsJSON });
  } catch (error) {
    throw new Error(getRequestErrorMessage(error), { cause: error });
  }
}

export function usePasskeyAuthentication({
  optionsUrl = "/passkey/reauth-options",
  initialError = null,
}: PasskeyAuthenticationOptions = {}) {
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(initialError);

  async function authenticate(onAuthenticated: AuthenticatedCallback) {
    setIsAuthenticating(true);
    setPasskeyError(null);

    try {
      await onAuthenticated(await requestPasskeyCredential(optionsUrl));
    } catch (error) {
      console.error("Passkey authentication failed:", error);
      setPasskeyError(
        error instanceof Error ? error.message : DEFAULT_ERROR_MESSAGE
      );
    } finally {
      setIsAuthenticating(false);
    }
  }

  return { authenticate, isAuthenticating, passkeyError, setPasskeyError };
}
