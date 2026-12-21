import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CircleDollarSign,
  Info,
  LockKeyhole,
  RefreshCw,
  Scale,
  ShieldCheck,
  Store,
  TrendingUp,
  Users
} from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { fmtCompact, fmtDate, fmtInt, fmtNum, fmtPct } from "../format";
import { DEFAULT_OVERLAYS, MarketChart } from "../components/MarketChart";
import { GoldIcon } from "../components/GoldIcon";
import { useAutoRefresh } from "../useAutoRefresh";

const countryFlags = [
  { code: "br", label: "Brasil" },
  { code: "fr", label: "França" },
  { code: "us", label: "Estados Unidos" },
  { code: "de", label: "Alemanha" },
  { code: "jp", label: "Japão" },
  { code: "gb", label: "Reino Unido" },
  { code: "ca", label: "Canadá" },
  { code: "au", label: "Austrália" }
];

const features = [
  {
    icon: TrendingUp,
    title: "Gráficos de terminal",
    text: "Candles OHLC reais, crosshair, zoom, pan, múltiplos timeframes e indicadores técnicos calculados sobre barras observadas."
  },
  {
    icon: CircleDollarSign,
    title: "Indicadores rastreáveis",
    text: "Riqueza observada, Gini, capitalização observada, HHI, CR4, volatilidade e dispersão de preços com fonte e fórmula declaradas."
  },
  {
    icon: Store,
    title: "Bolsa de índices",
    text: "Global (ETG), Nações, Towns e Lojas registradas em índices sintéticos de base 100 com cobertura visível."
  },
  {
    icon: Scale,
    title: "Desigualdade e concentração",
    text: "Curva de Lorenz, faixas de riqueza em escala log, top 1%/10% e concentração de mercado por Nações e Towns."
  },
  {
    icon: Users,
    title: "Watchlist e rankings",
    text: "Acompanhe ativos na watchlist e explore rankings de jogadores, towns e nações derivados dos saldos observados."
  },
  {
    icon: Store,
    title: "Lojas, TP e avaliações",
    text: "Lojas verificadas pela API oficial ou declaradas pela comunidade, com itens, preço unitário, coordenadas, mapa e reputação."
  }
];

const scopes = [
  {
    ticker: "ETG",
    title: "Global",
    text: "Capital dos jogadores, população observada e número de towns em uma leitura macro do servidor."
  },
  {
    ticker: "N-*",
    title: "Nações",
    text: "Cofre institucional, população e território de cada nação rastreada."
  },
  {
    ticker: "T-*",
    title: "Towns",
    text: "Cofre, residentes, território e atividade local de cada town."
  },
  {
    ticker: "S-*",
    title: "Lojas",
    text: "Estoque anunciado, unidades e vendas reais quando houver loja verificada opt-in."
  }
];

const steps = [
  {
    number: "01",
    title: "Coleta oficial",
    text: "Snapshots públicos da API v4 do EarthMC quando há chave configurada; coleta agendada a cada 15 minutos."
  },
  {
    number: "02",
    title: "Agregação por timeframe",
    text: "Observações reais viram buckets 15m/1h/4h/1D/1W. Buckets sem dados não existem e barras de um ponto são sinalizadas."
  },
  {
    number: "03",
    title: "Indicadores testados",
    text: "SMA, EMA, Bollinger, RSI, MACD, volatilidade, HHI e índice de preços têm fórmulas explícitas e mínimo de histórico."
  },
  {
    number: "04",
    title: "Limites honestos",
    text: "Opt-out, ouro físico, lojas não conectadas e preços anunciados vs transações realizadas são separados na interface."
  }
];

export function LandingPage() {
  const { user } = useAuth();
  const [preview, setPreview] = useState<any>(null);
  const [previewError, setPreviewError] = useState(false);
  const dashboardTarget = user ? "/dashboard" : "/login";

  const loadPreview = () => {
    api<any>("/api/public/market-preview")
      .then((res) => { setPreview(res); setPreviewError(false); })
      .catch(() => setPreviewError(true));
  };
  useEffect(() => { loadPreview(); }, []);
  useAutoRefresh(loadPreview);

  const s = preview?.summary;
  const latestBar = preview?.bars?.length ? preview.bars[preview.bars.length - 1] : null;
  const firstBar = preview?.bars?.length ? preview.bars[0] : null;
  const previewChange = latestBar && firstBar && firstBar.open > 0 ? ((latestBar.close / firstBar.open) - 1) * 100 : null;

  return (
    <div className="wise-landing">
      <section className="wise-hero">
        <div className="container wise-hero-grid">
          <div className="wise-hero-copy">
            <span className="wise-kicker"><RefreshCw size={13} /> Observatório econômico · EarthMC</span>
            <h1>A economia do EarthMC,<br /><span className="wise-highlight">clara como o mercado.</span></h1>
            <div className="wise-hero-actions">
              <Link to={dashboardTarget} className="wise-cta-primary">
                Acessar Dashboard <ArrowRight size={16} />
              </Link>
              {!user && <Link to="/register" className="wise-cta-secondary">Criar conta</Link>}
            </div>
            <div className="wise-trust-row">
              <div><span><GoldIcon size={22} /> Ouro observado</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
              <div><span>Jogadores observados</span><strong>{s ? fmtCompact(s.playersObserved) : "—"}</strong></div>
              <div><span>Último snapshot</span><strong>{fmtDate(s?.snapshotDate)}</strong></div>
            </div>
            <div className="wise-flag-strip">
              <div className="wise-flags" aria-label="Comunidades internacionais">
                {countryFlags.map((flag) => (
                  <img key={flag.code} src={`/flags/${flag.code}.png`} alt={flag.label} title={flag.label} className="wise-flag" loading="lazy" />
                ))}
              </div>
              <span>Comunidades internacionais · o mesmo servidor, fusos e mercados diferentes</span>
            </div>
          </div>

          <div className="wise-hero-card">
            <div className="wise-card-head">
              <div>
                <span className="wise-card-kicker">{preview?.asset?.ticker || "ETG"} · {preview?.asset?.name || "Índice Global"}</span>
                <small>{preview ? `${preview.timeframe} · ${preview.range === "intraday" ? "série intradiária real 09–10/10/2026" : fmtDate(preview.summary?.snapshotDate)}` : "carregando série real…"}</small>
              </div>
              <span className="wise-live-badge"><i /> dados reais</span>
            </div>

            <div className="wise-card-quote">
              <div>
                <span>Nível atual</span>
                <strong>{latestBar ? fmtNum(latestBar.close, 2) : "—"}</strong>
              </div>
              {previewChange != null && (
                <span className={`wise-change ${previewChange >= 0 ? "up" : "down"}`}>
                  {previewChange >= 0 ? "+" : ""}{fmtNum(previewChange, 2)}%
                </span>
              )}
            </div>

            <div className="wise-card-chart">
              {previewError ? (
                <div className="wise-chart-empty"><strong>Prévia indisponível</strong><span>Não foi possível carregar a série pública real.</span></div>
              ) : preview?.bars?.length ? (
                <MarketChart bars={preview.bars} overlays={{ ...DEFAULT_OVERLAYS, volume: false }} height={276} compact />
              ) : (
                <div className="wise-chart-empty"><strong>Carregando gráfico real…</strong><span>ETG · candles OHLC observados</span></div>
              )}
            </div>

            <div className="wise-card-footer">
              <span><Info size={12} /> {preview?.bars?.length || 0} barras reais · sem candles sintéticos</span>
              <Link to={dashboardTarget}>Abrir terminal <ArrowUpRight size={13} /></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-stats-band" aria-label="Indicadores reais do último snapshot">
        <div className="container wise-stats-grid">
          <div><span><GoldIcon size={22} /> Riqueza observada</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
          <div><span>Coeficiente de Gini</span><strong>{s ? fmtNum(s.gini, 3) : "—"}</strong></div>
          <div><span>Top 10% detêm</span><strong>{s ? fmtPct(s.top10 * 100) : "—"}</strong></div>
          <div><span>Nações / Towns</span><strong>{s ? `${fmtInt(s.nations)} / ${fmtInt(s.towns)}` : "—"}</strong></div>
        </div>
      </section>

      <section className="wise-section" id="funcionalidades">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">Funcionalidades</span>
              <h2>Tudo para entender a economia do servidor em um só lugar.</h2>
            </div>
          </div>
          <div className="wise-feature-grid">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <article key={f.title} className="wise-feature-card">
                  <div className="wise-feature-icon"><Icon size={19} /></div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="wise-section wise-section-soft" id="indicadores">
        <div className="container">
          <div className="wise-panel-split">
            <div className="wise-panel-copy">
              <span className="wise-section-kicker">Indicadores econômicos</span>
              <h2>Números que explicam o mercado, não apenas números soltos.</h2>
              <ul className="wise-check-list">
                <li><strong>Riqueza e desigualdade:</strong> Gini, curva de Lorenz, percentis e distribuição em faixa log.</li>
                <li><strong>Concentração de mercado:</strong> HHI, CR4 e número efetivo de entidades por Nações e Towns.</li>
                <li><strong>Capitalização observada:</strong> ouro virtual, cofres institucionais e estoque anunciado com bases separadas.</li>
                <li><strong>Risco e preços:</strong> volatilidade realizada, dispersão entre lojas, índice de preços e inflação observada quando há histórico.</li>
              </ul>
              <Link to={dashboardTarget} className="wise-inline-link">Explorar indicadores no terminal <ArrowRight size={15} /></Link>
            </div>
            <div className="wise-metrics-card">
              <div className="wise-metrics-head">
                <span>Snapshot mais recente</span>
                <strong>{fmtDate(s?.snapshotDate)}</strong>
              </div>
              <div className="wise-metrics-rows">
                <div><span>Ouro virtual observado</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
                <div><span>Jogadores observados</span><strong>{s ? fmtCompact(s.playersObserved) : "—"}</strong></div>
                <div><span>Gini dos jogadores</span><strong>{s ? fmtNum(s.gini, 3) : "—"}</strong></div>
                <div><span>Concentração no top 10%</span><strong>{s ? fmtPct(s.top10 * 100) : "—"}</strong></div>
                <div><span>Nações rastreadas</span><strong>{s ? fmtInt(s.nations) : "—"}</strong></div>
                <div><span>Towns rastreadas</span><strong>{s ? fmtInt(s.towns) : "—"}</strong></div>
              </div>
              <p className="wise-metrics-foot">Fonte: API oficial EarthMC v4 · snapshot oficial mais recente. Indicadores sem histórico suficiente aparecem como indisponíveis.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-section" id="bolsa">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">Bolsa de índices</span>
              <h2>Quatro escopos. Um pregão auditável.</h2>
            </div>
          </div>
          <div className="wise-bolsa-grid">
            <div className="wise-scope-list">
              {scopes.map((scope) => (
                <div key={scope.ticker} className="wise-scope-row">
                  <span className="wise-scope-code">{scope.ticker}</span>
                  <div>
                    <strong>{scope.title}</strong>
                    <p>{scope.text}</p>
                  </div>
                  <ArrowUpRight size={15} />
                </div>
              ))}
            </div>
            <div className="wise-bolsa-side">
              <div className="wise-side-card">
                <TrendingUp size={20} />
                <h3>Gráficos de terminal</h3>
                <p>Candlestick OHLC, crosshair, zoom, pan, escala logarítmica e painéis sincronizados para indicadores.</p>
                <div className="wise-side-tags">
                  <span>SMA</span><span>EMA</span><span>Bollinger</span><span>RSI 14</span><span>MACD</span><span>Volume</span>
                </div>
              </div>
              <div className="wise-side-card">
                <ShieldCheck size={20} />
                <h3>Integridade de dados</h3>
                <p>Indicadores com histórico mínimo e motivo explícito quando indisponíveis. Preço anunciado nunca é confundido com transação realizada.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-section wise-section-soft" id="integridade">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">Como funciona</span>
              <h2>Da API oficial até o gráfico, sem atalhos.</h2>
            </div>
          </div>
          <div className="wise-steps-grid">
            {steps.map((step) => (
              <article key={step.number} className="wise-step-card">
                <span>{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <div className="wise-trust-grid">
            <div><LockKeyhole size={17} /><span><strong>Acesso protegido</strong><small>Dashboard autenticado com sessão HttpOnly.</small></span></div>
            <div><BookOpen size={17} /><span><strong>Metodologia aberta</strong><small>Fórmulas e limitações documentadas por indicador.</small></span></div>
            <div><ShieldCheck size={17} /><span><strong>Projeto de fã</strong><small>Sem vínculo com EarthMC, Mojang ou Microsoft.</small></span></div>
          </div>
        </div>
      </section>

      <section className="wise-final-section">
        <div className="container">
          <div className="wise-final-card">
            <div>
              <span className="wise-section-kicker">Pronto para começar</span>
              <h2>Veja os dados.<br />Depois leia o mercado.</h2>
            </div>
            <div className="wise-final-actions">
              <Link to={dashboardTarget} className="wise-cta-primary">
                Acessar Dashboard <ArrowRight size={16} />
              </Link>
              {!user && <Link to="/register" className="wise-cta-secondary">Criar conta</Link>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
