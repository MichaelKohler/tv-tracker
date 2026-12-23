import { mockDeep, mockReset } from "vitest-mock-extended";
import { beforeEach } from "vite-plus/test";

import { PrismaClient } from "../generated/prisma/client";

const prisma = mockDeep<InstanceType<typeof PrismaClient>>();

beforeEach(() => {
  mockReset(prisma);
});

export { prisma };
