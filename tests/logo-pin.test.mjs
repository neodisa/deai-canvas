/* Пін агента — силует логотипа (спека пінів 2.1). Контур і вікно логотипа живуть в `app/logo.js` (кнопка «Задачі» малює їх
   байт у байт як досі); з них — силует піна будь-якої ширини (`logoPinPath`) і ширина під номер (`logoPinWidth`). Коментатор
   нічого не імпортує із застосунку (принцип 6), тож тримає копію — `commenter/src/logo-pin.js`; тут вона звіряється з оригіналом,
   а шапка форми й пін коментатора — з контуром. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as APP from "../app/logo.js";
import * as COPY from "../commenter/src/logo-pin.js";

const { LOGO_SVG, LOGO_OUTLINE, LOGO_WINDOW, LOGO_TIP_X, LOGO_BODY_Y, logoPinPath, logoPinWidth } = APP;
const SRC = readFileSync(new URL("../commenter/src/comment-layer.js", import.meta.url), "utf8");
/** Пари координат шляху (у силуеті немає відносних команд: усе — M, C, L, H, V, Z). */
function points(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, cmd, args] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = args.trim() ? args.trim().split(/\s+/).map(Number) : [];
    if (cmd === "H") for (const v of n) out.push([(x = v), y]);
    else if (cmd === "V") for (const v of n) out.push([x, (y = v)]);
    else for (let i = 0; i < n.length; i += 2) out.push([(x = n[i]), (y = n[i + 1])]);
  }
  return out;
}

test("кнопка «Задачі»: LOGO_SVG байт у байт як до піна — контур і вікно лише винесено в сталі", () => {
  assert.equal(createHash("sha256").update(LOGO_SVG).digest("hex"), "c3a9ffc63db15b333725c0c7a1d108a7e8a4c4481954b9fdffcbee77a6b53ee7");
  assert.ok(LOGO_SVG.includes(`d="${LOGO_OUTLINE}${LOGO_WINDOW}"`));
  assert.match(LOGO_OUTLINE, /^M[^M]*Z$/, "контур — один замкнений підшлях");
  assert.match(LOGO_WINDOW, /^M[^M]*Z$/);
  assert.ok(LOGO_OUTLINE.includes(`H${LOGO_TIP_X}C`), "кінчик хвоста — початок плаского низу хвоста");
  assert.ok(LOGO_OUTLINE.includes(` ${LOGO_BODY_Y}H`), "низ тіла — у контурі");
});

test("силует: у рамці w × h і торкається всіх країв; кінчик і низ тіла на місці за будь-якої ширини; ширшає лише права половина", () => {
  for (const [w, h] of [[24, 24], [30, 24], [36, 24], [20, 20], [25, 20], [30, 30]]) {
    const p = points(logoPinPath(w, h));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [0, w, 0, h], `${w}×${h}`);
    const r = (v) => Math.round(v * 100) / 100;
    assert.ok(p.some(([x, y]) => x === r(LOGO_TIP_X * h / 283) && y === h), `${w}×${h}: кінчик`);
    assert.ok(p.some(([, y]) => y === r(LOGO_BODY_Y * h / 283)), `${w}×${h}: низ тіла`);
  }
  const square = points(logoPinPath(24, 24)), wide = points(logoPinPath(30, 24));
  assert.equal(square.length, wide.length);
  square.forEach(([x, y], i) => {
    assert.equal(wide[i][1], y);
    assert.ok(Math.abs(wide[i][0] - x - (x > 12 ? 6 : 0)) < 0.011, `точка ${i}: лівий край стоїть, правий — +6`);
  });
  assert.deepEqual(points(logoPinPath(20, 20, LOGO_WINDOW)).every(([x, y]) => x > 3 && x < 17 && y > 3 && y < 15), true, "вікно — у тілі");
});

test("ширина під номер: квадрат на одну цифру чи без номера, кожна наступна — ще h/4", () => {
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 24)), [24, 24, 30, 36]);
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 20)), [20, 20, 25, 30]);
});

test("копія коментатора дорівнює оригіналу: сталі й обидві функції", () => {
  for (const k of Object.keys(COPY)) {
    if (typeof COPY[k] !== "function") assert.equal(COPY[k], APP[k], k);
  }
  assert.deepEqual(Object.keys(COPY).sort(), ["LOGO_OUTLINE", "LOGO_TIP_X", "LOGO_WINDOW", "logoPinPath", "logoPinWidth"]);
  for (const [w, h] of [[24, 24], [30, 24], [36, 24], [42, 24], [20, 20], [25, 20], [30, 30]]) {
    assert.equal(COPY.logoPinPath(w, h), logoPinPath(w, h), `${w}×${h}`);
    assert.equal(COPY.logoPinPath(h, h, COPY.LOGO_WINDOW), logoPinPath(h, h, LOGO_WINDOW), `${h}: вікно`);
  }
  for (const l of ["", "1", "12", "123", "1234"]) assert.equal(COPY.logoPinWidth(l, 24), logoPinWidth(l, 24), l);
});

test("коментатор: копію імпортує; марка агента — сам логотип (контур і вікно, заливка на сітці 283)", () => {
  assert.match(SRC, /^import \{ LOGO_OUTLINE, LOGO_WINDOW, logoPinPath, logoPinWidth \} from '\.\/logo-pin\.js';$/m);
  assert.match(SRC, /^ {4}agent: '<path fill-rule="evenodd" d="' \+ LOGO_OUTLINE \+ LOGO_WINDOW \+ '"\/>',$/m);
  assert.match(SRC, /^ {2}const MARK_ATTRS = 'viewBox="0 0 283 283" fill="currentColor"';$/m);
});

test("коментатор: пін агента — два шари силуету (кільце вибору, заливка) і номер; вікна в піні нема", () => {
  const m = SRC.match(/ {2}function logoPinSVG\(label\) \{[\s\S]*?\n {2}\}/);
  assert.ok(m, "у comment-layer.js немає logoPinSVG");
  // eslint-disable-next-line no-new-func
  const logoPinSVG = new Function("logoPinPath", "logoPinWidth", "LOGO_WINDOW", `${m[0]}\nreturn logoPinSVG;`)(logoPinPath, logoPinWidth, LOGO_WINDOW);
  const d30 = logoPinPath(30, 24);
  assert.equal(logoPinSVG("12"), `<svg class="lgs" width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><path class="lgr" d="${d30}"/>`
    + `<path class="lgf" d="${d30}"/></svg>`);
  const d24 = logoPinPath(24, 24);
  assert.equal(logoPinSVG("7"), `<svg class="lgs" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path class="lgr" d="${d24}"/>`
    + `<path class="lgf" d="${d24}"/></svg>`);
  assert.doesNotMatch(SRC, /lgw/, "номер у піна агента є завжди (і без команди), тож вікна логотипа в піні нема");
  assert.match(SRC, /const logo = !glyph && mark === 'agent';[^\n]*\n\s+if \(p\.classList\.contains\('lg'\) !== logo\) \{[\s\S]{0,400}?\n\s+p\.style\.transition = 'none'; p\.classList\.toggle\('lg', logo\); void p\.offsetWidth; p\.style\.transition = '';\n\s+\}\n\s+if \(logo\) p\.insertAdjacentHTML\('beforeend', logoPinSVG\(label\)\);/,
    "силует — лише в пін із маркою агента, не в кластер; клас lg знімається, коли марки нема; зміна форми — без ковзання (transform не анімується)");
});

test("коментатор: у каналі без команди пін агента теж з номером — тим самим, що й рядок «Агента» (рішення 03.12.2026)", () => {
  assert.doesNotMatch(SRC, /this\.appLocal \? '' :|this\.appLocal \|\| !c \? ''/, "номер не ховається в каналі без команди");
  assert.match(SRC, /this\._paintPin\(p, \{ label: String\(this\._seqOf\(c\)\), mark: this\._markOf\(c\), ids: \[c\.id\] \}\);/, "DOM-пін");
  assert.match(SRC, /: it\.cluster \? String\(it\.ids\.length\) : \(c \? String\(this\._seqOf\(c\)\) : ''\);/, "пін полотна");
  assert.match(SRC, /\{ n: this\._seqOf\(c\), scope: scope\(c\)/, "рядок «Агента» бере той самий номер зі знімка");
  assert.doesNotMatch(SRC, /\.root\.local \.seq\{display:none\}/, "номер картки й поповера коментатора теж видно");
});
