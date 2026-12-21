import { CString, dlopen, FFIType } from "bun:ffi";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { PGLIBS_TGZ_BASE64 } from "./lib/pglibs-b64";
import { join } from "node:path";

export const ROOT = join(import.meta.dir, "..");
export const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? "/tmp" : join(ROOT, "data"));
try { mkdirSync(DATA_DIR, { recursive: true }); } catch {}
export const DB_PATH = process.env.DATABASE_URL || "";
if (!DB_PATH) throw new Error("DATABASE_URL não configurada. Configure o Supabase Postgres no .env.");

function resolveLibpqPath(): string {
  const found = [join(import.meta.dir, "lib", "bundle", "libpq.so.5"), join(process.cwd(), "server", "lib", "bundle", "libpq.so.5"), "/var/task/server/lib/bundle/libpq.so.5"].find((p) => existsSync(p));
  if (found) return found;
  const dir = "/tmp/pg-bundle-economytracker";
  const target = join(dir, "libpq.so.5");
  if (!existsSync(target)) {
    mkdirSync(dir, { recursive: true });
    const tar = gunzipSync(Buffer.from(PGLIBS_TGZ_BASE64, "base64"));
    let offset = 0;
    while (offset + 512 <= tar.length) {
      const name = tar.subarray(offset, offset + 100).toString("utf8").replace(/\0.*$/, "");
      if (!name) break;
      const sizeStr = tar.subarray(offset + 124, offset + 136).toString("utf8").replace(/\0.*$/, "").trim();
      const size = parseInt(sizeStr || "0", 8) || 0;
      const type = tar[offset + 156];
      const start = offset + 512;
      if ((type === 0 || type === 48) && size > 0) {
        const base = name.replace(/^\.\//, "").split("/").pop()!;
        if (base && !base.includes("..")) {
          writeFileSync(join(dir, base), tar.subarray(start, start + size), { mode: 0o755 });
        }
      }
      offset = start + Math.ceil(size / 512) * 512;
    }
  }
  return target;
}
const libpqPath = resolveLibpqPath();

const ffi = dlopen(libpqPath, {
  PQconnectdb: { args: [FFIType.cstring], returns: FFIType.ptr },
  PQstatus: { args: [FFIType.ptr], returns: FFIType.i32 },
  PQerrorMessage: { args: [FFIType.ptr], returns: FFIType.ptr },
  PQexec: { args: [FFIType.ptr, FFIType.cstring], returns: FFIType.ptr },
  PQresultStatus: { args: [FFIType.ptr], returns: FFIType.i32 },
  PQresultErrorMessage: { args: [FFIType.ptr], returns: FFIType.ptr },
  PQntuples: { args: [FFIType.ptr], returns: FFIType.i32 },
  PQnfields: { args: [FFIType.ptr], returns: FFIType.i32 },
  PQfname: { args: [FFIType.ptr, FFIType.i32], returns: FFIType.ptr },
  PQgetvalue: { args: [FFIType.ptr, FFIType.i32, FFIType.i32], returns: FFIType.ptr },
  PQgetisnull: { args: [FFIType.ptr, FFIType.i32, FFIType.i32], returns: FFIType.i32 },
  PQcmdTuples: { args: [FFIType.ptr], returns: FFIType.ptr },
  PQclear: { args: [FFIType.ptr], returns: FFIType.void },
  PQfinish: { args: [FFIType.ptr], returns: FFIType.void }
});

const sym = ffi.symbols;
const cstr = (p: any): string => (p ? new CString(p).toString() : "");
const connStr = Buffer.from(DB_PATH + "\0");
function openConnection() {
  const c = sym.PQconnectdb(connStr);
  if (!c || sym.PQstatus(c) !== 0) {
    const err = c ? cstr(sym.PQerrorMessage(c)) : "falha ao alocar conexão";
    try { if (c) sym.PQfinish(c); } catch {}
    throw new Error(`Não foi possível conectar ao Supabase Postgres: ${err}`);
  }
  return c;
}
let conn: any = null;
function ensureConnection() {
  if (!conn || sym.PQstatus(conn) !== 0) {
    try { if (conn) sym.PQfinish(conn); } catch {}
    conn = null;
    conn = openConnection();
  }
}

/** Fecha a conexão FFI (usado no runtime serverless ao fim de cada requisição). */
export function closeDb(): void {
  try { if (conn) sym.PQfinish(conn); } catch {}
  conn = null;
}

const PGRES_TUPLES_OK = 2;
const PGRES_COMMAND_OK = 1;

export function nowIso(): string {
  return new Date().toISOString();
}

function sqlLiteral(v: any): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof Date) return `'${v.toISOString().replace(/'/g, "''")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

const ID_TABLES = new Set([
  "users", "connections", "snapshots", "players", "towns", "nations",
  "shops", "shop_items", "shop_reviews", "activity_events", "market_assets",
  "market_observations", "market_bars", "shop_reports", "item_price_observations"
]);

function translateSql(input: string, params: any[]): string {
  let s = input.trim().replace(/;\s*$/, "");
  s = s.replace(/\bCOLLATE\s+NOCASE\b/gi, "");
  s = s.replace(/\bLIKE\b/gi, "ILIKE");

  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO/i.test(s)) {
    s = s.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO");
    if (!/\bON\s+CONFLICT\b/i.test(s)) s += " ON CONFLICT DO NOTHING";
  }
  if (/^\s*INSERT\s+OR\s+REPLACE\s+INTO/i.test(s)) {
    throw new Error("INSERT OR REPLACE não é suportado; use ON CONFLICT.");
  }

  let i = 0;
  s = s.replace(/\?/g, () => {
    if (i >= params.length) throw new Error("Parâmetros insuficientes para a consulta SQL.");
    return sqlLiteral(params[i++]);
  });
  if (i !== params.length) {
    throw new Error(`Parâmetros extras na consulta SQL (${params.length - i}).`);
  }

  if (/^\s*INSERT\s+INTO/i.test(s) && !/\bRETURNING\b/i.test(s)) {
    const m = /^\s*INSERT\s+INTO\s+(?:public\.)?([a-z0-9_]+)/i.exec(s);
    if (m && ID_TABLES.has(m[1].toLowerCase())) s += " RETURNING id";
  }
  return s;
}

function parseValue(res: any, row: number, col: number): any {
  if (sym.PQgetisnull(res, row, col)) return null;
  const raw = cstr(sym.PQgetvalue(res, row, col));
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    return Number.isSafeInteger(n) ? n : raw;
  }
  if (/^-?\d+\.\d+$/.test(raw)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  return raw;
}

function runSql(sqlInput: string, params: any[]) {
  ensureConnection();
  const sql = translateSql(sqlInput, params);
  const res = sym.PQexec(conn, Buffer.from(sql + "\0"));
  if (!res) throw new Error(`Falha no Postgres: ${cstr(sym.PQerrorMessage(conn))}`);
  const status = sym.PQresultStatus(res);
  if (status !== PGRES_TUPLES_OK && status !== PGRES_COMMAND_OK) {
    const msg = cstr(sym.PQresultErrorMessage(res)) || cstr(sym.PQerrorMessage(conn));
    sym.PQclear(res);
    throw new Error(`Erro SQL Postgres: ${msg}`);
  }
  let rows: any[] = [];
  if (status === PGRES_TUPLES_OK) {
    const nRows = sym.PQntuples(res);
    const nCols = sym.PQnfields(res);
    const names = Array.from({ length: nCols }, (_, c) => cstr(sym.PQfname(res, c)));
    rows = Array.from({ length: nRows }, (_, r) => {
      const row: Record<string, any> = {};
      for (let c = 0; c < nCols; c++) row[names[c]] = parseValue(res, r, c);
      return row;
    });
  }
  let changes = 0;
  try { changes = Number(cstr(sym.PQcmdTuples(res))) || 0; } catch {}
  if (!changes && status === PGRES_TUPLES_OK && /^\s*INSERT\s+INTO/i.test(sql)) changes = rows.length;
  sym.PQclear(res);
  return { rows, changes };
}

type QueryResult = { all: (...p: any[]) => any[]; get: (...p: any[]) => any; run: (...p: any[]) => { changes: number; lastInsertRowid: number } };
type Statement = QueryResult;

export const db = {
  query(sql: string, ...params: any[]): QueryResult {
    return {
      all: (...p: any[]) => runSql(sql, [...params, ...p]).rows,
      get: (...p: any[]) => runSql(sql, [...params, ...p]).rows[0] ?? null,
      run: (...p: any[]) => {
        const out = runSql(sql, [...params, ...p]);
        let lastId = 0;
        if (out.rows[0] && typeof out.rows[0].id === "number") lastId = out.rows[0].id;
        return { changes: out.changes, lastInsertRowid: lastId };
      }
    };
  },
  prepare(sql: string): Statement {
    return this.query(sql);
  },
  exec(sql: string): void {
    ensureConnection();
    const res = sym.PQexec(conn, Buffer.from(sql + "\0"));
    if (!res) throw new Error(cstr(sym.PQerrorMessage(conn)));
    const status = sym.PQresultStatus(res);
    if (status !== PGRES_TUPLES_OK && status !== PGRES_COMMAND_OK) {
      const msg = cstr(sym.PQresultErrorMessage(res)) || cstr(sym.PQerrorMessage(conn));
      sym.PQclear(res);
      throw new Error(`Erro SQL Postgres: ${msg}`);
    }
    sym.PQclear(res);
  },
  transaction<T>(fn: () => T): () => T {
    return () => {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        try { db.exec("ROLLBACK"); } catch {}
        throw e;
      }
    };
  }
};

export function initDb(): void {
  // Schema gerenciado por supabase/migrations. Mantido por compatibilidade de boot.
}

export function insertMany(
  table: string,
  columns: string[],
  rows: any[][],
  onConflict = "",
  chunkSize = 200
): void {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const tuple = `(${columns.map(() => "?").join(",")})`;
    const sql = `INSERT INTO ${table} (${columns.join(",")}) VALUES ${chunk.map(() => tuple).join(",")}${onConflict}`;
    db.query(sql, ...chunk.flat()).run();
  }
}

export function transaction<T>(fn: () => T): T {
  return db.transaction(fn)();
}

export function getState(key: string): string | null {
  const row = db.query("SELECT value FROM sync_state WHERE key = ?").get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setState(key: string, value: string): void {
  db.query(
    "INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).run(key, value, nowIso());
}
