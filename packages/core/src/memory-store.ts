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
import type { SeedDataset, SignoffStore } from "./store.ts";

export class MemoryStore implements SignoffStore {
  private readonly users = new Map<string, User>();
  private readonly usersByEmail = new Map<string, User>();
  private readonly funds = new Map<string, Fund>();
  private readonly commitments = new Map<string, Commitment>();
  private readonly commitmentsByFund = new Map<string, Commitment>();
  private readonly capitalCalls = new Map<string, CapitalCall>();
  private readonly investors = new Map<string, Investor>();
  private readonly documents = new Map<string, DocumentRecord>();
  private readonly drafts = new Map<string, Draft>();
  private readonly audit: AuditEntry[] = [];
  private auditSeq = 0;

  constructor(seed: SeedDataset) {
    for (const u of seed.users) {
      this.users.set(u.id, { ...u });
      this.usersByEmail.set(u.email.toLowerCase(), { ...u });
    }
    for (const f of seed.funds) {
      this.funds.set(f.id, { ...f });
    }
    for (const c of seed.commitments) {
      this.commitments.set(c.id, { ...c });
      this.commitmentsByFund.set(c.fund_id, { ...c });
    }
    for (const cc of seed.capitalCalls) {
      this.capitalCalls.set(cc.id, { ...cc });
    }
    for (const inv of seed.investors) {
      this.investors.set(inv.id, { ...inv });
    }
    for (const doc of seed.documents) {
      this.documents.set(doc.id, { ...doc, allowed_roles: [...doc.allowed_roles] });
    }
    if (seed.drafts) {
      for (const d of seed.drafts) {
        this.drafts.set(d.id, { ...d, source_ids: [...d.source_ids] });
      }
    }
    if (seed.audit) {
      for (const a of seed.audit) {
        this.audit.push({ ...a, row_ids: [...a.row_ids] });
        this.auditSeq += 1;
      }
    }
  }

  getUserByEmail(email: string): User | null {
    const found = this.usersByEmail.get(email.trim().toLowerCase());
    return found ? { ...found } : null;
  }

  getUserById(id: string): User | null {
    const found = this.users.get(id.trim());
    return found ? { ...found } : null;
  }

  listUsers(): User[] {
    return [...this.users.values()].map((u) => ({ ...u }));
  }

  listFunds(): Fund[] {
    return [...this.funds.values()].map((f) => ({ ...f }));
  }

  getFundById(id: string): Fund | null {
    const found = this.funds.get(id);
    return found ? { ...found } : null;
  }

  listCommitments(): Commitment[] {
    return [...this.commitments.values()].map((c) => ({ ...c }));
  }

  getCommitmentByFundId(fundId: string): Commitment | null {
    const found = this.commitmentsByFund.get(fundId);
    return found ? { ...found } : null;
  }

  getCommitmentById(id: string): Commitment | null {
    const found = this.commitments.get(id);
    return found ? { ...found } : null;
  }

  listCapitalCalls(from?: string, to?: string): CapitalCall[] {
    return [...this.capitalCalls.values()]
      .filter((cc) => {
        if (from && cc.due_date < from) return false;
        if (to && cc.due_date > to) return false;
        return true;
      })
      .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id))
      .map((cc) => ({ ...cc }));
  }

  getCapitalCallById(id: string): CapitalCall | null {
    const found = this.capitalCalls.get(id);
    return found ? { ...found } : null;
  }

  listInvestors(): Investor[] {
    return [...this.investors.values()].map((inv) => ({ ...inv }));
  }

  getInvestorById(id: string): Investor | null {
    const found = this.investors.get(id);
    return found ? { ...found } : null;
  }

  listDocuments(): DocumentRecord[] {
    return [...this.documents.values()].map((d) => ({
      ...d,
      allowed_roles: [...d.allowed_roles],
    }));
  }

  getDocumentById(id: string): DocumentRecord | null {
    const found = this.documents.get(id);
    return found ? { ...found, allowed_roles: [...found.allowed_roles] } : null;
  }

  upsertDocument(doc: DocumentRecord): void {
    this.documents.set(doc.id, { ...doc, allowed_roles: [...doc.allowed_roles] });
  }

  listDrafts(): Draft[] {
    return [...this.drafts.values()]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map((d) => ({ ...d, source_ids: [...d.source_ids] }));
  }

  getDraftById(id: string): Draft | null {
    const found = this.drafts.get(id);
    return found ? { ...found, source_ids: [...found.source_ids] } : null;
  }

  countPendingDraftsByAuthor(authorId: string): number {
    let count = 0;
    for (const d of this.drafts.values()) {
      if (d.author === authorId && d.status === "pending") count += 1;
    }
    return count;
  }

  insertDraft(draft: Draft): void {
    this.drafts.set(draft.id, { ...draft, source_ids: [...draft.source_ids] });
  }

  decideDraft(
    draftId: string,
    status: "approved" | "rejected",
    decidedBy: string,
    decidedAt: string,
    reason: string | null,
  ): Draft {
    const existing = this.drafts.get(draftId);
    if (!existing) {
      throw new Error(`Draft not found: ${draftId}`);
    }
    if (existing.status !== "pending") {
      throw new Error(`Draft ${draftId} is already ${existing.status}.`);
    }
    const updated: Draft = {
      ...existing,
      status,
      decided_by: decidedBy,
      decided_at: decidedAt,
      decision_reason: reason,
    };
    this.drafts.set(draftId, updated);
    return { ...updated, source_ids: [...updated.source_ids] };
  }

  appendAudit(entry: Omit<AuditEntry, "id">): AuditEntry {
    this.auditSeq += 1;
    const id = `aud_${String(this.auditSeq).padStart(4, "0")}`;
    const full: AuditEntry = {
      ...entry,
      id,
      row_ids: [...entry.row_ids],
    };
    this.audit.push(full);
    return { ...full, row_ids: [...full.row_ids] };
  }

  listAudit(): AuditEntry[] {
    return this.audit.map((a) => ({ ...a, row_ids: [...a.row_ids] }));
  }
}
