import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Search, Store } from "lucide-react";
import { api } from "../api";
import { fmtCompact, fmtInt, fmtNum, timeAgo } from "../format";
import { EmptyState, ErrorBox, Loading } from "../components/ui";
import { MinecraftItemIcon } from "../components/MinecraftItemIcon";

export function MercadoPage() {
  const [q, setQ] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      setData(await api(`/api/market/items?${params}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { const t = setTimeout(load, 350); return () => clearTimeout(t); }, [q]);

  const items = data?.items || [];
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
      <div className="shops-toolbar panel">
        <label className="search-field wide"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar item…" aria-label="Buscar item" /></label>
        <div className="market-summary"><span><strong>{data?.allShops ?? 0}</strong> lojas no diretório</span><span><strong>{data?.total ?? 0}</strong> itens distintos</span></div>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading />}
      {data && items.length === 0 && (
        <EmptyState title="Nenhum item anunciado ainda." action={<Link to="/dashboard/lojas/nova" className="btn btn-primary btn-small">Cadastrar loja</Link>}>
          O mercado é construído com os itens das lojas registradas. Cadastre uma loja com itens e preços para começar.
        </EmptyState>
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
                return (
                  <tr key={it.item + it.type}>
                    <td><span className="mc-item-label"><MinecraftItemIcon item={it.item} name={it.item_name} size={26} /><span><strong>{it.item_name}</strong><small className="muted"> · {it.listings} anúncio{it.listings === 1 ? "" : "s"}</small></span></span></td>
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
