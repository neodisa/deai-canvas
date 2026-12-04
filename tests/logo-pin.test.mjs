/* Пін агента — силует логотипа (спека пінів 2.1). Контур і вікно логотипа живуть в `app/logo.js` (кнопка «Задачі» малює їх
   байт у байт як досі); з них — силует піна будь-якої ширини (`logoPinPath`) і ширина під номер (`logoPinWidth`). Коментатор
   нічого не імпортує із застосунку (принцип 6), тож тримає копію — `commenter/src/logo-pin.js`; тут вона звіряється з оригіналом,
   а шапка форми й пін коментатора — з контуром. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import * as APP from "../app/logo.js";

const { LOGO_SVG, LOGO_OUTLINE, LOGO_WINDOW, LOGO_TIP_X, LOGO_BODY_Y, logoPinPath, logoPinWidth } = APP;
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
