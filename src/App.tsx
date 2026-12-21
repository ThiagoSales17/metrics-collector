import { useEffect, useMemo, useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from "react-router-dom";
import { api } from "./api";
import { supabase } from "./supabase";
import { AuthContext, useAuth, type AuthUser } from "./auth";
import { PublicLayout } from "./components/PublicLayout";
import { AuthLayout } from "./components/AuthLayout";
import { DashboardLayout } from "./components/DashboardLayout";
import { GuestOnlyRoute, RequireAuth } from "./components/RouteGuards";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { TerminalPage } from "./pages/TerminalPage";
import { MacroPanoramaPage } from "./pages/MacroPanoramaPage";
import { BolsaPage } from "./pages/BolsaPage";
import { LojasPage } from "./pages/LojasPage";
import { LojaDetailPage } from "./pages/LojaDetailPage";
import { ShopEditorPage } from "./pages/ShopEditorPage";
import { MinhaLojaPage } from "./pages/MinhaLojaPage";
import { RankingsPage } from "./pages/RankingsPage";
import { ExploradorPage } from "./pages/ExploradorPage";
import { MercadoPage } from "./pages/MercadoPage";
import { MetodologiaPage } from "./pages/MetodologiaPage";

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { setUser(null); return; }
      const res = await api<{ user: AuthUser | null }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try { await supabase.auth.signOut(); } catch {}
    setUser(null);
  }

  useEffect(() => {
    refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { setUser(null); setLoading(false); }
      else { void refresh(); }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const value = useMemo(() => ({ user, loading, refresh, logout }), [user, loading]);

  return (
    <AuthContext.Provider value={value}>
      <BrowserRouter>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
          </Route>

          <Route path="/entrar" element={<Navigate to="/login" replace />} />

          <Route element={<GuestOnlyRoute />}>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="/dashboard" element={<DashboardLayout />}>
              <Route index element={<TerminalPage />} />
              <Route path="panorama" element={<MacroPanoramaPage />} />
              <Route path="bolsa" element={<BolsaPage />} />
              <Route path="bolsa/:ticker" element={<LegacyBolsaAssetRedirect />} />
              <Route path="lojas" element={<LojasPage />} />
              <Route path="lojas/nova" element={<ShopEditorPage />} />
              <Route path="lojas/:slug" element={<LojaDetailPage />} />
              <Route path="lojas/:slug/editar" element={<ShopEditorPage />} />
              <Route path="mercado" element={<MercadoPage />} />
              <Route path="rankings" element={<RankingsPage />} />
              <Route path="explorador" element={<ExploradorPage />} />
              <Route path="metodologia" element={<MetodologiaPage />} />
              <Route path="minha-loja" element={<MinhaLojaPage />} />
            </Route>
            <Route path="/bolsa" element={<Navigate to="/dashboard/bolsa" replace />} />
            <Route path="/bolsa/:ticker" element={<LegacyBolsaAssetRedirect />} />
            <Route path="/lojas" element={<Navigate to="/dashboard/lojas" replace />} />
            <Route path="/lojas/nova" element={<Navigate to="/dashboard/lojas/nova" replace />} />
            <Route path="/lojas/:slug/editar" element={<LegacyShopEditRedirect />} />
            <Route path="/lojas/:slug" element={<LegacyShopRedirect />} />
            <Route path="/mercado" element={<Navigate to="/dashboard/mercado" replace />} />
            <Route path="/rankings" element={<Navigate to="/dashboard/rankings" replace />} />
            <Route path="/explorador" element={<Navigate to="/dashboard/explorador" replace />} />
            <Route path="/metodologia" element={<Navigate to="/dashboard/metodologia" replace />} />
            <Route path="/minha-loja" element={<Navigate to="/dashboard/minha-loja" replace />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

function LegacyBolsaAssetRedirect() {
  const { ticker } = useParams();
  return <Navigate to={`/dashboard?symbol=${encodeURIComponent(ticker || "ETG")}`} replace />;
}

function LegacyShopRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/dashboard/lojas/${slug || ""}`} replace />;
}

function LegacyShopEditRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/dashboard/lojas/${slug || ""}/editar`} replace />;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="not-found-page">
      <div className="panel auth-gate not-found-card">
        <span className="eyebrow">404</span>
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado ou nunca ter existido.</p>
        <div className="inline-actions">
          <Link to="/" className="btn btn-outline">Ir para a página inicial</Link>
          <Link to={user ? "/dashboard" : "/login"} className="btn btn-primary">
            {user ? "Voltar ao dashboard" : "Acessar Dashboard"}
          </Link>
        </div>
      </div>
    </div>
  );
}
