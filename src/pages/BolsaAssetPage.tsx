import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Info, Star } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { changeClass, fmtCompact, fmtDate, fmtInt, fmtNum, kindLabel, unitPrice } from "../format";
import { CandlestickChart } from "../components/charts";
import { ErrorBox, KindBadge, Loading, SectionHead } from "../components/ui";
import { MinecraftItemIcon } from "../components/MinecraftItemIcon";
import { useAutoRefresh } from "../useAutoRefresh";

const periods = [
  { key: "intraday", label: "Intradiário" },
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "all", label: "Máx." }
];

const dimLabels: Record<string, string> = {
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

export function BolsaAssetPage() {
  const { ticker = "" } = useParams();
  const { user } = useAuth();
  const isEtg = ticker.toUpperCase() === "ETG";
  const [period, setPeriod] = useState(isEtg ? "intraday" : "all");
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (!quiet) setError(null);
    try { setData(await api(`/api/bolsa/assets/${encodeURIComponent(ticker)}?period=${period}`)); }
    catch (e) { if (!quiet) setError(e instanceof Error ? e.message : "Erro"); }
    finally { if (!quiet) setLoading(false); }
  };
  useEffect(() => { setPeriod(ticker.toUpperCase() === "ETG" ? "intraday" : "all"); }, [ticker]);
  useEffect(() => { load(); }, [ticker, period]);
  useAutoRefresh(() => load(true));

  async function toggleWatch() {
    if (!user || !data) return;
    try {
      await api(`/api/bolsa/watchlist/${data.asset.ticker}`, { method: data.watchlisted ? "DELETE" : "POST" });
      setData({ ...data, watchlisted: !data.watchlisted });
    } catch {}
  }

  if (loading && !data) return <div className="container page"><Loading label="Carregando ativo…" /></div>;
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!data) return null;

  const a = data.asset;
  const cov = data.coverage || {};
  const dims = data.dimensions || {};
  const isShop = a.kind === "shop";

  return (
    <div className="container page asset-page">
      <Link to="/dashboard/bolsa" className="back-link"><ArrowLeft size={15} /> Voltar para a Bolsa</Link>

      <header className="asset-header">
        <div>
          <div className="ticker-row">
            <span className="ticker big">{a.ticker}</span>
            <KindBadge kind={a.kind} />
            {isShop && <span className={`badge ${cov.verified ? "badge-verified" : "badge-unverified"}`}>{cov.verified ? "Loja verificada pela administração" : "Loja declarada"}</span>}
          </div>
          <h1>{a.display_name}</h1>
          <p className="asset-sub">{a.subtitle || kindLabel[a.kind]} · base 100 em {fmtDate(a.base_at)} · última observação {fmtDate(data.ts, true)}</p>
        </div>
        <div className="asset-price">
          <strong>{data.level != null ? fmtNum(data.level, 2) : "—"}</strong>
          <span className={changeClass(data.changePct)}>{data.changePct >= 0 ? "+" : ""}{fmtNum(data.changePct, 2)}% no período</span>
          {!isShop && data.metadata?.grossGoldChange != null && (
            <span className={changeClass(Number(data.metadata.grossGoldChange))}>Ouro bruto: {Number(data.metadata.grossGoldChange) > 0 ? "+" : ""}{fmtNum(Number(data.metadata.grossGoldChange), 2)} gold no período</span>
          )}
          {user ? (
            <button type="button" className={`btn btn-outline btn-small ${data.watchlisted ? "is-watched" : ""}`} onClick={toggleWatch}>
              <Star size={15} fill={data.watchlisted ? "currentColor" : "none"} /> {data.watchlisted ? "Na watchlist" : "Watchlist"}
            </button>
          ) : (
            <Link to="/login" className="btn btn-outline btn-small"><Star size={15} /> Entrar para watchlist</Link>
          )}
        </div>
      </header>

      <div className="asset-grid">
        <section className="panel chart-shell dark asset-chart-panel">
          <div className="panel-head light">
            <div>
              <h3>Candlestick · OHLC</h3>
              <span className="panel-note light">{data.bars.length} barra{data.bars.length === 1 ? "" : "s"} · pontos do índice</span>
            </div>
            <div className="segmented dark" aria-label="Período do gráfico">
              {periods.filter((p) => p.key !== "intraday" || isEtg).map((p) => (
                <button key={p.key} type="button" className={period === p.key ? "active" : ""} onClick={() => setPeriod(p.key)}>{p.label}</button>
              ))}
            </div>
          </div>
          <CandlestickChart bars={data.bars} height={390} emptyLabel="Sem barras para este período." />
          <div className="chart-foot light">
            <span>{isShop
              ? "Ouro bruto = vendas reais de lojas opt-in no bucket. Sem lojas conectadas, o ouro bruto fica zerado — não estimamos."
              : `Ouro bruto = variação líquida do saldo observado em ouro por barra (snapshots oficiais).${data.metadata?.grossGoldChange != null ? ` No período: ${Number(data.metadata.grossGoldChange) > 0 ? "+" : ""}${fmtNum(Number(data.metadata.grossGoldChange), 2)} gold.` : ""}`}</span>
          </div>
        </section>

        <aside className="asset-side">
          <section className="panel">
            <div className="panel-head"><h3>Como este índice é formado</h3></div>
            <div className="coverage-list">
              <div><span>Cobertura</span><strong>{isShop ? (cov.verified ? "loja verificada pela administração" : "loja declarada (manual)") : cov.activityIncluded ? `macro + ${cov.verifiedShops || 0} lojas` : "macro"}</strong></div>
              {!isShop && <div><span>Dimensões</span><strong>{cov.dimensions?.join(" · ") || Object.keys(dims).join(" · ")}</strong></div>}
              {cov.residents != null && <div><span>População</span><strong>{fmtInt(cov.residents)} residentes</strong></div>}
              {cov.verifiedShops != null && <div><span>Lojas verificadas opt-in</span><strong>{fmtInt(cov.verifiedShops)}</strong></div>}
              {cov.trades30d != null && <div><span>Transações rastreadas 30d</span><strong>{fmtInt(cov.trades30d)}</strong></div>}
              {isShop && <div><span>Itens / anúncios</span><strong>{fmtInt(cov.listings || 0)} anúncios</strong></div>}
            </div>
            {!data.hasHistory && (
              <div className="inline-note"><Info size={14} /> Este ativo tem apenas 1 ponto real. O gráfico ganha novos candles conforme novos snapshots/sincronizações chegam.</div>
            )}
            {isShop && !cov.verified && (
              <div className="inline-note warn"><Info size={14} /> Loja declarada manualmente: o índice usa os itens/estoque informados, não vendas confirmadas. Só lojas verificadas alimentam a atividade dos índices macro.</div>
            )}
            <Link to="/dashboard/metodologia" className="text-link">Metodologia completa <ArrowUpRight size={14} /></Link>
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Dimensões na última observação</h3></div>
            <table className="mini-table">
              <tbody>
                {Object.entries(dims).map(([k, v]) => (
                  <tr key={k}><td>{dimLabels[k] || k}</td><td className="mono num">{fmtNum(Number(v), k === "population" || k === "stock_units" || k === "listings" ? 0 : 2)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="muted small">Pesos iguais entre as dimensões disponíveis; quando uma dimensão não tem cobertura, o peso é redistribuído. Fórmula: média geométrica das variações desde a base 100.</p>
          </section>
        </aside>
      </div>

      <section className="section-block">
        <SectionHead
          kicker={isShop ? "Itens da loja" : "Componentes"}
          title={isShop ? "Itens e preços declarados/sincronizados" : a.kind === "global" ? "Maiores nações por saldo observado" : a.kind === "nation" ? "Towns da nação por saldo" : "Registro da town"}
          description={isShop ? "Preços unitários calculados por preço da troca ÷ quantidade." : "Os componentes mostram o contexto do ativo. O índice macro agrega as dimensões explicadas ao lado."}
        />
        <div className="table-scroll panel">
          {isShop ? (
            <table className="data-table">
              <thead><tr><th>Item</th><th>Tipo</th><th className="num">Preço da troca</th><th className="num">Qtd.</th><th className="num">Preço unitário</th><th className="num">Estoque</th><th>Fonte</th></tr></thead>
              <tbody>
                {(data.shopItems || []).map((it: any, i: number) => (
                  <tr key={i}>
                    <td><span className="mc-item-label"><MinecraftItemIcon item={it.item} name={it.item_name} size={24} /><strong>{it.item_name || it.item}</strong></span></td>
                    <td>{it.type === "buying" ? "Compra" : "Venda"}</td>
                    <td className="num mono">{fmtNum(it.price, 2)}</td>
                    <td className="num mono">{fmtNum(it.amount, 0)}</td>
                    <td className="num mono">{fmtNum(unitPrice(it.price, it.amount), 2)} <small className="muted">gold/item</small></td>
                    <td className="num mono">{fmtNum(it.stock, 0)}</td>
                    <td><span className="muted small">{it.is_approximate ? "declarado" : "API"}</span></td>
                  </tr>
                ))}
                {(!data.shopItems || !data.shopItems.length) && <tr><td colSpan={7} className="muted">Sem itens cadastrados.</td></tr>}
              </tbody>
            </table>
          ) : (
            <table className="data-table">
              <thead><tr><th>#</th><th>Componente</th><th className="num">Saldo</th><th className="num">Residentes</th><th className="num">Território</th></tr></thead>
              <tbody>
                {(data.topComponents || []).map((c: any, i: number) => (
                  <tr key={c.name + i}>
                    <td className="mono muted">{String(i + 1).padStart(2, "0")}</td>
                    <td><strong>{c.name}</strong>{c.nation_name && <small className="muted"> · {c.nation_name}</small>}</td>
                    <td className="num mono">{fmtInt(c.balance)}</td>
                    <td className="num mono">{fmtInt(c.residents)}</td>
                    <td className="num mono">{fmtInt(c.town_blocks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="section-block asset-meta-grid">
        <div className="panel">
          <h3>Limitações do ativo</h3>
          <p className="muted">O índice é calculado sobre a amostra observada da API oficial. Jogadores com opt-out, ouro físico fora dos saldos e lojas não conectadas ficam de fora. Nível em pontos não é preço de ação nem cotação em gold.</p>
        </div>
        <div className="panel">
          <h3>Histórico de observações</h3>
          <p className="muted">{data.observations?.length || 0} observação{data.observations?.length === 1 ? "" : "ões"} registrada{data.observations?.length === 1 ? "" : "s"}. A primeira é {fmtDate(data.observations?.[0]?.ts, true)}; a última é {fmtDate(data.ts, true)}. Não há interpolação de datas sem coleta.</p>
        </div>
      </section>
    </div>
  );
}
