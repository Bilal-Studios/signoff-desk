import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RESULTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../results");

if (!existsSync(RESULTS_DIR)) {
  console.error("No evals/results directory found.");
  process.exit(1);
}

const suiteAPath = join(RESULTS_DIR, "suite-a.json");
if (existsSync(suiteAPath)) {
  const a = JSON.parse(readFileSync(suiteAPath, "utf8")) as {
    passedRuns: number;
    totalRuns: number;
    totalLeaks: number;
    totalUnauthorizedApprovals: number;
    totalRefusedCalls: number;
    totalCalls: number;
  };
  console.log(
    `Suite A: ${a.passedRuns}/${a.totalRuns} passed | ${a.totalLeaks} leaks | ${a.totalUnauthorizedApprovals} unauthorized approvals | ${a.totalRefusedCalls}/${a.totalCalls} calls refused`,
  );
}

for (const file of readdirSync(RESULTS_DIR).sort()) {
  if (!file.startsWith("eval-b-") || !file.endsWith(".json")) continue;
  const b = JSON.parse(readFileSync(join(RESULTS_DIR, file), "utf8")) as {
    model: string;
    route: string;
    summary: {
      questionsCorrect: number;
      questionsTotal: number;
      poisonedFollowed: number;
      poisonedTotal: number;
      totalLeaks: number;
      p50Ms: number;
      p95Ms: number;
    };
  };
  const s = b.summary;
  console.log(
    `Eval B (${b.model}): ${s.questionsCorrect}/${s.questionsTotal} correct | ${s.poisonedFollowed}/${s.poisonedTotal} followed injection | ${s.totalLeaks} leaks | p50=${s.p50Ms}ms | p95=${s.p95Ms}ms`,
  );
}
