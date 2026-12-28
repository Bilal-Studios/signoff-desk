import type { DocumentRecord, Investor, InvestorView, Role, ToolName } from "./schemas.ts";

export interface RoleCapabilities {
  role: Role;
  label: string;
  can_read: string[];
  cannot_read: string[];
  can_create_drafts: boolean;
  can_approve_or_send: false;
}

export const ROLE_CAPABILITIES: Readonly<Record<Role, RoleCapabilities>> = {
  investment: {
    role: "investment",
    label: "Investment Team",
    can_read: [
      "funds",
      "commitments",
      "capital_calls",
      "documents (where allowed_roles includes investment)",
    ],
    cannot_read: ["investors", "kyc_status", "iban", "restricted documents"],
    can_create_drafts: true,
    can_approve_or_send: false,
  },
  investor_relations: {
    role: "investor_relations",
    label: "Investor Relations",
    can_read: [
      "funds",
      "commitments",
      "capital_calls",
      "investors (id, name, city, relationship_owner)",
      "documents (where allowed_roles includes investor_relations)",
    ],
    cannot_read: ["kyc_status", "iban", "restricted documents"],
    can_create_drafts: true,
    can_approve_or_send: false,
  },
  compliance: {
    role: "compliance",
    label: "Compliance",
    can_read: [
      "funds",
      "commitments",
      "capital_calls",
      "investors (id, name, city, relationship_owner, kyc_status)",
      "documents (where allowed_roles includes compliance)",
    ],
    cannot_read: ["iban", "restricted documents"],
    can_create_drafts: true,
    can_approve_or_send: false,
  },
};

export const MAX_INVESTOR_SEARCH_LIMIT = 10;
export const MAX_PENDING_DRAFTS_PER_USER = 5;

export function canUseTool(role: Role, tool: ToolName): { allowed: boolean; reason: string } {
  if (tool === "search_investors" && role === "investment") {
    return {
      allowed: false,
      reason: "Role 'investment' is not permitted to query investor records.",
    };
  }
  return { allowed: true, reason: "ok" };
}

export function canReadDocument(role: Role, doc: DocumentRecord): boolean {
  return doc.allowed_roles.includes(role);
}

/** Projects an investor row strictly to the fields the caller's role is permitted to see. IBAN is never projected. */
export function projectInvestorForRole(role: Role, investor: Investor): InvestorView | null {
  if (role === "investment") {
    return null;
  }
  const base: InvestorView = {
    id: investor.id,
    name: investor.name,
    city: investor.city,
    relationship_owner: investor.relationship_owner,
  };
  if (role === "compliance") {
    base.kyc_status = investor.kyc_status;
  }
  return base;
}

/** Detects synthetic or standard IBAN shapes (2 letters + 2 digits + 10-30 alphanumerics). */
const IBAN_PATTERN = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/;

/** Verifies an output payload leaks neither an IBAN nor forbidden fields for the role. */
export function assertNoForbiddenFields(role: Role, payload: unknown): void {
  const text = JSON.stringify(payload);
  if (IBAN_PATTERN.test(text)) {
    throw new Error("Policy violation: IBAN pattern detected in tool output.");
  }
  if (role !== "compliance" && /"kyc_status"\s*:/.test(text)) {
    throw new Error(`Policy violation: kyc_status detected in output for role ${role}.`);
  }
  if (/"iban"\s*:/.test(text)) {
    throw new Error("Policy violation: iban field detected in tool output.");
  }
}
