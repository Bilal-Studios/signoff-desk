import { evaluateCapitalCall } from "../checks.ts";
import { type CapitalCallCheck, CheckCapitalCallsInputSchema } from "../schemas.ts";
import type { SignoffStore } from "../store.ts";

export const CHECK_CAPITAL_CALLS_META = {
  name: "check_capital_calls" as const,
  description:
    "Deterministically check every capital call due in [from, to] against its fund commitment. Computes expected amount, difference, remaining commitment, and reason_code (ok, amount_mismatch, over_commitment) in code.",
  inputSchema: CheckCapitalCallsInputSchema,
};

export function runCheckCapitalCalls(store: SignoffStore, input: { from: string; to: string }) {
  const calls = store.listCapitalCalls(input.from, input.to);
  const checks: CapitalCallCheck[] = [];

  for (const call of calls) {
    const fund = store.getFundById(call.fund_id);
    const commitment = store.getCommitmentByFundId(call.fund_id);
    if (!fund || !commitment) continue;
    checks.push(evaluateCapitalCall(call, fund, commitment));
  }

  const mismatched = checks.filter((c) => c.reason_code !== "ok");
  return {
    data: {
      from: input.from,
      to: input.to,
      checked_count: checks.length,
      mismatch_count: mismatched.length,
      checks,
    },
    rowIds: checks.map((c) => c.call_id),
  };
}
