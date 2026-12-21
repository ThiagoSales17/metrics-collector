import { db, nowIso } from "./db";
import { decryptSecret } from "./crypto";
import { ensureShopAsset, refreshShopObservation, slugify } from "./bolsa";
import { recordShopPrices } from "./prices";

export const EARTHMC_API = process.env.EARTHMC_API || "https://api.earthmc.net/v4";
const REQUEST_TIMEOUT = 60_000;

export class EarthMcError extends Error {
  status: number;
  retryAfterSec?: number;
  constructor(message: string, status = 0, retryAfterSec?: number) {
    super(message);
    this.name = "EarthMcError";
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export function serverApiKey(): string | null {
  const k = process.env.EARTHMC_API_KEY?.trim();
  return k || null;
}

export async function apiRequest(
  path: string,
  opts: { method?: string; body?: unknown; apiKey: string; timeoutMs?: number } = { apiKey: "" }
): Promise<any> {
  const { method = "GET", body, apiKey, timeoutMs = REQUEST_TIMEOUT } = opts;
  if (!apiKey) throw new EarthMcError("API key ausente. Crie uma chave no jogo com /api key create.", 401);
  let lastErr: EarthMcError | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(EARTHMC_API + path, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          "User-Agent": "EMC-economytracker/0.1 (fan project)"
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal
      });
      if (res.status === 429 || res.status >= 500) {
        const ra = Number(res.headers.get("retry-after"));
        lastErr = new EarthMcError(`HTTP ${res.status} em ${path}`, res.status, Number.isFinite(ra) && ra > 0 ? ra : undefined);
        const waitMs = lastErr.retryAfterSec ? lastErr.retryAfterSec * 1000 : Math.min(30_000, 1500 * 2 ** attempt);
        await Bun.sleep(waitMs + Math.random() * 400);
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new EarthMcError(`HTTP ${res.status} em ${path}${text ? `: ${text.slice(0, 160)}` : ""}`, res.status);
      }
      return await res.json();
    } catch (err) {
      if (err instanceof EarthMcError) {
        if (err.status === 429 || err.status >= 500) {
          lastErr = err;
          continue;
        }
        throw err;
      }
      lastErr = new EarthMcError(err instanceof Error ? err.message : String(err));
      if (attempt < 4) await Bun.sleep(1200 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new EarthMcError(`Falha ao consultar ${path}`);
}

export async function validatePlayer(name: string, apiKey: string) {
  const data = await apiRequest("/players", {
    method: "POST",
    apiKey,
    body: {
      query: [name],
      template: { name: true, uuid: true, town: true, nation: true, stats: true, status: true }
    }
  });
  const first = Array.isArray(data) ? data[0] : data;
  if (!first?.name || !first?.uuid) throw new EarthMcError("Jogador não encontrado no EarthMC.", 404);
  return first as { name: string; uuid: string; town?: { name?: string }; nation?: { name?: string }; stats?: { balance?: number } };
}

function normalizeShopItemType(raw: unknown): "buying" | "selling" {
  const t = String(raw ?? "").trim().toLowerCase();
  return t === "buying" || t === "buy" ? "buying" : "selling";
}

function flattenShopListings(input: unknown): any[] {
  const out: any[] = [];
  const walk = (x: any) => {
    if (Array.isArray(x)) {
      for (const item of x) walk(item);
      return;
    }
    if (!x || typeof x !== "object") return;
    if (typeof x.item === "string" && (x.price != null || x.type != null)) {
      out.push(x);
      return;
    }
    for (const value of Object.values(x)) walk(value);
  };
  walk(input);
  return out;
}

export async function fetchShopListings(uuid: string, apiKey: string): Promise<any[]> {
  const data = await apiRequest("/shop", { method: "POST", apiKey, body: { query: [uuid] } });
  return flattenShopListings(data);
}

function uniqueShopSlug(playerName: string): string {
  const base = slugify(playerName) || "loja";
  let slug = base;
  let i = 2;
  while (db.query("SELECT 1 FROM shops WHERE slug = ?").get(slug)) slug = `${base}-${i++}`;
  return slug;
}

export type SyncResult = {
  syncedAt: string;
  listings: number;
  shops: number;
  townResolved: number;
};

/**
 * Sincroniza as lojas de uma conexão via /shop + /location.
 * Respeita o cooldown de 1h do endpoint (next_sync_at = +75 min).
 */
export async function syncConnectionShops(connectionId: number, opts: { force?: boolean } = {}): Promise<SyncResult> {
  const conn = db.query("SELECT * FROM connections WHERE id = ?").get(connectionId) as any;
  if (!conn) throw new EarthMcError("Conexão não encontrada.", 404);
  if (conn.status !== "active") throw new EarthMcError("Conexão inativa. Reconecte sua API key.", 401);
  const now = Date.now();
  if (!opts.force && conn.next_sync_at && new Date(conn.next_sync_at).getTime() > now) {
    const wait = Math.ceil((new Date(conn.next_sync_at).getTime() - now) / 1000);
    throw new EarthMcError(`A API oficial limita /shop a 1 vez por hora. Próxima sincronização em ${Math.ceil(wait / 60)} min.`, 429, wait);
  }
  const key = await decryptSecret(conn.key_ciphertext, conn.key_iv);
  const playerUuid = conn.player_uuid;
  if (!playerUuid) throw new EarthMcError("Conexão sem UUID do jogador. Reconecte.", 400);

  let listings: any[] = [];
  try {
    listings = await fetchShopListings(playerUuid, key);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.query("UPDATE connections SET last_error = ?, updated_at = ? WHERE id = ?").run(msg, nowIso(), connectionId);
    if (err instanceof EarthMcError && (err.status === 401 || err.status === 403)) {
      db.query("UPDATE connections SET status = 'needs_rekey', updated_at = ? WHERE id = ?").run(nowIso(), connectionId);
    }
    throw err;
  }

  const syncAt = nowIso();
  const nextAt = new Date(Date.now() + 65 * 60_000).toISOString();

  // Loja canônica do dono: prefere a loja criada no dashboard; senão a já vinculada à conexão.
  // Uma loja por dono/conta: itens do /shop ficam nela, sem localização por placa.
  const dashboardShop = db.query(
    `SELECT id, slug FROM shops
     WHERE owner_user_id = ? AND source = 'manual' AND status = 'published'
     ORDER BY CASE WHEN verification_status = 'verified' THEN 0 ELSE 1 END, id ASC
     LIMIT 1`
  ).get(conn.user_id) as { id: number; slug: string } | null;
  const apiShops = db.query(
    "SELECT id, slug FROM shops WHERE connection_id = ? AND source = 'earthmc_api' ORDER BY id ASC"
  ).all(connectionId) as Array<{ id: number; slug: string }>;
  const canonical = dashboardShop || apiShops[0] || null;
  const extras = apiShops.filter((s) => s.id !== canonical?.id);

  const tx = db.transaction(() => {
    let shopId = canonical?.id ?? 0;
    if (!shopId) {
      const slug = uniqueShopSlug(conn.player_name);
      const res = db.query(
        `INSERT INTO shops (owner_user_id, connection_id, source, display_name, slug, description, status, verification_status, verified_at, last_verified_sync_at, verification_method, town_name, nation_name, x, y, z, world, directory_published, index_opt_in, location_key, created_at, updated_at)
         VALUES (?, ?, 'earthmc_api', ?, ?, '', 'published', 'unverified', NULL, ?, NULL, NULL, NULL, NULL, NULL, NULL, 'minecraft:overworld', 1, 0, ?, ?, ?)`
      ).run(
        conn.user_id, connectionId, conn.player_name, slug,
        syncAt, `player:${playerUuid}`, syncAt, syncAt
      );
      shopId = Number(res.lastInsertRowid);
    } else {
      // Preserva nome, descrição, coordenadas, town/nação, banner/ícone, verificação e visibilidade do dono.
      db.query(
        "UPDATE shops SET connection_id = ?, source = 'earthmc_api', last_verified_sync_at = ?, updated_at = ? WHERE id = ?"
      ).run(connectionId, syncAt, syncAt, shopId);
    }
    // Consolida lojas antigas de placas do mesmo dono nesta loja.
    for (const e of extras) db.query("DELETE FROM shops WHERE id = ?").run(e.id);

    db.query("DELETE FROM shop_items WHERE shop_id = ?").run(shopId);
    for (const l of listings) {
      db.query(
        `INSERT INTO shop_items (shop_id, item, item_name, type, price, amount, stock, is_approximate, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(
        shopId,
        String(l.item || l.item_name || "ITEM"),
        String(l.item_name || l.item || "Item"),
        normalizeShopItemType(l.type),
        Number(l.price) || 0,
        Number(l.amount) || 1,
        Number(l.stock) || 0,
        syncAt
      );
    }
    recordShopPrices(shopId, syncAt);
    const shop = db.query("SELECT index_opt_in FROM shops WHERE id = ?").get(shopId) as any;
    if (shop?.index_opt_in) {
      refreshShopObservation(shopId, syncAt);
      ensureShopAsset(shopId);
    }
    db.query(
      "UPDATE connections SET last_sync_at = ?, next_sync_at = ?, status = 'active', last_error = NULL, updated_at = ? WHERE id = ?"
    ).run(syncAt, nextAt, syncAt, connectionId);
  });
  tx();

  return { syncedAt: syncAt, listings: listings.length, shops: 1, townResolved: 0 };
}

/** Vincula uma API key ao usuário: valida jogador, guarda criptografada e sincroniza lojas. */
export async function connectPlayer(userId: number, playerName: string, apiKey: string) {
  const cleanName = playerName.trim();
  const cleanKey = apiKey.trim();
  if (!cleanName || !cleanKey) throw new EarthMcError("Informe seu nick e a API key.", 400);
  const player = await validatePlayer(cleanName, cleanKey);
  const { encryptSecret } = await import("./crypto");
  const enc = await encryptSecret(cleanKey);
  const now = nowIso();
  const existing = db.query("SELECT id FROM connections WHERE user_id = ? AND player_name = ?").get(userId, player.name) as { id: number } | null;
  let connId: number;
  if (existing) {
    connId = existing.id;
    db.query(
      `UPDATE connections SET player_uuid = ?, key_ciphertext = ?, key_iv = ?, key_last4 = ?, status = 'active', last_error = NULL, next_sync_at = NULL, updated_at = ? WHERE id = ?`
    ).run(player.uuid, enc.ciphertext, enc.iv, cleanKey.slice(-4), now, connId);
  } else {
    const res = db.query(
      `INSERT INTO connections (user_id, player_name, player_uuid, key_ciphertext, key_iv, key_last4, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    ).run(userId, player.name, player.uuid, enc.ciphertext, enc.iv, cleanKey.slice(-4), now, now);
    connId = Number(res.lastInsertRowid);
  }
  let sync: SyncResult | null = null;
  let syncError: string | null = null;
  try {
    sync = await syncConnectionShops(connId, { force: true });
  } catch (err) {
    syncError = err instanceof Error ? err.message : String(err);
  }
  return { connectionId: connId, player: { name: player.name, uuid: player.uuid, town: player.town?.name ?? null, nation: player.nation?.name ?? null }, sync, syncError };
}
