import { ROLE_CAPABILITIES } from "../policy.ts";
import type { User } from "../schemas.ts";
import { WhoamiInputSchema } from "../schemas.ts";

export const WHOAMI_META = {
  name: "whoami" as const,
  description:
    "Return the signed-in user's name, role, and what data this role is permitted to read. Role comes from the connector database, never from tool arguments.",
  inputSchema: WhoamiInputSchema,
};

export function runWhoami(user: User) {
  const caps = ROLE_CAPABILITIES[user.role];
  return {
    data: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      label: caps.label,
      can_read: caps.can_read,
      cannot_read: caps.cannot_read,
      can_create_drafts: caps.can_create_drafts,
      can_approve_or_send: caps.can_approve_or_send,
    },
    rowIds: [user.id],
  };
}
