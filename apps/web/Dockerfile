# Build context must be the monorepo root (set in docker-compose.yml)

# ---- builder ----
FROM node:20-alpine AS builder
WORKDIR /app

RUN npm i -g pnpm

# Copy workspace manifests first — layer cached until any manifest changes
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

# Install the full workspace so pnpm can resolve the dependency graph
RUN pnpm install --frozen-lockfile

# Copy web source
COPY apps/web/ ./apps/web/

# Ensure public/ exists even if empty so the runner COPY never fails
RUN mkdir -p /app/apps/web/public

# Build Next.js → apps/web/.next/
RUN pnpm --filter @pulseboard/web build

# Produce a self-contained deployment dir (resolves pnpm symlinks, prod deps only)
RUN pnpm deploy --filter @pulseboard/web --prod --legacy /deploy

# ---- runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

# Flat node_modules + package.json + config files from pnpm deploy
COPY --from=builder /deploy ./

# .next build output is gitignored so pnpm deploy skips it — copy explicitly
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next ./.next

# Static assets
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./public

USER nextjs
EXPOSE 3000
ENV PORT=3000
CMD ["node_modules/.bin/next", "start"]
