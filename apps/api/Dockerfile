# Build context must be the monorepo root (set in docker-compose.yml)

# ---- builder ----
FROM node:20-alpine AS builder
WORKDIR /app

# OpenSSL is required so Prisma can detect the platform and download the
# correct linux-musl query-engine binary during `prisma generate`.
RUN apk add --no-cache openssl

RUN npm i -g pnpm

# Copy workspace manifests first — this layer is cached until any manifest changes
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

# Install the full workspace so pnpm can resolve the dependency graph
RUN pnpm install --frozen-lockfile

# Copy API source (after install so the layer above stays cached)
COPY apps/api/ ./apps/api/

# Generate Prisma Client for the current platform (linux-musl-openssl-3.0.x)
RUN pnpm --filter @pulseboard/api exec prisma generate

# Compile TypeScript → dist/
RUN pnpm --filter @pulseboard/api build

# Produce a self-contained deployment dir: resolves all pnpm symlinks,
# installs only production deps. dist/ is in gitignore so copy it separately below.
RUN pnpm deploy --filter @pulseboard/api --prod --legacy /deploy

# pnpm deploy copies @prisma/client from the content-addressable store — that is the
# ungenerated stub. We need two things from the builder's generated virtual-store entry:
#
#   1. @prisma/client/   — the wrapper package (model types, index.js, default.js …)
#   2. .prisma/client/   — the actual generated runtime; @prisma/client/default.js
#                          resolves it as the bare specifier ".prisma/client" looked
#                          up in the *same* pnpm virtual-store node_modules directory
#
# Both live under the same versioned entry in the builder's .pnpm store; copy them
# into the matching entry inside /deploy's virtual store.
RUN BUILDER_ENTRY=$(find /app/node_modules/.pnpm -maxdepth 1 \
        -type d -name "@prisma+client*" | head -1) && \
    DEPLOY_ENTRY=$(find /deploy/node_modules/.pnpm -maxdepth 1 \
        -type d -name "@prisma+client*" | head -1) && \
    cp -r "$BUILDER_ENTRY/node_modules/@prisma/client/." \
          "$DEPLOY_ENTRY/node_modules/@prisma/client/" && \
    mkdir -p "$DEPLOY_ENTRY/node_modules/.prisma" && \
    cp -r "$BUILDER_ENTRY/node_modules/.prisma/client" \
          "$DEPLOY_ENTRY/node_modules/.prisma/"

# ---- runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# OpenSSL required at runtime by Prisma's linux-musl query-engine binary
RUN apk add --no-cache openssl

# Flat node_modules + package.json from pnpm deploy (no symlinks, no devDeps)
COPY --from=builder /deploy ./

# Compiled JS — copy explicitly because dist/ is gitignored and pnpm deploy skips it
COPY --from=builder /app/apps/api/dist ./dist

EXPOSE 3001
CMD ["node", "dist/index.js"]
