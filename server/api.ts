import { db, nowIso, getState, setState } from "./db";
import { getUser, isAdminUser, publicUser, type User } from "./auth";
import { getCollectorStatus, runCollection } from "./collector";
import { attachMacroGrossGold, buildBars, buildBarsFromStored, getAssetAnalytics, heatmapData, listAnalyticsAssets, economyAnalytics, macroAnalytics, publicMarketPreview } from "./analytics";
import { connectPlayer, EarthMcError, syncConnectionShops } from "./earthmc";
import { uploadShopImage } from "./uploads";
import { ensureShopAsset, getAssetByTicker, rebuildBarsForAsset, refreshShopObservation, type AssetRow } from "./bolsa";
import {
  createManualShop,
  deleteReview,
  deleteShop,
  getOwnedShops,
  getPublicShop,
  getPublicShopById,
  listPublicShops,
  respondReview,
  setShopVerification,
  setShopVisibility,
  updateShop,
  upsertReview
} from "./shops";

export const json = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...(init.headers || {}) }
  });

const err = (message: string, status = 400) => json({ error: message }, { status });

async function readJson(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

async function requireUser(req: Request): Promise<User> {
  const u = await getUser(req);
  if (!u) throw Object.assign(new Error("Faça login para continuar."), { status: 401 });
  return u;
}

function parsePeriod(period: string | null): { ms: number; label: string } | null {
  switch (period) {
    case "24h": return { ms: 86400_000, label: "24h" };
    case "7d": return { ms: 7 * 86400_000, label: "7d" };
    case "30d": return { ms: 30 * 86400_000, label: "30d" };
    case "90d": return { ms: 90 * 86400_000, label: "90d" };
    case "intraday":
      return null;
    case "all":
    case null:
    case "":
      return null;
    default: return { ms: 30 * 86400_000, label: "30d" };
  }
}

function fmtPeriod(period: string | null) {
  return period && ["24h", "7d", "30d", "90d", "intraday", "all"].includes(period) ? period : "all";
}

// ---------- Overview / rankings / explorer ----------

function latestSnapshot() {
  return db.query("SELECT * FROM snapshots ORDER BY collected_at DESC LIMIT 1").get() as any;
}

function overviewHandler() {
  const snap = latestSnapshot();
  if (!snap) return { ready: false };
  const server = db.query("SELECT * FROM server_stats WHERE snapshot_id = ?").get(snap.id) as any;
  const metrics = JSON.parse(snap.metrics_json || "{}");
  const history = db.query("SELECT id, collected_at, metrics_json FROM snapshots ORDER BY collected_at ASC").all() as any[];
  const series = history.map((h) => {
    const m = JSON.parse(h.metrics_json || "{}");
    return {
      ts: h.collected_at,
      totalGold: m.totalGold ?? 0,
      playerWealth: m.players?.total ?? 0,
      townWealth: m.towns?.total ?? 0,
      nationWealth: m.nations?.total ?? 0,
      gini: m.players?.gini ?? 0,
      top1: m.players?.top1 ?? 0,
      top10: m.players?.top10 ?? 0,
      median: m.players?.median ?? 0,
      observed: m.totalPlayersObserved ?? 0
    };
  });
  const topPlayers = db.query("SELECT name, balance, town_name, nation_name FROM players WHERE snapshot_id = ? ORDER BY balance DESC LIMIT 6").all(snap.id);
  const topNations = db.query("SELECT name, balance, residents, towns, town_blocks FROM nations WHERE snapshot_id = ? ORDER BY balance DESC LIMIT 6").all(snap.id);
  const topTowns = db.query("SELECT name, balance, residents, town_blocks, nation_name FROM towns WHERE snapshot_id = ? ORDER BY balance DESC LIMIT 6").all(snap.id);
  const globalAsset = getAssetByTicker("ETG");
  const globalObs = globalAsset
    ? db.query("SELECT ts, level FROM market_observations WHERE asset_id = ? ORDER BY ts DESC LIMIT 2").all(globalAsset.id) as any[]
    : [];
  return {
    ready: true,
    snapshot: { id: snap.id, collectedAt: snap.collected_at, source: snap.source },
    server: {
      version: server?.version,
      online: server?.online,
      maxPlayers: server?.max_players,
      residents: server?.residents,
      nomads: server?.nomads,
      towns: server?.towns,
      nations: server?.nations,
      townBlocks: server?.town_blocks
    },
    metrics,
    series,
    topPlayers,
    topNations,
    topTowns,
    globalIndex: globalAsset && globalObs[0] ? { ticker: globalAsset.ticker, name: globalAsset.display_name, level: globalObs[0].level, ts: globalObs[0].ts, coverage: JSON.parse(globalAsset.latest_coverage_json || "{}") } : null,
    collector: getCollectorStatus()
  };
}

function rankingsHandler(url: URL) {
  const snap = latestSnapshot();
  if (!snap) return { ready: false };
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 10)));
  const topPlayers = db.query("SELECT name, balance, town_name, nation_name FROM players WHERE snapshot_id = ? ORDER BY balance DESC LIMIT ?").all(snap.id, limit);
  const topTowns = db.query("SELECT name, balance, residents, town_blocks, nation_name, mayor_name, is_public FROM towns WHERE snapshot_id = ? ORDER BY balance DESC LIMIT ?").all(snap.id, limit);
  const topNations = db.query("SELECT name, balance, residents, towns, town_blocks, capital, king FROM nations WHERE snapshot_id = ? ORDER BY balance DESC LIMIT ?").all(snap.id, limit);
  const nationsPerCapita = db.query(
    "SELECT name, balance, residents, towns, town_blocks, ROUND((balance * 1.0 / residents)::numeric, 2) AS value FROM nations WHERE snapshot_id = ? AND residents > 0 ORDER BY value DESC LIMIT ?"
  ).all(snap.id, limit);
  const nationsPerBlock = db.query(
    "SELECT name, balance, residents, town_blocks, ROUND((balance * 1.0 / town_blocks)::numeric, 2) AS value FROM nations WHERE snapshot_id = ? AND town_blocks > 0 ORDER BY value DESC LIMIT ?"
  ).all(snap.id, limit);
  const townsPerBlock = db.query(
    "SELECT name, balance, residents, town_blocks, nation_name, ROUND((balance * 1.0 / town_blocks)::numeric, 2) AS value FROM towns WHERE snapshot_id = ? AND town_blocks > 0 ORDER BY value DESC LIMIT ?"
  ).all(snap.id, limit);
  return { ready: true, snapshot: snap.collected_at, topPlayers, topTowns, topNations, nationsPerCapita, nationsPerBlock, townsPerBlock };
}

function explorerHandler(url: URL) {
  const snap = latestSnapshot();
  if (!snap) return { ready: false };
  const type = url.searchParams.get("type") || "players";
  const q = (url.searchParams.get("q") || "").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage") || 25)));
  const sortParam = url.searchParams.get("sort") || "balance";
  const offset = (page - 1) * perPage;
  if (type === "towns") {
    const sortMap: Record<string, string> = { balance: "balance", residents: "residents", town_blocks: "town_blocks", name: "name" };
    const sort = sortMap[sortParam] || "balance";
    const where = q ? "AND name LIKE ?" : "";
    const args = q ? [snap.id, `%${q}%`] : [snap.id];
    const total = (db.query(`SELECT COUNT(*) AS n FROM towns WHERE snapshot_id = ? ${where}`).get(...args) as any).n;
    const items = db.query(
      `SELECT name, uuid, balance, residents, town_blocks, max_town_blocks, nation_name, mayor_name, is_public
       FROM towns WHERE snapshot_id = ? ${where} ORDER BY ${sort} ${sort === "name" ? "ASC" : "DESC"} LIMIT ? OFFSET ?`
    ).all(...args, perPage, offset);
    return { ready: true, type, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), items };
  }
  if (type === "nations") {
    const sortMap: Record<string, string> = { balance: "balance", residents: "residents", towns: "towns", town_blocks: "town_blocks", name: "name" };
    const sort = sortMap[sortParam] || "balance";
    const where = q ? "AND name LIKE ?" : "";
    const args = q ? [snap.id, `%${q}%`] : [snap.id];
    const total = (db.query(`SELECT COUNT(*) AS n FROM nations WHERE snapshot_id = ? ${where}`).get(...args) as any).n;
    const items = db.query(
      `SELECT name, uuid, balance, residents, towns, town_blocks, capital, king,
         CASE WHEN residents > 0 THEN ROUND((balance * 1.0 / residents)::numeric, 2) ELSE 0 END AS per_capita
       FROM nations WHERE snapshot_id = ? ${where} ORDER BY ${sort} ${sort === "name" ? "ASC" : "DESC"} LIMIT ? OFFSET ?`
    ).all(...args, perPage, offset);
    return { ready: true, type, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), items };
  }
  const where = q ? "AND name LIKE ?" : "";
  const args = q ? [snap.id, `%${q}%`] : [snap.id];
  const total = (db.query(`SELECT COUNT(*) AS n FROM players WHERE snapshot_id = ? ${where}`).get(...args) as any).n;
  const sort = sortParam === "name" ? "name" : "balance";
  const items = db.query(
    `SELECT name, uuid, balance, num_friends, town_name, nation_name FROM players WHERE snapshot_id = ? ${where}
     ORDER BY ${sort} ${sort === "name" ? "ASC" : "DESC"} LIMIT ? OFFSET ?`
  ).all(...args, perPage, offset);
  return { ready: true, type, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), items };
}

// ---------- Bolsa ----------

function assetBars(asset: AssetRow, period: string | null) {
  const p = period || "all";
  const enrich = (bars: any[], timeframe: "10m" | "1h" | "4h" | "1D" | "1W") =>
    asset.kind === "shop" ? bars : attachMacroGrossGold(asset, timeframe, bars).bars;
  if (p === "intraday" || p === "24h") {
    const obs = db.query("SELECT ts, level, n_components, gold_balance FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(asset.id) as any[];
    const tf = p === "intraday" ? "10m" : "1h";
    const bars = buildBars(asset, tf, p, obs).bars;
    if (bars.length) {
      const out = enrich(bars, tf);
      return { bars: out, anchor: out[out.length - 1].bucket_start as string };
    }
  }
  if (p === "7d") {
    const stored = buildBarsFromStored(asset, "1h", "7d");
    if (stored?.bars.length) {
      const out = enrich(stored.bars, stored.timeframe);
      return { bars: out, anchor: out[out.length - 1].bucket_start as string };
    }
  }
  if (p === "30d" || p === "90d" || p === "all") {
    const stored = buildBarsFromStored(asset, "1D", p);
    if (stored?.bars.length) {
      const out = enrich(stored.bars, stored.timeframe);
      return { bars: out, anchor: out[out.length - 1].bucket_start as string };
    }
  }
  const all = db.query("SELECT bucket_start, open, high, low, close, volume_gold, volume_units, trade_count, no_new_data, n_components, gold_open, gold_close FROM market_bars WHERE asset_id = ? AND interval = '1h' ORDER BY bucket_start ASC").all(asset.id) as any[];
  if (!all.length) return { bars: [], anchor: null as string | null };
  const anchor = all[all.length - 1].bucket_start as string;
  const per = parsePeriod(period);
  const start = per ? new Date(new Date(anchor).getTime() - per.ms).toISOString() : null;
  let bars = start ? all.filter((b) => b.bucket_start >= start) : all;
  bars = enrich(bars, "1h");
  return { bars, anchor };
}

function bolsaOverview(url: URL, user: User | null) {
  const scope = url.searchParams.get("scope") || "global";
  const period = fmtPeriod(url.searchParams.get("period"));
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const sort = url.searchParams.get("sort") || "change";
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(60, Math.max(1, Number(url.searchParams.get("perPage") || 24)));
  const kinds = scope === "global" ? ["global"] : scope === "nation" ? ["nation"] : scope === "town" ? ["town"] : scope === "shop" ? ["shop"] : ["global", "nation", "town", "shop"];
  const assets = db.query(`SELECT * FROM market_assets WHERE status = 'active' AND kind IN (${kinds.map(() => "?").join(",")})`).all(...kinds) as any[];
  const filtered = q ? assets.filter((a) => `${a.ticker} ${a.display_name} ${a.subtitle || ""}`.toLowerCase().includes(q)) : assets;
  const ids = filtered.map((a) => a.id);
  const obsByAsset = new Map<number, any[]>();
  if (ids.length) {
    const rows = db.query(`SELECT asset_id, ts, level, n_components FROM market_observations WHERE asset_id IN (${ids.map(() => "?").join(",")}) ORDER BY ts ASC`).all(...ids) as any[];
    for (const o of rows) {
      if (!obsByAsset.has(o.asset_id)) obsByAsset.set(o.asset_id, []);
      obsByAsset.get(o.asset_id)!.push(o);
    }
  }
  // Carrega as barras de todos os ativos do escopo em uma única consulta (evita 2 queries por ativo).
  const barsByAsset = new Map<number, { h: any[]; d: any[] }>();
  if (ids.length) {
    const barRows = db.query(
      `SELECT asset_id, interval, bucket_start, open, close, volume_gold, no_new_data, trade_count
       FROM market_bars WHERE interval IN ('1h', '1D') AND asset_id IN (${ids.map(() => "?").join(",")})
       ORDER BY asset_id ASC, interval ASC, bucket_start ASC`
    ).all(...ids) as any[];
    for (const b of barRows) {
      if (!barsByAsset.has(b.asset_id)) barsByAsset.set(b.asset_id, { h: [], d: [] });
      const entry = barsByAsset.get(b.asset_id)!;
      if (b.interval === "1D") entry.d.push(b); else entry.h.push(b);
    }
  }
  const watchSet = new Set<string>();
  if (user) {
    const w = db.query("SELECT a.ticker FROM market_watchlist w JOIN market_assets a ON a.id = w.asset_id WHERE w.user_id = ?").all(user.id) as Array<{ ticker: string }>;
    for (const r of w) watchSet.add(r.ticker);
  }
  const p = parsePeriod(period);
  // Ouro bruto dos ativos macro = variação líquida do saldo em ouro entre a referência do período e o snapshot mais recente.
  const nationLatest = new Map<string, number>();
  const nationRef = new Map<string, number>();
  const townLatest = new Map<string, number>();
  const townRef = new Map<string, number>();
  let globalGoldChange: number | null = null;
  {
    const snaps = db.query("SELECT id, collected_at, source, metrics_json FROM snapshots ORDER BY collected_at DESC").all() as any[];
    if (snaps.length && kinds.some((k) => k !== "shop")) {
      const latestSnap = snaps[0];
      const latestMs = Date.parse(latestSnap.collected_at);
      const sameSource = snaps.filter((x) => x.id !== latestSnap.id && x.source === latestSnap.source);
      const pickRef = (pool: any[]) => {
        if (!pool.length) return null;
        if (period === "all") return pool[pool.length - 1];
        const targetMs = period === "intraday"
          ? (() => { const d = new Date(latestMs); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); })()
          : latestMs - (p?.ms ?? 30 * 86400_000);
        return pool.find((x) => Date.parse(x.collected_at) <= targetMs) || pool[pool.length - 1] || null;
      };
      const ref = pickRef(sameSource);
      const nationSnapIds = kinds.includes("nation")
        ? new Set((db.query("SELECT DISTINCT snapshot_id FROM nations").all() as any[]).map((r) => Number(r.snapshot_id)))
        : new Set<number>();
      const nationRefSnap = kinds.includes("nation") ? pickRef(sameSource.filter((x) => nationSnapIds.has(Number(x.id)))) : null;
      const totalOf = (snap: any) => {
        let m: any = {};
        try { m = JSON.parse(snap?.metrics_json || "{}"); } catch {}
        const v = Number(m.totalGold);
        return Number.isFinite(v) ? v : null;
      };
      if (ref) {
        const lt = totalOf(latestSnap), rt = totalOf(ref);
        if (lt != null && rt != null) globalGoldChange = Math.round((lt - rt) * 100) / 100;
        if (kinds.includes("town")) {
          const rows = db.query("SELECT snapshot_id, name, balance FROM towns WHERE snapshot_id IN (?, ?)").all(latestSnap.id, ref.id) as any[];
          for (const r of rows) {
            const map = Number(r.snapshot_id) === Number(latestSnap.id) ? townLatest : townRef;
            map.set(String(r.name), Number(r.balance) || 0);
          }
        }
      }
      if (nationRefSnap) {
        const rows = db.query("SELECT snapshot_id, name, balance FROM nations WHERE snapshot_id IN (?, ?)").all(latestSnap.id, nationRefSnap.id) as any[];
        for (const r of rows) {
          const map = Number(r.snapshot_id) === Number(latestSnap.id) ? nationLatest : nationRef;
          map.set(String(r.name), Number(r.balance) || 0);
        }
      }
    }
  }
  const decorated = filtered.map((a) => {
    const obs = obsByAsset.get(a.id) || [];
    const latest = obs[obs.length - 1] || null;
    if (!latest) return null;
    const anchorMs = new Date(latest.ts).getTime();
    const entry = barsByAsset.get(a.id) || { h: [], d: [] };
    const assetBars = entry.h;
    const lastBar = assetBars.length ? assetBars[assetBars.length - 1] : null;
    // Variação do índice = nível mais recente vs primeira observação/barra disponível no período selecionado.
    let baseLevel: number | null = null;
    let baseTs: string | null = null;
    if (period === "intraday") {
      const d = new Date(latest.ts);
      const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      const dayObs = obs.filter((o) => Date.parse(o.ts) >= dayStart);
      baseLevel = dayObs.length ? Number(dayObs[0].level) : Number(latest.level);
      baseTs = dayObs.length ? dayObs[0].ts : latest.ts;
    } else if (period === "24h") {
      const cutoff = anchorMs - 24 * 3_600_000;
      const inRange = obs.filter((o) => Date.parse(o.ts) >= cutoff);
      baseLevel = inRange.length ? Number(inRange[0].level) : (obs[0] ? Number(obs[0].level) : Number(latest.level));
      baseTs = inRange.length ? inRange[0].ts : (obs[0]?.ts ?? latest.ts);
    } else if (period === "7d") {
      const cutoff = anchorMs - 7 * 86_400_000;
      const bars = entry.h.filter((b) => Date.parse(b.bucket_start) >= cutoff);
      baseLevel = bars.length ? Number(bars[0].open) : (obs[0] ? Number(obs[0].level) : Number(latest.level));
      baseTs = bars.length ? bars[0].bucket_start : (obs[0]?.ts ?? latest.ts);
    } else {
      const cutoff = p ? anchorMs - p.ms : -Infinity;
      const bars = entry.d.filter((b) => Date.parse(b.bucket_start) >= cutoff);
      baseLevel = bars.length ? Number(bars[0].open) : (entry.h[0] ? Number(entry.h[0].open) : (obs[0] ? Number(obs[0].level) : Number(latest.level)));
      baseTs = bars.length ? bars[0].bucket_start : (entry.h[0]?.bucket_start ?? obs[0]?.ts ?? latest.ts);
    }
    const changePct = baseLevel && baseLevel > 0 ? ((Number(latest.level) / baseLevel) - 1) * 100 : 0;
    const coverage = JSON.parse(a.latest_coverage_json || "{}");
    const volumeCutoff = anchorMs - (p?.ms ?? 30 * 86400_000);
    let volumeGold = 0;
    let trades = 0;
    let grossGoldChange: number | null = null;
    if (a.kind === "shop") {
      for (const b of assetBars) {
        if (Date.parse(b.bucket_start) >= volumeCutoff) {
          volumeGold += Number(b.volume_gold) || 0;
          trades += Number(b.trade_count) || 0;
        }
      }
    } else if (a.kind === "global") {
      grossGoldChange = globalGoldChange;
      volumeGold = grossGoldChange ?? 0;
    } else {
      const latestMap = a.kind === "nation" ? nationLatest : townLatest;
      const refMap = a.kind === "nation" ? nationRef : townRef;
      const latestBal = latestMap.get(String(a.display_name));
      const refBal = refMap.get(String(a.display_name));
      grossGoldChange = latestBal != null && refBal != null ? Math.round((latestBal - refBal) * 100) / 100 : null;
      if (grossGoldChange == null && a.kind === "town" && period === "all") {
        try {
          const baseDims = JSON.parse(a.base_dimensions_json || "{}");
          const curDims = JSON.parse(a.latest_dimensions_json || "{}");
          const baseGold = Number(baseDims.institutional);
          const curGold = Number(curDims.institutional);
          if (Number.isFinite(baseGold) && Number.isFinite(curGold)) grossGoldChange = Math.round((curGold - baseGold) * 100) / 100;
        } catch {}
      }
      volumeGold = grossGoldChange ?? 0;
    }
    return {
      id: a.id,
      kind: a.kind,
      ticker: a.ticker,
      slug: a.slug,
      name: a.display_name,
      subtitle: a.subtitle,
      status: a.status,
      baseAt: a.base_at,
      level: latest.level,
      ts: latest.ts,
      changePct: Math.round(changePct * 100) / 100,
      changeFrom: baseTs ?? latest.ts,
      coverage,
      nComponents: latest.n_components,
      volumeGold,
      grossGoldChange,
      trades,
      watchlisted: watchSet.has(a.ticker),
      latestBar: lastBar ?? null
    };
  }).filter(Boolean) as any[];
  decorated.sort((a, b) => {
    if (sort === "level") return b.level - a.level;
    if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
    if (sort === "volume") return b.volumeGold - a.volumeGold;
    if (sort === "size") return (b.coverage?.residents || 0) - (a.coverage?.residents || 0);
    return b.changePct - a.changePct;
  });
  const total = decorated.length;
  const items = decorated.slice((page - 1) * perPage, page * perPage);
  const positive = decorated.filter((d) => d.changePct > 0.0001).length;
  const negative = decorated.filter((d) => d.changePct < -0.0001).length;
  const flat = decorated.length - positive - negative;
  const global = getAssetByTicker("ETG");
  let globalCard: any = null;
  if (global) {
    const gBars = assetBars(global, period);
    const gObs = db.query("SELECT ts, level FROM market_observations WHERE asset_id = ? ORDER BY ts DESC LIMIT 2").all(global.id) as any[];
    const latest = gObs[0];
    const prev = gObs[1];
    globalCard = latest ? {
      ticker: global.ticker,
      name: global.display_name,
      level: latest.level,
      ts: latest.ts,
      changePct: gBars.bars.length >= 2
        ? Math.round(((gBars.bars[gBars.bars.length - 1].close / gBars.bars[0].close) - 1) * 10000) / 100
        : prev && prev.level > 0 ? Math.round(((latest.level / prev.level) - 1) * 10000) / 100 : 0,
      coverage: JSON.parse(global.latest_coverage_json || "{}"),
      bars: gBars.bars
    } : null;
  }
  const counts = { global: 0, nation: 0, town: 0, shop: 0 } as Record<string, number>;
  for (const d of decorated) counts[d.kind] = (counts[d.kind] || 0) + 1;
  const totalVolume = decorated.reduce((acc, d) => acc + (d.kind === "shop" ? (d.volumeGold || 0) : 0), 0);
  const topGainers = decorated.slice().sort((a, b) => b.changePct - a.changePct).slice(0, 5);
  const topLosers = decorated.slice().sort((a, b) => a.changePct - b.changePct).slice(0, 5);
  const watchlist = decorated.filter((d) => d.watchlisted).slice(0, 6);
  return {
    scope,
    period,
    global: globalCard,
    breadth: { up: positive, down: negative, flat, total: decorated.length },
    counts,
    totalVolume: Math.round(totalVolume * 100) / 100,
    topGainers,
    topLosers,
    watchlist,
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
    items,
    updatedAt: new Date().toISOString()
  };
}

function bolsaAsset(ticker: string, url: URL, user: User | null) {
  const asset = getAssetByTicker(ticker);
  if (!asset) return null;
  const period = fmtPeriod(url.searchParams.get("period"));
  const obs = db.query("SELECT ts, level, n_components, gold_balance FROM market_observations WHERE asset_id = ? ORDER BY ts ASC").all(asset.id) as any[];
  const barsInfo = assetBars(asset, period);
  const latest = obs[obs.length - 1] || (asset.latest_ts ? { ts: asset.latest_ts, level: asset.latest_level } : null);
  const prev = obs[obs.length - 2] || null;
  const focus = latest;
  let changePct = 0;
  let changeFrom: string | null = null;
  if (barsInfo.bars.length >= 2) {
    const first = barsInfo.bars[0];
    const last = barsInfo.bars[barsInfo.bars.length - 1];
    changePct = first.close > 0 ? ((last.close / first.close) - 1) * 100 : 0;
    changeFrom = first.bucket_start;
  } else if (focus && prev && prev.level > 0) {
    changePct = ((focus.level / prev.level) - 1) * 100;
    changeFrom = prev.ts;
  }
  let shopItems: any[] = [];
  let topComponents: any[] = [];
  if (asset.kind === "shop" && asset.shop_id) {
    shopItems = db.query("SELECT item, item_name, type, price, amount, stock, is_approximate, updated_at FROM shop_items WHERE shop_id = ? ORDER BY type DESC, item_name COLLATE NOCASE").all(asset.shop_id) as any[];
  }
  if (asset.kind === "global") {
    const snap = latestSnapshot();
    if (snap) topComponents = db.query("SELECT name, balance, residents, towns, town_blocks FROM nations WHERE snapshot_id = ? ORDER BY balance DESC LIMIT 8").all(snap.id) as any[];
  } else if (asset.kind === "nation") {
    const snap = latestSnapshot();
    if (snap) topComponents = db.query("SELECT name, balance, residents, town_blocks, nation_name FROM towns WHERE snapshot_id = ? AND nation_name = ? ORDER BY balance DESC LIMIT 8").all(snap.id, asset.display_name) as any[];
  } else if (asset.kind === "town") {
    const snap = latestSnapshot();
    if (snap) topComponents = db.query("SELECT name, balance, residents, town_blocks, mayor_name FROM towns WHERE snapshot_id = ? AND name = ? LIMIT 1").all(snap.id, asset.display_name) as any[];
  }
  const watch = user ? Boolean(db.query("SELECT 1 FROM market_watchlist WHERE user_id = ? AND asset_id = ?").get(user.id, asset.id)) : false;
  return {
    asset,
    period,
    level: focus?.level ?? null,
    ts: focus?.ts ?? null,
    changePct: Math.round(changePct * 100) / 100,
    changeFrom,
    coverage: JSON.parse(asset.latest_coverage_json || "{}"),
    dimensions: JSON.parse(asset.latest_dimensions_json || "{}"),
    bars: barsInfo.bars,
    observations: obs.map((o) => ({ ts: o.ts, level: o.level })),
    shopItems,
    topComponents,
    watchlisted: watch,
    hasHistory: obs.length > 1
  };
}

// ---------- Mercado de itens (lojas registradas) ----------

function marketItems(url: URL) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().replace(/_/g, " ");
  const typeParam = (url.searchParams.get("type") || "").trim().toLowerCase();
  const type = typeParam === "selling" || typeParam === "buying" ? typeParam : null;
  const rows = db.query(
    `SELECT i.item, i.item_name, i.type, i.price, i.amount, i.stock, i.is_approximate,
            s.id AS shop_id, s.display_name AS shop_name, s.slug AS shop_slug, s.verification_status, s.town_name, s.nation_name
     FROM shop_items i JOIN shops s ON s.id = i.shop_id
     WHERE s.status = 'published' AND s.directory_published = 1`
  ).all() as any[];
  const map = new Map<string, {
    item: string;
    item_name: string;
    type: string;
    prices: number[];
    stock: number;
    shops: Set<number>;
    verifiedShops: Set<number>;
    offers: Array<{ shopName: string; shopSlug: string; town: string | null; nation: string | null; price: number; amount: number; unit: number; stock: number; verified: boolean }>;
  }>();
  for (const r of rows) {
    const amount = Number(r.amount) || 0;
    const price = Number(r.price) || 0;
    if (amount <= 0 || price <= 0) continue;
    const unit = price / amount;
    const key = `${r.item_name || r.item}::${r.type}`;
    if (!map.has(key)) map.set(key, { item: r.item, item_name: r.item_name || r.item, type: r.type, prices: [], stock: 0, shops: new Set(), verifiedShops: new Set(), offers: [] });
    const g = map.get(key)!;
    g.prices.push(unit);
    g.stock += Number(r.stock) || 0;
    g.shops.add(r.shop_id);
    if (r.verification_status === "verified") g.verifiedShops.add(r.shop_id);
    g.offers.push({
      shopName: r.shop_name,
      shopSlug: r.shop_slug,
      town: r.town_name,
      nation: r.nation_name,
      price,
      amount,
      unit: Math.round(unit * 10000) / 10000,
      stock: Number(r.stock) || 0,
      verified: r.verification_status === "verified"
    });
  }
  const allItems = [...map.values()].map((g) => {
    const prices = [...g.prices].sort((a, b) => a - b);
    const median = prices.length % 2 ? prices[prices.length >> 1] : (prices[(prices.length >> 1) - 1] + prices[prices.length >> 1]) / 2;
    const p25 = prices[Math.floor(prices.length * 0.25)] ?? median;
    const p75 = prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.75))] ?? median;
    return {
      item: g.item,
      item_name: g.item_name,
      type: g.type,
      listings: g.prices.length,
      offerCount: g.prices.length,
      shops: g.shops.size,
      verifiedShops: g.verifiedShops.size,
      stock: g.stock,
      median: Math.round(median * 100) / 100,
      p25: Math.round(p25 * 100) / 100,
      p75: Math.round(p75 * 100) / 100,
      min: Math.round(prices[0] * 100) / 100,
      max: Math.round(prices[prices.length - 1] * 100) / 100,
      offers: g.offers.sort((a, b) => a.unit - b.unit).slice(0, 100)
    };
  }).filter((g) => !q || `${g.item} ${g.item_name}`.toLowerCase().replace(/_/g, " ").includes(q));
  const typeCounts = {
    selling: allItems.filter((g) => g.type === "selling").length,
    buying: allItems.filter((g) => g.type === "buying").length
  };
  const items = type ? allItems.filter((g) => g.type === type) : allItems;
  items.sort((a, b) => b.listings - a.listings || b.shops - a.shops || a.item_name.localeCompare(b.item_name));
  const allShopsRow = db.query("SELECT COUNT(*)::int AS n FROM shops WHERE status = 'published' AND directory_published = 1").get() as any;
  return { total: items.length, items: items.slice(0, 120), typeCounts, allShops: allShopsRow?.n ?? 0, generatedAt: nowIso() };
}

// ---------- Shops / connections ----------

function shopConnectionPublic(conn: any) {
  return {
    id: conn.id,
    playerName: conn.player_name,
    playerUuid: conn.player_uuid,
    status: conn.status,
    lastSyncAt: conn.last_sync_at,
    nextSyncAt: conn.next_sync_at,
    lastError: conn.last_error,
    keyLast4: conn.key_last4,
    sseStatus: conn.sse_status,
    createdAt: conn.created_at
  };
}

function myActivity(userId: number, url: URL) {
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days") || 30)));
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") || 120)));
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const events = db.query(
    `SELECT e.id, e.event_type, e.item, e.item_name, e.price, e.amount, e.received_amount, e.total, e.buyer, e.seller, e.stock, e.ts,
            s.display_name AS shop_name, s.slug AS shop_slug, s.verification_status
     FROM activity_events e JOIN shops s ON s.id = e.shop_id
     WHERE s.owner_user_id = ? AND e.ts >= ?
     ORDER BY e.ts DESC LIMIT ?`
  ).all(userId, since, limit) as any[];
  const all = db.query(
    `SELECT e.event_type, e.item, e.item_name, e.total, e.received_amount, e.buyer
     FROM activity_events e JOIN shops s ON s.id = e.shop_id
     WHERE s.owner_user_id = ? AND e.ts >= ?`
  ).all(userId, since) as any[];
  let revenue = 0, purchases = 0, units = 0;
  const customers = new Set<string>();
  const byItem = new Map<string, { item: string; revenue: number; units: number }>();
  for (const e of all) {
    if (e.event_type === "ShopSoldItem") {
      revenue += Number(e.total) || 0;
      units += Number(e.received_amount) || 0;
      if (e.buyer) customers.add(String(e.buyer));
      const name = e.item_name || e.item || "Item";
      const cur = byItem.get(name) || { item: name, revenue: 0, units: 0 };
      cur.revenue += Number(e.total) || 0;
      cur.units += Number(e.received_amount) || 0;
      byItem.set(name, cur);
    } else if (e.event_type === "ShopBoughtItem") {
      purchases += Number(e.total) || 0;
    }
  }
  const items = [...byItem.values()];
  const topRevenue = items.slice().sort((a, b) => b.revenue - a.revenue)[0] ?? null;
  const topSold = items.slice().sort((a, b) => b.units - a.units)[0] ?? null;
  return {
    days,
    stats: {
      revenue: Math.round(revenue * 100) / 100,
      purchases: Math.round(purchases * 100) / 100,
      net: Math.round((revenue - purchases) * 100) / 100,
      units,
      uniqueCustomers: customers.size,
      transactions: all.filter((e) => e.event_type === "ShopSoldItem" || e.event_type === "ShopBoughtItem").length,
      topRevenue,
      topSold
    },
    events
  };
}

function myConnections(userId: number) {
  const rows = db.query("SELECT * FROM connections WHERE user_id = ? ORDER BY created_at DESC").all(userId) as any[];
  return rows.map((c) => ({
    ...shopConnectionPublic(c),
    shopCount: (db.query("SELECT COUNT(*) AS n FROM shops WHERE connection_id = ? AND status != 'removed'").get(c.id) as any).n
  }));
}

function handleWatchlist(req: Request, url: URL, user: User | null): Response | null {
  if (!url.pathname.startsWith("/api/bolsa/watchlist")) return null;
  if (!user) return err("Faça login para usar a watchlist.", 401);
  if (req.method === "GET") {
    const rows = db.query(
      `SELECT a.ticker, a.display_name AS name, a.kind FROM market_watchlist w JOIN market_assets a ON a.id = w.asset_id WHERE w.user_id = ? ORDER BY w.created_at DESC`
    ).all(user.id);
    return json({ items: rows });
  }
  const ticker = url.pathname.split("/").pop()?.toUpperCase();
  if (!ticker) return err("Ticker ausente.");
  const asset = getAssetByTicker(ticker);
  if (!asset) return err("Ativo não encontrado.", 404);
  if (req.method === "POST") {
    db.query("INSERT OR IGNORE INTO market_watchlist (user_id, asset_id, created_at) VALUES (?, ?, ?)").run(user.id, asset.id, nowIso());
    return json({ ok: true, watchlisted: true });
  }
  if (req.method === "DELETE") {
    db.query("DELETE FROM market_watchlist WHERE user_id = ? AND asset_id = ?").run(user.id, asset.id);
    return json({ ok: true, watchlisted: false });
  }
  return err("Método não permitido.", 405);
}

export async function handleApi(req: Request, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/")) return null;
  try {
    const path = url.pathname;
    const method = req.method.toUpperCase();

    // Coleta agendada na nuvem (Supabase pg_cron -> Vercel Function)
    if (method === "POST" && (path === "/api/cron/collect" || path === "/api/cron/shops")) {
      const secret = process.env.CRON_SECRET?.trim();
      const auth = req.headers.get("authorization")?.trim() || "";
      const headerSecret = req.headers.get("x-cron-secret")?.trim() || "";
      const authorized = Boolean(secret) && (auth === `Bearer ${secret}` || headerSecret === secret);
      if (!authorized) return err("Não autorizado.", 401);
      if (path === "/api/cron/shops") {
        const due = db.query(
          "SELECT id FROM connections WHERE status = 'active' AND next_sync_at IS NOT NULL AND next_sync_at <= ? ORDER BY id"
        ).all(nowIso()) as Array<{ id: number }>;
        const results: any[] = [];
        for (const row of due) {
          try {
            const sync = await syncConnectionShops(row.id);
            results.push({ connectionId: row.id, ok: true, ...sync });
          } catch (e: any) {
            results.push({ connectionId: row.id, ok: false, error: e instanceof Error ? e.message : String(e) });
          }
        }
        return json({ ok: true, due: due.length, results });
      }
      const status = await runCollection("agendada (nuvem)");
      return json({ ok: status.phase === "done", collector: status });
    }

    const user = await getUser(req);

    if (method === "GET" && path === "/api/health") return json({ ok: true, time: nowIso() });
    if (method === "GET" && path === "/api/public/market-preview") return json(publicMarketPreview());

    // Auth: identidade gerenciada pelo Supabase Auth; o servidor valida o Bearer token.
    if (method === "POST" && path === "/api/auth/logout") return json({ ok: true });
    if (method === "GET" && path === "/api/auth/me") return json({ user: publicUser(user) });

    // Todas as rotas de dados do dashboard exigem sessão autenticada.
    if (!user) return err("Faça login para continuar.", 401);

    // Meta / status
    if (method === "GET" && path === "/api/status") {
      const snaps = db.query("SELECT id, collected_at, source FROM snapshots ORDER BY collected_at DESC").all();
      return json({ collector: getCollectorStatus(), snapshots: snaps, hasApiKey: Boolean(process.env.EARTHMC_API_KEY?.trim()) });
    }
    if (method === "POST" && path === "/api/collector/run") {
      const u = await requireUser(req);
      if (process.env.ALLOW_MANUAL_COLLECT !== "true") return err("Coleta manual desabilitada. Defina ALLOW_MANUAL_COLLECT=true no servidor se precisar.", 403);
      const status = await runCollection(`manual (${u.name})`);
      return json({ ok: true, collector: status });
    }
    if (method === "GET" && path === "/api/overview") return json(overviewHandler());
    if (method === "GET" && path === "/api/analytics/asset") {
      const ticker = url.searchParams.get("ticker") || "ETG";
      const data = getAssetAnalytics(ticker, url.searchParams.get("timeframe"), url.searchParams.get("range"), user.id);
      return data ? json(data) : err("Ativo não encontrado.", 404);
    }
    if (method === "GET" && path === "/api/analytics/assets") return json(listAnalyticsAssets(url, user.id));
    if (method === "GET" && path === "/api/analytics/heatmap") return json(heatmapData(url.searchParams.get("scope"), Number(url.searchParams.get("limit") || 120)));
    if (method === "GET" && path === "/api/analytics/economy") return json(economyAnalytics());
    if (method === "GET" && path === "/api/analytics/macro") return json(macroAnalytics());
    if (method === "GET" && path === "/api/rankings") return json(rankingsHandler(url));
    if (method === "GET" && path === "/api/explorer") return json(explorerHandler(url));
    if (method === "GET" && path === "/api/market/items") return json(marketItems(url));

    // Bolsa
    if (method === "GET" && path === "/api/bolsa/overview") return json(bolsaOverview(url, user));
    const watchRes = handleWatchlist(req, url, user);
    if (watchRes) return watchRes;
    const bolsaAssetMatch = /^\/api\/bolsa\/assets\/([A-Za-z0-9_-]+)$/.exec(path);
    if (method === "GET" && bolsaAssetMatch) {
      const data = bolsaAsset(decodeURIComponent(bolsaAssetMatch[1]), url, user);
      if (!data) return err("Ativo não encontrado.", 404);
      return json(data);
    }
    const bolsaBarsMatch = /^\/api\/bolsa\/assets\/([A-Za-z0-9_-]+)\/bars$/.exec(path);
    if (method === "GET" && bolsaBarsMatch) {
      const asset = getAssetByTicker(decodeURIComponent(bolsaBarsMatch[1]));
      if (!asset) return err("Ativo não encontrado.", 404);
      return json(assetBars(asset, url.searchParams.get("period")));
    }

    // Shops public
    if (method === "GET" && path === "/api/shops") return json(listPublicShops(url.searchParams, user?.id ?? null));
    const shopSlugMatch = /^\/api\/shops\/([^/]+)$/.exec(path);
    if (method === "GET" && shopSlugMatch) {
      const shop = getPublicShop(decodeURIComponent(shopSlugMatch[1]), user?.id ?? null);
      if (!shop) return err("Loja não encontrada.", 404);
      return json(shop);
    }
    if (method === "POST" && path === "/api/shops") {
      const u = await requireUser(req);
      const body = await readJson(req);
      const shop = createManualShop(u.id, body);
      return json({ shop }, { status: 201 });
    }
    if (shopSlugMatch && (method === "PATCH" || method === "DELETE")) {
      const u = await requireUser(req);
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(shopSlugMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      if (method === "DELETE") {
        deleteShop(row.id, u.id);
        return json({ ok: true });
      }
      const body = await readJson(req);
      const shop = updateShop(row.id, u.id, body);
      return json({ shop });
    }

    // Administração: verificação manual de lojas
    if (method === "GET" && path === "/api/admin/shops") {
      const u = await requireUser(req);
      if (!isAdminUser(u)) return err("Apenas administradores do site podem acessar esta área.", 403);
      const rows = db.query("SELECT id FROM shops WHERE status != 'removed' ORDER BY updated_at DESC LIMIT 200").all() as Array<{ id: number }>;
      return json({ items: rows.map((r) => getPublicShopById(r.id, u.id)) });
    }
    const adminVerifyMatch = /^\/api\/admin\/shops\/([^/]+)\/verify$/.exec(path);
    if (adminVerifyMatch && method === "POST") {
      const u = await requireUser(req);
      if (!isAdminUser(u)) return err("Apenas administradores do site podem verificar lojas.", 403);
      const row = db.query("SELECT id FROM shops WHERE slug = ? AND status != 'removed'").get(decodeURIComponent(adminVerifyMatch[1])) as { id: number } | null;
      if (!row) return err("Loja não encontrada.", 404);
      const body = await readJson(req);
      if (typeof body.verified !== "boolean") return err("Informe verified: true ou false.");
      const shop = setShopVerification(row.id, u.id, body.verified, typeof body.note === "string" ? body.note : undefined);
      return json({ shop });
    }

    // Reviews
    const reviewsMatch = /^\/api\/shops\/([^/]+)\/reviews$/.exec(path);
    if (method === "POST" && reviewsMatch) {
      const u = await requireUser(req);
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(reviewsMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      const body = await readJson(req);
      const rating = upsertReview(row.id, u.id, body);
      return json({ rating });
    }
    const reviewMatch = /^\/api\/shops\/([^/]+)\/reviews\/(\d+)$/.exec(path);
    if (reviewMatch && method === "DELETE") {
      const u = await requireUser(req);
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(reviewMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      const rating = deleteReview(row.id, Number(reviewMatch[2]), u.id);
      return json({ rating });
    }
    const responseMatch = /^\/api\/shops\/([^/]+)\/reviews\/(\d+)\/response$/.exec(path);
    if (responseMatch && method === "POST") {
      const u = await requireUser(req);
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(responseMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      const body = await readJson(req);
      respondReview(row.id, Number(responseMatch[2]), u.id, String(body.body || ""));
      return json({ ok: true });
    }
    const visibilityMatch = /^\/api\/shops\/([^/]+)\/visibility$/.exec(path);
    if (visibilityMatch && method === "POST") {
      const u = await requireUser(req);
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(visibilityMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      const body = await readJson(req);
      const shop = setShopVisibility(row.id, u.id, body);
      return json({ shop });
    }
    const reportMatch = /^\/api\/shops\/([^/]+)\/report$/.exec(path);
    if (reportMatch && method === "POST") {
      const row = db.query("SELECT * FROM shops WHERE slug = ?").get(decodeURIComponent(reportMatch[1])) as any;
      if (!row) return err("Loja não encontrada.", 404);
      const body = await readJson(req);
      db.query("INSERT INTO shop_reports (shop_id, reporter_user_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?)").run(
        row.id, user?.id ?? null, String(body.reason || "outro").slice(0, 60), String(body.details || "").slice(0, 500), nowIso()
      );
      return json({ ok: true });
    }

    // Upload de imagens de lojas (banner/ícone)
    if (method === "POST" && path === "/api/uploads") {
      const u = await requireUser(req);
      const result = await uploadShopImage(req, u.id, url.searchParams.get("kind"));
      return json(result, { status: 201 });
    }

    // Me / connections
    if (method === "GET" && path === "/api/me/shops") {
      const u = await requireUser(req);
      return json({ items: getOwnedShops(u.id) });
    }
    if (method === "GET" && path === "/api/me/activity") {
      const u = await requireUser(req);
      return json(myActivity(u.id, url));
    }
    if (method === "GET" && path === "/api/me/connections") {
      const u = await requireUser(req);
      return json({ items: myConnections(u.id) });
    }
    if (method === "POST" && path === "/api/connections") {
      const u = await requireUser(req);
      const body = await readJson(req);
      const result = await connectPlayer(u.id, String(body.playerName || ""), String(body.apiKey || ""));
      return json({ ok: true, ...result, connections: myConnections(u.id) });
    }
    const connMatch = /^\/api\/connections\/(\d+)(?:\/(sync))?$/.exec(path);
    if (connMatch) {
      const u = await requireUser(req);
      const connId = Number(connMatch[1]);
      const conn = db.query("SELECT * FROM connections WHERE id = ? AND user_id = ?").get(connId, u.id) as any;
      if (!conn) return err("Conexão não encontrada.", 404);
      if (method === "POST" && connMatch[2] === "sync") {
        const result = await syncConnectionShops(connId);
        return json({ ok: true, ...result, connections: myConnections(u.id) });
      }
      if (method === "DELETE") {
        db.query("UPDATE connections SET status = 'revoked', updated_at = ? WHERE id = ?").run(nowIso(), connId);
        const shops = db.query("SELECT id FROM shops WHERE connection_id = ?").all(connId) as Array<{ id: number }>;
        for (const s of shops) {
          db.query("UPDATE shops SET directory_published = 0, index_opt_in = 0, status = 'closed', updated_at = ? WHERE id = ?").run(nowIso(), s.id);
          ensureShopAsset(s.id);
        }
        return json({ ok: true, connections: myConnections(u.id) });
      }
    }

    return err("Rota não encontrada.", 404);
  } catch (e: any) {
    if (e instanceof EarthMcError) return err(e.message, e.status === 401 || e.status === 403 ? 400 : e.status === 404 ? 404 : e.status === 429 ? 429 : 502);
    const status = typeof e?.status === "number" ? e.status : 400;
    const message = e instanceof Error ? e.message : "Erro interno";
    if (status >= 500) console.error("[api]", e);
    return err(message, status);
  }
}
