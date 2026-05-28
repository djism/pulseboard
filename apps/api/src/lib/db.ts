// @prisma/client is a CJS module. In Node.js ESM (our "type":"module" package),
// named imports from CJS are only available when Node can statically analyse
// module.exports — Prisma's generated client is too dynamic for that.
// Default import gives us module.exports as a whole; destructure from there.
import Prisma from "@prisma/client";
const { PrismaClient } = Prisma;

const createClient = () => {
  const isDev = process.env.NODE_ENV !== "production";
  const client = new PrismaClient({
    log: isDev ? [{ emit: "event", level: "query" }] : [],
  });

  if (isDev) {
    client.$on("query", (e) => {
      if (e.duration > 200) {
        console.warn(`[slow-query] ${e.duration}ms — ${e.query}`);
      }
    });
  }

  return client;
};

export const db = createClient();
