# Gaadi Khata: two-stage image. Stage 1 builds the Next.js standalone server,
# stage 2 runs it as the unprivileged "node" user with SQLite data in a volume.

# ---------- Stage 1: build ----------
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# No python3/make/g++ here on purpose: .npmrc sets ignore-scripts=true, so npm ci
# never compiles anything and better-sqlite3 uses the linux prebuild that ships
# inside its npm package. The check below fails the build early if that binary
# ever stops loading on this base image.

# Install dependencies first so this layer is cached until the lockfile changes.
# .npmrc must be copied before npm ci so ignore-scripts applies.
COPY package.json package-lock.json .npmrc ./
RUN npm ci && node -e "new (require('better-sqlite3'))(':memory:').close()"

COPY . .
RUN npm run build

# ---------- Stage 2: run ----------
FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data \
    NEXT_TELEMETRY_DISABLED=1

# Standalone output = server.js + only the node_modules files Next traced.
# It does not include static assets or public/, so copy those in as well.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

# App files stay root-owned (read-only for the app). Only the data folder and
# Next's cache folder are writable. A new named volume copies /app/data's
# ownership, so SQLite can create its file there.
RUN mkdir -p /app/data /app/.next/cache \
    && chown node:node /app/data /app/.next/cache

USER node
EXPOSE 3000
CMD ["node", "server.js"]
