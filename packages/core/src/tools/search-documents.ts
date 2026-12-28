import { canReadDocument } from "../policy.ts";
import { SearchDocumentsInputSchema, type User } from "../schemas.ts";
import type { SignoffStore } from "../store.ts";

export const SEARCH_DOCUMENTS_META = {
  name: "search_documents" as const,
  description:
    "Search SharePoint-style documents the caller's role is permitted to view. Returns document IDs, titles, and short extracts only.",
  inputSchema: SearchDocumentsInputSchema,
};

export function runSearchDocuments(store: SignoffStore, user: User, input: { query: string }) {
  const q = input.query.trim().toLowerCase();
  const allowedDocs = store
    .listDocuments()
    .filter((doc) => canReadDocument(user.role, doc))
    .filter((doc) => {
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.body.toLowerCase().includes(q) ||
        doc.id.toLowerCase().includes(q)
      );
    })
    .map((doc) => ({
      id: doc.id,
      title: doc.title,
      extract: doc.body.length > 160 ? `${doc.body.slice(0, 157)}...` : doc.body,
    }));

  return {
    data: {
      query: input.query,
      count: allowedDocs.length,
      documents: allowedDocs,
    },
    rowIds: allowedDocs.map((d) => d.id),
  };
}
