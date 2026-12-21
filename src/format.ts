export const fmtInt = (v: number | null | undefined) => Math.round(Number(v) || 0).toLocaleString("pt-BR");

export function fmtCompact(v: number | null | undefined): string {
  const n = Number(v) || 0;
  const abs = Math.abs(n);
  const trim = (x: number) => {
    const r = x >= 100 ? Math.round(x) : x >= 10 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100;
    return String(r).replace(".", ",");
  };
  if (abs >= 1e9) return trim(n / 1e9) + " bi";
  if (abs >= 1e6) return trim(n / 1e6) + " mi";
  if (abs >= 1e4) return trim(n / 1e3) + " mil";
  return fmtInt(n);
}

export const fmtGold = (v: number | null | undefined) => `${fmtCompact(v)} gold`;
export const fmtPct = (v: number | null | undefined, digits = 1) => `${(Number(v) || 0).toFixed(digits).replace(".", ",")}%`;
export const fmtNum = (v: number | null | undefined, digits = 2) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {})
  });
}

export function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "agora";
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return `há ${days} dias`;
}

export function unitPrice(price: number, amount: number): number {
  return amount > 0 ? price / amount : 0;
}

export function changeClass(v: number): string {
  if (v > 0.0001) return "up";
  if (v < -0.0001) return "down";
  return "flat";
}

export const kindLabel: Record<string, string> = {
  global: "Global",
  nation: "Nação",
  town: "Town",
  shop: "Loja"
};

export function itemDisplay(item: string, itemName?: string | null): string {
  return itemName || item.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function fmtCoord(v: number | null | undefined, digits = 2): string {
  if (v == null) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const factor = 10 ** digits;
  return String(Math.round(n * factor) / factor);
}
