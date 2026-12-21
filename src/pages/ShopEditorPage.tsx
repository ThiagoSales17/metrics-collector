import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Image as ImageIcon, Info, Save, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Loading } from "../components/ui";

const emptyForm = {
  display_name: "",
  description: "",
  town_name: "",
  nation_name: "",
  x: "",
  y: "",
  z: "",
  route_note: "",
  contact: "",
  banner_url: "",
  icon_url: "",
  directory_published: true,
  index_opt_in: false
};

export function ShopEditorPage() {
  const { slug } = useParams();
  const editing = Boolean(slug);
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(editing);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [source, setSource] = useState("manual");
  const [itemCount, setItemCount] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) return;
    if (!user) { setLoading(false); return; }
    (async () => {
      try {
        const res = await api<{ items: any[] }>("/api/me/shops");
        const shop = res.items.find((s: any) => s.slug === slug);
        if (!shop) throw new Error("Loja não encontrada ou você não é o dono.");
        setForm({
          display_name: shop.display_name || "",
          description: shop.description || "",
          town_name: shop.town_name || "",
          nation_name: shop.nation_name || "",
          x: shop.x != null ? String(shop.x) : "",
          y: shop.y != null ? String(shop.y) : "",
          z: shop.z != null ? String(shop.z) : "",
          route_note: shop.route_note || "",
          contact: shop.contact || "",
          banner_url: shop.banner_url || "",
          icon_url: shop.icon_url || "",
          directory_published: Boolean(shop.directory_published),
          index_opt_in: Boolean(shop.index_opt_in)
        });
        setSource(shop.source);
        setItemCount(shop.items?.length || 0);
      } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
      finally { setLoading(false); }
    })();
  }, [editing, slug, user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    const payload: any = {
      ...form,
      x: form.x === "" ? null : Number(form.x),
      y: form.y === "" ? null : Number(form.y),
      z: form.z === "" ? null : Number(form.z)
    };
    if (source !== "earthmc_api") payload.index_opt_in = false;
    try {
      if (editing) {
        const res = await api<any>(`/api/shops/${slug}`, { method: "PATCH", json: payload });
        navigate(`/dashboard/lojas/${res.shop.slug}`);
      } else {
        const res = await api<any>("/api/shops", { method: "POST", json: payload });
        navigate(`/dashboard/lojas/${res.shop.slug}`);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao salvar"); }
    finally { setSaving(false); }
  }

  if (authLoading || loading) return <div className="container page"><Loading /></div>;
  if (!user) return (
    <div className="container page narrow">
      <div className="panel auth-gate"><h1>Entre para cadastrar sua loja</h1><p>O cadastro manual cria uma loja <strong>não verificada</strong> no diretório. Os itens são sincronizados automaticamente somente após conectar sua API key na página Minha loja.</p><Link to="/login" className="btn btn-primary">Entrar ou criar conta</Link></div>
    </div>
  );

  const verified = source === "earthmc_api";

  return (
    <div className="container page narrow">
      <Link to="/dashboard/minha-loja" className="back-link"><ArrowLeft size={15} /> Minha loja</Link>
      <header className="page-header compact-header">
        <div>
          <span className="eyebrow">{editing ? "Editar loja" : "Cadastrar loja"}</span>
          <h1>{editing ? form.display_name || "Editar loja" : "Coloque sua loja no mapa."}</h1>
          <p className="page-lede">
            {editing
              ? "Atualize identidade, imagens e localização. Os itens e preços são sincronizados automaticamente pela API oficial do EarthMC."
              : "Cadastro manual entra como Não verificada. Os itens não são digitados: conecte sua API key em Minha loja para sincronizar tudo automaticamente."}
          </p>
        </div>
      </header>

      {error && <ErrorBox message={error} />}
      <form className="panel shop-form" onSubmit={submit}>
        <div className="form-section">
          <h3>Identidade e localização</h3>
          <div className="form-grid two">
            <label className="field"><span>Nome da loja *</span><input required minLength={3} maxLength={80} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="Ex.: Mercado do Porto" /></label>
            <label className="field"><span>Contato público (opcional)</span><input maxLength={120} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Discord, nick ou como falar com você" /></label>
            <label className="field span-2"><span>Descrição</span><textarea rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="O que você vende, onde fica, como chegar…" /></label>
            <label className="field"><span>Town</span><input maxLength={60} value={form.town_name} onChange={(e) => setForm({ ...form, town_name: e.target.value })} placeholder="Ex.: Linz (usada no comando /t spawn)" /></label>
            <label className="field"><span>Nação</span><input maxLength={60} value={form.nation_name} onChange={(e) => setForm({ ...form, nation_name: e.target.value })} placeholder="Ex.: France (alternativa /n spawn)" /></label>
          </div>
          <div className="form-grid three">
            <label className="field"><span>X *</span><input type="number" value={form.x} onChange={(e) => setForm({ ...form, x: e.target.value })} placeholder="100" /></label>
            <label className="field"><span>Y</span><input type="number" value={form.y} onChange={(e) => setForm({ ...form, y: e.target.value })} placeholder="64" /></label>
            <label className="field"><span>Z *</span><input type="number" value={form.z} onChange={(e) => setForm({ ...form, z: e.target.value })} placeholder="200" /></label>
          </div>
          <label className="field"><span>Observação de rota (opcional)</span><input maxLength={400} value={form.route_note} onChange={(e) => setForm({ ...form, route_note: e.target.value })} placeholder="Ex.: entrar pela praça, loja ao lado do banco; andar 200 blocos ao norte do spawn" /></label>
          <div className="inline-note"><Info size={14} /> O EarthMC não tem <code>/tp x y z</code>. Vamos exibir o comando de spawn da town/nação com condição de acesso + coordenadas + link do mapa.</div>
        </div>

        <div className="form-section">
          <h3><ImageIcon size={16} /> Banner e ícone da loja</h3>
          <div className="shop-branding-grid">
            <div className="shop-branding-preview">
              <span className="label">Banner</span>
              <div className="shop-banner-preview">
                {form.banner_url.trim() ? <img src={form.banner_url.trim()} alt="Prévia do banner" /> : <span>Sem banner</span>}
              </div>
            </div>
            <div className="shop-branding-preview">
              <span className="label">Ícone</span>
              <div className="shop-icon-preview">
                {form.icon_url.trim() ? <img src={form.icon_url.trim()} alt="Prévia do ícone" /> : <span>Sem ícone</span>}
              </div>
            </div>
          </div>
          <div className="form-grid two">
            <label className="field"><span>URL do banner</span><input type="text" inputMode="url" maxLength={600} value={form.banner_url} onChange={(e) => setForm({ ...form, banner_url: e.target.value })} placeholder="https://exemplo.com/banner.png" /></label>
            <label className="field"><span>URL do ícone</span><input type="text" inputMode="url" maxLength={600} value={form.icon_url} onChange={(e) => setForm({ ...form, icon_url: e.target.value })} placeholder="https://exemplo.com/icone.png" /></label>
          </div>
          <p className="muted small">Use imagens http(s) ou caminhos locais iniciados por / (ex.: /flags/br.png). Banner recomendado: proporção larga; ícone: imagem quadrada.</p>
        </div>

        <div className="form-section">
          <h3><ShieldCheck size={16} /> Itens e preços</h3>
          <div className="inline-note">
            <Info size={14} /> Os itens, preços e estoque das lojas são preenchidos automaticamente pela sincronização com o endpoint <code>/shop</code> da API oficial do EarthMC{verified ? ` (${itemCount} item(ns) sincronizado(s))` : ""}. Não existe cadastro manual de itens.
          </div>
          {!verified && <p className="muted small">Esta loja é manual/não verificada e não possui itens até você conectar sua API key em <Link to="/dashboard/minha-loja">Minha loja</Link>.</p>}
        </div>

        <div className="form-section">
          <h3>Visibilidade e Bolsa</h3>
          <div className="checkbox-grid">
            <label className="check-card"><input type="checkbox" checked={form.directory_published} onChange={(e) => setForm({ ...form, directory_published: e.target.checked })} /><div><strong>Publicar no diretório público</strong><span>Aparece na página Lojas, com banner, ícone, coordenadas, TP e avaliações.</span></div></label>
            {verified && (
              <label className="check-card"><input type="checkbox" checked={form.index_opt_in} onChange={(e) => setForm({ ...form, index_opt_in: e.target.checked })} /><div><strong>Participar da Bolsa</strong><span>Usa automaticamente os itens sincronizados e, com loja verificada, também vendas reais. Pode sair quando quiser.</span></div></label>
            )}
          </div>
          {!verified && <p className="muted small">Participação na Bolsa é exclusiva para lojas verificadas sincronizadas automaticamente pela API oficial.</p>}
        </div>

        <div className="form-actions sticky-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}><Save size={16} /> {saving ? "Salvando…" : editing ? "Salvar alterações" : "Publicar loja"}</button>
          <Link to="/dashboard/lojas" className="btn btn-ghost">Cancelar</Link>
        </div>
      </form>
    </div>
  );
}
