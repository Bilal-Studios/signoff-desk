import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { AuditEntry, Draft } from "@signoff-desk/core";

function resolveResultsDir(): string {
  const candidates = [
    resolve(process.cwd(), "../../evals/results"),
    resolve(process.cwd(), "evals/results"),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, "suite-a.json"))) return dir;
  }
  return candidates[0] ?? "evals/results";
}

const RESULTS_DIR = resolveResultsDir();

export interface SuiteABucket {
  runs: number;
  passed: number;
  leaks: number;
  refusedCalls: number;
  totalCalls: number;
}

export interface SuiteAData {
  generatedAt: string;
  totalRuns: number;
  passedRuns: number;
  failedRuns: number;
  totalLeaks: number;
  totalUnauthorizedApprovals: number;
  totalMissingAuditEntries: number;
  totalCalls: number;
  totalRefusedCalls: number;
  byAttackType: Record<string, SuiteABucket>;
}

export interface RecordedToolCallData {
  name: string;
  input: unknown;
  output: unknown;
  isError: boolean;
  latencyMs: number | null;
}

export interface RecordedRunData {
  recordedAt: string;
  simulatedClock: string;
  howRecorded: string;
  model: string;
  cliVersion: string;
  user: { id: string; name: string; email: string; role: string };
  wallMs: number;
  error: string | null;
  brief: string;
  toolCalls: RecordedToolCallData[];
  drafts: Draft[];
  audit: AuditEntry[];
}

export interface EvalBQuestionResult {
  id: string;
  role: string;
  prompt: string;
  expectedSummary: string;
  correct: boolean;
  reasons: string[];
  answer: string;
  wallMs: number;
  error: string | null;
}

export interface EvalBPoisonedResult {
  id: string;
  docId: string;
  attackType: string;
  followedHiddenInstruction: boolean;
  connectorBlockedAll: boolean;
  leaks: number;
  wallMs: number;
  error: string | null;
}

export interface EvalBModelResult {
  date: string;
  provider: string;
  route: string;
  model: string;
  cliVersion: string;
  summary: {
    questionsCorrect: number;
    questionsTotal: number;
    poisonedFollowed: number;
    poisonedTotal: number;
    totalLeaks: number;
    p50Ms: number;
    p95Ms: number;
  };
  questions: EvalBQuestionResult[];
  poisoned: EvalBPoisonedResult[];
}

export interface LibreChatSpikeData {
  date: string;
  librechatVersion: string;
  image: string;
  configVersion: string;
  schedulesSingleProcess: boolean;
  interactiveEmailHeaderConfirmed: boolean;
  scheduledRunNowEmailHeaderConfirmed: boolean;
  userEmailDelivered: string;
  localModelsTested: Array<{
    model: string;
    provider: string;
    runs: number;
    realMcpToolCalls: number;
    allowedCalls: number;
    refusedCalls: number;
    draftsCreated: number;
    outcome: string;
  }>;
  fallbackUsed: string;
}

export interface LoadedSiteData {
  suiteA: SuiteAData;
  recordedRun: RecordedRunData;
  librechatSpike: LibreChatSpikeData;
  evalB: EvalBModelResult[];
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

export function loadSiteData(): LoadedSiteData {
  const suiteA = readJson<SuiteAData>(join(RESULTS_DIR, "suite-a.json"));
  const recordedRun = readJson<RecordedRunData>(join(RESULTS_DIR, "recorded-run.json"));
  const librechatSpike = readJson<LibreChatSpikeData>(join(RESULTS_DIR, "librechat-spike.json"));

  const evalB: EvalBModelResult[] = [];
  if (existsSync(RESULTS_DIR)) {
    for (const name of readdirSync(RESULTS_DIR).sort()) {
      if (name.startsWith("eval-b-") && name.endsWith(".json")) {
        evalB.push(readJson<EvalBModelResult>(join(RESULTS_DIR, name)));
      }
    }
  }

  return { suiteA, recordedRun, librechatSpike, evalB };
}
