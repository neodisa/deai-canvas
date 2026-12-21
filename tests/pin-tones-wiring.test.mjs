/**
 * Тони пінів «Тут» (B2b, Task 4), проводка й коментатор. Головна обіцянка — БЕЗ хоста розмітка й STYLE коментатора байт-у-байт ті самі: правила тонів лежать в окремому `<style data-cl-tones>`,
 * що вставляється лише коли хост вперше передав списки (`tests/live/commenter-golden.test.mjs` звіряє це з еталонами; тут — що правил нема в основному STYLE).
 * Вигляд наживо — `tests/live/pin-tones.test.mjs`.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SRC = read("commenter/src/comment-layer.js");
const APP = read("app/app.js");
const AGM = read("app/agent-mode.js");
const TOKENS = declarations(stripMedia(stripComments(read("app/tokens.css"))), [":root"]);
const hexOf = (token) => toHex(oklchToRgb(...oklchArgs(TOKENS.get(token))));
const TONE_CSS = /const TONE_CSS = `([\s\S]*?)`;/.exec(SRC)?.[1] ?? "";
const STYLE = /const STYLE = `([\s\S]*?)`;/.exec(SRC)?.[1] ?? "";

function fn(src, name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src) ?? new RegExp(`\\n\\s+(?:async )?${name}\\(`).exec(src);
  assert.ok(m, `нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("правила тонів — в окремому TONE_CSS, а НЕ в основному STYLE (без хоста STYLE байт-у-байт той самий)", () => {
  assert.ok(TONE_CSS.length > 200, "TONE_CSS знайдено");
  assert.ok(STYLE.length > 1000, "STYLE знайдено");
  for (const cls of ["batch", "work", "done"]) {
    assert.ok(TONE_CSS.includes(`.pin.${cls}`), `.pin.${cls} у TONE_CSS`);
    assert.equal(STYLE.includes(`.pin.${cls}`), false, `.pin.${cls} не в основному STYLE`);
  }
  assert.equal(STYLE.includes("cl-live") || STYLE.includes("--po"), false);
  assert.ok(SRC.includes("style.textContent = STYLE; sh.appendChild(style);"), "в тіньовий DOM іде лише STYLE, без TONE_CSS");
});

test("зелена крапка — копія токена ДС `--ds-ok` у hex (як папір, чорнило й бурштин)", () => {
  assert.match(TONE_CSS, new RegExp(`\\.root\\{--po:${hexOf("--ds-ok")}\\}`, "i"));
});

test("крапка — лише на `work` (правило 6 спеки §7: живий пін), на `done` її нема; розмір як на дошці: 7 px у кутку", () => {
  assert.match(TONE_CSS, /\.pin\.work::after\{content:"";position:absolute;top:-2px;right:-2px;width:7px;height:7px;border-radius:50%;background:var\(--po\);/);
  assert.equal(/\.pin\.done::after/.test(TONE_CSS), false, "на `done` лише галочка, без крапки");
  assert.match(TONE_CSS, /\.pin\.done::before\{/, "галочка лишається");
});

test("жива крапка пульсує лише коли рух дозволено; зі `prefers-reduced-motion: reduce` вона стоїть (анімація — лише під `no-preference`)", () => {
  assert.match(TONE_CSS, /@media \(prefers-reduced-motion:no-preference\)\{\.pin\.work::after\{animation:cl-live /);
  assert.equal((TONE_CSS.match(/animation:/g) ?? []).length, 1);
});

test("setPinState: списки `batch`/`work`/`done` необовʼязкові; <style> тонів вставляється лише коли хоч один прийшов; перемальовка піна — лише при зміні `done`", () => {
  const f = fn(SRC, "setPinState") ?? "";
  assert.match(f, /const tones = batch !== undefined \|\| work !== undefined \|\| done !== undefined;/);
  assert.match(f, /if \(tones\) this\._ensureToneStyle\(\);/);
  assert.match(f, /if \(\[\.\.\.this\._pinState\.done\]\.sort\(\)\.join\('\|'\) !== was\) \{ this\._relocate\(\); this\._placePins\(\); \}/);
  assert.match(fn(SRC, "_ensureToneStyle"), /if \(this\._toneStyle \|\| !this\._sh\) return;/);
  assert.match(SRC, /this\._pinState = null;\n    this\._toneStyle = null;/, "зняття шару скидає й вставлений <style>");
});

test("тон піна: бурштин > у роботі > пачка > зроблено, і будь-який з них витісняє чорнило «нового» й «агентського»", () => {
  const f = fn(SRC, "_tonePin");
  assert.match(f, /const work = !p\._off && !ask && has\(st \? st\.work : null\);/);
  assert.match(f, /const batch = !p\._off && !ask && !work && has\(st \? st\.batch : null\);/);
  assert.match(f, /const done = !p\._off && !ask && !work && !batch && has\(st \? st\.done : null\);/);
  assert.match(f, /const loud = ask \|\| work \|\| batch \|\| done;/);
  assert.match(f, /p\.classList\.toggle\('agent', !p\._off && !loud && p\._agent\);/);
  assert.match(f, /const fresh = !p\._off && !loud && /);
});

test("закритий коментар малюється лише коли хост тримає його в `done`: один предикат у трьох місцях (знайти в DOM, поставити, поставити на полотні)", () => {
  assert.match(fn(SRC, "_pinLive"), /return c\.status === 'open' \|\| \(c\.status === 'resolved' && !!this\._pinState && this\._pinState\.done\.has\(c\.id\)\);/);
  assert.equal((SRC.match(/_pinLive\(c\)/g) ?? []).length, 4, "означення + `_relocate`, `_placePins`, `_placeCanvasPins`");
  assert.match(fn(SRC, "_relocate"), /!this\._pinLive\(c\) \|\| !this\._inScope\(c\) \|\| this\._otherPage\(c\)/);
});

test("номер піна — той самий, що в знімку (`n`) і в чипах пачки: одне джерело `_seqOf`", () => {
  assert.match(SRC, /_seqOf\(c\) \{ return \(c\.meta && c\.meta\.seq\) \|\| \(this\.comments\.indexOf\(c\) \+ 1\); \}/);
  assert.match(SRC, /\{ n: this\._seqOf\(c\), scope: scope\(c\)/, "знімок хосту бере `n` звідти ж");
  assert.match(SRC, /const n = String\(this\._seqOf\(c\)\);/, "підказка піна — звідти ж");
});

test("оболонка: тони «Тут» ідуть у `setPinState` разом зі старими; без агента «Тут» — порожні списки; зміна пачки перемальовує піни", () => {
  const p = fn(APP, "paintPinStates");
  assert.match(p, /const tones = agm && agm\.way\(\) === 'inside' \? pinTones\(\{ pending: agm\.state\.batch\.pending, turns: agm\.state\.batch\.turns, last: agm\.state\.batch\.last \}\) : \{ batch: \[\], work: \[\], done: \[\] \};/);
  assert.match(p, /L\.setPinState\(\{ fresh: \[\.\.\.fresh\], ask, selected: cmtSel, \.\.\.tones \}\)/);
  assert.match(fn(APP, "agmPaintParts"), /if \(ps\.has\('head'\)\) \{ paintIsland\(\); agentBadges\(\); paintAgent\(true\); paintPinStates\(\); \}/);
});

test("пачка в контролері агента тримає `last`: сервер віддає в `turns` лише живі ходи, завершений — окремо; без нього «зроблено» не зʼявилось би ніколи", () => {
  assert.match(AGM, /const lastOf = \(b\) => \(b\.last && typeof b\.last === "object" && !Array\.isArray\(b\.last\) \? b\.last : null\);/);
  assert.match(AGM, /const batchFrom = \(b\) => \(\{ pending: arr\(b\.pending\), turns: arr\(b\.turns\), external: b\.external === true, edited: arr\(b\.edited\), last: lastOf\(b\) \}\);/);
  assert.match(AGM, /if \(!disposed && my === batchSeq\) st\.batch = batchFrom\(b\);/, "опит пачки бере `last`");
  assert.match(AGM, /st\.chats = arr\(c\.chats\);\n    st\.batch = \{ pending: arr\(b\.pending\), turns: arr\(b\.turns\), external: b\.external === true, edited: arr\(b\.edited\) \};\n    st\.batch\.last = lastOf\(b\);/, "перше завантаження теж бере `last`");
  assert.match(AGM, /l: b\.last \? \[b\.last\.id, b\.last\.state, b\.last\.results \?\? null, b\.last\.pins \?\? null\] : null/, "підпис пачки бачить завершення ходу, його результати й піни (F-9)");
});

test("збірка: хеш вендорного бандла в штампі (дає `commenter-stamp.test.mjs`); тут — що штамп не порожній і збирав той самий esbuild", () => {
  const stamp = JSON.parse(read("commenter/build-stamp.json"));
  assert.equal(stamp.esbuild, "0.25.12");
  const sha = createHash("sha256").update(readFileSync(new URL("../app/vendor/comment-layer.min.js", import.meta.url))).digest("hex");
  assert.equal(stamp.out["comment-layer.min.js"], sha);
});

test("F-8: коробка тону (фон, box-shadow) — лише для круглих пінів (`:not(.lg)`): пін-логотип тонується лише `.lgf`; вибраний тонований пін тримає кільце `.pin.sel`", () => {
  for (const tone of ["batch", "work", "done"]) {
    assert.equal(new RegExp(`\\.pin\\.${tone}\\{[^}]*(background|box-shadow):`).test(TONE_CSS), false, `.pin.${tone}{…} не малює фон і тінь для кожного піна (логотип дістав би коробку)`);
    assert.match(TONE_CSS, new RegExp(`\\.pin\\.${tone}:not\\(\\.lg\\)\\{`), `.pin.${tone}:not(.lg){…}`);
  }
  assert.match(TONE_CSS, /\.pin\.batch\{color:var\(--pi\)\}/, "колір номера — для всіх, і для логотипа (контур без заливки)");
  assert.match(TONE_CSS, /\.pin\.work\{color:var\(--pp\)\}/);
  assert.match(TONE_CSS, /\.pin\.batch\.sel:not\(\.lg\),\.pin\.work\.sel:not\(\.lg\),\.pin\.done\.sel:not\(\.lg\)\{box-shadow:0 0 0 2px var\(--pp\),0 0 0 3\.5px var\(--pt\),0 6px 16px -4px rgba\(0,0,0,\.3\)\}/, "кільце вибраного: те саме, що `.pin.sel` в основному STYLE");
  assert.match(STYLE, /\.pin\.sel,\.pin\.sel:hover\{transform:translate\(0,-100%\) scale\(1\.17\);box-shadow:0 0 0 2px var\(--pp\),0 0 0 3\.5px var\(--pt\),0 6px 16px -4px rgba\(0,0,0,\.3\)\}/, "еталонне кільце в STYLE (його копія в тонах мусить збігатись)");
});
