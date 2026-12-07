/** Доводка 0.42: адресат угорі поля, підпис головної кнопки за адресатом (лише живий хост), без хоста — байт у байт. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const grab = (re, what) => { const m = src.match(re); assert.ok(m, `у comment-layer.js немає ${what}`); return m[0]; };

assert.match(grab(/ {2}const LABEL_KEYS = \[[^\]]*\];/, "LABEL_KEYS"), /'placeholderLocal', 'placeholderProject', 'submitLocal', 'submitProject'\]/);

const sl = grab(/ {4}_submitLabel\(L, a\) \{[\s\S]*?\n {4}\},/, "_submitLabel");
// eslint-disable-next-line no-new-func
const mk = (live) => Object.assign({ _live: () => live }, new Function(`return { ${sl.replace(/,\s*$/, "")} };`)());
const live = mk(true), dead = mk(false);
const L = { submit: "S", submitLocal: "A", submitProject: "P" };
assert.equal(live._submitLabel(L, "local"), "A");
assert.equal(live._submitLabel(L, "project"), "P");
assert.equal(live._submitLabel({ submit: "S" }, "local"), "S");
assert.equal(live._submitLabel({}, "project"), "Comment");
assert.equal(live._submitLabel(L, undefined), "S");
assert.equal(dead._submitLabel(L, "local"), "S", "без живого хоста — лише submit");
assert.equal(dead._submitLabel({}, "local"), "Comment");

// одиночні форми: чипи ПЕРЕД шапкою цілі; без чипів рядок ідентичний нинішньому (стережуть золоті еталони)
const tpl = src.match(/box\.innerHTML = `\$\{this\._audChipsHTML\(\)\}\$\{cselHTML\([^`]*?<\/textarea>\n {8}<div class="row">/g) || [];
assert.equal(tpl.length, 2, "обидві одиночні форми: чипи вгорі, між </textarea> і .row лише відступ");
assert.equal((src.match(/_submitLabel\(L, this\._liveAud\(\)\)/g) || []).length, 2);

// THEME_STYLE: відступ під перемикачем; базовий STYLE не змінено
assert.match(src, /\.root\.themed \.compose \.caud,\.root\.themed \.mcompose \.caud\{gap:0;margin:0 0 10px;/);
assert.ok(src.includes(".compose .caud{display:flex;gap:6px;margin-top:8px}"), "базовий STYLE (.compose .caud) не змінено");
assert.ok(src.includes(".mcompose .caud{display:flex;gap:6px;margin-top:8px}"), "базовий STYLE (.mcompose .caud) не змінено");

// «Кілька»: шаблон лишився, у живому хості вузол переставляється першим
assert.ok(src.includes('<textarea class="mcta" placeholder="Leave a change request…"></textarea>\n          <div class="mcaud"></div>'));
const rm = grab(/ {4}_refreshMultiAuds\(\) \{[\s\S]*?\n {4}\},/, "_refreshMultiAuds");
assert.match(rm, /this\._live\(\) && this\._mcompose\.firstChild !== h\) this\._mcompose\.insertBefore\(h, this\._mcompose\.firstChild\)/);
assert.match(rm, /_wireAudChips\(this\._mcompose, \(\) => this\._onMultiPick\(\)\)/);
assert.match(grab(/ {4}_onAudPick\(box, L, fallback\) \{[\s\S]*?\n {4}\},/, "_onAudPick"), /querySelector\('\.save'\)[^\n]*_submitLabel\(L, aud\)/);
