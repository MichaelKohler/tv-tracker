import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";

import {
  type ReplacementSession,
  lockUser,
  revokeUserSessions,
} from "./session.server";
import { PASSKEY_CHALLENGE_TTL_MS } from "../constants";
import type { Prisma } from "../generated/prisma/client";
import { getRelyingPartyConfig } from "../config.server";
import { logError } from "../logger.server";
import { prisma } from "../db.server";

export const LAST_CREDENTIAL_ERROR = "LAST_CREDENTIAL";
export const PASSKEY_NOT_FOUND_ERROR = "Passkey not found";

export type PasskeyVerification =
  | { success: true; passkeyId: string; userId: string }
  | { success: false; error: string };

export async function getPasskeysByUserId(userId: string) {
  return prisma.passkey.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPasskey({
  userId,
  credentialId,
  publicKey,
  counter,
  transports,
  name,
}: {
  userId: string;
  credentialId: string;
  publicKey: Uint8Array;
  counter: bigint;
  transports: string[];
  name: string;
}) {
  return prisma.passkey.create({
    data: {
      userId,
      credentialId,
      publicKey: Buffer.from(publicKey),
      counter,
      transports,
      name,
    },
  });
}

export async function updatePasskeyCounter(id: string, newCounter: bigint) {
  return prisma.passkey.update({
    where: { id },
    data: {
      counter: newCounter,
      lastUsedAt: new Date(),
    },
  });
}

async function assertAnotherCredentialRemains(
  transaction: Prisma.TransactionClient,
  passkeyId: string,
  userId: string
) {
  const passwordCount = await transaction.password.count({
    where: { userId },
  });
  if (passwordCount > 0) {
    return;
  }

  const otherPasskeyCount = await transaction.passkey.count({
    where: { userId, id: { not: passkeyId } },
  });
  if (otherPasskeyCount === 0) {
    throw new Error(LAST_CREDENTIAL_ERROR);
  }
}

export async function deletePasskey(
  id: string,
  userId: string,
  replacementSession: ReplacementSession
) {
  await prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
    await lockUser(transaction, userId);
    await assertAnotherCredentialRemains(transaction, id, userId);
    await revokeUserSessions(transaction, userId, replacementSession);
    await transaction.passkey.delete({
      where: {
        id,
        userId,
      },
    });
  });
}

export async function updatePasskeyName(
  id: string,
  userId: string,
  name: string
) {
  return prisma.passkey.update({
    where: {
      id,
      userId,
    },
    data: {
      name,
    },
  });
}

export async function getPasskeyByCredentialId(credentialId: string) {
  return prisma.passkey.findUnique({
    where: { credentialId },
    include: { user: true },
  });
}

export async function consumePasskeyChallenge(challenge: string) {
  await prisma.usedPasskeyChallenge.deleteMany({
    where: { usedAt: { lt: new Date(Date.now() - PASSKEY_CHALLENGE_TTL_MS) } },
  });

  const { count } = await prisma.usedPasskeyChallenge.createMany({
    data: [{ challenge }],
    skipDuplicates: true,
  });

  return count === 1;
}

async function verifyAssertion(
  credentialJSON: AuthenticationResponseJSON,
  expectedChallenge: string,
  expectedUserId?: string
): Promise<PasskeyVerification> {
  if (!credentialJSON || !credentialJSON.id) {
    return { success: false, error: "Invalid credential" };
  }

  const passkey = await getPasskeyByCredentialId(credentialJSON.id);

  if (!passkey) {
    return { success: false, error: PASSKEY_NOT_FOUND_ERROR };
  }

  if (expectedUserId !== undefined && passkey.userId !== expectedUserId) {
    return { success: false, error: "Passkey does not belong to user" };
  }

  const relyingParty = getRelyingPartyConfig();
  const verification = await verifyAuthenticationResponse({
    response: credentialJSON,
    expectedChallenge,
    expectedOrigin: relyingParty.origin,
    expectedRPID: relyingParty.id,
    credential: {
      id: passkey.credentialId,
      publicKey: new Uint8Array(passkey.publicKey),
      counter: Number(passkey.counter),
      transports: passkey.transports,
    },
  });

  if (!verification.verified) {
    return { success: false, error: "Verification failed" };
  }

  if (!(await consumePasskeyChallenge(expectedChallenge))) {
    return { success: false, error: "Challenge already used" };
  }

  await updatePasskeyCounter(
    passkey.id,
    BigInt(verification.authenticationInfo.newCounter)
  );

  return { success: true, passkeyId: passkey.id, userId: passkey.userId };
}

export async function verifyPasskeyLogin(
  credentialJSON: AuthenticationResponseJSON,
  expectedChallenge: string
) {
  return verifyAssertion(credentialJSON, expectedChallenge);
}

export async function verifyPasskeyAuthentication(
  credentialJSON: AuthenticationResponseJSON,
  expectedChallenge: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    return await verifyAssertion(credentialJSON, expectedChallenge, userId);
  } catch (error) {
    logError("Passkey authentication verification error", {}, error);
    return { success: false, error: "Failed to verify passkey" };
  }
}
