import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, ChevronRight, Search, Store } from "lucide-react";
import { api } from "../api";
import { fmtCompact, fmtInt, fmtNum, timeAgo } from "../format";
import { EmptyState, ErrorBox, Loading, VerifiedBadge } from "../components/ui";
import { MinecraftItemIcon } from "../components/MinecraftItemIcon";

type MarketTypeFilter = "all" | "selling" | "buying";
const offerUnit = (o: any) => Number(o.unit ?? (Number(o.amount) > 0 ? Number(o.price) / Number(o.amount) : Number(o.price)));

export function MercadoPage() {
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState<MarketTypeFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (typeFilter !== "all") params.set("type", typeFilter);
      setData(await api(`/api/market/items?${params}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { setExpanded(null); const t = setTimeout(load, 350); return () => clearTimeout(t); }, [q, typeFilter]);

  const items = data?.items || [];
  const hasFilter = q.trim() !== "" || typeFilter !== "all";
  return (
    <div className="container page mercado-page">
      <header className="page-header">
        <div>
          <span className="eyebrow"><Store size={14} /> Mercado · lojas registradas</span>
          <h1>Preços de verdade,<br /><em>de lojas de verdade.</em></h1>
          <p className="page-lede">Agregado dos itens anunciados pelas lojas registradas no site, verificadas ou não pela administração. Preço unitário = preço da troca ÷ quantidade. O selo Verificada indica conferência manual da administração, não muda a exposição dos itens.</p>
        </div>
        <Link to="/dashboard/lojas" className="btn btn-outline">Ver lojas <ArrowUpRight size={15} /></Link>
      </header>
      <div className="shops-toolbar panel market-toolbar">
        <label className="search-field wide"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar item…" aria-label="Buscar item" /></label>
        <div className="segmented-filter" role="group" aria-label="Filtrar por venda ou compra">
          {([["all", "Todos", data?.typeCounts ? (data.typeCounts.selling + data.typeCounts.buying) : null], ["selling", "Venda", data?.typeCounts?.selling], ["buying", "Compra", data?.typeCounts?.buying]] as const).map(([value, label, count]) => (
            <button key={value} type="button" className={typeFilter === value ? "active" : ""} aria-pressed={typeFilter === value} onClick={() => setTypeFilter(value)}>
              {label}{count != null ? <span className="filter-count">{count}</span> : null}
            </button>
          ))}
        </div>
        <div className="market-summary"><span><strong>{data?.allShops ?? 0}</strong> lojas no diretório</span><span><strong>{data?.total ?? 0}</strong> itens distintos</span></div>
      </div>
      <p className="market-hint muted small">Clique em um item para ver quais lojas estão vendendo ou comprando e por qual preço.</p>
      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading />}
      {data && items.length === 0 && (
        hasFilter ? (
          <EmptyState title="Nenhum item encontrado com esse filtro.">
            Tente outro termo ou altere o filtro entre Venda, Compra e Todos.
          </EmptyState>
        ) : (
          <EmptyState title="Nenhum item anunciado ainda." action={<Link to="/dashboard/lojas/nova" className="btn btn-primary btn-small">Cadastrar loja</Link>}>
            O mercado é construído com os itens das lojas registradas. Cadastre uma loja com itens e preços para começar.
          </EmptyState>
        )
      )}
      {items.length > 0 && (
        <div className="table-scroll panel">
          <table className="data-table market-table">
            <thead>
              <tr><th>Item</th><th>Tipo</th><th className="num">Mediana unitária</th><th>Faixa p25–p75</th><th className="num">Mín. / Máx.</th><th className="num">Lojas</th><th className="num">Estoque</th></tr>
            </thead>
            <tbody>
              {items.map((it: any) => {
                const span = Math.max(1, it.max - it.min);
                const left = ((it.p25 - it.min) / span) * 100;
                const width = Math.max(4, ((it.p75 - it.p25) / span) * 100);
                const key = `${it.item}::${it.type}`;
                const open = expanded === key;
                const offers = [...(it.offers || [])].sort((a: any, b: any) => it.type === "buying" ? offerUnit(b) - offerUnit(a) : offerUnit(a) - offerUnit(b));
                const offerLabel = it.type === "buying" ? "comprando" : "vendendo";
                return (
                  <Fragment key={key}>
                    <tr className={`market-item-row${open ? " is-open" : ""}`} onClick={() => setExpanded(open ? null : key)}>
                      <td>
                        <button type="button" className="market-item-toggle" aria-expanded={open} title={open ? "Recolher lojas e preços" : "Ver lojas e preços"} onClick={(e) => { e.stopPropagation(); setExpanded(open ? null : key); }}>
                          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <span className="mc-item-label"><MinecraftItemIcon item={it.item} name={it.item_name} size={26} /><span><strong>{it.item_name}</strong><small className="muted"> · {it.listings} anúncio{it.listings === 1 ? "" : "s"}</small></span></span>
                        </button>
                      </td>
                      <td><span className={`type-pill ${it.type}`}>{it.type === "buying" ? "Compra" : "Venda"}</span></td>
                      <td className="num mono"><strong>{fmtNum(it.median, 2)}</strong> <small className="muted">gold/item</small></td>
                      <td>
                        <div className="range-viz" title={`p25 ${fmtNum(it.p25, 2)} · p75 ${fmtNum(it.p75, 2)}`}>
                          <div className="range-track"><span style={{ left: `${left}%`, width: `${width}%` }} /><i style={{ left: `${((it.median - it.min) / span) * 100}%` }} /></div>
                          <small className="muted">{fmtNum(it.p25, 2)} – {fmtNum(it.p75, 2)}</small>
                        </div>
                      </td>
                      <td className="num mono">{fmtNum(it.min, 2)} / {fmtNum(it.max, 2)}</td>
                      <td className="num mono">{fmtInt(it.shops)}{it.verifiedShops > 0 && <small className="muted"> · {it.verifiedShops} verif.</small>}</td>
                      <td className="num mono">{fmtCompact(it.stock)}</td>
                    </tr>
                    {open && (
                      <tr className="market-offers-row">
                        <td colSpan={7}>
                          <div className="market-offers">
                            <div className="market-offers-head">
                              <strong>{it.type === "buying" ? "Lojas comprando" : "Lojas vendendo"} {it.item_name}</strong>
                              <span className="muted small">{it.offerCount ?? offers.length} oferta{(it.offerCount ?? offers.length) === 1 ? "" : "s"} · {it.type === "buying" ? "maior oferta primeiro" : "menor preço primeiro"}{offers.length < (it.offerCount ?? offers.length) ? ` · mostrando ${offers.length}` : ""}</span>
                            </div>
                            {offers.length ? (
                              <div className="table-scroll">
                                <table className="data-table compact market-offers-table">
                                  <thead>
                                    <tr><th>Loja</th><th>Town</th><th className="num">Preço da troca</th><th className="num">Qtd.</th><th className="num">Preço unitário</th><th className="num">Estoque</th><th>Selo</th></tr>
                                  </thead>
                                  <tbody>
                                    {offers.map((o: any, idx: number) => (
                                      <tr key={`${o.shopSlug}-${idx}`}>
                                        <td><Link to={`/dashboard/lojas/${o.shopSlug}`} onClick={(e) => e.stopPropagation()}><strong>{o.shopName}</strong></Link></td>
                                        <td>{o.town || "—"}{o.nation ? <small className="muted"> · {o.nation}</small> : null}</td>
                                        <td className="num mono">{fmtNum(o.price, 2)}</td>
                                        <td className="num mono">{fmtNum(o.amount, 0)}</td>
                                        <td className="num mono"><strong>{fmtNum(offerUnit(o), 2)}</strong> <small className="muted">gold/item</small></td>
                                        <td className="num mono">{fmtInt(o.stock)}</td>
                                        <td><VerifiedBadge status={o.verified ? "verified" : "unverified"} small /></td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : <p className="muted small">Nenhuma oferta disponível para este item.</p>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Atualizado em {timeAgo(data?.generatedAt)}. Itens de lojas não verificadas refletem dados declarados pela comunidade; confirme estoque e preço no jogo.</p>
    </div>
  );
}
