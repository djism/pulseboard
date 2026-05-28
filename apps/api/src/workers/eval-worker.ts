import { Redis } from "ioredis";
import pino from "pino";
import { evaluateTrace } from "../lib/eval.js";
import { checkAndFireAlerts } from "../lib/alerts.js";
import type { Run } from "@prisma/client";

const log = pino({
  name: "eval-worker",
  transport:
    process.env.NODE_ENV !== "production"
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,
});

const CHANNEL = "traces:new";

export function initEvalWorker(): void {
  const subscriber = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");

  subscriber.on("error", (err: Error) => {
    log.error({ err: err.message }, "[eval-worker] redis error");
  });

  subscriber.subscribe(CHANNEL, (err) => {
    if (err) log.error({ err: err.message }, "[eval-worker] subscribe failed");
    else log.info("[eval-worker] subscribed to traces:new");
  });

  subscriber.on("message", (_channel: string, message: string) => {
    void (async () => {
      let run: Run;
      try {
        run = JSON.parse(message) as Run;
      } catch {
        log.error("[eval-worker] failed to parse message");
        return;
      }

      log.info({ runId: run.id }, "[eval-worker] starting eval");
      try {
        const evalScore = await evaluateTrace(run);
        log.info({ runId: run.id, score: evalScore.score }, "[eval-worker] eval complete");
        await checkAndFireAlerts(evalScore);
      } catch (err) {
        log.error({ runId: run.id, err }, "[eval-worker] eval failed");
      }
    })();
  });
}
