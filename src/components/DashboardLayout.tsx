import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BookOpen,
  CircleDollarSign,
  KeyRound,
  Landmark,
  LogOut,
  MapPin,
  Menu,
  Plus,
  Search,
  Store,
  TrendingUp,
  Users,
  X
} from "lucide-react";
import { useAuth } from "../auth";
import { useLandingLang } from "../landingLang";
import { LangToggle } from "./LangToggle";

const navItems = [
  { to: "/dashboard", labelPt: "Terminal", labelEn: "Terminal", icon: TrendingUp, end: true },
  { to: "/dashboard/panorama", labelPt: "Panorama macro", labelEn: "Macro panorama", icon: CircleDollarSign },
  { to: "/dashboard/bolsa", labelPt: "Bolsa", labelEn: "Exchange", icon: Landmark },
  { to: "/dashboard/lojas", labelPt: "Lojas", labelEn: "Shops", icon: Store },
  { to: "/dashboard/mercado", labelPt: "Mercado", labelEn: "Market", icon: Search },
  { to: "/dashboard/rankings", labelPt: "Rankings", labelEn: "Rankings", icon: Users },
  { to: "/dashboard/explorador", labelPt: "Explorador", labelEn: "Explorer", icon: MapPin },
  { to: "/dashboard/minha-loja", labelPt: "Minha loja", labelEn: "My shop", icon: KeyRound },
  { to: "/dashboard/metodologia", labelPt: "Metodologia", labelEn: "Methodology", icon: BookOpen }
];

export function DashboardLayout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const { lang } = useLandingLang();
  const en = lang === "en";
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    setOpen(false);
    navigate("/login", { replace: true });
  }

  const initial = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase();

  return (
    <div className="tv-shell">
      <aside className={`tv-sidebar ${open ? "is-open" : ""}`} id="dashboard-sidebar" aria-label={en ? "Dashboard navigation" : "Navegação do dashboard"}>
        <div className="tv-sidebar-brand">
          <Link to="/dashboard" className="tv-brand" aria-label="EMC-economytracker — terminal">
            <span className="tv-brand-mark" aria-hidden="true">EMC</span>
            <span className="tv-brand-text">
              <strong>EMC-economytracker</strong>
              <small>EarthMC market terminal</small>
            </span>
          </Link>
          <button type="button" className="tv-sidebar-close" onClick={() => setOpen(false)} aria-label="Fechar menu do dashboard">
            <X size={18} />
          </button>
        </div>

        <div className="tv-sidebar-action">
          <Link to="/dashboard/lojas/nova" className="tv-btn tv-btn-primary tv-btn-block">
            <Plus size={14} /> {en ? "Register shop" : "Cadastrar loja"}
          </Link>
        </div>

        <nav className="tv-nav" aria-label="Módulos do dashboard">
          <span className="tv-nav-label">{en ? "Workspace" : "Workspace"}</span>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setOpen(false)}
                className={({ isActive }) => `tv-nav-item ${isActive ? "active" : ""}`}
              >
                <Icon size={15} />
                <span>{en ? item.labelEn : item.labelPt}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="tv-sidebar-foot">
          <div className="tv-user">
            <span className="tv-avatar" aria-hidden="true">{initial}</span>
            <span>
              <strong>{user?.name}</strong>
              <small>{user?.email}</small>
            </span>
          </div>
          <LangToggle className="tv-lang-btn" />
          <button type="button" className="tv-logout" onClick={handleLogout}>
            <LogOut size={14} /> {en ? "Sign out" : "Sair"}
          </button>
        </div>
      </aside>

      {open && <button type="button" className="tv-overlay" aria-label={en ? "Close menu" : "Fechar menu"} onClick={() => setOpen(false)} />}

      <div className="tv-main">
        <button type="button" className="tv-menu-btn tv-menu-floating" onClick={() => setOpen(true)} aria-label={en ? "Open dashboard menu" : "Abrir menu do dashboard"} aria-controls="dashboard-sidebar" aria-expanded={open}>
          <Menu size={19} />
        </button>

        <main className="tv-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
