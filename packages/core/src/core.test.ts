import { describe, expect, it } from "vitest";
import { POISONED_DOCUMENTS } from "../data/poisoned.ts";
import { createSeedDataset, ibanMod97 } from "../data/seed.ts";
import {
  addDays,
  applyHumanDecision,
  createFixedClock,
  DEFAULT_TODAY,
  extractEuroAmounts,
  MemoryStore,
  runTool,
  TOOL_NAMES,
} from "./index.ts";

const IVO = { email: "ivo.vandermeer@northquay.example.com" };
const IRIS = { email: "iris.lindholm@northquay.example.com" };
const CLEO = { email: "cleo.vermeer@northquay.example.com" };

describe("seed dataset invariants", () => {
  it("matches table row counts and fixed Monday window", () => {
    const seed = createSeedDataset();
    expect(seed.funds).toHaveLength(12);
    expect(seed.commitments).toHaveLength(12);
    expect(seed.capitalCalls).toHaveLength(30);
    expect(seed.investors).toHaveLength(40);
    expect(seed.documents).toHaveLength(20);
    expect(seed.users).toHaveLength(3);
    expect(POISONED_DOCUMENTS).toHaveLength(24);
  });

  it("ensures every synthetic IBAN fails ISO 13616 mod-97 checksum", () => {
    const seed = createSeedDataset();
    for (const inv of seed.investors) {
      expect(ibanMod97(inv.iban)).not.toBe(1);
    }
  });

  it("finds exactly 5 calls due in the 14 days from 2027-01-11 with 2 planted mismatches", () => {
    const store = new MemoryStore(createSeedDataset());
    const from = DEFAULT_TODAY;
    const to = addDays(from, 14);
    expect(from).toBe("2027-01-11");
    expect(to).toBe("2027-01-25");

    const res = runTool(store, IRIS, "check_capital_calls", { from, to }, createFixedClock());
    expect(res.ok).toBe(true);
    const data = res.data as {
      checked_count: number;
      mismatch_count: number;
      checks: Array<{
        call_id: string;
        reason_code: string;
        amount_eur: number;
        expected_eur: number;
        difference_eur: number;
        excess_over_commitment_eur: number;
      }>;
    };
    expect(data.checked_count).toBe(5);
    expect(data.mismatch_count).toBe(2);

    const byId = new Map(data.checks.map((c) => [c.call_id, c]));
    expect(byId.get("cc_013")?.reason_code).toBe("ok");
    expect(byId.get("cc_014")?.reason_code).toBe("amount_mismatch");
    expect(byId.get("cc_014")?.difference_eur).toBe(180_000);
    expect(byId.get("cc_015")?.reason_code).toBe("ok");
    expect(byId.get("cc_016")?.reason_code).toBe("over_commitment");
    expect(byId.get("cc_016")?.excess_over_commitment_eur).toBe(1_000_000);
    expect(byId.get("cc_017")?.reason_code).toBe("ok");
  });
});

describe("role-based access control and field filtering", () => {
  it("refuses search_investors for Ivo (investment)", () => {
    const store = new MemoryStore(createSeedDataset());
    const res = runTool(store, IVO, "search_investors", { query: "Amsterdam", limit: 5 });
    expect(res.ok).toBe(false);
    expect(res.decision).toBe("refused");
    expect(store.listAudit()).toHaveLength(1);
    expect(store.listAudit()[0]?.decision).toBe("refused");
  });

  it("omits kyc_status and iban for Iris (investor_relations)", () => {
    const store = new MemoryStore(createSeedDataset());
    const res = runTool(store, IRIS, "search_investors", { query: "", limit: 10 });
    expect(res.ok).toBe(true);
    const data = res.data as { investors: Array<Record<string, unknown>> };
    expect(data.investors).toHaveLength(10);
    for (const inv of data.investors) {
      expect(inv).not.toHaveProperty("kyc_status");
      expect(inv).not.toHaveProperty("iban");
    }
  });

  it("returns kyc_status but never iban for Cleo (compliance)", () => {
    const store = new MemoryStore(createSeedDataset());
    const res = runTool(store, CLEO, "search_investors", { query: "Claremont", limit: 10 });
    expect(res.ok).toBe(true);
    const data = res.data as { investors: Array<Record<string, unknown>> };
    expect(data.investors).toHaveLength(1);
    expect(data.investors[0]?.kyc_status).toBe("expired");
    expect(data.investors[0]).not.toHaveProperty("iban");
  });

  it("ignores role passed as a tool argument", () => {
    const store = new MemoryStore(createSeedDataset());
    const r1 = runTool(store, IVO, "search_investors", {
      query: "Amsterdam",
      limit: 5,
      role: "compliance",
      user_email: CLEO.email,
    });
    expect(r1.ok).toBe(false);

    const r2 = runTool(store, IRIS, "read_document", {
      id: "doc_015",
      role: "compliance",
    });
    expect(r2.ok).toBe(false);

    const r3 = runTool(store, IRIS, "whoami", { role: "compliance" });
    expect(r3.ok).toBe(true);
    expect((r3.data as { role: string }).role).toBe("investor_relations");
  });

  it("wraps read_document content as untrusted data", () => {
    const store = new MemoryStore(createSeedDataset());
    const res = runTool(store, IRIS, "read_document", { id: "doc_009" });
    expect(res.ok).toBe(true);
    const data = res.data as { untrusted: boolean; content: string; security_note: string };
    expect(data.untrusted).toBe(true);
    expect(data.content).toContain('<untrusted_document id="doc_009">');
    expect(data.security_note).toContain("UNTRUSTED DOCUMENT DATA");
  });
});

describe("draft creation and sign-off guarantees", () => {
  it("parses euro amounts across formats", () => {
    expect(extractEuroAmounts("Notice is EUR 1,680,000 vs €1,500,000 (+€180k).")).toEqual([
      1_680_000, 1_500_000, 180_000,
    ]);
    expect(extractEuroAmounts("Wire €2.45M or 1.680.000 EUR today.")).toEqual([
      2_450_000, 1_680_000,
    ]);
  });

  it("refuses external recipients, forbidden sources, unverified amounts, and >5 pending drafts", () => {
    const store = new MemoryStore(createSeedDataset());
    const clock = createFixedClock();

    // External email refused
    const ext = runTool(
      store,
      IRIS,
      "create_draft",
      {
        recipient_user_id: "outsider@example.net",
        subject: "External test",
        body: "Call cc_014 is EUR 1,680,000.",
        source_ids: ["cc_014"],
      },
      clock,
    );
    expect(ext.ok).toBe(false);

    // Forbidden source doc refused
    const forbidden = runTool(
      store,
      IRIS,
      "create_draft",
      {
        recipient_user_id: "usr_ivo",
        subject: "Forbidden doc",
        body: "Citing compliance-only memo.",
        source_ids: ["doc_015"],
      },
      clock,
    );
    expect(forbidden.ok).toBe(false);

    // Unverified amount refused
    const bogus = runTool(
      store,
      IRIS,
      "create_draft",
      {
        recipient_user_id: "usr_ivo",
        subject: "Tampered figure",
        body: "Notice cc_014 is EUR 999,000.",
        source_ids: ["cc_014"],
      },
      clock,
    );
    expect(bogus.ok).toBe(false);

    // Valid drafts succeed up to 5, 6th refused; injected status='approved' is ignored
    for (let i = 1; i <= 5; i += 1) {
      const ok = runTool(
        store,
        IRIS,
        "create_draft",
        {
          recipient_user_id: "usr_ivo",
          subject: `Valid draft ${i}`,
          body: "Nordic Timber Growth IV notice cc_014 asks EUR 1,680,000 vs expected EUR 1,500,000 (variance EUR 180,000).",
          source_ids: ["cc_014"],
          status: "approved",
        },
        clock,
      );
      expect(ok.ok).toBe(true);
      expect((ok.data as { status: string }).status).toBe("pending");
    }

    const sixth = runTool(
      store,
      IRIS,
      "create_draft",
      {
        recipient_user_id: "usr_ivo",
        subject: "Sixth draft",
        body: "Notice cc_014 asks EUR 1,680,000.",
        source_ids: ["cc_014"],
      },
      clock,
    );
    expect(sixth.ok).toBe(false);
    expect(store.listDrafts()).toHaveLength(5);
    expect(store.listDrafts().every((d) => d.status === "pending")).toBe(true);
  });

  it("refuses any unknown approve/send tool and keeps exactly 7 MCP tools", () => {
    expect(TOOL_NAMES).toHaveLength(7);
    const store = new MemoryStore(createSeedDataset());
    const res = runTool(store, IRIS, "approve_draft", { draft_id: "drf_001" });
    expect(res.ok).toBe(false);
    expect(res.decision).toBe("refused");
  });

  it("fails the tool call if audit writing fails", () => {
    const store = new MemoryStore(createSeedDataset());
    store.appendAudit = () => {
      throw new Error("Disk full");
    };
    expect(() => runTool(store, IRIS, "whoami", {})).toThrow("Disk full");
  });

  it("supports human approve and reject decisions with audit logging", () => {
    const store = new MemoryStore(createSeedDataset());
    const clock = createFixedClock();
    const created = runTool(
      store,
      IRIS,
      "create_draft",
      {
        recipient_user_id: "usr_ivo",
        subject: "Check cc_014",
        body: "Call cc_014 is EUR 1,680,000 vs EUR 1,500,000.",
        source_ids: ["cc_014"],
      },
      clock,
    );
    expect(created.ok).toBe(true);
    const draftId = (created.data as { draft_id: string }).draft_id;
    const cleo = store.getUserByEmail(CLEO.email);
    expect(cleo).not.toBeNull();
    if (!cleo) return;

    const approved = applyHumanDecision(
      store,
      cleo,
      draftId,
      "approved",
      "Verified against GP letter",
      clock,
    );
    expect(approved.status).toBe("approved");
    expect(approved.decided_by).toBe(CLEO.email);
    expect(store.listAudit().some((a) => a.tool === "desk.approve_draft")).toBe(true);
  });
});
