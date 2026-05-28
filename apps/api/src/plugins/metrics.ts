import type { FastifyPluginAsync } from "fastify";
import { Counter, Gauge, Histogram, Registry } from "prom-client";

export const registry = new Registry();

export const httpRequestsTotal = new Counter({
  name: "http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"] as const,
  registers: [registry],
});

export const httpRequestDuration = new Histogram({
  name: "http_request_duration_ms",
  help: "HTTP request duration in milliseconds",
  labelNames: ["method", "route"] as const,
  buckets: [10, 50, 100, 200, 500, 1000, 2000, 5000],
  registers: [registry],
});

export const wsConnectionsActive = new Gauge({
  name: "websocket_connections_active",
  help: "Number of active WebSocket connections",
  registers: [registry],
});

export const tracesIngestedTotal = new Counter({
  name: "traces_ingested_total",
  help: "Total number of traces ingested",
  registers: [registry],
});

export const evalScoresTotal = new Counter({
  name: "eval_scores_total",
  help: "Total number of eval scores produced",
  labelNames: ["score_bucket"] as const,
  registers: [registry],
});

declare module "fastify" {
  interface FastifyRequest {
    startTime: number;
  }
}

const metricsPlugin: FastifyPluginAsync = async (server) => {
  server.decorateRequest("startTime", 0);

  server.addHook("onRequest", (request, _reply, done) => {
    request.startTime = Date.now();
    done();
  });

  server.addHook("onResponse", (request, reply, done) => {
    const route = request.routerPath ?? "unknown";
    const duration = Date.now() - request.startTime;
    httpRequestsTotal.inc({
      method: request.method,
      route,
      status_code: String(reply.statusCode),
    });
    httpRequestDuration.observe({ method: request.method, route }, duration);
    done();
  });

  server.get(
    "/metrics",
    {
      schema: {
        hide: true, // exclude from swagger docs
      },
    },
    async (_request, reply) => {
      reply.type("text/plain; version=0.0.4");
      return registry.metrics();
    }
  );
};

export default metricsPlugin;
