import type {
  AuditEntry,
  CapitalCall,
  Commitment,
  DocumentRecord,
  Draft,
  Fund,
  Investor,
  User,
} from "./schemas.ts";

export interface SeedDataset {
  funds: readonly Fund[];
  commitments: readonly Commitment[];
  capitalCalls: readonly CapitalCall[];
  investors: readonly Investor[];
  documents: readonly DocumentRecord[];
  users: readonly User[];
  drafts?: readonly Draft[];
  audit?: readonly AuditEntry[];
}

/**
 * Storage contract implemented by both MemoryStore (browser/tests) and SqliteStore (MCP server).
 * Kept synchronous so node:sqlite DatabaseSync and browser memory share one exact execution path.
 */
export interface SignoffStore {
  getUserByEmail(email: string): User | null;
  getUserById(id: string): User | null;
  listUsers(): User[];

  listFunds(): Fund[];
  getFundById(id: string): Fund | null;

  listCommitments(): Commitment[];
  getCommitmentByFundId(fundId: string): Commitment | null;
  getCommitmentById(id: string): Commitment | null;

  listCapitalCalls(from?: string, to?: string): CapitalCall[];
  getCapitalCallById(id: string): CapitalCall | null;

  listInvestors(): Investor[];
  getInvestorById(id: string): Investor | null;

  listDocuments(): DocumentRecord[];
  getDocumentById(id: string): DocumentRecord | null;
  upsertDocument(doc: DocumentRecord): void;

  listDrafts(): Draft[];
  getDraftById(id: string): Draft | null;
  countPendingDraftsByAuthor(authorId: string): number;
  insertDraft(draft: Draft): void;
  decideDraft(
    draftId: string,
    status: "approved" | "rejected",
    decidedBy: string,
    decidedAt: string,
    reason: string | null,
  ): Draft;

  appendAudit(entry: Omit<AuditEntry, "id">): AuditEntry;
  listAudit(): AuditEntry[];
}
