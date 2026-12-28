import { realpathSync } from "node:fs";
import {
  createServer as createNodeHttpServer,
  type IncomingMessage,
  type Server as NodeHttpServer,
  type ServerResponse,
} from "node:http";
import { fileURLToPath } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { type Clock, defaultClock, type SignoffStore } from "@signoff-desk/core";
import { authenticateHttpHeaders } from "./auth.ts";
import { approveDraftAsHuman, getDeskSnapshot, rejectDraftAsHuman } from "./decisions.ts";
import { createSignoffServer, MCP_TOOL_DEFINITIONS } from "./server.ts";
import { SqliteStore } from "./sqlite-store.ts";

export const DEFAULT_HTTP_HOST = "127.0.0.1";
export const DEFAULT_HTTP_PORT = 8787;
export const MCP_ENDPOINT_PATH = "/mcp";

export interface HttpServerOptions {
  store: SignoffStore;
  connectorKey: string;
  clock?: Clock;
  /** Optional debug callback invoked for every authenticated or unauthenticated /mcp hit. */
  onRequestLog?: (entry: {
    method: string;
    path: string;
    status: number;
    userEmail: string | null;
    hasConnectorKey: boolean;
  }) => void;
}

function getPathname(url: string | undefined): string {
  if (!url) return "/";
  try {
    return new URL(url, "http://127.0.0.1").pathname;
  } catch {
    return url;
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createSignoffHttpHandler(
  options: HttpServerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const clock = options.clock ?? defaultClock;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const pathname = getPathname(req.url);

    if (pathname === "/health" && req.method === "GET") {
      sendJson(res, 200, { ok: true, tools: MCP_TOOL_DEFINITIONS.length });
      return;
    }

    if (pathname === "/api/desk" && req.method === "GET") {
      const auth = authenticateHttpHeaders(
        req.headers,
        options.store,
        options.connectorKey,
        clock,
        "http.desk",
      );
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.reason });
        return;
      }
      sendJson(res, 200, {
        user: auth.user,
        desk: getDeskSnapshot(options.store),
        audit: options.store.listAudit(),
      });
      return;
    }

    const decisionMatch = /^\/api\/drafts\/([^/]+)\/decision$/.exec(pathname);
    if (decisionMatch && req.method === "POST") {
      const auth = authenticateHttpHeaders(
        req.headers,
        options.store,
        options.connectorKey,
        clock,
        "http.desk.decision",
      );
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.reason });
        return;
      }
      try {
        const payload = (await readJsonBody(req)) as {
          decision?: "approved" | "rejected";
          reason?: string;
        };
        const draftId = decisionMatch[1] ?? "";
        const updated =
          payload.decision === "approved"
            ? approveDraftAsHuman(options.store, auth.user, draftId, payload.reason ?? null, clock)
            : rejectDraftAsHuman(options.store, auth.user, draftId, payload.reason ?? "", clock);
        sendJson(res, 200, { ok: true, draft: updated });
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
      }
      return;
    }

    if (pathname !== MCP_ENDPOINT_PATH) {
      sendJson(res, 404, { error: `Not found. MCP endpoint is at ${MCP_ENDPOINT_PATH}.` });
      return;
    }

    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST", "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method not allowed. Send POST to /mcp." },
          id: null,
        }),
      );
      return;
    }

    const rawEmail = req.headers["x-user-email"];
    const emailStr = Array.isArray(rawEmail) ? (rawEmail[0] ?? null) : (rawEmail ?? null);
    const hasKey = Boolean(req.headers["x-connector-key"]);

    const auth = authenticateHttpHeaders(
      req.headers,
      options.store,
      options.connectorKey,
      clock,
      "http.mcp",
    );

    if (!auth.ok) {
      options.onRequestLog?.({
        method: req.method,
        path: pathname,
        status: auth.status,
        userEmail: emailStr,
        hasConnectorKey: hasKey,
      });
      sendJson(res, auth.status, {
        jsonrpc: "2.0",
        error: { code: -32001, message: auth.reason },
        id: null,
      });
      return;
    }

    options.onRequestLog?.({
      method: req.method,
      path: pathname,
      status: 200,
      userEmail: auth.user.email,
      hasConnectorKey: hasKey,
    });

    const server = createSignoffServer({
      store: options.store,
      user: auth.user,
      clock,
    });
    const transport = new StreamableHTTPServerTransport({
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      console.error("MCP HTTP error:", error);
      if (!res.headersSent) {
        sendJson(res, 500, {
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    } finally {
      await Promise.allSettled([transport.close(), server.close()]);
    }
  };
}

export function startSignoffHttpServer(
  options: HttpServerOptions & { host?: string; port?: number },
): Promise<{ server: NodeHttpServer; url: string; close: () => Promise<void> }> {
  const host = options.host ?? DEFAULT_HTTP_HOST;
  const port = options.port ?? DEFAULT_HTTP_PORT;
  const handler = createSignoffHttpHandler(options);
  const server = createNodeHttpServer((req, res) => {
    void handler(req, res);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolve({
        server,
        url: `http://${host}:${actualPort}${MCP_ENDPOINT_PATH}`,
        close: () =>
          new Promise<void>((resClose, rejClose) => {
            server.close((err) => (err ? rejClose(err) : resClose()));
          }),
      });
    });
  });
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  const host = process.env.HOST?.trim() || DEFAULT_HTTP_HOST;
  const port = Number(process.env.PORT || DEFAULT_HTTP_PORT);
  const connectorKey = process.env.CONNECTOR_KEY?.trim() || "dev-local-signoff-key";
  const dbPath = process.env.SIGNOFF_DB_PATH?.trim() || ":memory:";
  const store = new SqliteStore(dbPath);

  const started = await startSignoffHttpServer({
    store,
    connectorKey,
    host,
    port,
    onRequestLog(entry) {
      console.error(
        `[mcp] ${entry.method} ${entry.path} -> ${entry.status} user=${entry.userEmail ?? "none"} key=${entry.hasConnectorKey}`,
      );
    },
  });
  console.error(`Signoff Desk MCP HTTP server listening on ${started.url} (db=${dbPath})`);
}
