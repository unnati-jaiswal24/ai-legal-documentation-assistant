FROM node:22-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1 --fetch-timeout=30000
COPY client/ ./
ENV VITE_API_BASE_URL=/api
RUN npm run build

FROM node:22-alpine AS server-builder
RUN apk add --no-cache openssl
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1 --fetch-timeout=30000
COPY server/prisma/ ./prisma/
COPY server/prisma.config.js ./
# Client generation reads config but does not connect to this build-only URL.
RUN DATABASE_URL=postgresql://build:build@localhost/build npm run db:generate
COPY server/src/ ./src/

FROM node:22-alpine AS runner
RUN apk add --no-cache openssl curl
WORKDIR /app/server
COPY --from=server-builder --chown=node:node /app/server /app/server
COPY --from=client-builder --chown=node:node /app/client/dist /app/client/dist
ARG RELEASE_COMMIT
ENV RELEASE_COMMIT=$RELEASE_COMMIT
ENV NODE_ENV=production
ENV PORT=4000
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD curl -fsS http://localhost:4000/health || exit 1
# Migrations are an explicit release step, never competing on every replica start.
CMD ["node","src/index.js"]
