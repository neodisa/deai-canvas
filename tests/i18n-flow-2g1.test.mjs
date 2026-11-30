// flow-2g Г1: нові/перейменовані тексти — пара UK/EN, EN без кирилиці, нові назви шарів.
import test from "node:test";
import assert from "node:assert/strict";
import { DICT } from "../app/i18n.js";
import { ICONS } from "../app/icons.js";
import { LAYERS, LAYER_META } from "../app/flow-anatomy.js";

const UK = DICT.uk, EN = DICT.en;
const NEW = ["fgSubDefault", "fgAnDataTip", "fgAnInputTip", "fgAnGoTip", "fgAnInplaceTip", "fgAnExitTip",
  "fgActMore", "fgMoreRoute", "fgMoreAgent", "fgCtxUndo", "fgCtxRedo", "fgWalkOffPath", "fgWalkDone"];
test("нові ключі — парою UK/EN, EN без кирилиці", () => {
  for (const k of NEW) {
    assert.equal(typeof UK[k], "string", `UK ${k}`); assert.equal(typeof EN[k], "string", `EN ${k}`);
    assert.ok(UK[k] && EN[k], k);
    assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(EN[k]), `EN ${k} без кирилиці`);
  }
});
test("P18: нові назви шарів і «Подія» / «Нотатка агенту» (UK і EN)", () => {
  const keys = ["fvAnData", "fvAnInput", "fvAnGo", "fvAnInplace", "fvAnExit"];
  assert.deepEqual(keys.map((k) => UK[k]), ["Що показуємо", "Що вводять", "Куди ведуть кліки", "Що змінюється тут", "Як вийти"]);
  assert.deepEqual(keys.map((k) => EN[k]), ["What it shows", "What is entered", "Where clicks lead", "What changes here", "How to leave"]);
  assert.deepEqual([UK.fxActWhen, UK.fxActNote, EN.fxActWhen, EN.fxActNote], ["Подія", "Нотатка агенту", "Event", "Note for the agent"]);
});
test("P18: LAYER_META — назва, підказка й іконка кожного шару існують", () => {
  for (const l of LAYERS) {
    const m = LAYER_META[l];
    assert.ok(UK[m.label] && UK[m.tip] && EN[m.tip], l);
    assert.ok(ICONS[m.icon], `${l}: іконки ${m.icon} нема у спрайті`);
  }
  assert.deepEqual(LAYERS.map((l) => LAYER_META[l].label), ["fvAnData", "fvAnInput", "fvAnGo", "fvAnInplace", "fvAnExit"]);
});
