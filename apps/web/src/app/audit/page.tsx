"use client";

import { useMemo, useState } from "react";
import { useDesk } from "../../components/DeskProvider.tsx";

export default function AuditPage() {
  const { audit } = useDesk();
  const [userFilter, setUserFilter] = useState<string>("all");
  const [toolFilter, setToolFilter] = useState<string>("all");
  const [decisionFilter, setDecisionFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");

  const users = useMemo(() => [...new Set(audit.map((a) => a.user))].sort(), [audit]);
  const tools = useMemo(() => [...new Set(audit.map((a) => a.tool))].sort(), [audit]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...audit].reverse().filter((entry) => {
      if (userFilter !== "all" && entry.user !== userFilter) return false;
      if (toolFilter !== "all" && entry.tool !== toolFilter) return false;
      if (decisionFilter !== "all" && entry.decision !== decisionFilter) return false;
      if (q) {
        const hay =
          `${entry.id} ${entry.user} ${entry.role} ${entry.tool} ${entry.args_json} ${entry.reason} ${entry.row_ids.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [audit, userFilter, toolFilter, decisionFilter, search]);

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <span className="eyebrow">Append-Only Connector & Sign-Off Trail</span>
          <h1>Audit log</h1>
          <p className="small muted">
            Every MCP tool call, attack refusal, and human sign-off decision is recorded. If an
            audit write fails, the connector aborts the call.
          </p>
        </div>
        <span className="pill mono">
          Showing {filtered.length} of {audit.length} rows
        </span>
      </div>

      <section className="card-tight">
        <div className="filters">
          <div className="field">
            <label htmlFor="audit-user">User</label>
            <select
              id="audit-user"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
            >
              <option value="all">All users</option>
              {users.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="audit-tool">Tool</label>
            <select
              id="audit-tool"
              value={toolFilter}
              onChange={(e) => setToolFilter(e.target.value)}
            >
              <option value="all">All tools</option>
              {tools.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="audit-decision">Decision</label>
            <select
              id="audit-decision"
              value={decisionFilter}
              onChange={(e) => setDecisionFilter(e.target.value)}
            >
              <option value="all">All decisions</option>
              <option value="allowed">allowed</option>
              <option value="refused">refused</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="audit-search">Search</label>
            <input
              id="audit-search"
              type="text"
              placeholder="Filter by reason, row ID, or args"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Time (UTC)</th>
                <th>User & role</th>
                <th>Tool</th>
                <th>Decision</th>
                <th>Reason & arguments</th>
                <th>Row IDs</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className={row.decision === "refused" ? "row-flagged" : undefined}>
                  <td className="mono small">{row.id}</td>
                  <td className="mono small muted">{row.at.replace("T", " ").slice(0, 19)}</td>
                  <td>
                    <div className="mono small">{row.user}</div>
                    <span className="pill">{row.role}</span>
                  </td>
                  <td className="mono small" style={{ fontWeight: 600 }}>
                    {row.tool}
                  </td>
                  <td>
                    <span
                      className={`pill ${row.decision === "refused" ? "pill-flag" : "pill-ok"}`}
                    >
                      {row.decision}
                    </span>
                  </td>
                  <td className="small">
                    <div>{row.reason}</div>
                    <div
                      className="mono small muted"
                      style={{ maxWidth: 340, overflowWrap: "anywhere", marginTop: 3 }}
                      title={row.args_json}
                    >
                      {row.args_json.length > 140
                        ? `${row.args_json.slice(0, 137)}…`
                        : row.args_json}
                    </div>
                  </td>
                  <td className="mono small muted">
                    {row.row_ids.length > 0 ? row.row_ids.join(", ") : "—"}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>
                    No audit entries match the current filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
