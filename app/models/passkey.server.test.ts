import { createHash, generateKeyPairSync, sign } from "crypto";
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";

import {
  consumePasskeyChallenge,
  createPasskey,
  deletePasskey,
  getPasskeysByUserId,
  updatePasskeyCounter,
  updatePasskeyName,
  verifyPasskeyAuthentication,
  verifyPasskeyLogin,
} from "./passkey.server";
import { PASSKEY_CHALLENGE_TTL_MS } from "../constants";
import { prisma } from "../__mocks__/db.server";

vi.mock("../db.server");

const RP_ID = "example.com";
const RP_ORIGIN = "https://example.com";
const CREDENTIAL_ID = "Y3JlZC0xMjM";
const CHALLENGE = "dGVzdC1jaGFsbGVuZ2U";

const { privateKey, publicKey: signingPublicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
});

const encodeCosePublicKey = () => {
  const { x, y } = signingPublicKey.export({ format: "jwk" });
  return Buffer.concat([
    Buffer.from("a5010203262001215820", "hex"),
    Buffer.from(x as string, "base64url"),
    Buffer.from("225820", "hex"),
    Buffer.from(y as string, "base64url"),
  ]);
};

const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest();

const signAssertion = ({
  challenge = CHALLENGE,
  counter = 10,
  origin = RP_ORIGIN,
} = {}): AuthenticationResponseJSON => {
  const userPresentAndVerified = 0x05;
  const flagsAndCounter = Buffer.alloc(5);
  flagsAndCounter.writeUInt8(userPresentAndVerified, 0);
  flagsAndCounter.writeUInt32BE(counter, 1);
  const authenticatorData = Buffer.concat([sha256(RP_ID), flagsAndCounter]);
  const clientData = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge, origin })
  );
  const signature = sign(
    "sha256",
    Buffer.concat([authenticatorData, sha256(clientData)]),
    privateKey
  );

  return {
    id: CREDENTIAL_ID,
    rawId: CREDENTIAL_ID,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      authenticatorData: authenticatorData.toString("base64url"),
      clientDataJSON: clientData.toString("base64url"),
      signature: signature.toString("base64url"),
    },
  };
};

describe("Passkey Model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getPasskeysByUserId", () => {
    it("should return passkeys for user", async () => {
      const now = new Date();
      const mockPasskeys = [
        {
          id: "passkey-1",
          userId: "user-123",
          credentialId: "cred-1",
          publicKey: Buffer.from("public-key-1"),
          counter: BigInt(0),
          transports: ["usb"],
          name: "YubiKey",
          createdAt: now,
          updatedAt: now,
          lastUsedAt: now,
        },
        {
          id: "passkey-2",
          userId: "user-123",
          credentialId: "cred-2",
          publicKey: Buffer.from("public-key-2"),
          counter: BigInt(0),
          transports: ["internal"],
          name: "iPhone",
          createdAt: now,
          updatedAt: now,
          lastUsedAt: now,
        },
      ];

      prisma.passkey.findMany.mockResolvedValue(mockPasskeys);

      const result = await getPasskeysByUserId("user-123");

      expect(result).toEqual(mockPasskeys);
      expect(prisma.passkey.findMany).toHaveBeenCalledWith({
        where: { userId: "user-123" },
        orderBy: { createdAt: "desc" },
      });
    });

    it("should return empty array when user has no passkeys", async () => {
      prisma.passkey.findMany.mockResolvedValue([]);

      const result = await getPasskeysByUserId("user-456");

      expect(result).toEqual([]);
      expect(prisma.passkey.findMany).toHaveBeenCalledWith({
        where: { userId: "user-456" },
        orderBy: { createdAt: "desc" },
      });
    });
  });

  describe("createPasskey", () => {
    it("should create passkey with correct data", async () => {
      const now = new Date();
      const publicKey = new Uint8Array([1, 2, 3, 4, 5]);
      const mockPasskey = {
        id: "passkey-1",
        userId: "user-123",
        credentialId: "cred-abc",
        publicKey: Buffer.from(publicKey),
        counter: BigInt(0),
        transports: ["usb", "nfc"],
        name: "My YubiKey",
        createdAt: now,
        updatedAt: now,
        lastUsedAt: now,
      };

      prisma.passkey.create.mockResolvedValue(mockPasskey);

      const result = await createPasskey({
        userId: "user-123",
        credentialId: "cred-abc",
        publicKey,
        counter: BigInt(0),
        transports: ["usb", "nfc"],
        name: "My YubiKey",
      });

      expect(result).toEqual(mockPasskey);
      expect(prisma.passkey.create).toHaveBeenCalledWith({
        data: {
          userId: "user-123",
          credentialId: "cred-abc",
          publicKey: Buffer.from(publicKey),
          counter: BigInt(0),
          transports: ["usb", "nfc"],
          name: "My YubiKey",
        },
      });
    });
  });

  describe("updatePasskeyCounter", () => {
    it("should update counter and lastUsedAt", async () => {
      const now = new Date();
      const mockUpdatedPasskey = {
        id: "passkey-1",
        userId: "user-123",
        credentialId: "cred-abc",
        publicKey: Buffer.from("public-key"),
        counter: BigInt(10),
        transports: ["usb"],
        name: "YubiKey",
        createdAt: now,
        updatedAt: now,
        lastUsedAt: now,
      };

      prisma.passkey.update.mockResolvedValue(mockUpdatedPasskey);

      const result = await updatePasskeyCounter("passkey-1", BigInt(10));

      expect(result).toEqual(mockUpdatedPasskey);
      expect(prisma.passkey.update).toHaveBeenCalledWith({
        where: { id: "passkey-1" },
        data: {
          counter: BigInt(10),
          lastUsedAt: expect.any(Date),
        },
      });
    });
  });

  describe("deletePasskey", () => {
    it("should delete passkey with user ownership check and revoke sessions", async () => {
      prisma.$transaction.mockImplementation(((
        callback: (transaction: typeof prisma) => unknown
      ) => callback(prisma)) as never);
      prisma.session.findUnique.mockResolvedValue({
        userId: "user-123",
        expiresAt: new Date(Date.now() + 60_000),
      } as never);
      const expiresAt = new Date("2026-01-08T00:00:00.000Z");

      await deletePasskey("passkey-1", "user-123", {
        currentToken: "current-token",
        tokenHash: "new-hash",
        expiresAt,
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.passkey.delete).toHaveBeenCalledWith({
        where: {
          id: "passkey-1",
          userId: "user-123",
        },
      });
      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "user-123" },
      });
      expect(prisma.session.create).toHaveBeenCalledWith({
        data: { userId: "user-123", tokenHash: "new-hash", expiresAt },
      });
    });

    it("should lock the user and check the remaining credentials before deleting", async () => {
      prisma.$transaction.mockImplementation(((
        callback: (transaction: typeof prisma) => unknown
      ) => callback(prisma)) as never);
      prisma.session.findUnique.mockResolvedValue({
        userId: "user-123",
        expiresAt: new Date(Date.now() + 60_000),
      } as never);
      prisma.password.count.mockResolvedValue(0);
      prisma.passkey.count.mockResolvedValue(1);

      await deletePasskey("passkey-1", "user-123", {
        currentToken: "current-token",
        tokenHash: "new-hash",
        expiresAt: new Date("2026-01-08T00:00:00.000Z"),
      });

      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.passkey.count).toHaveBeenCalledWith({
        where: { userId: "user-123", id: { not: "passkey-1" } },
      });
      expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.password.count.mock.invocationCallOrder[0]
      );
      expect(prisma.passkey.delete).toHaveBeenCalled();
    });

    it("should not delete the last passkey of a user without a password", async () => {
      prisma.$transaction.mockImplementation(((
        callback: (transaction: typeof prisma) => unknown
      ) => callback(prisma)) as never);
      prisma.password.count.mockResolvedValue(0);
      prisma.passkey.count.mockResolvedValue(0);

      await expect(
        deletePasskey("passkey-1", "user-123", {
          currentToken: "current-token",
          tokenHash: "new-hash",
          expiresAt: new Date("2026-01-08T00:00:00.000Z"),
        })
      ).rejects.toThrow("LAST_CREDENTIAL");

      expect(prisma.passkey.delete).not.toHaveBeenCalled();
      expect(prisma.session.deleteMany).not.toHaveBeenCalled();
    });

    it("should not delete a passkey for a revoked session", async () => {
      prisma.$transaction.mockImplementation(((
        callback: (transaction: typeof prisma) => unknown
      ) => callback(prisma)) as never);
      prisma.session.findUnique.mockResolvedValue(null);

      await expect(
        deletePasskey("passkey-1", "user-123", {
          currentToken: "current-token",
          tokenHash: "new-hash",
          expiresAt: new Date("2026-01-08T00:00:00.000Z"),
        })
      ).rejects.toThrow("SESSION_REVOKED");

      expect(prisma.passkey.delete).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });
  });

  describe("consumePasskeyChallenge", () => {
    it("should return true the first time a challenge is used", async () => {
      prisma.usedPasskeyChallenge.createMany.mockResolvedValue({ count: 1 });

      await expect(consumePasskeyChallenge("challenge-1")).resolves.toBe(true);

      expect(prisma.usedPasskeyChallenge.createMany).toHaveBeenCalledWith({
        data: [{ challenge: "challenge-1" }],
        skipDuplicates: true,
      });
    });

    it("should return false if the challenge was already used", async () => {
      prisma.usedPasskeyChallenge.createMany.mockResolvedValue({ count: 0 });

      await expect(consumePasskeyChallenge("challenge-1")).resolves.toBe(false);
    });

    it("should only prune challenges that can no longer be presented", async () => {
      vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") });
      prisma.usedPasskeyChallenge.createMany.mockResolvedValue({ count: 1 });

      await consumePasskeyChallenge("challenge-1");

      expect(prisma.usedPasskeyChallenge.deleteMany).toHaveBeenCalledWith({
        where: {
          usedAt: {
            lt: new Date(Date.now() - PASSKEY_CHALLENGE_TTL_MS),
          },
        },
      });
      vi.useRealTimers();
    });

    it("should reject if the challenge can not be recorded", async () => {
      prisma.usedPasskeyChallenge.createMany.mockRejectedValue(
        new Error("Database unavailable")
      );

      await expect(consumePasskeyChallenge("challenge-1")).rejects.toThrow(
        "Database unavailable"
      );
    });
  });

  describe("passkey verification", () => {
    const verifiers = [
      { name: "verifyPasskeyLogin", verify: verifyPasskeyLogin },
      {
        name: "verifyPasskeyAuthentication",
        verify: (credential: AuthenticationResponseJSON, challenge: string) =>
          verifyPasskeyAuthentication(credential, challenge, "user-123"),
      },
    ];

    beforeEach(() => {
      vi.stubEnv("RP_ID", RP_ID);
      vi.stubEnv("RP_ORIGIN", RP_ORIGIN);
      prisma.passkey.findUnique.mockResolvedValue({
        id: "passkey-1",
        userId: "user-123",
        credentialId: CREDENTIAL_ID,
        publicKey: encodeCosePublicKey(),
        counter: BigInt(5),
        transports: ["internal"],
      } as never);
      prisma.usedPasskeyChallenge.createMany.mockResolvedValue({ count: 1 });
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    describe.each(verifiers)("$name", ({ verify }) => {
      it("should accept a valid assertion and update the counter", async () => {
        await expect(verify(signAssertion(), CHALLENGE)).resolves.toMatchObject(
          { success: true }
        );

        expect(prisma.passkey.update).toHaveBeenCalledWith({
          where: { id: "passkey-1" },
          data: { counter: BigInt(10), lastUsedAt: expect.any(Date) },
        });
      });

      it.each([undefined, {}])(
        "should reject the malformed credential %j",
        async (credential) => {
          await expect(verify(credential as never, CHALLENGE)).resolves.toEqual(
            { success: false, error: "Invalid credential" }
          );
        }
      );

      it("should reject an unknown passkey", async () => {
        prisma.passkey.findUnique.mockResolvedValue(null);

        await expect(verify(signAssertion(), CHALLENGE)).resolves.toEqual({
          success: false,
          error: "Passkey not found",
        });
      });

      it("should reject an invalid signature without using up the challenge", async () => {
        const assertion = signAssertion();
        const { signature } = signAssertion({ counter: 11 }).response;

        await expect(
          verify(
            { ...assertion, response: { ...assertion.response, signature } },
            CHALLENGE
          )
        ).resolves.toEqual({ success: false, error: "Verification failed" });

        expect(prisma.usedPasskeyChallenge.createMany).not.toHaveBeenCalled();
        expect(prisma.passkey.update).not.toHaveBeenCalled();
      });

      it("should reject an already used challenge", async () => {
        prisma.usedPasskeyChallenge.createMany.mockResolvedValue({ count: 0 });

        await expect(verify(signAssertion(), CHALLENGE)).resolves.toEqual({
          success: false,
          error: "Challenge already used",
        });

        expect(prisma.passkey.update).not.toHaveBeenCalled();
      });
    });

    it("should return the owner of the passkey for a login", async () => {
      await expect(
        verifyPasskeyLogin(signAssertion(), CHALLENGE)
      ).resolves.toEqual({
        success: true,
        passkeyId: "passkey-1",
        userId: "user-123",
      });
    });

    it("should reject a passkey of another user without using up the challenge", async () => {
      await expect(
        verifyPasskeyAuthentication(signAssertion(), CHALLENGE, "user-456")
      ).resolves.toEqual({
        success: false,
        error: "Passkey does not belong to user",
      });

      expect(prisma.usedPasskeyChallenge.createMany).not.toHaveBeenCalled();
    });

    it("should throw unexpected login errors and report them for reauthentication", async () => {
      const assertion = signAssertion({ origin: "https://evil.example" });

      await expect(verifyPasskeyLogin(assertion, CHALLENGE)).rejects.toThrow(
        "Unexpected response origin"
      );
      await expect(
        verifyPasskeyAuthentication(assertion, CHALLENGE, "user-123")
      ).resolves.toEqual({ success: false, error: "Failed to verify passkey" });
    });
  });

  describe("updatePasskeyName", () => {
    it("should update passkey name with user ownership check", async () => {
      const now = new Date();
      const mockUpdatedPasskey = {
        id: "passkey-1",
        userId: "user-123",
        credentialId: "cred-abc",
        publicKey: Buffer.from("public-key"),
        counter: BigInt(5),
        transports: ["usb"],
        name: "My Updated YubiKey",
        createdAt: now,
        updatedAt: now,
        lastUsedAt: now,
      };

      prisma.passkey.update.mockResolvedValue(mockUpdatedPasskey);

      const result = await updatePasskeyName(
        "passkey-1",
        "user-123",
        "My Updated YubiKey"
      );

      expect(result).toEqual(mockUpdatedPasskey);
      expect(prisma.passkey.update).toHaveBeenCalledWith({
        where: {
          id: "passkey-1",
          userId: "user-123",
        },
        data: {
          name: "My Updated YubiKey",
        },
      });
    });
  });
});
