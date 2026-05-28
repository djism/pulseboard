jest.mock("../lib/db", () => ({
  db: {
    run: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock("../lib/redis", () => ({
  publishTrace: jest.fn(),
}));

jest.mock("../plugins/metrics", () => ({
  tracesIngestedTotal: { inc: jest.fn() },
}));

import Fastify from "fastify";
import traces from "../routes/v1/traces.js";
import { db } from "../lib/db.js";

const VALID_PAYLOAD = {
  model: "claude-sonnet-4-5",
  status: "success",
  latencyMs: 312,
  tokenInput: 256,
  tokenOutput: 64,
  costUsd: 0.0021,
};

const MOCK_RUN = {
  id: "run-abc123",
  ...VALID_PAYLOAD,
  inputText: null,
  outputText: null,
  createdAt: new Date().toISOString(),
};

function buildApp() {
  const app = Fastify({ logger: false });
  void app.register(traces);
  return app;
}

describe("POST /traces", () => {
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    (db.run.create as jest.Mock).mockResolvedValue(MOCK_RUN);
  });

  test("valid payload → 201 with run data", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/traces",
      payload: VALID_PAYLOAD,
    });
    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as typeof MOCK_RUN;
    expect(body.id).toBe("run-abc123");
    expect(body.model).toBe("claude-sonnet-4-5");
    expect(db.run.create).toHaveBeenCalledTimes(1);
  });

  test("missing required field (model) → 400", async () => {
    const { model: _omit, ...withoutModel } = VALID_PAYLOAD;
    const res = await app.inject({
      method: "POST",
      url: "/traces",
      payload: withoutModel,
    });
    expect(res.statusCode).toBe(400);
  });

  test("missing required field (latencyMs) → 400", async () => {
    const { latencyMs: _omit, ...withoutLatency } = VALID_PAYLOAD;
    const res = await app.inject({
      method: "POST",
      url: "/traces",
      payload: withoutLatency,
    });
    expect(res.statusCode).toBe(400);
  });

  test("invalid status value → 400", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/traces",
      payload: { ...VALID_PAYLOAD, status: "pending" },
    });
    expect(res.statusCode).toBe(400);
  });

  test("optional inputText/outputText included → 201", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/traces",
      payload: {
        ...VALID_PAYLOAD,
        inputText: "What is the capital of France?",
        outputText: "Paris.",
      },
    });
    expect(res.statusCode).toBe(201);
  });
});
