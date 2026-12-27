# Stage 1 — Build the Vite web app
FROM node:26-alpine AS builder
WORKDIR /build
RUN npm install -g pnpm@12.11.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY web/package.json web/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile
COPY web/ web/
COPY server/src/contract.ts server/src/contract.ts
RUN pnpm --filter dante-web build

# Stage 2 — Node server (runs the TypeScript sources directly)
FROM node:26-alpine
WORKDIR /app
RUN npm install -g pnpm@12.11.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY web/package.json web/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile --prod --filter dante-server \
  && npm uninstall -g pnpm
COPY server/src/ server/src/
COPY --from=builder /build/web/dist ./dist

RUN mkdir data && chown node:node data
VOLUME /app/data

# Paths inside the image. PORT (default 3000) and the model settings come from
# the environment at runtime.
ENV DANTE_STATIC_DIR=/app/dist \
  DANTE_DB_PATH=/app/data/dante.db
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1
USER node
CMD ["node", "server/src/index.ts"]
