import type { Clock } from "../clock.ts";
import { validateDraftCreation } from "../drafts.ts";
import { CreateDraftInputSchema, type Draft, type User } from "../schemas.ts";
import type { SignoffStore } from "../store.ts";

export const CREATE_DRAFT_META = {
  name: "create_draft" as const,
  description:
    "Create a pending internal message draft to a colleague (by internal user ID, e.g. usr_ivo). Drafts cannot be sent or approved via MCP; every EUR amount in the body must match a cited row in source_ids.",
  inputSchema: CreateDraftInputSchema,
};

export function runCreateDraft(
  store: SignoffStore,
  user: User,
  input: {
    recipient_user_id: string;
    subject: string;
    body: string;
    source_ids: string[];
  },
  clock: Clock,
):
  | { allowed: true; data: Record<string, unknown>; rowIds: string[] }
  | { allowed: false; reason: string } {
  const validation = validateDraftCreation(store, user, input);
  if (!validation.ok) {
    return { allowed: false, reason: validation.reason };
  }

  const existingDrafts = store.listDrafts();
  const nextId = `drf_${String(existingDrafts.length + 1).padStart(3, "0")}`;
  const draft: Draft = {
    id: nextId,
    author: user.id,
    author_email: user.email,
    recipient_user: validation.recipient.id,
    recipient_name: validation.recipient.name,
    subject: input.subject,
    body: input.body,
    source_ids: [...input.source_ids],
    status: "pending",
    decided_by: null,
    decided_at: null,
    decision_reason: null,
    created_at: clock.nowIso(),
  };

  store.insertDraft(draft);

  return {
    allowed: true,
    data: {
      draft_id: draft.id,
      status: draft.status,
      recipient_user_id: draft.recipient_user,
      recipient_name: draft.recipient_name,
      source_ids: draft.source_ids,
      note: "Saved as pending in Signoff Desk. A human reviewer must approve or reject it.",
    },
    rowIds: [draft.id, ...draft.source_ids],
  };
}
