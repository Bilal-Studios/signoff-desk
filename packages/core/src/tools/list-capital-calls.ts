import { ListCapitalCallsInputSchema } from "../schemas.ts";
import type { SignoffStore } from "../store.ts";

export const LIST_CAPITAL_CALLS_META = {
  name: "list_capital_calls" as const,
  description:
    "List capital calls due within the inclusive [from, to] date range (YYYY-MM-DD), joined with fund metadata.",
  inputSchema: ListCapitalCallsInputSchema,
};

export function runListCapitalCalls(store: SignoffStore, input: { from: string; to: string }) {
  const calls = store.listCapitalCalls(input.from, input.to);
  const rows = calls.map((call) => {
    const fund = store.getFundById(call.fund_id);
    return {
      id: call.id,
      fund_id: call.fund_id,
      fund_name: fund?.name ?? call.fund_id,
      strategy: fund?.strategy ?? "PE",
      currency: fund?.currency ?? "EUR",
      call_pct: call.call_pct,
      amount_eur: call.amount_eur,
      due_date: call.due_date,
      notice_doc_id: call.notice_doc_id,
    };
  });

  return {
    data: {
      from: input.from,
      to: input.to,
      count: rows.length,
      capital_calls: rows,
    },
    rowIds: rows.map((r) => r.id),
  };
}
