import { db, insertMany, nowIso, transaction } from "./db";
import { computeSnapshotMetrics } from "./economy";

export type RawSnapshot = {
  coletado_em: string;
  server?: any;
  players?: {
    existentes?: number;
    roster?: number;
    consultados?: number;
    nao_listados?: string[];
    zerados?: string[];
    dados?: any[];
  };
  towns?: any[];
  nations?: any[];
};

function toIsoBr(local: string): string {
  // "2026-10-25 09:29:09" no horário de Brasília (UTC-3)
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(local);
  if (!m) return new Date(local).toISOString();
  return new Date(`${m[1]}T${m[2]}-03:00`).toISOString();
}

export function snapshotExists(collectedAtIso: string): boolean {
  return Boolean(db.query("SELECT 1 FROM snapshots WHERE collected_at = ?").get(collectedAtIso));
}

export function importSnapshot(raw: RawSnapshot, source: string): { id: number; collectedAt: string; inserted: boolean } {
  const collectedAt = toIsoBr(raw.coletado_em);
  const existing = db.query("SELECT id FROM snapshots WHERE collected_at = ?").get(collectedAt) as { id: number } | null;
  if (existing) return { id: existing.id, collectedAt, inserted: false };

  const dados = raw.players?.dados ?? [];
  const zerados = raw.players?.zerados ?? [];
  const seen = new Set<string>();
  const players: Array<{
    name: string;
    uuid: string | null;
    balance: number;
    num_friends: number | null;
    town_name: string | null;
    nation_name: string | null;
  }> = [];

  for (const p of dados) {
    const name = String(p?.name ?? "").trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const st = p?.stats ?? {};
    players.push({
      name,
      uuid: p?.uuid ?? null,
      balance: Number(st.balance ?? 0) || 0,
      num_friends: st.numFriends == null ? null : Number(st.numFriends),
      town_name: p?.town?.name ?? p?.town_name ?? null,
      nation_name: p?.nation?.name ?? p?.nation_name ?? null
    });
  }
  for (const rawName of zerados) {
    const name = String(rawName ?? "").trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    players.push({ name, uuid: null, balance: 0, num_friends: null, town_name: null, nation_name: null });
  }

  const towns = (raw.towns ?? []).map((t: any) => {
    const st = t?.stats ?? {};
    return {
      name: String(t?.name ?? ""),
      uuid: t?.uuid ?? null,
      balance: Number(st.balance ?? 0) || 0,
      residents: Number(st.numResidents ?? 0) || 0,
      town_blocks: Number(st.numTownBlocks ?? 0) || 0,
      max_town_blocks: st.maxTownBlocks == null ? null : Number(st.maxTownBlocks),
      nation_name: t?.nation?.name ?? t?.nation_name ?? null,
      nation_uuid: t?.nation?.uuid ?? t?.nation_uuid ?? null,
      mayor_name: t?.mayor?.name ?? t?.mayor_name ?? null,
      is_public: t?.status?.isPublic == null ? null : t.status.isPublic ? 1 : 0,
      can_outsiders_spawn: t?.status?.canOutsidersSpawn == null ? null : t.status.canOutsidersSpawn ? 1 : 0,
      is_ruined: t?.status?.isRuined ? 1 : 0
    };
  }).filter((t: any) => t.name);

  const nations = (raw.nations ?? []).map((n: any) => {
    const st = n?.stats ?? {};
    return {
      name: String(n?.name ?? ""),
      uuid: n?.uuid ?? null,
      balance: Number(st.balance ?? 0) || 0,
      residents: Number(st.numResidents ?? 0) || 0,
      towns: Number(st.numTowns ?? 0) || 0,
      town_blocks: Number(st.numTownBlocks ?? 0) || 0,
      capital: n?.capital?.name ?? n?.capital_name ?? null,
      king: n?.king?.name ?? n?.king_name ?? null
    };
  }).filter((n: any) => n.name);

  const srv = raw.server ?? {};
  const stats = srv.stats ?? {};
  const metrics = computeSnapshotMetrics(
    players.map((p) => p.balance),
    towns.map((t) => t.balance),
    nations.map((n) => n.balance),
    players.length
  );

  const id = transaction(() => {
    const res = db.query(
      "INSERT INTO snapshots (collected_at, source, server_json, metrics_json, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(collectedAt, source, JSON.stringify(srv), JSON.stringify(metrics), nowIso());
    const snapshotId = Number(res.lastInsertRowid);

    db.query(
      `INSERT INTO server_stats (snapshot_id, version, online, max_players, residents, nomads, towns, nations, town_blocks, raw_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      snapshotId,
      srv.version ?? null,
      Number(stats.numOnlinePlayers ?? 0) || 0,
      Number(stats.maxPlayers ?? 0) || 0,
      Number(stats.numResidents ?? 0) || 0,
      Number(stats.numNomads ?? 0) || 0,
      Number(stats.numTowns ?? 0) || 0,
      Number(stats.numNations ?? 0) || 0,
      Number(stats.numTownBlocks ?? 0) || 0,
      JSON.stringify(srv)
    );

    insertMany(
      "players",
      ["snapshot_id", "name", "uuid", "balance", "num_friends", "town_name", "nation_name"],
      players.map((p) => [snapshotId, p.name, p.uuid, p.balance, p.num_friends, p.town_name, p.nation_name]),
      "",
      250
    );

    insertMany(
      "towns",
      ["snapshot_id", "name", "uuid", "balance", "residents", "town_blocks", "max_town_blocks", "nation_name", "nation_uuid", "mayor_name", "is_public", "can_outsiders_spawn", "is_ruined"],
      towns.map((t) => [
        snapshotId, t.name, t.uuid, t.balance, t.residents, t.town_blocks, t.max_town_blocks,
        t.nation_name, t.nation_uuid, t.mayor_name, t.is_public, t.can_outsiders_spawn, t.is_ruined
      ]),
      "",
      200
    );

    insertMany(
      "nations",
      ["snapshot_id", "name", "uuid", "balance", "residents", "towns", "town_blocks", "capital", "king"],
      nations.map((n) => [snapshotId, n.name, n.uuid, n.balance, n.residents, n.towns, n.town_blocks, n.capital, n.king]),
      "",
      200
    );

    return snapshotId;
  });

  // Retenção: mantém bruto apenas dos 2 snapshots mais recentes; séries usam snapshots/agregados.
  db.query("DELETE FROM players WHERE snapshot_id NOT IN (SELECT id FROM snapshots ORDER BY collected_at DESC LIMIT 2)").run();
  db.query("DELETE FROM towns WHERE snapshot_id NOT IN (SELECT id FROM snapshots ORDER BY collected_at DESC LIMIT 2)").run();

  return { id, collectedAt, inserted: true };
}
