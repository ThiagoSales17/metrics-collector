import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { api } from "../api";
import { fmtCompact, fmtInt, fmtNum } from "../format";
import { ErrorBox, Loading, SectionHead } from "../components/ui";

export function RankingsPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(15);
  const load = async () => {
    try { setError(null); setData(await api(`/api/rankings?limit=${limit}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
  };
  useEffect(() => { load(); }, [limit]);
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!data) return <div className="container page"><Loading /></div>;
  return (
    <div className="container page rankings-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Rankings · snapshot mais recente</span>
          <h1>Quem move a economia</h1>
          <p className="page-lede">Saldos virtuais observados de jogadores, towns e nações. Riqueza por habitante e por território ajudam a separar tamanho de densidade econômica.</p>
        </div>
        <select className="select" value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Quantidade de posições">
          <option value={10}>Top 10</option><option value={15}>Top 15</option><option value={25}>Top 25</option><option value={50}>Top 50</option>
        </select>
      </header>
      <div className="rankings-page-grid">
        <RankPanel title="Jogadores mais ricos" note="saldo virtual observado" rows={data.topPlayers} cols={["Jogador", "Gold"]} render={(p: any) => <><strong>{p.name}</strong><span>{fmtInt(p.balance)}</span></>} sub={(p: any) => p.town_name || "sem town"} />
        <RankPanel title="Nações mais ricas" note="cofre institucional" rows={data.topNations} cols={["Nação", "Gold"]} render={(n: any) => <><strong>{n.name}</strong><span>{fmtInt(n.balance)}</span></>} sub={(n: any) => `${fmtInt(n.residents)} res. · ${fmtInt(n.towns)} towns`} />
        <RankPanel title="Towns mais ricas" note="cofre da town" rows={data.topTowns} cols={["Town", "Gold"]} render={(t: any) => <><strong>{t.name}</strong><span>{fmtInt(t.balance)}</span></>} sub={(t: any) => `${t.nation_name || "sem nação"} · ${fmtInt(t.residents)} res.`} />
      </div>
      <section className="section-block">
        <SectionHead kicker="Derivados" title="Tamanho não é tudo" description="Riqueza por habitante, por townblock e por town. Zero habitantes ou zero blocos aparecem como “n/d”." />
        <div className="rankings-page-grid">
          <RankPanel title="Nações — gold por residente" note="cofre ÷ população" rows={data.nationsPerCapita} cols={["Nação", "Gold/res."]} render={(n: any) => <><strong>{n.name}</strong><span>{fmtNum(n.value, 2)}</span></>} sub={(n: any) => `${fmtInt(n.residents)} residentes`} />
          <RankPanel title="Nações — gold por townblock" note="cofre ÷ território" rows={data.nationsPerBlock} cols={["Nação", "Gold/bloco"]} render={(n: any) => <><strong>{n.name}</strong><span>{fmtNum(n.value, 2)}</span></>} sub={(n: any) => `${fmtInt(n.town_blocks)} blocos`} />
          <RankPanel title="Towns — gold por townblock" note="cofre ÷ território" rows={data.townsPerBlock} cols={["Town", "Gold/bloco"]} render={(t: any) => <><strong>{t.name}</strong><span>{fmtNum(t.value, 2)}</span></>} sub={(t: any) => `${fmtInt(t.town_blocks)} blocos`} />
        </div>
      </section>
      <div className="inline-note"><Link to="/dashboard/explorador">Abrir explorador completo <ArrowUpRight size={13} /></Link> — busca, ordenação e paginação para todos os registros.</div>
    </div>
  );
}

function RankPanel({ title, note, rows, cols, render, sub }: { title: string; note: string; rows: any[]; cols: [string, string]; render: (r: any) => React.ReactNode; sub: (r: any) => string }) {
  return (
    <article className="panel rank-panel">
      <div className="panel-head"><div><h3>{title}</h3><span className="panel-note">{note}</span></div></div>
      <ol className="rank-list numbered">
        {rows.map((r, i) => (
          <li key={r.name}>
            <span className="rank-num">{String(i + 1).padStart(2, "0")}</span>
            <span className="rank-main"><strong>{r.name}</strong><small>{sub(r)}</small></span>
            <span className="rank-value mono">{fmtInt(r.balance ?? r.value)}</span>
          </li>
        ))}
      </ol>
    </article>
  );
}
