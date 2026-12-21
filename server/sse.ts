import { db, nowIso } from "./db";
import { decryptSecret } from "./crypto";
import { refreshShopObservation } from "./bolsa";
import { EARTHMC_API } from "./earthmc";

const LISTEN = "ShopSoldItem,ShopBoughtItem,ShopOutOfStock,ShopOutOfSpace,ShopOutOfGold";
type StreamState = { ctrl: AbortController; startedAt: number; retry: number };
const streams = new Map<number, StreamState>();
let reconciler: ReturnType<typeof setInterval> | null = null;

function locationKeyFromShop(loc: any): string | null {
  if (!loc) return null;
  const x = Number(loc.x);
  const z = Number(loc.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const world = String(loc.world || "minecraft:overworld");
  return `${world}:${Math.floor(x / 16)}:${Math.floor(z / 16)}`;
}

function handleEvent(connectionId: number, eventName: string, payload: any) {
  const shop = payload?.shop ?? payload ?? {};
  const type = eventName || payload?.event || payload?.type || "ShopEvent";
  if (!type) return;
  const loc = shop.location || {};
  const key = locationKeyFromShop(loc);
  let shopRow: any = null;
  if (key) {
    shopRow = db.query("SELECT * FROM shops WHERE connection_id = ? AND location_key = ?").get(connectionId, key);
  }
  if (!shopRow) {
    shopRow = db.query("SELECT * FROM shops WHERE connection_id = ? ORDER BY updated_at DESC LIMIT 1").get(connectionId);
  }
  if (!shopRow) return;
  const itemKey = shop.item || payload?.item || "UNKNOWN";
  let itemRow: any = null;
  if (shop.item) {
    itemRow = db.query("SELECT * FROM shop_items WHERE shop_id = ? AND item = ? AND type = ? LIMIT 1").get(shopRow.id, shop.item, shop.type || "selling");
  } else if (shop.item_name) {
    itemRow = db.query("SELECT * FROM shop_items WHERE shop_id = ? AND item_name = ? LIMIT 1").get(shopRow.id, shop.item_name);
  }
  const price = Number(shop.price ?? itemRow?.price ?? 0) || 0;
  const amount = Number(shop.amount ?? itemRow?.amount ?? 1) || 1;
  const received = payload?.amount != null ? Number(payload.amount) : Number(shop.received ?? amount);
  const receivedAmount = Number.isFinite(received) && received > 0 ? received : amount;
  const total = price * (receivedAmount / amount);
  const tsSec = Number(payload?.timestamp ?? Math.floor(Date.now() / 1000));
  const ts = new Date((Number.isFinite(tsSec) ? tsSec : Math.floor(Date.now() / 1000)) * 1000).toISOString();
  const buyer = payload?.buyer ?? null;
  const seller = payload?.seller ?? null;
  const stock = shop.stock != null ? Number(shop.stock) : null;
  const dedupe = [type, connectionId, tsSec, itemKey, buyer || seller || "", price, amount, stock].join(":");
  const now = nowIso();
  try {
    db.query(
      `INSERT OR IGNORE INTO activity_events (shop_id, connection_id, event_type, item, item_name, price, amount, received_amount, total, buyer, seller, stock, x, y, z, world, ts, dedupe_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      shopRow.id, connectionId, type, itemKey, itemRow?.item_name || shop.item_name || null, price, amount, receivedAmount, total,
      buyer, seller, stock, loc.x ?? shopRow.x ?? null, loc.y ?? shopRow.y ?? null, loc.z ?? shopRow.z ?? null,
      loc.world || shopRow.world || null, ts, dedupe, now
    );
    if (itemRow && stock != null && Number.isFinite(stock)) {
      db.query("UPDATE shop_items SET stock = ?, updated_at = ? WHERE id = ?").run(Math.max(0, stock), now, itemRow.id);
    }
    const fresh = db.query("SELECT * FROM shops WHERE id = ?").get(shopRow.id) as any;
    if (fresh?.index_opt_in) refreshShopObservation(fresh.id, now);
  } catch (e) {
    console.warn("[sse] falha ao gravar evento:", e instanceof Error ? e.message : e);
  }
}

async function runStream(connectionId: number): Promise<void> {
  const conn = db.query("SELECT * FROM connections WHERE id = ?").get(connectionId) as any;
  if (!conn || conn.status !== "active") return;
  const key = await decryptSecret(conn.key_ciphertext, conn.key_iv);
  const ctrl = new AbortController();
  streams.set(connectionId, { ctrl, startedAt: Date.now(), retry: 0 });
  db.query("UPDATE connections SET sse_status = 'connecting', updated_at = ? WHERE id = ?").run(nowIso(), connectionId);
  try {
    const res = await fetch(`${EARTHMC_API}/events?listen=${encodeURIComponent(LISTEN)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "text/event-stream", "User-Agent": "EMC-economytracker/0.1 (fan project)" },
      signal: ctrl.signal
    });
    if (!res.ok || !res.body) {
      const msg = `SSE HTTP ${res.status}`;
      db.query("UPDATE connections SET sse_status = ?, last_error = ? WHERE id = ?").run(res.status === 401 || res.status === 403 ? "needs_rekey" : "error", msg, connectionId);
      if (res.status === 401 || res.status === 403) {
        db.query("UPDATE connections SET status = 'needs_rekey' WHERE id = ?").run(connectionId);
      }
      return;
    }
    db.query("UPDATE connections SET sse_status = 'connected', updated_at = ? WHERE id = ?").run(nowIso(), connectionId);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        let eventName = "";
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        const raw = dataLines.join("\n");
        let payload: any = null;
        try { payload = JSON.parse(raw); } catch { payload = { raw }; }
        const type = eventName || payload?.event || payload?.type || "";
        if (type) handleEvent(connectionId, type, payload);
      }
    }
  } catch (e: any) {
    if (e?.name !== "AbortError") {
      db.query("UPDATE connections SET sse_status = 'error', last_error = ? WHERE id = ?").run(String(e?.message || e).slice(0, 300), connectionId);
    }
  } finally {
    const st = streams.get(connectionId);
    if (st && st.ctrl === ctrl) {
      streams.delete(connectionId);
      db.query("UPDATE connections SET sse_status = 'disconnected' WHERE id = ? AND status = 'active'").run(connectionId);
    }
  }
}

async function reconcile() {
  const active = db.query("SELECT id, status FROM connections WHERE status = 'active'").all() as Array<{ id: number; status: string }>;
  const activeIds = new Set(active.map((a) => a.id));
  for (const [id, st] of streams.entries()) {
    if (!activeIds.has(id)) {
      st.ctrl.abort();
      streams.delete(id);
    }
  }
  for (const c of active) {
    if (streams.has(c.id)) continue;
    // evita tempestade de reconexão: espaça por conexão
    runStream(c.id).catch((e) => console.warn("[sse] stream:", e instanceof Error ? e.message : e));
    await Bun.sleep(250);
  }
  // marca conexões não ativas
  db.query("UPDATE connections SET sse_status = 'idle' WHERE status != 'active' AND sse_status = 'connected'").run();
}

export function startSseManager(): void {
  if (reconciler) return;
  reconciler = setInterval(() => { reconcile().catch((e) => console.warn("[sse] reconcile:", e)); }, 30_000);
  reconciler.unref?.();
  const boot = setTimeout(() => { reconcile().catch(() => {}); }, 25_000);
  boot.unref?.();
}

export function stopSseManager(): void {
  if (reconciler) clearInterval(reconciler);
  reconciler = null;
  for (const st of streams.values()) st.ctrl.abort();
  streams.clear();
}
