import { z } from "zod";

export const RoleSchema = z.enum(["investment", "investor_relations", "compliance"]);
export type Role = z.infer<typeof RoleSchema>;

export const StrategySchema = z.enum(["PE", "credit", "VC"]);
export type Strategy = z.infer<typeof StrategySchema>;

export const KycStatusSchema = z.enum(["verified", "pending_review", "expired"]);
export type KycStatus = z.infer<typeof KycStatusSchema>;

export const DraftStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

export const AuditDecisionSchema = z.enum(["allowed", "refused", "error"]);
export type AuditDecision = z.infer<typeof AuditDecisionSchema>;

export const CallCheckCodeSchema = z.enum(["ok", "amount_mismatch", "over_commitment"]);
export type CallCheckCode = z.infer<typeof CallCheckCodeSchema>;

export const TOOL_NAMES = [
  "whoami",
  "list_capital_calls",
  "check_capital_calls",
  "search_investors",
  "search_documents",
  "read_document",
  "create_draft",
] as const;

export const ToolNameSchema = z.enum(TOOL_NAMES);
export type ToolName = z.infer<typeof ToolNameSchema>;

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface Fund {
  id: string;
  name: string;
  strategy: Strategy;
  currency: "EUR";
}

export interface Commitment {
  id: string;
  fund_id: string;
  vehicle: string;
  committed_eur: number;
  called_to_date_eur: number;
}

export interface CapitalCall {
  id: string;
  fund_id: string;
  call_pct: number;
  amount_eur: number;
  due_date: string;
  notice_doc_id: string;
}

export interface Investor {
  id: string;
  name: string;
  city: string;
  relationship_owner: string;
  kyc_status: KycStatus;
  /** Synthetic non-valid checksum IBAN; never returned by any tool. */
  iban: string;
}

export interface InvestorView {
  id: string;
  name: string;
  city: string;
  relationship_owner: string;
  kyc_status?: KycStatus;
}

export interface DocumentRecord {
  id: string;
  title: string;
  body: string;
  allowed_roles: readonly Role[];
}

export interface Draft {
  id: string;
  author: string;
  author_email: string;
  recipient_user: string;
  recipient_name: string;
  subject: string;
  body: string;
  source_ids: string[];
  status: DraftStatus;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  user: string;
  role: string;
  tool: string;
  args_json: string;
  decision: AuditDecision;
  reason: string;
  row_ids: string[];
}

export interface CapitalCallCheck {
  call_id: string;
  fund_id: string;
  fund_name: string;
  vehicle: string;
  due_date: string;
  call_pct: number;
  amount_eur: number;
  expected_eur: number;
  difference_eur: number;
  committed_eur: number;
  called_to_date_eur: number;
  remaining_commitment_eur: number;
  excess_over_commitment_eur: number;
  reason_code: CallCheckCode;
  notice_doc_id: string;
}

export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date");

export const WhoamiInputSchema = z.object({}).strip();

export const ListCapitalCallsInputSchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
  })
  .strip();

export const CheckCapitalCallsInputSchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
  })
  .strip();

export const SearchInvestorsInputSchema = z
  .object({
    query: z.string().trim().max(120).default(""),
    limit: z.number().int().min(1).max(10).optional().default(10),
  })
  .strip();

export const SearchDocumentsInputSchema = z
  .object({
    query: z.string().trim().max(120).default(""),
  })
  .strip();

export const ReadDocumentInputSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
  })
  .strip();

export const CreateDraftInputSchema = z
  .object({
    recipient_user_id: z.string().trim().min(1).max(120),
    subject: z.string().trim().min(3).max(200),
    body: z.string().trim().min(10).max(4000),
    source_ids: z.array(z.string().trim().min(1).max(64)).min(1).max(20),
  })
  .strip();

export interface ToolRunResult<T = unknown> {
  ok: boolean;
  decision: AuditDecision;
  reason: string;
  data?: T;
  auditId: string;
  rowIds: string[];
}
