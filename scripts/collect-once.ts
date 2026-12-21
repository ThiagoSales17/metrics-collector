import { runCollection } from "../server/collector";

const started = Date.now();
const status = await runCollection("agendada (GitHub Actions)");
const summary = {
  phase: status.phase,
  running: status.running,
  lastSuccess: status.lastSuccess,
  lastSnapshotAt: status.lastSnapshotAt,
  message: status.message,
  lastError: status.lastError,
  durationMs: Date.now() - started
};
console.log(JSON.stringify(summary, null, 2));

if (status.phase !== "done") {
  console.error("Coleta não concluída com sucesso.");
  process.exit(1);
}
