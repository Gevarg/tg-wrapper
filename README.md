# Итоги года 2026 для Telegram-каналов и рабочих чатов (`tg-recap`)

Веб-микро-SaaS для генерации визуальных карточек «Итоги года 2026» (1080×1920) по экспорту истории Telegram-канала или рабочего чата (`result.json` из Telegram Desktop).

---

## 1. Архитектура и технологический стек

Проект организован как монорепозиторий (`npm workspaces`):

- **`apps/web` (Frontend — `@tg-recap/web`)**
  - Vite + React 19 + TypeScript (`strict: true`).
  - **Web Worker (`apps/web/src/workers/parser.worker.ts`)**: локально парсит `result.json` объёмом до 100 МБ без блокировки интерфейса, обрабатывает полиморфное поле `text` (`string | Array<string | { type, text, href }>`), суррогатные пары UTF-16 / ZWJ-эмодзи, словарь русских стоп-слов, определяет тип (`channel` / `group_chat`) и при < 20 сообщениях за 2026 год автоматически переключается на весь доступный период.
  - **HTML Canvas 2D**: рисует 5 бесплатных превью-карточек `540×960` в одной из 3 тем («Тёмный неон 2026», «Офисный минимализм», «Новогодний градиент») с вшитым в пиксели полупрозрачным водяным знаком (`VITE_BRAND_DOMAIN`).
  - **Комплаенс-маршруты**: `/`, `/offer` (публичная оферта самозанятого) и `/privacy` (политика обработки ПДн), подвал с реквизитами СМЗ из `VITE_SMZ_*`, отдельный неотмеченный по умолчанию чекбокс согласия на обработку ПДн перед оплатой.

- **`apps/api` (Backend — `@tg-recap/api`)**
  - Node.js 22+/24 + Fastify 5 + TypeScript (`strict: true`) + Zod-валидация на всех границах API.
  - **SQLite (`node:sqlite` `DatabaseSync`)**: встроенный драйвер без нативных C++-зависимостей, режим `WAL`, хранение заказов, промо-токенов `pack5` и готовых `ZIP`/`PDF` как `BLOB`.
  - **Биллинг Robokassa**: генерация ссылок `Index.aspx` (`SHA256`, алфавитная сортировка `Shp_*`, очищенное `Description <= 100` символов), приём `ResultURL` (`POST` и `GET`, `application/x-www-form-urlencoded` и `application/json`) с проверкой подписи строго по **сырой строке `OutSum`** (например, `249.00` в тесте и `249.000000` в бою без преобразования во float), идемпотентностью по `InvId` и ответом `OK{InvId}`.
  - **AI-аналитика через ProxyAPI**: клиент OpenAI-совместимого API (`PROXYAPI_BASE_URL`, `PROXYAPI_MODEL=deepseek-v4.1-flash`) со строгой Zod-схемой и детерминированным локальным fallback-шаблоном при отсутствии ключа или таймауте (12 с).
  - **Рендер HD-пакета**: `satori` + `@resvg/resvg-js` генерируют 7 PNG-карточек ровно `1080×1920` (5 статистических + 2 AI-карточки: «Психопортрет года» и «Номинации и прожарка 2026»), `jszip` собирает ZIP-архив, `pdf-lib` формирует 7-страничный PDF.

---

## 2. Гарантии приватности, локальные ассеты и 152-ФЗ

1. **Сырая переписка не покидает браузер**:
   - Файл `result.json` (до 100 МБ) читается и анализируется исключительно локально в браузере внутри Web Worker.
   - На сервер в `POST /api/orders` и `POST /api/orders/redeem` передаётся только обезличенная агрегированная статистика `StatsPayload` объёмом **менее 50 КБ** (на сервере установлен жёсткий `bodyLimit: 51200` байт).
2. **Локальные шрифты без внешних CDN**:
   - Единые файлы шрифтов с полной поддержкой кириллицы, латиницы, цифр и пунктуации (`Inter-Regular.ttf`, `Inter-SemiBold.ttf`, `Inter-Bold.ttf`) хранятся локально в:
     - `apps/web/src/assets/fonts/`
     - `apps/api/assets/fonts/`
   - В Satori (`loadAdditionalAsset`) отсутствуют любые сетевые запросы за шрифтами или эмодзи (используются встроенные SVG-бейджи).
3. **Соответствие 152-ФЗ и ст. 13.55 КоАП РФ**:
   - Полностью отсутствуют Google Analytics, Google Tag Manager, Google Fonts CDN, Facebook Pixel и иностранный OAuth.
   - Яндекс Метрика подключается опционально и строго при непустом `VITE_YANDEX_METRIKA_ID`.
   - При вводе email на этапе оформления заказа обязательна отметка отдельного, неотмеченного по умолчанию чекбокса согласия на обработку ПДн со ссылкой на `/privacy`.
   - Секреты (`ROBOKASSA_PASSWORD_1`, `ROBOKASSA_PASSWORD_2`, `PROXYAPI_KEY`) никогда не попадают в клиентский бандл `apps/web/dist` (проверяется скриптом `npm run check:secrets`).

---

## 3. Структура репозитория

```text
tg-recap/
├── apps/
│   ├── api/                 # Fastify API, SQLite, Robokassa, ProxyAPI, Satori/Resvg, ZIP/PDF
│   │   ├── assets/fonts/    # Локальные TTF-шрифты для серверного рендера
│   │   └── src/
│   └── web/                 # React SPA, Web Worker парсер, Canvas 2D превью, страницы /offer и /privacy
│       └── src/assets/fonts/
├── deploy/
│   └── nginx.conf           # Конфигурация Nginx для Docker-контейнера (SPA fallback + /api/ прокси)
├── fixtures/                # Эталонные фикстуры channel-sample.json и group-chat-sample.json
├── scripts/
│   ├── check-bundle-secrets.ts
│   ├── generate-fixtures.ts
│   └── harness/             # Скрипты защиты и верификации окружения
├── tests/                   # Unit, Robokassa contract, 152-ФЗ compliance и Playwright E2E тесты
├── Dockerfile               # Multi-stage сборка (builder -> web nginx / api node:24-slim)
├── docker-compose.yml       # Production-стек (api + web + SQLite volume)
├── .env.example             # Шаблон переменных окружения
└── package.json
```

---

## 4. Переменные окружения (`.env.example`)

Скопируйте шаблон в `.env`:

```bash
cp .env.example .env
```

| Переменная | Назначение | Значение по умолчанию |
|---|---|---|
| `PORT` | HTTP-порт Fastify API | `3001` |
| `DATABASE_PATH` | Путь к файлу SQLite (`:memory:` для тестов) | `./data/tg-recap.sqlite` |
| `PUBLIC_WEB_URL` | Публичный URL фронтенда (для CORS/редиректов) | `http://localhost:5173` |
| `ROBOKASSA_MERCHANT_LOGIN` | Идентификатор магазина в Robokassa | `tg_recap_demo` |
| `ROBOKASSA_PASSWORD_1` | Пароль #1 (только на сервере) | `replace_with_password_1` |
| `ROBOKASSA_PASSWORD_2` | Пароль #2 для проверки `ResultURL` (только на сервере) | `replace_with_password_2` |
| `ROBOKASSA_HASH_ALGO` | Алгоритм подписи (`sha256` или `md5`) | `sha256` |
| `ROBOKASSA_IS_TEST` | Тестовый режим Robokassa (`1` — тест, `0` — прод) | `1` |
| `ROBOKASSA_PRICE_RUB` | Цена тарифа `single` (2 знака после запятой) | `249.00` |
| `ROBOKASSA_PACK5_PRICE_RUB` | Цена тарифа `pack5` (1+4 генерации) | `999.00` |
| `PROXYAPI_BASE_URL` | Базовый URL OpenAI-совместимого ProxyAPI | `https://api.proxyapi.ru/openai/v1` |
| `PROXYAPI_KEY` | Ключ ProxyAPI (поддерживается алиас `PROXYAPI_API_KEY`; пусто = fallback-текст) | `""` |
| `PROXYAPI_MODEL` | Идентификатор LLM-модели | `deepseek-v4.1-flash` |
| `TELEGRAM_BOT_TOKEN` | Токен бота от `@BotFather` (пусто = бот отключён) | `""` |
| `TELEGRAM_BOT_MODE` | Режим бота: `polling`, `webhook` или `disabled` | `polling` |
| `TELEGRAM_WEBHOOK_SECRET` | Секретный заголовок `x-telegram-bot-api-secret-token` для режима `webhook` | `""` |
| `VITE_API_BASE_URL` | Базовый URL API для фронтенда (в Docker/prod за Nginx задайте `""`) | `http://localhost:3001` |
| `VITE_BRAND_DOMAIN` | Домен бренда на водяном знаке превью и в документах | `tg-wrapped-2026.online` |
| `VITE_SMZ_FULL_NAME` | ФИО самозанятого для подвала и оферты | `Геворгян Артур Арамович` |
| `VITE_SMZ_INN` | ИНН самозанятого (12 цифр) | `463243548883` |
| `VITE_SMZ_EMAIL` | Контактный email для подвала и оферты | `support@tg-wrapped-2026.online` |
| `VITE_SMZ_PHONE` | Контактный телефон для подвала и оферты | `+7 999 608-95-31` |
| `VITE_YANDEX_METRIKA_ID` | ID счётчика Яндекс Метрики (пусто = полностью отключена) | `""` |

> **Важно**: переменные `VITE_*` вшиваются в статический JS-бандл на этапе `npm run build` (и на этапе сборки Docker-образа `web`). Никогда не записывайте пароли Robokassa или `PROXYAPI_KEY` в переменные с префиксом `VITE_`.

---

## 5. Локальная разработка

### Требования
- **Node.js** `>= 22.15.0` (рекомендуется **Node.js 24 LTS**, встроенный `node:sqlite`)
- **npm** `>= 10`

### Запуск

```bash
# 1. Установка зависимостей всех workspace-пакетов
npm install

# 2. Создание локального .env
cp .env.example .env

# 3. (Опционально) Перегенерация эталонных фикстур в fixtures/
npm run generate:fixtures

# 4. Запуск API (:3001) и Web (:5173) в режиме разработки
npm run dev
```

После запуска откройте `http://localhost:5173`. Для тестирования AI-генерации без реального ключа оставьте `PROXYAPI_KEY=` пустым — бэкенд автоматически использует детерминированный fallback-шаблон.

---

## 6. Полная проверка и автотесты (`npm run verify:all`)

Единая команда проверяет весь проект без мокирования тестируемых модулей:

```bash
npm run verify:all
```

Она последовательно выполняет:
1. `npm run typecheck` — строгая проверка TypeScript для `apps/api`, `apps/web`, Web Worker (`tsconfig.worker.json`) и `tests/`.
2. `npm run lint` — ESLint по `apps/`, `tests/`, `scripts/` (запрет `any`, `eval`, `new Function`).
3. `npm run build` — production-сборка `@tg-recap/api` и `@tg-recap/web`.
4. `npm run check:secrets` — сканирование `apps/web/dist` на отсутствие утечек ключей/паролей.
5. `npm run test:unit` (`tests/parser.unit.spec.ts`) — проверка парсера на фикстурах, стоп-словах, суррогатных парах эмодзи, обрезке ников > 60 символов, фолбэке периода и stress-тесте на 50 000 сообщений (< 3 с).
6. `npm run test:robokassa` (`tests/robokassa.contract.spec.ts`) — проверка генерации URL оплаты и реального HTTP-вебхука Fastify (`249.00` и `249.000000`, `403` на битую подпись, идемпотентность `InvId`, ответ `OK{InvId}`).
7. `npm run test:bot` (`tests/telegram-bot.contract.spec.ts`) — проверка Telegram-бота (`/start`, `/price`, загрузка `result.json` в памяти, создание заказа, автодоставка ZIP + PDF после вебхука Robokassa, проверка `/promo`).
8. `npm run test:compliance` (`tests/rf-compliance.spec.ts`) — Playwright-обход `/`, `/offer`, `/privacy`: 0 запросов к запрещённым зарубежным трекерам/CDN/OAuth, реквизиты СМЗ и ссылки в подвале, неотмеченный чекбокс `pdn-consent`.
9. `npm run test:e2e` (`tests/visual-cards.e2e.spec.ts`) — полный сквозной сценарий в реальном Chromium с реальным API: загрузка `group-chat-sample.json` через Web Worker, рендер 5 превью-канвасов, блокировка скачивания превью, проверка переливной вотермарки, блокировка скачивания HD-архива до оплаты (`402`), оплата через вебхук Robokassa, проверка 7 PNG `1080×1920`, валидация PDF, создание и активация промо-токена `pack5`.

### Готовая сборка для загрузки на хостинг (`npm run build:release`)

```bash
npm run build:release
```

Команда собирает фронтенд, API и проверяет отсутствие секретов в бандле, после чего создаёт папку `release/tg-wrapped-2026-hosting/` и архив `release/tg-wrapped-2026-hosting.zip` (`public/`, `api/`, `deploy/nginx-site.conf`, `deploy/tg-wrapped-api.service`, `deploy/.env.production.example`, `DEPLOY.txt`).

> Если Playwright браузеры ещё не установлены на машине, выполните один раз: `npx playwright install chromium`.

---

## 7. Деплой на РФ VPS (Ubuntu 22.04 / 24.04)

Подготовьте сервер с белым IPv4 и направьте A-запись домена (например, `tg-wrapped-2026.online` и `www.tg-wrapped-2026.online`) на IP сервера. Откройте порты `22`, `80`, `443`:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Ниже приведены два поддерживаемых способа деплоя: через **Docker Compose** (рекомендуется) и через **systemd**.

---

### Вариант A: Docker / Docker Compose + Host Nginx + Let's Encrypt SSL

`Dockerfile` собирает в multi-stage образе оба пакета (`@tg-recap/api` на `node:24-slim` со встроенным `node:sqlite` и локальными шрифтами в `apps/api/assets/fonts/`, и `@tg-recap/web` в `nginx:1.27-alpine` с конфигом `deploy/nginx.conf`).

В `docker-compose.yml` внутренний Nginx слушает `127.0.0.1:8080`, а внешний Nginx на хосте отвечает за HTTPS (Let's Encrypt) и проксирует трафик в контейнер.

#### Шаг 1. Установка Docker, Nginx и Certbot на VPS

```bash
sudo apt update && sudo apt install -y ca-certificates curl gnupg nginx certbot python3-certbot-nginx

# Установка Docker + Docker Compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker
```

#### Шаг 2. Клонирование и настройка `.env`

```bash
sudo mkdir -p /opt/tg-recap && sudo chown "$USER":"$USER" /opt/tg-recap
git clone <URL_ВАШЕГО_РЕПОЗИТОРИЯ> /opt/tg-recap
cd /opt/tg-recap

cp .env.example .env
nano .env
```

Проверьте ключевые production-значения в `.env`:

```dotenv
PORT=3001
DATABASE_PATH=/app/data/tg-recap.sqlite
PUBLIC_WEB_URL=https://tg-wrapped-2026.online

ROBOKASSA_MERCHANT_LOGIN=ваш_логин_robokassa
ROBOKASSA_PASSWORD_1=ваш_боевой_пароль_1
ROBOKASSA_PASSWORD_2=ваш_боевой_пароль_2
ROBOKASSA_HASH_ALGO=sha256
ROBOKASSA_IS_TEST=0
ROBOKASSA_PRICE_RUB=249.00
ROBOKASSA_PACK5_PRICE_RUB=999.00

PROXYAPI_BASE_URL=https://api.proxyapi.ru/openai/v1
PROXYAPI_KEY=sk-ваш_ключ_proxyapi
PROXYAPI_MODEL=deepseek-v4.1-flash

# Пустая строка — запросы с фронтенда пойдут на тот же домен (/api/*)
VITE_API_BASE_URL=
VITE_BRAND_DOMAIN=tg-wrapped-2026.online
VITE_SMZ_FULL_NAME=Геворгян Артур Арамович
VITE_SMZ_INN=463243548883
VITE_SMZ_EMAIL=support@tg-wrapped-2026.online
VITE_SMZ_PHONE=+7 999 608-95-31
VITE_YANDEX_METRIKA_ID=
```

#### Шаг 3. Сборка и запуск контейнеров

```bash
cd /opt/tg-recap
docker compose up -d --build
docker compose ps
```

Убедитесь, что оба сервиса (`api` и `web`) в статусе `Up (healthy)`:

```bash
curl -fsS http://127.0.0.1:8080/api/health
# {"status":"ok","service":"tg-recap-api"}
```

#### Шаг 4. Персистентность и резервное копирование SQLite

База данных `/app/data/tg-recap.sqlite` хранится в именованном Docker-томе `tg_recap_data` и сохраняется при пересборке и обновлении контейнеров.

Резервная копия базы без остановки сервиса (безопасно для SQLite WAL):

```bash
mkdir -p /opt/backups
docker compose exec -T api node -e "
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync('/app/data/tg-recap.sqlite');
  db.exec(\"VACUUM INTO '/app/data/backup.sqlite'\");
"
docker cp "$(docker compose ps -q api)":/app/data/backup.sqlite "/opt/backups/tg-recap-$(date +%F).sqlite"
```

#### Шаг 5. Настройка внешнего Nginx и SSL (Let's Encrypt)

Контейнер `web` уже содержит `deploy/nginx.conf` с SPA fallback (`try_files $uri $uri/ /index.html;` для `/offer` и `/privacy`) и проксированием `/api/` на `api:3001`. На хосте настройте терминацию TLS:

```bash
sudo tee /etc/nginx/sites-available/tg-recap <<'EOF'
server {
    listen 80;
    server_name tg-wrapped-2026.online www.tg-wrapped-2026.online;

    client_max_body_size 256k;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
EOF

sudo ln -s /etc/nginx/sites-available/tg-recap /etc/nginx/sites-enabled/tg-recap
sudo nginx -t && sudo systemctl reload nginx

# Выпуск SSL-сертификата Let's Encrypt и автоматический редирект HTTP -> HTTPS
sudo certbot --nginx -d tg-wrapped-2026.online -d www.tg-wrapped-2026.online --agree-tos -m support@tg-wrapped-2026.online --redirect
```

Проверка автообновления сертификатов:

```bash
sudo certbot renew --dry-run
```

---

### Вариант B: Systemd + Nginx + Let's Encrypt SSL (без Docker)

#### Шаг 1. Установка Node.js 24 LTS, Nginx и Certbot

```bash
sudo apt update && sudo apt install -y curl gnupg nginx certbot python3-certbot-nginx

curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # v24.x.x
```

#### Шаг 2. Пользователь, директория данных, `.env` и сборка

```bash
sudo useradd --system --shell /usr/sbin/nologin --home-dir /opt/tg-recap tgrecap || true
sudo mkdir -p /opt/tg-recap /var/lib/tg-recap
sudo chown -R "$USER":"$USER" /opt/tg-recap

git clone <URL_ВАШЕГО_РЕПОЗИТОРИЯ> /opt/tg-recap
cd /opt/tg-recap
cp .env.example .env
```

В `/opt/tg-recap/.env` укажите абсолютный путь к SQLite:

```dotenv
PORT=3001
DATABASE_PATH=/var/lib/tg-recap/tg-recap.sqlite
PUBLIC_WEB_URL=https://tg-wrapped-2026.online
VITE_API_BASE_URL=
VITE_BRAND_DOMAIN=tg-wrapped-2026.online
VITE_SMZ_FULL_NAME=Геворгян Артур Арамович
VITE_SMZ_INN=463243548883
VITE_SMZ_EMAIL=support@tg-wrapped-2026.online
VITE_SMZ_PHONE=+7 999 608-95-31
VITE_YANDEX_METRIKA_ID=
# + боевые ключи ROBOKASSA_* и PROXYAPI_KEY
```

Соберите проект с загрузкой переменных `.env` (чтобы `VITE_*` попали в `apps/web/dist`):

```bash
cd /opt/tg-recap
npm ci
set -a; source .env; set +a
npm run build
npm run check:secrets

sudo chown -R tgrecap:tgrecap /opt/tg-recap /var/lib/tg-recap
sudo chmod 600 /opt/tg-recap/.env
```

#### Шаг 3. Создание systemd-сервиса для Fastify API

```bash
sudo tee /etc/systemd/system/tg-recap-api.service <<'EOF'
[Unit]
Description=TG Recap 2026 API (Fastify + SQLite)
After=network.target

[Service]
Type=simple
User=tgrecap
Group=tgrecap
WorkingDirectory=/opt/tg-recap
EnvironmentFile=/opt/tg-recap/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node /opt/tg-recap/apps/api/dist/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/tg-recap

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now tg-recap-api
sudo systemctl status tg-recap-api
```

Проверка:

```bash
curl -fsS http://127.0.0.1:3001/api/health
```

#### Шаг 4. Конфигурация Nginx (SPA fallback + `/api/` прокси + SSL)

```bash
sudo tee /etc/nginx/sites-available/tg-recap <<'EOF'
server {
    listen 80;
    server_name tg-wrapped-2026.online www.tg-wrapped-2026.online;
    server_tokens off;

    root /opt/tg-recap/apps/web/dist;
    index index.html;

    client_max_body_size 256k;

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # Проксирование API и ResultURL Robokassa в Fastify
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    # SPA fallback для /offer, /privacy и любых клиентских роутов
    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

sudo ln -s /etc/nginx/sites-available/tg-recap /etc/nginx/sites-enabled/tg-recap
sudo nginx -t && sudo systemctl reload nginx

sudo certbot --nginx -d tg-wrapped-2026.online -d www.tg-wrapped-2026.online --agree-tos -m support@tg-wrapped-2026.online --redirect
```

---

## 8. Настройка личного кабинета Robokassa (НПД / Самозанятый)

В настройках магазина в личном кабинете Robokassa укажите:

1. **Алгоритм расчёта хеша**: `SHA256` (должен совпадать с `ROBOKASSA_HASH_ALGO=sha256`).
2. **ResultURL**: `https://tg-wrapped-2026.online/api/robokassa/result`
   - Метод отсылки данных: `POST` или `GET` (поддерживаются оба метода).
   - Сервер проверяет подпись строго по **сырой строке `OutSum`**, поддерживает оба формата (`249.00` в тесте и `249.000000` в бою), обеспечивает идемпотентность по `InvId` и возвращает `OK{InvId}` с HTTP `200`.
3. **SuccessURL**: `https://tg-wrapped-2026.online/payment/success` (метод `GET`).
4. **FailURL**: `https://tg-wrapped-2026.online/payment/fail` (метод `GET`).
5. **Фискализация для самозанятых (Робочеки)**:
   - Включите передачу чеков в приложении «Мой налог» в кабинете Robokassa.
   - Поле `Description` в платёжной ссылке автоматически очищается от спецсимволов и ограничивается 100 символами.
   - На всех страницах сайта отображаются реквизиты самозанятого (`ФИО`, `ИНН`, `Email`, `Телефон`) и ссылки на `/offer` и `/privacy`, необходимые для прохождения модерации Robokassa.
6. **Переход в боевой режим**:
   - Проведите тестовый платёж при `ROBOKASSA_IS_TEST=1`.
   - После прохождения модерации замените пароли в `.env` на боевые, установите `ROBOKASSA_IS_TEST=0` и перезапустите сервис (`docker compose restart api` или `sudo systemctl restart tg-recap-api`).
