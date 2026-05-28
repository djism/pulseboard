# PulseBoard — Development Guide

## Option A — Homebrew services (recommended for local dev)

No Docker required. PostgreSQL and Redis run as native Mac services.

### One-time setup

```bash
brew install postgresql@15 redis

# Add postgres to PATH (add this to your ~/.zshrc too)
export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"

# Create the database
createdb pulseboard

# Start services (auto-restart on login)
brew services start postgresql@15
brew services start redis
```

### Run the stack

```bash
pnpm install
cp .env.example .env   # already correct for Homebrew — no edits needed

pnpm dev:local         # starts API (port 3001) + Web (port 3000) in parallel
```

### Useful service commands

```bash
brew services list                  # check status
brew services stop postgresql@15    # stop postgres
brew services stop redis            # stop redis
brew services restart postgresql@15 # restart after a crash
```

### Prisma commands (run from repo root)

```bash
pnpm --filter @pulseboard/api db:migrate    # apply migrations
pnpm --filter @pulseboard/api db:generate   # regenerate Prisma Client
```

---

## Option B — Docker Compose (production-like)

All services (postgres, redis, api, web) run in containers.

```bash
docker compose up --build -d
```

- API: http://localhost:3001
- Web: http://localhost:3000

Docker Compose injects its own `DATABASE_URL` and `REDIS_URL` pointing to
container-internal hostnames, overriding `.env`.

---

## Environment variables

`.env` is read by the API when running locally (Option A). It is **not** used
inside Docker containers — `docker-compose.yml` sets those values directly.

| Variable | Option A (Homebrew) | Option B (Docker) |
|---|---|---|
| `DATABASE_URL` | `postgresql://...@localhost:5432/pulseboard` | `postgresql://...@postgres:5432/pulseboard` |
| `REDIS_URL` | `redis://localhost:6379` | `redis://redis:6379` |

Never commit `.env` — only `.env.example` is tracked in git.
