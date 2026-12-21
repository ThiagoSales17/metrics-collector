import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CircleDollarSign,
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
import { fmtCompact, fmtInt, fmtNum, fmtPct } from "../format";
import { DEFAULT_OVERLAYS, MarketChart } from "../components/MarketChart";
import { GoldIcon } from "../components/GoldIcon";
import { useAutoRefresh } from "../useAutoRefresh";
import { useLandingLang } from "../landingLang";
import { LANDING_COPY } from "../landingTranslations";

const countryCodes = ["br", "fr", "us", "de", "jp", "gb", "ca", "au"];
const featureIcons = [TrendingUp, CircleDollarSign, Store, Scale, Users, Store];
const trustIcons = [LockKeyhole, BookOpen, ShieldCheck];

export function LandingPage() {
  const { user } = useAuth();
  const { lang } = useLandingLang();
  const c = LANDING_COPY[lang];
  const [preview, setPreview] = useState<any>(null);
  const [previewError, setPreviewError] = useState(false);
  const dashboardTarget = user ? "/dashboard" : "/login";

  const fmtDateLocal = (iso: string | null | undefined, withTime = false): string => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(lang === "en" ? "en-US" : "pt-BR", {
      day: "2-digit", month: "short", year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {})
    });
  };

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
  const previewAssetName = preview?.asset?.ticker === "ETG" && lang === "en" ? "Global Index" : (preview?.asset?.name || c.cardIndexFallback);

  return (
    <div className="wise-landing">
      <section className="wise-hero">
        <div className="container wise-hero-grid">
          <div className="wise-hero-copy">
            <span className="wise-kicker"><RefreshCw size={13} /> {c.heroKicker}</span>
            <h1>{c.heroLine1}<br /><span className="wise-highlight">{c.heroLine2}</span></h1>
            <div className="wise-hero-actions">
              <Link to={dashboardTarget} className="wise-cta-primary">
                {c.dashboardCta} <ArrowRight size={16} />
              </Link>
              {!user && <Link to="/register" className="wise-cta-secondary">{c.createAccount}</Link>}
            </div>
            <div className="wise-trust-row">
              <div><span><GoldIcon size={22} /> {c.trustGold}</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
              <div><span>{c.trustPlayers}</span><strong>{s ? fmtCompact(s.playersObserved) : "—"}</strong></div>
              <div><span>{c.trustSnapshot}</span><strong>{fmtDateLocal(s?.snapshotDate)}</strong></div>
            </div>
            <div className="wise-flag-strip">
              <div className="wise-flags" aria-label={c.flagsAria}>
                {countryCodes.map((code) => (
                  <img key={code} src={`/flags/${code}.png`} alt={c.flagNames[code] || code} title={c.flagNames[code] || code} className="wise-flag" loading="lazy" />
                ))}
              </div>
              <span>{c.flagsNote}</span>
            </div>
          </div>

          <div className="wise-hero-card">
            <div className="wise-card-head">
              <div>
                <span className="wise-card-kicker">{preview?.asset?.ticker || "ETG"} · {previewAssetName}</span>
                <small>{preview ? `${preview.timeframe} · ${preview.range === "intraday" ? c.cardIntraday : fmtDateLocal(preview.summary?.snapshotDate)}` : c.cardLoading}</small>
              </div>
              <span className="wise-live-badge"><i /> {c.liveBadge}</span>
            </div>

            <div className="wise-card-quote">
              <div>
                <span>{c.currentLevel}</span>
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
                <div className="wise-chart-empty"><strong>{c.previewUnavailable}</strong><span>{c.previewUnavailableSub}</span></div>
              ) : preview?.bars?.length ? (
                <MarketChart bars={preview.bars} overlays={{ ...DEFAULT_OVERLAYS, volume: false }} height={276} compact />
              ) : (
                <div className="wise-chart-empty"><strong>{c.loadingChart}</strong><span>{c.loadingChartSub}</span></div>
              )}
            </div>

            <div className="wise-card-footer">
              <Link to={dashboardTarget}>{c.openTerminal} <ArrowUpRight size={13} /></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-stats-band" aria-label={c.statsAria}>
        <div className="container wise-stats-grid">
          <div><span><GoldIcon size={22} /> {c.statsWealth}</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
          <div><span>{c.statsGini}</span><strong>{s ? fmtNum(s.gini, 3) : "—"}</strong></div>
          <div><span>{c.statsTop10}</span><strong>{s ? fmtPct(s.top10 * 100) : "—"}</strong></div>
          <div><span>{c.statsNationsTowns}</span><strong>{s ? `${fmtInt(s.nations)} / ${fmtInt(s.towns)}` : "—"}</strong></div>
        </div>
      </section>

      <section className="wise-section" id="funcionalidades">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">{c.featuresKicker}</span>
              <h2>{c.featuresTitle}</h2>
            </div>
          </div>
          <div className="wise-feature-grid">
            {c.features.map((f, i) => {
              const Icon = featureIcons[i] || TrendingUp;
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
              <span className="wise-section-kicker">{c.indicatorsKicker}</span>
              <h2>{c.indicatorsTitle}</h2>
              <ul className="wise-check-list">
                {c.indicatorChecks.map((item) => (
                  <li key={item.title}><strong>{item.title}</strong>{item.text}</li>
                ))}
              </ul>
              <Link to={dashboardTarget} className="wise-inline-link">{c.exploreIndicators} <ArrowRight size={15} /></Link>
            </div>
            <div className="wise-metrics-card">
              <div className="wise-metrics-head">
                <span>{c.metricsHead}</span>
                <strong>{fmtDateLocal(s?.snapshotDate)}</strong>
              </div>
              <div className="wise-metrics-rows">
                <div><span>{c.metricsGold}</span><strong>{s ? fmtCompact(s.totalGold) : "—"} <small>gold</small></strong></div>
                <div><span>{c.metricsPlayers}</span><strong>{s ? fmtCompact(s.playersObserved) : "—"}</strong></div>
                <div><span>{c.metricsGini}</span><strong>{s ? fmtNum(s.gini, 3) : "—"}</strong></div>
                <div><span>{c.metricsTop10}</span><strong>{s ? fmtPct(s.top10 * 100) : "—"}</strong></div>
                <div><span>{c.metricsNations}</span><strong>{s ? fmtInt(s.nations) : "—"}</strong></div>
                <div><span>{c.metricsTowns}</span><strong>{s ? fmtInt(s.towns) : "—"}</strong></div>
              </div>
              <p className="wise-metrics-foot">{c.metricsFoot}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-section" id="bolsa">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">{c.bolsaKicker}</span>
              <h2>{c.bolsaTitle}</h2>
            </div>
          </div>
          <div className="wise-bolsa-grid">
            <div className="wise-scope-list">
              {c.scopes.map((scope) => (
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
                <h3>{c.sideTerminalChartsTitle}</h3>
                <p>{c.sideTerminalChartsText}</p>
                <div className="wise-side-tags">
                  <span>SMA</span><span>EMA</span><span>Bollinger</span><span>RSI 14</span><span>MACD</span><span>Volume</span>
                </div>
              </div>
              <div className="wise-side-card">
                <ShieldCheck size={20} />
                <h3>{c.sideIntegrityTitle}</h3>
                <p>{c.sideIntegrityText}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="wise-section wise-section-soft" id="integridade">
        <div className="container">
          <div className="wise-section-head">
            <div>
              <span className="wise-section-kicker">{c.stepsKicker}</span>
              <h2>{c.stepsTitle}</h2>
            </div>
          </div>
          <div className="wise-steps-grid">
            {c.steps.map((step) => (
              <article key={step.title} className="wise-step-card">
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <div className="wise-trust-grid">
            {c.trust.map((item, i) => {
              const Icon = trustIcons[i] || ShieldCheck;
              return (
                <div key={item.title}>
                  <Icon size={17} />
                  <span><strong>{item.title}</strong><small>{item.text}</small></span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="wise-final-section">
        <div className="container">
          <div className="wise-final-card">
            <div>
              <span className="wise-section-kicker">{c.finalKicker}</span>
              <h2>{c.finalLine1}<br />{c.finalLine2}</h2>
            </div>
            <div className="wise-final-actions">
              <Link to={dashboardTarget} className="wise-cta-primary">
                {c.dashboardCta} <ArrowRight size={16} />
              </Link>
              {!user && <Link to="/register" className="wise-cta-secondary">{c.createAccount}</Link>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
