import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export const ROOT = join(import.meta.dir, "..");
export const DATA_DIR = process.env.DATA_DIR || join(ROOT, "data");
mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = process.env.DB_PATH || join(DATA_DIR, "economytracker.sqlite");

export const db = new Database(DB_PATH, { create: true });
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

export function nowIso(): string {
  return new Date().toISOString();
}

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      player_name TEXT NOT NULL,
      player_uuid TEXT,
      key_ciphertext TEXT NOT NULL,
      key_iv TEXT NOT NULL,
      key_last4 TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      last_sync_at TEXT,
      next_sync_at TEXT,
      sse_status TEXT NOT NULL DEFAULT 'idle',
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, player_name)
    );

    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collected_at TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL DEFAULT 'seed',
      server_json TEXT,
      metrics_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_stats (
      snapshot_id INTEGER PRIMARY KEY REFERENCES snapshots(id) ON DELETE CASCADE,
      version TEXT,
      online INTEGER DEFAULT 0,
      max_players INTEGER DEFAULT 0,
      residents INTEGER DEFAULT 0,
      nomads INTEGER DEFAULT 0,
      towns INTEGER DEFAULT 0,
      nations INTEGER DEFAULT 0,
      town_blocks INTEGER DEFAULT 0,
      raw_json TEXT
    );

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      uuid TEXT,
      balance REAL NOT NULL DEFAULT 0,
      num_friends INTEGER,
      town_name TEXT,
      nation_name TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_players_snap ON players(snapshot_id);
    CREATE INDEX IF NOT EXISTS idx_players_snap_balance ON players(snapshot_id, balance DESC);
    CREATE INDEX IF NOT EXISTS idx_players_snap_name ON players(snapshot_id, name COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS towns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      uuid TEXT,
      balance REAL NOT NULL DEFAULT 0,
      residents INTEGER NOT NULL DEFAULT 0,
      town_blocks INTEGER NOT NULL DEFAULT 0,
      max_town_blocks INTEGER,
      nation_name TEXT,
      nation_uuid TEXT,
      mayor_name TEXT,
      is_public INTEGER,
      can_outsiders_spawn INTEGER,
      is_ruined INTEGER DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_towns_snap ON towns(snapshot_id);
    CREATE INDEX IF NOT EXISTS idx_towns_snap_balance ON towns(snapshot_id, balance DESC);
    CREATE INDEX IF NOT EXISTS idx_towns_snap_name ON towns(snapshot_id, name COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS nations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      uuid TEXT,
      balance REAL NOT NULL DEFAULT 0,
      residents INTEGER NOT NULL DEFAULT 0,
      towns INTEGER NOT NULL DEFAULT 0,
      town_blocks INTEGER NOT NULL DEFAULT 0,
      capital TEXT,
      king TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_nations_snap ON nations(snapshot_id);
    CREATE INDEX IF NOT EXISTS idx_nations_snap_balance ON nations(snapshot_id, balance DESC);
    CREATE INDEX IF NOT EXISTS idx_nations_snap_name ON nations(snapshot_id, name COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS shops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      connection_id INTEGER REFERENCES connections(id) ON DELETE SET NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      display_name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      verified_at TEXT,
      last_verified_sync_at TEXT,
      verification_method TEXT,
      town_name TEXT,
      nation_name TEXT,
      x REAL,
      y REAL,
      z REAL,
      world TEXT DEFAULT 'minecraft:overworld',
      route_note TEXT,
      directory_published INTEGER NOT NULL DEFAULT 1,
      index_opt_in INTEGER NOT NULL DEFAULT 0,
      index_opt_in_at TEXT,
      contact TEXT,
      location_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shops_public ON shops(status, directory_published, verification_status);
    CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops(owner_user_id);

    CREATE TABLE IF NOT EXISTS shop_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      item TEXT NOT NULL,
      item_name TEXT,
      type TEXT NOT NULL DEFAULT 'selling',
      price REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 1,
      stock REAL NOT NULL DEFAULT 0,
      is_approximate INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shop_items_shop ON shop_items(shop_id);

    CREATE TABLE IF NOT EXISTS shop_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      body TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(shop_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_shop ON shop_reviews(shop_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS review_responses (
      review_id INTEGER PRIMARY KEY REFERENCES shop_reviews(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_id INTEGER REFERENCES shops(id) ON DELETE SET NULL,
      connection_id INTEGER REFERENCES connections(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      item TEXT,
      item_name TEXT,
      price REAL,
      amount REAL,
      received_amount REAL,
      total REAL,
      buyer TEXT,
      seller TEXT,
      stock REAL,
      x REAL,
      y REAL,
      z REAL,
      world TEXT,
      ts TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_shop_ts ON activity_events(shop_id, ts DESC);
    CREATE INDEX IF NOT EXISTS idx_events_conn_ts ON activity_events(connection_id, ts DESC);

    CREATE TABLE IF NOT EXISTS market_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK(kind IN ('global','nation','town','shop')),
      ref_uuid TEXT,
      shop_id INTEGER REFERENCES shops(id) ON DELETE CASCADE,
      ticker TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      subtitle TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      base_at TEXT,
      base_level REAL NOT NULL DEFAULT 100,
      methodology_version TEXT NOT NULL DEFAULT 'v1',
      listed_at TEXT NOT NULL,
      delisted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_assets_kind ON market_assets(kind, status);

    CREATE TABLE IF NOT EXISTS market_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id INTEGER NOT NULL REFERENCES market_assets(id) ON DELETE CASCADE,
      ts TEXT NOT NULL,
      level REAL NOT NULL,
      dimensions_json TEXT NOT NULL,
      coverage_json TEXT NOT NULL,
      n_components INTEGER NOT NULL DEFAULT 0,
      computed_at TEXT NOT NULL,
      UNIQUE(asset_id, ts)
    );
    CREATE INDEX IF NOT EXISTS idx_obs_asset_ts ON market_observations(asset_id, ts);

    CREATE TABLE IF NOT EXISTS market_bars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id INTEGER NOT NULL REFERENCES market_assets(id) ON DELETE CASCADE,
      interval TEXT NOT NULL DEFAULT '1h',
      bucket_start TEXT NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume_gold REAL NOT NULL DEFAULT 0,
      volume_units REAL NOT NULL DEFAULT 0,
      trade_count INTEGER NOT NULL DEFAULT 0,
      no_new_data INTEGER NOT NULL DEFAULT 0,
      n_components INTEGER NOT NULL DEFAULT 0,
      coverage_json TEXT,
      UNIQUE(asset_id, interval, bucket_start)
    );
    CREATE INDEX IF NOT EXISTS idx_bars_asset_bucket ON market_bars(asset_id, interval, bucket_start);

    CREATE TABLE IF NOT EXISTS market_watchlist (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      asset_id INTEGER NOT NULL REFERENCES market_assets(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS shop_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_id INTEGER REFERENCES shops(id) ON DELETE CASCADE,
      review_id INTEGER REFERENCES shop_reviews(id) ON DELETE CASCADE,
      reporter_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      details TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function getState(key: string): string | null {
  const row = db.query("SELECT value FROM sync_state WHERE key = ?").get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setState(key: string, value: string): void {
  db.query(
    "INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).run(key, value, nowIso());
}

export function transaction<T>(fn: () => T): T {
  return db.transaction(fn)();
}
