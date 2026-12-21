import { db, nowIso } from "./db";

export type User = { id: number; email: string; name: string; created_at: string; is_admin?: boolean | number | string };

type SupabaseUser = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, any> | null;
};

function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}

async function verifySupabaseToken(token: string): Promise<SupabaseUser | null> {
  const base = process.env.SUPABASE_URL?.trim();
  const apiKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !apiKey) return null;
  try {
    const res = await fetch(`${base}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: apiKey },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const data = await res.json() as SupabaseUser;
    return data?.id ? data : null;
  } catch {
    return null;
  }
}

/** Garante um perfil local (id numérico) para o usuário autenticado via Supabase. */
function resolveLocalUser(su: SupabaseUser): User | null {
  const email = String(su.email || `${su.id}@supabase.local`).trim().toLowerCase();
  const metaName = String(su.user_metadata?.name || su.user_metadata?.full_name || "").trim().slice(0, 40);
  const name = metaName || email.split("@")[0].slice(0, 40);
  let row = db.query("SELECT id, email, name, created_at, is_admin FROM users WHERE email = ?").get(email) as User | null;
  if (!row) {
    const now = nowIso();
    const res = db.query(
      "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, 'supabase-auth', ?)"
    ).run(email, name, now);
    row = db.query("SELECT id, email, name, created_at, is_admin FROM users WHERE id = ?").get(Number(res.lastInsertRowid)) as User;
  } else if (metaName && row.name !== metaName) {
    db.query("UPDATE users SET name = ? WHERE id = ?").run(metaName, row.id);
    row = { ...row, name: metaName };
  }
  return row;
}

export async function getUser(req: Request): Promise<User | null> {
  const token = bearerToken(req);
  if (!token) return null;
  const su = await verifySupabaseToken(token);
  if (!su) return null;
  return resolveLocalUser(su);
}

export function isAdminUser(u: User | null | undefined): boolean {
  if (!u) return false;
  const flag = u.is_admin;
  if (flag === true || flag === "t" || flag === 1 || flag === "1") return true;
  const allow = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return allow.includes(String(u.email || "").toLowerCase());
}

export function publicUser(u: User | null) {
  if (!u) return null;
  return { id: u.id, email: u.email, name: u.name, createdAt: u.created_at, isAdmin: isAdminUser(u) };
}
