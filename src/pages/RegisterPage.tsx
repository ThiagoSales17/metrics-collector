import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useAuth } from "../auth";
import { supabase } from "../supabase";
import { ErrorBox } from "../components/ui";

export function RegisterPage() {
  const [name, setName] = useState("");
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
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } }
      });
      if (signUpError) throw new Error(signUpError.message);
      if (!data.session) {
        setError(null);
        setError("Conta criada. Confirme seu e-mail ou tente entrar.");
        return;
      }
      await refresh();
      navigate("/dashboard", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar conta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container auth-page">
      <div className="auth-layout">
        <div className="auth-copy">
          <span className="eyebrow"><ShieldCheck size={14} /> Nova conta</span>
          <h1>Participe da economia,<br /><em>não só assista.</em></h1>
          <p>Crie sua conta para acompanhar o dashboard, registrar lojas, avaliar outras lojas, montar sua watchlist e conectar sua API key do EarthMC com segurança.</p>
          <ul className="check-list">
            <li>Lojas manuais entram como <strong>Não verificadas</strong>.</li>
            <li>A API key é criptografada e nunca volta ao navegador.</li>
            <li>Avaliações são opinião da comunidade, não compra verificada.</li>
            <li>Seu dashboard fica protegido por sessão HttpOnly.</li>
          </ul>
        </div>

        <div className="panel auth-card">
          <div className="auth-card-head">
            <span className="eyebrow">Conta EMC-economytracker</span>
            <h2>Criar conta</h2>
            <p>Leva menos de um minuto. Depois você já cai no dashboard.</p>
          </div>
          <form onSubmit={submit}>
            <label className="field">
              <span>Nome</span>
              <input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Como quer ser chamado" autoComplete="nickname" />
            </label>
            <label className="field">
              <span>E-mail</span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" />
            </label>
            <label className="field">
              <span>Senha</span>
              <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" />
            </label>
            {error && <ErrorBox message={error} />}
            <button type="submit" className="btn btn-primary full" disabled={busy}>
              {busy ? "Criando conta…" : "Criar conta"} <ArrowRight size={16} />
            </button>
          </form>
          <div className="auth-links">
            <span>Já tem uma conta?</span>
            <Link to="/login">Entrar</Link>
          </div>
          <p className="muted small auth-foot">
            Ao criar conta você aceita que este é um projeto de fã sem vínculo com EarthMC, Mojang ou Microsoft.
          </p>
        </div>
      </div>
    </div>
  );
}
