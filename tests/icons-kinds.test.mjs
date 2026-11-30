// flow-2g Г1 Т-Г1.1: один набір іконок типів вузлів і шарів анатомії.
import test from "node:test";
import assert from "node:assert/strict";
import { LAYER_META, LAYERS } from "../app/flow-anatomy.js";
import { ICONS, KIND_ICON, ico, icoInline } from "../app/icons.js";

test("KIND_ICON покриває всі типи вузлів і кожне імʼя є в спрайті", () => {
  for (const k of ["screen", "state", "decision", "sub", "start", "end", "flow", "loose"]) {
    assert.ok(KIND_ICON[k], `немає іконки для ${k}`);
    assert.ok(ICONS[KIND_ICON[k]], `у спрайті немає ${KIND_ICON[k]}`);
  }
});
test("LAYER_META (єдине джерело іконок шарів) покриває п’ять шарів і імена є в спрайті", () => {
  for (const l of LAYERS) assert.ok(ICONS[LAYER_META[l].icon], l);
});
test("нові символи — сітка 24, stroke 1.7, round", () => {
  for (const n of ["kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"]) {
    assert.match(ICONS[n], /viewBox="0 0 24 24"/, n);
    assert.match(ICONS[n], /stroke-width="1.7"/, n);
    assert.match(ICONS[n], /stroke-linecap="round"/, n);
  }
});
test("icoInline вставляє вміст символу, без <use>, без <symbol> і без залежності від спрайта", () => {
  const s = icoInline("ksub", 14);
  assert.match(s, /^<svg [^>]*viewBox="0 0 24 24"/);
  assert.ok(!s.includes("<use") && !s.includes("symbol") && !s.includes('id="'));
  assert.match(s, /M6\.5 5\.5v13/);
  assert.throws(() => icoInline("нема"), /icons/);
});
test("icoInline переносить кореневі атрибути символу (заливка «⋯» не губиться)", () => {
  assert.match(icoInline("dots", 15), /<svg [^>]*fill="currentColor"[^>]*stroke="none"/);
  assert.match(icoInline("ksub"), /fill="none"[^>]*stroke="currentColor"[^>]*stroke-width="1.7"/);
});
test("ico() лишається <use>", () => assert.match(ico("ksub"), /<use href="#i-ksub"\/>/));

test("UI-icons 1B: Старт — заливна крапка, Фініш — «бичаче око»; різні на 14 px", () => {
  assert.match(ICONS.kstart, /<circle [^>]*r="6\.5"[^>]*fill="currentColor"/);
  assert.ok(!/<rect/.test(ICONS.kstart), "Старт без капсули");
  assert.equal((ICONS.kend.match(/<circle/g) || []).length, 2, "Фініш: кільце + крапка");
  assert.match(ICONS.kend, /<circle [^>]*r="4"[^>]*fill="currentColor"/);
  assert.ok(!/<rect/.test(ICONS.kend), "Фініш без капсули");
  assert.notEqual(icoInline("kstart", 14), icoInline("kend", 14));
});
test("UI-08: одна іконка підфлоу — і в «Шарах», і в рядках флоу", () => {
  assert.equal(KIND_ICON.flow, KIND_ICON.sub);
  assert.equal(KIND_ICON.flow, "ksub");
});
