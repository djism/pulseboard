import { Redis } from "ioredis";

const CHANNEL = "traces:new";

export const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: 3,
  lazyConnect: true,
});

redis.on("error", (err: Error) => {
  console.error("[redis] connection error:", err.message);
});

export function publishTrace(runId: string, payload: object): void {
  redis
    .publish(CHANNEL, JSON.stringify({ runId, ...payload }))
    .catch((err: Error) => console.error("[redis] publishTrace failed:", err.message));
}
