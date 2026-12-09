import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { createTelegramBotService } from './bot/telegramBot.js';
import { loadEnv, type EnvConfig } from './config/env.js';
import { OrdersRepository } from './db/ordersRepo.js';
import { openDatabase } from './db/sqlite.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerOrdersRoutes } from './routes/orders.js';
import { registerRobokassaRoutes } from './routes/robokassa.js';
import { createOrderMailer } from './services/mailer.js';
import { createOrderFulfillmentService } from './services/orderFulfillment.js';

export interface BuildAppOptions {
  env?: Partial<EnvConfig>;
  logger?: boolean;
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const env = loadEnv(process.env, options.env);
  const app = Fastify({
    logger: options.logger ?? true,
  });

  const db = openDatabase(env.DATABASE_PATH);
  const repo = new OrdersRepository(db);
  const mailer = createOrderMailer({ env, repo, logger: app.log });
  let telegramBot: ReturnType<typeof createTelegramBotService> | null = null;
  const fulfillment = createOrderFulfillmentService({
    repo,
    env,
    onOrderReady: async (order) => {
      await Promise.allSettled([
        telegramBot?.deliverReadyOrder(order),
        mailer.sendOrderReadyEmail(order),
      ]);
    },
    onBackgroundError: (orderId, err) => {
      app.log.warn({ orderId, err }, 'Background order fulfillment failed; will retry on download');
    },
  });
  telegramBot = createTelegramBotService({
    env,
    repo,
    fulfillment,
    logger: app.log,
  });

  app.register(cors, { origin: true });
  app.register(formbody);

  app.register(async (instance) => {
    await registerHealthRoutes(instance);
    await registerOrdersRoutes(instance, { env, repo, fulfillment });
    await registerRobokassaRoutes(instance, { env, repo, fulfillment });
    telegramBot.registerWebhookRoute(instance);
  });

  app.addHook('onReady', async () => {
    telegramBot.start();
  });

  app.addHook('onClose', async () => {
    await telegramBot.stop();
    db.close();
  });

  return app;
}

export const buildServer = buildApp;

function isDirectEntrypoint(): boolean {
  const arg1 = process.argv[1];
  if (!arg1) return false;
  try {
    return realpathSync(arg1) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function loadLocalDotEnv(): void {
  const selfDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(process.cwd(), '.env'), resolve(selfDir, '../../..', '.env')];
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    const content = readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

if (isDirectEntrypoint()) {
  loadLocalDotEnv();
  const env = loadEnv();
  const app = buildApp();
  app.listen({ port: env.PORT, host: '0.0.0.0' }).catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
}
