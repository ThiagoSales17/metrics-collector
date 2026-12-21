import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CircleDollarSign, Scale, Users, Landmark, RefreshCw } from "lucide-react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { api } from "../api";
import { fmtCompact, fmtDate, fmtGold, fmtInt, fmtPct, fmtNum } from "../format";
import { CandlestickChart, DistributionChart, LineChart, LorenzChart } from "../components/charts";
import { ErrorBox, Loading, SectionHead } from "../components/ui";
import { Reveal, ScaleFade, ScrubText } from "../components/motion";
import { useAutoRefresh } from "../useAutoRefresh";

type Overview = any;

export function DashboardPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [bolsa, setBolsa] = useState<any>(null);
  const [intraday, setIntraday] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const heroRef = useRef<HTMLElement>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (!quiet) setError(null);
    try {
      const [ov, bs, etg] = await Promise.all([
        api<Overview>("/api/overview"),
        api<any>("/api/bolsa/overview?scope=all&period=all"),
        api<any>("/api/bolsa/assets/ETG?period=intraday").catch(() => null)
      ]);
      setData(ov); setBolsa(bs); setIntraday(etg);
    } catch (e) { if (!quiet) setError(e instanceof Error ? e.message : "Erro ao carregar"); }
    finally { if (!quiet) setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load(true));

  useGSAP(() => {
    if (!heroRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from(".hero-center > *", { y: 26, opacity: 0, duration: 0.85, stagger: 0.09, ease: "power3.out" });
      gsap.from(".hero-market", { y: 34, opacity: 0, duration: 1, delay: 0.25, ease: "power3.out" });
    }, heroRef);
    return () => ctx.revert();
  }, { scope: heroRef, dependencies: [loading] });

  if (loading) return <div className="container page"><Loading label="Abrindo o observatório…" /></div>;
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!data?.ready) return <div className="container page"><div className="empty-state"><strong>Sem snapshot disponível.</strong><p>Rode a importação dos dados em data/seed ou configure a coleta.</p></div></div>;

  const p = data.metrics.players;
  const collector = data.collector;
  const series = data.series || [];
  const global = bolsa?.global;
  const showChart = intraday || global;
  const showBars = intraday?.bars?.length ? intraday.bars : global?.bars || [];
  const showLevel = intraday?.level ?? global?.level;
  const showChange = intraday?.changePct ?? global?.changePct ?? 0;
  const wealthSeries = series.map((x: any) => ({ ts: x.ts, value: x.totalGold }));
  const giniSeries = series.map((x: any) => ({ ts: x.ts, value: x.gini * 100 }));
  const change = series.length >= 2 ? ((series[series.length - 1].totalGold / series[series.length - 2].totalGold) - 1) * 100 : null;

  const tapeItems = [
    ...(global ? [{ ticker: "ETG", name: "Índice Global", changePct: global.changePct, level: global.level }] : []),
    ...(bolsa?.topGainers || []).map((a: any) => ({ ticker: a.ticker, name: a.name, changePct: a.changePct, level: a.level })),
    ...(bolsa?.topLosers || []).map((a: any) => ({ ticker: a.ticker, name: a.name, changePct: a.changePct, level: a.level }))
  ].filter((x, i, arr) => arr.findIndex((y) => y.ticker === x.ticker) === i).slice(0, 14);

  const scopes = [
    { key: "global", title: "Global", count: bolsa?.counts?.global ?? 0, desc: "O índice ETG combina capital dos jogadores, população observada e número de towns.", tone: "black" },
    { key: "nation", title: "Nações", count: bolsa?.counts?.nation ?? 0, desc: "Cofre institucional, população, território e atividade de lojas opt-in.", tone: "green" },
    { key: "town", title: "Towns", count: bolsa?.counts?.town ?? 0, desc: "A leitura local: cofre, residentes, blocos e lojas registradas.", tone: "white" },
    { key: "shop", title: "Lojas", count: bolsa?.counts?.shop ?? 0, desc: "Lojas registradas opt-in. Verificadas entram com vendas reais; declaradas ficam rotuladas.", tone: "red" }
  ];

  return (
    <div className="dashboard-page">
      <section className="hero-section" ref={heroRef}>
        <div className="container hero-center">
          <h1>A economia do <span className="inline-globe" aria-hidden="true" /> EarthMC<br /><em>em números que importam.</em></h1>
          <p className="hero-lede">
            Riqueza observada, desigualdade, atividade de lojas e uma bolsa de índices com candles OHLC.
            Dados reais, cobertura explícita e nenhum número inventado.
          </p>
          <div className="hero-actions">
            <Link to="/dashboard/bolsa" className="btn btn-primary">Abrir dashboard da Bolsa <ArrowUpRight size={16} /></Link>
            <Link to="/dashboard/lojas" className="btn btn-outline">Explorar lojas</Link>
          </div>
          <div className="hero-meta">
            <span><strong>Snapshot:</strong> {fmtDate(data.snapshot.collectedAt, true)}</span>
            <span><strong>Fonte:</strong> {data.snapshot.source === "seed" ? "snapshots reais importados" : "coleta ao vivo"}</span>
            <span><strong>Coleta:</strong> a cada {collector.intervalMinutes} min {collector.hasKey ? "· ativa" : "· sem API key"}</span>
          </div>
        </div>

        <div className="container hero-board-wrap">
          {showChart ? (
            <div className="hero-market">
              <div className="hero-market-head">
                <div>
                  <span className="ticker">ETG · {intraday?.bars?.length ? "PREGÃO INTRADIÁRIO REAL · 09–10/10" : "BOLSA"}</span>
                  <strong>{showChart.asset?.display_name || global?.name || "Índice Global"}</strong>
                </div>
                <div className="hero-market-level">
                  <strong>{fmtNum(showLevel, 2)}</strong>
                  <span className={`change-block ${showChange >= 0 ? "up" : "down"}`}>{showChange >= 0 ? "+" : ""}{fmtNum(showChange, 2)}%</span>
                </div>
              </div>
              <CandlestickChart bars={showBars} height={320} emptyLabel="Sem observações da Bolsa." />
              <div className="hero-market-blocks">
                <div className="market-block green"><span>ALTAS</span><strong>{bolsa?.breadth?.up ?? 0}</strong></div>
                <div className="market-block red"><span>BAIXAS</span><strong>{bolsa?.breadth?.down ?? 0}</strong></div>
                <div className="market-block black"><span>ATIVOS</span><strong>{bolsa?.breadth?.total ?? 0}</strong></div>
              </div>
              <div className="hero-market-foot">
                <span>{intraday?.bars?.length ? "Série intradiária real · coletas a cada 15–35 min em 09–10/10/2026" : `Base 100 · ${fmtDate(showBars?.[0]?.bucket_start)}`}</span>
                <Link to="/dashboard/bolsa" className="text-link light">Abrir dashboard da Bolsa <ArrowUpRight size={14} /></Link>
              </div>
            </div>
          ) : (
            <div className="hero-market hero-market-empty">Aguardando o primeiro snapshot da Bolsa.</div>
          )}
        </div>
      </section>

      {tapeItems.length > 0 && (
        <div className="ticker-tape" aria-label="Fita de cotações da Bolsa">
          <div className="ticker-tape-track">
            {[0, 1].map((copy) => (
              <div className="ticker-tape-group" key={copy} aria-hidden={copy === 1}>
                {tapeItems.map((a) => (
                  <Link key={`${copy}-${a.ticker}`} to={`/dashboard/bolsa/${a.ticker}`} className="tape-item">
                    <span className="tape-ticker">{a.ticker}</span>
                    <span className="tape-name">{a.name}</span>
                    <span className={`change-block ${a.changePct >= 0 ? "up" : "down"}`}>{a.changePct >= 0 ? "+" : ""}{fmtNum(a.changePct, 2)}%</span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="container">
        {collector.phase === "no-key" && (
          <div className="notice-strip">
            <RefreshCw size={15} />
            <span>
              A coleta automática de 15 em 15 minutos está agendada, mas aguarda <code>EARTHMC_API_KEY</code> no servidor.
              Enquanto isso, o painel usa os snapshots reais do repositório base (25/10 a 15/11/2026) + série intradiária real de 09–10/10.
            </span>
            <Link to="/dashboard/metodologia">Entenda os dados →</Link>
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
            kicker="Retrato econômico"
            title="Cinco blocos, nenhum número decorativo"
            description="Cada bloco usa dados observados. O saldo virtual é o que aparece em /res, /t e /n; ouro físico em inventário ou enderchest não entra na conta."
            action={<Link to="/dashboard/metodologia" className="text-link">Como calculamos <ArrowUpRight size={14} /></Link>}
          />
          <Reveal className="bento-grid">
            <article className="bento-card bento-7 panel">
              <div className="panel-head">
                <div><h3>Curva de Lorenz</h3><span className="panel-note">desigualdade da amostra observada</span></div>
                <span className="metric-chip">Gini {fmtNum(p.gini, 3)}</span>
              </div>
              <LorenzChart lorenz={data.metrics.lorenz || []} gini={p.gini} />
            </article>
            <article className="bento-card bento-5 panel">
              <div className="panel-head">
                <div><h3>Distribuição de saldos</h3><span className="panel-note">jogadores por faixa de riqueza</span></div>
                <span className="metric-chip">n = {fmtCompact(p.count)}</span>
              </div>
              <DistributionChart buckets={data.metrics.distribution || []} />
            </article>
            <article className="bento-card bento-4 panel">
              <div className="panel-head">
                <div><h3>Ouro observado</h3><span className="panel-note">série histórica real</span></div>
                <span className="metric-chip">{fmtGold(series[series.length - 1]?.totalGold)}</span>
              </div>
              <LineChart data={wealthSeries} height={220} color="var(--green)" format={(v) => fmtCompact(v)} label="Ouro observado ao longo do tempo" />
            </article>
            <article className="bento-card bento-4 panel">
              <div className="panel-head">
                <div><h3>Gini ao longo do tempo</h3><span className="panel-note">pontos = snapshots reais</span></div>
                <span className="metric-chip">{fmtNum(p.gini * 100, 1)}</span>
              </div>
              <LineChart data={giniSeries} height={220} color="var(--red)" format={(v) => `${fmtNum(v, 1)}%`} label="Gini ao longo do tempo" />
            </article>
            <ScaleFade className="bento-card bento-4 image-tile">
              <img src="/earthmc-market.avif" alt="Jogadores no mercado do EarthMC" />
              <div className="image-tile-overlay">
                <span className="ticker">MAPA · MERCADO · OURO</span>
                <h3>O que move o ouro é o que acontece no jogo.</h3>
                <Link to="/dashboard/lojas" className="text-link light">Ver lojas registradas <ArrowUpRight size={14} /></Link>
              </div>
            </ScaleFade>
          </Reveal>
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
          <SectionHead
            kicker="Quatro mercados"
            title="Um pregão, quatro leituras"
            description="Passe o mouse ou toque para expandir cada mercado. Todos abrem no dashboard da Bolsa com o escopo correspondente."
          />
          <div className="scope-accordion" role="list">
            {scopes.map((s) => (
              <Link key={s.key} to={`/dashboard/bolsa?scope=${s.key}`} className={`scope-slice tone-${s.tone}`} role="listitem">
                <span className="scope-index">0{scopes.findIndex((x) => x.key === s.key) + 1}</span>
                <div className="scope-slice-body">
                  <h3>{s.title}</h3>
                  <strong>{s.count}</strong>
                  <p>{s.desc}</p>
                  <span className="scope-cta">Abrir no dashboard <ArrowUpRight size={14} /></span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="section-block">
          <div className="bolsa-teaser">
            <div className="bolsa-teaser-copy">
              <span className="eyebrow light">Bolsa de índices · candles OHLC</span>
              <h2>O mercado em<br /><em>velas japonesas.</em></h2>
              <p>
                Global, Nações, Towns e Lojas registradas. Cada candle usa observações reais; volume é a soma das vendas rastreadas. Sem book fictício e sem candles inventados.
              </p>
              <div className="bolsa-teaser-actions">
                <Link to="/dashboard/bolsa" className="btn btn-light">Abrir dashboard da Bolsa <ArrowUpRight size={16} /></Link>
                <Link to="/dashboard/metodologia" className="text-link light">Metodologia dos índices</Link>
              </div>
            </div>
            {global && (
              <div className="bolsa-teaser-chart">
                <div className="teaser-chart-head">
                  <div><span className="ticker">ETG</span><strong>{global.name}</strong></div>
                  <div className="teaser-level"><strong>{fmtNum(global.level, 2)}</strong><span className={global.changePct >= 0 ? "up" : "down"}>{global.changePct >= 0 ? "+" : ""}{fmtNum(global.changePct, 2)}%</span></div>
                </div>
                <CandlestickChart bars={global.bars} height={250} />
                <span className="teaser-foot">Base 100 em {fmtDate(global.bars?.[0]?.bucket_start)} · cobertura macro</span>
              </div>
            )}
          </div>
        </section>

        <section className="section-block">
          <SectionHead kicker="Rankings" title="Os maiores da economia observada" description="Saldos virtuais no snapshot mais recente. Clique em Rankings para as visões derivadas." action={<Link to="/dashboard/rankings" className="text-link">Todos os rankings <ArrowUpRight size={14} /></Link>} />
          <div className="rankings-grid">
            <RankCard title="Jogadores" items={data.topPlayers} render={(p: any) => <><span className="rank-name">{p.name}</span><span className="rank-value">{fmtInt(p.balance)}</span></>} />
            <RankCard title="Nações" items={data.topNations} render={(n: any) => <><span className="rank-name">{n.name}<small>{fmtInt(n.residents)} residentes</small></span><span className="rank-value">{fmtInt(n.balance)}</span></>} />
            <RankCard title="Towns" items={data.topTowns} render={(t: any) => <><span className="rank-name">{t.name}<small>{t.nation_name || "sem nação"} · {fmtInt(t.residents)} res.</small></span><span className="rank-value">{fmtInt(t.balance)}</span></>} />
          </div>
        </section>

        <section className="manifesto-section">
          <div className="manifesto-grid">
            <div className="manifesto-title">
              <span className="eyebrow light">Transparência</span>
              <h2>O que estes números <em>não dizem</em></h2>
              <Link to="/dashboard/metodologia" className="btn btn-light">Ler metodologia completa <ArrowUpRight size={15} /></Link>
            </div>
            <ScrubText
              className="manifesto-text"
              text="Opt-out, ouro físico fora dos saldos virtuais e lojas não conectadas ficam fora da amostra. A Bolsa é uma bolsa de índices sintéticos em pontos, não uma ação nem recomendação. Cada gráfico mostra sua cobertura, sua base e suas datas — e quando não há dado suficiente, ele simplesmente não aparece."
            />
          </div>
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
