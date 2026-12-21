import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

export function AuthPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get("redirect") || "/minha-loja";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api(mode === "login" ? "/api/auth/login" : "/api/auth/register", { method: "POST", json: { email, name, password } });
      await refresh();
      navigate(redirect, { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao entrar"); }
    finally { setBusy(false); }
  }

  return (
    <div className="container page auth-page">
      <div className="auth-layout">
        <div className="auth-copy">
          <span className="eyebrow"><LockKeyhole size={14} /> Conta EconomyTracker</span>
          <h1>Participe da economia,<br /><em>não só assista.</em></h1>
          <p>Crie uma conta para cadastrar lojas, avaliar outras lojas, montar sua watchlist da Bolsa e conectar sua API key do EarthMC com segurança.</p>
          <ul className="check-list">
            <li>Lojas manuais entram como <strong>Não verificadas</strong>.</li>
            <li>A API key é criptografada e nunca volta ao navegador.</li>
            <li>Avaliações são opinião da comunidade, não compra verificada.</li>
          </ul>
        </div>
        <div className="panel auth-card">
          <div className="auth-tabs" role="tablist">
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(null); }}>Entrar</button>
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(null); }}>Criar conta</button>
          </div>
          <form onSubmit={submit}>
            {mode === "register" && (
              <label className="field"><span>Nome</span><input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Como quer ser chamado" autoComplete="nickname" /></label>
            )}
            <label className="field"><span>E-mail</span><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" /></label>
            <label className="field"><span>Senha</span><input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
            {error && <ErrorBox message={error} />}
            <button type="submit" className="btn btn-primary full" disabled={busy}>{busy ? "Aguarde…" : mode === "login" ? "Entrar" : "Criar conta"} <ArrowRight size={16} /></button>
          </form>
          <p className="muted small auth-foot">Ao criar conta você aceita que este é um projeto de fã sem vínculo com EarthMC, Mojang ou Microsoft. <Link to="/metodologia">Privacidade e metodologia</Link>.</p>
        </div>
      </div>
    </div>
  );
}
