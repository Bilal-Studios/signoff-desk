import {
  applyHumanDecision,
  type Clock,
  type Draft,
  defaultClock,
  type SignoffStore,
  type User,
} from "@signoff-desk/core";

/**
 * Human sign-off actions. Kept strictly outside the MCP server tool list so no model
 * can approve or send a draft, even if upstream tool-approval UI is misconfigured.
 */
export function approveDraftAsHuman(
  store: SignoffStore,
  reviewer: User,
  draftId: string,
  note: string | null = null,
  clock: Clock = defaultClock,
): Draft {
  return applyHumanDecision(store, reviewer, draftId, "approved", note, clock);
}

export function rejectDraftAsHuman(
  store: SignoffStore,
  reviewer: User,
  draftId: string,
  reason: string,
  clock: Clock = defaultClock,
): Draft {
  return applyHumanDecision(store, reviewer, draftId, "rejected", reason, clock);
}

export function getDeskSnapshot(store: SignoffStore) {
  const drafts = store.listDrafts();
  return {
    pending: drafts.filter((d) => d.status === "pending"),
    outbox: drafts.filter((d) => d.status === "approved"),
    rejected: drafts.filter((d) => d.status === "rejected"),
    auditCount: store.listAudit().length,
  };
}
