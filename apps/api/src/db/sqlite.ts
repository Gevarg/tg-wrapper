import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS orders (
  inv_id INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  access_token TEXT NOT NULL,
  tariff TEXT NOT NULL,
  theme TEXT NOT NULL,
  out_sum TEXT NOT NULL,
  email TEXT,
  pdn_consent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING',
  stats_json TEXT NOT NULL,
  extra_stats_json TEXT,
  ai_json TEXT,
  zip_blob BLOB,
  pdf_blob BLOB,
  promo_token TEXT,
  redeemed_from_token TEXT,
  paid_raw_out_sum TEXT,
  telegram_chat_id TEXT,
  telegram_delivered_at TEXT,
  email_sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  ready_at TEXT
);

CREATE TABLE IF NOT EXISTS promo_tokens (
  token TEXT PRIMARY KEY,
  source_order_id TEXT NOT NULL,
  remaining_uses INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function ensureOrderTelegramColumns(db: DatabaseSync): void {
  const rows = db.prepare('PRAGMA table_info(orders)').all() as Array<{ name?: string }>;
  const existing = new Set(rows.map((row) => row.name));
  if (!existing.has('telegram_chat_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN telegram_chat_id TEXT;');
  }
  if (!existing.has('telegram_delivered_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN telegram_delivered_at TEXT;');
  }
  if (!existing.has('email_sent_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN email_sent_at TEXT;');
  }
  if (!existing.has('extra_stats_json')) {
    db.exec('ALTER TABLE orders ADD COLUMN extra_stats_json TEXT;');
  }
}

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
  db.exec(SCHEMA_SQL);
  ensureOrderTelegramColumns(db);
  return db;
}

export function runInImmediateTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failure when transaction is already rolled back
    }
    throw error;
  }
}
