import { Prisma } from "../generated/prisma/client";

const UNIQUE_CONSTRAINT_VIOLATION = "P2002";

export const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  (error as { code?: unknown }).code === UNIQUE_CONSTRAINT_VIOLATION;
