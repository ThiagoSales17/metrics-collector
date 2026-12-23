import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Info, RefreshCw, Search, Star } from "lucide-react";
import { api } from "../api";
import { changeClass, fmtCompact, fmtDate, fmtInt, fmtNum, kindLabel } from "../format";
import { DEFAULT_OVERLAYS, MarketChart, type ChartOverlays } from "../components/MarketChart";
import { EconomyPanel, HeatmapPanel, IndicatorAvailabilityPanel } from "../components/AnalyticsPanels";
import { MacroPanoramaPage } from "./MacroPanoramaPage";
import { LIVE_REFRESH_MINUTES, useAutoRefresh } from "../useAutoRefresh";
import { ErrorBox, Loading } from "../components/ui";
import { GoldIcon } from "../components/GoldIcon";
import { useLandingLang } from "../landingLang";

const TIMEFRAMES = ["10m", "1h", "4h", "1D", "1W"] as const;
const RANGES = [
  { key: "intraday", label: "Intradiário" },
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "all", label: "Tudo" }
];

const DIM_LABELS: Record<string, string> = {
  capital: "Capital observado (gold)",
  institutional: "Cofre institucional (gold)",
  population: "População (residentes)",
  territory: "Território (townblocks)",
  towns: "Número de towns",
  activity: "Receita rastreada 30d (gold)",
  offer: "Oferta em estoque (gold)",
  inventory: "Estoque ofertado (gold)",
  stock_units: "Unidades em estoque",
  listings: "Anúncios ativos",
  revenue_30d: "Receita rastreada 30d (gold)",
  units_30d: "Unidades vendidas 30d",
  trades_30d: "Transações 30d"
};

const DIM_LABELS_EN: Record<string, string> = {
  capital: "Observed capital (gold)",
  institutional: "Institutional treasury (gold)",
  population: "Population (residents)",
  territory: "Territory (townblocks)",
  towns: "Town count",
  activity: "Tracked revenue 30d (gold)",
  offer: "Stock offer (gold)",
  inventory: "Listed stock (gold)",
  stock_units: "Units in stock",
  listings: "Active listings",
  revenue_30d: "Tracked revenue 30d (gold)",
  units_30d: "Units sold 30d",
  trades_30d: "Trades 30d"
};
const RANGE_LABELS_EN: Record<string, string> = { intraday: "Intraday", "24h": "24h", "7d": "7d", "30d": "30d", "90d": "90d", all: "All" };
const KIND_LABELS_EN: Record<string, string> = { global: "Global", nation: "Nation", town: "Town", shop: "Shop" };
const TERMINAL_EN: Record<string, string> = {
  "Fechar seletor": "Close selector",
  "Buscar ticker, nação, town ou loja…": "Search ticker, nation, town or shop…",
  "Buscar ativo": "Search asset",
  "Carregando…": "Loading…",
  "Nenhum ativo encontrado.": "No assets found.",
  "Carregando disponibilidade": "Loading availability",
  "Período do gráfico": "Chart period",
  "Intervalo temporal": "Timeframe",
  "Indicadores": "Indicators",
  "Dados insuficientes": "Not enough data",
  "Alternar escala logarítmica": "Toggle logarithmic scale",
  "Atualizar dados": "Refresh data",
  "Carregando ativo…": "Loading asset…",
  "Ativo": "Asset",
  "Carregando série real do ativo…": "Loading live asset series…",
  "Atualizando…": "Updating…",
  "Fonte:": "Source:",
  "Periodicidade:": "Periodicity:",
  "Observações:": "Observations:",
  "totais": "total",
  "no período": "in range",
  "Lacuna mediana:": "Median gap:",
  "API oficial EarthMC v4": "Official EarthMC v4 API",
  "Ativos": "Assets",
  "Minha watchlist": "My watchlist",
  "Nenhum ativo na watchlist. Use a estrela no ativo ou na lista “Ativos” para acompanhar aqui.": "No assets in your watchlist. Use the star on an asset or the “Assets” list to track it here.",
  "Remover da watchlist": "Remove from watchlist",
  "Ativos rastreados": "Tracked assets",
  "recentes": "recent",
  "Adicionar à watchlist": "Add to watchlist",
  "Alternar watchlist": "Toggle watchlist",
  "Detalhes do ativo": "Asset details",
  "Último nível": "Latest level",
  "Variação": "Change",
  "Última observação": "Latest observation",
  "Base do índice": "Index base",
  "Método": "Method",
  "Capitalização observada": "Observed market cap",
  "Indisponível": "Unavailable",
  "Dimensões da última observação": "Latest observation dimensions",
  "Sem dimensões registradas.": "No dimensions recorded.",
  "Cobertura": "Coverage",
  "Metodologia completa": "Full methodology",
  "Indicadores técnicos": "Technical indicators",
  "Tabela OHLC": "OHLC table",
  "Economia": "Economy",
  "Panorama macro": "Macro panorama",
  "Dados brutos": "Raw data",
  "Ouro bruto": "Gross gold",
  "Ouro bruto no período:": "Gross gold in period:",
  "Transações": "Trades",
  "Obs.": "Obs.",
  "Sem barras para este período.": "No bars for this period.",
  "Erro ao carregar ativo": "Error loading asset",
  "Erro ao atualizar watchlist": "Error updating watchlist"
};

function initialTimeframe(symbol: string) { return symbol.toUpperCase() === "ETG" ? "10m" : "1W"; }
function initialRange(symbol: string) { return symbol.toUpperCase() === "ETG" ? "24h" : "all"; }

/** Mantém combinações compatíveis com a retenção: 10m só no detalhe cru (24h), 1h/4h até 7d, 1D/1W para todo o histórico. */
function selectTimeframeCompatible(tf: string, range: string): { timeframe: string; range: string } {
  let nextRange = range;
  if (tf === "10m" && range !== "intraday" && range !== "24h") nextRange = "intraday";
  else if ((tf === "1h" || tf === "4h") && (range === "30d" || range === "90d" || range === "all")) nextRange = "7d";
  return { timeframe: tf, range: nextRange };
}
function selectRangeCompatible(nextRange: string, timeframe: string): { timeframe: string; range: string } {
  let nextTf = timeframe;
  if (nextRange === "30d" || nextRange === "90d" || nextRange === "all") {
    if (timeframe === "10m" || timeframe === "1h" || timeframe === "4h") nextTf = "1D";
  } else if (nextRange === "7d" && timeframe === "10m") {
    nextTf = "1h";
  }
  return { timeframe: nextTf, range: nextRange };
}

function getIndicator(indicators: any, id: string) {
  if (!indicators) return null;
  if (id === "bollinger") return indicators.bollinger;
  if (id === "rsi") return indicators.rsi;
  if (id === "macd") return indicators.macd;
  if (id === "volume") return indicators.volume;
  if (id.startsWith("sma")) {
    const p = Number(id.replace("sma", ""));
    return indicators.sma?.find((s: any) => s.period === p);
  }
  if (id.startsWith("ema")) {
    const p = Number(id.replace("ema", ""));
    return indicators.ema?.find((s: any) => s.period === p);
  }
  return null;
}

export function TerminalPage() {
  const { lang } = useLandingLang();
  const en = lang === "en";
  const T = (pt: string) => (en ? TERMINAL_EN[pt] || pt : pt);
  const rangeLabel = (key: string) => (en ? RANGE_LABELS_EN[key] || key : RANGES.find((r) => r.key === key)?.label || key);
  const kindText = (k?: string) => (k ? (en ? KIND_LABELS_EN[k] || kindLabel[k] || k : kindLabel[k] || k) : "");
  const assetName = (name?: string | null, ticker?: string | null) => (en && (ticker || symbol).toUpperCase() === "ETG" && (!name || name === "Índice Global") ? "Global Index" : (name || ""));
  const translateWarning = (w: string) => {
    if (!en) return w;
    const gap = /^(\d+) lacuna/.exec(w);
    if (gap) return `${gap[1]} time gap(s) between observations: candles only show buckets with real data.`;
    if (w.startsWith("Período histórico servido")) return "Historical period served from persisted aggregated bars; raw detail covers the last 24h.";
    if (w.startsWith("Ouro bruto oculto")) return "Gross gold hidden: no real sales from verified opt-in shops in this period.";
    if (w.startsWith("Ouro bruto indisponível")) return "Gross gold unavailable: no gold balance series for this asset in the period.";
    if (w.startsWith("Volume oculto")) return "Gross gold hidden: no real sales from verified opt-in shops in this period.";
    if (w.startsWith("Índice sintético")) return "Synthetic index in points (base 100); not a stock or gold quote.";
    return w;
  };
  const translatePeriodicity = (value?: string) => {
    if (!en || !value) return value || "";
    return value
      .replace(/^barras agregadas em /, "bars aggregated at ")
      .replace(/; observações reais sem interpolação/g, "; real observations without interpolation")
      .replace(/ a partir de market_bars/, " from market_bars");
  };
  const translateBasis = (value?: string) => {
    if (!en || !value) return value || "";
    if (value.startsWith("Ouro virtual observado")) return "Observed virtual gold in players + town treasuries + nation treasuries";
    if (value.startsWith("Saldo virtual da nação")) return "Nation virtual balance in the latest snapshot";
    if (value.startsWith("Saldo virtual da town")) return "Town virtual balance in the latest snapshot";
    return value;
  };
  const translateFormula = (value?: string) => {
    if (!en || !value) return value || "";
    return value.replace(/^capitalização observada = /, "observed market cap = ");
  };
  const [params, setParams] = useSearchParams();
  const initialSymbol = (params.get("symbol") || "ETG").toUpperCase();
  const [symbol, setSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState<string>(initialTimeframe(initialSymbol));
  const [range, setRange] = useState<string>(initialRange(initialSymbol));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overlays, setOverlays] = useState<ChartOverlays>({ ...DEFAULT_OVERLAYS, volume: true });
  const [symbolOpen, setSymbolOpen] = useState(false);
  const [symbolQuery, setSymbolQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [sideTab, setSideTab] = useState<"watchlist" | "assets">("watchlist");
  const [assets, setAssets] = useState<any[]>([]);
  const [watchlist, setWatchlist] = useState<any[]>([]);
  const [watchBusy, setWatchBusy] = useState(false);
  const [bottomTab, setBottomTab] = useState<"tecnicos" | "tabela" | "heatmap" | "economia" | "macro">("tecnicos");

  const loadAsset = useCallback(async (ticker: string, tf: string, rg: string, quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await api<any>(`/api/analytics/asset?ticker=${encodeURIComponent(ticker)}&timeframe=${encodeURIComponent(tf)}&range=${encodeURIComponent(rg)}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : T("Erro ao carregar ativo"));
    } finally { if (!quiet) setLoading(false); }
  }, []);

  const loadSideLists = useCallback(async (query = "") => {
    try {
      const [allRes, watchRes] = await Promise.all([
        api<any>(`/api/analytics/assets?limit=40&q=${encodeURIComponent(query)}`),
        api<any>("/api/analytics/assets?watchlist=1&limit=40")
      ]);
      setAssets(allRes.items || []);
      setWatchlist(watchRes.items || []);
    } catch {}
  }, []);

  useEffect(() => { loadAsset(symbol, timeframe, range); }, [symbol, timeframe, range, loadAsset]);
  useEffect(() => { loadSideLists(); }, [loadSideLists]);
  useAutoRefresh(() => {
    loadAsset(symbol, timeframe, range, true);
    loadSideLists();
  });

  useEffect(() => {
    if (!symbolOpen) return;
    const t = setTimeout(async () => {
      try {
        const res = await api<any>(`/api/analytics/assets?limit=30&q=${encodeURIComponent(symbolQuery)}`);
        setSearchResults(res.items || []);
      } catch { setSearchResults([]); }
    }, 200);
    return () => clearTimeout(t);
  }, [symbolOpen, symbolQuery]);

  function selectSymbol(ticker: string) {
    const upper = ticker.toUpperCase();
    setSymbol(upper);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("symbol", upper);
      return next;
    }, { replace: true });
    setTimeframe(initialTimeframe(upper));
    setRange(initialRange(upper));
    setSymbolOpen(false);
    setSymbolQuery("");
  }

  async function toggleWatchlist() {
    if (!data?.asset?.ticker || watchBusy) return;
    setWatchBusy(true);
    const current = Boolean(data.asset.isWatchlisted);
    try {
      await api(`/api/bolsa/watchlist/${encodeURIComponent(data.asset.ticker)}`, { method: current ? "DELETE" : "POST" });
      setData((prev: any) => prev ? { ...prev, asset: { ...prev.asset, isWatchlisted: !current } } : prev);
      await loadSideLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : T("Erro ao atualizar watchlist"));
    } finally { setWatchBusy(false); }
  }

  async function toggleAssetWatch(item: any) {
    if (watchBusy) return;
    setWatchBusy(true);
    try {
      await api(`/api/bolsa/watchlist/${encodeURIComponent(item.ticker)}`, { method: item.watchlisted ? "DELETE" : "POST" });
      await loadSideLists();
      if (item.ticker === symbol) {
        setData((prev: any) => prev ? { ...prev, asset: { ...prev.asset, isWatchlisted: !item.watchlisted } } : prev);
      }
    } catch {} finally { setWatchBusy(false); }
  }

  function toggleOverlay(key: "bollinger" | "rsi" | "macd" | "volume" | "logScale") {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  }
  function toggleMoving(kind: "sma" | "ema", period: number) {
    setOverlays((prev) => {
      const list = prev[kind];
      return { ...prev, [kind]: list.includes(period) ? list.filter((p) => p !== period) : [...list, period].sort((a, b) => a - b) };
    });
  }

  const indicators = data?.indicators;
  const availableTimeframes = useMemo(() => {
    const map = new Map<string, any>();
    for (const t of data?.metadata?.availableTimeframes || []) map.set(t.timeframe, t);
    return map;
  }, [data]);

  const quote = data ? {
    level: data.level,
    changePct: data.changePct ?? 0,
    ticker: data.asset.ticker,
    name: data.asset.name
  } : null;

  return (
    <div className="tv-terminal-page">
      <div className="tv-terminal-toolbar">
        <div className="tv-symbol-picker">
          <button type="button" className="tv-symbol-trigger" onClick={() => { setSymbolOpen((v) => !v); if (!symbolOpen) { setSymbolQuery(""); setSearchResults(assets); } }} aria-expanded={symbolOpen}>
            <span className="tv-symbol-ticker">{symbol}</span>
            <span className="tv-symbol-name">{assetName(data?.asset?.name, data?.asset?.ticker) || kindText(data?.asset?.kind) || T("Carregando…")}</span>
            <ChevronDown size={15} />
          </button>
          {symbolOpen && (
            <>
              <button type="button" className="tv-popover-backdrop" aria-label={T("Fechar seletor")} onClick={() => setSymbolOpen(false)} />
              <div className="tv-symbol-menu">
                <label className="tv-symbol-search">
                  <Search size={14} />
                  <input autoFocus value={symbolQuery} onChange={(e) => setSymbolQuery(e.target.value)} placeholder={T("Buscar ticker, nação, town ou loja…")} aria-label={T("Buscar ativo")} />
                </label>
                <div className="tv-symbol-list">
                  {(searchResults.length ? searchResults : assets).slice(0, 30).map((a: any) => (
                    <button key={a.ticker} type="button" className={`tv-symbol-option ${a.ticker === symbol ? "active" : ""}`} onClick={() => selectSymbol(a.ticker)}>
                      <span className="tv-opt-ticker">{a.ticker}</span>
                      <span className="tv-opt-name">{a.name}<small>{kindLabel[a.kind] || a.kind}</small></span>
                      <span className={`tv-opt-change ${changeClass(a.changePct)}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span>
                    </button>
                  ))}
                  {searchResults.length === 0 && <p className="tv-popover-empty">{T("Nenhum ativo encontrado.")}</p>}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="tv-toolbar-divider" />

        <div className="tv-timeframes" role="group" aria-label={T("Intervalo temporal")}>
          {TIMEFRAMES.map((tf) => {
            const info = availableTimeframes.get(tf);
            const unavailable = Boolean(info && !info.available && tf !== timeframe);
            return (
              <button key={tf} type="button" className={timeframe === tf ? "active" : ""} disabled={unavailable}
                title={info ? (en ? `${info.bars} real bar(s) · ${info.singleObservationBars} with one observation` : `${info.bars} barra(s) reais · ${info.singleObservationBars} com uma observação`) : T("Carregando disponibilidade")}
                onClick={() => {
                  const next = selectTimeframeCompatible(tf, range);
                  setTimeframe(next.timeframe);
                  setRange(next.range);
                }}>
                {tf}
              </button>
            );
          })}
        </div>

        <select className="tv-select" value={range} onChange={(e) => {
          const next = selectRangeCompatible(e.target.value, timeframe);
          setTimeframe(next.timeframe);
          setRange(next.range);
        }} aria-label={T("Período do gráfico")}>
          {RANGES.map((r) => <option key={r.key} value={r.key}>{en ? RANGE_LABELS_EN[r.key] || r.label : r.label}</option>)}
        </select>

        <div className="tv-toolbar-divider" />

        <div className="tv-indicator-toggles" role="group" aria-label={T("Indicadores")}>
          {[5, 20].map((p) => {
            const ind = getIndicator(indicators, `sma${p}`);
            const ok = Boolean(ind?.available);
            return <button key={`sma${p}`} type="button" className={overlays.sma.includes(p) ? "active" : ""} disabled={!ok} title={ok ? `SMA ${p}` : ind?.reason || T("Dados insuficientes")} onClick={() => toggleMoving("sma", p)}>SMA {p}</button>;
          })}
          {[5, 21].map((p) => {
            const ind = getIndicator(indicators, `ema${p}`);
            const ok = Boolean(ind?.available);
            return <button key={`ema${p}`} type="button" className={overlays.ema.includes(p) ? "active" : ""} disabled={!ok} title={ok ? `EMA ${p}` : ind?.reason || T("Dados insuficientes")} onClick={() => toggleMoving("ema", p)}>EMA {p}</button>;
          })}
          {([
            ["bollinger", "Bollinger", "Bollinger 20, 2"],
            ["rsi", "RSI 14", "RSI 14"],
            ["macd", "MACD", "MACD 12, 26, 9"],
            ["volume", "Ouro bruto", "Ouro bruto"]
          ] as const).map(([key, label, full]) => {
            const ind = getIndicator(indicators, key);
            const ok = Boolean(ind?.available);
            return <button key={key} type="button" className={overlays[key] ? "active" : ""} disabled={!ok} title={ok ? full : ind?.reason || T("Dados insuficientes")} onClick={() => toggleOverlay(key)}>{label}</button>;
          })}
        </div>

        <div className="tv-toolbar-right">
          <button type="button" className={`tv-tool-btn ${overlays.logScale ? "active" : ""}`} onClick={() => toggleOverlay("logScale")} title={T("Alternar escala logarítmica")}>log</button>
          <button type="button" className="tv-tool-btn" onClick={() => loadAsset(symbol, timeframe, range)} title={T("Atualizar dados")} aria-label={T("Atualizar dados")}><RefreshCw size={14} /></button>
        </div>
      </div>

      {error && <div className="tv-terminal-error"><ErrorBox message={error} onRetry={() => loadAsset(symbol, timeframe, range)} /></div>}

      <div className="tv-terminal-grid">
        <section className="tv-chart-panel">
          <header className="tv-quote-bar">
            <div className="tv-quote-main">
              <span className="tv-quote-ticker">{quote?.ticker || symbol}</span>
              <strong>{assetName(quote?.name, quote?.ticker) || T("Carregando ativo…")}</strong>
              <span className="tv-kind-badge">{kindText(data?.asset?.kind) || T("Ativo")}</span>
            </div>
            <div className="tv-quote-numbers">
              {data && (
                <>
                  <strong>{data.level != null ? fmtNum(data.level, 2) : "—"}</strong>
                  <span className={changeClass(data.changePct || 0)}>{(data.changePct || 0) >= 0 ? "+" : ""}{fmtNum(data.changePct || 0, 2)}%</span>
                  <small>{data.bars?.length || 0} {en ? "bars" : "barras"} · {fmtDate(data.lastObservationAt, true)}</small>
                </>
              )}
            </div>
            <button type="button" className={`tv-star-btn ${data?.asset?.isWatchlisted ? "active" : ""}`} onClick={toggleWatchlist} disabled={watchBusy || !data} title={data?.asset?.isWatchlisted ? T("Remover da watchlist") : T("Adicionar à watchlist")}>
              <Star size={17} fill={data?.asset?.isWatchlisted ? "currentColor" : "none"} />
            </button>
          </header>

          <div className="tv-chart-area">
            {loading && !data ? (
              <div className="tv-chart-loading"><Loading label={T("Carregando série real do ativo…")} /></div>
            ) : data ? (
              <MarketChart
                bars={data.bars || []}
                indicators={indicators}
                overlays={overlays}
                height={500}
                emptyLabel={en ? `No bars for ${symbol} in ${timeframe} / ${rangeLabel(range)}.` : `Sem barras para ${symbol} em ${timeframe} / ${rangeLabel(range)}.`}
              />
            ) : null}
            {loading && data && <div className="tv-chart-updating"><span className="spinner" /> {T("Atualizando…")}</div>}
          </div>

          <div className="tv-chart-footer">
            <span><strong>{T("Fonte:")}</strong> {data?.metadata?.source || T("API oficial EarthMC v4")}</span>
            <span><strong>{T("Periodicidade:")}</strong> {translatePeriodicity(data?.metadata?.periodicity) || `${timeframe}`}</span>
            {data?.metadata?.grossGoldChange != null && (
              <span><strong>{T("Ouro bruto no período:")}</strong> <span className={changeClass(Number(data.metadata.grossGoldChange))}>{Number(data.metadata.grossGoldChange) > 0 ? "+" : ""}{fmtNum(Number(data.metadata.grossGoldChange), 2)} gold</span></span>
            )}
            <span><strong>{T("Observações:")}</strong> {data?.metadata?.observationCount ?? 0} {T("totais")} · {data?.metadata?.observationsInRange ?? 0} {T("no período")}</span>
            <span><strong>Auto-refresh:</strong> {LIVE_REFRESH_MINUTES} min</span>
            {data?.metadata?.medianGapMinutes != null && <span><strong>{T("Lacuna mediana:")}</strong> {fmtNum(data.metadata.medianGapMinutes, 1)} min</span>}
          </div>

          {data?.metadata?.warnings?.length > 0 && (
            <div className="tv-warning-list">
              {data.metadata.warnings.map((w: string, i: number) => <span key={i}><Info size={13} /> {translateWarning(w)}</span>)}
            </div>
          )}
        </section>

        <aside className="tv-side-panel">
          <div className="tv-side-tabs">
            <button type="button" className={sideTab === "watchlist" ? "active" : ""} onClick={() => setSideTab("watchlist")}>Watchlist</button>
            <button type="button" className={sideTab === "assets" ? "active" : ""} onClick={() => setSideTab("assets")}>{T("Ativos")}</button>
          </div>

          {sideTab === "watchlist" ? (
            <div className="tv-side-section">
              <div className="tv-side-section-head">
                <strong>{T("Minha watchlist")}</strong>
                <span>{watchlist.length} {en ? `asset${watchlist.length === 1 ? "" : "s"}` : `ativo${watchlist.length === 1 ? "" : "s"}`}</span>
              </div>
              {watchlist.length === 0 ? (
                <p className="tv-empty">{T("Nenhum ativo na watchlist. Use a estrela no ativo ou na lista “Ativos” para acompanhar aqui.")}</p>
              ) : (
                <ul className="tv-watch-list">
                  {watchlist.map((a) => (
                    <li key={a.ticker} className={a.ticker === symbol ? "active" : ""}>
                      <button type="button" className="tv-watch-main" onClick={() => selectSymbol(a.ticker)}>
                        <span className="tv-watch-ticker">{a.ticker}</span>
                        <span className="tv-watch-name">{a.name}</span>
                      </button>
                      <span className={`tv-watch-change ${changeClass(a.changePct)}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span>
                      <button type="button" className="tv-star-mini active" onClick={() => toggleAssetWatch(a)} title={T("Remover da watchlist")} aria-label={T("Remover da watchlist")}><Star size={13} fill="currentColor" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="tv-side-section">
              <div className="tv-side-section-head">
                <strong>{T("Ativos rastreados")}</strong>
                <span>{assets.length} {T("recentes")}</span>
              </div>
              <ul className="tv-watch-list">
                {assets.map((a) => (
                  <li key={a.ticker} className={a.ticker === symbol ? "active" : ""}>
                    <button type="button" className="tv-watch-main" onClick={() => selectSymbol(a.ticker)}>
                      <span className="tv-watch-ticker">{a.ticker}</span>
                      <span className="tv-watch-name">{a.name}</span>
                    </button>
                    <span className={`tv-watch-change ${changeClass(a.changePct)}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span>
                    <button type="button" className={`tv-star-mini ${a.watchlisted ? "active" : ""}`} onClick={() => toggleAssetWatch(a)} title={a.watchlisted ? T("Remover da watchlist") : T("Adicionar à watchlist")} aria-label={T("Alternar watchlist")}><Star size={13} fill={a.watchlisted ? "currentColor" : "none"} /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data && (
            <div className="tv-asset-info">
              <div className="tv-side-section-head">
                <strong>{T("Detalhes do ativo")}</strong>
                <span>{data.asset.ticker}</span>
              </div>
              <dl className="tv-kv">
                <div><dt>{T("Último nível")}</dt><dd className="mono">{data.level != null ? fmtNum(data.level, 2) : "—"}</dd></div>
                <div><dt>{T("Variação")}</dt><dd className={`mono ${changeClass(data.changePct || 0)}`}>{(data.changePct || 0) >= 0 ? "+" : ""}{fmtNum(data.changePct || 0, 2)}%</dd></div>
                <div><dt>{T("Última observação")}</dt><dd>{fmtDate(data.lastObservationAt, true)}</dd></div>
                <div><dt>{T("Base do índice")}</dt><dd>{fmtDate(data.asset.baseAt, true)}</dd></div>
                <div><dt>{T("Método")}</dt><dd>{data.asset.methodologyVersion}</dd></div>
              </dl>

              <div className="tv-detail-block">
                <strong>{T("Capitalização observada")}</strong>
                <span className="tv-detail-value"><GoldIcon size={20} /> {data.marketCap?.available ? `${fmtCompact(data.marketCap.valueGold)} gold` : T("Indisponível")}</span>
                <small>{translateBasis(data.marketCap?.basis)}</small>
                <code>{translateFormula(data.marketCap?.formula)}</code>
              </div>

              <div className="tv-detail-block">
                <strong>{T("Dimensões da última observação")}</strong>
                {Object.keys(data.dimensions || {}).length ? (
                  <dl className="tv-kv tv-kv-compact">
                    {Object.entries(data.dimensions).map(([k, v]) => (
                      <div key={k}><dt>{(en ? DIM_LABELS_EN[k] || DIM_LABELS[k] : DIM_LABELS[k]) || k}</dt><dd className="mono">{fmtNum(Number(v), k === "population" || k === "stock_units" || k === "listings" || k === "trades_30d" ? 0 : 2)}</dd></div>
                    ))}
                  </dl>
                ) : <span className="tv-empty">{T("Sem dimensões registradas.")}</span>}
              </div>

              <div className="tv-detail-block">
                <strong>{T("Cobertura")}</strong>
                <div className="tv-coverage-tags">
                  {Object.entries(data.coverage || {}).filter(([k]) => k !== "dimensions" && typeof (data.coverage as any)[k] !== "object").map(([k, v]) => (
                    <span key={k}>{k}: {String(v)}</span>
                  ))}
                </div>
              </div>

              <Link to="/dashboard/metodologia" className="tv-link">{T("Metodologia completa")} <ArrowUpRight size={13} /></Link>
            </div>
          )}
        </aside>
      </div>

      <section className="tv-terminal-lower">
        <div className="tv-bottom-tabs">
          <button type="button" className={bottomTab === "tecnicos" ? "active" : ""} onClick={() => setBottomTab("tecnicos")}>{T("Indicadores técnicos")}</button>
          <button type="button" className={bottomTab === "tabela" ? "active" : ""} onClick={() => setBottomTab("tabela")}>{T("Tabela OHLC")}</button>
          <button type="button" className={bottomTab === "heatmap" ? "active" : ""} onClick={() => setBottomTab("heatmap")}>Heatmap</button>
          <button type="button" className={bottomTab === "economia" ? "active" : ""} onClick={() => setBottomTab("economia")}>{T("Economia")}</button>
          <button type="button" className={bottomTab === "macro" ? "active" : ""} onClick={() => setBottomTab("macro")}>{T("Panorama macro")}</button>
        </div>

        {bottomTab === "tecnicos" && data && (
          <IndicatorAvailabilityPanel indicators={indicators} metadata={{ ...data.metadata, bars: data.bars?.length || 0 }} />
        )}

        {bottomTab === "tabela" && data && (
          <section className="tv-analytics-panel">
            <div className="tv-panel-head">
              <div>
                <span className="eyebrow">{T("Dados brutos")}</span>
                <h3>{T("Tabela OHLC")} · {data.asset.ticker} · {timeframe}</h3>
                <p>{en ? `${data.bars?.length || 0} real bars. Bars with a single observation have open = high = low = close and are flagged.` : `${data.bars?.length || 0} barras reais. Barras com uma única observação têm open = high = low = close e são sinalizadas.`}</p>
              </div>
            </div>
            {data.bars?.length ? (
              <div className="tv-table-wrap">
                <table className="tv-table">
                  <thead><tr><th>Bucket (UTC)</th><th className="num">Open</th><th className="num">High</th><th className="num">Low</th><th className="num">Close</th><th className="num">{T("Ouro bruto")}</th><th className="num">{T("Transações")}</th><th className="num">{T("Obs.")}</th></tr></thead>
                  <tbody>
                    {data.bars.slice().reverse().map((b: any) => (
                      <tr key={b.bucket_start}>
                        <td className="mono">{fmtDate(b.bucket_start, true)}</td>
                        <td className="num mono">{fmtNum(b.open, 2)}</td>
                        <td className="num mono">{fmtNum(b.high, 2)}</td>
                        <td className="num mono">{fmtNum(b.low, 2)}</td>
                        <td className="num mono">{fmtNum(b.close, 2)}</td>
                        <td className="num mono">{b.gross_gold != null ? `${Number(b.gross_gold) > 0 ? "+" : ""}${fmtNum(Number(b.gross_gold), 2)} gold` : b.volume_gold > 0 ? `+${fmtNum(b.volume_gold, 2)} gold` : "—"}</td>
                        <td className="num mono">{b.trade_count > 0 ? fmtInt(b.trade_count) : "—"}</td>
                        <td className="num mono">{b.observation_count || 1}{b.observation_count === 1 ? (en ? " (flat)" : " (plana)") : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="tv-empty">{T("Sem barras para este período.")}</p>}
          </section>
        )}

        {bottomTab === "heatmap" && <HeatmapPanel />}
        {bottomTab === "economia" && <EconomyPanel />}
        {bottomTab === "macro" && <MacroPanoramaPage embedded />}
      </section>
    </div>
  );
}
