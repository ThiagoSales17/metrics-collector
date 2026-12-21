import { existsSync, readFileSync, statSync } from "node:fs";
import { join, normalize, extname } from "node:path";
import { db, initDb, nowIso, ROOT } from "./db";
import { handleApi, json } from "./api";
import { startCollector } from "./collector";
import { syncConnectionShops } from "./earthmc";
import { startSseManager } from "./sse";

initDb();

// Garante dados iniciais na primeira execução (snapshots reais do repositório base).
const snapshotCount = (db.query("SELECT COUNT(*) AS n FROM snapshots").get() as { n: number }).n;
if (snapshotCount === 0) {
  console.log("[boot] banco vazio: importando snapshots reais de data/seed…");
  const proc = Bun.spawnSync(["bun", "run", join(ROOT, "scripts", "seed.ts")], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) console.error("[boot] falha ao importar seed; o site abrirá sem dados.");
}

const DIST = join(ROOT, "dist");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff"
};

function staticFile(pathname: string): Response | null {
  if (!existsSync(DIST)) return null;
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safe === "/" ? "index.html" : safe);
  if (!file.startsWith(DIST)) return null;
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (pathname.includes(".")) return null;
    file = join(DIST, "index.html");
    if (!existsSync(file)) return null;
  }
  const data = readFileSync(file);
  return new Response(data, {
    headers: {
      "Content-Type": MIME[extname(file)] || "application/octet-stream",
      "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"
    }
  });
}

function startConnectionScheduler() {
  const tick = async () => {
    try {
      const due = db.query(
        "SELECT id FROM connections WHERE status = 'active' AND (next_sync_at IS NULL OR next_sync_at <= ?)"
      ).all(nowIso()) as Array<{ id: number }>;
      for (const row of due) {
        try {
          const res = await syncConnectionShops(row.id);
          console.log(`[shops] sync conexão #${row.id}: ${res.shops} lojas / ${res.listings} anúncios`);
        } catch (e) {
          console.warn(`[shops] sync conexão #${row.id}:`, e instanceof Error ? e.message : e);
        }
      }
    } catch (e) {
      console.error("[shops] scheduler:", e);
    }
  };
  const t = setInterval(tick, 5 * 60_000);
  t.unref?.();
  const boot = setTimeout(tick, 15_000);
  boot.unref?.();
}

startCollector();
startConnectionScheduler();
startSseManager();

const port = Number(process.env.PORT || 8787);

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  idleTimeout: 120,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      const res = await handleApi(req, url);
      if (res) {
        res.headers.set("X-Content-Type-Options", "nosniff");
        res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
        res.headers.set("X-Frame-Options", "DENY");
        return res;
      }
      return json({ error: "Rota não encontrada." }, { status: 404 });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const file = staticFile(url.pathname);
    if (file) {
      file.headers.set("X-Content-Type-Options", "nosniff");
      file.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      file.headers.set("X-Frame-Options", "DENY");
      return file;
    }
    return new Response("Build do frontend não encontrado. Rode: bun run build", { status: 503 });
  }
});

console.log(`\n  EMC-economytracker\n  site:  http://localhost:${server.port}\n  api:   http://localhost:${server.port}/api/health\n`);
