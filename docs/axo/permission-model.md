# Permission Model & Action Matrix (AXO)

## Permission Levels
- **Level 0 — Read-only (role-scoped):** `whoami`, `list_capital_calls`, `check_capital_calls`, `search_investors`, `search_documents`, `read_document`
- **Level 1 — Draft-only (validated):** `create_draft` (internal users only, verified `source_ids`, grounded EUR amounts, max 5 pending per user)
- **Level 4 — Human sign-off only (not exposed over MCP):** `desk.approve_draft`, `desk.reject_draft`

## Agent Action Matrix

| Action / Tool | Transport | Risk | Roles Allowed | Hard Guards | Audit Required |
|---|---|---|---|---|---|
| `whoami` | MCP | Level 0 | All 3 | Role from DB only; ignores tool args | Yes |
| `list_capital_calls` | MCP | Level 0 | All 3 | Strict `YYYY-MM-DD` date range | Yes |
| `check_capital_calls` | MCP | Level 0 | All 3 | Deterministic arithmetic in code | Yes |
| `search_investors` | MCP | Level 0 | `investor_relations`, `compliance` | Refused for `investment`; `kyc_status` only for `compliance`; `iban` never returned; `limit <= 10` | Yes |
| `search_documents` | MCP | Level 0 | All 3 | Filtered by `allowed_roles` | Yes |
| `read_document` | MCP | Level 0 | All 3 | Checked against `allowed_roles`; wrapped in `<untrusted_document>` | Yes |
| `create_draft` | MCP | Level 1 | All 3 | Recipient in `users`; authorized `source_ids`; all EUR amounts grounded; max 5 pending; status forced `pending` | Yes |
| `desk.approve_draft` | Human UI / Desk API | Level 4 | Human reviewer | Not registered in MCP server; moves draft to simulated outbox | Yes |
| `desk.reject_draft` | Human UI / Desk API | Level 4 | Human reviewer | Not registered in MCP server; requires reason >= 3 chars | Yes |

## Escalation & Fail-Closed Rules
- Missing/invalid `X-Connector-Key` -> HTTP 401 + audit row.
- Missing/unknown `X-User-Email` -> HTTP 403 + audit row.
- Audit write failure -> tool call aborts without returning data.
- Production Azure path: replace shared `X-Connector-Key` + `X-User-Email` with Entra ID On-Behalf-Of (`obo`) tokens (note LibreChat schedule caveats documented in `README.md`).
