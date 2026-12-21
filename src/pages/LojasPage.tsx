import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, MapPin, Plus, Search, ShieldCheck, Store } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { fmtDate, fmtNum, timeAgo, unitPrice } from "../format";
import { EmptyState, ErrorBox, Loading, Stars, VerifiedBadge } from "../components/ui";
import { MinecraftItemIcon } from "../components/MinecraftItemIcon";

export function LojasPage() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [verification, setVerification] = useState("all");
  const [sort, setSort] = useState("verified");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState<string | null>(null);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ verification, sort, page: String(page), perPage: "12" });
      if (q.trim()) params.set("q", q.trim());
      setData(await api(`/api/shops?${params}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [verification, sort, page]);
  useEffect(() => { const t = setTimeout(() => { setPage(1); load(); }, 350); return () => clearTimeout(t); }, [q]);

  async function adminVerify(shop: any, verified: boolean) {
    setAdminBusy(shop.slug); setAdminMsg(null);
    try {
      await api(`/api/admin/shops/${encodeURIComponent(shop.slug)}/verify`, { method: "POST", json: { verified } });
      await load();
    } catch (e) { setAdminMsg(e instanceof Error ? e.message : "Erro ao atualizar verificação"); }
    finally { setAdminBusy(null); }
  }

  return (
    <div className="container page shops-page">
      <header className="page-header shops-header">
        <div>
          <span className="eyebrow"><Store size={14} /> Diretório público</span>
          <h1>Lojas do EarthMC,<br /><em>com selo, rota e reputação.</em></h1>
          <p className="page-lede">Encontre lojas por item, town ou nação. Veja os itens anunciados, o comando de TP disponível, coordenadas e avaliações da comunidade. Todas as lojas publicadas expõem seus itens; o selo Verificada indica conferência manual feita pela administração do site.</p>
        </div>
        <Link to="/dashboard/lojas/nova" className="btn btn-primary"><Plus size={16} /> Cadastrar minha loja</Link>
      </header>

      <div className="shops-toolbar panel">
        <label className="search-field wide"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por loja, item, town, nação…" aria-label="Buscar lojas" /></label>
        <div className="filter-group">
          <label className="field-inline"><span>Selo</span>
            <select className="select" value={verification} onChange={(e) => { setVerification(e.target.value); setPage(1); }}>
              <option value="all">Todos</option><option value="verified">Verificadas</option><option value="unverified">Não verificadas</option>
            </select>
          </label>
          <label className="field-inline"><span>Ordenar</span>
            <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
              <option value="verified">Verificadas primeiro</option><option value="rating">Melhor avaliação</option><option value="recent">Atualizadas recentemente</option><option value="name">Nome A–Z</option>
            </select>
          </label>
        </div>
      </div>

      <div className="shops-legend">
        <span><span className="badge badge-verified badge-small"><ShieldCheck size={12} /> Verificada</span> loja conferida manualmente pela administração do site; não é atestado de qualidade.</span>
        <span><span className="badge badge-unverified badge-small">Não verificada</span> ainda não conferida pela administração; os itens continuam visíveis, mas confirme no jogo.</span>
      </div>
      {user?.isAdmin && <div className="inline-note"><ShieldCheck size={14} /> Modo administrador: você pode verificar ou remover a verificação manual das lojas pelos botões nos cards. {adminMsg && <strong>· {adminMsg}</strong>}</div>}

      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading label="Carregando lojas…" />}
      {!loading && data?.items?.length === 0 && (
        <EmptyState title="Nenhuma loja encontrada." action={<Link to="/dashboard/lojas/nova" className="btn btn-primary btn-small">Cadastrar loja</Link>}>
          {q ? "Tente outro termo de busca ou remova os filtros." : "Seja o primeiro a cadastrar uma loja no diretório."}
        </EmptyState>
      )}
      {data?.items?.length > 0 && (
        <>
          <div className="shops-grid">
            {data.items.map((shop: any) => (
              <article key={shop.id} className="shop-card panel">
                {shop.banner_url && <div className="shop-card-banner"><img src={shop.banner_url} alt={`Banner de ${shop.display_name}`} loading="lazy" /></div>}
                <div className="shop-card-top">
                  <VerifiedBadge status={shop.verification_status} small />
                  <span className="muted small">{timeAgo(shop.updated_at)}</span>
                </div>
                <div className="shop-card-title">
                  {shop.icon_url && <img className="shop-icon shop-card-icon" src={shop.icon_url} alt={`Ícone de ${shop.display_name}`} loading="lazy" />}
                  <h2><Link to={`/dashboard/lojas/${shop.slug}`}>{shop.display_name}</Link></h2>
                </div>
                <p className="shop-location"><MapPin size={14} /> {shop.town_name || "Local não informado"}{shop.nation_name ? ` · ${shop.nation_name}` : ""}{shop.locationCount > 1 ? ` · ${shop.locationCount} localizações` : ""}</p>
                <p className="shop-desc">{shop.description || "Sem descrição."}</p>
                {shop.topItems?.length > 0 && (
                  <ul className="shop-items-preview">
                    {shop.topItems.map((it: any) => (
                      <li key={it.id}><span className="mc-item-label"><MinecraftItemIcon item={it.item} name={it.item_name} size={24} /><span>{it.item_name || it.item}</span></span><span className="mono">{fmtNum(unitPrice(it.price, it.amount), 2)} <small>gold/item</small></span></li>
                    ))}
                  </ul>
                )}
                <div className="shop-card-meta">
                  <div className="shop-rating">
                    {shop.rating.n > 0 ? (<><Stars value={shop.rating.raw} size={14} /><span><strong>{shop.rating.raw.toFixed(1)}</strong> ({shop.rating.n})</span></>) : (<span className="muted small">Sem avaliações</span>)}
                  </div>
                  {shop.tp && <span className="tp-chip mono">{shop.tp.primary}</span>}
                </div>
                <div className="shop-card-actions">
                  <Link to={`/dashboard/lojas/${shop.slug}`} className="btn btn-outline btn-small">Ver loja e como chegar <ArrowUpRight size={14} /></Link>
                  {user?.isAdmin && (
                    <button type="button" className="btn btn-primary btn-small" disabled={adminBusy === shop.slug} onClick={() => adminVerify(shop, shop.verification_status !== "verified")}>
                      {shop.verification_status === "verified" ? "Remover verificação" : "Verificar loja"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {data.pages > 1 && (
            <div className="pager">
              <button type="button" className="btn btn-outline btn-small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Anterior</button>
              <span className="muted small">Página {data.page} de {data.pages} · {data.total} lojas</span>
              <button type="button" className="btn btn-outline btn-small" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Próxima →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
