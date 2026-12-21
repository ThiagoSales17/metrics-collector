import { db, getState, setState, nowIso } from "./db";
import { apiRequest, serverApiKey } from "./earthmc";
import { importSnapshot } from "./importSnapshots";
import { updateMacroForSnapshot } from "./bolsa";
import { runRetention } from "./retention";

export type CollectorStatus = {
  running: boolean;
  phase: "idle" | "collecting" | "computing" | "done" | "error" | "no-key";
  message: string;
  hasKey: boolean;
  intervalMinutes: number;
  lastAttempt: string | null;
  lastSuccess: string | null;
  nextRun: string | null;
  lastError: string | null;
  progress: { stage: string; done: number; total: number } | null;
  lastSnapshotAt: string | null;
};

const INTERVAL_MIN = Math.max(1, Number(process.env.COLLECT_INTERVAL_MINUTES || 15));
const REQUEST_BUDGET_PER_MIN = Math.min(175, Math.max(10, Number(process.env.REQUEST_BUDGET_PER_MIN || 75)));
const PAUSE_MS = Math.ceil(60_000 / REQUEST_BUDGET_PER_MIN);
const BATCH = 100;
const COLLECTOR_LOCK_ID = 918_273_645;

let timer: ReturnType<typeof setTimeout> | null = null;
let memoryRunning = false;

export function defaultStatus(): CollectorStatus {
  const latest = db.query("SELECT collected_at FROM snapshots ORDER BY collected_at DESC LIMIT 1").get() as { collected_at: string } | null;
  return {
    running: false,
    phase: "idle",
    message: "Aguardando coleta",
    hasKey: Boolean(serverApiKey()),
    intervalMinutes: INTERVAL_MIN,
    lastAttempt: null,
    lastSuccess: null,
    nextRun: null,
    lastError: null,
    progress: null,
    lastSnapshotAt: latest?.collected_at ?? null
  };
}

export function getCollectorStatus(): CollectorStatus {
  const base = defaultStatus();
  const raw = getState("collector_status");
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<CollectorStatus>;
    return { ...base, ...parsed, hasKey: Boolean(serverApiKey()), intervalMinutes: INTERVAL_MIN };
  } catch {
    return base;
  }
}

function saveStatus(status: CollectorStatus): void {
  setState("collector_status", JSON.stringify(status));
}

function brtTimestamp(d = new Date()): string {
  const shifted = new Date(d.getTime() - 3 * 3600_000);
  return shifted.toISOString().slice(0, 19).replace("T", " ");
}

const sleep = (ms: number) => Bun.sleep(ms);

async function fetchList(path: string, apiKey: string): Promise<Array<{ name: string; uuid: string }>> {
  const data = await apiRequest(path, { apiKey });
  if (!Array.isArray(data)) return [];
  return data.filter((x) => x && x.name);
}

async function fetchDetails(
  path: "/players" | "/towns" | "/nations",
  names: string[],
  template: Record<string, boolean>,
  apiKey: string,
  onProgress: (done: number, total: number) => void
): Promise<any[]> {
  const total = Math.ceil(names.length / BATCH);
  if (!total) return [];
  const results: any[][] = Array.from({ length: total }, () => []);
  let nextIndex = 0;
  let done = 0;
  let nextSlot = 0;
  const reserveDelay = () => {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + PAUSE_MS;
    return at - now;
  };
  const workers = Math.min(6, total);
  const worker = async () => {
    while (true) {
      const i = nextIndex++;
      if (i >= total) return;
      const wait = reserveDelay();
      if (wait > 0) await sleep(wait);
      const batch = names.slice(i * BATCH, (i + 1) * BATCH);
      const res = await apiRequest(path, { method: "POST", apiKey, body: { query: batch, template } });
      if (Array.isArray(res)) results[i] = res;
      done += 1;
      onProgress(done, total);
    }
  };
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results.flat();
}

/**
 * Coleta completa dos dados públicos (players/towns/nations) e importa como snapshot.
 * Respeita o rate limit e salva progresso em sync_state.
 */
export async function runCollection(reason = "agendada"): Promise<CollectorStatus> {
  const current = getCollectorStatus();
  if (memoryRunning) return current;
  const apiKey = serverApiKey();
  if (!apiKey) {
    const status: CollectorStatus = {
      ...current,
      running: false,
      phase: "no-key",
      message: "Configure EARTHMC_API_KEY para puxar dados públicos a cada 15 min. Exibindo snapshots reais já importados.",
      hasKey: false,
      lastAttempt: nowIso(),
      nextRun: new Date(Date.now() + INTERVAL_MIN * 60_000).toISOString(),
      lastError: null
    };
    saveStatus(status);
    return status;
  }

  memoryRunning = true;
  if (!acquireCollectorLock()) {
    memoryRunning = false;
    return getCollectorStatus();
  }
  let status: CollectorStatus = {
    ...current,
    running: true,
    phase: "collecting",
    message: `Coleta ${reason}: preparando…`,
    hasKey: true,
    lastAttempt: nowIso(),
    lastError: null,
    progress: null
  };
  saveStatus(status);

  try {
    const server = await apiRequest("/", { apiKey });
    status.message = "Coleta: listando jogadores, towns e nações…";
    saveStatus(status);
    const [playersList, townsList, nationsList] = await Promise.all([
      fetchList("/players", apiKey),
      fetchList("/towns", apiKey),
      fetchList("/nations", apiKey)
    ]);

    const playerTemplate = { name: true, uuid: true, stats: true, town: true, nation: true, status: true };
    const townTemplate = { name: true, uuid: true, stats: true, nation: true, mayor: true, status: true };
    const nationTemplate = { name: true, uuid: true, stats: true, capital: true, king: true };

    status.message = `Coleta: detalhes de ${playersList.length} jogadores…`;
    saveStatus(status);
    const players = await fetchDetails("/players", playersList.map((p) => p.name), playerTemplate, apiKey, (done, total) => {
      status.progress = { stage: "players", done, total };
      status.message = `Coleta: jogadores ${done}/${total} lotes`;
      saveStatus(status);
    });

    status.message = `Coleta: detalhes de ${townsList.length} towns…`;
    saveStatus(status);
    const towns = await fetchDetails("/towns", townsList.map((t) => t.name), townTemplate, apiKey, (done, total) => {
      status.progress = { stage: "towns", done, total };
      status.message = `Coleta: towns ${done}/${total} lotes`;
      saveStatus(status);
    });

    status.message = `Coleta: detalhes de ${nationsList.length} nações…`;
    saveStatus(status);
    const nations = await fetchDetails("/nations", nationsList.map((n) => n.name), nationTemplate, apiKey, (done, total) => {
      status.progress = { stage: "nations", done, total };
      status.message = `Coleta: nações ${done}/${total} lotes`;
      saveStatus(status);
    });

    status.phase = "computing";
    status.message = "Calculando snapshot e índices…";
    saveStatus(status);

    const raw = {
      coletado_em: brtTimestamp(),
      server,
      players: {
        consultados: playersList.length,
        roster: playersList.length,
        existentes: players.length,
        nao_listados: [],
        zerados: [],
        dados: players
      },
      towns,
      nations
    };
    const result = importSnapshot(raw, "live");
    if (result.inserted) {
      updateMacroForSnapshot(result.id);
      runRetention();
    }
    status = {
      ...status,
      running: false,
      phase: "done",
      message: `Coleta concluída: ${players.length} jogadores, ${towns.length} towns, ${nations.length} nações.`,
      lastSuccess: nowIso(),
      lastSnapshotAt: result.collectedAt,
      nextRun: new Date(Date.now() + INTERVAL_MIN * 60_000).toISOString(),
      progress: null
    };
    saveStatus(status);
    return status;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    status = {
      ...status,
      running: false,
      phase: "error",
      message: "Falha na coleta — mantendo o último snapshot disponível.",
      lastError: msg,
      nextRun: new Date(Date.now() + INTERVAL_MIN * 60_000).toISOString(),
      progress: null
    };
    saveStatus(status);
    console.error("[collector]", msg);
    return status;
  } finally {
    memoryRunning = false;
    releaseCollectorLock();
  }
}

function acquireCollectorLock(): boolean {
  try {
    const row = db.query("SELECT pg_try_advisory_lock(?) AS ok", COLLECTOR_LOCK_ID).get() as { ok?: number | boolean | string } | null;
    return row?.ok === true || row?.ok === "t" || Number(row?.ok) === 1;
  } catch {
    return true;
  }
}

function releaseCollectorLock(): void {
  try {
    db.query("SELECT pg_advisory_unlock(?)", COLLECTOR_LOCK_ID).get();
  } catch {}
}

export function startCollector(): void {
  const interval = INTERVAL_MIN * 60_000;
  const schedule = (delayMs: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(loop, Math.max(30_000, delayMs));
    timer.unref?.();
  };
  const loop = async () => {
    const startedAt = Date.now();
    await runCollection("agendada");
    const status = getCollectorStatus();
    const nextAt = startedAt + interval;
    // cadência fixa a cada 15 min a partir do início da rodada; se a coleta demorar mais, próxima em 30 s
    const nextRun = new Date(Math.max(nextAt, Date.now() + 30_000)).toISOString();
    saveStatus({ ...status, nextRun });
    schedule(new Date(nextRun).getTime() - Date.now());
  };
  // não dispara uma coleta completa imediatamente ao subir; agenda a primeira para daqui a 20s
  const boot = setTimeout(async () => {
    const startedAt = Date.now();
    const status = getCollectorStatus();
    const lastSuccessMs = status.lastSuccess ? Date.parse(status.lastSuccess) : 0;
    const needsInitialRun = status.lastAttempt == null || status.phase === "no-key" || !status.lastSuccess || Date.now() - lastSuccessMs >= interval;
    if (needsInitialRun) {
      if (serverApiKey()) await runCollection("inicial");
      else await runCollection("sem chave");
    }
    const nextAt = startedAt + interval;
    const nextRun = new Date(Math.max(nextAt, Date.now() + 30_000)).toISOString();
    saveStatus({ ...getCollectorStatus(), nextRun });
    schedule(new Date(nextRun).getTime() - Date.now());
  }, 20_000);
  boot.unref?.();
}
