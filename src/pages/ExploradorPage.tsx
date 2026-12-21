import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../api";
import { fmtInt, fmtNum } from "../format";
import { ErrorBox, Loading } from "../components/ui";

const TYPES = [
  { key: "players", label: "Jogadores", sorts: [["balance", "Maior saldo"], ["name", "Nome A–Z"]] },
  { key: "towns", label: "Towns", sorts: [["balance", "Maior saldo"], ["residents", "Mais residentes"], ["town_blocks", "Maior território"], ["name", "Nome A–Z"]] },
  { key: "nations", label: "Nações", sorts: [["balance", "Maior saldo"], ["residents", "Mais residentes"], ["towns", "Mais towns"], ["town_blocks", "Maior território"], ["name", "Nome A–Z"]] }
];

export function ExploradorPage() {
  const [type, setType] = useState("players");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("balance");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ type, sort, page: String(page), perPage: "25" });
      if (q.trim()) params.set("q", q.trim());
      setData(await api(`/api/explorer?${params}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [type, sort, page]);
  useEffect(() => { const t = setTimeout(() => { setPage(1); load(); }, 350); return () => clearTimeout(t); }, [q]);

  const current = TYPES.find((t) => t.key === type)!;

  return (
    <div className="container page explorer-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Explorador · snapshot mais recente</span>
          <h1>Todos os registros</h1>
          <p className="page-lede">Busque e ordene jogadores, towns e nações observados pela API oficial. Registros com opt-out não aparecem na amostra.</p>
        </div>
      </header>
      <div className="explorer-toolbar panel">
        <div className="segmented" role="tablist">
          {TYPES.map((t) => <button key={t.key} type="button" role="tab" aria-selected={type === t.key} className={type === t.key ? "active" : ""} onClick={() => { setType(t.key); setSort("balance"); setPage(1); }}>{t.label}</button>)}
        </div>
        <div className="toolbar-right">
          <label className="search-field"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome…" aria-label="Buscar registros" /></label>
          <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Ordenar">
            {current.sorts.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <div className="table-scroll panel">
            <table className="data-table explorer-table">
              <thead>
                {type === "players" && <tr><th>Jogador</th><th className="num">Saldo (gold)</th><th>Town</th><th>Nação</th></tr>}
                {type === "towns" && <tr><th>Town</th><th className="num">Saldo</th><th className="num">Residentes</th><th className="num">Blocos</th><th>Nação</th><th>Prefeito</th></tr>}
                {type === "nations" && <tr><th>Nação</th><th className="num">Saldo</th><th className="num">Residentes</th><th className="num">Towns</th><th className="num">Blocos</th><th className="num">Gold/res.</th><th>Capital</th></tr>}
              </thead>
              <tbody>
                {data.items.map((r: any, i: number) => type === "players" ? (
                  <tr key={r.name + i}><td><strong>{r.name}</strong></td><td className="num mono">{fmtInt(r.balance)}</td><td>{r.town_name || "—"}</td><td>{r.nation_name || "—"}</td></tr>
                ) : type === "towns" ? (
                  <tr key={r.name + i}><td><strong>{r.name}</strong></td><td className="num mono">{fmtInt(r.balance)}</td><td className="num mono">{fmtInt(r.residents)}</td><td className="num mono">{fmtInt(r.town_blocks)}</td><td>{r.nation_name || "—"}</td><td>{r.mayor_name || "—"}</td></tr>
                ) : (
                  <tr key={r.name + i}><td><strong>{r.name}</strong></td><td className="num mono">{fmtInt(r.balance)}</td><td className="num mono">{fmtInt(r.residents)}</td><td className="num mono">{fmtInt(r.towns)}</td><td className="num mono">{fmtInt(r.town_blocks)}</td><td className="num mono">{fmtNum(r.per_capita, 2)}</td><td>{r.capital || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <button type="button" className="btn btn-outline btn-small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Anterior</button>
            <span className="muted small">Página {data.page} de {data.pages} · {fmtInt(data.total)} registros</span>
            <button type="button" className="btn btn-outline btn-small" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Próxima →</button>
          </div>
        </>
      )}
    </div>
  );
}
