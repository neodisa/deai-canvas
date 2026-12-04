// Спільна поведінка рядків панелі «Коментарі» (`app/comments-rows.js`): оболонка й превʼю — той самий модуль (рішення власника 04.12.2026).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { attachCommentRows } from "../app/comments-rows.js";

/** Корінь панелі з рядками `ids` і, за потреби, полем пошуку; події — `fire(type, ev)`. */
function rig({ ids = ["a", "b", "c"], q = null, searching = true } = {}) {
  const on = {}, winOn = {}, log = [];
  const state = { searching, painting: false };
  const win = { addEventListener: (k, f) => { (winOn[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { winOn[k]?.delete(f); } };
  const doc = { activeElement: null, defaultView: win };
  const rows = ids.map((id) => ({ dataset: { val: id }, classList: { contains: (k) => k === "cmt-row" }, focus() { doc.activeElement = this; } }));
  const input = q == null ? null : { id: "cmt-q", value: q, classList: { contains: () => false } };
  const root = {
    ownerDocument: doc,
    addEventListener: (k, f) => { on[k] = f; },
    querySelector: (sel) => (sel === "#cmt-q" ? input : null),
    querySelectorAll: (sel) => (sel === ".cmt-row" ? rows : []),
  };
  attachCommentRows(root, {
    searching: () => state.searching, painting: () => state.painting,
    closeSearch: () => { log.push("close"); state.searching = false; },
    clearSearch: () => { log.push("clear"); state.searching = false; },
    onRow: (id) => log.push(`row:${id}`),
  });
  const key = (target, key, mods = {}) => {
    const ev = { key, target, ...mods, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    on.keydown(ev);
    return ev;
  };
  const up = () => { for (const f of [...(winOn.pointerup || [])]) f(); };
  return { on, winOn, log, state, doc, rows, input, key, up };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("Enter і Пробіл на самому рядку — `onRow(id)` з `preventDefault`; з модифікатором чи під час набору (IME) — ні", () => {
  const r = rig();
  assert.equal(r.key(r.rows[1], "Enter").prevented, true);
  r.key(r.rows[2], " ");
  for (const m of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) r.key(r.rows[0], "Enter", m);
  assert.deepEqual(r.log, ["row:b", "row:c"]);
});

test("кнопка чи поле всередині рядка — не рядок: Enter лишається їхнім", () => {
  const r = rig();
  const btn = { classList: { contains: () => false }, id: "" };
  assert.equal(r.key(btn, "Enter").prevented, false);
  assert.deepEqual(r.log, []);
});

test("↑/↓ ходять між рядками; на краях фокус лишається", () => {
  const r = rig();
  r.key(r.rows[0], "ArrowDown");
  assert.equal(r.doc.activeElement, r.rows[1]);
  r.key(r.rows[1], "ArrowUp");
  assert.equal(r.doc.activeElement, r.rows[0]);
  r.doc.activeElement = null;
  assert.equal(r.key(r.rows[0], "ArrowUp").prevented, true);
  r.key(r.rows[2], "ArrowDown");
  assert.equal(r.doc.activeElement, null);
});

test("Esc у пошуку — `clearSearch` з `preventDefault` і `stopPropagation` (панель лишається); Esc на рядку — не пошук", () => {
  const r = rig({ q: "x" });
  const ev = r.key(r.input, "Escape");
  assert.deepEqual([ev.prevented, ev.stopped, r.log], [true, true, ["clear"]]);
  const r2 = rig();
  assert.equal(r2.key(r2.rows[0], "Escape").stopped, false);
  assert.deepEqual(r2.log, []);
});

test("фокус пішов із порожнього пошуку — `closeSearch`; ні з текстом, ні під час перемальовки, ні коли пошук закритий, ні на лупу", () => {
  const out = (r, rel = null) => r.on.focusout({ target: r.input, relatedTarget: rel });
  let r = rig({ q: "" });
  out(r);
  assert.deepEqual(r.log, ["close"]);
  r = rig({ q: "ціна" }); out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "" }); r.state.painting = true; out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "", searching: false }); out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "" }); out(r, { closest: (s) => (s === '[data-act="cmtsearch"]' ? {} : null) }); assert.deepEqual(r.log, [], "лупа сама закриє");
  r = rig({ q: "" }); r.on.focusout({ target: { id: "other", value: "" }, relatedTarget: null }); assert.deepEqual(r.log, []);
});

test("натискання (pointerdown) тримає пошук до відпускання; після кліку порожній пошук без фокуса закривається, з фокусом чи текстом — ні", async () => {
  const r = rig({ q: "" });
  r.on.pointerdown();
  r.on.focusout({ target: r.input, relatedTarget: null });
  assert.deepEqual(r.log, [], "під натисканням вузол не перемальовуємо");
  r.up();
  assert.equal(r.winOn.pointerup.size + r.winOn.pointercancel.size, 0, "слухачі вікна знято");
  await tick();
  assert.deepEqual(r.log, ["close"]);
  const f = rig({ q: "" });
  f.on.pointerdown(); f.doc.activeElement = f.input; f.up(); await tick();
  assert.deepEqual(f.log, [], "фокус лишився в полі");
  const txt = rig({ q: "а" });
  txt.on.pointerdown(); txt.up(); await tick();
  assert.deepEqual(txt.log, []);
});

test("оболонка бере модуль: `attachCommentRows(cmtEl, …)`, власних слухачів рядків і пошуку в `app.js` не лишилось; модуль їде в превʼю (`SHELL_MODULES`)", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const serve = readFileSync(new URL("../app/serve.py", import.meta.url), "utf8");
  assert.match(app, /^import \{ attachCommentRows \} from '\.\/comments-rows\.js';$/m);
  assert.match(app, /attachCommentRows\(cmtEl, \{[\s\S]*?onRow: \(id\) => BAR_ACTIONS\.cmtrow\(id\),\n\}\);/);
  assert.doesNotMatch(app, /cmtPtrDown|cmtEl\.addEventListener\('pointerdown'|querySelectorAll\('\.cmt-row'\)/);
  assert.match(serve, /'comments-model\.js', 'comments-rows\.js',/);
});

test("превʼю бере той самий модуль: `attachCommentRows(mount, …)` з дією `cmtrow` панелі превʼю", () => {
  const ext = readFileSync(new URL("../app/ext-comments.js", import.meta.url), "utf8");
  assert.match(ext, /^import \{ attachCommentRows \} from "\.\/comments-rows\.js";$/m);
  assert.match(ext, /attachCommentRows\(mount, \{[\s\S]*?onRow: \(id\) => actions\.cmtrow\(id\),\n {2}\}\);/);
});
