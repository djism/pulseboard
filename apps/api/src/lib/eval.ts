// import Anthropic from "@anthropic-ai/sdk";
import type { Run, EvalScore } from "@prisma/client";
import { db } from "./db.js";
import { broadcastEvalScore } from "./websocket.js";
import { evalScoresTotal } from "../plugins/metrics.js";

const JUDGE_MODEL = "mock";

// ── Mock evaluator ────────────────────────────────────────────────────────────
// To switch to real Anthropic evals:
//   1. Uncomment the Anthropic import above and the real-eval block below
//   2. Comment out the mockEval block
//   3. Add ANTHROPIC_API_KEY to .env

function mockEval(run: Run): { score: number; reasoning: string } {
  if (run.status === "error") {
    return { score: 0.2, reasoning: "Run failed" };
  }
  if (run.latencyMs > 1000) {
    return { score: 0.4, reasoning: "High latency detected" };
  }
  if (run.inputText && run.outputText) {
    return { score: 0.85, reasoning: "Response appears relevant and concise" };
  }
  return { score: 0.5, reasoning: "Insufficient data for evaluation" };
}

// ── Real Anthropic evaluator (swap in when ANTHROPIC_API_KEY is ready) ────────
// const SYSTEM_PROMPT = `You are an AI quality judge. Score the following LLM
// interaction on a scale of 0.0 to 1.0 based on:
// - Response relevance and accuracy
// - Conciseness (penalize unnecessary verbosity)
// - Helpfulness
// Return ONLY valid JSON: { "score": number, "reasoning": string }`;
//
// async function realEval(run: Run): Promise<{ score: number; reasoning: string }> {
//   const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
//   const message = await client.messages.create({
//     model: "claude-haiku-4-5-20251001",
//     max_tokens: 256,
//     system: SYSTEM_PROMPT,
//     messages: [{
//       role: "user",
//       content: `Input: ${run.inputText}\nOutput: ${run.outputText}\nLatency: ${run.latencyMs}ms`,
//     }],
//   });
//   const text = message.content[0].type === "text" ? message.content[0].text : "{}";
//   return JSON.parse(text) as { score: number; reasoning: string };
// }

export async function evaluateTrace(run: Run): Promise<EvalScore> {
  const { score, reasoning } = mockEval(run);
  // const { score, reasoning } = await realEval(run); // ← swap here

  const evalScore = await db.evalScore.create({
    data: { runId: run.id, score, reasoning, judgeModel: JUDGE_MODEL },
  });

  broadcastEvalScore(run.id, evalScore.score, evalScore.reasoning);

  const bucket = score >= 0.8 ? "high" : score >= 0.5 ? "medium" : "low";
  evalScoresTotal.inc({ score_bucket: bucket });

  return evalScore;
}
