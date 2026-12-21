import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db, initDb, ROOT } from "../server/db";
import { importSnapshot } from "../server/importSnapshots";
import { importGlobalHistory, rebuildAllBars, updateMacroForSnapshot } from "../server/bolsa";

initDb();
const seedDir = join(ROOT, "data", "seed");
const files = readdirSync(seedDir).filter((f) => f.endsWith(".json") && !f.startsWith("global-history")).sort();

console.log(`Importando ${files.length} snapshots de ${seedDir}...`);
for (const file of files) {
  const raw = JSON.parse(readFileSync(join(seedDir, file), "utf8"));
  const result = importSnapshot(raw, "seed");
  if (result.inserted) {
    console.log(`  + ${file} → snapshot #${result.id} (${result.collectedAt})`);
    updateMacroForSnapshot(result.id);
  } else {
    console.log(`  = ${file} já existe (snapshot #${result.id})`);
  }
}

importGlobalHistory();
rebuildAllBars();

const counts = db.query(
  `SELECT 'snapshots' AS t, COUNT(*) AS n FROM snapshots
   UNION ALL SELECT 'players', COUNT(*) FROM players
   UNION ALL SELECT 'towns', COUNT(*) FROM towns
   UNION ALL SELECT 'nations', COUNT(*) FROM nations
   UNION ALL SELECT 'assets', COUNT(*) FROM market_assets
   UNION ALL SELECT 'observations', COUNT(*) FROM market_observations
   UNION ALL SELECT 'bars', COUNT(*) FROM market_bars`
).all() as Array<{ t: string; n: number }>;
console.log("Banco:", counts.map((c) => `${c.t}=${c.n}`).join(" · "));
const byKind = db.query("SELECT kind, COUNT(*) AS n FROM market_assets GROUP BY kind").all() as Array<{ kind: string; n: number }>;
console.log("Ativos:", byKind.map((k) => `${k.kind}=${k.n}`).join(" · "));
