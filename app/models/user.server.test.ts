import { createHash } from "crypto";
import { hash } from "bcrypt";

import {
  changePassword,
  createUser,
  createUserWithInvite,
  deleteUserByEmail,
  deleteUserByUserId,
  getActiveUserCount,
  getUnusedInviteCount,
  getUserByEmail,
  getUserById,
  getUserByPlexToken,
  getUserCount,
  getUserWithPasskeyCount,
  getUserWithPasswordCount,
  removePassword,
  resetPlexToken,
  userHasPassword,
  verifyLogin,
} from "./user.server";
import { prisma } from "../__mocks__/db.server";

vi.mock("../db.server");

const BCRYPT_HASH = expect.stringMatching(/^\$2b\$10\$/);
const FAST_BCRYPT_ROUNDS = 4;
const NEW_SESSION = {
  tokenHash: "new-hash",
  expiresAt: new Date("2026-01-08T00:00:00.000Z"),
};
const REPLACEMENT_SESSION = {
  currentToken: "current-token",
  tokenHash: "new-hash",
  expiresAt: new Date("2026-01-08T00:00:00.000Z"),
};

describe("User Model", () => {
  beforeEach(() => {
    prisma.$transaction.mockImplementation(((
      callback: (transaction: typeof prisma) => unknown
    ) => callback(prisma)) as never);
    prisma.session.findUnique.mockResolvedValue({
      userId: "123",
      expiresAt: new Date(Date.now() + 60_000),
    } as never);
  });

  it("getUserById should return user", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
    const user = await getUserById("123");
    expect(user).toStrictEqual({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
  });

  it("getUserByEmail should return user", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
    const user = await getUserByEmail("foo@example.com");
    expect(user).toStrictEqual({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
  });

  it("createUser should create user", async () => {
    prisma.user.create.mockResolvedValue({ id: "123" } as never);
    await createUser("foo@example.com", "foo", NEW_SESSION);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: {
        email: "foo@example.com",
        password: {
          create: {
            hash: BCRYPT_HASH,
          },
        },
      },
    });
  });

  it("createUser should create the session in the same transaction", async () => {
    prisma.user.create.mockResolvedValue({ id: "123" } as never);

    await createUser("foo@example.com", "foo", NEW_SESSION);

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: { userId: "123", ...NEW_SESSION },
    });
  });

  it("createUser should fail as a whole when the session can not be created", async () => {
    prisma.user.create.mockResolvedValue({ id: "123" } as never);
    prisma.session.create.mockRejectedValue(new Error("oh no"));

    await expect(
      createUser("foo@example.com", "foo", NEW_SESSION)
    ).rejects.toThrow("oh no");

    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  describe("createUserWithInvite", () => {
    beforeEach(() => {
      prisma.$transaction.mockImplementation((callback: unknown) =>
        (callback as (client: typeof prisma) => Promise<unknown>)(prisma)
      );
    });

    it("should consume the invite and create the user", async () => {
      const createdUser = {
        id: "123",
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      prisma.invite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockResolvedValue(createdUser);

      const user = await createUserWithInvite(
        "foo@example.com",
        "foo",
        "invite-1",
        NEW_SESSION
      );

      expect(user).toBe(createdUser);
      expect(prisma.invite.deleteMany).toHaveBeenCalledWith({
        where: { id: "invite-1" },
      });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: "foo@example.com",
          password: {
            create: {
              hash: BCRYPT_HASH,
            },
          },
        },
      });
    });

    it("should return null without creating a user if the invite is not available", async () => {
      prisma.invite.deleteMany.mockResolvedValue({ count: 0 });

      const user = await createUserWithInvite(
        "foo@example.com",
        "foo",
        "invite-1",
        NEW_SESSION
      );

      expect(user).toBeNull();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("should run invite deletion and user creation in one transaction that fails together", async () => {
      prisma.invite.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.create.mockRejectedValue(new Error("oh no"));

      await expect(
        createUserWithInvite("foo@example.com", "foo", "invite-1", NEW_SESSION)
      ).rejects.toThrow("oh no");

      expect(prisma.$transaction).toHaveBeenCalledOnce();
    });
  });

  it("deleteUserByEmail should delete user", async () => {
    await deleteUserByEmail("foo@example.com");
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: {
        email: "foo@example.com",
      },
    });
  });

  it("deleteUserByUserId should delete user", async () => {
    await deleteUserByUserId("1");
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: {
        id: "1",
      },
    });
  });

  it("verifyLogin should return user without password if correct", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: {
        hash: await hash("foo", FAST_BCRYPT_ROUNDS),
      },
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const user = await verifyLogin("foo@example.com", "foo");
    expect(user).toStrictEqual({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
  });

  it("verifyLogin should return null if no user found", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const user = await verifyLogin("foo@example.com", "foo");
    expect(user).toBeNull();
  });

  it("verifyLogin should return null if user password found", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    const user = await verifyLogin("foo@example.com", "foo");
    expect(user).toBeNull();
  });

  it("verifyLogin should return null if password is invalid", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: {
        hash: await hash("different-password", FAST_BCRYPT_ROUNDS),
      },
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const user = await verifyLogin("foo@example.com", "foo");
    expect(user).toBeNull();
  });

  it("getUserCount should return user count", async () => {
    prisma.user.count.mockResolvedValue(2);
    const count = await getUserCount();
    expect(count).toBe(2);
  });

  it("getActiveUserCount should count users active since the date", async () => {
    const since = new Date("2026-01-01T00:00:00Z");
    prisma.user.count.mockResolvedValue(3);
    expect(await getActiveUserCount(since)).toBe(3);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { episodes: { some: { createdAt: { gte: since } } } },
    });
  });

  it("getUserWithPasskeyCount should return count", async () => {
    vi.mocked(prisma.user.count).mockResolvedValue(3);
    expect(await getUserWithPasskeyCount()).toBe(3);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { passkeys: { some: {} } },
    });
  });

  it("getUserWithPasswordCount should return count", async () => {
    vi.mocked(prisma.user.count).mockResolvedValue(3);
    expect(await getUserWithPasswordCount()).toBe(3);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { password: { isNot: null } },
    });
  });

  it("getUnusedInviteCount should return count", async () => {
    vi.mocked(prisma.invite.count).mockResolvedValue(3);
    expect(await getUnusedInviteCount()).toBe(3);
    expect(prisma.invite.count).toHaveBeenCalledWith();
  });

  it("changePassword should throw error if no email or token passed", async () => {
    await expect(() => changePassword("", "foo", "")).rejects.toHaveProperty(
      "message",
      expect.stringContaining("NO_EMAIL_OR_TOKEN_PASSED")
    );
  });

  it("changePassword should change password if email and password", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
    await changePassword("foo@example.com", "foo", "");
    expect(prisma.password.upsert).toHaveBeenCalledWith({
      where: {
        userId: "123",
      },
      create: {
        userId: "123",
        hash: BCRYPT_HASH,
      },
      update: {
        hash: BCRYPT_HASH,
      },
    });
  });

  it("changePassword should revoke the sessions in the password transaction", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    await changePassword("foo@example.com", "foo", "", REPLACEMENT_SESSION);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "123" },
    });
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: {
        userId: "123",
        tokenHash: REPLACEMENT_SESSION.tokenHash,
        expiresAt: REPLACEMENT_SESSION.expiresAt,
      },
    });
  });

  it("changePassword should not change the password of a revoked session", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
    prisma.session.findUnique.mockResolvedValue(null);

    await expect(() =>
      changePassword("foo@example.com", "foo", "", REPLACEMENT_SESSION)
    ).rejects.toThrow("SESSION_REVOKED");

    expect(prisma.password.upsert).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it("changePassword should throw error if no user found", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(() =>
      changePassword("foo@example.com", "foo", "")
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("USER_NOT_FOUND")
    );
  });

  it("changePassword should throw error if no token reset found", async () => {
    prisma.passwordReset.findUnique.mockResolvedValue(null);
    await expect(() =>
      changePassword("", "foo", "someToken")
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("PASSWORD_RESET_EXPIRED")
    );
  });

  it("changePassword should throw error if token reset expired", async () => {
    prisma.passwordReset.findUnique.mockResolvedValue({
      id: "1",
      token: "1",
      createdAt: new Date("1111-01-01"),
      userId: "123",
    });
    await expect(() =>
      changePassword("", "foo", "someToken")
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("PASSWORD_RESET_EXPIRED")
    );
  });

  it("changePassword should change password with reset token", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });
    prisma.passwordReset.findUnique.mockResolvedValue({
      id: "1",
      token: "1",
      createdAt: new Date(),
      userId: "123",
    });
    prisma.passwordReset.count.mockResolvedValue(1);

    await changePassword("foo@example.com", "foo", "fooToken");
    expect(prisma.password.upsert).toHaveBeenCalledWith({
      where: {
        userId: "123",
      },
      create: {
        userId: "123",
        hash: BCRYPT_HASH,
      },
      update: {
        hash: BCRYPT_HASH,
      },
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: "123" },
    });
    expect(prisma.passwordReset.count).toHaveBeenCalledWith({
      where: {
        token: createHash("sha256").update("fooToken").digest("hex"),
        userId: "123",
      },
    });
    expect(prisma.passwordReset.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.passwordReset.deleteMany).toHaveBeenCalledWith({
      where: { userId: "123" },
    });
  });

  it("changePassword should revoke pending reset links when changing a password without a token", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
    });

    await changePassword("foo@example.com", "foo", "", REPLACEMENT_SESSION);

    expect(prisma.passwordReset.deleteMany).toHaveBeenCalledWith({
      where: { userId: "123" },
    });
    expect(prisma.password.upsert).toHaveBeenCalled();
  });

  describe("changePassword with a valid reset token", () => {
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({
        id: "123",
        createdAt: new Date(),
        updatedAt: new Date(),
        email: "foo@example.com",
        plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      });
      prisma.passwordReset.findUnique.mockResolvedValue({
        id: "1",
        token: "1",
        createdAt: new Date(),
        userId: "123",
      });
      prisma.passwordReset.count.mockResolvedValue(1);
    });

    it("should lock the user before checking that the token is still pending", async () => {
      await changePassword("", "foo", "fooToken");

      expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.passwordReset.count.mock.invocationCallOrder[0]
      );
    });

    it("should not change the password when the token's user no longer exists", async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(changePassword("", "foo", "fooToken")).rejects.toThrow(
        "USER_NOT_FOUND"
      );

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: "123" },
      });
      expect(prisma.password.upsert).not.toHaveBeenCalled();
    });

    it("should consume the token only inside the password transaction", async () => {
      prisma.$transaction.mockRejectedValue(new Error("db down"));

      await expect(changePassword("", "foo", "fooToken")).rejects.toThrow(
        "db down"
      );

      expect(prisma.passwordReset.count).not.toHaveBeenCalled();
      expect(prisma.passwordReset.deleteMany).not.toHaveBeenCalled();
    });

    it("should not change the password when the token was already consumed", async () => {
      prisma.passwordReset.count.mockResolvedValue(0);

      await expect(changePassword("", "foo", "fooToken")).rejects.toThrow(
        "PASSWORD_RESET_EXPIRED"
      );

      expect(prisma.passwordReset.deleteMany).not.toHaveBeenCalled();
      expect(prisma.session.deleteMany).not.toHaveBeenCalled();
      expect(prisma.password.upsert).not.toHaveBeenCalled();
    });
  });

  it("getUserByPlexToken should return user when valid token provided", async () => {
    const now = new Date();
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "test-plex-token",
    });
    const user = await getUserByPlexToken("test-plex-token");
    expect(user).toStrictEqual({
      id: "123",
      createdAt: now,
      updatedAt: now,
      email: "foo@example.com",
      plexToken: "test-plex-token",
    });
  });

  it("resetPlexToken should replace the token of the user with a new UUID", async () => {
    await resetPlexToken("123");

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "123" },
      data: {
        plexToken: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
        ),
      },
    });
  });

  it("getUserByPlexToken should return null when no token provided", async () => {
    const user = await getUserByPlexToken("");
    expect(user).toBeNull();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("verifyLogin should return null when empty password provided", async () => {
    const user = await verifyLogin("foo@example.com", "");
    expect(user).toBeNull();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("userHasPassword should return true when user has password", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: {
        hash: "foo",
      },
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const hasPassword = await userHasPassword("123");
    expect(hasPassword).toBe(true);
  });

  it("userHasPassword should return false when user has no password", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: null,
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const hasPassword = await userHasPassword("123");
    expect(hasPassword).toBe(false);
  });

  it("removePassword should remove password when user has password and passkey", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: {
        hash: "foo",
      },
      passkeys: [
        {
          id: "passkey123",
          name: "My Passkey",
        },
      ],
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    await removePassword("123", REPLACEMENT_SESSION);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.user.findUnique.mock.invocationCallOrder[0]
    );
    expect(prisma.passwordReset.deleteMany).toHaveBeenCalledWith({
      where: { userId: "123" },
    });
    expect(prisma.password.delete).toHaveBeenCalledWith({
      where: {
        userId: "123",
      },
    });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "123" },
    });
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: {
        userId: "123",
        tokenHash: REPLACEMENT_SESSION.tokenHash,
        expiresAt: REPLACEMENT_SESSION.expiresAt,
      },
    });
  });

  it("removePassword should throw error when user not found", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(() =>
      removePassword("123", REPLACEMENT_SESSION)
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("USER_NOT_FOUND")
    );
  });

  it("removePassword should throw error when no password to remove", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: null,
      passkeys: [],
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    await expect(() =>
      removePassword("123", REPLACEMENT_SESSION)
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("NO_PASSWORD_TO_REMOVE")
    );
  });

  it("removePassword should throw error when no passkeys registered", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "123",
      createdAt: new Date(),
      updatedAt: new Date(),
      email: "foo@example.com",
      plexToken: "e4fe1d61-ab49-4e08-ace4-bc070821e9b1",
      password: {
        hash: "foo",
      },
      passkeys: [],
      // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    await expect(() =>
      removePassword("123", REPLACEMENT_SESSION)
    ).rejects.toHaveProperty(
      "message",
      expect.stringContaining("NEED_PASSKEY_BEFORE_REMOVAL")
    );
    expect(prisma.password.delete).not.toHaveBeenCalled();
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
});
