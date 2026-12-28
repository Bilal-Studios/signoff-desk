import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../out/", import.meta.url));
const PREFIX = "/signoff-desk";
const PORT = Number(process.argv[2] || 3950);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function resolveFile(relPath) {
  const safe = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const trimmed = safe.replace(/\/+$/, "");
  const direct = join(OUT_DIR, trimmed);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  const idx = join(OUT_DIR, trimmed, "index.html");
  if (existsSync(idx) && statSync(idx).isFile()) return idx;
  const html = join(OUT_DIR, `${trimmed}.html`);
  if (existsSync(html) && statSync(html).isFile()) return html;
  return null;
}

const server = createServer((req, res) => {
  const rawUrl = (req.url || "/").split("?")[0] || "/";
  if (rawUrl === "/" || rawUrl === PREFIX) {
    res.writeHead(302, { Location: `${PREFIX}/` });
    res.end();
    return;
  }
  if (!rawUrl.startsWith(`${PREFIX}/`)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }

  const rel = rawUrl.slice(PREFIX.length + 1);
  const file = resolveFile(rel);
  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end(`Not found: ${rawUrl}`);
    return;
  }
  const ct = MIME[extname(file).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": ct });
  createReadStream(file).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.error(`Static export server listening on http://127.0.0.1:${PORT}${PREFIX}/`);
});
