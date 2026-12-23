import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { fmtCompact, fmtDate, fmtInt, fmtNum, fmtPct } from "../format";
import { LineChart } from "./charts";
import { ErrorBox, Loading, SectionHead } from "./ui";
import { useAutoRefresh } from "../useAutoRefresh";
import { useLandingLang } from "../landingLang";

type HeatItem = {
  name: string;
  nationName?: string | null;
  balance: number;
  sharePct: number;
  changePct: number | null;
  residents: number;
  towns?: number | null;
  townBlocks: number;
};

type Rect = HeatItem & { x: number; y: number; w: number; h: number };

function layoutTreemap(items: HeatItem[], x: number, y: number, w: number, h: number, out: Rect[]) {
  if (!items.length) return;
  if (items.length === 1) {
    out.push({ ...items[0], x, y, w, h });
    return;
  }
  const total = items.reduce((s, it) => s + Math.max(1, it.balance), 0);
  let acc = 0;
  let split = 1;
  for (let i = 0; i < items.length - 1; i++) {
    acc += Math.max(1, items[i].balance);
    if (acc >= total / 2) { split = i + 1; break; }
  }
  const left = items.slice(0, Math.max(1, split));
  const right = items.slice(Math.max(1, split));
  const leftSum = left.reduce((s, it) => s + Math.max(1, it.balance), 0);
  const ratio = total > 0 ? leftSum / total : 0.5;
  if (w >= h) {
    const leftW = w * ratio;
    layoutTreemap(left, x, y, leftW, h, out);
    layoutTreemap(right, x + leftW, y, w - leftW, h, out);
  } else {
    const leftH = h * ratio;
    layoutTreemap(left, x, y, w, leftH, out);
    layoutTreemap(right, x, y + leftH, w, h - leftH, out);
  }
}

function heatColor(changePct: number | null) {
  if (changePct == null) return "#2a313c";
  if (changePct > 0) return `rgba(38, 166, 154, ${Math.min(0.9, 0.28 + Math.abs(changePct) / 24)})`;
  if (changePct < 0) return `rgba(239, 83, 80, ${Math.min(0.9, 0.28 + Math.abs(changePct) / 24)})`;
  return "#343c48";
}

export function HeatmapPanel() {
  const { lang } = useLandingLang();
  const en = lang === "en";
  const [scope, setScope] = useState<"nation" | "town">("nation");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      setData(await api(`/api/analytics/heatmap?scope=${scope}&limit=48`));
    } catch (e) {
      setError(e instanceof Error ? e.message : en ? "Error loading heatmap" : "Erro ao carregar heatmap");
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [scope]);
  useAutoRefresh(() => { load(); });

  const rects = useMemo(() => {
    if (!data?.items?.length) return [];
    const out: Rect[] = [];
    layoutTreemap(data.items, 0, 0, 1000, 430, out);
    return out;
  }, [data]);

  return (
    <section className="tv-analytics-panel">
      <div className="tv-panel-head">
        <div>
          <span className="eyebrow">{en ? "Market map" : "Mapa de mercado"}</span>
          <h3>{en ? `Heatmap by ${scope === "nation" ? "Nations" : "Towns"}` : `Heatmap por ${scope === "nation" ? "Nações" : "Towns"}`}</h3>
          <p>{en ? "Area proportional to observed balance in the latest snapshot. Color shows real change vs the reference snapshot (~24h earlier or the oldest available); gray = no comparable previous snapshot." : "Área proporcional ao saldo observado no snapshot mais recente. Cor indica a variação real vs o snapshot de referência (~24h atrás ou o mais antigo disponível); cinza = sem snapshot anterior comparável."}</p>
        </div>
        <div className="segmented dark">
          <button type="button" className={scope === "nation" ? "active" : ""} onClick={() => setScope("nation")}>{en ? "Nations" : "Nações"}</button>
          <button type="button" className={scope === "town" ? "active" : ""} onClick={() => setScope("town")}>Towns</button>
        </div>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading label={en ? "Loading heatmap…" : "Carregando heatmap…"} />}
      {data && (
        <>
          <div className="tv-metric-strip">
            <div><span>{en ? "Entities" : "Entidades"}</span><strong>{fmtInt(data.totalEntities)}</strong></div>
            <div><span>{en ? "Observed balance" : "Saldo observado"}</span><strong>{fmtCompact(data.totalBalance)} <small>gold</small></strong></div>
            <div><span>HHI</span><strong>{fmtNum(data.hhi, 0)}</strong><small>{en ? "out of 10,000" : "de 10.000"}</small></div>
            <div><span>CR4</span><strong>{fmtNum(data.cr4, 1)}%</strong><small>top 4 share</small></div>
            <div><span>{en ? "Effective N" : "N efetivo"}</span><strong>{fmtNum(data.effectiveN, 1)}</strong><small>1 / Σs²</small></div>
          </div>
          <div className="tv-heatmap-wrap">
            <svg viewBox="0 0 1000 430" className="tv-heatmap" role="img" aria-label={en ? `Heatmap of ${scope === "nation" ? "nations" : "towns"} by observed balance` : `Heatmap de ${scope === "nation" ? "nações" : "towns"} por saldo observado`}>
              {rects.map((r, i) => {
                const showLabel = r.w > 62 && r.h > 30;
                const showValue = r.w > 82 && r.h > 48;
                return (
                  <g key={`${r.name}-${i}`}>
                    <rect x={r.x} y={r.y} width={Math.max(0, r.w - 1.5)} height={Math.max(0, r.h - 1.5)} fill={heatColor(r.changePct)} stroke="#0d1014" strokeWidth={1.5}>
                      <title>{en ? `${r.name}${r.nationName ? ` · ${r.nationName}` : ""}\nBalance: ${fmtInt(r.balance)} gold\nShare: ${fmtNum(r.sharePct, 2)}%\nChange vs reference: ${r.changePct == null ? "no previous snapshot" : `${r.changePct >= 0 ? "+" : ""}${fmtNum(r.changePct, 2)}%`}${data.previousSnapshotDate ? ` (${fmtDate(data.previousSnapshotDate, true)})` : ""}` : `${r.name}${r.nationName ? ` · ${r.nationName}` : ""}\nSaldo: ${fmtInt(r.balance)} gold\nParticipação: ${fmtNum(r.sharePct, 2)}%\nVariação vs referência: ${r.changePct == null ? "sem snapshot anterior" : `${r.changePct >= 0 ? "+" : ""}${fmtNum(r.changePct, 2)}%`}${data.previousSnapshotDate ? ` (${fmtDate(data.previousSnapshotDate, true)})` : ""}`}</title>
                    </rect>
                    {showLabel && (
                      <text x={r.x + 7} y={r.y + 17} className="tv-heat-label">
                        {r.name.length > Math.floor(r.w / 7) ? r.name.slice(0, Math.max(3, Math.floor(r.w / 7))) + "…" : r.name}
                      </text>
                    )}
                    {showValue && (
                      <text x={r.x + 7} y={r.y + 31} className="tv-heat-value">
                        {fmtCompact(r.balance)} · {r.changePct == null ? "—" : `${r.changePct >= 0 ? "+" : ""}${fmtNum(r.changePct, 1)}%`}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="tv-source-note">{en ? `Source: nations/towns tables from official snapshots · latest ${fmtDate(data.snapshotDate, true)}${data.previousSnapshotDate ? ` · change vs ${fmtDate(data.previousSnapshotDate, true)} (${data.comparisonBasis === "24h" ? "~24h reference" : "oldest available"})` : " · no previous snapshot for comparison"} · showing ${data.shown} of ${data.totalEntities} entities · HHI/CR4 computed over all entities.` : `Fonte: tabelas nations/towns dos snapshots oficiais · mais recente ${fmtDate(data.snapshotDate, true)}${data.previousSnapshotDate ? ` · variação vs ${fmtDate(data.previousSnapshotDate, true)} (${data.comparisonBasis === "24h" ? "referência ~24h" : "mais antigo disponível"})` : " · sem snapshot anterior para comparação"} · exibindo ${data.shown} de ${data.totalEntities} entidades · HHI/CR4 calculados sobre todas as entidades.`}</p>
        </>
      )}
    </section>
  );
}

function StatusBadge({ ok, label }: { ok: boolean; label?: string }) {
  const { lang } = useLandingLang();
  const en = lang === "en";
  return <span className={`tv-status-badge ${ok ? "ok" : "off"}`}>{label || (en ? (ok ? "Available" : "Unavailable") : (ok ? "Disponível" : "Indisponível"))}</span>;
}

export function IndicatorAvailabilityPanel({ indicators, metadata }: { indicators: any; metadata: any }) {
  const { lang } = useLandingLang();
  const en = lang === "en";
  if (!indicators) return null;
  const rows: Array<any> = [
    ...(indicators.sma || []),
    ...(indicators.ema || []),
    indicators.bollinger,
    indicators.rsi,
    indicators.macd,
    indicators.volume
  ].filter(Boolean);

  return (
    <section className="tv-analytics-panel">
      <div className="tv-panel-head">
        <div>
          <span className="eyebrow">{en ? "Indicator integrity" : "Integridade dos indicadores"}</span>
          <h3>{en ? "Availability, formula and history" : "Disponibilidade, fórmula e histórico"}</h3>
          <p>{en ? "Indicators are only calculated when the series has the minimum number of bars. Without enough history, the panel reports the limitation instead of estimating values." : "Indicadores só são calculados quando a série tem o mínimo de barras. Sem histórico suficiente, o painel informa a limitação em vez de estimar valores."}</p>
        </div>
        <div className="tv-meta-chip">{metadata?.bars ?? 0} {en ? "bars" : "barras"} · {metadata?.observationsInRange ?? 0} {en ? "observations" : "observações"}</div>
      </div>
      <div className="tv-table-wrap">
        <table className="tv-table">
          <thead>
            <tr><th>{en ? "Indicator" : "Indicador"}</th><th>{en ? "Minimum" : "Mínimo"}</th><th>{en ? "Bars used" : "Barras usadas"}</th><th>Status</th><th>{en ? "Observation / formula" : "Observação / fórmula"}</th></tr>
          </thead>
          <tbody>
            {rows.map((ind) => (
              <tr key={ind.id}>
                <td><strong>{ind.label}</strong></td>
                <td className="mono">{ind.minRequired} {en ? "bars" : "barras"}{ind.id === "rsi14" ? " (14+1)" : ""}</td>
                <td className="mono">{ind.observationsUsed ?? metadata?.bars ?? 0}</td>
                <td><StatusBadge ok={ind.available} /></td>
                <td className="tv-muted-cell">{ind.reason || (ind.available && ind.note ? (ind.id === "volume" && en ? (ind.mode === "variation" ? "Net change in observed gold balance per bar (official snapshots); zero is real, no interpolation." : "Sum of real sales (ShopSoldItem) per bar from verified opt-in shops only.") : ind.note) : (ind.points?.length ? (en ? `${ind.points.length} valid point(s) calculated on the selected series.` : `${ind.points.length} ponto(s) válido(s) calculado(s) sobre a série selecionada.`) : (en ? "Calculated on the selected series." : "Calculado sobre a série selecionada.")))}</td>
              </tr>
            ))}
            <tr>
              <td><strong>{en ? "Realized volatility" : "Volatilidade realizada"}</strong></td>
              <td className="mono">{en ? "10 returns" : "10 retornos"}</td>
              <td className="mono">{indicators.volatility?.returnsUsed ?? 0}</td>
              <td><StatusBadge ok={Boolean(indicators.volatility?.available)} /></td>
              <td className="tv-muted-cell">{indicators.volatility?.available ? en ? `${fmtNum(indicators.volatility.valuePct, 4)}% per bar (sample standard deviation of log-returns; not annualized)` : `${fmtNum(indicators.volatility.valuePct, 4)}% por barra (desvio-padrão amostral dos log-returns; não anualizado)` : indicators.volatility?.reason}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="tv-formula-grid">
        <div><strong>SMA(n)</strong><code>{en ? "arithmetic mean of the last n closes" : "média aritmética dos últimos n fechamentos"}</code><small>{en ? "Valid from n bars." : "Válida a partir de n barras."}</small></div>
        <div><strong>EMA(n)</strong><code>k = 2/(n+1); EMA_t = C_t·k + EMA_(t−1)·(1−k)</code><small>{en ? "Seed = SMA(n); valid from n bars." : "Seed = SMA(n); válida a partir de n barras."}</small></div>
        <div><strong>Bollinger(20, 2)</strong><code>SMA20 ± 2 × σ_populacional(20)</code><small>{en ? "Requires 20 closes." : "Requer 20 fechamentos."}</small></div>
        <div><strong>RSI(14)</strong><code>100 − 100/(1 + avgGainWilder/avgLossWilder)</code><small>{en ? "Requires 15 closes." : "Requer 15 fechamentos."}</small></div>
        <div><strong>MACD(12, 26, 9)</strong><code>EMA12 − EMA26; sinal = EMA9(MACD); hist = MACD − sinal</code><small>{en ? "Requires 34 bars for signal/histogram." : "Requer 34 barras para sinal/histograma."}</small></div>
        <div><strong>Ouro bruto</strong><code>Σ activity_events (ShopSoldItem).total por bucket</code><small>{en ? "Verified opt-in shops only; zero is not estimated." : "Somente lojas verificadas opt-in; zero não é estimado."}</small></div>
      </div>
    </section>
  );
}

export function EconomyPanel() {
  const { lang } = useLandingLang();
  const en = lang === "en";
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try { setData(await api("/api/analytics/economy")); }
    catch (e) { setError(e instanceof Error ? e.message : en ? "Error loading economic indicators" : "Erro ao carregar indicadores econômicos"); }
    finally { if (!quiet) setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(() => load(true));

  if (loading && !data) return <Loading label={en ? "Loading economic indicators…" : "Carregando indicadores econômicos…"} />;
  if (error) return <ErrorBox message={error} onRetry={() => load()} />;
  if (!data) return null;

  const series = (data.globalEvolution?.series || []).map((p: any) => ({ ts: p.ts, value: p.totalGold }));
  const prices = data.prices || {};
  const inflation = prices.inflation || {};
  const dispersion = prices.dispersion || {};
  const volatility = data.volatility?.global || {};

  return (
    <section className="tv-analytics-panel">
      <div className="tv-panel-head">
        <div>
          <span className="eyebrow">{en ? "Economic indicators" : "Indicadores econômicos"}</span>
          <h3>{en ? "Market cap, concentration and prices" : "Capitalização, concentração e preços"}</h3>
          <p>{en ? "Each metric declares its source, formula and periodicity. Price indicators remain unavailable until observed history exists in registered shops." : "Cada métrica declara fonte, fórmula e periodicidade. Indicadores de preços permanecem indisponíveis até existir histórico observado em lojas registradas."}</p>
        </div>
        <button type="button" className="tv-btn tv-btn-ghost" onClick={() => load()}>{en ? "Refresh" : "Atualizar"}</button>
      </div>

      <div className="tv-economy-grid">
        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Observed market capitalization" : "Market capitalization observada"}</span>
          <strong className="tv-big-number">{fmtCompact(data.marketCap?.totalGold)} <small>gold</small></strong>
          {data.marketCap?.changePct != null && (
            <span className={data.marketCap.changePct >= 0 ? "up" : "down"}>{data.marketCap.changePct >= 0 ? "+" : ""}{fmtNum(data.marketCap.changePct, 2)}{en ? "% vs previous snapshot" : "% vs snapshot anterior"}</span>
          )}
          <dl className="tv-kv">
            <div><dt>{en ? "Players" : "Jogadores"}</dt><dd>{fmtInt(data.marketCap?.breakdown?.players)} gold</dd></div>
            <div><dt>Towns</dt><dd>{fmtInt(data.marketCap?.breakdown?.towns)} gold</dd></div>
            <div><dt>{en ? "Nations" : "Nações"}</dt><dd>{fmtInt(data.marketCap?.breakdown?.nations)} gold</dd></div>
            <div><dt>{en ? "Source" : "Fonte"}</dt><dd>{fmtDate(data.marketCap?.asOf, true)} · snapshots</dd></div>
          </dl>
          <p className="tv-formula">{data.marketCap?.formula}</p>
        </article>

        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Market concentration" : "Concentração de mercado"}</span>
          <h4>HHI e CR4 por escopo</h4>
          {(["nations", "towns"] as const).map((key) => {
            const c = data.concentration?.[key];
            if (!c) return null;
            return (
              <div className="tv-mini-grid" key={key}>
                <div><span>{key === "nations" ? "Nações" : "Towns"}</span><strong>{fmtNum(c.hhi, 0)}</strong><small>HHI (0–10.000)</small></div>
                <div><span>CR4</span><strong>{fmtNum(c.cr4, 1)}%</strong><small>top 4</small></div>
                <div><span>{en ? "Effective N" : "N efetivo"}</span><strong>{fmtNum(c.effectiveN, 1)}</strong><small>{en ? "entities" : "entidades"}</small></div>
              </div>
            );
          })}
          <p className="tv-formula">{en ? "HHI = Σ(share_i²) × 10,000 · CR4 = sum of the 4 largest shares · balances from the latest snapshot." : "HHI = Σ(share_i²) × 10.000 · CR4 = soma das 4 maiores participações · saldos do último snapshot."}</p>
        </article>

        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Realized volatility" : "Volatilidade realizada"}</span>
          {volatility.available ? (
            <strong className="tv-big-number">{fmtNum(volatility.valuePct, 4)}% <small>{en ? "per bar" : "por barra"}</small></strong>
          ) : (
            <strong className="tv-big-number tv-unavailable">{en ? "Unavailable" : "Indisponível"}</strong>
          )}
          <p className="tv-small-note">{volatility.available ? en ? `${volatility.returnsUsed} returns on ${volatility.timeframe || ""} bars. ${volatility.method || ""}` : `${volatility.returnsUsed} retornos em barras ${volatility.timeframe || ""}. ${volatility.method || ""}` : volatility.reason}</p>
          <p className="tv-formula">{volatility.method || "Desvio-padrão amostral dos retornos logarítmicos; anualização só com timeframe regular."}</p>
        </article>

        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Observed inflation / deflation" : "Inflação / deflação observada"}</span>
          {inflation.available ? (
            <strong className={`tv-big-number ${inflation.changePct >= 0 ? "up" : "down"}`}>{inflation.changePct >= 0 ? "+" : ""}{fmtNum(inflation.changePct, 2)}%</strong>
          ) : (
            <strong className="tv-big-number tv-unavailable">{en ? "Unavailable" : "Indisponível"}</strong>
          )}
          <p className="tv-small-note">{inflation.available ? `Índice de preços ${fmtNum(inflation.latestIndex, 2)} vs ${fmtNum(inflation.previousIndex, 2)} · ${inflation.matchedItems} itens pareados · ${inflation.shops} lojas.` : inflation.reason}</p>
          <p className="tv-formula">{prices.priceIndex?.formula || "Índice encadeado de Jevons sobre itens pareados."}</p>
        </article>
      </div>

      <div className="tv-economy-chart-grid">
        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Global market evolution" : "Evolução do mercado global"}</span>
          <h4>{en ? "Observed virtual gold across snapshots" : "Ouro virtual observado nos snapshots"}</h4>
          {series.length > 1 ? (
            <LineChart data={series} height={240} color="#f4f6f8" format={(v) => fmtCompact(v)} label="Evolução do ouro virtual observado" />
          ) : (
            <p className="tv-empty">{en ? "Not enough historical series." : "Sem série histórica suficiente."}</p>
          )}
          <p className="tv-formula">Soma players.total + towns.total + nations.total em cada snapshot oficial. Sem interpolação.</p>
        </article>

        <article className="tv-info-card">
          <span className="eyebrow">{en ? "Cross-shop price dispersion" : "Dispersão de preços entre lojas"}</span>
          {dispersion.available ? (
            <div className="tv-table-wrap tv-table-short">
              <table className="tv-table">
                <thead><tr><th>Item</th><th>{en ? "Type" : "Tipo"}</th><th className="num">{en ? "Median" : "Mediana"}</th><th className="num">IQR</th><th className="num">CV</th><th className="num">{en ? "Shops" : "Lojas"}</th></tr></thead>
                <tbody>
                  {dispersion.items.slice(0, 10).map((it: any) => (
                    <tr key={it.item + it.type}>
                      <td>{it.item_name}</td><td>{it.type === "buying" ? (en ? "Buy" : "Compra") : (en ? "Sell" : "Venda")}</td>
                      <td className="num mono">{fmtNum(it.median, 2)}</td><td className="num mono">{fmtNum(it.iqr, 2)}</td>
                      <td className="num mono">{it.cvPct != null ? `${fmtNum(it.cvPct, 1)}%` : "—"}</td><td className="num mono">{it.shops}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="tv-empty">{dispersion.reason}</p>
          )}
          <p className="tv-formula">Mediana, p25/p75, IQR e CV dos preços unitários anunciados por item entre lojas publicadas. Preço anunciado ≠ transação realizada.</p>
        </article>
      </div>
    </section>
  );
}
