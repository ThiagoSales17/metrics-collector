import { db, insertMany, nowIso, transaction, ROOT } from "./db";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type AssetRow = {
  id: number;
  kind: "global" | "nation" | "town" | "shop";
  ref_uuid: string | null;
  shop_id: number | null;
  ticker: string;
  slug: string;
  display_name: string;
  subtitle: string | null;
  status: string;
  base_at: string | null;
  base_dimensions_json?: string | null;
  base_level: number;
  latest_level?: number | null;
  latest_ts?: string | null;
  latest_dimensions_json?: string | null;
  latest_coverage_json?: string | null;
  methodology_version: string;
  listed_at: string;
  delisted_at: string | null;
};

type Dims = Record<string, number>;

const MIN_NATION_RESIDENTS = Number(process.env.INDEX_MIN_NATION_RESIDENTS || 5);
const MIN_TOWN_RESIDENTS = Number(process.env.INDEX_MIN_TOWN_RESIDENTS || 5);
const MIN_ACTIVITY_SHOPS = Number(process.env.INDEX_MIN_ACTIVITY_SHOPS || 2);
const MIN_ACTIVITY_TRADES = Number(process.env.INDEX_MIN_ACTIVITY_TRADES || 5);

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

function codePart(input: string, len = 3): string {
  const clean = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return (clean || "XXX").slice(0, len);
}

function uniqueTicker(prefix: string, name: string): string {
  const base = `${prefix}-${codePart(name)}`;
  const exists = db.query("SELECT 1 FROM market_assets WHERE ticker = ?").get(base);
  if (!exists) return base;
  // tenta 4 letras, depois sufixo numérico determinístico
  const four = `${prefix}-${codePart(name, 4)}`;
  if (!db.query("SELECT 1 FROM market_assets WHERE ticker = ?").get(four)) return four;
  let i = 2;
  while (db.query("SELECT 1 FROM market_assets WHERE ticker = ?").get(`${base}${i}`)) i++;
  return `${base}${i}`;
}

function uniqueSlug(prefix: string, name: string): string {
  const base = `${prefix}-${slugify(name)}`;
  if (!db.query("SELECT 1 FROM market_assets WHERE slug = ?").get(base)) return base;
  let i = 2;
  while (db.query("SELECT 1 FROM market_assets WHERE slug = ?").get(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

export function getAssetByTicker(ticker: string): AssetRow | null {
  return (db.query("SELECT * FROM market_assets WHERE ticker = ?").get(ticker.toUpperCase()) as AssetRow | null) ?? null;
}

export function ensureGlobalAsset(): AssetRow {
  const existing = db.query("SELECT * FROM market_assets WHERE kind = 'global' LIMIT 1").get() as AssetRow | null;
  if (existing) return existing;
  const now = nowIso();
  const res = db.query(
    `INSERT INTO market_assets (kind, ref_uuid, ticker, slug, display_name, subtitle, status, listed_at)
     VALUES ('global', 'GLOBAL', 'ETG', 'global', 'Índice Global', 'Economia observada do EarthMC', 'active', ?)`
  ).run(now);
  return db.query("SELECT * FROM market_assets WHERE id = ?").get(Number(res.lastInsertRowid)) as AssetRow;
}

function ensureEntityAsset(kind: "nation" | "town", refUuid: string, name: string, subtitle: string): AssetRow {
  const existing = db.query("SELECT * FROM market_assets WHERE kind = ? AND ref_uuid = ?").get(kind, refUuid) as AssetRow | null;
  if (existing) {
    if (existing.display_name !== name) {
      db.query("UPDATE market_assets SET display_name = ?, subtitle = ? WHERE id = ?").run(name, subtitle, existing.id);
    }
    return existing;
  }
  const prefix = kind === "nation" ? "N" : "T";
  const ticker = uniqueTicker(prefix, name);
  const slug = uniqueSlug(kind === "nation" ? "nacao" : "town", name);
  const now = nowIso();
  const res = db.query(
    `INSERT INTO market_assets (kind, ref_uuid, ticker, slug, display_name, subtitle, status, listed_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(kind, refUuid, ticker, slug, name, subtitle, now);
  return db.query("SELECT * FROM market_assets WHERE id = ?").get(Number(res.lastInsertRowid)) as AssetRow;
}

export function ensureShopAsset(shopId: number): AssetRow | null {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop || !shop.index_opt_in || shop.status === "removed") return null;
  const ref = `shop:${shop.id}`;
  let asset = db.query("SELECT * FROM market_assets WHERE kind = 'shop' AND shop_id = ?").get(shop.id) as AssetRow | null;
  if (!asset) {
    const ticker = uniqueTicker("S", shop.display_name);
    const slug = uniqueSlug("loja", shop.display_name);
    const now = nowIso();
    const res = db.query(
      `INSERT INTO market_assets (kind, ref_uuid, shop_id, ticker, slug, display_name, subtitle, status, base_at, listed_at)
       VALUES ('shop', ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    ).run(ref, shop.id, ticker, slug, shop.display_name, shop.town_name || shop.nation_name || "Loja registrada", shop.index_opt_in_at || now, now);
    asset = db.query("SELECT * FROM market_assets WHERE id = ?").get(Number(res.lastInsertRowid)) as AssetRow;
  } else {
    const status = shop.index_opt_in && shop.status !== "removed" ? "active" : "archived";
    db.query("UPDATE market_assets SET display_name = ?, subtitle = ?, status = ?, delisted_at = ? WHERE id = ?").run(
      shop.display_name,
      shop.town_name || shop.nation_name || "Loja registrada",
      status,
      status === "active" ? null : nowIso(),
      asset.id
    );
    asset = db.query("SELECT * FROM market_assets WHERE id = ?").get(asset.id) as AssetRow;
  }
  return asset;
}

function numberDims(dims: Dims): Dims {
  const out: Dims = {};
  for (const [k, v] of Object.entries(dims)) {
    if (Number.isFinite(v) && v >= 0) out[k] = Math.round(v * 100) / 100;
  }
  return out;
}

export function computeLevel(base: Dims, current: Dims): number | null {
  const keys = Object.keys(base).filter((k) => base[k] > 0 && current[k] != null && Number.isFinite(current[k]));
  if (!keys.length) return null;
  let logSum = 0;
  for (const k of keys) {
    const ratio = Math.max(0, current[k]) / base[k];
    if (ratio <= 0) return 0;
    logSum += Math.log(ratio);
  }
  return Math.round(100 * Math.exp(logSum / keys.length) * 10000) / 10000;
}

/** Insere/atualiza uma observação usando a primeira observação do ativo como base 100. */
export function addObservation(
  assetId: number,
  ts: string,
  dimsInput: Dims,
  coverage: Record<string, unknown>,
  nComponents: number,
  goldBalance: number | null = null
): number | null {
  const dims = numberDims(dimsInput);
  if (!Object.keys(dims).length) return null;
  const assetBase = db.query("SELECT base_dimensions_json FROM market_assets WHERE id = ?").get(assetId) as { base_dimensions_json?: string | null } | null;
  const base: Dims | null = assetBase?.base_dimensions_json ? JSON.parse(assetBase.base_dimensions_json) as Dims : null;
  let level: number | null;
  if (!base) {
    level = 100;
    const firstDims = JSON.stringify(dims);
    db.query("UPDATE market_assets SET base_at = COALESCE(base_at, ?), base_dimensions_json = COALESCE(base_dimensions_json, ?) WHERE id = ?").run(ts, firstDims, assetId);
  } else {
    level = computeLevel(base, dims);
  }
  if (level == null || !Number.isFinite(level)) return null;
  db.query(
    `INSERT INTO market_observations (asset_id, ts, level, n_components, gold_balance)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(asset_id, ts) DO UPDATE SET level = excluded.level, n_components = excluded.n_components,
       gold_balance = COALESCE(excluded.gold_balance, market_observations.gold_balance)`
  ).run(assetId, ts, level, nComponents, goldBalance);
  db.query(
    `UPDATE market_assets SET latest_level = ?, latest_ts = ?, latest_dimensions_json = ?, latest_coverage_json = ?
     WHERE id = ? AND (latest_ts IS NULL OR latest_ts <= ?)`
  ).run(level, ts, JSON.stringify(dims), JSON.stringify(coverage), assetId, ts);
  return level;
}

function verifiedShopRegionCoverage(region: { kind: "global" | "nation" | "town"; name?: string }, snapshotIso: string) {
  const since = new Date(new Date(snapshotIso).getTime() - 30 * 86400_000).toISOString();
  const where: string[] = ["s.verification_status = 'verified'", "s.index_opt_in = 1", "s.status = 'published'"];
  const params: any[] = [];
  if (region.kind === "nation") {
    where.push("s.nation_name = ?");
    params.push(region.name);
  } else if (region.kind === "town") {
    where.push("s.town_name = ?");
    params.push(region.name);
  }
  const shopRows = db.query(
    `SELECT s.id FROM shops s WHERE ${where.join(" AND ")}`
  ).all(...params) as Array<{ id: number }>;
  if (!shopRows.length) return { shops: 0, trades: 0, revenue: 0, stockValue: 0, include: false };
  const ids = shopRows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");
  const ev = db.query(
    `SELECT COUNT(*) AS trades, COALESCE(SUM(total), 0) AS revenue FROM activity_events
     WHERE event_type = 'ShopSoldItem' AND shop_id IN (${placeholders}) AND ts >= ? AND ts <= ?`
  ).get(...ids, since, snapshotIso) as { trades: number; revenue: number };
  const stock = db.query(
    `SELECT COALESCE(SUM(CASE WHEN type = 'selling' AND stock > 0 AND amount > 0 THEN (price / amount) * stock ELSE 0 END), 0) AS value
     FROM shop_items WHERE shop_id IN (${placeholders})`
  ).get(...ids) as { value: number };
  const include = ids.length >= MIN_ACTIVITY_SHOPS && Number(ev.trades) >= MIN_ACTIVITY_TRADES && Number(ev.revenue) > 0;
  return { shops: ids.length, trades: Number(ev.trades) || 0, revenue: Number(ev.revenue) || 0, stockValue: Number(stock.value) || 0, include };
}

/** Cria/atualiza ativos macro e calcula observações de um snapshot. */
export function updateMacroForSnapshot(snapshotId: number): void {
  const snap = db.query("SELECT * FROM snapshots WHERE id = ?").get(snapshotId) as any;
  if (!snap) return;
  const stats = db.query("SELECT * FROM server_stats WHERE snapshot_id = ?").get(snapshotId) as any;
  const metrics = snap.metrics_json ? JSON.parse(snap.metrics_json) : null;
  const ts = snap.collected_at as string;
  const now = nowIso();
  const hasVerifiedOptIn = Number((db.query(
    "SELECT COUNT(*) AS n FROM shops WHERE verification_status = 'verified' AND index_opt_in = 1 AND status = 'published'"
  ).get() as any)?.n || 0) > 0;
  const emptyCov = { shops: 0, trades: 0, revenue: 0, stockValue: 0, include: false };

  transaction(() => {
    const baseRows = db.query(
      "SELECT id AS asset_id, base_dimensions_json FROM market_assets WHERE base_dimensions_json IS NOT NULL"
    ).all() as any[];
    const baseMap = new Map<number, Dims>(baseRows.map((r) => [Number(r.asset_id), JSON.parse(r.base_dimensions_json)]));
    const obsRows: any[][] = [];
    const latestUpdates: Array<{ id: number; latest_level: number; latest_ts: string; latest_dimensions_json: string; latest_coverage_json: string }> = [];
    const newBaseIds: number[] = [];
    const entityRows = db.query("SELECT * FROM market_assets WHERE kind IN ('nation','town')").all() as AssetRow[];
    const entityMap = new Map<string, AssetRow>(entityRows.map((a) => [`${a.kind}:${a.ref_uuid}`, a]));
    const entityAsset = (kind: "nation" | "town", ref: string, name: string, subtitle: string): AssetRow => {
      const key = `${kind}:${ref}`;
      let asset = entityMap.get(key);
      if (!asset) {
        asset = ensureEntityAsset(kind, ref, name, subtitle);
        entityMap.set(key, asset);
      } else if (asset.display_name !== name) {
        db.query("UPDATE market_assets SET display_name = ?, subtitle = ? WHERE id = ?").run(name, subtitle, asset.id);
        asset = { ...asset, display_name: name, subtitle };
        entityMap.set(key, asset);
      }
      return asset;
    };

    const queueObservation = (asset: AssetRow, dimsInput: Dims, coverage: Record<string, unknown>, nComponents: number, goldBalance: number | null = null) => {
      const dims = numberDims(dimsInput);
      if (!Object.keys(dims).length) return;
      const base = baseMap.get(asset.id);
      let level: number | null;
      if (!base) {
        level = 100;
        baseMap.set(asset.id, dims);
        if (!newBaseIds.includes(asset.id)) newBaseIds.push(asset.id);
      } else {
        level = computeLevel(base, dims);
      }
      if (level == null || !Number.isFinite(level)) return;
      obsRows.push([asset.id, ts, level, nComponents, goldBalance]);
      latestUpdates.push({
        id: asset.id,
        latest_level: level,
        latest_ts: ts,
        latest_dimensions_json: JSON.stringify(dims),
        latest_coverage_json: JSON.stringify(coverage)
      });
    };

    // Global
    const global = ensureGlobalAsset();
    const globalDims: Dims = {
      capital: Number(metrics?.players?.total ?? 0),
      population: Number(metrics?.totalPlayersObserved ?? stats?.residents ?? 0),
      towns: Number(stats?.towns ?? 0)
    };
    const gCov = hasVerifiedOptIn ? verifiedShopRegionCoverage({ kind: "global" }, ts) : emptyCov;
    if (gCov.include) {
      globalDims.activity = gCov.revenue;
      if (gCov.stockValue > 0) globalDims.offer = gCov.stockValue;
    }
    queueObservation(global, globalDims, {
      macro: true, dimensions: Object.keys(globalDims), verifiedShops: gCov.shops,
      trades30d: gCov.trades, activityIncluded: gCov.include
    }, Number(stats?.nations ?? 1), Number(metrics?.totalGold ?? 0) || 0);

    // Nações
    const nations = db.query("SELECT * FROM nations WHERE snapshot_id = ?").all(snapshotId) as any[];
    for (const n of nations) {
      if (Number(n.residents) < MIN_NATION_RESIDENTS) continue;
      const ref = n.uuid || `name:${n.name}`;
      const asset = entityAsset("nation", ref, n.name, "Nação");
      const dims: Dims = {
        institutional: Number(n.balance) || 0,
        population: Number(n.residents) || 0,
        territory: Number(n.town_blocks) || 0
      };
      const cov = hasVerifiedOptIn ? verifiedShopRegionCoverage({ kind: "nation", name: n.name }, ts) : emptyCov;
      if (cov.include) {
        dims.activity = cov.revenue;
        if (cov.stockValue > 0) dims.offer = cov.stockValue;
      }
      queueObservation(asset, dims, {
        macro: true, dimensions: Object.keys(dims), residents: n.residents, towns: n.towns,
        verifiedShops: cov.shops, trades30d: cov.trades, activityIncluded: cov.include
      }, Number(n.towns) || 1, Number(n.balance) || 0);
    }

    // Towns
    const towns = db.query("SELECT * FROM towns WHERE snapshot_id = ?").all(snapshotId) as any[];
    const optInTowns = new Set(
      (db.query("SELECT DISTINCT town_name FROM shops WHERE town_name IS NOT NULL AND index_opt_in = 1 AND status = 'published'").all() as any[])
        .map((r) => String(r.town_name))
    );
    for (const t of towns) {
      if (Number(t.residents) < MIN_TOWN_RESIDENTS && !optInTowns.has(String(t.name))) continue;
      const ref = t.uuid || `name:${t.name}`;
      const asset = entityAsset("town", ref, t.name, t.nation_name || "Town");
      const dims: Dims = {
        institutional: Number(t.balance) || 0,
        population: Number(t.residents) || 0,
        territory: Number(t.town_blocks) || 0
      };
      const cov = hasVerifiedOptIn ? verifiedShopRegionCoverage({ kind: "town", name: t.name }, ts) : emptyCov;
      if (cov.include) {
        dims.activity = cov.revenue;
        if (cov.stockValue > 0) dims.offer = cov.stockValue;
      }
      queueObservation(asset, dims, {
        macro: true, dimensions: Object.keys(dims), residents: t.residents, nation: t.nation_name,
        verifiedShops: cov.shops, trades30d: cov.trades, activityIncluded: cov.include
      }, Number(t.residents) || 1, Number(t.balance) || 0);
    }

    if (obsRows.length) {
      insertMany(
        "market_observations",
        ["asset_id", "ts", "level", "n_components", "gold_balance"],
        obsRows,
        " ON CONFLICT(asset_id, ts) DO UPDATE SET level = excluded.level, n_components = excluded.n_components, gold_balance = COALESCE(excluded.gold_balance, market_observations.gold_balance)",
        200
      );
    }
    if (latestUpdates.length) {
      db.query(
        `UPDATE market_assets a
         SET latest_level = x.latest_level, latest_ts = x.latest_ts,
             latest_dimensions_json = x.latest_dimensions_json, latest_coverage_json = x.latest_coverage_json
         FROM jsonb_to_recordset(?::jsonb) AS x(id bigint, latest_level double precision, latest_ts text, latest_dimensions_json text, latest_coverage_json text)
         WHERE a.id = x.id AND (a.latest_ts IS NULL OR a.latest_ts <= x.latest_ts)`
      ).run(JSON.stringify(latestUpdates));
    }
    if (newBaseIds.length) {
      for (const id of newBaseIds) {
        const dims = baseMap.get(id);
        db.query("UPDATE market_assets SET base_at = COALESCE(base_at, ?), base_dimensions_json = COALESCE(base_dimensions_json, ?) WHERE id = ?")
          .run(ts, JSON.stringify(dims ?? {}), id);
      }
    }
    upsertCurrentBars(ts);

    // Lojas opt-in (normalmente poucas ou nenhuma)
    const shops = db.query("SELECT id FROM shops WHERE index_opt_in = 1 AND status != 'removed'").all() as any[];
    for (const s of shops) refreshShopObservation(s.id, ts);
  });
}

function weekStartIso(tsMs: number): string {
  const d = new Date(tsMs);
  const offset = (d.getUTCDay() + 6) % 7;
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return new Date(midnight - offset * 86_400_000).toISOString();
}

function barBucketWindows(ts: string): Array<{ interval: "1h" | "1D" | "1W"; start: string; end: string }> {
  const hourStart = `${ts.slice(0, 13)}:00:00.000Z`;
  const dayStart = `${ts.slice(0, 10)}T00:00:00.000Z`;
  const weekStart = weekStartIso(Date.parse(ts));
  return [
    { interval: "1h", start: hourStart, end: new Date(Date.parse(hourStart) + 3_600_000).toISOString() },
    { interval: "1D", start: dayStart, end: new Date(Date.parse(dayStart) + 86_400_000).toISOString() },
    { interval: "1W", start: weekStart, end: new Date(Date.parse(weekStart) + 7 * 86_400_000).toISOString() }
  ];
}

/** Atualiza incrementalmente as barras 1h/1D/1W do bucket atual a partir das observações. */
export function upsertCurrentBars(ts: string): void {
  if (!Number.isFinite(Date.parse(ts))) return;
  const sql = `INSERT INTO market_bars (asset_id, interval, bucket_start, open, high, low, close, volume_gold, volume_units, trade_count, no_new_data, n_components, gold_open, gold_close)
    SELECT o.asset_id, ?, ?,
      (array_agg(o.level ORDER BY o.ts ASC))[1], max(o.level), min(o.level),
      (array_agg(o.level ORDER BY o.ts DESC))[1],
      0, 0, 0, 0,
      (array_agg(o.n_components ORDER BY o.ts DESC))[1],
      (array_agg(o.gold_balance ORDER BY o.ts ASC) FILTER (WHERE o.gold_balance IS NOT NULL))[1],
      (array_agg(o.gold_balance ORDER BY o.ts DESC) FILTER (WHERE o.gold_balance IS NOT NULL))[1]
    FROM market_observations o
    JOIN market_assets a ON a.id = o.asset_id
    WHERE a.status = 'active' AND a.kind <> 'shop' AND o.ts >= ? AND o.ts < ?
    GROUP BY o.asset_id
    ON CONFLICT (asset_id, interval, bucket_start) DO UPDATE SET
      open = excluded.open, high = excluded.high, low = excluded.low, close = excluded.close,
      n_components = excluded.n_components, no_new_data = 0,
      gold_open = COALESCE(excluded.gold_open, market_bars.gold_open),
      gold_close = COALESCE(excluded.gold_close, market_bars.gold_close)`;
  for (const b of barBucketWindows(ts)) {
    db.query(sql).run(b.interval, b.start, b.start, b.end);
  }
}

export function refreshShopObservation(shopId: number, ts = nowIso()): void {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop || !shop.index_opt_in || shop.status === "removed") return;
  const asset = ensureShopAsset(shopId);
  if (!asset) return;
  const items = db.query("SELECT * FROM shop_items WHERE shop_id = ? AND type = 'selling'").all(shopId) as any[];
  let inventoryValue = 0;
  let stockUnits = 0;
  let listings = 0;
  for (const it of items) {
    const stock = Number(it.stock) || 0;
    const amount = Number(it.amount) || 0;
    const price = Number(it.price) || 0;
    if (stock > 0 && amount > 0 && price > 0) {
      inventoryValue += (price / amount) * stock;
      stockUnits += stock;
      listings += 1;
    }
  }
  const dims: Dims = {};
  if (inventoryValue > 0) dims.inventory = inventoryValue;
  if (stockUnits > 0) dims.stock_units = stockUnits;
  if (listings > 0) dims.listings = listings;

  if (shop.verification_status === "verified") {
    const since = new Date(new Date(ts).getTime() - 30 * 86400_000).toISOString();
    const ev = db.query(
      "SELECT COUNT(*) AS trades, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(received_amount),0) AS units FROM activity_events WHERE shop_id = ? AND event_type = 'ShopSoldItem' AND ts >= ? AND ts <= ?"
    ).get(shopId, since, ts) as any;
    if (Number(ev.trades) > 0 && Number(ev.revenue) > 0) {
      dims.revenue_30d = Number(ev.revenue);
      dims.units_30d = Number(ev.units) || 0;
      dims.trades_30d = Number(ev.trades);
    }
  }
  if (!Object.keys(dims).length) return;
  addObservation(asset.id, ts, dims, {
    macro: false,
    verified: shop.verification_status === "verified",
    source: shop.source,
    items: items.length,
    listings,
    inventoryValue,
    stockUnits,
    verifiedShop: shop.verification_status === "verified"
  }, 1);
  rebuildBarsForAsset(asset.id);
}

function bucketHour(ts: string): string {
  return ts.slice(0, 13) + ":00:00.000Z";
}

function volumeForAssetBucket(asset: AssetRow, startIso: string, endIso: string): { gold: number; units: number; trades: number } {
  if (asset.kind === "shop" && asset.shop_id) {
    const row = db.query(
      "SELECT COALESCE(SUM(total),0) AS gold, COALESCE(SUM(received_amount),0) AS units, COUNT(*) AS trades FROM activity_events WHERE shop_id = ? AND event_type = 'ShopSoldItem' AND ts >= ? AND ts < ?"
    ).get(asset.shop_id, startIso, endIso) as any;
    return { gold: Number(row?.gold) || 0, units: Number(row?.units) || 0, trades: Number(row?.trades) || 0 };
  }
  return { gold: 0, units: 0, trades: 0 };
}

export function rebuildBarsForAsset(assetId: number): void {
  const asset = db.query("SELECT * FROM market_assets WHERE id = ?").get(assetId) as AssetRow | null;
  if (!asset) return;
  const obs = db.query("SELECT ts, level, n_components, gold_balance FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(assetId) as any[];
  db.query("DELETE FROM market_bars WHERE asset_id = ?").run(assetId);
  if (!obs.length) return;
  const buckets = new Map<string, { open: number; high: number; low: number; close: number; n: number; goldOpen: number | null; goldClose: number | null }>();
  for (const o of obs) {
    const b = bucketHour(o.ts);
    const gb = o.gold_balance == null ? null : Number(o.gold_balance);
    const cur = buckets.get(b);
    if (!cur) {
      buckets.set(b, { open: o.level, high: o.level, low: o.level, close: o.level, n: o.n_components, goldOpen: gb, goldClose: gb });
    } else {
      cur.high = Math.max(cur.high, o.level);
      cur.low = Math.min(cur.low, o.level);
      cur.close = o.level;
      cur.n = o.n_components;
      if (gb != null) { if (cur.goldOpen == null) cur.goldOpen = gb; cur.goldClose = gb; }
    }
  }
  const rows: any[][] = [];
  for (const [bucket, b] of [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const end = new Date(new Date(bucket).getTime() + 3600_000).toISOString();
    const vol = volumeForAssetBucket(asset, bucket, end);
    rows.push([asset.id, "1h", bucket, b.open, b.high, b.low, b.close, vol.gold, vol.units, vol.trades, 0, b.n, b.goldOpen, b.goldClose]);
  }
  insertMany(
    "market_bars",
    ["asset_id", "interval", "bucket_start", "open", "high", "low", "close", "volume_gold", "volume_units", "trade_count", "no_new_data", "n_components", "gold_open", "gold_close"],
    rows,
    "",
    200
  );
}

export function rebuildAllBars(): void {
  const bucketExprs: Record<"1h" | "1D" | "1W", string> = {
    "1h": `to_char(date_trunc('hour', o.ts::timestamptz AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    "1D": `to_char(date_trunc('day', o.ts::timestamptz AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    "1W": `to_char(date_trunc('week', o.ts::timestamptz AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
  };
  for (const interval of ["1h", "1D", "1W"] as const) {
    const expr = bucketExprs[interval];
    // Upsert sem DELETE: preserva barras históricas mesmo depois que as observações cruas forem podadas.
    db.query(
      `INSERT INTO market_bars (asset_id, interval, bucket_start, open, high, low, close, volume_gold, volume_units, trade_count, no_new_data, n_components, gold_open, gold_close)
       SELECT o.asset_id, ?, ${expr},
         (array_agg(o.level ORDER BY o.ts ASC))[1], max(o.level), min(o.level),
         (array_agg(o.level ORDER BY o.ts DESC))[1],
         0, 0, 0, 0,
         (array_agg(o.n_components ORDER BY o.ts DESC))[1],
         (array_agg(o.gold_balance ORDER BY o.ts ASC) FILTER (WHERE o.gold_balance IS NOT NULL))[1],
         (array_agg(o.gold_balance ORDER BY o.ts DESC) FILTER (WHERE o.gold_balance IS NOT NULL))[1]
       FROM market_observations o
       JOIN market_assets a ON a.id = o.asset_id
       WHERE a.status = 'active' AND a.kind <> 'shop'
       GROUP BY o.asset_id, ${expr}
       ON CONFLICT (asset_id, interval, bucket_start) DO UPDATE SET
         open = excluded.open, high = excluded.high, low = excluded.low, close = excluded.close,
         n_components = excluded.n_components, no_new_data = 0,
         gold_open = COALESCE(excluded.gold_open, market_bars.gold_open),
         gold_close = COALESCE(excluded.gold_close, market_bars.gold_close)`
    ).run(interval);
  }
  const shopIds = db.query("SELECT id FROM market_assets WHERE status = 'active' AND kind = 'shop'").all() as Array<{ id: number }>;
  for (const s of shopIds) rebuildBarsForAsset(s.id);
}

/**
 * Importa a série intradiária real de 09–10/10 (coletas a cada ~15–35 min do protótipo
 * earthmc-economy) para o ativo Global ETG. É o que permite candles OHLC reais no seed.
 */
export function importGlobalHistory(): void {
  const file = join(ROOT, "data", "seed", "global-history.json");
  if (!existsSync(file)) return;
  const raw = JSON.parse(readFileSync(file, "utf8")) as Array<any>;
  if (!Array.isArray(raw) || !raw.length) return;
  const global = ensureGlobalAsset();
  transaction(() => {
    db.query("DELETE FROM market_observations WHERE asset_id = ?").run(global.id);
    db.query("DELETE FROM market_bars WHERE asset_id = ?").run(global.id);
    db.query("UPDATE market_assets SET base_at = NULL, base_dimensions_json = NULL WHERE id = ?").run(global.id);
    const points = raw
      .map((h) => ({ ts: new Date(h.fetchedAt || h.ts).toISOString(), h }))
      .filter((p) => Number.isFinite(new Date(p.ts).getTime()))
      .sort((a, b) => a.ts.localeCompare(b.ts));
    for (const { ts, h } of points) {
      const dims: Dims = {
        capital: Number(h.totalWealth ?? 0),
        population: Number(h.players ?? 0),
        towns: Number(h.towns ?? 0)
      };
      if (!(dims.capital > 0) || !(dims.population > 0) || !(dims.towns > 0)) continue;
      addObservation(global.id, ts, dims, {
        macro: true,
        dimensions: Object.keys(dims),
        source: "history_intraday",
        verifiedShops: 0,
        trades30d: 0,
        activityIncluded: false
      }, Number(h.nations ?? 1));
    }
    // Reaplica as observações dos snapshots semanais sobre a mesma base do histórico.
    const snaps = db.query("SELECT * FROM snapshots ORDER BY collected_at ASC").all() as any[];
    for (const snap of snaps) {
      const stats = db.query("SELECT * FROM server_stats WHERE snapshot_id = ?").get(snap.id) as any;
      const metrics = snap.metrics_json ? JSON.parse(snap.metrics_json) : null;
      const dims: Dims = {
        capital: Number(metrics?.players?.total ?? 0),
        population: Number(metrics?.totalPlayersObserved ?? stats?.residents ?? 0),
        towns: Number(stats?.towns ?? 0)
      };
      const cov = verifiedShopRegionCoverage({ kind: "global" }, snap.collected_at);
      if (cov.include) {
        dims.activity = cov.revenue;
        if (cov.stockValue > 0) dims.offer = cov.stockValue;
      }
      addObservation(global.id, snap.collected_at, dims, {
        macro: true,
        dimensions: Object.keys(dims),
        verifiedShops: cov.shops,
        trades30d: cov.trades,
        activityIncluded: cov.include
      }, Number(stats?.nations ?? 1));
    }
  });
  rebuildBarsForAsset(global.id);
}

/** Recalcula tudo a partir dos snapshots existentes (idempotente). */
export function rebuildMacroIndices(): void {
  ensureGlobalAsset();
  const snaps = db.query("SELECT id FROM snapshots ORDER BY collected_at ASC").all() as Array<{ id: number }>;
  for (const s of snaps) updateMacroForSnapshot(s.id);
  rebuildAllBars();
}

export function assetCounts() {
  return db.query("SELECT kind, COUNT(*) AS n FROM market_assets WHERE status = 'active' GROUP BY kind").all() as Array<{ kind: string; n: number }>;
}
