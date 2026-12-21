import { db, nowIso } from "./db";

/**
 * Registra o histórico observado dos anúncios de uma loja.
 * Preços anunciados não são transações: cada linha guarda origem, selo e timestamp.
 */
export function recordShopPrices(shopId: number, ts = nowIso()): number {
  const shop = db.query("SELECT id, source, verification_status, status FROM shops WHERE id = ?").get(shopId) as any;
  if (!shop || shop.status === "removed") return 0;
  const items = db.query("SELECT item, item_name, type, price, amount, stock, is_approximate FROM shop_items WHERE shop_id = ?").all(shopId) as any[];
  if (!items.length) return 0;
  const now = nowIso();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO item_price_observations
      (shop_id, item, item_name, type, price, amount, unit_price, stock, is_approximate, source, verification_status, observed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let inserted = 0;
  for (const it of items) {
    const price = Number(it.price) || 0;
    const amount = Number(it.amount) || 0;
    if (price <= 0 || amount <= 0) continue;
    const res = ins.run(
      shopId,
      String(it.item || it.item_name || "ITEM"),
      it.item_name ? String(it.item_name) : null,
      it.type === "buying" ? "buying" : "selling",
      price,
      amount,
      price / amount,
      Number(it.stock) || 0,
      Number(it.is_approximate) ? 1 : 0,
      shop.source || "manual",
      shop.verification_status || "unverified",
      ts,
      now
    );
    if (Number(res.changes) > 0) inserted++;
  }
  return inserted;
}
