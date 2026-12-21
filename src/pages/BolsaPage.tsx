import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Search, Star, TrendingUp, TrendingDown, Minus, Info } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { changeClass, fmtCompact, fmtDate, fmtInt, fmtNum } from "../format";
import { CandlestickChart } from "../components/charts";
import { EmptyState, ErrorBox, KindBadge, Loading, SectionHead } from "../components/ui";

const scopes = [
  { key: "all", label: "Todos" },
  { key: "global", label: "Global" },
  { key: "nation", label: "Nações" },
  { key: "town", label: "Towns" },
  { key: "shop", label: "Lojas" }
];
const periods = [
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "all", label: "Máx." }
];

export function coverageLabel(a: any): string {
  const c = a.coverage || {};
  if (a.kind === "shop" || c.source) return c.verified ? "loja verificada" : "loja declarada";
  if (c.activityIncluded) return `macro + ${c.verifiedShops || 1} loja${c.verifiedShops === 1 ? "" : "s"}`;
  return "macro";
}

export function BolsaPage() {
  const { user } = useAuth();
  const [scope, setScope] = useState("all");
  const [period, setPeriod] = useState("all");
  const [sort, setSort] = useState("change");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ scope, period, sort, page: String(page), perPage: "24" });
      if (q.trim()) params.set("q", q.trim());
      setData(await api(`/api/bolsa/overview?${params}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [scope, period, sort, page]);
  useEffect(() => { const t = setTimeout(() => { setPage(1); load(); }, 350); return () => clearTimeout(t); }, [q]);

  async function toggleWatch(ticker: string, current: boolean) {
    if (!user) return;
    try {
      await api(`/api/bolsa/watchlist/${ticker}`, { method: current ? "DELETE" : "POST" });
      setData((d: any) => d ? { ...d, items: d.items.map((x: any) => x.ticker === ticker ? { ...x, watchlisted: !current } : x) } : d);
    } catch {}
  }

  const g = data?.global;
  const breadth = data?.breadth;
  const total = breadth?.total || 0;
  const pctUp = total ? (breadth.up / total) * 100 : 0;
  const pctFlat = total ? (breadth.flat / total) * 100 : 0;
  const pctDown = total ? (breadth.down / total) * 100 : 0;

  return (
    <div className="container page bolsa-page">
      <header className="page-header bolsa-header">
        <div>
          <span className="eyebrow"><TrendingUp size={14} /> Bolsa de índices · dados observados</span>
          <h1>O mercado do EarthMC,<br /><em>em pontos.</em></h1>
          <p className="page-lede">
            Global, Nações, Towns e Lojas registradas. Cada candle usa observações reais de snapshots e da atividade das lojas — sem candles inventados, sem book fictício.
          </p>
        </div>
        <div className="disclaimer-box">
          <Info size={16} />
          <p>Índices sintéticos em pontos (base 100). Não são ações, não movem gold e não são recomendação de investimento.</p>
        </div>
      </header>

      <div className="bolsa-toolbar">
        <div className="segmented" role="tablist" aria-label="Tipo de ativo">
          {scopes.map((s) => (
            <button key={s.key} type="button" role="tab" aria-selected={scope === s.key} className={scope === s.key ? "active" : ""} onClick={() => { setScope(s.key); setPage(1); }}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <div className="segmented subtle" aria-label="Período">
            {periods.map((p) => (
              <button key={p.key} type="button" className={period === p.key ? "active" : ""} onClick={() => { setPeriod(p.key); setPage(1); }}>{p.label}</button>
            ))}
          </div>
          <label className="search-field">
            <Search size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ticker ou nome…" aria-label="Buscar ativo" />
          </label>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading label="Carregando a Bolsa…" />}

      {g && (
        <section className="bolsa-hero-card" aria-labelledby="etg-title">
          <div className="bolsa-hero-main">
            <div className="bolsa-hero-head">
              <div>
                <div className="ticker-row"><span className="ticker">{g.ticker}</span><KindBadge kind="global" /></div>
                <h2 id="etg-title">{g.name}</h2>
                <span className="bolsa-updated">Última observação: {fmtDate(g.ts, true)}</span>
              </div>
              <div className="bolsa-level">
                <strong>{fmtNum(g.level, 2)}</strong>
                <span className={changeClass(g.changePct)}>{g.changePct >= 0 ? "+" : ""}{fmtNum(g.changePct, 2)}%</span>
              </div>
            </div>
            <CandlestickChart bars={g.bars || []} height={340} emptyLabel="Índice Global sem observações." />
            <div className="bolsa-chart-foot">
              <span>Base 100 em {fmtDate(g.bars?.[0]?.bucket_start)}</span>
              <span>{g.bars?.length || 0} barras reais · {g.coverage?.dimensions?.join(" · ") || "macro"}</span>
              <Link to="/bolsa/ETG" className="text-link light">Abrir ativo <ArrowUpRight size={14} /></Link>
            </div>
          </div>
          <aside className="bolsa-hero-side">
            <div>
              <span className="eyebrow light">Força do mercado</span>
              <h3>Altas, baixas e estáveis</h3>
              <div className="breadth-numbers">
                <span className="up"><TrendingUp size={14} /> {breadth?.up ?? 0} altas</span>
                <span className="flat"><Minus size={14} /> {breadth?.flat ?? 0} estáveis</span>
                <span className="down"><TrendingDown size={14} /> {breadth?.down ?? 0} baixas</span>
              </div>
              <div className="breadth-bar" aria-label={`${breadth?.up ?? 0} altas, ${breadth?.flat ?? 0} estáveis, ${breadth?.down ?? 0} baixas`}>
                <span className="up" style={{ width: `${pctUp}%` }} />
                <span className="flat" style={{ width: `${pctFlat}%` }} />
                <span className="down" style={{ width: `${pctDown}%` }} />
              </div>
              <p className="muted small">{total} ativos no escopo selecionado. Variação contra a observação anterior disponível.</p>
            </div>
            <div className="coverage-note">
              <span className="eyebrow light">Cobertura do índice</span>
              <p>Macro: saldos observados, população e território. Atividade e oferta entram só quando há lojas verificadas opt-in com cobertura mínima.</p>
              <Link to="/metodologia" className="text-link light">Como o índice é calculado <ArrowUpRight size={14} /></Link>
            </div>
          </aside>
        </section>
      )}

      <section className="section-block">
        <SectionHead
          kicker="Board de ativos"
          title={scope === "shop" ? "Lojas na Bolsa" : scope === "global" ? "Índice Global" : "Ativos por escopo"}
          description={`${data?.total ?? 0} ativo${data?.total === 1 ? "" : "s"} · variação contra a observação anterior disponível · período: ${periods.find((p) => p.key === period)?.label}. Bases pequenas podem ter variações percentuais extremas.`}
          action={
            <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Ordenar ativos">
              <option value="change">Maior variação</option>
              <option value="level">Maior nível</option>
              <option value="size">Maior população</option>
              <option value="volume">Maior volume</option>
              <option value="name">Nome A–Z</option>
            </select>
          }
        />
        {loading && data && <div className="inline-loading"><span className="spinner" /> Atualizando board…</div>}
        {!loading && data?.items?.length === 0 && (
          <EmptyState title={scope === "shop" ? "Nenhuma loja participa da Bolsa ainda." : "Nenhum ativo encontrado."}>
            {scope === "shop"
              ? "Cadastre sua loja, informe itens com preço e estoque e ative “Participar da Bolsa”. Lojas verificadas com vendas via API alimentam também a atividade dos índices."
              : "Tente outro filtro ou escopo."}
            {scope === "shop" && <Link to="/lojas/nova" className="btn btn-primary btn-small">Cadastrar minha loja</Link>}
          </EmptyState>
        )}
        {data?.items?.length > 0 && (
          <>
            <div className="table-scroll panel board-table-wrap">
              <table className="data-table board-table">
                <thead>
                  <tr>
                    <th>Ticker</th><th>Ativo</th><th>Tipo</th><th className="num">Nível</th><th className="num">Variação</th><th className="num">Volume</th><th>Cobertura</th><th aria-label="Watchlist" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((a: any) => (
                    <tr key={a.ticker}>
                      <td><Link to={`/bolsa/${a.ticker}`} className="ticker-link">{a.ticker}</Link></td>
                      <td><Link to={`/bolsa/${a.ticker}`} className="asset-name">{a.name}<small>{a.subtitle}</small></Link></td>
                      <td><KindBadge kind={a.kind} /></td>
                      <td className="num mono">{fmtNum(a.level, 2)}</td>
                      <td className={`num mono ${changeClass(a.changePct)}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</td>
                      <td className="num mono">{a.volumeGold > 0 ? `${fmtCompact(a.volumeGold)} gold` : <span className="muted">—</span>}</td>
                      <td><span className="coverage-pill">{coverageLabel(a)}</span></td>
                      <td>
                        {user ? (
                          <button type="button" className={`star-btn ${a.watchlisted ? "active" : ""}`} onClick={() => toggleWatch(a.ticker, a.watchlisted)} aria-label={a.watchlisted ? "Remover da watchlist" : "Adicionar à watchlist"} title={a.watchlisted ? "Remover da watchlist" : "Adicionar à watchlist"}>
                            <Star size={16} fill={a.watchlisted ? "currentColor" : "none"} />
                          </button>
                        ) : (
                          <Link to="/entrar" className="star-btn" title="Entre para usar a watchlist" aria-label="Entrar para usar a watchlist"><Star size={16} /></Link>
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
          <div><h3><span className="swatch down" /> Baixa</h3><p>Fechamento abaixo da abertura. Cores nunca são o único sinal: há setas, sinais +/− e valores numéricos.</p></div>
          <div><h3><span className="swatch flat" /> Estável / sem nova coleta</h3><p>Quando não há nova observação no período, a barra fica plana e sinalizada. O motor não inventa oscilação.</p></div>
        </div>
      </section>
    </div>
  );
}
