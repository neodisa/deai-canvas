#!/usr/bin/env node
/**
 * Генератор іконок: набір із `bin/icons-set.mjs` → блок `ICONS` в `app/icons.js` і копія коментатора `commenter/src/icons.js`.
 *
 *   node bin/icons.mjs           переписати обидва файли
 *   node bin/icons.mjs --check   лише звірити: код 1 і перелік файлів, що розійшлися з набором
 *
 * Після зміни копії коментатора — `npm --prefix commenter run build` (бандл і штамп; охоронець `tests/commenter-stamp.test.mjs`).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { commenterModule, spliceApp } from "./icons-set.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const APP = path.join(ROOT, "app", "icons.js"), COM = path.join(ROOT, "commenter", "src", "icons.js");
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };

const want = [[APP, spliceApp(read(APP))], [COM, commenterModule()]];
const stale = want.filter(([f, text]) => read(f) !== text).map(([f]) => path.relative(ROOT, f));
if (process.argv.includes("--check")) {
  if (stale.length) { console.log(`розійшлися з набором: ${stale.join(", ")} — node bin/icons.mjs`); process.exit(1); }
  console.log("іконки збігаються з набором");
} else {
  for (const [f, text] of want) writeFileSync(f, text);
  console.log(stale.length ? `переписано: ${stale.join(", ")}` : "без змін");
}
