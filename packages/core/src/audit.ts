import type { AuditDecision, AuditEntry } from "./schemas.ts";
import type { SignoffStore } from "./store.ts";

export interface AuditInput {
  at: string;
  user: string;
  role: string;
  tool: string;
  args: unknown;
  decision: AuditDecision;
  reason: string;
  rowIds: string[];
}

/** Writes an audit entry; any failure propagates so the caller aborts the tool call. */
export function recordAudit(store: SignoffStore, input: AuditInput): AuditEntry {
  const argsJson = JSON.stringify(input.args ?? {});
  return store.appendAudit({
    at: input.at,
    user: input.user,
    role: input.role,
    tool: input.tool,
    args_json: argsJson,
    decision: input.decision,
    reason: input.reason,
    row_ids: [...input.rowIds],
  });
}
