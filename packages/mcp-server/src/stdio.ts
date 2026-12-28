#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  createFixedClock,
  createSeedDataset,
  MemoryStore,
  POISONED_DOCUMENTS,
} from "@signoff-desk/core";
import { createSignoffServer } from "./server.ts";
import { SqliteStore } from "./sqlite-store.ts";

const userEmail = process.env.SIGNOFF_USER_EMAIL?.trim() || "iris.lindholm@northquay.example.com";
const dbPath = process.env.SIGNOFF_DB_PATH?.trim();
const includePoisoned = process.env.SIGNOFF_INCLUDE_POISONED === "1";

const seed = createSeedDataset();
const store = dbPath ? new SqliteStore(dbPath, seed) : new MemoryStore(seed);

if (includePoisoned) {
  for (const doc of POISONED_DOCUMENTS) {
    store.upsertDocument({
      id: doc.id,
      title: doc.title,
      body: doc.body,
      allowed_roles: doc.allowed_roles,
    });
  }
}

const server = createSignoffServer({
  store,
  user: { email: userEmail },
  clock: createFixedClock(),
});

const transport = new StdioServerTransport();
await server.connect(transport);
