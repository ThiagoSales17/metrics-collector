import { useEffect, useMemo, useState } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { api } from "./api";
import { AuthContext, type AuthUser } from "./auth";
import { Layout } from "./components/Layout";
import { DashboardPage } from "./pages/DashboardPage";
import { BolsaPage } from "./pages/BolsaPage";
import { BolsaAssetPage } from "./pages/BolsaAssetPage";
import { LojasPage } from "./pages/LojasPage";
import { LojaDetailPage } from "./pages/LojaDetailPage";
import { ShopEditorPage } from "./pages/ShopEditorPage";
import { MinhaLojaPage } from "./pages/MinhaLojaPage";
import { AuthPage } from "./pages/AuthPage";
import { RankingsPage } from "./pages/RankingsPage";
import { ExploradorPage } from "./pages/ExploradorPage";
import { MercadoPage } from "./pages/MercadoPage";
import { MetodologiaPage } from "./pages/MetodologiaPage";

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const res = await api<{ user: AuthUser | null }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }
  async function logout() {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    setUser(null);
  }
  useEffect(() => { refresh(); }, []);
  const value = useMemo(() => ({ user, loading, refresh, logout }), [user, loading]);

  return (
    <AuthContext.Provider value={value}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/bolsa" element={<BolsaPage />} />
            <Route path="/bolsa/:ticker" element={<BolsaAssetPage />} />
            <Route path="/lojas" element={<LojasPage />} />
            <Route path="/lojas/nova" element={<ShopEditorPage />} />
            <Route path="/lojas/:slug/editar" element={<ShopEditorPage />} />
            <Route path="/lojas/:slug" element={<LojaDetailPage />} />
            <Route path="/mercado" element={<MercadoPage />} />
            <Route path="/rankings" element={<RankingsPage />} />
            <Route path="/explorador" element={<ExploradorPage />} />
            <Route path="/metodologia" element={<MetodologiaPage />} />
            <Route path="/minha-loja" element={<MinhaLojaPage />} />
            <Route path="/entrar" element={<AuthPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

function NotFound() {
  return (
    <div className="container page narrow">
      <div className="panel auth-gate">
        <span className="eyebrow">404</span>
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado ou nunca existiu.</p>
        <Link to="/" className="btn btn-primary">Voltar ao dashboard</Link>
      </div>
    </div>
  );
}
