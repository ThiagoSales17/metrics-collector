import { db, nowIso, transaction } from "./db";
import { ensureShopAsset, refreshShopObservation, slugify } from "./bolsa";

const BAYES_M = 8;

export function uniqueSlug(base: string): string {
  const s = slugify(base) || "loja";
  let slug = s;
  let i = 2;
  while (db.query("SELECT 1 FROM shops WHERE slug = ?").get(slug)) slug = `${s}-${i++}`;
  return slug;
}

export function tpForShop(shop: { town_name?: string | null; nation_name?: string | null }) {
  const town = (shop.town_name || "").trim();
  const nation = (shop.nation_name || "").trim();
  if (town) {
    return {
      primary: `/t spawn ${town}`,
      condition: "Teleporta ao spawn da town (não à porta da loja). Requer que a town permita spawn público/outsider ou que você tenha acesso.",
      alternative: nation ? `/n spawn ${nation}` : null,
      alternativeCondition: nation ? "Se sua nação for aliada ou for a sua nação, você pode ir à capital e seguir pelo mapa." : null
    };
  }
  if (nation) {
    return {
      primary: `/n spawn ${nation}`,
      condition: "Teleporta à capital da nação (não à loja). Disponível para membros/aliados da nação.",
      alternative: null,
      alternativeCondition: null
    };
  }
  return null;
}

export function ratingAggregate(shopId: number) {
  const rows = db.query("SELECT rating, COUNT(*) AS n FROM shop_reviews WHERE shop_id = ? AND status = 'published' GROUP BY rating").all(shopId) as Array<{ rating: number; n: number }>;
  const global = db.query("SELECT AVG(rating) AS avg, COUNT(*) AS n FROM shop_reviews WHERE status = 'published'").get() as { avg: number | null; n: number };
  const C = global?.n && global.n >= 20 && global.avg != null ? global.avg : 3.8;
  let n = 0;
  let sum = 0;
  const dist = [0, 0, 0, 0, 0];
  for (const r of rows) {
    n += r.n;
    sum += r.rating * r.n;
    dist[r.rating - 1] = r.n;
  }
  const raw = n ? sum / n : 0;
  const bayes = (sum + C * BAYES_M) / (n + BAYES_M);
  return { n, raw: Math.round(raw * 100) / 100, bayes: Math.round(bayes * 1000) / 1000, C: Math.round(C * 100) / 100, m: BAYES_M, dist };
}

function itemsForShop(shopId: number) {
  return db.query(
    "SELECT id, item, item_name, type, price, amount, stock, is_approximate, updated_at, x, y, z, world, town_name, nation_name, location_key FROM shop_items WHERE shop_id = ? ORDER BY type DESC, item_name COLLATE NOCASE"
  ).all(shopId) as any[];
}

function decorateShop(row: any, viewerId?: number | null) {
  const items = itemsForShop(row.id);
  const locationsMap = new Map<string, { key: string; x: any; y: any; z: any; world: string; town_name: string | null; nation_name: string | null; items: number }>();
  for (const it of items) {
    const hasCoords = it.x != null && it.z != null;
    const world = it.world || row.world || "minecraft:overworld";
    const key = it.location_key || (hasCoords ? `${world}:${Math.floor(Number(it.x) / 16)}:${Math.floor(Number(it.z) / 16)}` : `shop:${row.id}`);
    let loc = locationsMap.get(key);
    if (!loc) {
      loc = {
        key,
        x: hasCoords ? it.x : row.x,
        y: it.y != null ? it.y : row.y,
        z: hasCoords ? it.z : row.z,
        world,
        town_name: it.town_name || row.town_name || null,
        nation_name: it.nation_name || row.nation_name || null,
        items: 0
      };
      locationsMap.set(key, loc);
    }
    loc.items += 1;
  }
  const locations = [...locationsMap.values()].sort((a, b) => b.items - a.items);
  const rating = ratingAggregate(row.id);
  const isOwner = Boolean(viewerId && row.owner_user_id === viewerId);
  const owner = row.owner_user_id ? db.query("SELECT name FROM users WHERE id = ?").get(row.owner_user_id) as { name: string } | null : null;
  return {
    ...row,
    owner_name: owner?.name ?? null,
    directory_published: Boolean(row.directory_published),
    index_opt_in: Boolean(row.index_opt_in),
    items,
    itemCount: items.length,
    topItems: items.slice(0, 4),
    locations,
    locationCount: locations.length,
    rating,
    tp: tpForShop(row),
    verified_by_name: row.verified_by_user_id
      ? ((db.query("SELECT name FROM users WHERE id = ?").get(row.verified_by_user_id) as { name?: string } | null)?.name ?? null)
      : null,
    isOwner,
    asset: db.query("SELECT ticker, slug, status FROM market_assets WHERE kind = 'shop' AND shop_id = ?").get(row.id) ?? null
  };
}

export function listPublicShops(params: URLSearchParams, viewerId?: number | null) {
  const q = (params.get("q") || "").trim();
  const verification = params.get("verification") || "all";
  const sort = params.get("sort") || "verified";
  const page = Math.max(1, Number(params.get("page") || 1));
  const perPage = Math.min(50, Math.max(1, Number(params.get("perPage") || 12)));
  const where: string[] = ["s.status = 'published'", "s.directory_published = 1"];
  const args: any[] = [];
  if (verification === "verified") where.push("s.verification_status = 'verified'");
  if (verification === "unverified") where.push("s.verification_status = 'unverified'");
  if (q) {
    where.push(`(s.display_name LIKE ? OR s.town_name LIKE ? OR s.nation_name LIKE ? OR s.description LIKE ? OR EXISTS (SELECT 1 FROM shop_items i WHERE i.shop_id = s.id AND (i.item_name LIKE ? OR i.item LIKE ?)))`);
    const like = `%${q}%`;
    args.push(like, like, like, like, like, like);
  }
  const all = db.query(`SELECT s.* FROM shops s WHERE ${where.join(" AND ")}`).all(...args) as any[];
  const decorated = all.map((r) => {
    const d = decorateShop(r, viewerId);
    return d;
  });
  decorated.sort((a, b) => {
    if (sort === "rating") return b.rating.bayes - a.rating.bayes || b.rating.n - a.rating.n;
    if (sort === "recent") return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    if (sort === "name") return a.display_name.localeCompare(b.display_name, "pt-BR");
    // verified: verificadas primeiro, depois bayesiana e atualização
    if (a.verification_status !== b.verification_status) return a.verification_status === "verified" ? -1 : 1;
    return b.rating.bayes - a.rating.bayes || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
  const total = decorated.length;
  const items = decorated.slice((page - 1) * perPage, page * perPage);
  return { total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)), items };
}

export function getPublicShop(slug: string, viewerId?: number | null) {
  const row = db.query("SELECT * FROM shops WHERE slug = ? AND status = 'published' AND directory_published = 1").get(slug) as any;
  if (!row) return null;
  const shop = decorateShop(row, viewerId);
  const reviews = db.query(
    `SELECT r.id, r.rating, r.body, r.tags_json, r.created_at, r.updated_at, u.name AS reviewer_name, r.user_id,
            rr.body AS response_body, rr.created_at AS response_created_at
     FROM shop_reviews r JOIN users u ON u.id = r.user_id
     LEFT JOIN review_responses rr ON rr.review_id = r.id
     WHERE r.shop_id = ? AND r.status = 'published'
     ORDER BY r.created_at DESC`
  ).all(row.id) as any[];
  const viewerReview = viewerId ? reviews.find((r) => r.user_id === viewerId) ?? null : null;
  return {
    ...shop,
    reviews: reviews.map((r) => ({ ...r, tags: JSON.parse(r.tags_json || "[]"), canEdit: viewerId === r.user_id, isOwnerReview: viewerId === row.owner_user_id })),
    viewerReview
  };
}

export function getOwnedShops(userId: number) {
  const rows = db.query("SELECT * FROM shops WHERE owner_user_id = ? AND status != 'removed' ORDER BY updated_at DESC").all(userId) as any[];
  return rows.map((r) => {
    const base = decorateShop(r, userId);
    const conn = r.connection_id
      ? db.query("SELECT id, player_name, status, last_sync_at, next_sync_at, last_error, key_last4 FROM connections WHERE id = ?").get(r.connection_id)
      : null;
    return { ...base, connection: conn };
  });
}

export type ShopItemInput = {
  item?: string;
  item_name?: string;
  type?: string;
  price?: number | string;
  amount?: number | string;
  stock?: number | string;
};

/** Itens aproximados de lojas manuais/não verificadas (lojas da API têm itens sincronizados do /shop). */
function normalizeItems(items: ShopItemInput[] | undefined) {
  if (!Array.isArray(items)) return [];
  const out: Array<{ item: string; item_name: string; type: string; price: number; amount: number; stock: number }> = [];
  for (const it of items.slice(0, 100)) {
    const name = String(it.item_name || it.item || "").trim().slice(0, 80);
    if (!name) continue;
    const price = Number(it.price);
    const amount = Number(it.amount);
    const stock = Number(it.stock);
    if (!Number.isFinite(price) || price < 0) continue;
    out.push({
      item: String(it.item || slugify(name).toUpperCase().replace(/-/g, "_")).slice(0, 80),
      item_name: name,
      type: it.type === "buying" ? "buying" : "selling",
      price,
      amount: Number.isFinite(amount) && amount > 0 ? amount : 1,
      stock: Number.isFinite(stock) && stock >= 0 ? stock : 0
    });
  }
  return out;
}

function cleanImageUrl(input: any): string | null {
  if (input === undefined || input === null) return null;
  const raw = String(input).trim().slice(0, 600);
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw) && !raw.startsWith("/")) {
    throw new Error("Banner e ícone devem ser uma URL http(s) ou um caminho iniciado por /.");
  }
  return raw;
}

export function createManualShop(userId: number, input: any) {
  const displayName = String(input.display_name || "").trim().slice(0, 80);
  if (displayName.length < 3) throw new Error("Informe um nome para a loja (mínimo 3 caracteres).");
  if (input.index_opt_in) throw new Error("A participação na Bolsa é liberada após a verificação manual da loja pela administração do site.");
  const items = normalizeItems(input.items);
  const x = input.x === "" || input.x == null ? null : Number(input.x);
  const y = input.y === "" || input.y == null ? null : Number(input.y);
  const z = input.z === "" || input.z == null ? null : Number(input.z);
  if (x != null && !Number.isFinite(x)) throw new Error("Coordenada X inválida.");
  if (z != null && !Number.isFinite(z)) throw new Error("Coordenada Z inválida.");
  const town = input.town_name ? String(input.town_name).trim().slice(0, 60) : null;
  const nation = input.nation_name ? String(input.nation_name).trim().slice(0, 60) : null;
  if (!town && (x == null || z == null)) throw new Error("Informe a town ou as coordenadas X/Z para o comando de TP e o mapa.");
  const bannerUrl = cleanImageUrl(input.banner_url);
  const iconUrl = cleanImageUrl(input.icon_url);
  const now = nowIso();
  const slug = uniqueSlug(displayName);
  const id = transaction(() => {
    const res = db.query(
      `INSERT INTO shops (owner_user_id, source, display_name, slug, description, status, verification_status, town_name, nation_name, x, y, z, world, route_note, directory_published, index_opt_in, index_opt_in_at, contact, banner_url, icon_url, location_key, created_at, updated_at)
       VALUES (?, 'manual', ?, ?, ?, 'published', 'unverified', ?, ?, ?, ?, ?, 'minecraft:overworld', ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId, displayName, slug, String(input.description || "").trim().slice(0, 1000),
      town, nation, x, y, z, String(input.route_note || "").trim().slice(0, 400) || null,
      input.directory_published === false ? 0 : 1,
      String(input.contact || "").trim().slice(0, 120) || null,
      bannerUrl, iconUrl,
      x != null && z != null ? `manual:${Math.floor(x / 16)}:${Math.floor(z / 16)}` : null,
      now, now
    );
    const shopId = Number(res.lastInsertRowid);
    for (const it of items) {
      db.query("INSERT INTO shop_items (shop_id, item, item_name, type, price, amount, stock, is_approximate, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)")
        .run(shopId, it.item, it.item_name, it.type, it.price, it.amount, it.stock, now);
    }
    return shopId;
  });
  return getPublicShopById(id, userId);
}

export function getPublicShopById(id: number, viewerId?: number | null) {
  const row = db.query("SELECT * FROM shops WHERE id = ?").get(id) as any;
  if (!row) return null;
  return decorateShop(row, viewerId);
}

export function updateShop(shopId: number, userId: number, input: any) {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop) throw new Error("Loja não encontrada.");
  if (shop.owner_user_id !== userId) throw new Error("Você não tem permissão para editar esta loja.");
  if (shop.status === "removed") throw new Error("Loja removida.");
  const now = nowIso();
  const displayName = input.display_name != null ? String(input.display_name).trim().slice(0, 80) : shop.display_name;
  if (displayName.length < 3) throw new Error("Nome da loja muito curto.");
  const x = input.x !== undefined ? (input.x === "" || input.x == null ? null : Number(input.x)) : shop.x;
  const y = input.y !== undefined ? (input.y === "" || input.y == null ? null : Number(input.y)) : shop.y;
  const z = input.z !== undefined ? (input.z === "" || input.z == null ? null : Number(input.z)) : shop.z;
  if ((x != null && !Number.isFinite(x)) || (z != null && !Number.isFinite(z))) throw new Error("Coordenadas inválidas.");
  const directoryPublished = input.directory_published !== undefined ? (input.directory_published ? 1 : 0) : shop.directory_published;
  const indexOptIn = input.index_opt_in !== undefined ? (input.index_opt_in ? 1 : 0) : shop.index_opt_in;
  const bannerUrl = input.banner_url !== undefined ? cleanImageUrl(input.banner_url) : shop.banner_url;
  const iconUrl = input.icon_url !== undefined ? cleanImageUrl(input.icon_url) : shop.icon_url;
  const items = input.items !== undefined ? normalizeItems(input.items) : null;
  if (shop.source === "earthmc_api" && items) {
    throw new Error("Os itens de uma loja sincronizada pela API oficial não podem ser editados manualmente.");
  }
  if (indexOptIn && shop.verification_status !== "verified") {
    throw new Error("Participação na Bolsa exige loja verificada pela administração do site.");
  }
  if (indexOptIn) {
    const finalItems = items ?? (db.query("SELECT * FROM shop_items WHERE shop_id = ?").all(shopId) as any[]);
    if (!finalItems.length) throw new Error("Para participar da Bolsa, a loja precisa ter pelo menos um item cadastrado ou sincronizado.");
  }
  transaction(() => {
    db.query(
      `UPDATE shops SET display_name = ?, description = ?, town_name = ?, nation_name = ?, x = ?, y = ?, z = ?, route_note = ?, contact = ?,
         banner_url = ?, icon_url = ?,
         directory_published = ?, index_opt_in = ?, index_opt_in_at = CASE WHEN ? = 1 AND index_opt_in = 0 THEN ? ELSE index_opt_in_at END,
         updated_at = ? WHERE id = ?`
    ).run(
      displayName,
      input.description !== undefined ? String(input.description).trim().slice(0, 1000) : shop.description,
      input.town_name !== undefined ? (String(input.town_name).trim().slice(0, 60) || null) : shop.town_name,
      input.nation_name !== undefined ? (String(input.nation_name).trim().slice(0, 60) || null) : shop.nation_name,
      x, y, z,
      input.route_note !== undefined ? (String(input.route_note).trim().slice(0, 400) || null) : shop.route_note,
      input.contact !== undefined ? (String(input.contact).trim().slice(0, 120) || null) : shop.contact,
      bannerUrl, iconUrl,
      directoryPublished, indexOptIn, indexOptIn, now, now, shopId
    );
    if (items) {
      db.query("DELETE FROM shop_items WHERE shop_id = ?").run(shopId);
      for (const it of items) {
        db.query("INSERT INTO shop_items (shop_id, item, item_name, type, price, amount, stock, is_approximate, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)")
          .run(shopId, it.item, it.item_name, it.type, it.price, it.amount, it.stock, now);
      }
    }
  });
  if (indexOptIn) {
    ensureShopAsset(shopId);
    refreshShopObservation(shopId, now);
  } else {
    ensureShopAsset(shopId);
  }
  return getOwnedShops(userId).find((s: any) => s.id === shopId) ?? null;
}

export function setShopVerification(shopId: number, adminUserId: number, verified: boolean, note?: string) {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop) throw new Error("Loja não encontrada.");
  const now = nowIso();
  db.query(
    `UPDATE shops SET verification_status = ?, verified_at = ?, verified_by_user_id = ?, verification_method = ?, verification_note = ?, updated_at = ? WHERE id = ?`
  ).run(
    verified ? "verified" : "unverified",
    verified ? now : null,
    verified ? adminUserId : null,
    verified ? "admin_manual" : null,
    verified ? (String(note || "").trim().slice(0, 300) || null) : null,
    now,
    shopId
  );
  return getPublicShopById(shopId, adminUserId);
}

export function setShopVisibility(shopId: number, userId: number, input: { directory_published?: boolean; index_opt_in?: boolean }) {
  return updateShop(shopId, userId, input);
}

export function upsertReview(shopId: number, userId: number, input: { rating: number; body?: string; tags?: string[] }) {
  const shop = db.query("SELECT * FROM shops WHERE id = ? AND status = 'published'").get(shopId) as any;
  if (!shop) throw new Error("Loja não encontrada.");
  if (shop.owner_user_id === userId) throw new Error("Você não pode avaliar a própria loja.");
  const rating = Math.round(Number(input.rating));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Nota deve ser de 1 a 5 estrelas.");
  const body = String(input.body || "").trim().slice(0, 500);
  const allowedTags = ["achei o que procurava", "estoque em dia", "preço justo", "fácil de chegar", "atendimento bom"];
  const tags = (Array.isArray(input.tags) ? input.tags : []).filter((t) => allowedTags.includes(t)).slice(0, 5);
  const now = nowIso();
  db.query(
    `INSERT INTO shop_reviews (shop_id, user_id, rating, body, tags_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'published', ?, ?)
     ON CONFLICT(shop_id, user_id) DO UPDATE SET rating = excluded.rating, body = excluded.body, tags_json = excluded.tags_json,
       status = 'published', updated_at = excluded.updated_at`
  ).run(shopId, userId, rating, body, JSON.stringify(tags), now, now);
  return ratingAggregate(shopId);
}

export function deleteReview(shopId: number, reviewId: number, userId: number) {
  const row = db.query("SELECT * FROM shop_reviews WHERE id = ? AND shop_id = ?").get(reviewId, shopId) as any;
  if (!row) throw new Error("Avaliação não encontrada.");
  if (row.user_id !== userId) throw new Error("Você só pode apagar a sua avaliação.");
  db.query("DELETE FROM shop_reviews WHERE id = ?").run(reviewId);
  return ratingAggregate(shopId);
}

export function respondReview(shopId: number, reviewId: number, userId: number, body: string) {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop) throw new Error("Loja não encontrada.");
  if (shop.owner_user_id !== userId) throw new Error("Apenas o dono pode responder avaliações.");
  const review = db.query("SELECT id FROM shop_reviews WHERE id = ? AND shop_id = ?").get(reviewId, shopId);
  if (!review) throw new Error("Avaliação não encontrada.");
  const text = String(body || "").trim().slice(0, 400);
  if (!text) throw new Error("Resposta vazia.");
  db.query(
    `INSERT INTO review_responses (review_id, user_id, body, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(review_id) DO UPDATE SET body = excluded.body, created_at = excluded.created_at`
  ).run(reviewId, userId, text, nowIso());
  return true;
}

export function deleteShop(shopId: number, userId: number) {
  const shop = db.query("SELECT * FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop) throw new Error("Loja não encontrada.");
  if (shop.owner_user_id !== userId) throw new Error("Sem permissão.");
  db.query("UPDATE shops SET status = 'removed', directory_published = 0, index_opt_in = 0, updated_at = ? WHERE id = ?").run(nowIso(), shopId);
  ensureShopAsset(shopId);
  return true;
}
