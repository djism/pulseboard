# PulseBoard

**Real-time AI Agent Observability Platform**

PulseBoard is a production-grade monitoring dashboard for LLM applications. It streams agent traces in real-time, scores response quality automatically, and fires alerts when your AI degrades — think a self-hosted LangSmith you built yourself.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Features](#features)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Local Development](#local-development)
  - [Docker](#docker)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [WebSocket Protocol](#websocket-protocol)
- [Eval Pipeline](#eval-pipeline)
- [Alerting](#alerting)
- [Monitoring](#monitoring)
- [Database Schema](#database-schema)
- [Testing](#testing)
- [Kubernetes Deployment](#kubernetes-deployment)
- [Scripts](#scripts)
- [Roadmap](#roadmap)

---

## Overview

When you run an LLM application in production, every inference has a latency, a token cost, and a quality score. PulseBoard gives you a live window into all three — without shipping your data to a third party.

```
Your AI App  →  POST /api/v1/traces  →  PostgreSQL
                                              ↓
                                        Redis pub/sub
                                         ↙         ↘
                                   WebSocket     Eval Worker
                                   broadcast     (LLM-as-judge)
                                       ↓               ↓
                                   Browser         Slack Alert
                                   dashboard       if score < threshold
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        PulseBoard                           │
│                                                             │
│  ┌──────────────┐         ┌──────────────────────────────┐  │
│  │  Next.js 14  │◄──WS───│       Fastify API            │  │
│  │  Dashboard   │        │  ┌─────────┐  ┌───────────┐  │  │
│  │              │        │  │ /traces │  │ /metrics  │  │  │
│  │  ┌─────────┐ │        │  │ /health │  │ /docs     │  │  │
│  │  │Recharts │ │        │  │ /ready  │  └───────────┘  │  │
│  │  │shadcn/ui│ │        │  └────┬────┘                 │  │
│  │  │Zustand  │ │        │       │                      │  │
│  └──────────────┘        │  ┌────▼────────────────────┐ │  │
│                          │  │       Redis              │ │  │
│                          │  │  pub/sub: traces:new     │ │  │
│                          │  └────┬──────────┬──────────┘ │  │
│                          │       │          │            │  │
│                          │  ┌────▼────┐ ┌──▼──────────┐ │  │
│                          │  │   WS    │ │ Eval Worker │ │  │
│                          │  │Broadcast│ │ LLM-judge   │ │  │
│                          │  └─────────┘ └──────┬──────┘ │  │
│                          │                     │        │  │
│                          │  ┌──────────────────▼──────┐ │  │
│                          │  │      PostgreSQL          │ │  │
│                          │  │  Run  EvalScore  Alert   │ │  │
│                          │  └─────────────────────────┘ │  │
│                          └──────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Key design decisions

**Why Redis pub/sub?** The trace ingestion route needs to return fast. Publishing to Redis takes ~1ms and returns immediately — WebSocket broadcasting and eval scoring happen asynchronously in independent consumers. Adding a new consumer never requires touching the ingestion route.

**Why cursor-based pagination?** `LIMIT N OFFSET M` gets slower as offset grows — postgres scans and discards M rows every time. Cursor pagination uses the index directly: same speed on page 1 or page 10,000.

**Why two Redis connections for subscribers?** Once a Redis connection calls `SUBSCRIBE`, it enters a locked mode — it can only receive messages, not run other commands. The WebSocket broadcaster and the eval worker each need their own dedicated connection.

**Why Fastify over Express?** Fastify compiles JSON Schema validators at startup using `fast-json-stringify`. At request time, validation is essentially free — 2-3x faster than runtime libraries for a high-throughput trace ingestion endpoint.

---

## Tech Stack

### Frontend
| Technology | Purpose |
|---|---|
| Next.js 14 (App Router) | React framework, SSR, routing |
| TypeScript | Type safety |
| Tailwind CSS | Utility-first styling |
| shadcn/ui | Component library (Card, Table, Badge) |
| Recharts | Data visualizations |
| Zustand | Client state management |
| React Query | Server state + data fetching |

### Backend
| Technology | Purpose |
|---|---|
| Node.js + Fastify | HTTP server, WebSocket host |
| TypeScript | Type safety |
| Prisma ORM | Database access, migrations |
| PostgreSQL 15 | Persistent trace storage |
| Redis 7 | Pub/sub event bus, caching |
| ioredis | Redis client |
| Pino | Structured logging with correlation IDs |
| prom-client | Prometheus metrics |
| @fastify/swagger | OpenAPI 3 + Swagger UI |
| @fastify/rate-limit | Rate limiting per IP |
| ws | WebSocket server |

### Infrastructure
| Technology | Purpose |
|---|---|
| Docker + Docker Compose | Container orchestration |
| Kubernetes | Production deployment |
| HorizontalPodAutoscaler | Auto-scaling on CPU |
| nginx Ingress | Reverse proxy, routing |
| GitHub Actions | CI/CD pipeline |
| pnpm Workspaces | Monorepo package management |

### Testing
| Technology | Purpose |
|---|---|
| Jest | Test runner |
| ts-jest | TypeScript support in Jest |
| Fastify inject() | In-memory HTTP testing |

---

## Features

### Real-time trace streaming
- Every LLM run appears in the dashboard within 200ms via WebSocket
- No page refresh required
- Auto-reconnect with 3-second backoff if connection drops
- Live connection status indicator (green dot = live, red = reconnecting)

### Live stat cards
- Total runs ingested
- Average latency (ms)
- Total cost (USD)
- Success rate (%)
- All update instantly as traces arrive

### Recharts visualizations
- **Latency over time** — line chart, spots regressions instantly
- **Token usage per run** — grouped bar chart (input vs output)
- **Cost over time** — area chart, tracks spend accumulation

### Trace table
- Color-coded status badges (green = success, red = error)
- Latency highlighting (red > 1000ms, yellow > 500ms)
- Eval score column (green ≥ 0.8, yellow ≥ 0.5, red < 0.5)
- Scores update in-place as the eval worker completes — no new rows

### LLM-as-judge eval pipeline
- Every trace scored 0.0–1.0 automatically
- Mock evaluator for local dev (no API key needed)
- Swap to real Anthropic Haiku with one line change
- Score stored in `EvalScore` table, linked to `Run`

### Threshold alerting
- Configurable alerts per metric (`eval_score`, `latency_ms`, `cost_usd`)
- Fires Slack webhook when threshold is breached
- Fault-isolated — alert failures never crash the pipeline

### Production-grade API
- Cursor-based pagination on `GET /api/v1/traces`
- Rate limiting: 100 req/min global, 20 req/min on trace ingestion
- OpenAPI 3 docs at `/docs`
- Prometheus metrics at `/metrics`
- `/health` (liveness) and `/ready` (readiness with real DB + Redis pings)

---

## Project Structure

```
PulseBoard/
├── apps/
│   ├── api/                          # Node.js + Fastify backend
│   │   ├── prisma/
│   │   │   ├── schema.prisma         # Run, EvalScore, Alert models
│   │   │   └── migrations/           # Committed migration history
│   │   └── src/
│   │       ├── lib/
│   │       │   ├── db.ts             # Singleton PrismaClient
│   │       │   ├── redis.ts          # Publisher client + publishTrace()
│   │       │   ├── redis-subscriber.ts  # Dedicated sub → broadcastTrace()
│   │       │   ├── websocket.ts      # WS server + broadcastTrace/EvalScore
│   │       │   ├── eval.ts           # Mock/real LLM-as-judge evaluator
│   │       │   └── alerts.ts         # Slack webhook alerting
│   │       ├── middleware/
│   │       │   └── rate-limit.ts     # Per-route rate limiting
│   │       ├── plugins/
│   │       │   ├── swagger.ts        # OpenAPI 3 + Swagger UI
│   │       │   └── metrics.ts        # prom-client metrics
│   │       ├── routes/
│   │       │   ├── health.ts         # /health + /ready
│   │       │   └── v1/
│   │       │       └── traces.ts     # POST + GET /api/v1/traces
│   │       ├── workers/
│   │       │   └── eval-worker.ts    # Redis sub → eval → alert
│   │       ├── scripts/
│   │       │   └── seed-alert.ts     # Seed default alert thresholds
│   │       └── __tests__/
│   │           ├── eval.test.ts      # 5 unit tests for eval branches
│   │           └── traces.test.ts    # 5 integration tests via inject()
│   └── web/                          # Next.js 14 frontend
│       └── app/
│           ├── layout.tsx            # Navbar, Inter font, global layout
│           ├── page.tsx              # Full dashboard: stats + charts + table
│           └── globals.css           # Tailwind base + dot-grid background
│       └── lib/
│           └── useTraceSocket.ts     # WS hook with auto-reconnect
├── infra/
│   └── k8s/
│       ├── api/
│       │   ├── deployment.yaml       # 2 replicas, resource limits, probes
│       │   ├── service.yaml          # ClusterIP :3001
│       │   ├── hpa.yaml              # Scale 2→10 pods at CPU > 70%
│       │   ├── configmap.yaml        # NODE_ENV, PORT
│       │   └── secret.yaml           # DATABASE_URL, REDIS_URL (base64)
│       ├── web/
│       │   ├── deployment.yaml       # 2 replicas, resource limits
│       │   └── service.yaml          # ClusterIP :3000
│       └── ingress.yaml              # nginx: / → web, /api → api
├── .github/
│   └── workflows/
│       └── ci.yml                    # lint → typecheck → test on push
├── docker-compose.yml                # postgres + redis + api + web
├── pnpm-workspace.yaml
├── CLAUDE.md                         # Claude Code memory file
└── DEVELOPMENT.md                    # Local dev setup guide
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm 8+
- PostgreSQL 15 (via Homebrew or Docker)
- Redis 7 (via Homebrew or Docker)

### Local Development

**Recommended: Homebrew (no Docker required)**

```bash
# 1. Install infra dependencies
brew install postgresql@15 redis

# 2. Add postgres to PATH (also add to ~/.zshrc)
export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"

# 3. Start services
brew services start postgresql@15
brew services start redis

# 4. Create database
createdb pulseboard

# 5. Clone and install
git clone https://github.com/yourusername/pulseboard.git
cd pulseboard
pnpm install

# 6. Configure environment
cp .env.example .env
# Edit .env — see Environment Variables section below

# 7. Run migrations
cd apps/api
DATABASE_URL="postgresql://postgres@localhost:5432/pulseboard" \
  npx prisma migrate deploy
cd ../..

# 8. Seed default alert
pnpm --filter @pulseboard/api seed:alert

# 9. Start everything
pnpm dev:local
```

Open:
- **Dashboard**: http://localhost:3000
- **API**: http://localhost:3001
- **Swagger docs**: http://localhost:3001/docs
- **Metrics**: http://localhost:3001/metrics

### Docker

```bash
# Start the full stack
docker compose up --build -d

# Watch logs
docker compose logs -f api

# Stop everything
docker compose down
```

> **Note:** Docker postgres runs on host port `5433` (not `5432`) to avoid conflicts with a local Homebrew postgres. The `DATABASE_URL` in `docker-compose.yml` uses the internal service name `postgres:5432`.

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection string |
| `REDIS_URL` | ✅ | — | Redis connection string |
| `PORT` | ❌ | `3001` | API server port |
| `NODE_ENV` | ❌ | `development` | Environment |
| `ANTHROPIC_API_KEY` | ❌ | — | For real LLM eval (mock used if absent) |
| `SLACK_WEBHOOK_URL` | ❌ | — | Slack incoming webhook for alerts |

**Local dev `.env`:**
```env
DATABASE_URL=postgresql://postgres@localhost:5432/pulseboard
REDIS_URL=redis://localhost:6379
PORT=3001
NODE_ENV=development
ANTHROPIC_API_KEY=        # optional — mock eval used if blank
SLACK_WEBHOOK_URL=        # optional — alerts skipped if blank
```

---

## API Reference

Full interactive docs at `http://localhost:3001/docs`

### `POST /api/v1/traces`
Ingest a new LLM run trace.

**Rate limit:** 20 requests/min per IP

**Request body:**
```json
{
  "model": "claude-sonnet-4-5",
  "status": "success",
  "latencyMs": 342,
  "tokenInput": 150,
  "tokenOutput": 89,
  "costUsd": 0.0023,
  "inputText": "What is the capital of France?",
  "outputText": "Paris."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `model` | string | ✅ | Model identifier |
| `status` | `success` \| `error` | ✅ | Run outcome |
| `latencyMs` | integer | ✅ | Response time in ms |
| `tokenInput` | integer | ✅ | Input token count |
| `tokenOutput` | integer | ✅ | Output token count |
| `costUsd` | float | ✅ | Cost in USD |
| `inputText` | string | ❌ | Prompt text (used for eval) |
| `outputText` | string | ❌ | Response text (used for eval) |

**Response:** `201 Created` with full `Run` object including `id` and `createdAt`.

---

### `GET /api/v1/traces`
Paginated trace history with eval scores.

**Query params:**
| Param | Type | Default | Description |
|---|---|---|---|
| `limit` | integer | `20` | Results per page (max 100) |
| `cursor` | string | — | Cursor from previous page's `nextCursor` |

**Response:**
```json
{
  "data": [...],
  "nextCursor": "cmpohd644...",
  "hasMore": true
}
```

---

### `GET /health`
Liveness probe. Returns `200` if the process is running.

### `GET /ready`
Readiness probe. Pings PostgreSQL and Redis. Returns `degraded` if either is unreachable.

### `GET /metrics`
Prometheus metrics endpoint.

### `GET /docs`
Interactive Swagger UI.

---

## WebSocket Protocol

Connect to `ws://localhost:3001`. Messages are JSON with a `type` field.

**New trace ingested:**
```json
{
  "type": "trace",
  "id": "cmpohd644...",
  "model": "claude-sonnet-4-5",
  "status": "success",
  "latencyMs": 342,
  "tokenInput": 150,
  "tokenOutput": 89,
  "costUsd": 0.0023,
  "createdAt": "2026-05-27T21:01:41.010Z"
}
```

**Eval score ready** (arrives 1-2s after trace):
```json
{
  "type": "eval_score",
  "runId": "cmpohd644...",
  "score": 0.85,
  "reasoning": "Response appears relevant and concise",
  "judgeModel": "mock"
}
```

The frontend matches `eval_score` messages to existing table rows by `runId` and updates the score cell in-place — no new row added.

---

## Eval Pipeline

Every trace is automatically scored by the eval worker:

```
Redis "traces:new"  →  eval-worker.ts  →  eval.ts  →  EvalScore (postgres)
                                               ↓
                                         alerts.ts → Slack webhook
                                               ↓
                                         broadcastEvalScore() → WebSocket → Browser
```

### Mock evaluator (default — no API key needed)

| Condition | Score | Reasoning |
|---|---|---|
| `status === "error"` | `0.2` | Run failed |
| `latencyMs > 1000` | `0.4` | High latency detected |
| `inputText` + `outputText` present | `0.85` | Response appears relevant and concise |
| No input/output data | `0.5` | Insufficient data for evaluation |

### Real Anthropic evaluator

To enable real LLM-as-judge scoring:

1. Add `ANTHROPIC_API_KEY` to `.env`
2. In `apps/api/src/lib/eval.ts`, swap one line:
   ```typescript
   // Change this:
   const result = mockEval(run);
   // To this:
   const result = await realEval(run); // uses claude-haiku-4-5-20251001
   ```

Cost: ~$0.0001 per eval with Haiku. 10,000 evals ≈ $1.00.

---

## Alerting

Alerts are stored in the `Alert` table and checked after every eval.

**Seed a default alert:**
```bash
pnpm --filter @pulseboard/api seed:alert
```

This inserts: `name="Low Eval Score"`, `metric="eval_score"`, `threshold=0.7`.

**How it works:**
1. Eval worker scores a trace
2. `alerts.ts` queries all active alerts for `metric="eval_score"`
3. For each alert where `score < threshold`, POSTs to `webhookUrl`
4. Failures are caught and logged — alerts never crash the pipeline

**Slack message format:**
```
🚨 PulseBoard Alert: Eval score dropped
Alert: Low Eval Score
Score: 0.2 (threshold: 0.7)
Reasoning: Run failed
Run ID: cmpohd644...
```

---

## Monitoring

### Prometheus metrics

Available at `GET /metrics`:

| Metric | Type | Labels | Description |
|---|---|---|---|
| `http_requests_total` | Counter | `method`, `route`, `status_code` | Total HTTP requests |
| `http_request_duration_ms` | Histogram | `method`, `route` | Request latency distribution |
| `websocket_connections_active` | Gauge | — | Live WebSocket connections |
| `traces_ingested_total` | Counter | — | Total traces received |
| `eval_scores_total` | Counter | `score_bucket` (high/medium/low) | Eval score distribution |

### Grafana dashboard

Point Grafana at your Prometheus instance and import the metrics above. Recommended panels:
- p50/p95/p99 latency for `POST /api/v1/traces`
- WebSocket connection count over time
- Eval score distribution (high/medium/low buckets)
- Traces ingested per minute

---

## Database Schema

```prisma
model Run {
  id          String     @id @default(cuid())
  model       String
  status      String                           // "success" | "error"
  latencyMs   Int
  tokenInput  Int
  tokenOutput Int
  costUsd     Float
  inputText   String?
  outputText  String?
  createdAt   DateTime   @default(now())
  evalScore   EvalScore?
}

model EvalScore {
  id         String   @id @default(cuid())
  runId      String   @unique
  run        Run      @relation(fields: [runId], references: [id])
  score      Float                             // 0.0 to 1.0
  reasoning  String
  judgeModel String                            // "mock" | "claude-haiku-4-5-20251001"
  createdAt  DateTime @default(now())
}

model Alert {
  id          String   @id @default(cuid())
  name        String
  metric      String                           // "eval_score" | "latency_ms" | "cost_usd"
  threshold   Float
  webhookUrl  String
  active      Boolean  @default(true)
  createdAt   DateTime @default(now())
}
```

---

## Testing

```bash
# Run all tests
pnpm --filter @pulseboard/api test

# With coverage report
pnpm --filter @pulseboard/api test:coverage
```

**Test suites:**

`eval.test.ts` — unit tests for all mock eval branches:
- `status=error` → score `0.2`
- `latencyMs > 1000` → score `0.4`
- `inputText + outputText` → score `0.85`
- no data → score `0.5`
- error takes precedence over high latency

`traces.test.ts` — integration tests via Fastify `inject()` (no real HTTP):
- Valid payload → `201`
- Missing `model` → `400`
- Missing `latencyMs` → `400`
- Invalid status enum → `400`
- Optional `inputText`/`outputText` → `201`

**Why `inject()` over real HTTP?**
Fastify's `inject()` simulates HTTP requests in memory — tests run in milliseconds with no port conflicts and no network dependencies. This is the correct pattern for testing Fastify routes.

---

## Kubernetes Deployment

```bash
# Apply all manifests
kubectl apply -f infra/k8s/api/
kubectl apply -f infra/k8s/web/
kubectl apply -f infra/k8s/ingress.yaml

# Check rollout status
kubectl rollout status deployment/pulseboard-api
kubectl rollout status deployment/pulseboard-web

# Check HPA
kubectl get hpa
```

**What's deployed:**

| Resource | Config |
|---|---|
| API Deployment | 2 replicas, 500m CPU / 512Mi memory limit |
| Web Deployment | 2 replicas, 250m CPU / 256Mi memory limit |
| HorizontalPodAutoscaler | 2→10 pods, scales at CPU > 70% |
| nginx Ingress | `/` → web, `/api` → api, `/docs` → api |
| Readiness probe | `GET /ready` — gates traffic until DB+Redis connected |
| Liveness probe | `GET /health` — restarts container if unhealthy |

**Why 2 replicas minimum?**
One pod means any restart takes your service down. Two replicas allow one to restart while the other serves traffic — zero-downtime deployments.

---

## Scripts

| Script | Command | Description |
|---|---|---|
| Start local dev | `pnpm dev:local` | Kill ports, start api + web |
| Kill dev ports | `pnpm kill:dev` | Kill processes on 3000 and 3001 |
| Typecheck all | `pnpm typecheck` | tsc --noEmit across all apps |
| Run tests | `pnpm --filter @pulseboard/api test` | Jest test suite |
| Run migrations | `npx prisma migrate deploy` | Apply pending migrations |
| Seed alert | `pnpm --filter @pulseboard/api seed:alert` | Insert default alert |
| Docker up | `docker compose up --build -d` | Full stack in Docker |
| Docker down | `docker compose down` | Stop all containers |

---

## Roadmap

- [ ] Real Anthropic LLM-as-judge eval (one-line swap)
- [ ] Model filter and time range selector on dashboard
- [ ] Alert management UI (create/edit/delete alerts in browser)
- [ ] Export traces to CSV
- [ ] Grafana dashboard JSON template
- [ ] GitHub Actions deploy to Railway/Render
- [ ] Multi-project support (namespace traces by project)
- [ ] OpenTelemetry trace ingestion (OTLP-compatible endpoint)

---

## License

MIT