# AGENTS.md — Signoff Desk

Start here for AI agents inspecting or operating Signoff Desk:

1. Read `/signoff-desk/llms.txt` for the compact routing map.
2. Read `/signoff-desk/llms-full.txt` for the full specification, role access matrix, and 7-tool MCP contract.
3. Read `/signoff-desk/docs/index.md` for documentation pointers and `/signoff-desk/.well-known/mcp.json` for MCP discovery.

## Hard Boundaries
- Exactly 7 MCP tools (`whoami`, `list_capital_calls`, `check_capital_calls`, `search_investors`, `search_documents`, `read_document`, `create_draft`).
- No approve or send tool exists over MCP.
- All data is synthetic (fictional Northquay Private Markets); outbox is simulated.
