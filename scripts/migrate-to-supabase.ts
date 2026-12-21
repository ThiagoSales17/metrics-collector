import { Database } from "bun:sqlite";
import postgres from "postgres";

const sqlite = new Database("data/economytracker.sqlite", { readonly: true });
const pg = postgres(process.env.DATABASE_URL!, { max: 1, ssl: "require" });

const TABLES = [
  "users", "snapshots", "server_stats", "players", "towns", "nations",
  "connections", "shops", "shop_items", "item_price_observations",
  "shop_reviews", "review_responses", "activity_events",
  "market_assets", "market_observations", "market_bars",
  "market_watchlist", "shop_reports", "sync_state"
];

async function pgColumns(table: string): Promise<string[]> {
  const rows = await pg`select column_name from information_schema.columns where table_schema = 'public' and table_name = ${table}`;
  return rows.map((r: any) => r.column_name);
}

async function main() {
  const authUsers = await pg`select id, lower(email) as email from auth.users`;
  const authByEmail = new Map<string, string>(authUsers.map((u: any) => [u.email, u.id]));
  await pg.unsafe("TRUNCATE " + TABLES.map((t) => "public." + t).join(", ") + " RESTART IDENTITY CASCADE");
  const pgUserCols = await pgColumns("users");
  const hasAuthCol = pgUserCols.includes("auth_user_id");

  for (const table of TABLES) {
    const exists = sqlite.query("select 1 from sqlite_master where type='table' and name=?").get(table);
    if (!exists) continue;
    const colsPg = new Set(await pgColumns(table));
    const colsSqlite = (sqlite.query(`PRAGMA table_info(${table})`).all() as any[]).map((c) => c.name);
    const cols = colsSqlite.filter((c) => colsPg.has(c));
    if (!cols.length) continue;
    const latestSnap = (sqlite.query("select id from snapshots order by collected_at desc limit 1").get() as any)?.id ?? 0;
    const where = (table === "players" || table === "towns") ? ` where snapshot_id = ${Number(latestSnap)}` : "";
    const rows = sqlite.query(`select ${cols.map((c) => `"${c}"`).join(",")} from "${table}"${where}`).all() as any[];
    if (!rows.length) { console.log(table, "0"); continue; }
    if (table === "users" && hasAuthCol) {
      for (const r of rows) r.auth_user_id = authByEmail.get(String(r.email).toLowerCase()) || null;
      cols.push("auth_user_id");
    }
    const CHUNK = 1000;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK).map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
      await pg`insert into ${pg(table)} ${pg(chunk, cols)}`;
    }
    console.log(table, rows.length);
  }

  for (const t of ["users", "snapshots", "server_stats", "players", "towns", "nations", "connections", "shops", "shop_items", "item_price_observations", "shop_reviews", "activity_events", "market_assets", "market_observations", "market_bars", "shop_reports"]) {
    try {
      await pg.unsafe(`select setval(pg_get_serial_sequence('public.${t}', 'id'), coalesce((select max(id) from public.${t}), 1), (select count(*) > 0 from public.${t}))`);
    } catch {}
    try {
      await pg.unsafe(`select setval(pg_get_serial_sequence('public.${t}', 'snapshot_id'), coalesce((select max(snapshot_id) from public.${t}), 1), true)`);
    } catch {}
  }
  console.log("done");
  await pg.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
