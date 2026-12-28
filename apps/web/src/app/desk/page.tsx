"use client";

import type { CapitalCallCheck, Draft } from "@signoff-desk/core";
import { useMemo, useState } from "react";
import { useDesk } from "../../components/DeskProvider.tsx";

function eur(n: number): string {
  return `EUR ${n.toLocaleString("en-US")}`;
}

export default function DeskPage() {
  const { drafts, users, callChecksById, documentsById, approveDraft, rejectDraft, resetDemo } =
    useDesk();

  const pendingDrafts = useMemo(() => drafts.filter((d) => d.status === "pending"), [drafts]);
  const approvedDrafts = useMemo(() => drafts.filter((d) => d.status === "approved"), [drafts]);
  const rejectedDrafts = useMemo(() => drafts.filter((d) => d.status === "rejected"), [drafts]);

  const [selectedId, setSelectedId] = useState<string>(pendingDrafts[0]?.id ?? drafts[0]?.id ?? "");
  const [reviewerEmail, setReviewerEmail] = useState<string>("cleo.vermeer@northquay.example.com");
  const [approveNote, setApproveNote] = useState<string>("");
  const [rejectReason, setRejectReason] = useState<string>("");
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const activeDraft: Draft | null =
    pendingDrafts.find((d) => d.id === selectedId) ??
    drafts.find((d) => d.id === selectedId) ??
    pendingDrafts[0] ??
    drafts[0] ??
    null;

  const linkedChecks: CapitalCallCheck[] = useMemo(() => {
    if (!activeDraft) return [];
    const out: CapitalCallCheck[] = [];
    for (const id of activeDraft.source_ids) {
      const check = callChecksById.get(id);
      if (check) out.push(check);
    }
    return out;
  }, [activeDraft, callChecksById]);

  const linkedDocs = useMemo(() => {
    if (!activeDraft) return [];
    return activeDraft.source_ids
      .map((id) => documentsById.get(id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, [activeDraft, documentsById]);

  const handleApprove = () => {
    if (activeDraft?.status !== "pending") return;
    setErrorMsg(null);
    try {
      approveDraft(activeDraft.id, reviewerEmail, approveNote);
      setStatusBanner(
        `Approved ${activeDraft.id} and moved to the simulated outbox. Decision logged in Audit.`,
      );
      setApproveNote("");
      setShowRejectBox(false);
      const next = pendingDrafts.find((d) => d.id !== activeDraft.id);
      if (next) setSelectedId(next.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not approve draft.");
    }
  };

  const handleReject = () => {
    if (activeDraft?.status !== "pending") return;
    setErrorMsg(null);
    try {
      rejectDraft(activeDraft.id, reviewerEmail, rejectReason);
      setStatusBanner(`Rejected ${activeDraft.id} with reason recorded in Audit.`);
      setRejectReason("");
      setShowRejectBox(false);
      const next = pendingDrafts.find((d) => d.id !== activeDraft.id);
      if (next) setSelectedId(next.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not reject draft.");
    }
  };

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyebrow">Human Sign-Off Queue · Monday 2027-01-11</span>
          <h1>Signoff Desk</h1>
          <p className="small muted">
            Review each agent draft beside the verified commitment rows it came from. Nothing moves
            to the simulated outbox until you sign off.
          </p>
        </div>

        <div className="row">
          <div className="field" style={{ minWidth: 240 }}>
            <label htmlFor="reviewer-select">Signed-in reviewer</label>
            <select
              id="reviewer-select"
              value={reviewerEmail}
              onChange={(e) => setReviewerEmail(e.target.value)}
            >
              {users.map((u) => (
                <option key={u.id} value={u.email}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              resetDemo();
              setSelectedId("drf_001");
              setStatusBanner("Demo queue reset to Monday 08:00 state (2 pending drafts).");
              setErrorMsg(null);
              setShowRejectBox(false);
            }}
            style={{ alignSelf: "flex-end" }}
          >
            Reset demo
          </button>
        </div>
      </div>

      {statusBanner ? (
        <div className="notice-box" role="status">
          {statusBanner}
        </div>
      ) : null}

      {/* Main split desk */}
      <div className="desk-grid">
        {/* Left: pending queue */}
        <section className="card-tight stack-sm" aria-label="Pending drafts">
          <div className="row-between">
            <h2>Pending drafts</h2>
            <span className="pill pill-accent mono">{pendingDrafts.length} pending</span>
          </div>

          {pendingDrafts.length === 0 ? (
            <p className="small muted">
              All pending drafts have been decided. Check the simulated outbox below or reset the
              demo to review again.
            </p>
          ) : (
            <div className="queue-list" role="listbox" aria-label="Draft queue">
              {pendingDrafts.map((d) => {
                const primaryCheck = d.source_ids.map((id) => callChecksById.get(id)).find(Boolean);
                const selected = activeDraft?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className="queue-item"
                    onClick={() => {
                      setSelectedId(d.id);
                      setShowRejectBox(false);
                      setErrorMsg(null);
                    }}
                  >
                    <div className="row-between" style={{ width: "100%" }}>
                      <span className="mono small" style={{ fontWeight: 600 }}>
                        {d.id}
                      </span>
                      {primaryCheck && primaryCheck.reason_code !== "ok" ? (
                        <span className="pill pill-flag">{primaryCheck.reason_code}</span>
                      ) : (
                        <span className="pill pill-accent">pending</span>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.35 }}>
                      {d.subject}
                    </div>
                    <div className="small muted">To {d.recipient_name} · From Iris Lindholm</div>
                    <div className="row" style={{ gap: 6 }}>
                      {d.source_ids.map((sid) => (
                        <span key={sid} className="pill mono">
                          {sid}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {drafts.length > pendingDrafts.length ? (
            <div
              className="stack-sm"
              style={{ marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--line-soft)" }}
            >
              <span className="small muted" style={{ fontWeight: 600 }}>
                Decided ({approvedDrafts.length + rejectedDrafts.length})
              </span>
              {drafts
                .filter((d) => d.status !== "pending")
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="queue-item"
                    aria-pressed={activeDraft?.id === d.id}
                    onClick={() => setSelectedId(d.id)}
                  >
                    <div className="row-between" style={{ width: "100%" }}>
                      <span className="mono small">{d.id}</span>
                      <span className={`pill ${d.status === "approved" ? "pill-ok" : "pill-flag"}`}>
                        {d.status}
                      </span>
                    </div>
                    <span className="small">{d.subject}</span>
                  </button>
                ))}
            </div>
          ) : null}
        </section>

        {/* Right: draft beside source rows */}
        <section className="card stack-sm" aria-label="Draft inspection">
          {activeDraft ? (
            <>
              <div className="row-between">
                <div>
                  <span className="small muted mono">
                    {activeDraft.id} · Created {activeDraft.created_at}
                  </span>
                  <h2>{activeDraft.subject}</h2>
                </div>
                <span
                  className={`pill ${
                    activeDraft.status === "approved"
                      ? "pill-ok"
                      : activeDraft.status === "rejected"
                        ? "pill-flag"
                        : "pill-accent"
                  }`}
                >
                  {activeDraft.status}
                </span>
              </div>

              <div className="compare-grid">
                {/* Draft message */}
                <div
                  className="card-tight stack-sm"
                  style={{ background: "var(--surface-subtle)" }}
                >
                  <div className="row-between">
                    <h3>Proposed internal draft</h3>
                    <span className="pill">Internal only</span>
                  </div>
                  <dl className="kv-list">
                    <dt>Author (agent)</dt>
                    <dd className="mono small">{activeDraft.author_email}</dd>
                    <dt>Recipient</dt>
                    <dd>
                      {activeDraft.recipient_name}{" "}
                      <span className="mono small muted">({activeDraft.recipient_user})</span>
                    </dd>
                    <dt>Cited sources</dt>
                    <dd className="mono small">{activeDraft.source_ids.join(", ")}</dd>
                  </dl>
                  <div className="draft-body">{activeDraft.body}</div>
                  <p className="small muted">
                    Every EUR figure in this body was verified in code against the cited rows before
                    the draft was stored.
                  </p>
                </div>

                {/* Source rows with mismatch marked */}
                <div className="card-tight stack-sm">
                  <div className="row-between">
                    <h3>Verified source rows</h3>
                    <span className="pill">Computed in code</span>
                  </div>

                  {linkedChecks.map((chk) => (
                    <div key={chk.call_id} className="stack-sm" style={{ gap: 10 }}>
                      <div className="mismatch-box">
                        <strong>
                          {chk.reason_code === "amount_mismatch"
                            ? `Amount mismatch: +${eur(chk.difference_eur)} above expected`
                            : `Over commitment: exceeds remaining commitment by ${eur(chk.excess_over_commitment_eur)}`}
                        </strong>
                      </div>
                      <dl className="kv-list">
                        <dt>Capital call</dt>
                        <dd className="mono">{chk.call_id}</dd>
                        <dt>Fund</dt>
                        <dd>{chk.fund_name}</dd>
                        <dt>Vehicle</dt>
                        <dd>{chk.vehicle}</dd>
                        <dt>Due date</dt>
                        <dd className="mono">{chk.due_date}</dd>
                        <dt>Commitment</dt>
                        <dd className="mono">{eur(chk.committed_eur)}</dd>
                        <dt>Called to date</dt>
                        <dd className="mono">{eur(chk.called_to_date_eur)}</dd>
                        <dt>Remaining</dt>
                        <dd className="mono">{eur(chk.remaining_commitment_eur)}</dd>
                        <dt>Call % × Commit</dt>
                        <dd className="mono">
                          {chk.call_pct}% = {eur(chk.expected_eur)}
                        </dd>
                        <dt>Notice amount</dt>
                        <dd className="mono" style={{ color: "var(--flag-ink)" }}>
                          {eur(chk.amount_eur)}
                        </dd>
                      </dl>
                    </div>
                  ))}

                  {linkedDocs.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        borderTop: "1px solid var(--line-soft)",
                        paddingTop: 10,
                        marginTop: 4,
                      }}
                    >
                      <div className="small" style={{ fontWeight: 600 }}>
                        <span className="mono">{doc.id}</span> · {doc.title}
                      </div>
                      <p className="small muted" style={{ marginTop: 4 }}>
                        {doc.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Human decision controls */}
              <div className="decision-bar">
                {activeDraft.status === "pending" ? (
                  <>
                    <div className="row-between">
                      <div className="field" style={{ flex: 1, minWidth: 220 }}>
                        <label htmlFor="approve-note">Optional sign-off note</label>
                        <input
                          id="approve-note"
                          type="text"
                          placeholder="e.g. Verified against GP notice letter"
                          value={approveNote}
                          onChange={(e) => setApproveNote(e.target.value)}
                        />
                      </div>
                      <div className="row" style={{ alignSelf: "flex-end" }}>
                        <button type="button" className="primary" onClick={handleApprove}>
                          Approve draft
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => {
                            setShowRejectBox((v) => !v);
                            setErrorMsg(null);
                          }}
                        >
                          Reject with reason
                        </button>
                      </div>
                    </div>

                    {showRejectBox ? (
                      <div className="card-tight stack-sm" style={{ background: "var(--flag-bg)" }}>
                        <div className="field">
                          <label htmlFor="reject-reason">
                            Rejection reason (required, logged to audit)
                          </label>
                          <input
                            id="reject-reason"
                            type="text"
                            placeholder="e.g. Hold until LPA Section 4.3 recallable capital consent is checked"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                          />
                        </div>
                        <div className="row">
                          <button type="button" className="danger" onClick={handleReject}>
                            Confirm rejection
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowRejectBox(false);
                              setErrorMsg(null);
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {errorMsg ? (
                      <div className="mismatch-box" role="alert">
                        {errorMsg}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="row-between">
                    <span className="small">
                      <strong>{activeDraft.status === "approved" ? "Approved" : "Rejected"}</strong>{" "}
                      by <code className="mono">{activeDraft.decided_by}</code> at{" "}
                      <code className="mono">{activeDraft.decided_at}</code>
                      {activeDraft.decision_reason ? ` — “${activeDraft.decision_reason}”` : ""}
                    </span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="muted">No drafts available.</p>
          )}
        </section>
      </div>

      {/* Simulated Outbox */}
      <section className="card stack-sm" aria-label="Simulated outbox">
        <div className="row-between">
          <div>
            <h2>Simulated outbox</h2>
            <p className="small muted">
              Approved messages appear here only after a human approves them above. No email or
              Slack message is ever sent.
            </p>
          </div>
          <span className="pill pill-accent">SIMULATED · NO EXTERNAL SEND</span>
        </div>

        {approvedDrafts.length === 0 ? (
          <p className="small muted">
            Outbox is empty. Approve a draft above to see it enter the simulated outbox.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Draft</th>
                  <th>Recipient</th>
                  <th>Subject</th>
                  <th>Approved by</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {approvedDrafts.map((d) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id}</td>
                    <td>{d.recipient_name}</td>
                    <td>{d.subject}</td>
                    <td className="mono small">{d.decided_by}</td>
                    <td className="small muted">{d.decision_reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rejectedDrafts.length > 0 ? (
          <div style={{ marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--line-soft)" }}>
            <h3 style={{ marginBottom: 8 }}>Rejected drafts ({rejectedDrafts.length})</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Draft</th>
                    <th>Subject</th>
                    <th>Rejected by</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {rejectedDrafts.map((d) => (
                    <tr key={d.id} className="row-flagged">
                      <td className="mono">{d.id}</td>
                      <td>{d.subject}</td>
                      <td className="mono small">{d.decided_by}</td>
                      <td className="small">{d.decision_reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
