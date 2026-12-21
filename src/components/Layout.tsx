import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Menu, X, LogOut, UserRound, Plus } from "lucide-react";
import { useAuth } from "../auth";

const links = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/bolsa", label: "Bolsa" },
  { to: "/lojas", label: "Lojas" },
  { to: "/mercado", label: "Mercado" },
  { to: "/rankings", label: "Rankings" },
  { to: "/explorador", label: "Explorador" },
  { to: "/metodologia", label: "Metodologia" }
];

export function Layout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    setOpen(false);
    navigate("/");
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand" onClick={() => setOpen(false)}>
            <span className="brand-mark" aria-hidden="true">ET</span>
            <span className="brand-text">
              <strong>EconomyTracker</strong>
              <small>observatório econômico · EarthMC</small>
            </span>
          </Link>

          <nav className={`main-nav ${open ? "is-open" : ""}`} aria-label="Navegação principal">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? "active" : "")}>
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="header-actions">
            {user ? (
              <>
                <Link to="/minha-loja" className="btn btn-ghost btn-small header-user" onClick={() => setOpen(false)}>
                  <UserRound size={15} /> {user.name.split(" ")[0]}
                </Link>
                <button type="button" className="icon-btn" onClick={handleLogout} title="Sair" aria-label="Sair">
                  <LogOut size={17} />
                </button>
              </>
            ) : (
              <Link to="/entrar" className="btn btn-primary btn-small" onClick={() => setOpen(false)}>Entrar</Link>
            )}
            <Link to="/lojas/nova" className="btn btn-outline btn-small header-cta" onClick={() => setOpen(false)}>
              <Plus size={15} /> Cadastrar loja
            </Link>
            <button type="button" className="menu-toggle" aria-label={open ? "Fechar menu" : "Abrir menu"} onClick={() => setOpen(!open)}>
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <main className="site-main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container footer-cta">
          <div>
            <span className="eyebrow light">Mercado aberto</span>
            <h2>Olhe os números.<br /><em>Depois olhe o mercado.</em></h2>
          </div>
          <div className="footer-cta-actions">
            <Link to="/bolsa" className="btn btn-light">Abrir dashboard da Bolsa</Link>
            <Link to="/lojas" className="btn footer-ghost">Explorar lojas</Link>
          </div>
        </div>
        <div className="container footer-grid">
          <div>
            <div className="footer-brand">
              <span className="brand-mark small" aria-hidden="true">ET</span>
              <strong>EconomyTracker</strong>
            </div>
            <p>Ferramenta de fã, sem vínculo com EarthMC, Mojang ou Microsoft. Os índices da Bolsa são sintéticos e não constituem ações, recomendação de investimento ou movimentação de gold.</p>
          </div>
          <div>
            <h4>Dados</h4>
            <div className="footer-source"><img src="/earthmc-logo.avif" alt="" width={22} height={22} /><span>Dados oficiais EarthMC · API v4</span></div>
            <p>Snapshots reais do repositório <code>earthmc-economia</code> + coleta agendada a cada 15 min via API oficial v4 quando há <code>EARTHMC_API_KEY</code>.</p>
            <a href="https://earthmc.net/docs/api" target="_blank" rel="noopener noreferrer">Documentação da API ↗</a>
          </div>
          <div>
            <h4>Navegar</h4>
            <div className="footer-links">
              <Link to="/bolsa">Bolsa de índices</Link>
              <Link to="/lojas">Diretório de lojas</Link>
              <Link to="/metodologia">Metodologia e limites</Link>
            </div>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>EconomyTracker · projeto de fã</span>
          <span>Dados do EarthMC: <a href="https://earthmc.net" target="_blank" rel="noopener noreferrer">earthmc.net</a></span>
        </div>
      </footer>
    </div>
  );
}
