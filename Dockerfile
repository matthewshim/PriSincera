# ── Stage 1: Build frontend ──
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --production=false
COPY . .
ARG VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY}
RUN npm run build

# ── Stage 2: Production server ──
FROM node:20-alpine
WORKDIR /app

# Copy built frontend assets
COPY --from=builder /app/dist ./dist

# Copy server, admin API, and pipeline modules
COPY server.mjs ./
COPY admin-api.mjs admin-authz.mjs user-data.mjs ./
COPY study-api.mjs ./
COPY pacenote-api.mjs diary-decisions-api.mjs ./
COPY waymark-api.mjs ./
COPY waymark-nudge.mjs ./
COPY worklog-api.mjs ./
COPY opmodel-api.mjs opmodel-store.mjs ./
COPY token-usage-api.mjs token-usage-store.mjs session-reset-api.mjs ./
COPY reports-api.mjs report-store.mjs ./
COPY pipeline/ ./pipeline/
COPY src/data/ ./src/data/
COPY public/content/ ./public/content/
COPY package*.json ./
RUN npm ci --omit=dev && npm ci --prefix pipeline --omit=dev && npm cache clean --force

# Run as non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S prisincera -u 1001 -G nodejs
USER prisincera

# Cloud Run provides PORT env var (default 8080)
EXPOSE 8080
CMD ["node", "server.mjs"]
