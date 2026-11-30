/**
 * Статичний сервер теки `app/` для живих тестів дизайн-системи (спека компонентів, 6–7): вітрина не ходить в `/api`,
 * тож ні `serve.py`, ні `~/.deai` не потрібні. Шлях за межі `app/` — 403.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "app");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

/** Підняти сервер на `port` (127.0.0.1). Повертає `{ base, close }`. */
export async function serveApp(port) {
  const server = createServer(async (req, res) => {
    const file = path.normalize(path.join(APP, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!file.startsWith(APP + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}
