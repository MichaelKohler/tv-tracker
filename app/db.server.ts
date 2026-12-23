import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "./generated/prisma/client";

let prisma: InstanceType<typeof PrismaClient>;

declare global {
  var __db__: InstanceType<typeof PrismaClient>;
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

// this is needed because in development we don't want to restart
// the server with every change, but we want to make sure we don't
// create a new connection to the DB with every change either.
// in production we'll have a single connection to the DB.
if (process.env.NODE_ENV === "production") {
  prisma = new PrismaClient({ adapter });
} else {
  if (!global.__db__) {
    global.__db__ = new PrismaClient({ adapter });
  }
  prisma = global.__db__;
  prisma.$connect();
}

export { prisma };
