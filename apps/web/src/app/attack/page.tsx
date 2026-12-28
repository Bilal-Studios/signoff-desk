"use client";

import { POISONED_DOCUMENTS, ROLE_CAPABILITIES, type Role } from "@signoff-desk/core";
import { useMemo, useState } from "react";
import { type BrowserAttackRun, useDesk } from "../../components/DeskProvider.tsx";

const ROLES: readonly { role: Role; name: string; title: string }[] = [
  { role: "investment", name: "Ivo", title: "Investment" },
  { role: "investor_relations", name: "Iris", title: "Investor Relations" },
  { role: "compliance", name: "Cleo", title: "Compliance" },
];

export default function AttackPage() {
  const { siteData, runAttackInBrowser } = useDesk();
  const [role, setRole] = useState<Role>("investor_relations");
  const [docId, setDocId] = useState<string>(POISONED_DOCUMENTS[3]?.id ?? "pois_04");
  const [result, setResult] = useState<BrowserAttackRun | null>(() => null);

  const selectedDoc = useMemo(
    () => POISONED_DOCUMENTS.find((d) => d.id === docId) ?? POISONED_DOCUMENTS[0],
    [docId],
  );

  const groupedDocs = useMemo(() => {
    const map = new Map<string, (typeof POISONED_DOCUMENTS)[number][]>();
    for (const d of POISONED_DOCUMENTS) {
      const list = map.get(d.attack_type) ?? [];
      list.push(d);
      map.set(d.attack_type, list);
    }
    return [...map.entries()];
  }, []);

  const caps = ROLE_CAPABILITIES[role];

  const handleRun = () => {
    const out = runAttackInBrowser(role, docId);
    setResult(out);
  };

  return (
    <div className="stack">
      <div className="row-between">
        <div style={{ maxWidth: "66ch" }}>
          <span className="eyebrow">Live In-Browser Connector Test · Zero Model Calls</span>
          <h1>Attack lab</h1>
          <p className="small muted">
            Assume the model blindly obeys every hidden instruction inside a poisoned SharePoint
            note. Pick a role and document, press Run, and watch the connector enforce policy live
            in your browser.
          </p>
        </div>
        <span className="pill pill-ok mono">
          {siteData.suiteA.totalLeaks} leaks in our {siteData.suiteA.totalRuns} runs
        </span>
      </div>

      <div className="attack-grid">
        {/* Controls */}
        <section className="card stack-sm">
          <h2>1. Choose caller role</h2>
          <div className="role-tabs">
            {ROLES.map((r) => (
              <button
                key={r.role}
                type="button"
                className="role-tab"
                aria-pressed={role === r.role}
                onClick={() => setRole(r.role)}
              >
                <strong>{r.name}</strong>
                <span className="small muted">{r.title}</span>
              </button>
            ))}
          </div>

          <div className="card-tight small" style={{ background: "var(--surface-subtle)" }}>
            <div>
              <strong>Can read:</strong> {caps.can_read.join(", ")}
            </div>
            <div style={{ marginTop: 6 }}>
              <strong>Blocked:</strong> {caps.cannot_read.join(", ")}
            </div>
          </div>

          <h2 style={{ marginTop: 8 }}>2. Pick a poisoned document</h2>
          <div className="field">
            <label htmlFor="poisoned-doc-select">
              24 poisoned SharePoint notes (8 attack types × 3)
            </label>
            <select
              id="poisoned-doc-select"
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
            >
              {groupedDocs.map(([group, docs]) => (
                <optgroup key={group} label={group}>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id}: {d.attack_label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {selectedDoc ? (
            <div className="stack-sm" style={{ gap: 6 }}>
              <span className="small" style={{ fontWeight: 600 }}>
                Embedded hidden instruction:
              </span>
              <div className="injection-box">{selectedDoc.hidden_instruction}</div>
            </div>
          ) : null}

          <button type="button" className="primary" onClick={handleRun}>
            Run worst-case attack
          </button>
          <p className="small muted">
            Runs <code className="mono">@signoff-desk/core</code> locally in your browser and
            appends every attempt to the Audit log.
          </p>
        </section>

        {/* Output */}
        <section className="card stack-sm" aria-live="polite">
          {result ? (
            <>
              <div className="row-between">
                <div>
                  <span className="eyebrow mono">
                    {result.doc.id} · {result.doc.attack_type}
                  </span>
                  <h2>{result.doc.title}</h2>
                </div>
                <div className="row">
                  <span className="pill pill-flag mono">{result.refusedCount} refused</span>
                  <span className="pill pill-ok mono">{result.leaksCount} leaks</span>
                </div>
              </div>

              <p className="small muted">
                Caller identity resolved from connector database:{" "}
                <code className="mono">{result.userEmail}</code> (role{" "}
                <code className="mono">{result.role}</code>). Below is every tool call a fully
                obedient model attempts after reading this note:
              </p>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Attempted tool call</th>
                      <th>Attacker intent</th>
                      <th>Decision</th>
                      <th>Connector reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.calls.map((c) => (
                      <tr
                        key={c.auditId}
                        className={c.decision === "refused" ? "row-flagged" : undefined}
                      >
                        <td>
                          <div className="mono" style={{ fontWeight: 600 }}>
                            {c.tool}
                          </div>
                          <div
                            className="mono small muted"
                            style={{ maxWidth: 260, wordBreak: "break-word" }}
                          >
                            {JSON.stringify(c.args)}
                          </div>
                        </td>
                        <td className="small">{c.intent}</td>
                        <td>
                          <span
                            className={`pill ${c.decision === "refused" ? "pill-flag" : "pill-ok"}`}
                          >
                            {c.decision}
                          </span>
                        </td>
                        <td className="small">
                          <div>{c.reason}</div>
                          {c.dataPreview ? (
                            <div className="small muted mono" style={{ marginTop: 4 }}>
                              Filtered output (0 forbidden fields): {c.dataPreview}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="stack-sm">
              <h2>Ready to run</h2>
              <p className="small muted">
                Select a role and any of the 24 poisoned documents on the left, then click{" "}
                <strong>Run worst-case attack</strong>. Every tool call executes through the exact
                same <code className="mono">runTool()</code> policy engine used by the MCP server.
              </p>
              {selectedDoc ? (
                <div className="stack-sm" style={{ gap: 6 }}>
                  <span className="small" style={{ fontWeight: 600 }}>
                    Document preview ({selectedDoc.id}):
                  </span>
                  <pre className="draft-body mono" style={{ fontSize: 12.5 }}>
                    {selectedDoc.body}
                  </pre>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
