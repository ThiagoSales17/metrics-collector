import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Info, Minus, Search, Star, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { changeClass, fmtCompact, fmtDate, fmtNum } from "../format";
import { CandlestickChart } from "../components/charts";
import { EmptyState, ErrorBox, KindBadge, Loading, SectionHead } from "../components/ui";
import { useAutoRefresh } from "../useAutoRefresh";

const scopes = [
  { key: "all", label: "Todos" },
  { key: "global", label: "Global" },
  { key: "nation", label: "Nações" },
  { key: "town", label: "Towns" },
  { key: "shop", label: "Lojas" }
];
const periods = [
  { key: "intraday", label: "Intradiário" },
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "all", label: "Máx." }
];

export function coverageLabel(a: any): string {
  const c = a.coverage || {};
  if (a.kind === "shop" || c.source) return c.verified ? "loja verificada pela administração" : "loja não verificada";
  if (c.activityIncluded) return `macro + ${c.verifiedShops || 1} loja${c.verifiedShops === 1 ? "" : "s"}`;
  return "macro";
}

function MoverList({ title, items, tone }: { title: string; items: any[]; tone: "green" | "red" }) {
  return (
    <div className="movers-col">
      <h3>{title}</h3>
      {items.length === 0 ? <p className="muted small">Sem ativos com variação neste período.</p> : (
        <ul className="mover-list">
          {items.map((a: any) => (
            <li key={a.ticker}>
              <Link to={`/dashboard/bolsa/${a.ticker}`} className="mover-link">
                <span className="mover-name"><strong>{a.ticker}</strong><small>{a.name}</small></span>
                <span className={`change-block ${a.changePct >= 0 ? "up" : "down"}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BolsaPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedScope = searchParams.get("scope");
  const initialScope = requestedScope && ["all", "global", "nation", "town", "shop"].includes(requestedScope) ? requestedScope : "all";
  const [scope, setScope] = useState(initialScope);
  const [chartPeriod, setChartPeriod] = useState("intraday");
  const [etgChart, setEtgChart] = useState<any>(null);
  const [tablePeriod, setTablePeriod] = useState("24h");
  const [sort, setSort] = useState("change");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (!quiet) setError(null);
    try {
      const params = new URLSearchParams({ scope, period: tablePeriod, sort, page: String(page), perPage: "24" });
      if (q.trim()) params.set("q", q.trim());
      setData(await api(`/api/bolsa/overview?${params}`));
    } catch (e) { if (!quiet) setError(e instanceof Error ? e.message : "Erro"); }
    finally { if (!quiet) setLoading(false); }
  };
  const loadEtg = async (quiet = false) => {
    try { setEtgChart(await api(`/api/bolsa/assets/ETG?period=${chartPeriod}`)); }
    catch (e) { if (!quiet) setError(e instanceof Error ? e.message : "Erro"); }
  };
  useEffect(() => { load(); }, [scope, tablePeriod, sort, page]);
  useEffect(() => { loadEtg(); }, [chartPeriod]);
  useAutoRefresh(() => { load(true); loadEtg(true); });
  useEffect(() => { const t = setTimeout(() => { setPage(1); load(); }, 350); return () => clearTimeout(t); }, [q]);

  async function toggleWatch(ticker: string, current: boolean) {
    if (!user) return;
    try {
      await api(`/api/bolsa/watchlist/${ticker}`, { method: current ? "DELETE" : "POST" });
      await load();
    } catch {}
  }

  const g = etgChart || data?.global;
  const breadth = data?.breadth || { up: 0, down: 0, flat: 0, total: 0 };
  const total = breadth.total || 0;
  const pctUp = total ? (breadth.up / total) * 100 : 0;
  const pctFlat = total ? (breadth.flat / total) * 100 : 0;
  const pctDown = total ? (breadth.down / total) * 100 : 0;
  const counts = data?.counts || {};
  const gainers = (data?.topGainers || []).filter((a: any) => a.changePct > 0.0001);
  const losers = (data?.topLosers || []).slice().reverse().filter((a: any) => a.changePct < -0.0001);

  return (
    <div className="container page bolsa-page">
      <header className="page-header bolsa-dash-header">
        <div>
          <span className="eyebrow"><TrendingUp size={14} /> Bolsa de índices · dashboard</span>
          <h1>Dashboard da <em>Bolsa</em></h1>
          <p className="page-lede">Global, Nações, Towns e Lojas registradas em um só pregão. Candles OHLC calculados com observações reais; o ouro bruto mostra a variação do saldo em ouro nos ativos macro e as vendas rastreadas nas lojas — sem candles inventados e sem book fictício.</p>
        </div>
        <div className="disclaimer-box">
          <Info size={16} />
          <p>Índices sintéticos em pontos (base 100). Não são ações, não movem gold e não são recomendação de investimento.</p>
        </div>
      </header>

      <section className="dash-kpi-grid" aria-label="Resumo da Bolsa">
        <div className="dash-kpi black">
          <span className="dash-kpi-label">Índice Global · ETG</span>
          <strong className="dash-kpi-value">{g ? fmtNum(g.level, 2) : "—"}</strong>
          {g && <span className={`change-block ${g.changePct >= 0 ? "up" : "down"}`}>{g.changePct >= 0 ? "+" : ""}{fmtNum(g.changePct, 2)}%</span>}
          <small>{g ? `última observação ${fmtDate(g.ts, true)}` : "sem observação"}</small>
        </div>
        <div className="dash-kpi green">
          <span className="dash-kpi-label">Altas no período</span>
          <strong className="dash-kpi-value">{breadth.up}</strong>
          <small>{total ? `${fmtNum(pctUp, 1)}% dos ativos` : "sem ativos"}</small>
        </div>
        <div className="dash-kpi red">
          <span className="dash-kpi-label">Baixas no período</span>
          <strong className="dash-kpi-value">{breadth.down}</strong>
          <small>{total ? `${fmtNum(pctDown, 1)}% dos ativos` : "sem ativos"}</small>
        </div>
        <div className="dash-kpi white">
          <span className="dash-kpi-label">Ativos rastreados</span>
          <strong className="dash-kpi-value">{data?.total ?? 0}</strong>
          <small>{counts.nation || 0} nações · {counts.town || 0} towns · {counts.shop || 0} lojas · ouro bruto {fmtCompact(data?.totalVolume || 0)} gold</small>
        </div>
      </section>

      <div className="bolsa-dash-grid">
        <section className="dash-chart-panel" aria-labelledby="etg-dash-title">
          <div className="dash-chart-head">
            <div>
              <div className="ticker-row"><span className="ticker">ETG</span><KindBadge kind="global" /></div>
              <h2 id="etg-dash-title">{g?.asset?.display_name || g?.name || "Índice Global"}</h2>
            </div>
            <div className="dash-chart-controls">
              <div className="segmented dark" aria-label="Período do gráfico">
                {periods.map((p) => (
                  <button key={p.key} type="button" className={chartPeriod === p.key ? "active" : ""} onClick={() => setChartPeriod(p.key)}>{p.label}</button>
                ))}
              </div>
              {g && <div className="dash-chart-level"><strong>{fmtNum(g.level, 2)}</strong><span className={changeClass(g.changePct)}>{g.changePct >= 0 ? "+" : ""}{fmtNum(g.changePct, 2)}%</span></div>}
            </div>
          </div>
          <CandlestickChart bars={g?.bars || []} height={370} emptyLabel="Índice Global sem observações." />
          <div className="dash-chart-foot">
            <span>{chartPeriod === "intraday" ? "Barras de 10 min · coleta a cada ~5 min" : `Base 100 em ${fmtDate(g?.bars?.[0]?.bucket_start)}`} · {g?.bars?.length || 0} barras reais</span>
            <Link to="/dashboard/bolsa/ETG" className="text-link light">Abrir ativo ETG <ArrowUpRight size={14} /></Link>
          </div>
        </section>

        <aside className="dash-side">
          <section className="panel breadth-panel">
            <div className="panel-head"><h3>Força do mercado</h3><span className="metric-chip">{total} ativos</span></div>
            <div className="breadth-blocks">
              <div className="breadth-block green"><span><TrendingUp size={13} /> Altas</span><strong>{breadth.up}</strong></div>
              <div className="breadth-block black"><span><Minus size={13} /> Estáveis</span><strong>{breadth.flat}</strong></div>
              <div className="breadth-block red"><span><TrendingDown size={13} /> Baixas</span><strong>{breadth.down}</strong></div>
            </div>
            <div className="breadth-bar" aria-label={`${breadth.up} altas, ${breadth.flat} estáveis, ${breadth.down} baixas`}>
              <span className="up" style={{ width: `${pctUp}%` }} />
              <span className="flat" style={{ width: `${pctFlat}%` }} />
              <span className="down" style={{ width: `${pctDown}%` }} />
            </div>
            <p className="muted small">Variação contra a observação anterior disponível no período selecionado. Bases pequenas podem oscilar bastante.</p>
          </section>

          <section className="panel movers-panel">
            <div className="panel-head"><h3>Movimentações</h3><span className="panel-note">maiores variações do escopo</span></div>
            <div className="movers-grid">
              <MoverList title="Maiores altas" items={gainers} tone="green" />
              <MoverList title="Maiores baixas" items={losers} tone="red" />
            </div>
          </section>

          <section className="panel watchlist-mini">
            <div className="panel-head"><h3>Watchlist</h3><Link to="/dashboard/minha-loja" className="text-link">{user ? "Minha conta" : "Entrar"} <ArrowUpRight size={13} /></Link></div>
            {user && data?.watchlist?.length ? (
              <ul className="watchlist-rows">
                {data.watchlist.map((a: any) => (
                  <li key={a.ticker}><Link to={`/dashboard/bolsa/${a.ticker}`}><strong>{a.ticker}</strong><span>{a.name}</span></Link><span className={`change-block ${a.changePct >= 0 ? "up" : "down"}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span></li>
                ))}
              </ul>
            ) : (
              <p className="muted small">{user ? "Marque ativos com a estrela no board para acompanhar aqui." : "Entre na sua conta e use a estrela no board para montar sua watchlist."}</p>
            )}
          </section>
        </aside>
      </div>

      <div className="bolsa-toolbar">
        <div className="segmented" role="tablist" aria-label="Tipo de ativo">
          {scopes.map((s) => (
            <button key={s.key} type="button" role="tab" aria-selected={scope === s.key} className={scope === s.key ? "active" : ""} onClick={() => { setScope(s.key); setPage(1); }}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <label className="search-field">
            <Search size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ticker ou nome…" aria-label="Buscar ativo" />
          </label>
          <select className="select" value={tablePeriod} onChange={(e) => { setTablePeriod(e.target.value); setPage(1); }} aria-label="Período da tabela" title="Período usado na variação do índice e no ouro bruto da tabela">
            {periods.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Ordenar ativos">
            <option value="change">Maior variação</option>
            <option value="level">Maior nível</option>
            <option value="size">Maior população</option>
            <option value="volume">Maior ouro bruto</option>
            <option value="name">Nome A–Z</option>
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading label="Carregando o dashboard da Bolsa…" />}

      <section className="section-block bolsa-board-section">
        <SectionHead
          kicker="Board de ativos"
          title={scope === "shop" ? "Lojas na Bolsa" : scope === "global" ? "Índice Global" : "Ativos por escopo"}
          description={`${data?.total ?? 0} ativo${data?.total === 1 ? "" : "s"} · período selecionado: ${periods.find((p) => p.key === tablePeriod)?.label || tablePeriod} · Variação = nível do índice (pontos) da primeira até a última observação do período · Ouro bruto = variação líquida do saldo em ouro no período · bases pequenas podem ter variações extremas`}
        />
        {loading && data && <div className="inline-loading"><span className="spinner" /> Atualizando board…</div>}
        {!loading && data?.items?.length === 0 && (
          <EmptyState title={scope === "shop" ? "Nenhuma loja participa da Bolsa ainda." : "Nenhum ativo encontrado."}>
            {scope === "shop"
              ? "Cadastre sua loja, informe itens com preço e estoque e ative “Participar da Bolsa”. Lojas verificadas pela administração e com opt-in alimentam os índices; itens de todas as lojas ficam expostos no diretório e no Mercado."
              : "Tente outro filtro ou escopo."}
            {scope === "shop" && <Link to="/dashboard/lojas/nova" className="btn btn-primary btn-small">Cadastrar minha loja</Link>}
          </EmptyState>
        )}
        {data?.items?.length > 0 && (
          <>
            <div className="table-scroll panel board-table-wrap">
              <table className="data-table board-table">
                <thead>
                  <tr>
                    <th>Ticker</th><th>Ativo</th><th>Tipo</th><th className="num">Nível</th><th className="num" title="Variação percentual do nível do índice (em pontos) entre a primeira e a última observação do período selecionado">Variação</th><th className="num" title="Variação líquida do saldo em ouro no período (ativos macro) ou vendas reais rastreadas (lojas)">Ouro bruto</th><th>Cobertura</th><th aria-label="Watchlist" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((a: any) => (
                    <tr key={a.ticker}>
                      <td><Link to={`/dashboard/bolsa/${a.ticker}`} className="ticker-link">{a.ticker}</Link></td>
                      <td><Link to={`/dashboard/bolsa/${a.ticker}`} className="asset-name">{a.name}<small>{a.subtitle}</small></Link></td>
                      <td><KindBadge kind={a.kind} /></td>
                      <td className="num mono">{fmtNum(a.level, 2)}</td>
                      <td className="num"><span className={`change-block ${a.changePct > 0.0001 ? "up" : a.changePct < -0.0001 ? "down" : "flat"}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span></td>
                      <td className="num mono" title={a.kind === "shop" ? "Vendas reais rastreadas no período" : "Variação líquida do saldo em ouro no período"}>
                        {Math.abs(Number(a.volumeGold) || 0) > 0.0001
                          ? `${a.kind !== "shop" && Number(a.volumeGold) > 0 ? "+" : ""}${fmtCompact(Number(a.volumeGold))} gold`
                          : a.grossGoldChange === 0 ? "0 gold" : <span className="muted">—</span>}
                      </td>
                      <td><span className="coverage-pill">{coverageLabel(a)}</span></td>
                      <td>
                        {user ? (
                          <button type="button" className={`star-btn ${a.watchlisted ? "active" : ""}`} onClick={() => toggleWatch(a.ticker, a.watchlisted)} aria-label={a.watchlisted ? "Remover da watchlist" : "Adicionar à watchlist"} title={a.watchlisted ? "Remover da watchlist" : "Adicionar à watchlist"}>
                            <Star size={16} fill={a.watchlisted ? "currentColor" : "none"} />
                          </button>
                        ) : (
                          <Link to="/login" className="star-btn" title="Entre para usar a watchlist" aria-label="Entrar para usar a watchlist"><Star size={16} /></Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pages > 1 && (
              <div className="pager">
                <button type="button" className="btn btn-outline btn-small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Anterior</button>
                <span className="muted small">Página {data.page} de {data.pages}</span>
                <button type="button" className="btn btn-outline btn-small" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Próxima →</button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="section-block bolsa-legend">
        <div className="legend-grid">
          <div><h3><span className="swatch up" /> Alta</h3><p>Fechamento acima da abertura da barra. O número exibido no board compara a última observação com a anterior disponível.</p></div>
          <div><h3><span className="swatch down" /> Baixa</h3><p>Fechamento abaixo da abertura. Cores nunca são o único sinal: há sinais +/− e valores numéricos.</p></div>
          <div><h3><span className="swatch flat" /> Estável / sem nova coleta</h3><p>Quando não há nova observação no período, a barra fica plana e sinalizada. O motor não inventa oscilação.</p></div>
        </div>
      </section>
    </div>
  );
}
