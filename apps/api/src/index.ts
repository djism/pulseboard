import { config } from "dotenv";
// Load .env from monorepo root regardless of cwd
config({ path: new URL("../../../.env", import.meta.url).pathname });

import Fastify from "fastify";
import cors from "@fastify/cors";
import { db } from "./lib/db.js";
import { redis } from "./lib/redis.js";
import swaggerPlugin from "./plugins/swagger.js";
import metricsPlugin from "./plugins/metrics.js";
import { registerRateLimit } from "./middleware/rate-limit.js";
import healthRoutes from "./routes/health.js";
import traces from "./routes/v1/traces.js";
import { initWebSocketServer } from "./lib/websocket.js";
import { initSubscriber } from "./lib/redis-subscriber.js";
import { initEvalWorker } from "./workers/eval-worker.js";

const server = Fastify({
  logger: {
    transport:
      process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
  },
});

// Plugin registration order matters:
// swagger → rate-limit → metrics hooks → routes
await server.register(cors, { origin: true });
await server.register(swaggerPlugin);
await registerRateLimit(server);
await server.register(metricsPlugin);
await server.register(healthRoutes);
await server.register(traces, { prefix: "/api/v1" });

const port = Number(process.env.PORT ?? 3001);
const host = "0.0.0.0";

try {
  await server.listen({ port, host });
} catch (err) {
  server.log.error(err);
  process.exit(1);
}

initWebSocketServer(server.server, server.log);
initSubscriber();
initEvalWorker();

const shutdown = async () => {
  server.log.info("Shutting down...");
  await server.close();
  await db.$disconnect();
  redis.disconnect();
  process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
