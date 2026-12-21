import { useEffect, useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Languages } from "lucide-react";
import { useAuth } from "../auth";
import { LandingLangContext, type LandingLang } from "../landingLang";
import { PUBLIC_COPY } from "../landingTranslations";

const LANG_STORAGE_KEY = "emc-landing-lang";

export function PublicLayout() {
  const { user } = useAuth();
  const dashboardTarget = user ? "/dashboard" : "/login";
  const [lang, setLang] = useState<LandingLang>(() => {
    try {
      return window.localStorage.getItem(LANG_STORAGE_KEY) === "en" ? "en" : "pt";
    } catch {
      return "pt";
    }
  });
  const c = PUBLIC_COPY[lang];

  useEffect(() => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {}
    document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  }, [lang]);

  return (
    <LandingLangContext.Provider value={{ lang, setLang }}>
      <div className="landing-shell">
        <header className="landing-header wise-header">
          <div className="container landing-header-inner">
            <Link to="/" className="landing-brand" aria-label={c.brandHomeAria}>
              <span className="brand-mark" aria-hidden="true">EMC</span>
              <span className="brand-text">
                <strong>EMC-economytracker</strong>
                <small>{c.brandSubtitle}</small>
              </span>
            </Link>

            <nav className="wise-nav" aria-label={c.navAria}>
              {c.nav.map((item) => (
                <a key={item.href} href={item.href}>{item.label}</a>
              ))}
            </nav>

            <div className="landing-header-actions">
              <button
                type="button"
                className="wise-lang-btn"
                onClick={() => setLang(lang === "pt" ? "en" : "pt")}
                aria-label={c.langToggleAria}
                title={c.langToggleAria}
              >
                <Languages size={14} />
                <span>{c.langToggleLabel}</span>
              </button>
              {!user && (
                <Link to="/login" className="wise-login-link">{c.login}</Link>
              )}
              <Link to={dashboardTarget} className="wise-header-cta">
                {c.dashboardCta} <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </header>

        <main className="landing-main">
          <Outlet />
        </main>

        <footer className="site-footer landing-footer">
          <div className="container footer-grid">
            <div>
              <div className="footer-brand">
                <span className="brand-mark small" aria-hidden="true">EMC</span>
                <strong>EMC-economytracker</strong>
              </div>
              <p>{c.disclaimer}</p>
            </div>
            <div>
              <h4>{c.dataHeading}</h4>
              <div className="footer-source"><img src="/earthmc-logo.avif" alt="" width={22} height={22} /><span>{c.officialData}</span></div>
              <p>
                {c.snapshotsBefore}<code>earthmc-economia</code>{c.snapshotsMiddle}<code>EARTHMC_API_KEY</code>.
              </p>
              <a href="https://earthmc.net/docs/api" target="_blank" rel="noopener noreferrer">{c.apiDocs} <ArrowUpRight size={13} /></a>
            </div>
            <div>
              <h4>{c.accessHeading}</h4>
              <div className="footer-links">
                <Link to={dashboardTarget}>{c.accessDashboard}</Link>
                {!user && <Link to="/login">{c.loginAccount}</Link>}
                {!user && <Link to="/register">{c.createAccount}</Link>}
              </div>
            </div>
          </div>
          <div className="container footer-bottom">
            <span>{c.footerProject}</span>
            <span className="footer-credit">
              {c.createdBy}{" "}
              <a href="https://thiagosales.vercel.app/" target="_blank" rel="noopener noreferrer">
                Thiwgo <ArrowUpRight size={11} />
              </a>
            </span>
            <span>{c.earthmcData} <a href="https://earthmc.net" target="_blank" rel="noopener noreferrer">earthmc.net</a></span>
          </div>
        </footer>
      </div>
    </LandingLangContext.Provider>
  );
}
