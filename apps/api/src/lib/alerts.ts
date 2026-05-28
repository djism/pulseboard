import type { EvalScore } from "@prisma/client";
import pino from "pino";
import { db } from "./db.js";

const log = pino({ name: "alerts" });

export async function checkAndFireAlerts(evalScore: EvalScore): Promise<void> {
  let alerts;
  try {
    alerts = await db.alert.findMany({ where: { metric: "eval_score", active: true } });
  } catch (err) {
    log.error({ err }, "[alerts] failed to query alerts");
    return;
  }

  for (const alert of alerts) {
    if (evalScore.score >= alert.threshold) continue;

    const body = {
      text: "🚨 PulseBoard Alert: Eval score dropped",
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: [
              `*Alert:* \`${alert.name}\``,
              `*Score:* ${evalScore.score.toFixed(2)} (threshold: ${alert.threshold})`,
              `*Reasoning:* ${evalScore.reasoning}`,
              `*Run ID:* ${evalScore.runId}`,
            ].join("\n"),
          },
        },
      ],
    };

    try {
      const res = await fetch(alert.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        log.info({ alertName: alert.name, runId: evalScore.runId }, "[alerts] fired");
      } else {
        log.error({ alertName: alert.name, status: res.status }, "[alerts] webhook rejected");
      }
    } catch (err) {
      log.error({ alertName: alert.name, err }, "[alerts] webhook request failed");
    }
  }
}
