import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { data, useLoaderData, useSearchParams } from "react-router";
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";

import { FLAGS, evaluateBoolean } from "../flags.server";
import {
  LAST_CREDENTIAL_ERROR,
  deletePasskey,
  getPasskeysByUserId,
  updatePasskeyName,
  verifyPasskeyAuthentication,
} from "../models/passkey.server";
import {
  changePassword,
  removePassword,
  resetPlexToken,
  userHasPassword,
  verifyLogin,
} from "../models/user.server";
import {
  clearPasskeyReauthChallenge,
  getPasskeyReauthChallenge,
  logout,
  logoutAllDevices,
  prepareSessionRotation,
  requireUser,
  sessionStorage,
} from "../session.server";
import { logError, logInfo } from "../logger.server";
import { DeleteAccount } from "../components/delete-account";
import { LogoutAllDevices } from "../components/logout-all-devices";
import { PasskeyList } from "../components/passkey-list";
import { PasskeyRegistration } from "../components/passkey-registration";
import { PasswordChangeForm } from "../components/password-change-form";
import { PasswordRemove } from "../components/password-remove";
import { PlexWebhook } from "../components/plex-webhook";
import { SESSION_REVOKED_ERROR } from "../models/session.server";
import { checkPasswordAttemptLimit } from "../rate-limiter.server";
import { getPasswordValidationError } from "../utils";
import { withRequestContext } from "../request-handler.server";

export const loader = withRequestContext(
  async ({ request }: LoaderFunctionArgs) => {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");

    if (token) {
      logInfo("Account page accessed with password reset token", {});
      // We need to short-curcuit everything and allow the change of password
      return {
        webhookUrl: null,
        passkeys: [],
        features: {
          passwordChange: await evaluateBoolean(request, FLAGS.PASSWORD_CHANGE),
          passkeyRegistration: false,
          deleteAccount: false,
          plex: false,
        },
        hasPassword: true,
      };
    }

    const user = await requireUser(request);
    logInfo("Account page accessed", {});
    const webhookUrl = url.origin + "/plex/" + user.plexToken;

    const features = {
      passwordChange: await evaluateBoolean(request, FLAGS.PASSWORD_CHANGE),
      passkeyRegistration: await evaluateBoolean(
        request,
        FLAGS.PASSKEY_REGISTRATION
      ),
      deleteAccount: await evaluateBoolean(request, FLAGS.DELETE_ACCOUNT),
      plex: await evaluateBoolean(request, FLAGS.PLEX),
    };

    const passkeys = await getPasskeysByUserId(user.id);

    const sanitizedPasskeys = passkeys.map(
      (passkey: (typeof passkeys)[number]) => ({
        id: passkey.id,
        name: passkey.name,
        createdAt: passkey.createdAt,
        lastUsedAt: passkey.lastUsedAt,
      })
    );

    const hasPassword = await userHasPassword(user.id);

    return {
      webhookUrl,
      passkeys: sanitizedPasskeys,
      features,
      hasPassword,
    };
  }
);

async function verifyPasskeyCredential(
  request: Request,
  credentialJSON: AuthenticationResponseJSON,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  const challenge = await getPasskeyReauthChallenge(request);

  if (!challenge) {
    return { success: false, error: "No challenge found" };
  }

  return verifyPasskeyAuthentication(credentialJSON, challenge, userId);
}

async function logoutIfSessionWasRevoked(request: Request, error: unknown) {
  if (error instanceof Error && error.message === SESSION_REVOKED_ERROR) {
    throw await logout(request);
  }
}

async function getClearedChallengeHeaders(request: Request) {
  const session = await clearPasskeyReauthChallenge(request);
  return { "Set-Cookie": await sessionStorage.commitSession(session) };
}

export const action = withRequestContext(
  async ({ request }: ActionFunctionArgs) => {
    const formData = await request.formData();
    const intent = formData.get("intent");

    logInfo("Account action started", { intent: intent as string });

    const errors = {
      password: null,
      newPassword: null,
      confirmPassword: null,
      token: null,
      generic: null,
      passkey: null,
      logoutAllDevices: null,
      plexToken: null,
    };

    if (intent === "reset-plex-token") {
      const user = await requireUser(request);

      if (!(await evaluateBoolean(request, FLAGS.PLEX))) {
        return data(
          {
            errors: {
              ...errors,
              plexToken: "The Plex integration is currently disabled.",
            },
            done: false,
          },
          { status: 403 }
        );
      }

      try {
        await resetPlexToken(user.id);
      } catch (error) {
        logError("Failed to reset Plex token", {}, error);
        return data(
          {
            errors: {
              ...errors,
              plexToken: "Could not reset the Plex token. Please try again.",
            },
            done: false,
          },
          { status: 500 }
        );
      }

      logInfo("Plex token reset successfully", {});
      return data({ done: true, errors, intent: "reset-plex-token" });
    }

    if (intent === "logout-all-devices") {
      const user = await requireUser(request);

      let logoutResponse: Response;
      try {
        logoutResponse = await logoutAllDevices(request, user.id);
      } catch (error) {
        logError("Failed to log out all devices", {}, error);
        return data(
          {
            errors: {
              ...errors,
              logoutAllDevices:
                "Could not log out all devices. Please try again.",
            },
            done: false,
          },
          { status: 500 }
        );
      }

      throw logoutResponse;
    }

    if (intent === "edit-passkey") {
      const user = await requireUser(request);
      const passkeyId = formData.get("passkeyId");
      const passkeyName = formData.get("passkeyName");

      if (typeof passkeyId !== "string" || !passkeyId) {
        return data(
          { errors: { ...errors, passkey: "Invalid passkey ID" }, done: false },
          { status: 400 }
        );
      }

      if (typeof passkeyName !== "string" || passkeyName.trim() === "") {
        return data(
          {
            errors: { ...errors, passkey: "Passkey name is required" },
            done: false,
          },
          { status: 400 }
        );
      }

      try {
        await updatePasskeyName(passkeyId, user.id, passkeyName.trim());
        logInfo("Passkey name updated successfully", { passkeyId });
        return data({ done: true, errors, intent: "edit-passkey" });
      } catch {
        return data(
          {
            errors: { ...errors, passkey: "Failed to update passkey name" },
            done: false,
          },
          { status: 500 }
        );
      }
    }

    if (intent === "delete-passkey") {
      const user = await requireUser(request);
      const passkeyId = formData.get("passkeyId");

      if (typeof passkeyId !== "string" || !passkeyId) {
        return data(
          { errors: { ...errors, passkey: "Invalid passkey ID" }, done: false },
          { status: 400 }
        );
      }

      const hasPassword = await userHasPassword(user.id);
      const passkeys = await getPasskeysByUserId(user.id);

      if (!hasPassword && passkeys.length === 1) {
        return data(
          {
            errors: {
              ...errors,
              passkey: "Cannot delete your only passkey without a password set",
            },
            done: false,
          },
          { status: 400 }
        );
      }

      let headers: Record<string, string> | undefined;
      if (hasPassword) {
        const password = formData.get("password");
        if (typeof password !== "string" || password === "") {
          return data(
            {
              errors: {
                ...errors,
                passkey: "Password is required to delete a passkey",
              },
              done: false,
            },
            { status: 400 }
          );
        }

        const { limited, retryAfterSeconds } = checkPasswordAttemptLimit(
          user.email
        );
        if (limited) {
          return data(
            {
              errors: {
                ...errors,
                passkey: "Too many attempts. Please try again later.",
              },
              done: false,
            },
            {
              status: 429,
              headers: { "Retry-After": String(retryAfterSeconds) },
            }
          );
        }

        if (!(await verifyLogin(user.email, password))) {
          return data(
            {
              errors: { ...errors, passkey: "Incorrect password" },
              done: false,
            },
            { status: 400 }
          );
        }
      } else {
        const passkeyCredentialString = formData.get("passkeyCredential");
        if (
          typeof passkeyCredentialString !== "string" ||
          !passkeyCredentialString
        ) {
          return data(
            {
              errors: {
                ...errors,
                passkey: "Passkey verification required to delete a passkey",
              },
              done: false,
            },
            { status: 400 }
          );
        }

        let passkeyCredential: AuthenticationResponseJSON;
        try {
          passkeyCredential = JSON.parse(passkeyCredentialString);
        } catch {
          return data(
            {
              errors: { ...errors, passkey: "Invalid passkey credential" },
              done: false,
            },
            { status: 400 }
          );
        }

        const verification = await verifyPasskeyCredential(
          request,
          passkeyCredential,
          user.id
        );

        if (!verification.success) {
          return data(
            {
              errors: {
                ...errors,
                passkey: verification.error || "Passkey verification failed",
              },
              done: false,
            },
            { status: 400 }
          );
        }

        headers = await getClearedChallengeHeaders(request);
      }

      const rotation = await prepareSessionRotation(request);

      try {
        await deletePasskey(passkeyId, user.id, rotation.replacementSession);
      } catch (error) {
        await logoutIfSessionWasRevoked(request, error);

        if (error instanceof Error && error.message === LAST_CREDENTIAL_ERROR) {
          return data(
            {
              errors: {
                ...errors,
                passkey:
                  "Cannot delete your only passkey without a password set",
              },
              done: false,
            },
            { status: 400, headers }
          );
        }

        return data(
          {
            errors: { ...errors, passkey: "Failed to delete passkey" },
            done: false,
          },
          { status: 500, headers }
        );
      }

      logInfo("Passkey deleted successfully", { passkeyId });
      return data(
        { done: true, errors, intent: "delete-passkey" },
        { headers: rotation.headers }
      );
    }

    if (intent === "remove-password") {
      const user = await requireUser(request);

      const passkeyCredentialString = formData.get("passkeyCredential");
      if (
        typeof passkeyCredentialString !== "string" ||
        !passkeyCredentialString
      ) {
        return data(
          {
            errors: { ...errors, generic: "Passkey verification required" },
            done: false,
          },
          { status: 400 }
        );
      }

      let passkeyCredential: AuthenticationResponseJSON;
      try {
        passkeyCredential = JSON.parse(passkeyCredentialString);
      } catch {
        return data(
          {
            errors: { ...errors, generic: "Invalid passkey credential" },
            done: false,
          },
          { status: 400 }
        );
      }

      const verification = await verifyPasskeyCredential(
        request,
        passkeyCredential,
        user.id
      );

      if (!verification.success) {
        return data(
          {
            errors: {
              ...errors,
              generic: verification.error || "Passkey verification failed",
            },
            done: false,
          },
          { status: 400 }
        );
      }

      const headers = await getClearedChallengeHeaders(request);
      const rotation = await prepareSessionRotation(request);

      try {
        await removePassword(user.id, rotation.replacementSession);
      } catch (error) {
        await logoutIfSessionWasRevoked(request, error);

        if (
          error instanceof Error &&
          error.message === "NEED_PASSKEY_BEFORE_REMOVAL"
        ) {
          return data(
            {
              errors: {
                ...errors,
                generic:
                  "You need at least one passkey before removing your password",
              },
              done: false,
            },
            { status: 400, headers }
          );
        }

        if (
          error instanceof Error &&
          error.message === "NO_PASSWORD_TO_REMOVE"
        ) {
          return data(
            {
              errors: {
                ...errors,
                generic: "You don't have a password set",
              },
              done: false,
            },
            { status: 400, headers }
          );
        }

        return data(
          {
            errors: { ...errors, generic: "Failed to remove password" },
            done: false,
          },
          { status: 500, headers }
        );
      }

      logInfo("Password removed successfully", {});
      return data(
        { done: true, errors, intent: "remove-password" },
        { headers: rotation.headers }
      );
    }

    const passwordChangeEnabled = await evaluateBoolean(
      request,
      FLAGS.PASSWORD_CHANGE
    );

    if (!passwordChangeEnabled) {
      return data(
        {
          errors: {
            ...errors,
            generic:
              "The password change functionality is currently disabled. Please try again later.",
          },
          done: false,
        },
        { status: 403 }
      );
    }

    const currentPassword = formData.get("password");
    const newPassword = formData.get("newPassword");
    const confirmPassword = formData.get("confirmPassword");
    const rawToken = formData.get("token");
    const token = typeof rawToken === "string" ? rawToken : "";

    if (typeof newPassword !== "string" || newPassword === "") {
      return data(
        {
          errors: { ...errors, newPassword: "New password is required" },
          done: false,
        },
        { status: 400 }
      );
    }

    const passwordError = getPasswordValidationError(newPassword);
    if (passwordError) {
      return data(
        {
          errors: { ...errors, newPassword: passwordError },
          done: false,
        },
        { status: 400 }
      );
    }

    if (typeof confirmPassword !== "string" || confirmPassword === "") {
      return data(
        {
          errors: {
            ...errors,
            confirmPassword: "Password confirmation is required",
          },
          done: false,
        },
        { status: 400 }
      );
    }

    if (confirmPassword !== newPassword) {
      return data(
        {
          errors: { ...errors, confirmPassword: "Passwords do not match" },
          done: false,
        },
        { status: 400 }
      );
    }

    let user: { email: string; id?: string } = { email: "" };
    let headers: Record<string, string> | undefined;
    if (!token) {
      // We do not want to go further if there is no token and the
      // user is not logged in. This check here is crucial to not allow
      // for password changes without token. We also want to verify
      // the current password before going on.
      user = await requireUser(request);

      const hasPassword = await userHasPassword(user.id!);

      if (hasPassword) {
        if (typeof currentPassword !== "string" || currentPassword === "") {
          return data(
            {
              errors: { ...errors, password: "Current password is required." },
              done: false,
            },
            { status: 400 }
          );
        }

        const { limited, retryAfterSeconds } = checkPasswordAttemptLimit(
          user.email
        );
        if (limited) {
          return data(
            {
              errors: {
                ...errors,
                password: "Too many attempts. Please try again later.",
              },
              done: false,
            },
            {
              status: 429,
              headers: { "Retry-After": String(retryAfterSeconds) },
            }
          );
        }

        const isValid = await verifyLogin(user.email, currentPassword);
        if (!isValid) {
          return data(
            {
              errors: { ...errors, password: "Current password is wrong." },
              done: false,
            },
            { status: 400 }
          );
        }
      } else {
        const passkeyCredentialString = formData.get("passkeyCredential");
        if (
          typeof passkeyCredentialString !== "string" ||
          !passkeyCredentialString
        ) {
          return data(
            {
              errors: {
                ...errors,
                generic: "Passkey verification required to set password",
              },
              done: false,
            },
            { status: 400 }
          );
        }

        let passkeyCredential: AuthenticationResponseJSON;
        try {
          passkeyCredential = JSON.parse(passkeyCredentialString);
        } catch {
          return data(
            {
              errors: { ...errors, generic: "Invalid passkey credential" },
              done: false,
            },
            { status: 400 }
          );
        }

        const verification = await verifyPasskeyCredential(
          request,
          passkeyCredential,
          user.id!
        );

        if (!verification.success) {
          return data(
            {
              errors: {
                ...errors,
                generic: verification.error || "Passkey verification failed",
              },
              done: false,
            },
            { status: 400 }
          );
        }

        headers = await getClearedChallengeHeaders(request);
      }
    }

    const rotation = user.id ? await prepareSessionRotation(request) : null;

    try {
      await changePassword(
        user.email,
        newPassword,
        token,
        rotation?.replacementSession
      );
    } catch (error) {
      await logoutIfSessionWasRevoked(request, error);

      if (
        error instanceof Error &&
        (error.message === "PASSWORD_RESET_EXPIRED" ||
          (token && error.message === "USER_NOT_FOUND"))
      ) {
        return data(
          {
            errors: {
              ...errors,
              token: "Password reset link expired. Please try again.",
            },
            done: false,
          },
          { status: 400, headers }
        );
      }

      return data(
        {
          errors: {
            ...errors,
            generic: "Something went wrong. Please try again.",
          },
          done: false,
        },
        { status: 500, headers }
      );
    }

    logInfo("Password changed successfully", {});
    return data(
      { done: true, errors },
      { headers: rotation?.headers ?? headers }
    );
  }
);

export default function AccountPage() {
  const { webhookUrl, passkeys, features, hasPassword } =
    useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get("token") || "";

  return (
    <main className="my-8 mx-auto flex min-h-full w-full max-w-md flex-col px-8">
      <PasswordChangeForm
        resetToken={resetToken}
        isEnabled={features.passwordChange}
        hasPassword={hasPassword}
      />

      <PasswordRemove
        hasPassword={hasPassword}
        hasPasskeys={passkeys.length > 0}
      />

      <PasskeyRegistration
        isEnabled={features.passkeyRegistration}
        hasPassword={hasPassword}
        hasPasskeys={passkeys.length > 0}
      />

      <PasskeyList passkeys={passkeys} hasPassword={hasPassword} />

      <PlexWebhook isEnabled={features.plex} webhookUrl={webhookUrl} />

      {!resetToken && <LogoutAllDevices />}

      <DeleteAccount isEnabled={features.deleteAccount} />
    </main>
  );
}
