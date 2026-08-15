# ============================================
# Stage 1: Dependencies
# ============================================
FROM node:20-alpine AS deps

WORKDIR /app

# Copy root workspace files
COPY package.json package-lock.json turbo.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/web-dashboard/package.json ./packages/web-dashboard/

# Install dependencies
RUN npm ci --workspace=packages/web-dashboard --workspace=packages/shared --include-workspace-root

# ============================================
# Stage 2: Build
# ============================================
FROM node:20-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /app/packages/web-dashboard/node_modules ./packages/web-dashboard/node_modules

# Copy source files
COPY package.json package-lock.json turbo.json tsconfig.base.json ./
COPY packages/shared/ ./packages/shared/
COPY packages/web-dashboard/ ./packages/web-dashboard/

# Build shared first, then web-dashboard
RUN npm run build --workspace=packages/shared
RUN npm run build --workspace=packages/web-dashboard

# ============================================
# Stage 3: Production
# ============================================
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Copy Next.js standalone output
COPY --from=builder /app/packages/web-dashboard/.next/standalone ./
COPY --from=builder /app/packages/web-dashboard/.next/static ./packages/web-dashboard/.next/static
COPY --from=builder /app/packages/web-dashboard/public ./packages/web-dashboard/public

# Run as non-root user
RUN addgroup -g 1001 -S appgroup && \
    adduser -S appuser -u 1001 -G appgroup
USER appuser

EXPOSE 3001

ENV PORT=3001
ENV HOSTNAME="0.0.0.0"

CMD ["node", "packages/web-dashboard/server.js"]
