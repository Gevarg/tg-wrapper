# syntax=docker/dockerfile:1

FROM node:24-slim AS builder

WORKDIR /app

# Копируем манифесты монорепозитория для кэширования npm ci
COPY package.json package-lock.json tsconfig.base.json tsconfig.json ./
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/tsconfig.worker.json ./apps/web/

RUN npm ci

# Копируем исходный код и локальные шрифты (никаких внешних CDN)
COPY apps/api/src ./apps/api/src
COPY apps/api/assets ./apps/api/assets
COPY apps/web/index.html apps/web/vite.config.ts ./apps/web/
COPY apps/web/src ./apps/web/src
COPY apps/web/public ./apps/web/public

# Compile-time переменные для фронтенд-бандла Vite (только публичные поля, без секретов)
ARG VITE_API_BASE_URL=""
ARG VITE_BRAND_DOMAIN="tg-wrapped-2026.online"
ARG VITE_SMZ_FULL_NAME="Геворгян Артур Арамович"
ARG VITE_SMZ_INN="463243548883"
ARG VITE_SMZ_EMAIL="support@tg-wrapped-2026.online"
ARG VITE_SMZ_PHONE="+7 999 608-95-31"
ARG VITE_YANDEX_METRIKA_ID=""

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_BRAND_DOMAIN=$VITE_BRAND_DOMAIN \
    VITE_SMZ_FULL_NAME=$VITE_SMZ_FULL_NAME \
    VITE_SMZ_INN=$VITE_SMZ_INN \
    VITE_SMZ_EMAIL=$VITE_SMZ_EMAIL \
    VITE_SMZ_PHONE=$VITE_SMZ_PHONE \
    VITE_YANDEX_METRIKA_ID=$VITE_YANDEX_METRIKA_ID

RUN npm run build

# --- Stage 2: Nginx для статики фронтенда и проксирования /api/ ---
FROM nginx:1.27-alpine AS web

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

# --- Stage 3 (default): Production API (Fastify + node:sqlite + Satori/Resvg) ---
FROM node:24-slim AS api

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3001 \
    DATABASE_PATH=/app/data/tg-recap.sqlite

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci --omit=dev --workspace=@tg-recap/api --include-workspace-root \
    && npm cache clean --force

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/assets ./apps/api/assets

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

EXPOSE 3001

CMD ["node", "apps/api/dist/server.js"]
