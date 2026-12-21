import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { useAuth } from "../auth";
import { supabase } from "../supabase";
import { ErrorBox } from "../components/ui";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw new Error(signInError.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : signInError.message);
      await refresh();
      navigate("/dashboard", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao entrar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container auth-page">
      <div className="auth-layout">
        <div className="auth-copy">
          <span className="eyebrow"><LockKeyhole size={14} /> Acesso ao observatório</span>
          <h1>Entre para ler<br /><em>a economia de perto.</em></h1>
          <p>O dashboard reúne indicadores macroeconômicos, Bolsa de índices, diretório de lojas e sua área de jogador em um ambiente autenticado.</p>
          <ul className="check-list">
            <li>Indicadores econômicos e séries históricas reais.</li>
            <li>Bolsa com candles OHLC e leitura por escopo.</li>
            <li>Lojas verificadas e não verificadas com TP e avaliações.</li>
            <li>Sua watchlist, conexões e lojas salvas na conta.</li>
          </ul>
        </div>

        <div className="panel auth-card">
          <div className="auth-card-head">
            <span className="eyebrow">Conta EMC-economytracker</span>
            <h2>Entrar</h2>
            <p>Use seu e-mail e senha para acessar o dashboard.</p>
          </div>
          <form onSubmit={submit}>
            <label className="field">
              <span>E-mail</span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" />
            </label>
            <label className="field">
              <span>Senha</span>
              <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha" autoComplete="current-password" />
            </label>
            {error && <ErrorBox message={error} />}
            <button type="submit" className="btn btn-primary full" disabled={busy}>
              {busy ? "Entrando…" : "Entrar"} <ArrowRight size={16} />
            </button>
          </form>
          <div className="auth-links">
            <span>Ainda não tem conta?</span>
            <Link to="/register">Criar conta</Link>
          </div>
          <p className="muted small auth-foot">
            Projeto de fã sem vínculo com EarthMC, Mojang ou Microsoft. Ao entrar, você concorda com o uso responsável dos dados apresentados.
          </p>
        </div>
      </div>
    </div>
  );
}
