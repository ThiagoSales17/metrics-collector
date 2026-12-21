import { useState } from "react";
import { Check, ShieldAlert, Star, Copy, CheckCheck, MapPin, ExternalLink, Navigation } from "lucide-react";
import { fmtCoord } from "../format";

export function VerifiedBadge({ status, small = false }: { status: string; small?: boolean }) {
  const verified = status === "verified";
  return (
    <span
      className={`badge ${verified ? "badge-verified" : "badge-unverified"} ${small ? "badge-small" : ""}`}
      title={verified ? "Loja conferida manualmente pela administração do site" : "Loja ainda não conferida pela administração do site"}
    >
      {verified ? <Check size={13} strokeWidth={2.6} aria-hidden="true" /> : <ShieldAlert size={13} aria-hidden="true" />}
      {verified ? "Verificada" : "Não verificada"}
    </span>
  );
}

export function KindBadge({ kind }: { kind: string }) {
  const label: Record<string, string> = { global: "Global", nation: "Nação", town: "Town", shop: "Loja" };
  return <span className={`badge badge-kind kind-${kind}`}>{label[kind] || kind}</span>;
}

export function Stars({ value, size = 15 }: { value: number; size?: number }) {
  return (
    <span className="stars-display" aria-label={`${value.toFixed(1)} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} aria-hidden="true" fill={i <= Math.round(value) ? "currentColor" : "none"} strokeWidth={1.6} />
      ))}
    </span>
  );
}

export function RatingSummary({ rating }: { rating: { n: number; raw: number; bayes: number; dist: number[] } }) {
  if (!rating?.n) return <span className="muted small">Sem avaliações ainda</span>;
  const max = Math.max(1, ...rating.dist);
  return (
    <div className="rating-summary">
      <div className="rating-score">
        <strong>{rating.raw.toFixed(1)}</strong>
        <div>
          <Stars value={rating.raw} size={14} />
          <span className="muted small">{rating.n} avaliação{rating.n === 1 ? "" : "ões"}</span>
        </div>
      </div>
      <div className="rating-bars" aria-hidden="true">
        {[5, 4, 3, 2, 1].map((star) => (
          <div key={star} className="rating-bar-row">
            <span>{star}</span>
            <div className="rating-bar-track"><div style={{ width: `${(rating.dist[star - 1] / max) * 100}%` }} /></div>
            <span>{rating.dist[star - 1]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-input" role="radiogroup" aria-label="Nota de 1 a 5 estrelas" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
          className={n <= shown ? "active" : ""}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
        >
          <Star size={24} fill={n <= shown ? "currentColor" : "none"} strokeWidth={1.6} />
        </button>
      ))}
      <span className="muted small">{value ? `${value} de 5` : "Escolha uma nota"}</span>
    </div>
  );
}

export function CopyCommand({ command, label = "Copiar comando" }: { command: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }
  return (
    <button type="button" className="copy-command" onClick={copy} title="Copiar comando">
      <code>{command}</code>
      <span className="copy-action">{copied ? <CheckCheck size={15} /> : <Copy size={15} />}{copied ? "Copiado" : label}</span>
    </button>
  );
}

export function RoutePanel({ shop }: { shop: { town_name?: string | null; nation_name?: string | null; x?: number | null; y?: number | null; z?: number | null; world?: string; route_note?: string | null; tp?: { primary: string; condition: string; alternative: string | null; alternativeCondition: string | null } | null } }) {
  const hasCoords = shop.x != null && shop.z != null;
  const mapUrl = hasCoords
    ? `https://earthmc.net/map?world=${encodeURIComponent((shop.world || "minecraft:overworld").replace(":", "_"))}&x=${Math.round(shop.x!)}&z=${Math.round(shop.z!)}&zoom=6`
    : null;
  return (
    <section className="route-panel" aria-labelledby="como-chegar-title">
      <div className="route-head">
        <div>
          <span className="eyebrow"><Navigation size={13} /> Como chegar</span>
          <h3 id="como-chegar-title">Teleporte e coordenadas</h3>
        </div>
        {hasCoords && (
          <div className="coords">
            <MapPin size={14} /> X {fmtCoord(shop.x!)} · Y {fmtCoord(shop.y ?? 64)} · Z {fmtCoord(shop.z!)}
          </div>
        )}
      </div>
      {shop.tp ? (
        <div className="route-body">
          <div className="route-command">
            <span className="label">Comando de TP</span>
            <CopyCommand command={shop.tp.primary} />
            <p className="route-condition">{shop.tp.condition} O TP leva ao spawn, não à porta da loja.</p>
          </div>
          {shop.tp.alternative && (
            <div className="route-command alt">
              <span className="label">Alternativa</span>
              <CopyCommand command={shop.tp.alternative} />
              <p className="route-condition">{shop.tp.alternativeCondition}</p>
            </div>
          )}
        </div>
      ) : (
        <p className="route-condition">Sem town/nação identificada para gerar um comando de spawn. Use as coordenadas e o mapa.</p>
      )}
      {shop.route_note && <p className="route-note">{shop.route_note}</p>}
      <div className="route-actions">
        {mapUrl && <a className="btn btn-outline btn-small" href={mapUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Abrir no mapa do EarthMC</a>}
        <span className="muted small">O EarthMC não tem <code>/tp x y z</code>. Use o spawn e caminhe até as coordenadas.</span>
      </div>
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = "Carregando dados…" }: { label?: string }) {
  return <div className="loading-box"><span className="spinner" aria-hidden="true" /> {label}</div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <strong>Não foi possível carregar.</strong>
      <p>{message}</p>
      {onRetry && <button type="button" className="btn btn-outline btn-small" onClick={onRetry}>Tentar novamente</button>}
    </div>
  );
}

export function SectionHead({ kicker, title, description, action }: { kicker?: string; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="section-head">
      <div>
        {kicker && <span className="eyebrow">{kicker}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="section-action">{action}</div>}
    </div>
  );
}
