import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import type { FastifyBaseLogger } from "fastify";
import { wsConnectionsActive } from "../plugins/metrics.js";

const clients = new Set<WebSocket>();

export function initWebSocketServer(server: Server, log: FastifyBaseLogger): void {
  const wss = new WebSocketServer({ server });

  wss.on("connection", (ws) => {
    clients.add(ws);
    wsConnectionsActive.inc();
    log.info({ clientCount: clients.size }, "WebSocket client connected");

    ws.on("close", () => {
      clients.delete(ws);
      wsConnectionsActive.dec();
      log.info({ clientCount: clients.size }, "WebSocket client disconnected");
    });
  });
}

function broadcast(message: string): void {
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function broadcastTrace(payload: object): void {
  broadcast(JSON.stringify({ type: "trace", ...payload }));
}

export function broadcastEvalScore(
  runId: string,
  score: number,
  reasoning: string
): void {
  broadcast(JSON.stringify({ type: "eval_score", runId, score, reasoning }));
}
