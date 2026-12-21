import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CircleDollarSign, Scale, Users, Landmark, RefreshCw } from "lucide-react";
import { api } from "../api";
import { fmtCompact, fmtDate, fmtGold, fmtInt, fmtPct, fmtNum, timeAgo } from "../format";
import { CandlestickChart, DistributionChart, LineChart, LorenzChart } from "../components/charts";
import { ErrorBox, Loading, SectionHead } from "../components/ui";

type Overview = any;

export function DashboardPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [bolsa, setBolsa] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const [ov, bs] = await Promise.all([
        api<Overview>("/api/overview"),
        api<any>("/api/bolsa/overview?scope=all&period=all")
      ]);
      setData(ov); setBolsa(bs);
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao carregar"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  if (loading) return <div className="container page"><Loading label="Abrindo o observatório…" /></div>;
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!data?.ready) return <div className="container page"><div className="empty-state"><strong>Sem snapshot disponível.</strong><p>Rode a importação dos dados em data/seed ou configure a coleta.</p></div></div>;

  const p = data.metrics.players;
  const s = data.server;
  const collector = data.collector;
  const series = data.series || [];
  const global = bolsa?.global;
  const wealthSeries = series.map((x: any) => ({ ts: x.ts, value: x.totalGold }));
  const giniSeries = series.map((x: any) => ({ ts: x.ts, value: x.gini * 100 }));
  const change = series.length >= 2 ? ((series[series.length - 1].totalGold / series[series.length - 2].totalGold) - 1) * 100 : null;

  return (
    <div className="dashboard-page">
      <section className="hero-section">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow"><span className="live-dot" /> Observatório econômico · EarthMC</span>
            <h1>A economia do EarthMC,<br /><em>em números que significam algo.</em></h1>
            <p className="hero-lede">
              Riqueza observada, desigualdade, atividade de lojas e uma bolsa de índices construída com dados reais.
              Sem números inventados: cada gráfico mostra de onde veio, qual a cobertura e o que ficou de fora.
            </p>
            <div className="hero-actions">
              <Link to="/bolsa" className="btn btn-primary">Abrir dashboard da Bolsa <ArrowUpRight size={16} /></Link>
              <Link to="/lojas" className="btn btn-outline">Explorar lojas</Link>
            </div>
            <div className="hero-meta">
              <span><strong>Snapshot:</strong> {fmtDate(data.snapshot.collectedAt, true)}</span>
              <span><strong>Fonte:</strong> {data.snapshot.source === "seed" ? "snapshots reais importados" : "coleta ao vivo"}</span>
              <span><strong>Coleta:</strong> a cada {collector.intervalMinutes} min {collector.hasKey ? "· ativa" : "· sem API key"}</span>
            </div>
          </div>
          <div className="hero-visual">
            {bolsa?.global ? (
              <div className="hero-market">
                <div className="hero-market-head">
                  <div>
                    <span className="ticker">ETG · BOLSA</span>
                    <strong>{bolsa.global.name}</strong>
                  </div>
                  <div className="hero-market-level">
                    <strong>{fmtNum(bolsa.global.level, 2)}</strong>
                    <span className={`change-block ${bolsa.global.changePct >= 0 ? "up" : "down"}`}>{bolsa.global.changePct >= 0 ? "+" : ""}{fmtNum(bolsa.global.changePct, 2)}%</span>
                  </div>
                </div>
                <CandlestickChart bars={bolsa.global.bars || []} height={260} />
                <div className="hero-market-blocks">
                  <div className="market-block green"><span>ALTAS</span><strong>{bolsa.breadth?.up ?? 0}</strong></div>
                  <div className="market-block red"><span>BAIXAS</span><strong>{bolsa.breadth?.down ?? 0}</strong></div>
                  <div className="market-block black"><span>ATIVOS</span><strong>{bolsa.breadth?.total ?? 0}</strong></div>
                </div>
                <div className="hero-market-foot">
                  <span>Base 100 · {fmtDate(bolsa.global.bars?.[0]?.bucket_start)}</span>
                  <Link to="/bolsa" className="text-link light">Abrir dashboard da Bolsa <ArrowUpRight size={14} /></Link>
                </div>
              </div>
            ) : (
              <div className="hero-market hero-market-empty">Aguardando o primeiro snapshot da Bolsa.</div>
            )}
          </div>
        </div>
      </section>

      <div className="container">
        {collector.phase === "no-key" && (
          <div className="notice-strip">
            <RefreshCw size={15} />
            <span>
              A coleta automática de 15 em 15 minutos está agendada, mas aguarda <code>EARTHMC_API_KEY</code> no servidor.
              Enquanto isso, o painel usa os snapshots reais do repositório base (25/10 a 15/11/2026).
            </span>
            <Link to="/metodologia">Entenda os dados →</Link>
          </div>
        )}

        <section className="kpi-grid" aria-label="Indicadores principais">
          <div className="kpi-card kpi-main">
            <span className="kpi-label"><CircleDollarSign size={15} /> Riqueza observada</span>
            <strong>{fmtCompact(p.total + data.metrics.towns.total + data.metrics.nations.total)} <small>gold</small></strong>
            <span className="kpi-sub">{fmtInt(p.total + data.metrics.towns.total + data.metrics.nations.total)} gold · jogadores + cofres de towns/nações</span>
            {change != null && <span className={`delta ${change >= 0 ? "up" : "down"}`}>{change >= 0 ? "+" : ""}{fmtNum(change, 2)}% vs snapshot anterior</span>}
          </div>
          <div className="kpi-card">
            <span className="kpi-label"><Scale size={15} /> Coeficiente de Gini</span>
            <strong>{fmtNum(p.gini, 3)}</strong>
            <span className="kpi-sub">0 = igualdade · 1 = concentração máxima</span>
            <div className="gini-meter"><span style={{ width: `${p.gini * 100}%` }} /></div>
          </div>
          <div className="kpi-card">
            <span className="kpi-label"><Landmark size={15} /> Top 10% detêm</span>
            <strong>{fmtPct(p.top10 * 100)}</strong>
            <span className="kpi-sub">Top 1%: {fmtPct(p.top1 * 100)} · p99: {fmtInt(p.p99)} gold</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label"><Users size={15} /> Jogadores observados</span>
            <strong>{fmtCompact(p.count)}</strong>
            <span className="kpi-sub">{fmtInt(p.count - p.zeros)} com saldo · {fmtPct(p.zeroShare * 100, 0)} zerados</span>
          </div>
        </section>

        <section className="section-block">
          <SectionHead
            kicker="Distribuição"
            title="Quem tem o ouro — e quem não tem"
            description="O saldo virtual é o que aparece em /res, /t e /n. Ouro físico em inventário ou enderchest não entra na conta; por isso a maioria dos jogadores aparece zerada."
            action={<Link to="/metodologia" className="text-link">Como calculamos <ArrowUpRight size={14} /></Link>}
          />
          <div className="chart-grid two">
            <article className="panel">
              <div className="panel-head">
                <div><h3>Curva de Lorenz</h3><span className="panel-note">desigualdade da amostra observada</span></div>
                <span className="metric-chip">Gini {fmtNum(p.gini, 3)}</span>
              </div>
              <LorenzChart lorenz={data.metrics.lorenz || []} gini={p.gini} />
            </article>
            <article className="panel">
              <div className="panel-head">
                <div><h3>Distribuição de saldos</h3><span className="panel-note">jogadores por faixa de riqueza</span></div>
                <span className="metric-chip">n = {fmtCompact(p.count)}</span>
              </div>
              <DistributionChart buckets={data.metrics.distribution || []} />
            </article>
          </div>
        </section>

        <section className="section-block">
          <SectionHead
            kicker="Série histórica"
            title="Ouro observado ao longo do tempo"
            description="Cada ponto é um snapshot real. Não interpolamos datas sem coleta."
          />
          <div className="chart-grid two">
            <article className="panel">
              <div className="panel-head">
                <div><h3>Ouro observado</h3><span className="panel-note">jogadores + cofres institucionais</span></div>
                <span className="metric-chip">{fmtGold(series[series.length - 1]?.totalGold)}</span>
              </div>
              <LineChart data={wealthSeries} color="var(--accent)" format={(v) => fmtCompact(v)} label="Ouro observado ao longo do tempo" />
            </article>
            <article className="panel">
              <div className="panel-head">
                <div><h3>Gini ao longo do tempo</h3><span className="panel-note">pontos = snapshots reais</span></div>
                <span className="metric-chip">{fmtNum(p.gini * 100, 1)}</span>
              </div>
              <LineChart data={giniSeries} color="var(--rust)" format={(v) => `${fmtNum(v, 1)}%`} label="Gini ao longo do tempo" />
            </article>
          </div>
          <div className="series-strip">
            {series.map((x: any) => (
              <div key={x.ts} className="series-point">
                <span>{fmtDate(x.ts)}</span>
                <strong>{fmtCompact(x.totalGold)} gold</strong>
                <small>Gini {fmtNum(x.gini, 3)} · top 10% {fmtPct(x.top10 * 100)}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="section-block">
          <div className="bolsa-teaser">
            <div className="bolsa-teaser-copy">
              <span className="eyebrow light">Bolsa de índices · dados reais</span>
              <h2>Quatro tipos de ativo. Uma leitura de mercado.</h2>
              <p>
                Global, Nações, Towns e Lojas registradas. Os candles são calculados a partir de snapshots e da atividade das lojas opt-in — sem book fictício e sem candles inventados.
              </p>
              <div className="bolsa-teaser-actions">
                <Link to="/bolsa" className="btn btn-light">Abrir dashboard da Bolsa <ArrowUpRight size={16} /></Link>
                <Link to="/metodologia" className="text-link light">Metodologia dos índices</Link>
              </div>
            </div>
            {global && (
              <div className="bolsa-teaser-chart">
                <div className="teaser-chart-head">
                  <div><span className="ticker">ETG</span><strong>{global.name}</strong></div>
                  <div className="teaser-level"><strong>{fmtNum(global.level, 2)}</strong><span className={global.changePct >= 0 ? "up" : "down"}>{global.changePct >= 0 ? "+" : ""}{fmtNum(global.changePct, 2)}%</span></div>
                </div>
                <CandlestickChart bars={global.bars} height={230} />
                <span className="teaser-foot">Base 100 em {fmtDate(global.bars[0]?.bucket_start)} · cobertura macro</span>
              </div>
            )}
          </div>
        </section>

        <section className="section-block">
          <SectionHead kicker="Rankings" title="Os maiores da economia observada" description="Saldos virtuais no snapshot mais recente. Clique em Rankings para as visões derivadas." action={<Link to="/rankings" className="text-link">Todos os rankings <ArrowUpRight size={14} /></Link>} />
          <div className="rankings-grid">
            <RankCard title="Jogadores" items={data.topPlayers} render={(p: any) => <><span className="rank-name">{p.name}</span><span className="rank-value">{fmtInt(p.balance)}</span></>} />
            <RankCard title="Nações" items={data.topNations} render={(n: any) => <><span className="rank-name">{n.name}<small>{fmtInt(n.residents)} residentes</small></span><span className="rank-value">{fmtInt(n.balance)}</span></>} />
            <RankCard title="Towns" items={data.topTowns} render={(t: any) => <><span className="rank-name">{t.name}<small>{t.nation_name || "sem nação"} · {fmtInt(t.residents)} res.</small></span><span className="rank-value">{fmtInt(t.balance)}</span></>} />
          </div>
        </section>

        <section className="section-block methodology-callout">
          <div>
            <span className="eyebrow">Transparência</span>
            <h2>O que estes números não dizem</h2>
            <p>Opt-out, ouro físico fora dos saldos e lojas não conectadas ficam fora da amostra. A Bolsa é um índice sintético em pontos, não uma ação nem recomendação. A página de Metodologia explica cada fórmula e cada limite.</p>
          </div>
          <Link to="/metodologia" className="btn btn-outline">Ler metodologia completa <ArrowUpRight size={15} /></Link>
        </section>
      </div>
    </div>
  );
}

function RankCard({ title, items, render }: { title: string; items: any[]; render: (item: any) => React.ReactNode }) {
  return (
    <article className="panel rank-card">
      <div className="panel-head"><h3>{title}</h3><span className="panel-note">top {items.length}</span></div>
      <ol className="rank-list">
        {items.map((item, i) => (
          <li key={item.name}>
            <span className="rank-num">{String(i + 1).padStart(2, "0")}</span>
            {render(item)}
          </li>
        ))}
      </ol>
    </article>
  );
}
