import { timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import {
  type Clock,
  defaultClock,
  recordAudit,
  type SignoffStore,
  type User,
} from "@signoff-desk/core";

export type AuthOutcome =
  | { ok: true; user: User }
  | { ok: false; status: 401 | 403; reason: string };

function readHeader(headers: IncomingHttpHeaders, name: string): string {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) return (value[0] ?? "").trim();
  return typeof value === "string" ? value.trim() : "";
}

function keysMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Authenticates an incoming HTTP request from LibreChat.
 * - Missing or wrong `X-Connector-Key` -> 401 (logged in audit).
 * - Missing or unknown `X-User-Email` -> 403 (logged in audit).
 * - Caller's role is always resolved from `store.users`, never from headers or arguments.
 */
export function authenticateHttpHeaders(
  headers: IncomingHttpHeaders,
  store: SignoffStore,
  expectedConnectorKey: string,
  clock: Clock = defaultClock,
  endpoint = "http.mcp",
): AuthOutcome {
  const providedKey = readHeader(headers, "x-connector-key");
  const email = readHeader(headers, "x-user-email");

  if (!keysMatch(providedKey, expectedConnectorKey)) {
    const reason = providedKey
      ? "Invalid X-Connector-Key header."
      : "Missing X-Connector-Key header.";
    recordAudit(store, {
      at: clock.nowIso(),
      user: email || "anonymous",
      role: "unauthenticated",
      tool: endpoint,
      args: { has_key: Boolean(providedKey), has_email: Boolean(email) },
      decision: "refused",
      reason,
      rowIds: [],
    });
    return { ok: false, status: 401, reason };
  }

  if (!email) {
    const reason = "Missing X-User-Email header.";
    recordAudit(store, {
      at: clock.nowIso(),
      user: "missing",
      role: "unknown",
      tool: endpoint,
      args: { has_key: true, has_email: false },
      decision: "refused",
      reason,
      rowIds: [],
    });
    return { ok: false, status: 403, reason };
  }

  const user = store.getUserByEmail(email);
  if (!user) {
    const reason = `Unknown user email '${email}'.`;
    recordAudit(store, {
      at: clock.nowIso(),
      user: email,
      role: "unknown",
      tool: endpoint,
      args: { has_key: true, email },
      decision: "refused",
      reason,
      rowIds: [],
    });
    return { ok: false, status: 403, reason };
  }

  return { ok: true, user };
}
