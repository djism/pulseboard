// Mock all side-effectful imports before any module under test is loaded.
// jest.mock() calls are hoisted to the top of the file by ts-jest.

jest.mock("../lib/db", () => ({
  db: {
    evalScore: {
      create: jest.fn(),
    },
  },
}));

jest.mock("../lib/websocket", () => ({
  broadcastEvalScore: jest.fn(),
}));

jest.mock("../plugins/metrics", () => ({
  evalScoresTotal: { inc: jest.fn() },
}));

import type { Run } from "@prisma/client";
import { evaluateTrace } from "../lib/eval.js";
import { db } from "../lib/db.js";

function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    id: "run-123",
    model: "claude-test",
    status: "success",
    latencyMs: 200,
    tokenInput: 100,
    tokenOutput: 50,
    costUsd: 0.001,
    inputText: null,
    outputText: null,
    createdAt: new Date(),
    ...overrides,
  } as Run;
}

describe("evaluateTrace — mock eval branches", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Return whatever score/reasoning was passed in so we can assert on it
    (db.evalScore.create as jest.Mock).mockImplementation(
      ({ data }: { data: { runId: string; score: number; reasoning: string; judgeModel: string } }) =>
        Promise.resolve({
          id: "eval-123",
          runId: data.runId,
          score: data.score,
          reasoning: data.reasoning,
          judgeModel: data.judgeModel,
          createdAt: new Date(),
        })
    );
  });

  test("status=error → score 0.2, reasoning 'Run failed'", async () => {
    const result = await evaluateTrace(makeRun({ status: "error" }));
    expect(result.score).toBe(0.2);
    expect(result.reasoning).toBe("Run failed");
    expect(db.evalScore.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ score: 0.2, reasoning: "Run failed" }),
      })
    );
  });

  test("latencyMs > 1000 → score 0.4, reasoning 'High latency detected'", async () => {
    const result = await evaluateTrace(makeRun({ latencyMs: 1500 }));
    expect(result.score).toBe(0.4);
    expect(result.reasoning).toBe("High latency detected");
  });

  test("inputText + outputText present → score 0.85", async () => {
    const result = await evaluateTrace(
      makeRun({ inputText: "What is 2+2?", outputText: "4" })
    );
    expect(result.score).toBe(0.85);
    expect(result.reasoning).toBe("Response appears relevant and concise");
  });

  test("no inputText/outputText → score 0.5, reasoning 'Insufficient data for evaluation'", async () => {
    const result = await evaluateTrace(makeRun());
    expect(result.score).toBe(0.5);
    expect(result.reasoning).toBe("Insufficient data for evaluation");
  });

  test("error branch takes precedence over high latency", async () => {
    // status=error + high latency → error branch wins (checked first)
    const result = await evaluateTrace(makeRun({ status: "error", latencyMs: 2000 }));
    expect(result.score).toBe(0.2);
  });
});
