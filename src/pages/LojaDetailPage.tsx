import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Check, Edit3, Flag, MessageSquare, Search, ShieldCheck, ShieldOff, Trash2, Store } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { fmtCoord, fmtDate, fmtNum, fmtInt, timeAgo, unitPrice } from "../format";
import { CopyCommand, EmptyState, ErrorBox, Loading, RatingSummary, RoutePanel, StarInput, Stars, VerifiedBadge } from "../components/ui";
import { MinecraftItemIcon } from "../components/MinecraftItemIcon";

const TAGS = ["achei o que procurava", "estoque em dia", "preço justo", "fácil de chegar", "atendimento bom"];

export function LojaDetailPage() {
  const { slug = "" } = useParams();
  const { user } = useAuth();
  const [shop, setShop] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const [itemType, setItemType] = useState<"all" | "selling" | "buying">("all");

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const d = await api<any>(`/api/shops/${encodeURIComponent(slug)}`);
      setShop(d);
      if (d.viewerReview) { setRating(d.viewerReview.rating); setBody(d.viewerReview.body || ""); setTags(d.viewerReview.tags || []); }
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [slug, user?.id]);

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) { setMessage("Escolha uma nota de 1 a 5 estrelas."); return; }
    setSaving(true); setMessage(null);
    try {
      await api(`/api/shops/${slug}/reviews`, { method: "POST", json: { rating, body, tags } });
      setMessage("Avaliação salva.");
      await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Erro"); }
    finally { setSaving(false); }
  }
  async function removeReview() {
    if (!shop?.viewerReview) return;
    if (!confirm("Apagar sua avaliação?")) return;
    try {
      await api(`/api/shops/${slug}/reviews/${shop.viewerReview.id}`, { method: "DELETE" });
      setRating(0); setBody(""); setTags([]); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Erro"); }
  }
  async function submitReply(reviewId: number) {
    const text = (replyDrafts[reviewId] || "").trim();
    if (!text) return;
    try {
      await api(`/api/shops/${slug}/reviews/${reviewId}/response`, { method: "POST", json: { body: text } });
      await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Erro"); }
  }
  async function setAdminVerification(verified: boolean) {
    if (!shop || adminBusy) return;
    setAdminBusy(true); setAdminMessage(null);
    try {
      await api(`/api/admin/shops/${encodeURIComponent(shop.slug)}/verify`, { method: "POST", json: { verified } });
      setAdminMessage(verified ? "Loja verificada pela administração." : "Verificação removida.");
      await load();
    } catch (e) { setAdminMessage(e instanceof Error ? e.message : "Erro ao atualizar verificação"); }
    finally { setAdminBusy(false); }
  }
  async function report() {
    const reason = prompt("Motivo da denúncia (coordenada errada, loja inexistente, spam, golpe, outro):");
    if (!reason) return;
    try { await api(`/api/shops/${slug}/report`, { method: "POST", json: { reason, details: "" } }); setMessage("Denúncia registrada para moderação."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Erro"); }
  }

  if (loading && !shop) return <div className="container page"><Loading label="Abrindo loja…" /></div>;
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!shop) return <div className="container page"><EmptyState title="Loja não encontrada." /></div>;

  const hasCoords = shop.x != null && shop.z != null;
  const mapWorld = (shop.world || "minecraft:overworld").replace(":", "_");
  const mapUrl = hasCoords ? `https://earthmc.net/map?world=${encodeURIComponent(mapWorld)}&x=${Math.round(Number(shop.x))}&z=${Math.round(Number(shop.z))}&zoom=6` : null;
  const allItems = Array.isArray(shop.items) ? shop.items : [];
  const normalizedQuery = itemQuery.trim().toLowerCase().replace(/_/g, " ");
  const filteredItems = allItems.filter((it: any) => {
    if (itemType !== "all" && it.type !== itemType) return false;
    if (!normalizedQuery) return true;
    return `${it.item || ""} ${it.item_name || ""}`.toLowerCase().replace(/_/g, " ").includes(normalizedQuery);
  });

  return (
    <div className="container page shop-detail-page">
      <Link to="/dashboard/lojas" className="back-link"><ArrowLeft size={15} /> Voltar para lojas</Link>

      {shop.banner_url && <div className="shop-banner"><img src={shop.banner_url} alt={`Banner de ${shop.display_name}`} /></div>}

      <header className="shop-detail-header">
        <div className="shop-detail-identity">
          {shop.icon_url && <img className="shop-icon shop-detail-icon" src={shop.icon_url} alt={`Ícone de ${shop.display_name}`} />}
          <div>
            <div className="ticker-row">
              <VerifiedBadge status={shop.verification_status} />
              {shop.asset && <Link to={`/dashboard/bolsa/${shop.asset.ticker}`} className="badge badge-kind kind-shop">Ativo na Bolsa · {shop.asset.ticker} <ArrowUpRight size={12} /></Link>}
            </div>
            <h1>{shop.display_name}</h1>
            <p className="shop-detail-sub"><Store size={15} /> {shop.town_name || "Local não informado"}{shop.nation_name ? ` · ${shop.nation_name}` : ""} · atualizada {timeAgo(shop.updated_at)}</p>
            <p className="shop-detail-desc">{shop.description || "Sem descrição informada."}</p>
          </div>
        </div>
        <div className="shop-header-side">
          {shop.rating.n > 0 ? (
            <div className="rating-inline"><strong>{shop.rating.raw.toFixed(1)}</strong><div><Stars value={shop.rating.raw} /><span className="muted small">{shop.rating.n} avaliação{shop.rating.n === 1 ? "" : "ões"}</span></div></div>
          ) : <span className="muted small">Sem avaliações ainda</span>}
          {shop.isOwner && <Link to={`/dashboard/lojas/${shop.slug}/editar`} className="btn btn-outline btn-small"><Edit3 size={14} /> Editar loja</Link>}
        </div>
      </header>

      {shop.verification_status !== "verified" && (
        <div className="notice-strip warn"><ShieldCheck size={15} /><span>Loja <strong>não verificada</strong>: ainda não passou pela verificação manual da administração do site. Coordenadas, preços e estoque podem estar desatualizados — confirme no jogo antes de negociar.</span></div>
      )}
      {shop.verification_status === "verified" && (
        <div className="verified-strip"><ShieldCheck size={15} /><span>Verificada manualmente pela administração do site{shop.verified_by_name ? ` (${shop.verified_by_name})` : ""}{shop.verified_at ? ` em ${fmtDate(shop.verified_at, true)}` : ""}. O selo indica que a loja foi conferida pela administração, não qualidade ou preço justo.</span></div>
      )}
      {user?.isAdmin && (
        <div className="panel admin-verify-panel">
          <div>
            <strong><ShieldCheck size={15} /> Administração · verificação manual</strong>
            <span>O selo Verificada é controlado manualmente por administradores. Itens de todas as lojas ficam expostos independentemente do selo.</span>
            {adminMessage && <small>{adminMessage}</small>}
          </div>
          <button type="button" className={`btn btn-small ${shop.verification_status === "verified" ? "btn-outline" : "btn-primary"}`} disabled={adminBusy} onClick={() => setAdminVerification(shop.verification_status !== "verified")}>
            {shop.verification_status === "verified" ? <><ShieldOff size={14} /> Remover verificação</> : <><Check size={14} /> Verificar loja</>}
          </button>
        </div>
      )}

      <div className="shop-detail-grid">
        <div className="shop-detail-main">
          <RoutePanel shop={shop} />

          <section className="panel items-panel">
            <div className="panel-head"><div><h3>Itens e preços</h3><span className="panel-note">{allItems.length} anúncio{allItems.length === 1 ? "" : "s"} · preço unitário = preço da troca ÷ quantidade</span></div></div>
            {allItems.length ? (
              <>
                <div className="items-catalog-tools">
                  <label className="search-field"><Search size={15} /><input value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} placeholder="Buscar item no catálogo…" aria-label="Buscar item no catálogo da loja" /></label>
                  <div className="segmented-filter" role="group" aria-label="Filtrar catálogo por venda ou compra">
                    {([["all", "Todos"], ["selling", "Venda"], ["buying", "Compra"]] as const).map(([value, label]) => (
                      <button key={value} type="button" className={itemType === value ? "active" : ""} aria-pressed={itemType === value} onClick={() => setItemType(value)}>{label}</button>
                    ))}
                  </div>
                  <span className="muted small catalog-count">{filteredItems.length} de {allItems.length}</span>
                </div>
                {filteredItems.length ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead><tr><th>Item</th><th>Tipo</th><th className="num">Preço da troca</th><th className="num">Qtd.</th><th className="num">Preço unitário</th><th className="num">Estoque</th></tr></thead>
                      <tbody>
                        {filteredItems.map((it: any) => (
                          <tr key={it.id}>
                            <td><span className="mc-item-label"><MinecraftItemIcon item={it.item} name={it.item_name} size={26} /><strong>{it.item_name || it.item}</strong></span></td>
                            <td><span className={`type-pill ${it.type}`}>{it.type === "buying" ? "Compra" : "Venda"}</span></td>
                            <td className="num mono">{fmtNum(it.price, 2)}</td>
                            <td className="num mono">{fmtNum(it.amount, 0)}</td>
                            <td className="num mono"><strong>{fmtNum(unitPrice(it.price, it.amount), 2)}</strong> <small className="muted">gold/item</small></td>
                            <td className="num mono">{fmtNum(it.stock, 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted catalog-empty">Nenhum item encontrado{itemQuery.trim() ? ` para “${itemQuery.trim()}”` : ""}{itemType !== "all" ? ` no filtro ${itemType === "buying" ? "Compra" : "Venda"}` : ""}.</p>
                )}
              </>
            ) : <p className="muted catalog-empty">Nenhum item informado ainda. Em lojas manuais, o dono pode adicionar itens na edição; lojas conectadas à API oficial sincronizam os itens automaticamente.</p>}
          </section>

          <section className="reviews-section" id="avaliacoes">
            <div className="section-head compact">
              <div><span className="eyebrow">Avaliações da comunidade</span><h2>O que os jogadores dizem</h2><p>Nota é opinião da comunidade; não é compra verificada e não altera o selo da loja.</p></div>
            </div>
            <div className="panel rating-overview"><RatingSummary rating={shop.rating} /></div>

            {user && !shop.isOwner && (
              <form className="panel review-form" onSubmit={submitReview}>
                <h3>{shop.viewerReview ? "Sua avaliação" : "Avaliar esta loja"}</h3>
                <StarInput value={rating} onChange={setRating} />
                <label className="field"><span>Comentário (opcional)</span><textarea value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Conte o que encontrou, estoque, preço, localização…" /></label>
                <div className="tag-picker" role="group" aria-label="Tags">
                  {TAGS.map((t) => (
                    <button key={t} type="button" className={tags.includes(t) ? "active" : ""} onClick={() => setTags((prev) => prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t])}>{t}</button>
                  ))}
                </div>
                {message && <p className="form-message">{message}</p>}
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary btn-small" disabled={saving}>{saving ? "Salvando…" : "Salvar avaliação"}</button>
                  {shop.viewerReview && <button type="button" className="btn btn-ghost btn-small danger" onClick={removeReview}><Trash2 size={14} /> Apagar</button>}
                </div>
              </form>
            )}
            {!user && <div className="panel login-to-review"><p>Entre para avaliar esta loja e usar a watchlist.</p><Link to="/login" className="btn btn-primary btn-small">Entrar</Link></div>}
            {user && shop.isOwner && <div className="panel inline-note"><MessageSquare size={15} /> Você é o dono desta loja: pode responder avaliações, mas não avaliar a própria loja.</div>}

            <div className="reviews-list">
              {shop.reviews?.length ? shop.reviews.map((r: any) => (
                <article key={r.id} className="review-card panel">
                  <div className="review-head">
                    <div><strong>{r.reviewer_name}</strong><span className="muted small"> · {fmtDate(r.created_at)}</span></div>
                    <Stars value={r.rating} size={14} />
                  </div>
                  {r.body && <p className="review-body">{r.body}</p>}
                  {r.tags?.length > 0 && <div className="review-tags">{r.tags.map((t: string) => <span key={t}>{t}</span>)}</div>}
                  {r.response_body && <div className="owner-response"><span className="eyebrow">Resposta do dono</span><p>{r.response_body}</p></div>}
                  {shop.isOwner && !r.response_body && (
                    <div className="reply-form">
                      <textarea rows={2} maxLength={400} placeholder="Responder publicamente…" value={replyDrafts[r.id] || ""} onChange={(e) => setReplyDrafts({ ...replyDrafts, [r.id]: e.target.value })} />
                      <button type="button" className="btn btn-outline btn-small" onClick={() => submitReply(r.id)}>Responder</button>
                    </div>
                  )}
                </article>
              )) : <div className="empty-state"><strong>Ainda não há avaliações.</strong><p>Quem visitar a loja pode deixar a primeira impressão.</p></div>}
            </div>
          </section>
        </div>

        <aside className="shop-detail-side">
          <section className="panel shop-facts">
            <h3>Ficha da loja</h3>
            <dl>
              <div><dt>Status</dt><dd><VerifiedBadge status={shop.verification_status} small /></dd></div>
              <div><dt>Town</dt><dd>{shop.town_name || "—"}</dd></div>
              <div><dt>Nação</dt><dd>{shop.nation_name || "—"}</dd></div>
              <div><dt>Coordenadas</dt><dd className="mono">{hasCoords ? `${fmtCoord(shop.x)}, ${fmtCoord(shop.y ?? 64)}, ${fmtCoord(shop.z)}` : "—"}</dd></div>
              <div><dt>Fonte</dt><dd>{shop.source === "earthmc_api" ? "API oficial + SSE" : "Cadastro manual"}</dd></div>
              <div><dt>Atualização</dt><dd>{timeAgo(shop.updated_at)}</dd></div>
              {shop.verification_status === "verified" && <div><dt>Verificada em</dt><dd>{fmtDate(shop.verified_at || shop.last_verified_sync_at, true)}</dd></div>}
              {shop.verification_status === "verified" && shop.verified_by_name && <div><dt>Verificada por</dt><dd>{shop.verified_by_name}</dd></div>}
              {shop.directory_published === false && <div><dt>Diretório</dt><dd>Não publicada</dd></div>}
            </dl>
            {mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-small full"><ArrowUpRight size={14} /> Abrir localização no mapa</a>}
            {shop.tp && (
              <div className="fact-command">
                <span className="label">TP principal</span>
                <CopyCommand command={shop.tp.primary} label="Copiar" />
              </div>
            )}
            <button type="button" className="text-btn danger" onClick={report}><Flag size={13} /> Denunciar loja</button>
          </section>
          {shop.owner_name && <section className="panel owner-card"><span className="eyebrow">Responsável</span><strong>{shop.owner_name}</strong><p className="muted small">Dono cadastrado no EMC-economytracker.</p></section>}
        </aside>
      </div>
    </div>
  );
}
