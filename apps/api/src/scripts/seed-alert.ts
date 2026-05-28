import { config } from "dotenv";
config({ path: new URL("../../../../.env", import.meta.url).pathname });

import { db } from "../lib/db.js";

const alert = await db.alert.create({
  data: {
    name: "Low Eval Score",
    metric: "eval_score",
    threshold: 0.7,
    webhookUrl: process.env.SLACK_WEBHOOK_URL ?? "",
  },
});

console.log("Created alert:", alert);
await db.$disconnect();
