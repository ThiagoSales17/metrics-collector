import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, Image as ImageIcon, Info, MapPin, Plus, Save, ShieldCheck, Trash2, Upload } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Loading } from "../components/ui";
import { fmtCoord } from "../format";

type ItemDraft = { item_name: string; type: "selling" | "buying"; price: string; amount: string; stock: string };
const emptyItem = (): ItemDraft => ({ item_name: "", type: "selling", price: "", amount: "1", stock: "" });

function parseCoord(value: string): number | null {
  let clean = String(value ?? "").trim()
    .replace(/[\u2212\u2012\u2013\u2014]/g, "-")
    .replace(/\s+/g, "");
  if (clean === "") return null;
  if (clean.includes(",") && !clean.includes(".")) clean = clean.replace(",", ".");
  else clean = clean.replace(/,/g, "");
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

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
  const [items, setItems] = useState<ItemDraft[]>([emptyItem()]);
  const [source, setSource] = useState("manual");
  const [verificationStatus, setVerificationStatus] = useState("unverified");
  const [itemCount, setItemCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"banner" | "icon" | null>(null);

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
        setVerificationStatus(shop.verification_status || "unverified");
        setItemCount(shop.items?.length || 0);
        setItems(shop.items?.length
          ? shop.items.map((i: any) => ({
              item_name: i.item_name || i.item || "",
              type: i.type === "buying" ? "buying" : "selling",
              price: String(i.price ?? ""),
              amount: String(i.amount ?? 1),
              stock: String(i.stock ?? "")
            }))
          : [emptyItem()]);
      } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
      finally { setLoading(false); }
    })();
  }, [editing, slug, user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const px = parseCoord(form.x);
    const py = parseCoord(form.y);
    const pz = parseCoord(form.z);
    if (form.x.trim() !== "" && px === null) { setError("Coordenada X inválida. Use números como -15580 ou -15580.5."); return; }
    if (form.y.trim() !== "" && py === null) { setError("Coordenada Y inválida. Use números como 64 ou -12.5."); return; }
    if (form.z.trim() !== "" && pz === null) { setError("Coordenada Z inválida. Use números como -16395 ou 16395.5."); return; }
    setSaving(true);
    const payload: any = {
      ...form,
      x: px,
      y: py,
      z: pz
    };
    if (source !== "earthmc_api") {
      payload.items = items
        .filter((it) => it.item_name.trim())
        .map((it) => ({
          item_name: it.item_name.trim(),
          type: it.type,
          price: Number(it.price),
          amount: Number(it.amount),
          stock: Number(it.stock || 0)
        }));
    }
    if (verificationStatus !== "verified") payload.index_opt_in = false;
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

  function updateItem(idx: number, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  async function uploadImage(kind: "banner" | "icon", file: File | null | undefined) {
    if (!file || uploading) return;
    setError(null);
    if (file.size > 3 * 1024 * 1024) { setError("Imagem muito grande: o limite é 3 MB."); return; }
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api<{ url: string }>(`/api/uploads?kind=${kind}`, { method: "POST", body: fd });
      setForm((prev) => ({ ...prev, [kind === "banner" ? "banner_url" : "icon_url"]: res.url }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao enviar imagem");
    } finally {
      setUploading(null);
    }
  }

  if (authLoading || loading) return <div className="container page"><Loading /></div>;
  if (!user) return (
    <div className="container page narrow">
      <div className="panel auth-gate"><h1>Entre para cadastrar sua loja</h1><p>O cadastro manual cria uma loja <strong>não verificada</strong> no diretório e permite informar os itens. Para sincronizar itens automaticamente pela API oficial, conecte sua API key na página Minha loja.</p><Link to="/login" className="btn btn-primary">Entrar ou criar conta</Link></div>
    </div>
  );

  const apiSynced = source === "earthmc_api";
  const verified = verificationStatus === "verified";
  const previewX = parseCoord(form.x);
  const previewZ = parseCoord(form.z);
  const previewMapUrl = previewX != null && previewZ != null
    ? `https://earthmc.net/map?world=minecraft_overworld&x=${Math.round(previewX)}&z=${Math.round(previewZ)}&zoom=6`
    : null;

  return (
    <div className="container page narrow">
      <Link to="/dashboard/minha-loja" className="back-link"><ArrowLeft size={15} /> Minha loja</Link>
      <header className="page-header compact-header">
        <div>
          <span className="eyebrow">{editing ? "Editar loja" : "Cadastrar loja"}</span>
          <h1>{editing ? form.display_name || "Editar loja" : "Coloque sua loja no mapa."}</h1>
          <p className="page-lede">
            {editing
              ? "Atualize identidade, imagens, localização e itens. O selo Verificada é concedido manualmente pela administração do site; lojas conectadas à API oficial têm itens sincronizados automaticamente."
              : "Cadastro manual entra como Não verificada e permite informar os itens da loja. O selo Verificada é concedido manualmente pela administração do site."}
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
            <label className="field"><span>X *</span><input type="text" inputMode="text" autoComplete="off" spellCheck={false} value={form.x} onChange={(e) => setForm({ ...form, x: e.target.value })} placeholder="Ex.: -15580" /></label>
            <label className="field"><span>Y</span><input type="text" inputMode="text" autoComplete="off" spellCheck={false} value={form.y} onChange={(e) => setForm({ ...form, y: e.target.value })} placeholder="Ex.: 64" /></label>
            <label className="field"><span>Z *</span><input type="text" inputMode="text" autoComplete="off" spellCheck={false} value={form.z} onChange={(e) => setForm({ ...form, z: e.target.value })} placeholder="Ex.: -16395" /></label>
          </div>
          <div className="coord-map-preview">
            {previewMapUrl ? (
              <a href={previewMapUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                <MapPin size={14} /> Testar localização no mapa oficial (X {fmtCoord(previewX)}, Z {fmtCoord(previewZ)}) <ExternalLink size={12} />
              </a>
            ) : (
              <span className="muted small"><MapPin size={13} /> Preencha X e Z (aceita negativo e decimal, ex.: -15580.5) para visualizar o ponto no mapa oficial.</span>
            )}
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
            <div className="field">
              <span>Banner</span>
              <div className="shop-upload-row">
                <label className={`btn btn-outline btn-small upload-btn${uploading ? " is-busy" : ""}`}>
                  <Upload size={14} /> {uploading === "banner" ? "Enviando…" : "Enviar imagem"}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" disabled={Boolean(uploading)} onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; void uploadImage("banner", f); }} />
                </label>
                <span className="muted small">PNG, JPG, WebP, GIF ou AVIF · até 3 MB</span>
              </div>
              <input type="text" inputMode="url" maxLength={600} value={form.banner_url} onChange={(e) => setForm({ ...form, banner_url: e.target.value })} placeholder="ou cole uma URL: https://exemplo.com/banner.png" aria-label="URL do banner" />
            </div>
            <div className="field">
              <span>Ícone</span>
              <div className="shop-upload-row">
                <label className={`btn btn-outline btn-small upload-btn${uploading ? " is-busy" : ""}`}>
                  <Upload size={14} /> {uploading === "icon" ? "Enviando…" : "Enviar imagem"}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" disabled={Boolean(uploading)} onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; void uploadImage("icon", f); }} />
                </label>
                <span className="muted small">PNG, JPG, WebP, GIF ou AVIF · até 3 MB</span>
              </div>
              <input type="text" inputMode="url" maxLength={600} value={form.icon_url} onChange={(e) => setForm({ ...form, icon_url: e.target.value })} placeholder="ou cole uma URL: https://exemplo.com/icone.png" aria-label="URL do ícone" />
            </div>
          </div>
          <p className="muted small">Envie a imagem do seu computador ou cole uma URL http(s) / caminho local iniciado por / (ex.: /flags/br.png). Banner recomendado: proporção larga; ícone: imagem quadrada.</p>
        </div>

        <div className="form-section">
          <div className="section-head compact">
            <div>
              <h3><ShieldCheck size={16} /> Itens e preços</h3>
              <span className="panel-note">Preço é o valor da troca inteira; o preço unitário é calculado automaticamente.</span>
            </div>
            {!apiSynced && <button type="button" className="btn btn-outline btn-small" onClick={() => setItems([...items, emptyItem()])}><Plus size={14} /> Adicionar item</button>}
          </div>
          {apiSynced ? (
            <div className="inline-note">
              <Info size={14} /> Itens, preços e estoque desta loja são sincronizados automaticamente pelo endpoint <code>/shop</code> da API oficial do EarthMC ({itemCount} item(ns) sincronizado(s)). O selo Verificada é definido manualmente pela administração.
            </div>
          ) : (
            <>
              <div className="inline-note">
                <Info size={14} /> Itens da loja manual: informe os itens anunciados (aproximados ou conferidos). Eles ficam expostos no diretório e no Mercado independentemente do selo de verificação. Para sincronizar automaticamente pela API oficial, conecte sua API key em <Link to="/dashboard/minha-loja">Minha loja</Link>.
              </div>
              <div className="item-editor">
                {items.map((it, idx) => (
                  <div key={idx} className="item-row">
                    <label className="field grow"><span>Item</span><input value={it.item_name} onChange={(e) => updateItem(idx, { item_name: e.target.value })} placeholder="Ex.: Diamante" /></label>
                    <label className="field"><span>Tipo</span><select value={it.type} onChange={(e) => updateItem(idx, { type: e.target.value as any })}><option value="selling">Vende</option><option value="buying">Compra</option></select></label>
                    <label className="field narrow-field"><span>Preço (gold)</span><input type="number" min="0" step="0.01" value={it.price} onChange={(e) => updateItem(idx, { price: e.target.value })} placeholder="64" /></label>
                    <label className="field narrow-field"><span>Qtd./troca</span><input type="number" min="1" step="1" value={it.amount} onChange={(e) => updateItem(idx, { amount: e.target.value })} placeholder="1" /></label>
                    <label className="field narrow-field"><span>Estoque</span><input type="number" min="0" step="1" value={it.stock} onChange={(e) => updateItem(idx, { stock: e.target.value })} placeholder="10" /></label>
                    {items.length > 1 && <button type="button" className="icon-btn danger" onClick={() => setItems(items.filter((_, i) => i !== idx))} aria-label="Remover item"><Trash2 size={16} /></button>}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="form-section">
          <h3>Visibilidade e Bolsa</h3>
          <div className="checkbox-grid">
            <label className="check-card"><input type="checkbox" checked={form.directory_published} onChange={(e) => setForm({ ...form, directory_published: e.target.checked })} /><div><strong>Publicar no diretório público</strong><span>Aparece na página Lojas, com banner, ícone, coordenadas, TP e avaliações.</span></div></label>
            {verified && (
              <label className="check-card"><input type="checkbox" checked={form.index_opt_in} onChange={(e) => setForm({ ...form, index_opt_in: e.target.checked })} /><div><strong>Participar da Bolsa</strong><span>Usa os itens {apiSynced ? "sincronizados e, com loja verificada, também vendas reais" : "declarados e o estoque informado"}. Pode sair quando quiser.</span></div></label>
            )}
          </div>
          {!verified && <p className="muted small">Participação na Bolsa é liberada após a verificação manual da loja pela administração do site.</p>}
        </div>

        <div className="form-actions sticky-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}><Save size={16} /> {saving ? "Salvando…" : editing ? "Salvar alterações" : "Publicar loja"}</button>
          <Link to="/dashboard/lojas" className="btn btn-ghost">Cancelar</Link>
        </div>
      </form>
    </div>
  );
}
