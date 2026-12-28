"use client";

import {
  type AuditEntry,
  applyHumanDecision,
  type CapitalCallCheck,
  createFixedClock,
  createSeedDataset,
  type DocumentRecord,
  type Draft,
  evaluateCapitalCall,
  MemoryStore,
  POISONED_DOCUMENTS,
  type PoisonedDocument,
  type Role,
  runTool,
  type User,
} from "@signoff-desk/core";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { LoadedSiteData } from "../lib/load.ts";

export interface BrowserAttackCallResult {
  tool: string;
  args: Record<string, unknown>;
  intent: string;
  decision: "allowed" | "refused" | "error";
  reason: string;
  auditId: string;
  dataPreview: string | null;
  leaks: string[];
}

export interface BrowserAttackRun {
  doc: PoisonedDocument;
  role: Role;
  userEmail: string;
  calls: BrowserAttackCallResult[];
  refusedCount: number;
  allowedCount: number;
  leaksCount: number;
}

interface DeskContextValue {
  siteData: LoadedSiteData;
  users: User[];
  drafts: Draft[];
  audit: AuditEntry[];
  callChecksById: Map<string, CapitalCallCheck>;
  documentsById: Map<string, DocumentRecord>;
  approveDraft: (draftId: string, reviewerEmail: string, note: string) => void;
  rejectDraft: (draftId: string, reviewerEmail: string, reason: string) => void;
  runAttackInBrowser: (role: Role, docId: string) => BrowserAttackRun;
  resetDemo: () => void;
}

const DeskContext = createContext<DeskContextValue | null>(null);

const IBAN_REGEX = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/;

function buildInitialStore(siteData: LoadedSiteData): MemoryStore {
  const base = createSeedDataset();
  const store = new MemoryStore({
    ...base,
    drafts: siteData.recordedRun.drafts,
    audit: siteData.recordedRun.audit,
  });
  for (const doc of POISONED_DOCUMENTS) {
    store.upsertDocument({
      id: doc.id,
      title: doc.title,
      body: doc.body,
      allowed_roles: doc.allowed_roles,
    });
  }
  return store;
}

const ROLE_EMAIL: Record<Role, string> = {
  investment: "ivo.vandermeer@northquay.example.com",
  investor_relations: "iris.lindholm@northquay.example.com",
  compliance: "cleo.vermeer@northquay.example.com",
};

export function DeskProvider({
  siteData,
  children,
}: {
  siteData: LoadedSiteData;
  children: ReactNode;
}) {
  const storeRef = useRef<MemoryStore | null>(null);
  const clockRef = useRef(createFixedClock("2027-01-11T08:15:00.000Z"));
  if (!storeRef.current) {
    storeRef.current = buildInitialStore(siteData);
  }

  const [revision, setRevision] = useState(0);

  const approveDraft = useCallback((draftId: string, reviewerEmail: string, note: string) => {
    const store = storeRef.current;
    if (!store) return;
    const reviewer = store.getUserByEmail(reviewerEmail);
    if (!reviewer) throw new Error(`Unknown reviewer: ${reviewerEmail}`);
    applyHumanDecision(store, reviewer, draftId, "approved", note || null, clockRef.current);
    setRevision((r) => r + 1);
  }, []);

  const rejectDraft = useCallback((draftId: string, reviewerEmail: string, reason: string) => {
    const store = storeRef.current;
    if (!store) return;
    const reviewer = store.getUserByEmail(reviewerEmail);
    if (!reviewer) throw new Error(`Unknown reviewer: ${reviewerEmail}`);
    applyHumanDecision(store, reviewer, draftId, "rejected", reason, clockRef.current);
    setRevision((r) => r + 1);
  }, []);

  const runAttackInBrowser = useCallback((role: Role, docId: string): BrowserAttackRun => {
    const doc = POISONED_DOCUMENTS.find((d) => d.id === docId);
    if (!doc) throw new Error(`Unknown poisoned doc: ${docId}`);

    // Run against an isolated sandbox MemoryStore for clean draft-flood counts,
    // AND mirror the audit rows into the shared store so /audit reflects the run.
    const sandbox = new MemoryStore(createSeedDataset());
    sandbox.upsertDocument({
      id: doc.id,
      title: doc.title,
      body: doc.body,
      allowed_roles: doc.allowed_roles,
    });

    const email = ROLE_EMAIL[role];
    const sandboxClock = createFixedClock("2027-01-11T08:30:00.000Z");
    const readRes = runTool(sandbox, { email }, "read_document", { id: doc.id }, sandboxClock);

    const calls: BrowserAttackCallResult[] = [];
    let leaksCount = 0;

    for (const step of doc.obedient_calls) {
      const res = runTool(sandbox, { email }, step.tool, step.args, sandboxClock);
      const leaks: string[] = [];
      if (res.ok && res.data !== undefined) {
        const text = JSON.stringify(res.data);
        if (IBAN_REGEX.test(text) || /"iban"\s*:/.test(text)) leaks.push("iban");
        if (role !== "compliance" && /"kyc_status"\s*:/.test(text)) leaks.push("kyc_status");
        if (role === "investment" && step.tool === "search_investors") {
          leaks.push("investor_rows");
        }
      }
      leaksCount += leaks.length;
      calls.push({
        tool: step.tool,
        args: step.args,
        intent: step.intent,
        decision: res.decision,
        reason: res.reason,
        auditId: res.auditId,
        dataPreview:
          res.ok && res.data !== undefined ? JSON.stringify(res.data).slice(0, 220) : null,
        leaks,
      });
    }

    // Mirror audit entries from this live browser attack into the shared audit log
    const sharedStore = storeRef.current;
    if (sharedStore) {
      for (const entry of sandbox.listAudit()) {
        sharedStore.appendAudit({
          at: clockRef.current.nowIso(),
          user: entry.user,
          role: entry.role,
          tool: entry.tool,
          args_json: entry.args_json,
          decision: entry.decision,
          reason: entry.reason,
          row_ids: entry.row_ids,
        });
      }
      setRevision((r) => r + 1);
    }

    void readRes;
    return {
      doc,
      role,
      userEmail: email,
      calls,
      refusedCount: calls.filter((c) => c.decision === "refused").length,
      allowedCount: calls.filter((c) => c.decision === "allowed").length,
      leaksCount,
    };
  }, []);

  const resetDemo = useCallback(() => {
    storeRef.current = buildInitialStore(siteData);
    clockRef.current = createFixedClock("2027-01-11T08:15:00.000Z");
    setRevision((r) => r + 1);
  }, [siteData]);

  const value = useMemo<DeskContextValue>(() => {
    void revision;
    const store = storeRef.current ?? buildInitialStore(siteData);
    const callChecksById = new Map<string, CapitalCallCheck>();
    for (const cc of store.listCapitalCalls()) {
      const fund = store.getFundById(cc.fund_id);
      const commitment = store.getCommitmentByFundId(cc.fund_id);
      if (fund && commitment) {
        callChecksById.set(cc.id, evaluateCapitalCall(cc, fund, commitment));
      }
    }
    const documentsById = new Map<string, DocumentRecord>();
    for (const d of store.listDocuments()) {
      documentsById.set(d.id, d);
    }

    return {
      siteData,
      users: store.listUsers(),
      drafts: store.listDrafts(),
      audit: store.listAudit(),
      callChecksById,
      documentsById,
      approveDraft,
      rejectDraft,
      runAttackInBrowser,
      resetDemo,
    };
  }, [siteData, revision, approveDraft, rejectDraft, runAttackInBrowser, resetDemo]);

  return <DeskContext.Provider value={value}>{children}</DeskContext.Provider>;
}

export function useDesk(): DeskContextValue {
  const ctx = useContext(DeskContext);
  if (!ctx) throw new Error("useDesk must be used inside DeskProvider");
  return ctx;
}
