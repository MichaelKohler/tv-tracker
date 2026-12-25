import {
  getActiveSessionCount,
  getExpiredSessionCount,
} from "./session.server";
import { prisma } from "../__mocks__/db.server";

vi.mock("../db.server");

describe("Session Model", () => {
  it("getActiveSessionCount should return count", async () => {
    vi.mocked(prisma.session.count).mockResolvedValue(3);
    expect(await getActiveSessionCount()).toBe(3);
    expect(prisma.session.count).toHaveBeenCalledWith({
      where: { expiresAt: { gt: expect.any(Date) } },
    });
  });

  it("getExpiredSessionCount should return count", async () => {
    vi.mocked(prisma.session.count).mockResolvedValue(3);
    expect(await getExpiredSessionCount()).toBe(3);
    expect(prisma.session.count).toHaveBeenCalledWith({
      where: { expiresAt: { lte: expect.any(Date) } },
    });
  });
});
