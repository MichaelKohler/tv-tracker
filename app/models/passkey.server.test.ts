import {
  consumePasskeyChallenge,
  createPasskey,
  deletePasskey,
  getPasskeysByUserId,
  updatePasskeyCounter,
  updatePasskeyName,
} from "./passkey.server";
import { PASSKEY_CHALLENGE_TTL_MS } from "../constants";
import { prisma } from "../__mocks__/db.server";

vi.mock("../db.server");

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
