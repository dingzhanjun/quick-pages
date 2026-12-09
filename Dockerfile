# Production images.
# Targets: `app` (default: apps/web, the Next.js app + background jobs), `migrate` (applies database
# migrations, then exits) and `landing` (apps/landing, the intro page at levrapage.com).
# No secrets are needed at build time; they're provided as environment variables at runtime.

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/zip/package.json packages/zip/
COPY packages/page-access/package.json packages/page-access/
RUN pnpm install --frozen-lockfile --filter "@quick-page/web..."

FROM deps AS build
COPY . .
RUN pnpm --filter @quick-page/web build

FROM build AS migrate
WORKDIR /repo/apps/web
CMD ["pnpm", "db:migrate"]

FROM base AS landing-build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/landing/package.json apps/landing/
RUN pnpm install --frozen-lockfile --filter "@quick-page/landing..."
COPY apps/landing apps/landing
RUN pnpm --filter @quick-page/landing build

FROM node:22-alpine AS landing
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=landing-build --chown=app:app /repo/apps/landing/.next/standalone ./
COPY --from=landing-build --chown=app:app /repo/apps/landing/.next/static ./apps/landing/.next/static
COPY --from=landing-build --chown=app:app /repo/apps/landing/public ./apps/landing/public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/landing/server.js"]

# Listed last so it stays the default target.
FROM node:22-alpine AS app
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 UPLOAD_DIR=/data/uploads
RUN addgroup -S app && adduser -S app -G app && mkdir -p /data/uploads && chown app:app /data/uploads
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
