# Multi-stage production Dockerfile for Neural Network Engineering Academy Web + API
FROM node:22-slim AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts index.html metadata.json ./
COPY src ./src
COPY server.ts ./
COPY drizzle.config.ts ./
RUN npm run build

FROM node:22-slim AS runtime

ENV NODE_ENV=production \
    APP_ENV=production \
    PORT=3000

RUN apt-get update && apt-get install -y --no-install-recommends python3 curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 nna_app \
    && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin nna_app \
    && mkdir -p /app/.nna-object-store \
    && chown -R 10001:10001 /app

WORKDIR /app
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/metadata.json ./metadata.json

USER 10001:10001
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/health/live || exit 1

CMD ["npx", "tsx", "server.ts"]
