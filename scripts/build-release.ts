import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import JSZip from 'jszip';

const ROOT_DIR = process.cwd();
const API_DIR = resolve(ROOT_DIR, 'apps/api');
const WEB_DIR = resolve(ROOT_DIR, 'apps/web');
const RELEASE_ROOT = resolve(ROOT_DIR, 'release');
const STAGE_DIR = resolve(RELEASE_ROOT, 'tg-wrapped-2026-hosting');
const ZIP_PATH = resolve(RELEASE_ROOT, 'tg-wrapped-2026-hosting.zip');

function collectFilesRecursively(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectFilesRecursively(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function buildStandaloneApiPackageJson(): string {
  const raw = JSON.parse(readFileSync(resolve(API_DIR, 'package.json'), 'utf8')) as {
    name?: string;
    version?: string;
    type?: string;
    dependencies?: Record<string, string>;
  };

  const standalone = {
    name: raw.name ?? 'tg-wrapped-2026-api',
    version: raw.version ?? '1.0.0',
    private: true,
    type: raw.type ?? 'module',
    engines: {
      node: '>=22.15.0',
    },
    scripts: {
      start: 'node dist/server.js',
    },
    dependencies: raw.dependencies ?? {},
  };

  return `${JSON.stringify(standalone, null, 2)}\n`;
}

const NGINX_SITE_CONF = `server {
    listen 80;
    server_name tg-wrapped-2026.online www.tg-wrapped-2026.online;
    server_tokens off;

    root /var/www/tg-wrapped-2026/public;
    index index.html;

    client_max_body_size 1m;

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

    location = /llms.txt {
        default_type text/plain;
        charset utf-8;
        add_header Cache-Control "public, max-age=3600";
        try_files $uri =404;
    }

    location = /robots.txt {
        add_header Cache-Control "public, max-age=3600";
        try_files $uri =404;
    }

    location = /sitemap.xml {
        add_header Cache-Control "public, max-age=3600";
        try_files $uri =404;
    }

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

    location / {
        try_files $uri $uri/ /index.html;
    }
}
`;

const SYSTEMD_SERVICE = `[Unit]
Description=TG Wrapped 2026 API + Telegram Bot
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/var/www/tg-wrapped-2026/api
EnvironmentFile=/var/www/tg-wrapped-2026/api/.env
ExecStart=/usr/bin/node /var/www/tg-wrapped-2026/api/dist/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;

const PROD_ENV_TEMPLATE = `# Скопируйте в /var/www/tg-wrapped-2026/api/.env и заполните секретные ключи
NODE_ENV=production
PORT=3001
DATABASE_PATH=/var/www/tg-wrapped-2026/data/tg-recap.sqlite
PUBLIC_WEB_URL=https://tg-wrapped-2026.online

# Robokassa
ROBOKASSA_MERCHANT_LOGIN=ваш_логин_robokassa
ROBOKASSA_PASSWORD_1=ваш_боевой_пароль_1
ROBOKASSA_PASSWORD_2=ваш_боевой_пароль_2
ROBOKASSA_HASH_ALGO=sha256
ROBOKASSA_IS_TEST=0
ROBOKASSA_PRICE_RUB=249.00
ROBOKASSA_PACK5_PRICE_RUB=999.00

# ProxyAPI (LLM для AI-психопортрета; пусто = локальный шаблон)
PROXYAPI_BASE_URL=https://api.proxyapi.ru/openai/v1
PROXYAPI_KEY=
PROXYAPI_MODEL=deepseek-v4.1-flash

# Telegram Bot
TELEGRAM_BOT_TOKEN=ваш_токен_бота_из_BotFather
TELEGRAM_BOT_MODE=polling
TELEGRAM_WEBHOOK_SECRET=
`;

const DEPLOY_GUIDE = `Сборка для хостинга: Итоги 2026 года в Telegram (tg-wrapped-2026.online)
==========================================================================

Содержимое архива:
- public/                       Готовая production-статика фронтенда (HTML/CSS/JS/локальные шрифты)
- api/dist/, api/assets/,       Скомпилированный Node.js 22+/24 сервер (Fastify + SQLite + Satori/Resvg + TG-бот)
  api/package.json
- deploy/nginx-site.conf        Конфиг Nginx для public/ и проксирования /api/
- deploy/tg-wrapped-api.service Systemd-юнит для автозапуска API и TG-бота
- deploy/.env.production.example Шаблон секретов (заполняется только на сервере!)

Быстрый деплой на РФ VPS (Ubuntu 22.04 / 24.04 + Node.js >= 22.15):
1. Распакуйте архив в /var/www/tg-wrapped-2026:
   mkdir -p /var/www/tg-wrapped-2026/data
   unzip tg-wrapped-2026-hosting.zip -d /var/www/tg-wrapped-2026

2. Установите production-зависимости API:
   cd /var/www/tg-wrapped-2026/api
   npm install --omit=dev

3. Создайте рабочий .env (секреты не входят в сборку!):
   cp ../deploy/.env.production.example .env
   nano .env

4. Запустите API + бота через systemd:
   sudo chown -R www-data:www-data /var/www/tg-wrapped-2026
   sudo cp ../deploy/tg-wrapped-api.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now tg-wrapped-api

5. Подключите Nginx и SSL:
   sudo cp ../deploy/nginx-site.conf /etc/nginx/sites-available/tg-wrapped-2026
   sudo ln -s /etc/nginx/sites-available/tg-wrapped-2026 /etc/nginx/sites-enabled/tg-wrapped-2026
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d tg-wrapped-2026.online -d www.tg-wrapped-2026.online --redirect

Примечание: Если нужен только статический веб-хостинг (без оплаты и серверной генерации),
загрузите папку public/ на любой статический хостинг. Для работы Robokassa, AI-психопортрета,
ZIP/PDF 1080x1920 и Telegram-бота требуется Node.js >= 22.15 (запуск api/dist/server.js).
`;

async function main(): Promise<void> {
  const tscBin = resolve(ROOT_DIR, 'node_modules/typescript/bin/tsc');
  const viteBin = resolve(ROOT_DIR, 'node_modules/vite/bin/vite.js');
  const tsxBin = resolve(ROOT_DIR, 'node_modules/tsx/dist/cli.mjs');

  console.log('[build:release] Building @tg-recap/api...');
  execFileSync(process.execPath, [tscBin, '-p', resolve(API_DIR, 'tsconfig.json')], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  console.log('[build:release] Building @tg-recap/web (production same-origin bundle)...');
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: WEB_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_API_BASE_URL: '',
      VITE_BRAND_DOMAIN: 'tg-wrapped-2026.online',
      VITE_SMZ_FULL_NAME: 'Геворгян Артур Арамович',
      VITE_SMZ_INN: '463243548883',
      VITE_SMZ_OGRN: '',
      VITE_SMZ_EMAIL: 'support@tg-wrapped-2026.online',
      VITE_SMZ_PHONE: '+7 999 608-95-31',
      VITE_YANDEX_METRIKA_ID: '',
    },
  });

  console.log('[build:release] Scanning web bundle for secret leaks...');
  execFileSync(process.execPath, [tsxBin, resolve(ROOT_DIR, 'scripts/check-bundle-secrets.ts')], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  if (existsSync(STAGE_DIR)) {
    rmSync(STAGE_DIR, { recursive: true, force: true });
  }
  mkdirSync(resolve(STAGE_DIR, 'public'), { recursive: true });
  mkdirSync(resolve(STAGE_DIR, 'api/dist'), { recursive: true });
  mkdirSync(resolve(STAGE_DIR, 'api/assets'), { recursive: true });
  mkdirSync(resolve(STAGE_DIR, 'deploy'), { recursive: true });

  cpSync(resolve(WEB_DIR, 'dist'), resolve(STAGE_DIR, 'public'), { recursive: true });
  cpSync(resolve(API_DIR, 'dist'), resolve(STAGE_DIR, 'api/dist'), { recursive: true });
  cpSync(resolve(API_DIR, 'assets'), resolve(STAGE_DIR, 'api/assets'), { recursive: true });

  writeFileSync(resolve(STAGE_DIR, 'api/package.json'), buildStandaloneApiPackageJson(), 'utf8');
  writeFileSync(resolve(STAGE_DIR, 'deploy/nginx-site.conf'), NGINX_SITE_CONF, 'utf8');
  writeFileSync(resolve(STAGE_DIR, 'deploy/tg-wrapped-api.service'), SYSTEMD_SERVICE, 'utf8');
  writeFileSync(resolve(STAGE_DIR, 'deploy/.env.production.example'), PROD_ENV_TEMPLATE, 'utf8');
  writeFileSync(resolve(STAGE_DIR, 'DEPLOY.txt'), DEPLOY_GUIDE, 'utf8');

  const files = collectFilesRecursively(STAGE_DIR);
  const zip = new JSZip();
  for (const filePath of files) {
    const relPath = relative(STAGE_DIR, filePath).replace(/\\/g, '/');
    zip.file(relPath, readFileSync(filePath));
  }

  const archive = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  writeFileSync(ZIP_PATH, archive);

  const kb = (archive.byteLength / 1024).toFixed(1);
  console.log(
    `[build:release] OK — staged ${files.length} files in ${STAGE_DIR} and wrote ${ZIP_PATH} (${kb} KB).`,
  );
}

main().catch((err) => {
  console.error('[build:release] FAILED:', err);
  process.exit(1);
});
