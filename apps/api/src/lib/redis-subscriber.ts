import { Redis } from "ioredis";
import { broadcastTrace } from "./websocket.js";

const CHANNEL = "traces:new";

export function initSubscriber(): void {
  const subscriber = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");

  subscriber.on("error", (err: Error) => {
    console.error("[redis-sub] connection error:", err.message);
  });

  subscriber.subscribe(CHANNEL, (err) => {
    if (err) console.error("[redis-sub] subscribe failed:", err.message);
  });

  subscriber.on("message", (_channel: string, message: string) => {
    try {
      const payload = JSON.parse(message) as object;
      broadcastTrace(payload);
    } catch {
      console.error("[redis-sub] failed to parse message");
    }
  });
}
