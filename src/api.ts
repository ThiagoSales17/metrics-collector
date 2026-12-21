import { supabase } from "./supabase";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function api<T = any>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = opts;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(path, {
    ...rest,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {})
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body
  });
  let dataJson: any = null;
  const text = await res.text();
  try {
    dataJson = text ? JSON.parse(text) : null;
  } catch {
    dataJson = { error: text || `HTTP ${res.status}` };
  }
  if (!res.ok) throw new ApiError(dataJson?.error || `Erro ${res.status}`, res.status);
  return dataJson as T;
}
