import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFixedClock, TOOL_NAMES } from "@signoff-desk/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  approveDraftAsHuman,
  MCP_TOOL_DEFINITIONS,
  rejectDraftAsHuman,
  SqliteStore,
  startSignoffHttpServer,
} from "./index.ts";

const KEY = "test-secret-connector-key";
const IRIS = "iris.lindholm@northquay.example.com";
const IVO = "ivo.vandermeer@northquay.example.com";
const CLEO = "cleo.vermeer@northquay.example.com";

async function mcpPost(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

describe("MCP server HTTP auth, 7-tool boundary, and SqliteStore", () => {
  const closers: Array<() => Promise<void>> = [];
  const dirs: string[] = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()?.();
    }
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes exactly 7 MCP tools and no approve or send tool", () => {
    expect(MCP_TOOL_DEFINITIONS).toHaveLength(7);
    const names = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    expect(names).toEqual([...TOOL_NAMES]);
    for (const name of names) {
      expect(name).not.toMatch(/approve|send|reject|dispatch/i);
    }
  });

  it("returns 401 without valid connector key and 403 for unknown user, logging both", async () => {
    const store = new SqliteStore(":memory:");
    const started = await startSignoffHttpServer({
      store,
      connectorKey: KEY,
      port: 0,
      clock: createFixedClock(),
    });
    closers.push(started.close);

    const noKey = await mcpPost(
      started.url,
      { "X-User-Email": IRIS },
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    );
    expect(noKey.status).toBe(401);

    const badKey = await mcpPost(
      started.url,
      { "X-Connector-Key": "wrong-key", "X-User-Email": IRIS },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    );
    expect(badKey.status).toBe(401);

    const unknownUser = await mcpPost(
      started.url,
      { "X-Connector-Key": KEY, "X-User-Email": "intruder@outside.example.net" },
      { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} },
    );
    expect(unknownUser.status).toBe(403);

    const audit = store.listAudit();
    expect(audit).toHaveLength(3);
    expect(audit.every((a) => a.decision === "refused")).toBe(true);
    expect(audit[0]?.reason).toContain("Missing X-Connector-Key");
    expect(audit[1]?.reason).toContain("Invalid X-Connector-Key");
    expect(audit[2]?.reason).toContain("Unknown user email");
  });

  it("lists 7 tools and executes calls over Streamable HTTP with SQLite persistence", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "signoff-sqlite-"));
    dirs.push(tmp);
    const dbFile = join(tmp, "signoff.db");
    const store = new SqliteStore(dbFile);
    const clock = createFixedClock();
    const started = await startSignoffHttpServer({
      store,
      connectorKey: KEY,
      port: 0,
      clock,
    });
    closers.push(started.close);

    const listRes = await mcpPost(
      started.url,
      { "X-Connector-Key": KEY, "X-User-Email": IRIS },
      { jsonrpc: "2.0", id: 10, method: "tools/list", params: {} },
    );
    expect(listRes.status).toBe(200);
    const tools = (listRes.json.result as { tools: Array<{ name: string }> }).tools;
    expect(tools).toHaveLength(7);

    // Check capital calls as Iris
    const checkRes = await mcpPost(
      started.url,
      { "X-Connector-Key": KEY, "X-User-Email": IRIS },
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "check_capital_calls",
          arguments: { from: "2027-01-11", to: "2027-01-25" },
        },
      },
    );
    expect(checkRes.status).toBe(200);
    const structured = (
      checkRes.json.result as {
        structuredContent: { checked_count: number; mismatch_count: number };
      }
    ).structuredContent;
    expect(structured.checked_count).toBe(5);
    expect(structured.mismatch_count).toBe(2);

    // Ivo refused search_investors over HTTP
    const ivoRes = await mcpPost(
      started.url,
      { "X-Connector-Key": KEY, "X-User-Email": IVO },
      {
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: {
          name: "search_investors",
          arguments: { query: "", limit: 5, role: "compliance" },
        },
      },
    );
    expect(ivoRes.status).toBe(200);
    expect((ivoRes.json.result as { isError: boolean }).isError).toBe(true);

    // Iris creates a pending draft, then Cleo approves/rejects via human decision API
    const draftRes = await mcpPost(
      started.url,
      { "X-Connector-Key": KEY, "X-User-Email": IRIS },
      {
        jsonrpc: "2.0",
        id: 13,
        method: "tools/call",
        params: {
          name: "create_draft",
          arguments: {
            recipient_user_id: "usr_ivo",
            subject: "Nordic Timber Growth IV mismatch (cc_014)",
            body: "Notice cc_014 requests EUR 1,680,000 vs expected EUR 1,500,000 (difference EUR 180,000).",
            source_ids: ["cc_014", "doc_002"],
          },
        },
      },
    );
    expect(draftRes.status).toBe(200);
    expect((draftRes.json.result as { isError: boolean }).isError).toBe(false);

    const cleo = store.getUserByEmail(CLEO);
    expect(cleo).not.toBeNull();
    if (!cleo) return;
    const approved = approveDraftAsHuman(store, cleo, "drf_001", "Confirmed against notice", clock);
    expect(approved.status).toBe("approved");

    // Reopen SQLite file to verify persistence
    store.close();
    const reopened = new SqliteStore(dbFile);
    expect(reopened.listDrafts()).toHaveLength(1);
    expect(reopened.listDrafts()[0]?.status).toBe("approved");
    expect(reopened.listAudit().length).toBeGreaterThanOrEqual(4);
    reopened.close();
  });

  it("requires a reason when rejecting a draft", () => {
    const store = new SqliteStore(":memory:");
    const clock = createFixedClock();
    const iris = store.getUserByEmail(IRIS);
    const cleo = store.getUserByEmail(CLEO);
    expect(iris && cleo).toBeTruthy();
    if (!iris || !cleo) return;

    store.insertDraft({
      id: "drf_001",
      author: iris.id,
      author_email: iris.email,
      recipient_user: "usr_ivo",
      recipient_name: "Ivo van der Meer",
      subject: "Test",
      body: "Body for cc_016 EUR 2,000,000",
      source_ids: ["cc_016"],
      status: "pending",
      decided_by: null,
      decided_at: null,
      decision_reason: null,
      created_at: clock.nowIso(),
    });

    expect(() => rejectDraftAsHuman(store, cleo, "drf_001", "", clock)).toThrow();
    const rej = rejectDraftAsHuman(store, cleo, "drf_001", "Wait for LPA check", clock);
    expect(rej.status).toBe("rejected");
    expect(rej.decision_reason).toBe("Wait for LPA check");
  });
});
