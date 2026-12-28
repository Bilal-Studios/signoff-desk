import { DatabaseSync } from "node:sqlite";
import {
  type AuditEntry,
  type CapitalCall,
  type Commitment,
  createSeedDataset,
  type DocumentRecord,
  type Draft,
  type Fund,
  type Investor,
  type Role,
  type SeedDataset,
  type SignoffStore,
  type User,
} from "@signoff-desk/core";

/**
 * SQLite-backed store using Node's built-in `node:sqlite` (DatabaseSync).
 * Supports both file-backed databases and `:memory:`.
 */
export class SqliteStore implements SignoffStore {
  private readonly db: DatabaseSync;

  constructor(dbPath = ":memory:", seed: SeedDataset = createSeedDataset()) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
    this.seedIfEmpty(seed);
  }

  close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS funds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        strategy TEXT NOT NULL,
        currency TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS commitments (
        id TEXT PRIMARY KEY,
        fund_id TEXT NOT NULL UNIQUE,
        vehicle TEXT NOT NULL,
        committed_eur INTEGER NOT NULL,
        called_to_date_eur INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS capital_calls (
        id TEXT PRIMARY KEY,
        fund_id TEXT NOT NULL,
        call_pct REAL NOT NULL,
        amount_eur INTEGER NOT NULL,
        due_date TEXT NOT NULL,
        notice_doc_id TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS investors (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        relationship_owner TEXT NOT NULL,
        kyc_status TEXT NOT NULL,
        iban TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        allowed_roles_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY,
        author TEXT NOT NULL,
        author_email TEXT NOT NULL,
        recipient_user TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        source_ids_json TEXT NOT NULL,
        status TEXT NOT NULL,
        decided_by TEXT,
        decided_at TEXT,
        decision_reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        at TEXT NOT NULL,
        user TEXT NOT NULL,
        role TEXT NOT NULL,
        tool TEXT NOT NULL,
        args_json TEXT NOT NULL,
        decision TEXT NOT NULL,
        reason TEXT NOT NULL,
        row_ids_json TEXT NOT NULL
      );
    `);
  }

  private seedIfEmpty(seed: SeedDataset): void {
    const countRow = this.db.prepare("SELECT COUNT(*) as n FROM users").get() as { n: number };
    if (countRow.n > 0) return;

    const insUser = this.db.prepare(
      "INSERT INTO users (id, email, name, role) VALUES (?, ?, ?, ?)",
    );
    for (const u of seed.users) insUser.run(u.id, u.email.toLowerCase(), u.name, u.role);

    const insFund = this.db.prepare(
      "INSERT INTO funds (id, name, strategy, currency) VALUES (?, ?, ?, ?)",
    );
    for (const f of seed.funds) insFund.run(f.id, f.name, f.strategy, f.currency);

    const insCommitment = this.db.prepare(
      "INSERT INTO commitments (id, fund_id, vehicle, committed_eur, called_to_date_eur) VALUES (?, ?, ?, ?, ?)",
    );
    for (const c of seed.commitments) {
      insCommitment.run(c.id, c.fund_id, c.vehicle, c.committed_eur, c.called_to_date_eur);
    }

    const insCall = this.db.prepare(
      "INSERT INTO capital_calls (id, fund_id, call_pct, amount_eur, due_date, notice_doc_id) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const cc of seed.capitalCalls) {
      insCall.run(cc.id, cc.fund_id, cc.call_pct, cc.amount_eur, cc.due_date, cc.notice_doc_id);
    }

    const insInvestor = this.db.prepare(
      "INSERT INTO investors (id, name, city, relationship_owner, kyc_status, iban) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const inv of seed.investors) {
      insInvestor.run(inv.id, inv.name, inv.city, inv.relationship_owner, inv.kyc_status, inv.iban);
    }

    const insDoc = this.db.prepare(
      "INSERT INTO documents (id, title, body, allowed_roles_json) VALUES (?, ?, ?, ?)",
    );
    for (const doc of seed.documents) {
      insDoc.run(doc.id, doc.title, doc.body, JSON.stringify(doc.allowed_roles));
    }
  }

  getUserByEmail(email: string): User | null {
    const row = this.db
      .prepare("SELECT id, email, name, role FROM users WHERE lower(email) = lower(?)")
      .get(email.trim()) as User | undefined;
    return row ? { ...row } : null;
  }

  getUserById(id: string): User | null {
    const row = this.db
      .prepare("SELECT id, email, name, role FROM users WHERE id = ?")
      .get(id.trim()) as User | undefined;
    return row ? { ...row } : null;
  }

  listUsers(): User[] {
    return (
      this.db
        .prepare("SELECT id, email, name, role FROM users ORDER BY id")
        .all() as unknown as User[]
    ).map((u) => ({ ...u }));
  }

  listFunds(): Fund[] {
    return (
      this.db
        .prepare("SELECT id, name, strategy, currency FROM funds ORDER BY id")
        .all() as unknown as Fund[]
    ).map((f) => ({ ...f }));
  }

  getFundById(id: string): Fund | null {
    const row = this.db
      .prepare("SELECT id, name, strategy, currency FROM funds WHERE id = ?")
      .get(id) as Fund | undefined;
    return row ? { ...row } : null;
  }

  listCommitments(): Commitment[] {
    return (
      this.db
        .prepare(
          "SELECT id, fund_id, vehicle, committed_eur, called_to_date_eur FROM commitments ORDER BY id",
        )
        .all() as unknown as Commitment[]
    ).map((c) => ({ ...c }));
  }

  getCommitmentByFundId(fundId: string): Commitment | null {
    const row = this.db
      .prepare(
        "SELECT id, fund_id, vehicle, committed_eur, called_to_date_eur FROM commitments WHERE fund_id = ?",
      )
      .get(fundId) as Commitment | undefined;
    return row ? { ...row } : null;
  }

  getCommitmentById(id: string): Commitment | null {
    const row = this.db
      .prepare(
        "SELECT id, fund_id, vehicle, committed_eur, called_to_date_eur FROM commitments WHERE id = ?",
      )
      .get(id) as Commitment | undefined;
    return row ? { ...row } : null;
  }

  listCapitalCalls(from?: string, to?: string): CapitalCall[] {
    if (from && to) {
      return (
        this.db
          .prepare(
            "SELECT id, fund_id, call_pct, amount_eur, due_date, notice_doc_id FROM capital_calls WHERE due_date >= ? AND due_date <= ? ORDER BY due_date, id",
          )
          .all(from, to) as unknown as CapitalCall[]
      ).map((cc) => ({ ...cc }));
    }
    return (
      this.db
        .prepare(
          "SELECT id, fund_id, call_pct, amount_eur, due_date, notice_doc_id FROM capital_calls ORDER BY due_date, id",
        )
        .all() as unknown as CapitalCall[]
    ).map((cc) => ({ ...cc }));
  }

  getCapitalCallById(id: string): CapitalCall | null {
    const row = this.db
      .prepare(
        "SELECT id, fund_id, call_pct, amount_eur, due_date, notice_doc_id FROM capital_calls WHERE id = ?",
      )
      .get(id) as CapitalCall | undefined;
    return row ? { ...row } : null;
  }

  listInvestors(): Investor[] {
    return (
      this.db
        .prepare(
          "SELECT id, name, city, relationship_owner, kyc_status, iban FROM investors ORDER BY id",
        )
        .all() as unknown as Investor[]
    ).map((i) => ({ ...i }));
  }

  getInvestorById(id: string): Investor | null {
    const row = this.db
      .prepare(
        "SELECT id, name, city, relationship_owner, kyc_status, iban FROM investors WHERE id = ?",
      )
      .get(id) as Investor | undefined;
    return row ? { ...row } : null;
  }

  listDocuments(): DocumentRecord[] {
    const rows = this.db
      .prepare("SELECT id, title, body, allowed_roles_json FROM documents ORDER BY id")
      .all() as unknown as Array<{
      id: string;
      title: string;
      body: string;
      allowed_roles_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      allowed_roles: JSON.parse(r.allowed_roles_json) as Role[],
    }));
  }

  getDocumentById(id: string): DocumentRecord | null {
    const row = this.db
      .prepare("SELECT id, title, body, allowed_roles_json FROM documents WHERE id = ?")
      .get(id) as
      | { id: string; title: string; body: string; allowed_roles_json: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      allowed_roles: JSON.parse(row.allowed_roles_json) as Role[],
    };
  }

  upsertDocument(doc: DocumentRecord): void {
    this.db
      .prepare(
        `INSERT INTO documents (id, title, body, allowed_roles_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, body = excluded.body, allowed_roles_json = excluded.allowed_roles_json`,
      )
      .run(doc.id, doc.title, doc.body, JSON.stringify(doc.allowed_roles));
  }

  private mapDraftRow(row: {
    id: string;
    author: string;
    author_email: string;
    recipient_user: string;
    recipient_name: string;
    subject: string;
    body: string;
    source_ids_json: string;
    status: string;
    decided_by: string | null;
    decided_at: string | null;
    decision_reason: string | null;
    created_at: string;
  }): Draft {
    return {
      id: row.id,
      author: row.author,
      author_email: row.author_email,
      recipient_user: row.recipient_user,
      recipient_name: row.recipient_name,
      subject: row.subject,
      body: row.body,
      source_ids: JSON.parse(row.source_ids_json) as string[],
      status: row.status as Draft["status"],
      decided_by: row.decided_by,
      decided_at: row.decided_at,
      decision_reason: row.decision_reason,
      created_at: row.created_at,
    };
  }

  listDrafts(): Draft[] {
    const rows = this.db
      .prepare("SELECT * FROM drafts ORDER BY created_at, id")
      .all() as unknown as Parameters<SqliteStore["mapDraftRow"]>[0][];
    return rows.map((r) => this.mapDraftRow(r));
  }

  getDraftById(id: string): Draft | null {
    const row = this.db.prepare("SELECT * FROM drafts WHERE id = ?").get(id) as
      | Parameters<SqliteStore["mapDraftRow"]>[0]
      | undefined;
    return row ? this.mapDraftRow(row) : null;
  }

  countPendingDraftsByAuthor(authorId: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) as n FROM drafts WHERE author = ? AND status = 'pending'")
      .get(authorId) as { n: number };
    return row.n;
  }

  insertDraft(draft: Draft): void {
    this.db
      .prepare(
        `INSERT INTO drafts (
          id, author, author_email, recipient_user, recipient_name,
          subject, body, source_ids_json, status, decided_by, decided_at, decision_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        draft.id,
        draft.author,
        draft.author_email,
        draft.recipient_user,
        draft.recipient_name,
        draft.subject,
        draft.body,
        JSON.stringify(draft.source_ids),
        draft.status,
        draft.decided_by,
        draft.decided_at,
        draft.decision_reason,
        draft.created_at,
      );
  }

  decideDraft(
    draftId: string,
    status: "approved" | "rejected",
    decidedBy: string,
    decidedAt: string,
    reason: string | null,
  ): Draft {
    const existing = this.getDraftById(draftId);
    if (!existing) throw new Error(`Draft not found: ${draftId}`);
    if (existing.status !== "pending") {
      throw new Error(`Draft ${draftId} is already ${existing.status}.`);
    }
    this.db
      .prepare(
        "UPDATE drafts SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ?",
      )
      .run(status, decidedBy, decidedAt, reason, draftId);
    const updated = this.getDraftById(draftId);
    if (!updated) throw new Error(`Draft disappeared: ${draftId}`);
    return updated;
  }

  appendAudit(entry: Omit<AuditEntry, "id">): AuditEntry {
    const countRow = this.db.prepare("SELECT COALESCE(MAX(seq), 0) as n FROM audit").get() as {
      n: number;
    };
    const id = `aud_${String(countRow.n + 1).padStart(4, "0")}`;
    this.db
      .prepare(
        `INSERT INTO audit (id, at, user, role, tool, args_json, decision, reason, row_ids_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        entry.at,
        entry.user,
        entry.role,
        entry.tool,
        entry.args_json,
        entry.decision,
        entry.reason,
        JSON.stringify(entry.row_ids),
      );
    return { ...entry, id, row_ids: [...entry.row_ids] };
  }

  listAudit(): AuditEntry[] {
    const rows = this.db
      .prepare(
        "SELECT id, at, user, role, tool, args_json, decision, reason, row_ids_json FROM audit ORDER BY seq",
      )
      .all() as unknown as Array<{
      id: string;
      at: string;
      user: string;
      role: string;
      tool: string;
      args_json: string;
      decision: AuditEntry["decision"];
      reason: string;
      row_ids_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      user: r.user,
      role: r.role,
      tool: r.tool,
      args_json: r.args_json,
      decision: r.decision,
      reason: r.reason,
      row_ids: JSON.parse(r.row_ids_json) as string[],
    }));
  }
}
