import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Info, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Loading } from "../components/ui";

type ItemDraft = { item_name: string; type: "selling" | "buying"; price: string; amount: string; stock: string };

const emptyItem = (): ItemDraft => ({ item_name: "", type: "selling", price: "", amount: "1", stock: "" });

export function ShopEditorPage() {
  const { slug } = useParams();
  const editing = Boolean(slug);
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(editing);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    display_name: "", description: "", town_name: "", nation_name: "", x: "", y: "", z: "", route_note: "", contact: "",
    directory_published: true, index_opt_in: false
  });
  const [items, setItems] = useState<ItemDraft[]>([emptyItem()]);
  const [source, setSource] = useState("manual");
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
          display_name: shop.display_name || "", description: shop.description || "", town_name: shop.town_name || "", nation_name: shop.nation_name || "",
          x: shop.x != null ? String(shop.x) : "", y: shop.y != null ? String(shop.y) : "", z: shop.z != null ? String(shop.z) : "",
          route_note: shop.route_note || "", contact: shop.contact || "",
          directory_published: Boolean(shop.directory_published), index_opt_in: Boolean(shop.index_opt_in)
        });
        setSource(shop.source);
        setItems(shop.items?.length ? shop.items.map((i: any) => ({ item_name: i.item_name || i.item || "", type: i.type === "buying" ? "buying" : "selling", price: String(i.price ?? ""), amount: String(i.amount ?? 1), stock: String(i.stock ?? "") })) : [emptyItem()]);
      } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
      finally { setLoading(false); }
    })();
  }, [editing, slug, user]);

  function updateItem(idx: number, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    const payload: any = {
      ...form,
      x: form.x === "" ? null : Number(form.x), y: form.y === "" ? null : Number(form.y), z: form.z === "" ? null : Number(form.z),
      items: items.filter((it) => it.item_name.trim()).map((it) => ({ ...it, price: Number(it.price), amount: Number(it.amount), stock: Number(it.stock || 0) }))
    };
    try {
      if (editing) {
        const res = await api<any>(`/api/shops/${slug}`, { method: "PATCH", json: payload });
        navigate(`/lojas/${res.shop.slug}`);
      } else {
        const res = await api<any>("/api/shops", { method: "POST", json: payload });
        navigate(`/lojas/${res.shop.slug}`);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao salvar"); }
    finally { setSaving(false); }
  }

  if (authLoading || loading) return <div className="container page"><Loading /></div>;
  if (!user) return (
    <div className="container page narrow">
      <div className="panel auth-gate"><h1>Entre para cadastrar sua loja</h1><p>O cadastro manual cria uma loja <strong>não verificada</strong> no diretório. Para receber o selo Verificada e alimentar a Bolsa com vendas reais, conecte sua API key na página Minha loja.</p><Link to="/entrar" className="btn btn-primary">Entrar ou criar conta</Link></div>
    </div>
  );

  const verified = source === "earthmc_api";

  return (
    <div className="container page narrow">
      <Link to="/minha-loja" className="back-link"><ArrowLeft size={15} /> Minha loja</Link>
      <header className="page-header compact-header">
        <div>
          <span className="eyebrow">{editing ? "Editar loja" : "Cadastrar loja"}</span>
          <h1>{editing ? form.display_name || "Editar loja" : "Coloque sua loja no mapa."}</h1>
          <p className="page-lede">{editing ? "Atualize os dados da loja. Lojas verificadas têm os itens sincronizados pela API oficial e não permitem editar itens manualmente." : "Cadastro manual entra como Não verificada e sujeito a moderação. Para o selo Verificada, conecte sua API key em Minha loja."}</p>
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
          <div className="inline-note"><Info size={14} /> O EarthMC não tem <code>/tp x y z</code>. Vamos exibir o comando de spawn da town/nação com condição de acesso + coordenadas + link do mapa. Informe a town ou as coordenadas X/Z.</div>
        </div>

        <div className="form-section">
          <div className="section-head compact">
            <div><h3>Itens e preços</h3><span className="panel-note">Preço é o valor da troca inteira; o preço unitário é calculado automaticamente.</span></div>
            {!verified && <button type="button" className="btn btn-outline btn-small" onClick={() => setItems([...items, emptyItem()])}><Plus size={14} /> Adicionar item</button>}
          </div>
          {verified && <div className="inline-note"><Info size={14} /> Itens de lojas verificadas vêm do /shop da API oficial. Edite apenas nome, descrição, visibilidade e participação na Bolsa.</div>}
          <div className="item-editor">
            {items.map((it, idx) => (
              <div key={idx} className="item-row">
                <label className="field grow"><span>Item</span><input disabled={verified} value={it.item_name} onChange={(e) => updateItem(idx, { item_name: e.target.value })} placeholder="Ex.: Diamante" /></label>
                <label className="field"><span>Tipo</span><select disabled={verified} value={it.type} onChange={(e) => updateItem(idx, { type: e.target.value as any })}><option value="selling">Vende</option><option value="buying">Compra</option></select></label>
                <label className="field narrow-field"><span>Preço (gold)</span><input disabled={verified} type="number" min="0" step="0.01" value={it.price} onChange={(e) => updateItem(idx, { price: e.target.value })} placeholder="64" /></label>
                <label className="field narrow-field"><span>Qtd./troca</span><input disabled={verified} type="number" min="1" step="1" value={it.amount} onChange={(e) => updateItem(idx, { amount: e.target.value })} placeholder="1" /></label>
                <label className="field narrow-field"><span>Estoque</span><input disabled={verified} type="number" min="0" step="1" value={it.stock} onChange={(e) => updateItem(idx, { stock: e.target.value })} placeholder="10" /></label>
                {!verified && items.length > 1 && <button type="button" className="icon-btn danger" onClick={() => setItems(items.filter((_, i) => i !== idx))} aria-label="Remover item"><Trash2 size={16} /></button>}
              </div>
            ))}
          </div>
        </div>

        <div className="form-section">
          <h3>Visibilidade e Bolsa</h3>
          <div className="checkbox-grid">
            <label className="check-card"><input type="checkbox" checked={form.directory_published} onChange={(e) => setForm({ ...form, directory_published: e.target.checked })} /><div><strong>Publicar no diretório público</strong><span>Aparece na página Lojas, com coordenadas, TP e avaliações.</span></div></label>
            <label className="check-card"><input type="checkbox" checked={form.index_opt_in} onChange={(e) => setForm({ ...form, index_opt_in: e.target.checked })} /><div><strong>Participar da Bolsa</strong><span>Cria um ativo <code>S-*</code> com índice em pontos a partir dos itens/estoque{verified ? " e vendas reais" : " declarados"}. Pode sair quando quiser.</span></div></label>
          </div>
          <p className="muted small">Lojas manuais são Não verificadas. Para o selo Verificada e atividade real na Bolsa, conecte sua API key em <Link to="/minha-loja">Minha loja</Link>.</p>
        </div>

        <div className="form-actions sticky-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}><Save size={16} /> {saving ? "Salvando…" : editing ? "Salvar alterações" : "Publicar loja"}</button>
          <Link to="/lojas" className="btn btn-ghost">Cancelar</Link>
        </div>
      </form>
    </div>
  );
}
