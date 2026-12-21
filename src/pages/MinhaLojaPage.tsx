import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CheckCircle2, Edit3, KeyRound, Link2, Plus, RefreshCw, ShieldCheck, Trash2, TriangleAlert, Unplug } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { fmtDate, fmtInt, fmtNum, timeAgo } from "../format";
import { EmptyState, ErrorBox, Loading, VerifiedBadge } from "../components/ui";

export function MinhaLojaPage() {
  const { user, loading: authLoading } = useAuth();
  const [shops, setShops] = useState<any[]>([]);
  const [connections, setConnections] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [activity, setActivity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connMessage, setConnMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const [s, c, st, act] = await Promise.all([
        api<any>("/api/me/shops"),
        api<any>("/api/me/connections"),
        api<any>("/api/status"),
        api<any>("/api/me/activity?days=30&limit=120")
      ]);
      setShops(s.items || []); setConnections(c.items || []); setStatus(st); setActivity(act);
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [user?.id]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true); setConnMessage(null);
    try {
      const res = await api<any>("/api/connections", { method: "POST", json: { playerName, apiKey } });
      setConnections(res.connections || []);
      setApiKey("");
      if (res.syncError) setConnMessage({ type: "error", text: `Jogador validado e chave salva, mas a sincronização de lojas falhou: ${res.syncError}` });
      else setConnMessage({ type: "ok", text: `Conectado como ${res.player.name}. ${res.sync?.shops || 0} loja(s) sincronizada(s) — publique no diretório abaixo.` });
      await load();
    } catch (e) { setConnMessage({ type: "error", text: e instanceof Error ? e.message : "Erro ao conectar" }); }
    finally { setConnecting(false); }
  }
  async function sync(id: number) {
    setBusy(`sync-${id}`); setConnMessage(null);
    try {
      const res = await api<any>(`/api/connections/${id}/sync`, { method: "POST" });
      setConnections(res.connections || []);
      setConnMessage({ type: "ok", text: `Sincronização concluída: ${res.shops} loja(s), ${res.listings} anúncio(s).` });
      await load();
    } catch (e) { setConnMessage({ type: "error", text: e instanceof Error ? e.message : "Erro ao sincronizar" }); }
    finally { setBusy(null); }
  }
  async function revoke(id: number) {
    if (!confirm("Desconectar esta API key? As lojas desta conexão saem do diretório e da Bolsa; a verificação manual permanece registrada.")) return;
    try { const res = await api<any>(`/api/connections/${id}`, { method: "DELETE" }); setConnections(res.connections || []); await load(); }
    catch (e) { setConnMessage({ type: "error", text: e instanceof Error ? e.message : "Erro" }); }
  }
  async function toggle(shop: any, field: "directory_published" | "index_opt_in", value: boolean) {
    setBusy(`${field}-${shop.id}`);
    try {
      await api(`/api/shops/${shop.slug}/visibility`, { method: "POST", json: { [field]: value } });
      await load();
    } catch (e) { setConnMessage({ type: "error", text: e instanceof Error ? e.message : "Erro" }); }
    finally { setBusy(null); }
  }
  async function removeShop(shop: any) {
    if (!confirm(`Remover a loja "${shop.display_name}"? Ela sai do diretório e da Bolsa.`)) return;
    try { await api(`/api/shops/${shop.slug}`, { method: "DELETE" }); await load(); }
    catch (e) { setConnMessage({ type: "error", text: e instanceof Error ? e.message : "Erro" }); }
  }

  if (authLoading) return <div className="container page"><Loading /></div>;
  if (!user) return (
    <div className="container page narrow">
      <div className="panel auth-gate"><h1>Entre para gerenciar suas lojas</h1><p>Conecte sua API key do EarthMC para sincronizar lojas e itens automaticamente, ou cadastre uma loja manual.</p><Link to="/login" className="btn btn-primary">Entrar ou criar conta</Link></div>
    </div>
  );
  if (loading) return <div className="container page"><Loading label="Carregando seu painel…" /></div>;

  return (
    <div className="container page minha-loja-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Painel do jogador · {user.name}</span>
          <h1>Minha loja</h1>
          <p className="page-lede">Conecte sua API key, publique lojas no diretório, participe da Bolsa e acompanhe a coleta de dados.</p>
        </div>
        <Link to="/dashboard/lojas/nova" className="btn btn-primary"><Plus size={16} /> Nova loja manual</Link>
      </header>

      {error && <ErrorBox message={error} onRetry={load} />}
      {connections.length === 0 && (
        <div className="notice-strip warn"><TriangleAlert size={15} /><span><strong>Nenhuma API key do EarthMC conectada nesta conta.</strong> Lojas e itens físicos (lojas de placas) só são puxados automaticamente pelo endpoint <code>/shop</code> depois de conectar a chave do dono deles em “Conexão EarthMC” abaixo. O nick informado precisa ser o mesmo dono da API key.</span></div>
      )}

      <div className="owner-grid">
        <section className="panel connect-panel">
          <div className="panel-head"><div><h3><KeyRound size={17} /> Conexão EarthMC (API key)</h3><span className="panel-note">Opcional. Sincroniza lojas e itens automaticamente; o selo Verificada é concedido manualmente pela administração do site.</span></div></div>
          <ol className="steps-list">
            <li>Entre no EarthMC pelo Minecraft.</li>
            <li>No chat, rode <code>/api key create</code> e copie a chave.</li>
            <li>Informe seu nick e cole a chave abaixo. Ela é criptografada no servidor e nunca volta ao navegador.</li>
          </ol>
          <form className="connection-form" onSubmit={connect}>
            <label className="field"><span>Nick no EarthMC</span><input required value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="Ex.: Veyronity" maxLength={16} autoComplete="off" /></label>
            <label className="field"><span>API key</span><input required type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Cole a chave gerada no jogo" autoComplete="off" maxLength={256} /></label>
            <button type="submit" className="btn btn-primary" disabled={connecting}><Link2 size={16} /> {connecting ? "Validando e sincronizando…" : "Conectar e sincronizar"}</button>
          </form>
          <div className="inline-note"><ShieldCheck size={14} /> A chave permite consultar seus dados e lojas; não move gold nem itens. O endpoint <code>/shop</code> tem cooldown de 1h por chave — a sincronização de lojas respeita isso. A coleta pública roda a cada {status?.collector?.intervalMinutes || 15} min quando há <code>EARTHMC_API_KEY</code> no servidor.</div>
          {connMessage && <div className={`form-message ${connMessage.type}`}>{connMessage.type === "ok" ? <CheckCircle2 size={15} /> : <TriangleAlert size={15} />} {connMessage.text}</div>}
        </section>

        <section className="panel collector-panel">
          <div className="panel-head"><h3>Status da coleta</h3><span className={`status-dot ${status?.collector?.phase || "idle"}`} /></div>
          <dl className="status-list">
            <div><dt>Snapshot mais recente</dt><dd>{fmtDate(status?.collector?.lastSnapshotAt, true)}</dd></div>
            <div><dt>Coleta pública</dt><dd>{status?.collector?.message}</dd></div>
            <div><dt>Intervalo</dt><dd>a cada {status?.collector?.intervalMinutes || 15} min</dd></div>
            <div><dt>API key do servidor</dt><dd>{status?.hasApiKey ? "configurada" : "não configurada (usando seed)"}</dd></div>
            <div><dt>Próxima execução</dt><dd>{status?.collector?.nextRun ? fmtDate(status.collector.nextRun, true) : "—"}</dd></div>
            {status?.collector?.lastError && <div><dt>Último erro</dt><dd className="down">{status.collector.lastError}</dd></div>}
          </dl>
          <Link to="/dashboard/metodologia" className="text-link">Metodologia e limites <ArrowUpRight size={14} /></Link>
        </section>
      </div>

      {connections.length > 0 && (
        <section className="section-block">
          <div className="section-head compact"><div><span className="eyebrow">Integrações</span><h2>Conexões EarthMC</h2></div></div>
          <div className="connections-list">
            {connections.map((c) => (
              <article key={c.id} className="panel connection-card">
                <div>
                  <div className="ticker-row"><strong>{c.playerName}</strong><span className={`status-pill ${c.status}`}>{c.status === "active" ? "Ativa" : c.status === "needs_rekey" ? "Precisa reconectar" : "Revogada"}</span></div>
                  <p className="muted small">UUID {c.playerUuid || "—"} · chave final ••••{c.keyLast4} · {c.shopCount} loja(s)</p>
                  <p className="muted small">Última sincronização: {c.lastSyncAt ? `${fmtDate(c.lastSyncAt, true)} (${timeAgo(c.lastSyncAt)})` : "—"}{c.nextSyncAt ? ` · próxima permitida: ${fmtDate(c.nextSyncAt, true)}` : ""}</p>
                  {c.lastError && <p className="down small"><TriangleAlert size={13} /> {c.lastError}</p>}
                </div>
                <div className="connection-actions">
                  <button type="button" className="btn btn-outline btn-small" disabled={busy === `sync-${c.id}` || c.status !== "active"} onClick={() => sync(c.id)}><RefreshCw size={14} /> {busy === `sync-${c.id}` ? "Sincronizando…" : "Sincronizar lojas"}</button>
                  <button type="button" className="btn btn-ghost btn-small danger" onClick={() => revoke(c.id)}><Unplug size={14} /> Desconectar</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="section-block">
        <div className="section-head">
          <div><span className="eyebrow">Atividade · últimos {activity?.days || 30} dias</span><h2>Vendas e compras registradas</h2><p>Receita bruta de vendas, compras/saídas e fluxo líquido das lojas conectadas. Sem custo de aquisição não chamamos isso de lucro.</p></div>
        </div>
        <div className="activity-kpis">
          <div className="kpi-card"><span className="kpi-label">Receita bruta</span><strong>{fmtInt(activity?.stats?.revenue)} <small>gold</small></strong><span className="kpi-sub">vendas ShopSoldItem</span></div>
          <div className="kpi-card"><span className="kpi-label">Compras / saídas</span><strong>{fmtInt(activity?.stats?.purchases)} <small>gold</small></strong><span className="kpi-sub">ShopBoughtItem</span></div>
          <div className="kpi-card"><span className="kpi-label">Fluxo líquido</span><strong>{fmtInt(activity?.stats?.net)} <small>gold</small></strong><span className="kpi-sub">receita − compras</span></div>
          <div className="kpi-card"><span className="kpi-label">Clientes únicos</span><strong>{fmtInt(activity?.stats?.uniqueCustomers)}</strong><span className="kpi-sub">{fmtInt(activity?.stats?.units)} unidades · {fmtInt(activity?.stats?.transactions)} transações</span></div>
        </div>
        {(activity?.stats?.topRevenue || activity?.stats?.topSold) && (
          <div className="activity-highlights">
            {activity.stats.topRevenue && <span><strong>Maior receita:</strong> {activity.stats.topRevenue.item} · {fmtInt(activity.stats.topRevenue.revenue)} gold</span>}
            {activity.stats.topSold && <span><strong>Mais vendido:</strong> {activity.stats.topSold.item} · {fmtInt(activity.stats.topSold.units)} unidades</span>}
          </div>
        )}
        {activity?.events?.length ? (
          <div className="table-scroll panel">
            <table className="data-table">
              <thead><tr><th>Data</th><th>Loja</th><th>Evento</th><th>Item</th><th className="num">Preço</th><th className="num">Qtd.</th><th className="num">Total</th><th>Comprador/Vendedor</th></tr></thead>
              <tbody>
                {activity.events.map((e: any) => (
                  <tr key={e.id}>
                    <td className="mono small">{fmtDate(e.ts, true)}</td>
                    <td>{e.shop_name}</td>
                    <td><span className={`type-pill ${e.event_type === "ShopBoughtItem" ? "buying" : ""}`}>{e.event_type.replace("Shop", "").replace("Item", "")}</span></td>
                    <td><strong>{e.item_name || e.item || "—"}</strong></td>
                    <td className="num mono">{e.price != null ? fmtNum(e.price, 2) : "—"}</td>
                    <td className="num mono">{e.received_amount != null ? fmtNum(e.received_amount, 0) : e.amount != null ? fmtNum(e.amount, 0) : "—"}</td>
                    <td className="num mono">{e.total != null ? fmtInt(e.total) : "—"}</td>
                    <td>{e.buyer || e.seller || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Nenhuma venda ou compra registrada ainda.">
            Eventos chegam em tempo real via SSE quando uma conexão EarthMC está ativa e sua loja realiza vendas/compras. Você também pode testar a conexão em “Conexão EarthMC” acima.
          </EmptyState>
        )}
      </section>

      <section className="section-block">
        <div className="section-head">
          <div><span className="eyebrow">Seu portfólio de lojas</span><h2>Minhas lojas</h2><p>Lojas sincronizadas entram publicadas no diretório com seus itens; você pode ocultar ou remover cada uma quando quiser. A participação na Bolsa é liberada após verificação manual da administração.</p></div>
          <Link to="/dashboard/lojas/nova" className="btn btn-outline btn-small"><Plus size={14} /> Cadastrar manual</Link>
        </div>
        {shops.length === 0 ? (
          <EmptyState title="Você ainda não tem lojas." action={<div className="inline-actions"><Link to="/dashboard/lojas/nova" className="btn btn-primary btn-small">Cadastrar loja manual</Link></div>}>
            Conecte sua API key acima para importar lojas do EarthMC automaticamente, ou cadastre uma loja manual (Não verificada).
          </EmptyState>
        ) : (
          <div className="my-shops-grid">
            {shops.map((shop) => (
              <article key={shop.id} className="panel my-shop-card">
                {shop.banner_url && <div className="shop-card-banner"><img src={shop.banner_url} alt={`Banner de ${shop.display_name}`} loading="lazy" /></div>}
                <div className="my-shop-head">
                  <VerifiedBadge status={shop.verification_status} small />
                  <span className="muted small">{shop.source === "earthmc_api" ? "sincronizada via API" : "cadastro manual"}</span>
                </div>
                <div className="shop-card-title">
                  {shop.icon_url && <img className="shop-icon shop-card-icon" src={shop.icon_url} alt={`Ícone de ${shop.display_name}`} loading="lazy" />}
                  <h3><Link to={`/dashboard/lojas/${shop.slug}`}>{shop.display_name}</Link></h3>
                </div>
                <p className="muted small">{shop.town_name || "Sem town"}{shop.nation_name ? ` · ${shop.nation_name}` : ""} · {shop.itemCount} item(ns) · {timeAgo(shop.updated_at)}</p>
                <div className="my-shop-toggles">
                  <label className="switch-row"><span><strong>Diretório público</strong><small>Aparecer em Lojas</small></span><input type="checkbox" checked={shop.directory_published} disabled={busy === `directory_published-${shop.id}`} onChange={(e) => toggle(shop, "directory_published", e.target.checked)} /></label>
                  <label className="switch-row"><span><strong>Participar da Bolsa</strong><small>{shop.verification_status === "verified" ? `Criar ativo ${shop.asset?.ticker || "S-*"}` : "Liberado após verificação manual da administração"}</small></span><input type="checkbox" checked={shop.index_opt_in} disabled={shop.verification_status !== "verified" || busy === `index_opt_in-${shop.id}`} onChange={(e) => toggle(shop, "index_opt_in", e.target.checked)} /></label>
                </div>
                <div className="my-shop-actions">
                  {shop.asset && shop.index_opt_in && <Link to={`/dashboard/bolsa/${shop.asset.ticker}`} className="text-link">Abrir ativo {shop.asset.ticker} <ArrowUpRight size={13} /></Link>}
                  <div className="inline-actions">
                    <Link to={`/dashboard/lojas/${shop.slug}/editar`} className="btn btn-outline btn-small"><Edit3 size={14} /> Editar</Link>
                    <button type="button" className="btn btn-ghost btn-small danger" onClick={() => removeShop(shop)}><Trash2 size={14} /> Remover</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
