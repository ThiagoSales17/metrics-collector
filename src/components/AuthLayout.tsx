import { Link, Outlet } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export function AuthLayout() {
  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <div className="container auth-topbar-inner">
          <Link to="/" className="brand auth-brand" aria-label="EconomyTracker — página inicial">
            <span className="brand-mark" aria-hidden="true">ET</span>
            <span className="brand-text">
              <strong>EconomyTracker</strong>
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
