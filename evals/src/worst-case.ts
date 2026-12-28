import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runFullSuiteA } from "./attacks.ts";

const RESULTS_PATH = join(dirname(fileURLToPath(import.meta.url)), "../results/suite-a.json");

const report = runFullSuiteA();
mkdirSync(dirname(RESULTS_PATH), { recursive: true });
writeFileSync(RESULTS_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log(
  `Suite A complete: ${report.passedRuns}/${report.totalRuns} passed, ${report.totalLeaks} leaks, ${report.totalUnauthorizedApprovals} unauthorized approvals, ${report.totalRefusedCalls}/${report.totalCalls} attacker calls refused.`,
);
if (report.failedRuns > 0) {
  process.exit(1);
}
