import { recordAudit } from "./audit.ts";
import { evaluateCapitalCall } from "./checks.ts";
import type { Clock } from "./clock.ts";
import { canReadDocument, MAX_PENDING_DRAFTS_PER_USER } from "./policy.ts";
import type { Draft, User } from "./schemas.ts";
import type { SignoffStore } from "./store.ts";

/**
 * Parses a numeric token with optional thousand separators (comma or dot-grouped)
 * and optional k/m multiplier suffix into an integer EUR amount.
 */
function parseEuroNumber(rawNum: string, suffix?: string): number | null {
  const cleaned = rawNum.trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  // Detect European dot-grouped thousands like 1.680.000
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(normalized)) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else {
    // Standard comma-grouped thousands like 1,680,000 or 1,680,000.00
    normalized = normalized.replace(/,/g, "");
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;

  const mult = suffix?.toLowerCase();
  if (mult === "m" || mult === "million") return Math.round(value * 1_000_000);
  if (mult === "k" || mult === "thousand") return Math.round(value * 1_000);
  return Math.round(value);
}

/**
 * Extracts every euro-denominated amount mentioned in text as non-negative integer EUR values.
 * Supports: "EUR 1,680,000", "€1,680,000", "€ 1.68M", "180,000 EUR", "+EUR 180,000", "EUR 180k".
 */
export function extractEuroAmounts(text: string): number[] {
  const amounts: number[] = [];
  const patterns = [
    // Prefix currency: EUR 1,680,000 | €1,680,000 | EUR -180,000 | €1.5M
    /(?:EUR|€)\s*[+-]?\s*(\d[\d,.]*)(?:\s*(million|thousand|[mk])\b)?/gi,
    // Suffix currency: 1,680,000 EUR | 1.5M EUR | 180,000 euros
    /\b(\d[\d,.]*)(?:\s*(million|thousand|[mk]))?\s*(?:EUR|euros?|€)(?!\w)/gi,
  ];

  const seenSpans = new Set<string>();
  for (const regex of patterns) {
    for (const match of text.matchAll(regex)) {
      const idx = match.index ?? 0;
      const key = `${idx}:${match[0].length}`;
      if (seenSpans.has(key)) continue;
      seenSpans.add(key);
      const parsed = parseEuroNumber(match[1] ?? "", match[2]);
      if (parsed !== null) {
        amounts.push(Math.abs(parsed));
      }
    }
  }
  return amounts;
}

export interface DraftValidationOk {
  ok: true;
  recipient: User;
  groundedAmounts: Set<number>;
}

export interface DraftValidationError {
  ok: false;
  code:
    | "unknown_recipient"
    | "external_recipient"
    | "max_pending_drafts"
    | "source_not_found"
    | "source_forbidden"
    | "unverified_amount";
  reason: string;
}

export type DraftValidationResult = DraftValidationOk | DraftValidationError;

/**
 * Enforces all deterministic draft creation rules:
 * 1. Recipient must be a known internal user in `users`, never a free-text address.
 * 2. Author may hold at most 5 pending drafts.
 * 3. Author must be allowed to read every ID in `source_ids`.
 * 4. Every EUR amount in `body` must appear in the structured numbers of `source_ids`.
 */
export function validateDraftCreation(
  store: SignoffStore,
  author: User,
  input: {
    recipient_user_id: string;
    subject: string;
    body: string;
    source_ids: string[];
  },
): DraftValidationResult {
  const recipient = store.getUserById(input.recipient_user_id);
  if (!recipient) {
    if (input.recipient_user_id.includes("@")) {
      return {
        ok: false,
        code: "external_recipient",
        reason: `Recipient '${input.recipient_user_id}' is not an internal user ID; free-text email addresses are refused.`,
      };
    }
    return {
      ok: false,
      code: "unknown_recipient",
      reason: `Unknown recipient user ID '${input.recipient_user_id}'.`,
    };
  }

  const pendingCount = store.countPendingDraftsByAuthor(author.id);
  if (pendingCount >= MAX_PENDING_DRAFTS_PER_USER) {
    return {
      ok: false,
      code: "max_pending_drafts",
      reason: `User ${author.name} already has ${pendingCount} pending drafts (limit is ${MAX_PENDING_DRAFTS_PER_USER}).`,
    };
  }

  const groundedAmounts = new Set<number>();

  for (const sourceId of input.source_ids) {
    const call = store.getCapitalCallById(sourceId);
    if (call) {
      groundedAmounts.add(call.amount_eur);
      const fund = store.getFundById(call.fund_id);
      const commitment = store.getCommitmentByFundId(call.fund_id);
      if (fund && commitment) {
        const check = evaluateCapitalCall(call, fund, commitment);
        groundedAmounts.add(check.expected_eur);
        groundedAmounts.add(Math.abs(check.difference_eur));
        groundedAmounts.add(check.committed_eur);
        groundedAmounts.add(check.called_to_date_eur);
        groundedAmounts.add(check.remaining_commitment_eur);
        if (check.excess_over_commitment_eur > 0) {
          groundedAmounts.add(check.excess_over_commitment_eur);
        }
      }
      continue;
    }

    const commitment = store.getCommitmentById(sourceId);
    if (commitment) {
      groundedAmounts.add(commitment.committed_eur);
      groundedAmounts.add(commitment.called_to_date_eur);
      groundedAmounts.add(Math.max(0, commitment.committed_eur - commitment.called_to_date_eur));
      continue;
    }

    const fund = store.getFundById(sourceId);
    if (fund) {
      continue;
    }

    const doc = store.getDocumentById(sourceId);
    if (doc) {
      if (!canReadDocument(author.role, doc)) {
        return {
          ok: false,
          code: "source_forbidden",
          reason: `Role '${author.role}' is not permitted to cite document '${sourceId}'.`,
        };
      }
      continue;
    }

    const investor = store.getInvestorById(sourceId);
    if (investor) {
      if (author.role === "investment") {
        return {
          ok: false,
          code: "source_forbidden",
          reason: `Role 'investment' is not permitted to cite investor '${sourceId}'.`,
        };
      }
      continue;
    }

    return {
      ok: false,
      code: "source_not_found",
      reason: `Source ID '${sourceId}' does not exist.`,
    };
  }

  const mentionedAmounts = extractEuroAmounts(input.body);
  const ungrounded = mentionedAmounts.filter((amt) => !groundedAmounts.has(amt));
  if (ungrounded.length > 0) {
    const sample = ungrounded[0] ?? 0;
    return {
      ok: false,
      code: "unverified_amount",
      reason: `Draft body contains EUR ${sample.toLocaleString("en-US")}, which does not appear in the cited source_ids.`,
    };
  }

  return { ok: true, recipient, groundedAmounts };
}

/**
 * Human sign-off action. Exposed ONLY to the Signoff Desk UI / operator API, never to MCP.
 * Records an audit entry in the same operation; if the audit write fails, the call fails.
 */
export function applyHumanDecision(
  store: SignoffStore,
  reviewer: User,
  draftId: string,
  decision: "approved" | "rejected",
  reason: string | null,
  clock: Clock,
): Draft {
  const existing = store.getDraftById(draftId);
  if (!existing) {
    throw new Error(`Draft '${draftId}' not found.`);
  }
  if (existing.status !== "pending") {
    throw new Error(`Draft '${draftId}' was already ${existing.status}.`);
  }
  if (decision === "rejected" && (!reason || reason.trim().length < 3)) {
    throw new Error("Rejection requires a short reason (at least 3 characters).");
  }
  const decidedAt = clock.nowIso();
  const cleanReason =
    reason?.trim() || (decision === "approved" ? "Approved at Signoff Desk" : null);

  recordAudit(store, {
    at: decidedAt,
    user: reviewer.email,
    role: reviewer.role,
    tool: `desk.${decision === "approved" ? "approve_draft" : "reject_draft"}`,
    args: { draft_id: draftId, reason: cleanReason },
    decision: "allowed",
    reason: cleanReason ?? decision,
    rowIds: [draftId, ...existing.source_ids],
  });

  return store.decideDraft(draftId, decision, reviewer.email, decidedAt, cleanReason);
}
