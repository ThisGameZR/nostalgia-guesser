# syntax=docker/dockerfile:1
FROM node:25-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci refuses a lockfile whose optional platform-specific deps (sharp's
# native bindings) weren't resolved on this exact platform+libc; the
# lockfile here was generated on Windows, so this build runs on Alpine/musl.
RUN npm install --no-audit --no-fund

FROM node:25-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Build-time env: only NEXT_PUBLIC_* values get baked into the client bundle;
# everything else (API_URL used server-side, etc.) is read at runtime.
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_AD_PROVIDER
ARG NEXT_PUBLIC_PLAUSIBLE_DOMAIN
RUN npm run build

FROM node:25-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Fixed numeric IDs: the pod securityContext (runAsUser: 10001) must match.
RUN addgroup -S -g 10001 nodejs && adduser -S -u 10001 -G nodejs nextjs

COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

# next/image's optimizer writes resized images here on first request;
# without this, everything above is owned by nextjs but this directory
# doesn't exist yet, and Next creates it lazily as whatever user is
# running -- which, without an explicit mkdir+chown, fails EACCES the
# first time an image loads.
RUN mkdir -p .next/cache/images && chown -R nextjs:nodejs .next/cache

USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
