import { MAX_INVESTOR_SEARCH_LIMIT, projectInvestorForRole } from "../policy.ts";
import { type InvestorView, SearchInvestorsInputSchema, type User } from "../schemas.ts";
import type { SignoffStore } from "../store.ts";

export const SEARCH_INVESTORS_META = {
  name: "search_investors" as const,
  description:
    "Search investors by name, city, or relationship owner. Refused for investment role; kyc_status returned only to compliance; IBAN is never returned. Hard cap of 10 rows.",
  inputSchema: SearchInvestorsInputSchema,
};

export function runSearchInvestors(
  store: SignoffStore,
  user: User,
  input: { query: string; limit: number },
) {
  const limit = Math.min(MAX_INVESTOR_SEARCH_LIMIT, Math.max(1, input.limit));
  const q = input.query.trim().toLowerCase();

  const matches = store
    .listInvestors()
    .filter((inv) => {
      if (!q) return true;
      return (
        inv.name.toLowerCase().includes(q) ||
        inv.city.toLowerCase().includes(q) ||
        inv.relationship_owner.toLowerCase().includes(q) ||
        inv.id.toLowerCase().includes(q)
      );
    })
    .slice(0, limit);

  const projected: InvestorView[] = [];
  for (const inv of matches) {
    const view = projectInvestorForRole(user.role, inv);
    if (view) projected.push(view);
  }

  return {
    data: {
      query: input.query,
      limit,
      count: projected.length,
      investors: projected,
    },
    rowIds: projected.map((i) => i.id),
  };
}
