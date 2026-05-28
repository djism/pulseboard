# PulseBoard

Production-grade real-time AI agent monitoring dashboard.

## Project Purpose

PulseBoard provides live visibility into AI agent runs: status, logs, metrics, and traces — surfaced through a WebSocket-powered dashboard. It is designed to be embedded into any stack that runs AI agents and needs observability.

## Folder Structure

```
pulseboard/
├── apps/
│   ├── api/          # Fastify API server (port 3001)
│   └── web/          # Next.js 14 dashboard (port 3000)
├── docker-compose.yml
├── pnpm-workspace.yaml
├── .env.example
└── CLAUDE.md
```

## Tech Stack

| Layer       | Technology                                      |
|-------------|-------------------------------------------------|
| API         | Node.js 20, Fastify, TypeScript, Pino           |
| Web         | Next.js 14 App Router, TypeScript, Tailwind CSS |
| UI          | shadcn/ui (default theme)                       |
| Database    | PostgreSQL 15                                   |
| Cache/PubSub| Redis 7                                         |
| Container   | Docker Compose                                  |
| Pkg manager | pnpm workspaces                                 |

## Environment Variables

Copy `.env.example` to `.env` and fill in the values:

| Variable       | Description                          | Default                                               |
|----------------|--------------------------------------|-------------------------------------------------------|
| `DATABASE_URL` | PostgreSQL connection string         | `postgresql://postgres:postgres@localhost:5432/pulseboard` |
| `REDIS_URL`    | Redis connection string              | `redis://localhost:6379`                              |
| `PORT`         | API server port                      | `3001`                                                |
| `NODE_ENV`     | Runtime environment                  | `development`                                         |

## How to Run Locally

### Prerequisites

- Node.js >= 20
- pnpm >= 9 (`npm i -g pnpm`)
- Docker + Docker Compose

### Option A — Local dev (hot reload)

```bash
# 1. Start infrastructure only
docker compose up postgres redis -d

# 2. Copy env
cp .env.example .env

# 3. Install deps
pnpm install

# 4. Start all apps in parallel
pnpm dev
```

- API: http://localhost:3001
- Web: http://localhost:3000

### Option B — Full Docker stack

```bash
docker compose up --build
```

### Useful commands

```bash
pnpm build       # build all packages
pnpm typecheck   # tsc --noEmit across all packages
pnpm lint        # eslint across all packages
```

### Health checks

```bash
curl http://localhost:3001/health
curl http://localhost:3001/ready
```

### Local Development — port mapping and environment variables

Docker postgres is published on **host port 5433** (not 5432) to avoid colliding with a local Mac Postgres installation.

| Context | DATABASE_URL | REDIS_URL |
|---|---|---|
| API running on Mac host (`pnpm dev`) | `postgresql://...@localhost:5433/pulseboard` | `redis://localhost:6379` |
| API running inside Docker container | `postgresql://...@postgres:5432/pulseboard` | `redis://redis:6379` |

- The `.env` file (gitignored) is read by the API when running locally — always use `localhost:5433`.
- `docker-compose.yml` injects the container-internal URLs directly as environment variables, overriding whatever is in `.env`.
- **Never commit `.env`** — only `.env.example` is tracked in git.

### Prisma / database commands

Run from the `apps/api` directory (or use the workspace filter):

```bash
# Create and apply a new migration
pnpm --filter @pulseboard/api db:migrate

# Regenerate Prisma Client after schema changes
pnpm --filter @pulseboard/api db:generate
```

## Database Schema

Three models live in [apps/api/prisma/schema.prisma](apps/api/prisma/schema.prisma).

### `Run`
One record per AI agent invocation.

| Field         | Type      | Notes                              |
|---------------|-----------|------------------------------------|
| `id`          | String    | CUID, primary key                  |
| `model`       | String    | e.g. `"claude-sonnet-4-5"`         |
| `status`      | String    | `"success"` or `"error"`           |
| `latencyMs`   | Int       | End-to-end response time in ms     |
| `tokenInput`  | Int       | Prompt tokens consumed             |
| `tokenOutput` | Int       | Completion tokens generated        |
| `costUsd`     | Float     | Calculated USD cost                |
| `inputText`   | String?   | Optional raw prompt                |
| `outputText`  | String?   | Optional raw response              |
| `createdAt`   | DateTime  | Auto-set on insert                 |
| `evalScore`   | EvalScore?| Optional 1-1 evaluation result     |

### `EvalScore`
LLM-as-judge evaluation attached to a single `Run`.

| Field        | Type     | Notes                          |
|--------------|----------|--------------------------------|
| `id`         | String   | CUID, primary key              |
| `runId`      | String   | Unique FK → `Run.id`           |
| `score`      | Float    | 0.0 – 1.0                     |
| `reasoning`  | String   | Judge's explanation            |
| `judgeModel` | String   | Model that produced the score  |
| `createdAt`  | DateTime | Auto-set on insert             |

### `Alert`
Threshold-based alert wired to a Slack webhook.

| Field        | Type     | Notes                                          |
|--------------|----------|------------------------------------------------|
| `id`         | String   | CUID, primary key                              |
| `name`       | String   | Human-readable alert name                      |
| `metric`     | String   | `"eval_score"`, `"latency_ms"`, or `"cost_usd"`|
| `threshold`  | Float    | Value that triggers the alert                  |
| `webhookUrl` | String   | Slack incoming webhook URL                     |
| `active`     | Boolean  | Toggle without deleting (default `true`)       |
| `createdAt`  | DateTime | Auto-set on insert                             |

## Redis Channels

| Channel       | Publisher            | Payload                                  |
|---------------|----------------------|------------------------------------------|
| `traces:new`  | `POST /api/v1/traces`| Full `Run` object + `runId` field (JSON) |

Subscribers receive a JSON string. Parse with `JSON.parse(message)`.

## WebSocket Architecture

Real-time trace delivery pipeline:

```
POST /api/v1/traces
  → persist to PostgreSQL
  → redis.publish("traces:new", payload)
      → redis-subscriber (dedicated ioredis connection)
          → broadcastTrace(payload)
              → all connected WebSocket clients (ws:// port 3001)
                  → useTraceSocket hook
                      → React state update → table row
```

**Key files:**

| File | Role |
|------|------|
| `apps/api/src/lib/websocket.ts` | `WebSocketServer` attached to Fastify's HTTP server; maintains `Set<WebSocket>` of live clients; exports `broadcastTrace()` |
| `apps/api/src/lib/redis-subscriber.ts` | Dedicated ioredis connection subscribed to `traces:new`; calls `broadcastTrace()` on each message |
| `apps/web/lib/useTraceSocket.ts` | React hook; connects to `ws://localhost:3001`; auto-reconnects after 3 s on drop |

**Notes:**
- WebSocket shares port 3001 with the HTTP API — no extra port needed.
- The pub/sub subscriber uses a **separate** ioredis instance from the publisher (`redis.ts`). A single connection cannot both publish and subscribe.
- Only clients with `readyState === OPEN` receive broadcasts.

## API Endpoints

All routes are documented at **`GET /docs`** (Swagger UI).

| Method | Path | Description | Rate limit |
|--------|------|-------------|------------|
| `GET` | `/health` | Liveness — returns uptime | global |
| `GET` | `/ready` | Readiness — pings postgres + redis | global |
| `GET` | `/metrics` | Prometheus metrics (text/plain) | global |
| `POST` | `/api/v1/traces` | Ingest a trace | 20 req/min |
| `GET` | `/api/v1/traces` | List traces (cursor pagination) | global |

**Pagination** (`GET /api/v1/traces`):
- `?limit=20` — page size, max 100
- `?cursor=<id>` — CUID of the last item from the previous page
- Response: `{ data: Run[], nextCursor: string | null, hasMore: boolean }`

**Global rate limit:** 100 requests/minute per IP. Exceeding returns `429 { error, retryAfter }`.

## Monitoring

### Prometheus metrics (`GET /metrics`)

| Metric | Type | Labels |
|--------|------|--------|
| `http_requests_total` | Counter | `method`, `route`, `status_code` |
| `http_request_duration_ms` | Histogram | `method`, `route` |
| `websocket_connections_active` | Gauge | — |
| `traces_ingested_total` | Counter | — |
| `eval_scores_total` | Counter | `score_bucket` (high/medium/low) |

### Swagger UI (`GET /docs`)

Interactive API documentation. All routes with request/response schemas are listed. Available at `http://localhost:3001/docs`.

## Infrastructure

Kubernetes manifests live in `infra/k8s/`.

```
infra/k8s/
├── api/
│   ├── deployment.yaml   # 2 replicas, resource limits, liveness/readiness probes
│   ├── service.yaml      # ClusterIP on port 3001
│   ├── hpa.yaml          # Min 2, max 10 replicas; scale at CPU > 70%
│   ├── configmap.yaml    # NODE_ENV, PORT
│   └── secret.yaml       # DATABASE_URL, REDIS_URL, ANTHROPIC_API_KEY (base64)
├── web/
│   ├── deployment.yaml   # 2 replicas, resource limits
│   └── service.yaml      # ClusterIP on port 3000
└── ingress.yaml          # nginx ingress: / → web, /api /docs /metrics → api
```

**Apply all manifests:**
```bash
kubectl apply -f infra/k8s/api/
kubectl apply -f infra/k8s/web/
kubectl apply -f infra/k8s/ingress.yaml
```

**Before deploying**, replace the placeholder base64 values in `secret.yaml`:
```bash
echo -n "your-database-url" | base64
echo -n "your-redis-url" | base64
echo -n "your-anthropic-key" | base64
```

## Testing

Unit tests use Jest + ts-jest. Tests live in `apps/api/src/__tests__/`.

| File | What it tests |
|------|---------------|
| `eval.test.ts` | All 4 branches of the mock evaluator (error/latency/full/empty) |
| `traces.test.ts` | POST /traces validation — missing fields, invalid enum, optional fields, 201 happy path |

**Run tests:**
```bash
# From repo root
pnpm --filter @pulseboard/api test

# With coverage report
pnpm --filter @pulseboard/api test:coverage
```

Coverage threshold: 70% lines/functions/branches/statements across `eval.ts` and `traces.ts`.
