# ==========================================
# Stage 1: Build the React + Vite Client
# ==========================================
FROM node:20-alpine AS client-builder

WORKDIR /app/client

COPY client/package*.json ./
RUN npm ci

COPY client/ ./
RUN npm run build

# ==========================================
# Stage 2: Production Server & Unified Runtime
# ==========================================
FROM node:20-alpine AS runner

RUN apk add --no-cache openssl curl

WORKDIR /app

# Install server production dependencies
COPY server/package*.json ./server/
WORKDIR /app/server
RUN npm ci --omit=dev

# Copy Prisma schema & generate Prisma Client
COPY server/prisma/ ./prisma/
RUN npx prisma generate

# Copy server application source code
COPY server/src/ ./src/

# Copy built frontend assets from stage 1 into client/dist
COPY --from=client-builder /app/client/dist /app/client/dist

# Environment defaults
ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

# Docker healthcheck querying the /health endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:4000/health || exit 1

# Execute Prisma database migrations and start server
CMD ["sh", "-c", "npx prisma migrate deploy && node src/index.js"]

