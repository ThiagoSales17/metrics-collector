import { db } from "./db";

export type RetentionResult = {
  deletedObservations: number;
  deletedSnapshots: number;
  deletedBars1h: number;
  deletedBars1d: number;
};

type SnapRow = { id: number; collected_at: string; source?: string | null };

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function utcWeekKey(ms: number): string {
  const d = new Date(ms);
  const offset = (d.getUTCDay() + 6) % 7;
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return new Date(midnight - offset * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Snapshots: mantém os 2 mais recentes completos (dados atuais) e o histórico downsampleado:
 * 1/hora nos últimos 7 dias, 1/dia por 180 dias e 1/semana depois. Seed sempre preservado.
 */
export function selectSnapshotsToDelete(snaps: SnapRow[], nowMs: number): number[] {
  const keep = new Set<number>();
  const hourKeep = new Map<string, number>();
  const dayKeep = new Map<string, number>();
  const weekKeep = new Map<string, number>();
  const sorted = snaps.slice().sort((a, b) => Date.parse(a.collected_at) - Date.parse(b.collected_at));
  // Dados atuais: mantém os dois snapshots mais recentes (players/towns brutos e dashboard).
  for (const s of sorted.slice(-2)) keep.add(s.id);
  for (const s of sorted) {
    const t = Date.parse(s.collected_at);
    if (!Number.isFinite(t)) { keep.add(s.id); continue; }
    if (s.source === "seed") { keep.add(s.id); continue; }
    const age = nowMs - t;
    if (age <= 7 * 86_400_000) {
      hourKeep.set(s.collected_at.slice(0, 13), s.id);
    } else if (age <= 180 * 86_400_000) {
      dayKeep.set(utcDayKey(t), s.id);
    } else {
      weekKeep.set(utcWeekKey(t), s.id);
    }
  }
  for (const id of hourKeep.values()) keep.add(id);
  for (const id of dayKeep.values()) keep.add(id);
  for (const id of weekKeep.values()) keep.add(id);
  return sorted.filter((s) => !keep.has(s.id)).map((s) => s.id);
}

/**
 * Retenção de armazenamento:
 * - observações cruas: 24h
 * - snapshots: 2 mais recentes completos -> 1/hora (7d) -> 1/dia (180d) -> 1/semana
 * - nations: 1/hora nas últimas 24h + histórico downsampleado (1/h 7d, 1/d 180d, 1/semana)
 * - barras: 1h por 7d; 1D por 180d; 1W preservadas
 */
export function runRetention(nowMs = Date.now()): RetentionResult {
  const now = new Date(nowMs);
  // Só aplica retenção destrutiva depois que as barras históricas agregadas existirem.
  // (Bootstrap: rodar rebuildAllBars uma vez após o deploy inicial.)
  const dailyBars = Number((db.query("SELECT COUNT(*) AS n FROM market_bars WHERE interval = '1D'").get() as any)?.n || 0);
  if (dailyBars === 0) return { deletedObservations: 0, deletedSnapshots: 0, deletedBars1h: 0, deletedBars1d: 0 };
  const obsCutoff = new Date(nowMs - 24 * 3_600_000).toISOString();
  const delObs = db.query("DELETE FROM market_observations WHERE ts < ?").run(obsCutoff).changes;

  const snaps = db.query("SELECT id, collected_at, source FROM snapshots ORDER BY collected_at ASC").all() as SnapRow[];
  const toDelete = selectSnapshotsToDelete(snaps, nowMs);
  let deletedSnapshots = 0;
  for (let i = 0; i < toDelete.length; i += 50) {
    const chunk = toDelete.slice(i, i + 50);
    const ph = chunk.map(() => "?").join(",");
    deletedSnapshots += db.query(`DELETE FROM snapshots WHERE id IN (${ph})`).run(...chunk).changes;
  }

  // Nations: mantém 1 snapshot por hora nas últimas 24h (+ o mais recente) + snapshots antigos já downsampleados.
  // O ouro bruto recente das nações usa market_observations.gold_balance (5 min), então não precisa das 247 versões completas.
  const recentCut = nowMs - 24 * 3_600_000;
  const recent = snaps.filter((s) => {
    const t = Date.parse(s.collected_at);
    return Number.isFinite(t) && t >= recentCut && !toDelete.includes(s.id);
  });
  if (recent.length > 1) {
    const keepHour = new Map<string, number>();
    for (const s of recent) keepHour.set(s.collected_at.slice(0, 13), s.id); // fica o mais recente de cada hora UTC
    const keepIds = new Set<number>(keepHour.values());
    keepIds.add(recent[recent.length - 1].id); // garante o snapshot mais recente
    const dropIds = recent.filter((s) => !keepIds.has(s.id)).map((s) => s.id);
    for (let i = 0; i < dropIds.length; i += 50) {
      const chunk = dropIds.slice(i, i + 50);
      const ph = chunk.map(() => "?").join(",");
      db.query(`DELETE FROM nations WHERE snapshot_id IN (${ph})`).run(...chunk);
    }
  }

  const bar1hCutoff = new Date(nowMs - 7 * 86_400_000).toISOString();
  const bar1dCutoff = new Date(nowMs - 180 * 86_400_000).toISOString();
  const deletedBars1h = db.query("DELETE FROM market_bars WHERE interval = '1h' AND bucket_start < ?").run(bar1hCutoff).changes;
  const deletedBars1d = db.query("DELETE FROM market_bars WHERE interval = '1D' AND bucket_start < ?").run(bar1dCutoff).changes;

  return { deletedObservations: delObs, deletedSnapshots, deletedBars1h, deletedBars1d };
}
