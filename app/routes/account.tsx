import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { data, useLoaderData, useSearchParams } from "react-router";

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
  getUserId,
  logout,
  logoutAllDevices,
  prepareSessionRotation,
  requireUser,
  sessionStorage,
} from "../session.server";
import { getPasswordValidationError, parsePasskeyCredential } from "../utils";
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

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  if (token) {
    logInfo("Account page accessed with password reset token", {});
    // We need to short-curcuit everything and allow the change of password
    return {
      webhookUrl: null,
      passkeys: [],
      features: {
        passwordChange: await evaluateBoolean(
          FLAGS.PASSWORD_CHANGE,
          await getUserId(request)
        ),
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

  const [passwordChange, passkeyRegistration, deleteAccount, plex] =
    await Promise.all([
      evaluateBoolean(FLAGS.PASSWORD_CHANGE, user.id),
      evaluateBoolean(FLAGS.PASSKEY_REGISTRATION, user.id),
      evaluateBoolean(FLAGS.DELETE_ACCOUNT, user.id),
      evaluateBoolean(FLAGS.PLEX, user.id),
    ]);
  const features = { passwordChange, passkeyRegistration, deleteAccount, plex };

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
};

const EMPTY_ERRORS = {
  password: null,
  newPassword: null,
  confirmPassword: null,
  token: null,
  generic: null,
  passkey: null,
  logoutAllDevices: null,
  plexToken: null,
};

type AccountErrorField = keyof typeof EMPTY_ERRORS;
type AccountErrors = Record<AccountErrorField, string | null>;
type SuccessIntent =
  | "reset-plex-token"
  | "edit-passkey"
  | "delete-passkey"
  | "remove-password";
type ResponseHeaders = Record<string, string>;

const TOO_MANY_ATTEMPTS = "Too many attempts. Please try again later.";

function errorResponse(
  field: AccountErrorField,
  message: string,
  status: number,
  headers?: ResponseHeaders
) {
  const errors: AccountErrors = { ...EMPTY_ERRORS, [field]: message };
  return data({ errors, done: false }, { status, headers });
}

type ErrorResponse = ReturnType<typeof errorResponse>;

function successResponse(intent: SuccessIntent, headers?: ResponseHeaders) {
  const errors: AccountErrors = EMPTY_ERRORS;
  return data({ done: true, errors, intent }, { headers });
}

function passwordChangedResponse(headers?: ResponseHeaders) {
  const errors: AccountErrors = EMPTY_ERRORS;
  return data({ done: true, errors }, { headers });
}

type Reauthentication =
  | { ok: true; headers?: ResponseHeaders }
  | { ok: false; response: ErrorResponse };

async function verifyPasswordReauth(
  email: string,
  password: FormDataEntryValue | null,
  field: AccountErrorField,
  messages: { missing: string; incorrect: string }
): Promise<Reauthentication> {
  if (typeof password !== "string" || password === "") {
    return { ok: false, response: errorResponse(field, messages.missing, 400) };
  }

  const { limited, retryAfterSeconds } = checkPasswordAttemptLimit(email);
  if (limited) {
    return {
      ok: false,
      response: errorResponse(field, TOO_MANY_ATTEMPTS, 429, {
        "Retry-After": String(retryAfterSeconds),
      }),
    };
  }

  if (!(await verifyLogin(email, password))) {
    return {
      ok: false,
      response: errorResponse(field, messages.incorrect, 400),
    };
  }

  return { ok: true };
}

async function verifyPasskeyReauth(
  request: Request,
  credentialInput: FormDataEntryValue | null,
  userId: string,
  field: AccountErrorField,
  missingMessage: string
): Promise<Reauthentication> {
  const parsed = parsePasskeyCredential(credentialInput);
  if (parsed.status === "missing") {
    return { ok: false, response: errorResponse(field, missingMessage, 400) };
  }
  if (parsed.status === "invalid") {
    return {
      ok: false,
      response: errorResponse(field, "Invalid passkey credential", 400),
    };
  }

  const challenge = await getPasskeyReauthChallenge(request);
  const verification = challenge
    ? await verifyPasskeyAuthentication(parsed.credential, challenge, userId)
    : { success: false, error: "No challenge found" };

  if (!verification.success) {
    return {
      ok: false,
      response: errorResponse(
        field,
        verification.error || "Passkey verification failed",
        400
      ),
    };
  }

  const session = await clearPasskeyReauthChallenge(request);
  return {
    ok: true,
    headers: { "Set-Cookie": await sessionStorage.commitSession(session) },
  };
}

async function logoutIfSessionWasRevoked(request: Request, error: unknown) {
  if (error instanceof Error && error.message === SESSION_REVOKED_ERROR) {
    throw await logout(request);
  }
}

function hasErrorMessage(error: unknown, message: string) {
  return error instanceof Error && error.message === message;
}

async function handleResetPlexToken(request: Request) {
  const user = await requireUser(request);

  if (!(await evaluateBoolean(FLAGS.PLEX, user.id))) {
    return errorResponse(
      "plexToken",
      "The Plex integration is currently disabled.",
      403
    );
  }

  try {
    await resetPlexToken(user.id);
  } catch (error) {
    logError("Failed to reset Plex token", {}, error);
    return errorResponse(
      "plexToken",
      "Could not reset the Plex token. Please try again.",
      500
    );
  }

  logInfo("Plex token reset successfully", {});
  return successResponse("reset-plex-token");
}

async function handleLogoutAllDevices(request: Request) {
  const user = await requireUser(request);

  let logoutResponse: Response;
  try {
    logoutResponse = await logoutAllDevices(request, user.id);
  } catch (error) {
    logError("Failed to log out all devices", {}, error);
    return errorResponse(
      "logoutAllDevices",
      "Could not log out all devices. Please try again.",
      500
    );
  }

  throw logoutResponse;
}

async function handleEditPasskey(request: Request, formData: FormData) {
  const user = await requireUser(request);
  const passkeyId = formData.get("passkeyId");
  const passkeyName = formData.get("passkeyName");

  if (typeof passkeyId !== "string" || !passkeyId) {
    return errorResponse("passkey", "Invalid passkey ID", 400);
  }

  if (typeof passkeyName !== "string" || passkeyName.trim() === "") {
    return errorResponse("passkey", "Passkey name is required", 400);
  }

  try {
    await updatePasskeyName(passkeyId, user.id, passkeyName.trim());
  } catch {
    return errorResponse("passkey", "Failed to update passkey name", 500);
  }

  logInfo("Passkey name updated successfully", { passkeyId });
  return successResponse("edit-passkey");
}

const ONLY_PASSKEY_ERROR =
  "Cannot delete your only passkey without a password set";

async function handleDeletePasskey(request: Request, formData: FormData) {
  const user = await requireUser(request);
  const passkeyId = formData.get("passkeyId");

  if (typeof passkeyId !== "string" || !passkeyId) {
    return errorResponse("passkey", "Invalid passkey ID", 400);
  }

  const hasPassword = await userHasPassword(user.id);
  const passkeys = await getPasskeysByUserId(user.id);

  if (!hasPassword && passkeys.length === 1) {
    return errorResponse("passkey", ONLY_PASSKEY_ERROR, 400);
  }

  const reauth = hasPassword
    ? await verifyPasswordReauth(
        user.email,
        formData.get("password"),
        "passkey",
        {
          missing: "Password is required to delete a passkey",
          incorrect: "Incorrect password",
        }
      )
    : await verifyPasskeyReauth(
        request,
        formData.get("passkeyCredential"),
        user.id,
        "passkey",
        "Passkey verification required to delete a passkey"
      );

  if (!reauth.ok) {
    return reauth.response;
  }

  const rotation = await prepareSessionRotation(request);

  try {
    await deletePasskey(passkeyId, user.id, rotation.replacementSession);
  } catch (error) {
    await logoutIfSessionWasRevoked(request, error);

    if (hasErrorMessage(error, LAST_CREDENTIAL_ERROR)) {
      return errorResponse("passkey", ONLY_PASSKEY_ERROR, 400, reauth.headers);
    }

    return errorResponse(
      "passkey",
      "Failed to delete passkey",
      500,
      reauth.headers
    );
  }

  logInfo("Passkey deleted successfully", { passkeyId });
  return successResponse("delete-passkey", rotation.headers);
}

async function handleRemovePassword(request: Request, formData: FormData) {
  const user = await requireUser(request);

  const reauth = await verifyPasskeyReauth(
    request,
    formData.get("passkeyCredential"),
    user.id,
    "generic",
    "Passkey verification required"
  );

  if (!reauth.ok) {
    return reauth.response;
  }

  const rotation = await prepareSessionRotation(request);

  try {
    await removePassword(user.id, rotation.replacementSession);
  } catch (error) {
    await logoutIfSessionWasRevoked(request, error);

    if (hasErrorMessage(error, "NEED_PASSKEY_BEFORE_REMOVAL")) {
      return errorResponse(
        "generic",
        "You need at least one passkey before removing your password",
        400,
        reauth.headers
      );
    }

    if (hasErrorMessage(error, "NO_PASSWORD_TO_REMOVE")) {
      return errorResponse(
        "generic",
        "You don't have a password set",
        400,
        reauth.headers
      );
    }

    return errorResponse(
      "generic",
      "Failed to remove password",
      500,
      reauth.headers
    );
  }

  logInfo("Password removed successfully", {});
  return successResponse("remove-password", rotation.headers);
}

async function passwordChangeFailedResponse(
  request: Request,
  error: unknown,
  usedResetToken: boolean,
  headers?: ResponseHeaders
) {
  await logoutIfSessionWasRevoked(request, error);

  if (
    hasErrorMessage(error, "PASSWORD_RESET_EXPIRED") ||
    (usedResetToken && hasErrorMessage(error, "USER_NOT_FOUND"))
  ) {
    return errorResponse(
      "token",
      "Password reset link expired. Please try again.",
      400,
      headers
    );
  }

  return errorResponse(
    "generic",
    "Something went wrong. Please try again.",
    500,
    headers
  );
}

async function changePasswordWithResetToken(
  request: Request,
  newPassword: string,
  token: string
) {
  try {
    await changePassword("", newPassword, token);
  } catch (error) {
    return passwordChangeFailedResponse(request, error, true);
  }

  logInfo("Password changed successfully", {});
  return passwordChangedResponse();
}

async function changePasswordForCurrentUser(
  request: Request,
  formData: FormData,
  newPassword: string
) {
  const user = await requireUser(request);

  const reauth = (await userHasPassword(user.id))
    ? await verifyPasswordReauth(
        user.email,
        formData.get("password"),
        "password",
        {
          missing: "Current password is required.",
          incorrect: "Current password is wrong.",
        }
      )
    : await verifyPasskeyReauth(
        request,
        formData.get("passkeyCredential"),
        user.id,
        "generic",
        "Passkey verification required to set password"
      );

  if (!reauth.ok) {
    return reauth.response;
  }

  const rotation = await prepareSessionRotation(request);

  try {
    await changePassword(
      user.email,
      newPassword,
      "",
      rotation.replacementSession
    );
  } catch (error) {
    return passwordChangeFailedResponse(request, error, false, reauth.headers);
  }

  logInfo("Password changed successfully", {});
  return passwordChangedResponse(rotation.headers);
}

type NewPasswordValidation =
  | { ok: true; newPassword: string }
  | { ok: false; response: ErrorResponse };

function invalidNewPassword(
  field: AccountErrorField,
  message: string
): NewPasswordValidation {
  return { ok: false, response: errorResponse(field, message, 400) };
}

function validateNewPassword(formData: FormData): NewPasswordValidation {
  const newPassword = formData.get("newPassword");
  const confirmPassword = formData.get("confirmPassword");

  if (typeof newPassword !== "string" || newPassword === "") {
    return invalidNewPassword("newPassword", "New password is required");
  }

  const passwordError = getPasswordValidationError(newPassword);
  if (passwordError) {
    return invalidNewPassword("newPassword", passwordError);
  }

  if (typeof confirmPassword !== "string" || confirmPassword === "") {
    return invalidNewPassword(
      "confirmPassword",
      "Password confirmation is required"
    );
  }

  if (confirmPassword !== newPassword) {
    return invalidNewPassword("confirmPassword", "Passwords do not match");
  }

  return { ok: true, newPassword };
}

async function handlePasswordChange(request: Request, formData: FormData) {
  const passwordChangeEnabled = await evaluateBoolean(
    FLAGS.PASSWORD_CHANGE,
    await getUserId(request)
  );

  if (!passwordChangeEnabled) {
    return errorResponse(
      "generic",
      "The password change functionality is currently disabled. Please try again later.",
      403
    );
  }

  const validation = validateNewPassword(formData);
  if (!validation.ok) {
    return validation.response;
  }

  const token = formData.get("token");
  if (typeof token === "string" && token) {
    return changePasswordWithResetToken(request, validation.newPassword, token);
  }

  return changePasswordForCurrentUser(
    request,
    formData,
    validation.newPassword
  );
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const intent = formData.get("intent");

  logInfo("Account action started", { intent: intent as string });

  switch (intent) {
    case "reset-plex-token":
      return handleResetPlexToken(request);
    case "logout-all-devices":
      return handleLogoutAllDevices(request);
    case "edit-passkey":
      return handleEditPasskey(request, formData);
    case "delete-passkey":
      return handleDeletePasskey(request, formData);
    case "remove-password":
      return handleRemovePassword(request, formData);
    default:
      return handlePasswordChange(request, formData);
  }
};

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
