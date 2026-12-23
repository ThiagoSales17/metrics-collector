import { db, nowIso } from "./db";
import { computeAssetIndicators, type BarLike } from "./indicators";
import { getAssetByTicker, type AssetRow } from "./bolsa";

export const TIMEFRAMES = ["10m", "1h", "4h", "1D", "1W"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

const TF_MS: Record<Timeframe, number> = {
  "10m": 10 * 60_000,
  "1h": 60 * 60_000,
  "4h": 4 * 60 * 60_000,
  "1D": 24 * 60 * 60_000,
  "1W": 7 * 24 * 60 * 60_000
};

const PERIOD_MS: Record<string, number> = {
  "24h": 24 * 60 * 60_000,
  "7d": 7 * 24 * 60 * 60_000,
  "30d": 30 * 24 * 60 * 60_000,
  "90d": 90 * 24 * 60 * 60_000
};

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

function normalizeTimeframe(input: string | null): Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(input || "") ? (input as Timeframe) : "1D";
}

function normalizeRange(input: string | null): string {
  if (input && ["24h", "7d", "30d", "90d", "all", "intraday"].includes(input)) return input;
  return "all";
}

export function bucketStartMs(tsMs: number, timeframe: Timeframe): number {
  const step = TF_MS[timeframe];
  if (timeframe === "1W") {
    const date = new Date(tsMs);
    const utcDay = date.getUTCDay();
    const mondayOffset = (utcDay + 6) % 7;
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return midnight - mondayOffset * 86400_000;
  }
  return Math.floor(tsMs / step) * step;
}

function eventBuckets(asset: AssetRow, startIso: string, endIso: string, timeframe: Timeframe) {
  const buckets = new Map<number, { gold: number; units: number; trades: number }>();
  const add = (row: any) => {
    const key = bucketStartMs(Date.parse(row.ts), timeframe);
    const cur = buckets.get(key) || { gold: 0, units: 0, trades: 0 };
    cur.gold += Number(row.total) || 0;
    cur.units += Number(row.received_amount) || 0;
    cur.trades += 1;
    buckets.set(key, cur);
  };
  if (asset.kind === "shop" && asset.shop_id) {
    const rows = db.query(
      `SELECT total, received_amount, ts FROM activity_events
       WHERE shop_id = ? AND event_type = 'ShopSoldItem' AND ts >= ? AND ts <= ?`
    ).all(asset.shop_id, startIso, endIso) as any[];
    rows.forEach(add);
  } else {
    const where: string[] = [
      "e.event_type = 'ShopSoldItem'",
      "s.verification_status = 'verified'",
      "s.index_opt_in = 1",
      "s.status = 'published'",
      "e.ts >= ?",
      "e.ts <= ?"
    ];
    const args: any[] = [startIso, endIso];
    if (asset.kind === "nation") {
      where.push("s.nation_name = ?");
      args.push(asset.display_name);
    } else if (asset.kind === "town") {
      where.push("s.town_name = ?");
      args.push(asset.display_name);
    }
    const rows = db.query(
      `SELECT e.total, e.received_amount, e.ts FROM activity_events e
       JOIN shops s ON s.id = e.shop_id
       WHERE ${where.join(" AND ")}`
    ).all(...args) as any[];
    rows.forEach(add);
  }
  return buckets;
}

export function buildBars(asset: AssetRow, timeframe: Timeframe, range: string, observations: any[]) {
  let filtered = observations;
  if (range === "intraday") {
    // Sessão intradiária = dia UTC mais recente com observações reais.
    const last = observations[observations.length - 1];
    const lastMs = last ? Date.parse(last.ts) : NaN;
    if (Number.isFinite(lastMs)) {
      const day = new Date(lastMs);
      const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
      const end = start + 86_400_000;
      const latestDay = observations.filter((o) => {
        const t = Date.parse(o.ts);
        return Number.isFinite(t) && t >= start && t < end;
      });
      if (latestDay.length) filtered = latestDay;
    }
  } else if (PERIOD_MS[range] && observations.length) {
    const anchor = Date.parse(observations[observations.length - 1].ts);
    const cutoff = anchor - PERIOD_MS[range];
    filtered = observations.filter((o) => Date.parse(o.ts) >= cutoff);
  }

  const buckets = new Map<number, {
    open: number; high: number; low: number; close: number; n: number;
    nComponents: number; firstTs: string; lastTs: string;
    goldOpen: number | null; goldClose: number | null;
  }>();
  for (const o of filtered) {
    const tsMs = Date.parse(o.ts);
    if (!Number.isFinite(tsMs)) continue;
    const key = bucketStartMs(tsMs, timeframe);
    const level = Number(o.level);
    if (!Number.isFinite(level)) continue;
    const gb = o.gold_balance == null ? null : Number(o.gold_balance);
    const hasGold = gb != null && Number.isFinite(gb);
    const cur = buckets.get(key);
    if (!cur) {
      buckets.set(key, {
        open: level, high: level, low: level, close: level, n: 1,
        nComponents: Number(o.n_components) || 0,
        firstTs: o.ts, lastTs: o.ts,
        goldOpen: hasGold ? gb : null,
        goldClose: hasGold ? gb : null
      });
    } else {
      cur.high = Math.max(cur.high, level);
      cur.low = Math.min(cur.low, level);
      cur.close = level;
      cur.n += 1;
      cur.nComponents = Number(o.n_components) || cur.nComponents;
      cur.lastTs = o.ts;
      if (hasGold) {
        if (cur.goldOpen == null) cur.goldOpen = gb;
        cur.goldClose = gb;
      }
    }
  }

  const keys = [...buckets.keys()].sort((a, b) => a - b);
  const bars: BarLike[] = [];
  const volumes = keys.length
    ? eventBuckets(asset, new Date(keys[0]).toISOString(), new Date(keys[keys.length - 1] + TF_MS[timeframe]).toISOString(), timeframe)
    : new Map();
  for (const key of keys) {
    const b = buckets.get(key)!;
    const vol = volumes.get(key) || { gold: 0, units: 0, trades: 0 };
    bars.push({
      bucket_start: new Date(key).toISOString(),
      open: round(b.open, 4),
      high: round(b.high, 4),
      low: round(b.low, 4),
      close: round(b.close, 4),
      volume_gold: round(vol.gold, 2),
      volume_units: round(vol.units, 2),
      trade_count: vol.trades,
      observation_count: b.n,
      no_new_data: b.n === 1 ? 1 : 0,
      n_components: b.nComponents,
      gold_open: b.goldOpen != null ? round(b.goldOpen, 2) : null,
      gold_close: b.goldClose != null ? round(b.goldClose, 2) : null,
      coverage_json: null
    });
  }

  const obsTimes = filtered.map((o) => Date.parse(o.ts)).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps = obsTimes.slice(1).map((t, i) => t - obsTimes[i]);
  const averageGapMinutes = gaps.length ? round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 60_000, 2) : null;
  const sortedGaps = gaps.slice().sort((a, b) => a - b);
  const medianGapMinutes = sortedGaps.length ? round(sortedGaps[Math.floor(sortedGaps.length / 2)] / 60_000, 2) : null;
  const gapCount = gaps.filter((g) => g > TF_MS[timeframe] * 1.5).length;

  return {
    bars,
    filtered,
    metadata: {
      observationsInRange: filtered.length,
      observationsTotal: observations.length,
      bars: bars.length,
      firstObservation: filtered[0]?.ts ?? null,
      lastObservation: filtered[filtered.length - 1]?.ts ?? null,
      firstBar: bars[0]?.bucket_start ?? null,
      lastBar: bars[bars.length - 1]?.bucket_start ?? null,
      averageGapMinutes,
      medianGapMinutes,
      gapCount
    }
  };
}

/** Constrói candles a partir das barras agregadas persistidas (para períodos maiores que a retenção crua). */
export function buildBarsFromStored(asset: AssetRow, timeframe: Timeframe, range: string): { bars: BarLike[]; timeframe: Timeframe; source: string; metadata: any } | null {
  let interval: "1h" | "1D" | "1W";
  let effective: Timeframe = timeframe;
  if (range === "7d") {
    if (timeframe === "1h" || timeframe === "4h") interval = "1h";
    else if (timeframe === "1D") interval = "1D";
    else if (timeframe === "1W") interval = "1W";
    else return null;
  } else if (range === "30d" || range === "90d" || range === "all") {
    if (timeframe === "1W") { interval = "1W"; effective = "1W"; }
    else { interval = "1D"; effective = "1D"; }
  } else {
    return null;
  }
  const rows = db.query(
    "SELECT bucket_start, open, high, low, close, volume_gold, volume_units, trade_count, no_new_data, n_components, gold_open, gold_close FROM market_bars WHERE asset_id = ? AND interval = ? ORDER BY bucket_start ASC"
  ).all(asset.id, interval) as any[];
  if (!rows.length) return null;
  const anchorMs = Date.parse(rows[rows.length - 1].bucket_start);
  const cutoff = PERIOD_MS[range] && Number.isFinite(anchorMs) ? anchorMs - PERIOD_MS[range] : null;
  const filtered = cutoff == null ? rows : rows.filter((r) => Date.parse(r.bucket_start) >= cutoff);
  if (!filtered.length) return null;

  const step = TF_MS[effective];
  const aggregate = interval === "1h" && effective === "4h";
  const buckets = new Map<number, any>();
  for (const r of filtered) {
    const ts = Date.parse(r.bucket_start);
    if (!Number.isFinite(ts)) continue;
    const key = aggregate ? Math.floor(ts / step) * step : ts;
    const cur = buckets.get(key);
    const gOpen = r.gold_open == null ? null : Number(r.gold_open);
    const gClose = r.gold_close == null ? null : Number(r.gold_close);
    if (!cur) {
      buckets.set(key, {
        bucket_start: new Date(key).toISOString(),
        open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close),
        volume_gold: Number(r.volume_gold) || 0, volume_units: Number(r.volume_units) || 0,
        trade_count: Number(r.trade_count) || 0, no_new_data: 0,
        n_components: Number(r.n_components) || 0, coverage_json: null, observation_count: 1,
        gold_open: Number.isFinite(gOpen) ? gOpen : null,
        gold_close: Number.isFinite(gClose) ? gClose : null
      });
    } else {
      cur.high = Math.max(cur.high, Number(r.high));
      cur.low = Math.min(cur.low, Number(r.low));
      cur.close = Number(r.close);
      cur.volume_gold += Number(r.volume_gold) || 0;
      cur.volume_units += Number(r.volume_units) || 0;
      cur.trade_count += Number(r.trade_count) || 0;
      cur.n_components = Number(r.n_components) || cur.n_components;
      cur.observation_count += 1;
      if (Number.isFinite(gOpen) && cur.gold_open == null) cur.gold_open = gOpen;
      if (Number.isFinite(gClose)) cur.gold_close = gClose;
    }
  }
  const bars = [...buckets.entries()].sort(([a], [b]) => a - b).map(([, b]) => ({
    ...b,
    open: round(b.open, 4), high: round(b.high, 4), low: round(b.low, 4), close: round(b.close, 4),
    volume_gold: round(b.volume_gold, 2), volume_units: round(b.volume_units, 2),
    gold_open: b.gold_open != null ? round(b.gold_open, 2) : null,
    gold_close: b.gold_close != null ? round(b.gold_close, 2) : null
  })) as BarLike[];
  return {
    bars,
    timeframe: effective,
    source: `market_bars (${interval})`,
    metadata: {
      observationsInRange: bars.length,
      observationsTotal: bars.length,
      bars: bars.length,
      firstObservation: filtered[0]?.bucket_start ?? null,
      lastObservation: filtered[filtered.length - 1]?.bucket_start ?? null,
      firstBar: bars[0]?.bucket_start ?? null,
      lastBar: bars[bars.length - 1]?.bucket_start ?? null,
      averageGapMinutes: null,
      medianGapMinutes: null,
      gapCount: 0
    }
  };
}

function timeframeAvailability(asset: AssetRow, observations: any[]) {
  return TIMEFRAMES.map((tf) => {
    const { bars } = buildBars(asset, tf, "all", observations);
    const singleObs = bars.filter((b) => (b.observation_count || 0) === 1).length;
    return {
      timeframe: tf,
      bars: bars.length,
      singleObservationBars: singleObs,
      available: bars.length > 0
    };
  });
}

function observedMarketCap(asset: AssetRow, latestObs: any | null) {
  const latestSnap = db.query("SELECT * FROM snapshots ORDER BY collected_at DESC LIMIT 1").get() as any;
  const metrics = latestSnap ? JSON.parse(latestSnap.metrics_json || "{}") : {};
  const asOf = latestSnap?.collected_at ?? null;
  if (asset.kind === "global") {
    const value = Number(metrics.totalGold ?? 0);
    return {
      available: value > 0,
      valueGold: value,
      label: "Capitalização observada (Global)",
      basis: "Ouro virtual observado em jogadores + cofres de towns + cofres de nações",
      formula: "capitalização observada = players.total + towns.total + nations.total",
      source: "snapshots.metrics_json · snapshot oficial mais recente",
      asOf
    };
  }
  if (asset.kind === "nation") {
    const row = db.query("SELECT balance FROM nations WHERE snapshot_id = ? AND name = ?").get(latestSnap?.id ?? -1, asset.display_name) as any;
    return {
      available: row != null,
      valueGold: Number(row?.balance ?? 0),
      label: "Cofre institucional observado",
      basis: "Saldo virtual da nação no snapshot mais recente",
      formula: "capitalização observada = nations.balance",
      source: "nations.balance · snapshot oficial mais recente",
      asOf
    };
  }
  if (asset.kind === "town") {
    const row = db.query("SELECT balance FROM towns WHERE snapshot_id = ? AND name = ?").get(latestSnap?.id ?? -1, asset.display_name) as any;
    return {
      available: row != null,
      valueGold: Number(row?.balance ?? 0),
      label: "Cofre da town observado",
      basis: "Saldo virtual da town no snapshot mais recente",
      formula: "capitalização observada = towns.balance",
      source: "towns.balance · snapshot oficial mais recente",
      asOf
    };
  }
  const items = db.query("SELECT price, amount, stock FROM shop_items WHERE shop_id = ? AND type = 'selling'").all(asset.shop_id || -1) as any[];
  const value = items.reduce((sum, it) => {
    const amount = Number(it.amount) || 0;
    const price = Number(it.price) || 0;
    const stock = Number(it.stock) || 0;
    return sum + (amount > 0 && price > 0 && stock > 0 ? (price / amount) * stock : 0);
  }, 0);
  return {
    available: true,
    valueGold: round(value, 2),
    label: "Valor de estoque anunciado",
    basis: "Preços e estoque anunciados pela loja (não são vendas realizadas)",
    formula: "Σ (preço unitário × estoque anunciado) para itens de venda",
    source: "shop_items · loja opt-in",
    asOf: latestObs?.ts ?? null
  };
}

function priceAnalysis() {
  const rows = db.query(
    `SELECT i.item, i.item_name, i.type, i.price, i.amount, i.stock, i.is_approximate, s.id AS shop_id,
            s.verification_status, s.source, s.status, s.directory_published
     FROM shop_items i JOIN shops s ON s.id = i.shop_id
     WHERE s.status = 'published' AND s.directory_published = 1`
  ).all() as any[];

  const groups = new Map<string, { item: string; item_name: string; type: string; prices: number[]; shops: Set<number>; verifiedShops: Set<number>; stock: number }>();
  for (const r of rows) {
    const price = Number(r.price) || 0;
    const amount = Number(r.amount) || 0;
    if (price <= 0 || amount <= 0) continue;
    const unit = price / amount;
    const key = `${r.item_name || r.item}::${r.type}`;
    if (!groups.has(key)) {
      groups.set(key, { item: r.item, item_name: r.item_name || r.item, type: r.type, prices: [], shops: new Set(), verifiedShops: new Set(), stock: 0 });
    }
    const g = groups.get(key)!;
    g.prices.push(unit);
    g.shops.add(r.shop_id);
    if (r.verification_status === "verified") g.verifiedShops.add(r.shop_id);
    g.stock += Number(r.stock) || 0;
  }

  const dispersion = [...groups.values()].map((g) => {
    const prices = g.prices.slice().sort((a, b) => a - b);
    const n = prices.length;
    const median = n % 2 ? prices[n >> 1] : (prices[(n >> 1) - 1] + prices[n >> 1]) / 2;
    const p25 = prices[Math.floor((n - 1) * 0.25)];
    const p75 = prices[Math.floor((n - 1) * 0.75)];
    const mean = prices.reduce((a, b) => a + b, 0) / n;
    const variance = prices.reduce((a, p) => a + (p - mean) ** 2, 0) / n;
    const std = Math.sqrt(variance);
    return {
      item: g.item,
      item_name: g.item_name,
      type: g.type,
      shops: g.shops.size,
      verifiedShops: g.verifiedShops.size,
      listings: n,
      stock: g.stock,
      median: round(median, 2),
      p25: round(p25, 2),
      p75: round(p75, 2),
      iqr: round(p75 - p25, 2),
      cvPct: mean > 0 ? round((std / mean) * 100, 2) : null,
      min: round(prices[0], 2),
      max: round(prices[n - 1], 2)
    };
  }).sort((a, b) => b.shops - a.shops || b.listings - a.listings);

  const priceObs = db.query(
    `SELECT item, item_name, type, unit_price, verification_status, source, observed_at, shop_id
     FROM item_price_observations ORDER BY observed_at ASC`
  ).all() as any[];

  const byDay = new Map<string, Map<string, { prices: number[]; items: string; shops: Set<number>; verifiedShops: Set<number> }>>();
  for (const r of priceObs) {
    const day = String(r.observed_at).slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, new Map());
    const dayMap = byDay.get(day)!;
    const key = `${r.item_name || r.item}::${r.type}`;
    if (!dayMap.has(key)) dayMap.set(key, { prices: [], items: r.item_name || r.item, shops: new Set(), verifiedShops: new Set() });
    const g = dayMap.get(key)!;
    g.prices.push(Number(r.unit_price));
    g.shops.add(r.shop_id);
    if (r.verification_status === "verified") g.verifiedShops.add(r.shop_id);
  }

  const days = [...byDay.keys()].sort();
  const dailySeries: Array<{ date: string; index: number; matchedItems: number; shops: number }> = [];
  if (days.length >= 2) {
    let indexValue = 100;
    days.forEach((day, dayIdx) => {
      const dayMap = byDay.get(day)!;
      const shops = new Set<number>();
      let verifiedShops = 0;
      dayMap.forEach((g) => g.shops.forEach((id) => shops.add(id)));
      const dayItems = [...dayMap.entries()].map(([key, g]) => ({
        key,
        median: g.prices.slice().sort((a, b) => a - b)[g.prices.length >> 1],
        verified: g.verifiedShops.size > 0,
        g
      }));
      const matched = dayIdx === 0 ? [] : dayItems.filter((it) => byDay.get(days[dayIdx - 1])?.has(it.key));
      if (dayIdx === 0) {
        if (shops.size >= 3 && dayItems.length >= 10) {
          dailySeries.push({ date: day, index: 100, matchedItems: dayItems.length, shops: shops.size });
        }
        return;
      }
      if (matched.length >= 10 && shops.size >= 3) {
        let logSum = 0;
        for (const it of matched) {
          const prevG = byDay.get(days[dayIdx - 1])!.get(it.key)!;
          const prevMedian = prevG.prices.slice().sort((a, b) => a - b)[prevG.prices.length >> 1];
          if (prevMedian > 0 && it.median > 0) logSum += Math.log(it.median / prevMedian);
        }
        indexValue *= Math.exp(logSum / matched.length);
        dailySeries.push({ date: day, index: round(indexValue, 4), matchedItems: matched.length, shops: shops.size });
      }
    });
  }

  const inflation = dailySeries.length >= 2
    ? {
        available: true,
        latestDate: dailySeries[dailySeries.length - 1].date,
        previousDate: dailySeries[dailySeries.length - 2].date,
        latestIndex: dailySeries[dailySeries.length - 1].index,
        previousIndex: dailySeries[dailySeries.length - 2].index,
        changePct: round(((dailySeries[dailySeries.length - 1].index / dailySeries[dailySeries.length - 2].index) - 1) * 100, 4),
        matchedItems: dailySeries[dailySeries.length - 1].matchedItems,
        shops: dailySeries[dailySeries.length - 1].shops
      }
    : {
        available: false,
        reason: priceObs.length === 0
          ? "Nenhuma observação histórica de preços registrada. O coletor gravará observações a cada sincronização de loja."
          : `Cobertura insuficiente: são necessários ao menos 2 dias com ≥10 itens pareados e ≥3 lojas (dias observados: ${days.length}).`,
        daysObserved: days.length,
        observations: priceObs.length
      };

  return {
    dispersion: {
      available: dispersion.length > 0,
      items: dispersion.slice(0, 120),
      totalItems: dispersion.length,
      reason: dispersion.length ? null : "Nenhum item anunciado em lojas publicadas no diretório.",
      source: "shop_items de lojas publicadas no diretório; preços anunciados, não transações"
    },
    priceIndex: {
      available: dailySeries.length >= 2,
      daily: dailySeries,
      minMatchedItems: 10,
      minShops: 3,
      formula: "Índice encadeado de Jevons: I_t = I_(t−1) × exp(mean(ln(p_i,t / p_i,t−1))) dos itens pareados",
      source: "item_price_observations (preços anunciados por loja)",
      reason: dailySeries.length >= 2 ? null : inflation.reason,
      observations: priceObs.length
    },
    inflation
  };
}

type GoldPoint = { t: number; v: number };

function lastGoldIndexAtOrBefore(series: GoldPoint[], x: number): number {
  let lo = 0, hi = series.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= x) { ans = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return ans;
}

function firstGoldIndexAtOrAfter(series: GoldPoint[], x: number): number {
  let lo = 0, hi = series.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t >= x) { ans = mid; hi = mid - 1; }
    else lo = mid + 1;
  }
  return ans;
}

function goldBalanceSeries(asset: AssetRow): GoldPoint[] {
  if (asset.kind === "shop") return [];
  if (asset.kind === "global") {
    const rows = db.query("SELECT collected_at, metrics_json FROM snapshots ORDER BY collected_at ASC").all() as any[];
    const map = new Map<number, number>();
    for (const r of rows) {
      let metrics: any = {};
      try { metrics = JSON.parse(r.metrics_json || "{}"); } catch {}
      const t = Date.parse(r.collected_at), v = Number(metrics.totalGold ?? 0);
      if (Number.isFinite(t) && Number.isFinite(v)) map.set(t, v);
    }
    const obsRows = db.query(
      "SELECT ts, gold_balance FROM market_observations WHERE asset_id = ? AND gold_balance IS NOT NULL ORDER BY ts ASC"
    ).all(asset.id) as any[];
    for (const r of obsRows) {
      const t = Date.parse(r.ts), v = Number(r.gold_balance);
      if (Number.isFinite(t) && Number.isFinite(v)) map.set(t, v);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
  }
  const table = asset.kind === "nation" ? "nations" : "towns";
  const ref = asset.ref_uuid && !asset.ref_uuid.startsWith("name:") ? asset.ref_uuid : null;
  const rows = ref
    ? db.query(
        `SELECT s.collected_at AS ts, x.balance AS balance
         FROM ${table} x JOIN snapshots s ON s.id = x.snapshot_id
         WHERE x.uuid = ? OR x.name = ?
         ORDER BY s.collected_at ASC`
      ).all(ref, asset.display_name) as any[]
    : db.query(
        `SELECT s.collected_at AS ts, x.balance AS balance
         FROM ${table} x JOIN snapshots s ON s.id = x.snapshot_id
         WHERE x.name = ?
         ORDER BY s.collected_at ASC`
      ).all(asset.display_name) as any[];
  if (asset.kind === "nation") {
    // Nations antigas: snapshots downsampleados (1/h, 1/d, 1/semana); últimas 24h: gold_balance das observações (5 min).
    const map = new Map<number, number>();
    for (const r of rows) {
      const t = Date.parse(r.ts);
      const v = Number(r.balance);
      if (Number.isFinite(t) && Number.isFinite(v)) map.set(t, v);
    }
    const obsRows = db.query(
      "SELECT ts, gold_balance FROM market_observations WHERE asset_id = ? AND gold_balance IS NOT NULL ORDER BY ts ASC"
    ).all(asset.id) as any[];
    for (const r of obsRows) {
      const t = Date.parse(r.ts);
      const v = Number(r.gold_balance);
      if (Number.isFinite(t) && Number.isFinite(v)) map.set(t, v);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
  }
  return rows
    .map((r) => ({ t: Date.parse(r.ts), v: Number(r.balance) || 0 }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
}

/** Calcula a variação líquida do saldo em ouro (ouro bruto) por barra para ativos macro. */
export function attachMacroGrossGold(asset: AssetRow, timeframe: Timeframe, bars: any[]): {
  bars: any[];
  totalChange: number | null;
  startBalance: number | null;
  endBalance: number | null;
} {
  if (asset.kind === "shop") {
    return { bars: bars.map((b) => ({ ...b })), totalChange: null, startBalance: null, endBalance: null };
  }
  if (asset.kind === "town") {
    // Towns não mantêm histórico em towns (só 2 snapshots): usa o saldo gravado nas observações/barras.
    if (!bars.length) return { bars, totalChange: null, startBalance: null, endBalance: null };
    let prevClose: number | null = null;
    let firstOpen: number | null = null;
    let lastClose: number | null = null;
    const enriched = bars.map((b) => {
      const gOpenRaw = b.gold_open == null ? null : Number(b.gold_open);
      const gCloseRaw = b.gold_close == null ? null : Number(b.gold_close);
      const gOpen = Number.isFinite(gOpenRaw) ? gOpenRaw : null;
      const gClose = Number.isFinite(gCloseRaw) ? gCloseRaw : null;
      if (gOpen == null && gClose == null) return { ...b, gross_gold: null };
      const open = gOpen ?? prevClose;
      const close = gClose ?? open;
      if (open == null || close == null) return { ...b, gross_gold: null };
      if (firstOpen == null) firstOpen = open;
      const delta = prevClose != null ? close - prevClose : close - open;
      prevClose = close;
      lastClose = close;
      return { ...b, gross_gold: round(delta, 2) };
    });
    const firstHasGold = bars[0]?.gold_open != null || bars[0]?.gold_close != null;
    const lastHasGold = bars[bars.length - 1]?.gold_open != null || bars[bars.length - 1]?.gold_close != null;
    if (!firstHasGold || !lastHasGold || firstOpen == null || lastClose == null) {
      return { bars: bars.map((b) => ({ ...b, gross_gold: null })), totalChange: null, startBalance: null, endBalance: null };
    }
    return { bars: enriched, totalChange: round(lastClose - firstOpen, 2), startBalance: round(firstOpen, 2), endBalance: round(lastClose, 2) };
  }
  const series = goldBalanceSeries(asset);
  if (!series.length) {
    return { bars: bars.map((b) => ({ ...b, gross_gold: null })), totalChange: null, startBalance: null, endBalance: null };
  }
  const step = TF_MS[timeframe];
  const firstStart = Date.parse(bars[0].bucket_start);
  const minBaselineT = firstStart - step * 2;
  const enriched = bars.map((b) => {
    const start = Date.parse(b.bucket_start);
    if (!Number.isFinite(start) || !Number.isFinite(step)) return { ...b, gross_gold: null };
    const end = start + step;
    const endIdx = lastGoldIndexAtOrBefore(series, end - 1);
    const firstInBucket = firstGoldIndexAtOrAfter(series, start);
    if (endIdx < 0 || firstInBucket < 0 || series[firstInBucket].t >= end) return { ...b, gross_gold: 0 };
    let baseIdx = lastGoldIndexAtOrBefore(series, start - 1);
    if (baseIdx < 0 || series[baseIdx].t < minBaselineT) baseIdx = firstInBucket;
    return { ...b, gross_gold: round(series[endIdx].v - series[baseIdx].v, 2) };
  });
  const lastEnd = Date.parse(bars[bars.length - 1].bucket_start) + step;
  let startIdx = lastGoldIndexAtOrBefore(series, firstStart - 1);
  if (startIdx < 0 || series[startIdx].t < minBaselineT) startIdx = firstGoldIndexAtOrAfter(series, firstStart);
  const endIdx = lastGoldIndexAtOrBefore(series, lastEnd - 1);
  const totalChange = startIdx >= 0 && endIdx >= 0 ? round(series[endIdx].v - series[startIdx].v, 2) : null;
  return {
    bars: enriched,
    totalChange,
    startBalance: startIdx >= 0 ? round(series[startIdx].v, 2) : null,
    endBalance: endIdx >= 0 ? round(series[endIdx].v, 2) : null
  };
}

export function getAssetAnalytics(tickerInput: string, timeframeInput: string | null, rangeInput: string | null, userId: number | null = null) {
  const ticker = tickerInput.toUpperCase();
  const requestedTimeframe = normalizeTimeframe(timeframeInput);
  const range = normalizeRange(rangeInput);
  const asset = getAssetByTicker(ticker);
  if (!asset) return null;

  const observations = db.query("SELECT * FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(asset.id) as any[];
  let built: any;
  let timeframe: Timeframe = requestedTimeframe;
  let sourceLabel = "API oficial EarthMC v4 · market_observations";
  let periodicityLabel = `barras agregadas em ${timeframe}; observações reais sem interpolação`;
  let storedUsed = false;
  // Intraday/24h (e 10m, que só existe no detalhe cru) usam observações;
  // 7d/30d/90d/all usam barras agregadas persistidas.
  if (range === "intraday" || range === "24h" || timeframe === "10m") {
    built = buildBars(asset, timeframe, range, observations);
  } else {
    const stored = buildBarsFromStored(asset, timeframe, range);
    if (stored) {
      built = { bars: stored.bars, metadata: stored.metadata };
      timeframe = stored.timeframe;
      sourceLabel = `API oficial EarthMC v4 · ${stored.source} (agregado)`;
      periodicityLabel = `barras agregadas em ${timeframe} a partir de market_bars; sem interpolação`;
      storedUsed = true;
    } else {
      built = buildBars(asset, timeframe, range, observations);
    }
  }
  let bars = built.bars;
  let grossGoldChange: number | null = null;
  let grossGoldStart: number | null = null;
  let grossGoldEnd: number | null = null;
  let grossGoldBasis: string | null = null;
  if (asset.kind !== "shop") {
    const enriched = attachMacroGrossGold(asset, timeframe, bars);
    bars = enriched.bars;
    grossGoldChange = enriched.totalChange;
    grossGoldStart = enriched.startBalance;
    grossGoldEnd = enriched.endBalance;
    if (grossGoldChange != null) grossGoldBasis = "observed_series";
    if (asset.kind === "town" && range === "all" && grossGoldChange == null) {
      try {
        const baseDims = JSON.parse(asset.base_dimensions_json || "{}");
        const curDims = JSON.parse(asset.latest_dimensions_json || "{}");
        const baseGold = Number(baseDims.institutional);
        const curGold = Number(curDims.institutional);
        if (Number.isFinite(baseGold) && Number.isFinite(curGold)) {
          grossGoldChange = round(curGold - baseGold, 2);
          grossGoldStart = round(baseGold, 2);
          grossGoldEnd = round(curGold, 2);
          grossGoldBasis = "base_to_latest";
        }
      } catch {}
    }
  }
  const indicators = computeAssetIndicators(bars);
  const rawLatest = observations[observations.length - 1] || null;
  const latestObs = rawLatest || (asset.latest_ts ? { ts: asset.latest_ts, level: asset.latest_level } : null);
  const latestSnap = db.query("SELECT * FROM snapshots ORDER BY collected_at DESC LIMIT 1").get() as any;
  const watchlisted = userId ? Boolean(db.query("SELECT 1 FROM market_watchlist WHERE user_id = ? AND asset_id = ?").get(userId, asset.id)) : false;
  const availableTimeframes = timeframeAvailability(asset, observations);
  let coverage: any = {};
  let dimensions: any = {};
  try { coverage = JSON.parse(asset.latest_coverage_json || "{}"); } catch {}
  try { dimensions = JSON.parse(asset.latest_dimensions_json || "{}"); } catch {}
  const marketCap = observedMarketCap(asset, latestObs);
  const dayChange = observations.length >= 2 && observations[observations.length - 2].level > 0
    ? ((latestObs.level / observations[observations.length - 2].level) - 1) * 100
    : 0;
  const hasGrossGold = asset.kind !== "shop"
    ? bars.some((b: any) => b.gross_gold != null)
    : bars.some((b: any) => Number(b.volume_gold || 0) > 0 || Number(b.trade_count || 0) > 0);

  return {
    generatedAt: nowIso(),
    asset: {
      id: asset.id,
      kind: asset.kind,
      ticker: asset.ticker,
      slug: asset.slug,
      name: asset.display_name,
      subtitle: asset.subtitle,
      status: asset.status,
      baseAt: asset.base_at,
      methodologyVersion: asset.methodology_version,
      isWatchlisted: watchlisted
    },
    timeframe,
    requestedTimeframe,
    range,
    level: latestObs?.level ?? null,
    changePct: round(dayChange, 2),
    lastObservationAt: latestObs?.ts ?? null,
    coverage,
    dimensions,
    bars,
    indicators,
    marketCap,
    metadata: {
      source: sourceLabel,
      periodicity: periodicityLabel,
      observationCount: observations.length,
      observationsInRange: storedUsed ? built.metadata.observationsInRange : built.metadata.observationsInRange,
      firstObservation: built.metadata.firstObservation,
      lastObservation: latestObs?.ts ?? null,
      firstBar: built.metadata.firstBar,
      lastBar: built.metadata.lastBar,
      averageGapMinutes: built.metadata.averageGapMinutes,
      medianGapMinutes: built.metadata.medianGapMinutes,
      gapCount: built.metadata.gapCount ?? 0,
      hasGrossGold,
      grossGoldMode: asset.kind === "shop" ? "sales" : "variation",
      grossGoldBasis,
      grossGoldChange,
      grossGoldStart,
      grossGoldEnd,
      hasRealVolume: hasGrossGold,
      availableTimeframes,
      snapshotDate: latestSnap?.collected_at ?? null,
      warnings: [
        built.metadata.gapCount > 0 ? `${built.metadata.gapCount} lacuna(s) temporal(is) entre observações: os candles mostram apenas buckets com dados reais.` : null,
        storedUsed ? "Período histórico servido a partir de barras agregadas persistidas; o detalhe cru cobre as últimas 24h." : null,
        asset.kind === "shop" && !hasGrossGold ? "Ouro bruto oculto: não há vendas reais de lojas verificadas opt-in neste período." : null,
        asset.kind !== "shop" && grossGoldChange == null ? "Ouro bruto indisponível: a série histórica de saldo em ouro deste ativo não cobre todo o período selecionado." : null,
        grossGoldBasis === "base_to_latest" ? "Ouro bruto calculado entre a base do índice e a última observação (série intermediária de saldo em ouro indisponível)." : null,
        asset.kind !== "shop" ? "Índice sintético em pontos (base 100); não é ação nem cotação em gold." : null
      ].filter(Boolean)
    }
  };
}

export function listAnalyticsAssets(url: URL, userId: number | null) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const kind = url.searchParams.get("kind") || "all";
  const sort = url.searchParams.get("sort") || "change";
  const watchlistOnly = url.searchParams.get("watchlist") === "1";
  const limit = Math.min(120, Math.max(1, Number(url.searchParams.get("limit") || 60)));
  const watchSet = new Set<string>();
  if (userId) {
    const w = db.query("SELECT a.ticker FROM market_watchlist w JOIN market_assets a ON a.id = w.asset_id WHERE w.user_id = ?").all(userId) as Array<{ ticker: string }>;
    w.forEach((r) => watchSet.add(r.ticker));
  }
  const kinds = kind !== "all" && ["global", "nation", "town", "shop"].includes(kind) ? [kind] : ["global", "nation", "town", "shop"];
  const rows = db.query(
    `SELECT a.id, a.kind, a.ticker, a.slug, a.display_name, a.subtitle, a.status,
            o.ts, o.level, a.latest_coverage_json, o.n_components,
            (SELECT level FROM market_observations WHERE asset_id = a.id ORDER BY ts DESC LIMIT 1 OFFSET 1) AS prev_level
     FROM market_assets a
     LEFT JOIN market_observations o ON o.id = (SELECT id FROM market_observations WHERE asset_id = a.id ORDER BY ts DESC LIMIT 1)
     WHERE a.status = 'active' AND a.kind IN (${kinds.map(() => "?").join(",")})`
  ).all(...kinds) as any[];
  let items = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    ticker: r.ticker,
    slug: r.slug,
    name: r.display_name,
    subtitle: r.subtitle,
    level: r.level != null ? Number(r.level) : null,
    changePct: r.level != null && r.prev_level != null && Number(r.prev_level) > 0 ? round(((Number(r.level) / Number(r.prev_level)) - 1) * 100, 2) : 0,
    ts: r.ts ?? null,
    nComponents: r.n_components ?? 0,
    coverage: (() => { try { return JSON.parse(r.latest_coverage_json || "{}"); } catch { return {}; } })(),
    watchlisted: watchSet.has(r.ticker)
  }));
  if (watchlistOnly) items = items.filter((it) => it.watchlisted);
  if (q) items = items.filter((it) => `${it.ticker} ${it.name} ${it.subtitle || ""}`.toLowerCase().includes(q));
  items.sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
    if (sort === "level") return (b.level ?? 0) - (a.level ?? 0);
    if (sort === "volume") return (b.nComponents ?? 0) - (a.nComponents ?? 0);
    return Math.abs(b.changePct) - Math.abs(a.changePct);
  });
  return {
    generatedAt: nowIso(),
    total: items.length,
    watchlistCount: items.filter((i) => i.watchlisted).length,
    items: items.slice(0, limit)
  };
}

export function heatmapData(scopeInput: string | null, limitInput: number | null = 120) {
  const scope = scopeInput === "town" ? "town" : "nation";
  const limit = Math.min(500, Math.max(1, limitInput || 120));
  const snaps = db.query("SELECT id, collected_at, source FROM snapshots ORDER BY collected_at DESC").all() as any[];
  if (!snaps.length) {
    return { available: false, scope, reason: "Nenhum snapshot disponível.", items: [] };
  }
  const latest = snaps[0];
  const table = scope === "nation" ? "nations" : "towns";
  const cols = scope === "nation"
    ? "name, balance, residents, towns, town_blocks"
    : "name, balance, residents, town_blocks, nation_name";

  // Referência de variação: snapshot mais próximo de 24h atrás (mesma fonte e com dados reais).
  // Se ainda não há 24h de histórico, usa o snapshot mais antigo disponível da mesma fonte.
  // Evita comparar com o snapshot de ~5 min antes, que deixa o heatmap quase todo zerado.
  const latestMs = Date.parse(latest.collected_at);
  const targetMs = latestMs - 24 * 3_600_000;
  const snapIdsWithData = new Set(
    (db.query(`SELECT DISTINCT snapshot_id FROM ${table}`).all() as any[]).map((r) => Number(r.snapshot_id))
  );
  const candidates = snaps.filter((s) => s.id !== latest.id && s.source === latest.source && snapIdsWithData.has(Number(s.id)));
  let prev: any = null;
  if (candidates.length) {
    const atOrBeforeTarget = candidates.find((s) => Date.parse(s.collected_at) <= targetMs);
    prev = atOrBeforeTarget || candidates[candidates.length - 1];
  }

  const latestRows = db.query(`SELECT ${cols} FROM ${table} WHERE snapshot_id = ? ORDER BY balance DESC`).all(latest.id) as any[];
  const prevRows = prev
    ? db.query(`SELECT name, balance FROM ${table} WHERE snapshot_id = ?`).all(prev.id) as any[]
    : [];
  const prevMap = new Map(prevRows.map((r) => [r.name, Number(r.balance) || 0]));
  const totalBalance = latestRows.reduce((sum, r) => sum + Math.max(0, Number(r.balance) || 0), 0);
  const shares = latestRows.map((r) => (totalBalance > 0 ? Math.max(0, Number(r.balance) || 0) / totalBalance : 0));
  const hhi = round(shares.reduce((s, v) => s + v * v, 0) * 10000, 2);
  const cr4 = round(shares.slice(0, 4).reduce((s, v) => s + v, 0) * 100, 2);
  const itemsAll = latestRows.map((r, i) => {
    const prevBalance = prevMap.get(r.name);
    const balance = Number(r.balance) || 0;
    return {
      name: r.name,
      nationName: scope === "town" ? (r.nation_name || "Sem nação") : null,
      balance,
      sharePct: round(shares[i] * 100, 4),
      changePct: prevBalance != null && prevBalance > 0 ? round(((balance / prevBalance) - 1) * 100, 2) : null,
      residents: Number(r.residents) || 0,
      towns: scope === "nation" ? Number(r.towns) || 0 : null,
      townBlocks: Number(r.town_blocks) || 0
    };
  });
  const comparisonBasis = prev ? (Date.parse(prev.collected_at) <= targetMs ? "24h" : "earliest_available") : null;
  return {
    available: true,
    scope,
    generatedAt: nowIso(),
    snapshotDate: latest.collected_at,
    previousSnapshotDate: prev?.collected_at ?? null,
    comparisonBasis,
    totalEntities: itemsAll.length,
    totalBalance: round(totalBalance, 2),
    hhi,
    cr4,
    effectiveN: hhi > 0 ? round(10000 / hhi, 2) : null,
    items: itemsAll.slice(0, limit),
    shown: Math.min(limit, itemsAll.length),
    reason: null
  };
}

export function economyAnalytics() {
  const snapshots = db.query("SELECT id, collected_at, source, metrics_json FROM snapshots ORDER BY collected_at ASC").all() as any[];
  const series = snapshots.map((s) => {
    const m = JSON.parse(s.metrics_json || "{}");
    return {
      ts: s.collected_at,
      totalGold: Number(m.totalGold ?? 0),
      playerWealth: Number(m.players?.total ?? 0),
      townWealth: Number(m.towns?.total ?? 0),
      nationWealth: Number(m.nations?.total ?? 0),
      gini: Number(m.players?.gini ?? 0),
      top10: Number(m.players?.top10 ?? 0),
      observedPlayers: Number(m.totalPlayersObserved ?? 0)
    };
  });
  const latest = series[series.length - 1] ?? null;
  const prev = series[series.length - 2] ?? null;
  const nations = heatmapData("nation", 1);
  const towns = heatmapData("town", 1);
  const prices = priceAnalysis();
  const global = getAssetByTicker("ETG");
  let globalVolatility: any = {
    available: false,
    reason: "Ativo global não encontrado.",
    returnsUsed: 0,
    minRequiredReturns: 10,
    valuePct: null
  };
  let globalObsCount = 0;
  if (global) {
    const obs = db.query("SELECT * FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(global.id) as any[];
    globalObsCount = obs.length;
    const storedDaily = buildBarsFromStored(global, "1D", "all");
    const builtToday = storedDaily ?? buildBars(global, "1D", "all", obs);
    const ind = computeAssetIndicators(builtToday.bars);
    globalVolatility = {
      ...ind.volatility,
      timeframe: "1D",
      range: "all",
      barsUsed: builtToday.bars.length,
      method: "desvio-padrão amostral dos retornos logarítmicos por barra; não anualizado"
    };
  }
  return {
    generatedAt: nowIso(),
    marketCap: {
      available: latest != null,
      totalGold: latest?.totalGold ?? 0,
      changePct: latest && prev && prev.totalGold > 0 ? round(((latest.totalGold / prev.totalGold) - 1) * 100, 2) : null,
      breakdown: latest ? { players: latest.playerWealth, towns: latest.townWealth, nations: latest.nationWealth } : null,
      asOf: latest?.ts ?? null,
      formula: "players.total + towns.total + nations.total (ouro virtual observado)",
      source: "snapshots.metrics_json"
    },
    globalEvolution: {
      available: series.length > 0,
      series,
      observations: series.length,
      periodsPerWeek: 1,
      note: "Snapshots históricos reais; sem interpolação entre datas."
    },
    concentration: {
      nations: { available: nations.available, hhi: nations.hhi, cr4: nations.cr4, effectiveN: nations.effectiveN, entities: nations.totalEntities, asOf: nations.snapshotDate, formula: "HHI = Σ(share_i²) × 10.000; CR4 = soma das 4 maiores participações" },
      towns: { available: towns.available, hhi: towns.hhi, cr4: towns.cr4, effectiveN: towns.effectiveN, entities: towns.totalEntities, asOf: towns.snapshotDate, formula: "HHI = Σ(share_i²) × 10.000; CR4 = soma das 4 maiores participações" }
    },
    volatility: {
      global: { ...globalVolatility, observationsTotal: globalObsCount }
    },
    prices: {
      dispersion: prices.dispersion,
      priceIndex: prices.priceIndex,
      inflation: prices.inflation
    }
  };
}

export function macroAnalytics() {
  const snaps = db.query(
    `SELECT s.id, s.collected_at, s.source, s.metrics_json
     FROM snapshots s
     WHERE EXISTS (SELECT 1 FROM nations n WHERE n.snapshot_id = s.id)
     ORDER BY s.collected_at ASC`
  ).all() as any[];
  const snapshots = snaps.map((snap) => {
    const rows = db.query(
      "SELECT name, balance, residents, towns, town_blocks FROM nations WHERE snapshot_id = ? ORDER BY balance DESC"
    ).all(snap.id) as any[];
    let metrics: any = {};
    try { metrics = JSON.parse(snap.metrics_json || "{}"); } catch {}
    return {
      id: snap.id,
      ts: snap.collected_at,
      source: snap.source,
      metrics: {
        totalGold: Number(metrics.totalGold ?? 0),
        giniPlayers: Number(metrics.players?.gini ?? 0),
        playersObserved: Number(metrics.totalPlayersObserved ?? 0)
      },
      nations: rows.map((n) => ({
        name: String(n.name),
        balance: Math.max(0, Number(n.balance) || 0),
        residents: Number(n.residents) || 0,
        towns: Number(n.towns) || 0,
        townBlocks: Number(n.town_blocks) || 0
      }))
    };
  });
  return {
    generatedAt: nowIso(),
    source: "snapshots oficiais EarthMC v4 · tabela nations",
    snapshots,
    periods: [
      { key: "7D", days: 7, label: "7D" },
      { key: "30D", days: 30, label: "30D" },
      { key: "90D", days: 90, label: "90D" },
      { key: "all", days: null, label: "Tudo" }
    ]
  };
}

export function publicMarketPreview() {
  const global = db.query("SELECT * FROM market_assets WHERE kind = 'global' LIMIT 1").get() as AssetRow | null;
  if (!global) return { ready: false };
  const obs = db.query("SELECT * FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(global.id) as any[];
  let timeframe: Timeframe = "10m";
  let range = "intraday";
  let built = buildBars(global, timeframe, range, obs);
  if (!built.bars.length) {
    timeframe = "1D";
    range = "all";
    built = buildBars(global, timeframe, range, obs);
  }
  const latestSnap = db.query("SELECT * FROM snapshots ORDER BY collected_at DESC LIMIT 1").get() as any;
  const m = latestSnap ? JSON.parse(latestSnap.metrics_json || "{}") : {};
  const latestObs = obs[obs.length - 1] || null;
  return {
    ready: Boolean(latestSnap),
    asset: { ticker: global.ticker, name: global.display_name, subtitle: global.subtitle },
    timeframe,
    range,
    bars: built.bars,
    metadata: built.metadata,
    summary: {
      snapshotDate: latestSnap?.collected_at ?? null,
      totalGold: Number(m.totalGold ?? 0),
      playersObserved: Number(m.totalPlayersObserved ?? 0),
      gini: Number(m.players?.gini ?? 0),
      top10: Number(m.players?.top10 ?? 0),
      nations: Number(m.nations?.count ?? 0),
      towns: Number(m.towns?.count ?? 0),
      latestLevel: latestObs?.level ?? null,
      latestAt: latestObs?.ts ?? null
    },
    source: "API oficial EarthMC v4 · snapshots e observações reais (coleta ~5 min)"
  };
}
