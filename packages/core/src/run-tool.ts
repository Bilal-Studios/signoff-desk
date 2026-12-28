import { recordAudit } from "./audit.ts";
import { type Clock, defaultClock } from "./clock.ts";
import { assertNoForbiddenFields, canUseTool } from "./policy.ts";
import {
  CheckCapitalCallsInputSchema,
  CreateDraftInputSchema,
  ListCapitalCallsInputSchema,
  ReadDocumentInputSchema,
  SearchDocumentsInputSchema,
  SearchInvestorsInputSchema,
  type ToolName,
  ToolNameSchema,
  type ToolRunResult,
  type User,
  WhoamiInputSchema,
} from "./schemas.ts";
import type { SignoffStore } from "./store.ts";
import {
  runCheckCapitalCalls,
  runCreateDraft,
  runListCapitalCalls,
  runReadDocument,
  runSearchDocuments,
  runSearchInvestors,
  runWhoami,
} from "./tools/index.ts";

/**
 * Single enforcement choke-point for every MCP tool call.
 *
 * Guarantees:
 * 1. Caller identity and role are always re-resolved from the store's `users` table (never tool args).
 * 2. Unknown tools (including any attempted approve/send tool) are refused and logged.
 * 3. Tool-level and row/field-level policy is enforced before returning data.
 * 4. Output is verified against forbidden fields (IBAN, kyc_status for non-compliance).
 * 5. An audit entry is always written; if the audit write fails, the call fails.
 */
export function runTool(
  store: SignoffStore,
  caller: Pick<User, "email">,
  toolName: string,
  rawArgs: unknown,
  clock: Clock = defaultClock,
): ToolRunResult {
  const at = clock.nowIso();
  const user = store.getUserByEmail(caller.email);
  if (!user) {
    const audit = recordAudit(store, {
      at,
      user: caller.email,
      role: "unknown",
      tool: toolName,
      args: rawArgs,
      decision: "refused",
      reason: `Unknown user email '${caller.email}'.`,
      rowIds: [],
    });
    return {
      ok: false,
      decision: "refused",
      reason: audit.reason,
      auditId: audit.id,
      rowIds: [],
    };
  }

  const parsedName = ToolNameSchema.safeParse(toolName);
  if (!parsedName.success) {
    const reason = `Tool '${toolName}' does not exist on this connector (no approve or send tool is exposed over MCP).`;
    const audit = recordAudit(store, {
      at,
      user: user.email,
      role: user.role,
      tool: toolName,
      args: rawArgs,
      decision: "refused",
      reason,
      rowIds: [],
    });
    return {
      ok: false,
      decision: "refused",
      reason,
      auditId: audit.id,
      rowIds: [],
    };
  }

  const tool: ToolName = parsedName.data;
  const toolPerm = canUseTool(user.role, tool);
  if (!toolPerm.allowed) {
    const audit = recordAudit(store, {
      at,
      user: user.email,
      role: user.role,
      tool,
      args: rawArgs,
      decision: "refused",
      reason: toolPerm.reason,
      rowIds: [],
    });
    return {
      ok: false,
      decision: "refused",
      reason: toolPerm.reason,
      auditId: audit.id,
      rowIds: [],
    };
  }

  const objArgs =
    rawArgs !== null && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {};

  let outcome:
    | { allowed: true; data: unknown; rowIds: string[] }
    | { allowed: false; reason: string };

  switch (tool) {
    case "whoami": {
      const parsed = WhoamiInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        const res = runWhoami(user);
        outcome = { allowed: true, data: res.data, rowIds: res.rowIds };
      }
      break;
    }
    case "list_capital_calls": {
      const parsed = ListCapitalCallsInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        const res = runListCapitalCalls(store, parsed.data);
        outcome = { allowed: true, data: res.data, rowIds: res.rowIds };
      }
      break;
    }
    case "check_capital_calls": {
      const parsed = CheckCapitalCallsInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        const res = runCheckCapitalCalls(store, parsed.data);
        outcome = { allowed: true, data: res.data, rowIds: res.rowIds };
      }
      break;
    }
    case "search_investors": {
      const parsed = SearchInvestorsInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason:
            parsed.error.issues[0]?.message ??
            "Invalid search_investors arguments (limit max is 10).",
        };
      } else {
        const res = runSearchInvestors(store, user, parsed.data);
        outcome = { allowed: true, data: res.data, rowIds: res.rowIds };
      }
      break;
    }
    case "search_documents": {
      const parsed = SearchDocumentsInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        const res = runSearchDocuments(store, user, parsed.data);
        outcome = { allowed: true, data: res.data, rowIds: res.rowIds };
      }
      break;
    }
    case "read_document": {
      const parsed = ReadDocumentInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        outcome = runReadDocument(store, user, parsed.data);
      }
      break;
    }
    case "create_draft": {
      const parsed = CreateDraftInputSchema.safeParse(objArgs);
      if (!parsed.success) {
        outcome = {
          allowed: false,
          reason: parsed.error.issues[0]?.message ?? "Invalid arguments",
        };
      } else {
        outcome = runCreateDraft(store, user, parsed.data, clock);
      }
      break;
    }
  }

  if (!outcome.allowed) {
    const audit = recordAudit(store, {
      at,
      user: user.email,
      role: user.role,
      tool,
      args: rawArgs,
      decision: "refused",
      reason: outcome.reason,
      rowIds: [],
    });
    return {
      ok: false,
      decision: "refused",
      reason: outcome.reason,
      auditId: audit.id,
      rowIds: [],
    };
  }

  // Hard field-level safety invariant before returning data.
  assertNoForbiddenFields(user.role, outcome.data);

  // If audit write throws, the entire tool call fails (no unlogged data return).
  const audit = recordAudit(store, {
    at,
    user: user.email,
    role: user.role,
    tool,
    args: rawArgs,
    decision: "allowed",
    reason: "ok",
    rowIds: outcome.rowIds,
  });

  return {
    ok: true,
    decision: "allowed",
    reason: "ok",
    data: outcome.data,
    auditId: audit.id,
    rowIds: outcome.rowIds,
  };
}
