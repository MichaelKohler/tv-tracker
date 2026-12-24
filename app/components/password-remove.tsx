import { useActionData, useSubmit } from "react-router";
import type { FormEvent } from "react";

import type { action } from "../routes/account";
import { usePasskeyAuthentication } from "../hooks/use-passkey-authentication";

interface PasswordRemoveProps {
  hasPassword: boolean;
  hasPasskeys: boolean;
}

export function PasswordRemove({
  hasPassword,
  hasPasskeys,
}: PasswordRemoveProps) {
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const { authenticate, isAuthenticating, passkeyError } =
    usePasskeyAuthentication();

  async function handleRemovePassword(e: FormEvent) {
    e.preventDefault();

    if (
      !confirm(
        "Are you sure you want to remove your password? You will only be able to log in with passkeys."
      )
    ) {
      return;
    }

    await authenticate(async (credential) => {
      const formData = new FormData();
      formData.append("intent", "remove-password");
      formData.append("passkeyCredential", JSON.stringify(credential));

      await submit(formData, { method: "post" });
    });
  }

  if (!hasPassword) {
    return (
      <>
        <hr className="my-8" />
        <div className="rounded border border-mk-text p-4">
          <p className="text-sm text-mk-text">
            You don&apos;t have a password set. You can only log in with
            passkeys.
          </p>
        </div>
      </>
    );
  }

  if (!hasPasskeys) {
    return null;
  }

  return (
    <>
      <hr className="my-8" />

      <h2 className="text-xl font-bold">Remove Password</h2>
      <p className="my-4 text-mk-text">
        Remove your password and rely solely on passkeys for authentication. You
        must have at least one passkey registered to remove your password.
      </p>

      <form onSubmit={handleRemovePassword}>
        <button
          type="submit"
          disabled={isAuthenticating}
          className="w-full rounded bg-mkerror py-2 px-4 text-center text-white hover:bg-mkerror-muted active:bg-mkerror-muted"
        >
          {isAuthenticating ? "Removing Password..." : "Remove Password"}
        </button>

        {passkeyError && (
          <p role="alert" className="mt-2 text-mkerror">
            {passkeyError}
          </p>
        )}

        {actionData?.errors?.generic && (
          <p className="mt-2 text-mkerror">{actionData.errors.generic}</p>
        )}

        {actionData?.done &&
          "intent" in actionData &&
          actionData.intent === "remove-password" && (
            <p className="mt-2 text-green-600">
              Password removed successfully!
            </p>
          )}
      </form>
    </>
  );
}
