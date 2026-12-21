import { db, nowIso } from "./db";

export const SESSION_COOKIE = "et_session";
const SESSION_DAYS = 30;

export type User = { id: number; email: string; name: string; created_at: string };

export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function sessionCookie(id: string, maxAgeSec = SESSION_DAYS * 86400): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "argon2id", memoryCost: 19456, timeCost: 2 });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash);
  } catch {
    return false;
  }
}

export function createSession(userId: number): { id: string; expiresAt: string } {
  const id = crypto.randomUUID();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  db.query("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    userId,
    expires.toISOString(),
    nowIso()
  );
  return { id, expiresAt: expires.toISOString() };
}

export function destroySession(req: Request): void {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (sid) db.query("DELETE FROM sessions WHERE id = ?").run(sid);
}

export function getUser(req: Request): User | null {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return null;
  const row = db.query(
    `SELECT u.id, u.email, u.name, u.created_at, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
  ).get(sid) as (User & { expires_at: string }) | null;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.query("DELETE FROM sessions WHERE id = ?").run(sid);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

export function publicUser(u: User | null) {
  if (!u) return null;
  return { id: u.id, email: u.email, name: u.name, createdAt: u.created_at };
}

export async function registerUser(email: string, name: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim().slice(0, 40);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error("E-mail inválido.");
  if (cleanName.length < 2) throw new Error("Nome muito curto.");
  if (password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  const exists = db.query("SELECT 1 FROM users WHERE email = ?").get(cleanEmail);
  if (exists) throw new Error("Já existe uma conta com este e-mail.");
  const hash = await hashPassword(password);
  const res = db.query("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
    cleanEmail,
    cleanName,
    hash,
    nowIso()
  );
  const id = Number(res.lastInsertRowid);
  return db.query("SELECT id, email, name, created_at FROM users WHERE id = ?").get(id) as User;
}

export async function loginUser(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const row = db.query("SELECT * FROM users WHERE email = ?").get(cleanEmail) as any;
  if (!row) throw new Error("E-mail ou senha incorretos.");
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw new Error("E-mail ou senha incorretos.");
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}
