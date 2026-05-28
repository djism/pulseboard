import type { FastifyPluginAsync } from "fastify";
import { db } from "../../lib/db.js";
import { publishTrace } from "../../lib/redis.js";
import { tracesIngestedTotal } from "../../plugins/metrics.js";

interface TraceBody {
  model: string;
  status: string;
  latencyMs: number;
  tokenInput: number;
  tokenOutput: number;
  costUsd: number;
  inputText?: string;
  outputText?: string;
}

interface ListQuery {
  cursor?: string;
  limit?: number;
}

const bodySchema = {
  type: "object",
  required: ["model", "status", "latencyMs", "tokenInput", "tokenOutput", "costUsd"],
  additionalProperties: false,
  properties: {
    model: { type: "string", minLength: 1 },
    status: { type: "string", enum: ["success", "error"] },
    latencyMs: { type: "integer", minimum: 0 },
    tokenInput: { type: "integer", minimum: 0 },
    tokenOutput: { type: "integer", minimum: 0 },
    costUsd: { type: "number", minimum: 0 },
    inputText: { type: "string" },
    outputText: { type: "string" },
  },
} as const;

const listQuerySchema = {
  type: "object",
  properties: {
    cursor: { type: "string", description: "CUID of the last item from the previous page" },
    limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
  },
} as const;

const traces: FastifyPluginAsync = async (fastify) => {
  fastify.post<{ Body: TraceBody }>(
    "/traces",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["traces"],
        summary: "Ingest a new trace",
        body: bodySchema,
        response: {
          201: {
            description: "Trace created",
            type: "object",
            properties: {
              id: { type: "string" },
              model: { type: "string" },
              status: { type: "string" },
              latencyMs: { type: "integer" },
              tokenInput: { type: "integer" },
              tokenOutput: { type: "integer" },
              costUsd: { type: "number" },
              inputText: { type: "string", nullable: true },
              outputText: { type: "string", nullable: true },
              createdAt: { type: "string", format: "date-time" },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const run = await db.run.create({ data: request.body });
      publishTrace(run.id, run);
      tracesIngestedTotal.inc();
      return reply.status(201).send(run);
    }
  );

  fastify.get<{ Querystring: ListQuery }>(
    "/traces",
    {
      schema: {
        tags: ["traces"],
        summary: "List traces with cursor-based pagination",
        querystring: listQuerySchema,
        response: {
          200: {
            type: "object",
            properties: {
              data: { type: "array", items: { type: "object", additionalProperties: true } },
              nextCursor: { type: "string", nullable: true },
              hasMore: { type: "boolean" },
            },
          },
        },
      },
    },
    async (request) => {
      const limit = Math.min(request.query.limit ?? 20, 100);
      const cursor = request.query.cursor;

      const runs = await db.run.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: { createdAt: "desc" },
        include: { evalScore: true },
      });

      const hasMore = runs.length > limit;
      const data = hasMore ? runs.slice(0, -1) : runs;
      const nextCursor = hasMore ? data[data.length - 1].id : null;

      return { data, nextCursor, hasMore };
    }
  );
};

export default traces;
