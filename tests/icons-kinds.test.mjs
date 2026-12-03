// flow-2g Г1 Т-Г1.1: один набір іконок типів вузлів і шарів анатомії.
import test from "node:test";
import assert from "node:assert/strict";
import { LAYER_META, LAYERS } from "../app/flow-anatomy.js";
import { ICONS, KIND_ICON, ico, icoInline } from "../app/icons.js";
import { SET } from "../bin/icons-set.mjs";

test("KIND_ICON покриває всі типи вузлів і кожне імʼя є в спрайті", () => {
  for (const k of ["screen", "state", "decision", "sub", "start", "end", "flow", "loose"]) {
    assert.ok(KIND_ICON[k], `немає іконки для ${k}`);
    assert.ok(ICONS[KIND_ICON[k]], `у спрайті немає ${KIND_ICON[k]}`);
  }
});
test("LAYER_META (єдине джерело іконок шарів) покриває п’ять шарів і імена є в спрайті", () => {
  for (const l of LAYERS) assert.ok(ICONS[LAYER_META[l].icon], l);
});
test("символи типів і анатомії — набір B: сітка 16, лінія 1.25, round", () => {
  for (const n of ["kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"]) {
    assert.match(ICONS[n], /viewBox="0 0 16 16"/, n);
    assert.match(ICONS[n], /stroke-width="1\.25"/, n);
    assert.match(ICONS[n], /stroke-linecap="round"/, n);
  }
});
test("icoInline вставляє вміст символу, без <use>, без <symbol> і без залежності від спрайта", () => {
  const s = icoInline("ksub", 14);
  assert.match(s, /^<svg [^>]*viewBox="0 0 16 16"/);
  assert.ok(!s.includes("<use") && !s.includes("symbol") && !s.includes('id="'));
  assert.ok(s.includes(SET.subflow), "вміст — обʼєкт набору subflow");
  assert.throws(() => icoInline("нема"), /icons/);
});
test("icoInline переносить кореневі атрибути символу і сам ставить «без заливки» (крапки «⋯» лишаються суцільними)", () => {
  assert.match(icoInline("dots", 15), /<path [^>]*fill="currentColor" stroke="none"/);
  assert.match(icoInline("ksub"), /^<svg [^>]*stroke="currentColor"[^>]*stroke-width="1\.25"[^>]*fill="none"/);
  assert.match(icoInline("figma"), /^<svg [^>]*fill="none"[^>]*stroke-width="1\.7"/, "марка несе свій fill — другого не додаємо");
  assert.equal((icoInline("figma").match(/ fill="none"/g) || []).length, 1);
});
test("ico() лишається <use>", () => assert.match(ico("ksub"), /<use href="#i-ksub"\/>/));

test("UI-icons 1B: Старт — суцільний диск, Фініш — «бичаче око»; різні на 14 px", () => {
  const solid = (s) => (s.match(/fill="currentColor" stroke="none"/g) || []).length;
  assert.equal((ICONS.kstart.match(/<path/g) || []).length, 1, "Старт — одна форма");
  assert.equal(solid(ICONS.kstart), 1, "Старт — суцільний");
  assert.equal((ICONS.kend.match(/<path/g) || []).length, 2, "Фініш: кільце + крапка");
  assert.equal(solid(ICONS.kend), 1, "Фініш: крапка суцільна, кільце — тіло");
  assert.notEqual(icoInline("kstart", 14), icoInline("kend", 14));
});
test("UI-08: одна іконка підфлоу — і в «Шарах», і в рядках флоу", () => {
  assert.equal(KIND_ICON.flow, KIND_ICON.sub);
  assert.equal(KIND_ICON.flow, "ksub");
});
