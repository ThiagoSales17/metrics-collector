import { Link, Outlet } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export function AuthLayout() {
  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <div className="container auth-topbar-inner">
          <Link to="/" className="brand auth-brand" aria-label="EMC-economytracker — página inicial">
            <span className="brand-mark" aria-hidden="true">EMC</span>
            <span className="brand-text">
              <strong>EMC-economytracker</strong>
              <small>observatório econômico · EarthMC</small>
            </span>
          </Link>
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={15} /> Voltar ao site
          </Link>
        </div>
      </header>
      <main className="auth-main">
        <Outlet />
      </main>
    </div>
  );
}
