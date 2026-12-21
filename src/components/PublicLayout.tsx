import { Link, Outlet } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useAuth } from "../auth";

export function PublicLayout() {
  const { user } = useAuth();
  const dashboardTarget = user ? "/dashboard" : "/login";

  return (
    <div className="landing-shell">
      <header className="landing-header wise-header">
        <div className="container landing-header-inner">
          <Link to="/" className="landing-brand" aria-label="EMC-economytracker — página inicial">
            <span className="brand-mark" aria-hidden="true">EMC</span>
            <span className="brand-text">
              <strong>EMC-economytracker</strong>
              <small>observatório econômico · EarthMC</small>
            </span>
          </Link>

          <nav className="wise-nav" aria-label="Seções da página inicial">
            <a href="#funcionalidades">Funcionalidades</a>
            <a href="#indicadores">Indicadores</a>
            <a href="#bolsa">Bolsa</a>
            <a href="#integridade">Dados</a>
          </nav>

          <div className="landing-header-actions">
            {!user && (
              <Link to="/login" className="wise-login-link">Entrar</Link>
            )}
            <Link to={dashboardTarget} className="wise-header-cta">
              Acessar Dashboard <ArrowRight size={15} />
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
            <p>Ferramenta de fã, sem vínculo com EarthMC, Mojang ou Microsoft. Os índices da Bolsa são sintéticos e não constituem ações, recomendação de investimento ou movimentação de gold.</p>
          </div>
          <div>
            <h4>Dados e método</h4>
            <div className="footer-source"><img src="/earthmc-logo.avif" alt="" width={22} height={22} /><span>Dados oficiais EarthMC · API v4</span></div>
            <p>Snapshots reais do repositório <code>earthmc-economia</code> + coleta agendada a cada 5 min via API oficial v4 quando há <code>EARTHMC_API_KEY</code>.</p>
            <a href="https://earthmc.net/docs/api" target="_blank" rel="noopener noreferrer">Documentação da API <ArrowUpRight size={13} /></a>
          </div>
          <div>
            <h4>Acesso</h4>
            <div className="footer-links">
              <Link to={dashboardTarget}>Acessar Dashboard</Link>
              {!user && <Link to="/login">Entrar na conta</Link>}
              {!user && <Link to="/register">Criar conta</Link>}
            </div>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>EMC-economytracker · projeto de fã</span>
          <span className="footer-credit">
            Criado por{" "}
            <a href="https://thiagosales.vercel.app/" target="_blank" rel="noopener noreferrer">
              Thiwgo <ArrowUpRight size={11} />
            </a>
          </span>
          <span>Dados do EarthMC: <a href="https://earthmc.net" target="_blank" rel="noopener noreferrer">earthmc.net</a></span>
        </div>
      </footer>
    </div>
  );
}
