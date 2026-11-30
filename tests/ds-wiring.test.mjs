/* Підключення фундаменту Visual v2 (крок 0, задача 6): `tokens.css` вантажиться ПЕРЕД `styles.css` і в інструменті, і в
   превʼю (обгортка + перелік `SHELL_MODULES`, що їде в publish/shell/). Порядок важливий: styles.css читає `--ds-*`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const read = (f) => readFileSync(path.join(APP, f), "utf8");

function before(src, a, b, where) {
  const i = src.indexOf(a), j = src.indexOf(b);
  assert.ok(i >= 0, `${where}: немає ${a}`);
  assert.ok(j >= 0, `${where}: немає ${b}`);
  assert.ok(i < j, `${where}: ${a} мусить стояти перед ${b}`);
}

test("інструмент: index.html вантажить tokens.css перед styles.css", () => {
  before(read("index.html"), '<link rel="stylesheet" href="tokens.css">', '<link rel="stylesheet" href="styles.css">', "app/index.html");
});

test("превʼю: tokens.css їде в publish/shell/ і обгортка вантажить його перед styles.css", () => {
  const src = read("serve.py");
  const m = src.match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/);
  assert.ok(m, "у serve.py немає SHELL_MODULES");
  assert.match(m[1], /'tokens\.css'/);
  const page = src.match(/PAGES_PREVIEW_PAGE = """([\s\S]*?)"""/);
  assert.ok(page, "у serve.py немає PAGES_PREVIEW_PAGE");
  before(page[1], '<link rel="stylesheet" href="shell/tokens.css">', '<link rel="stylesheet" href="shell/styles.css">', "PAGES_PREVIEW_PAGE");
});
