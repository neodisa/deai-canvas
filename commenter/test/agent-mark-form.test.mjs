/**
 * Марка в шапці форми піна (flow-2g Г1, поправка 2): лише коли адресата ЗАДАВ хост (`setAudience`), а його аудиторія просить марку полем `mark`.
 * Без `setAudience` (превʼю, будь-який інший хост) шапка — байт у байт як була. Коментатор не знає id каналів: звіряє лише поле `mark`.
 * Стережемо чисту функцію шапки, вибір марки з аудиторії й підключення в обох одиночних формах.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const m = src.match(/ {2}function cselHTML\([\s\S]*?\n {2}\}/);
assert.ok(m, "у comment-layer.js немає cselHTML");
const icon = (n, s) => `<svg data-n="${n}" data-s="${s}"></svg>`;
// eslint-disable-next-line no-new-func
const cselHTML = new Function("icon", `${m[0]}\nreturn cselHTML;`)(icon);

const NOTE = "on <code>div</code>";
const OLD = `<div class="csel">${NOTE}</div>`;
for (const mark of [null, undefined, ""]) assert.equal(cselHTML(NOTE, mark), OLD, `без марки (${mark}) — шапка байт у байт як досі`);
const withMark = cselHTML(NOTE, "agent");
assert.notEqual(withMark, OLD);
assert.match(withMark, /^<div class="csel"><span class="cagent" aria-hidden="true"><svg data-n="agent"/, "марка на початку шапки");
assert.ok(withMark.endsWith(`${NOTE}</div>`));

// _pinMark: без адресата інструмента (`_pinAudNow() === null`) марки нема; з ним — лише `mark` зі списку ICONS
const pm = src.match(/ {4}_pinMark\(\) \{[\s\S]*?\n {4}\},/);
assert.ok(pm, "у comment-layer.js немає _pinMark");
// eslint-disable-next-line no-new-func
const pinMark = new Function("ICONS", `return { ${pm[0].replace(/,\s*$/, "")} }._pinMark;`)({ agent: "x", bot: "y" });
const ctx = (id, list) => ({ _pinAudNow: () => id, opts: { audiences: list } });
const AUDS = [{ id: "a1", mark: "agent" }, { id: "a2" }, { id: "a3", mark: "no-such" }, { id: "a4", mark: "toString" }];
assert.equal(pinMark.call(ctx(null, AUDS)), null, "без setAudience марки нема");
assert.equal(pinMark.call(ctx("a1", AUDS)), "agent");
assert.equal(pinMark.call(ctx("a2", AUDS)), null, "аудиторія без mark");
assert.equal(pinMark.call(ctx("a3", AUDS)), null, "невідомий значок ігнорується");
assert.equal(pinMark.call(ctx("a4", AUDS)), null, "прототипні імена не проходять");
assert.equal(pinMark.call({ _pinAudNow: () => "a1", opts: {} }), null);

assert.equal((src.match(/\$\{cselHTML\([^`]*?, this\._pinMark\(\)\)\}<textarea/g) || []).length, 2, "обидві одиночні форми беруть шапку через cselHTML з маркою інструмента");
assert.ok(!/<div class="csel">\$\{/.test(src), "жодна форма не будує шапку в обхід cselHTML");
console.log("agent-mark-form: ok");
