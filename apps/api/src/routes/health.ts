import type { FastifyPluginAsync } from "fastify";
import { db } from "../lib/db.js";
import { redis } from "../lib/redis.js";

const healthRoutes: FastifyPluginAsync = async (server) => {
  server.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        summary: "Liveness check",
        response: {
          200: {
            type: "object",
            properties: {
              status: { type: "string", example: "ok" },
              timestamp: { type: "string", format: "date-time" },
              uptime: { type: "number", description: "Process uptime in seconds" },
            },
          },
        },
      },
    },
    async () => ({
      status: "ok",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    })
  );

  server.get(
    "/ready",
    {
      schema: {
        tags: ["system"],
        summary: "Readiness check — pings postgres and redis",
        response: {
          200: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["ready", "degraded"] },
              db: { type: "string", enum: ["ok", "error"] },
              redis: { type: "string", enum: ["ok", "error"] },
            },
          },
        },
      },
    },
    async () => {
      const [dbStatus, redisStatus] = await Promise.all([
        db.$queryRaw`SELECT 1`.then(() => "ok" as const).catch(() => "error" as const),
        redis.ping().then(() => "ok" as const).catch(() => "error" as const),
      ]);
      const status = dbStatus === "ok" && redisStatus === "ok" ? "ready" : "degraded";
      return { status, db: dbStatus, redis: redisStatus };
    }
  );
};

export default healthRoutes;
