// flow-2g Г3: нові/перейменовані тексти — пара UK/EN, EN без кирилиці.
import test from "node:test";
import assert from "node:assert/strict";
import { DICT, setLang, t } from "../app/i18n.js";

const UK = DICT.uk, EN = DICT.en;
const STR = ["fgToolHand", "fgSelBar", "fgCtxRemoveSel", "fgKeyHand", "fgKeySpacePan", "fgKeyShiftClick"];
test("нові ключі Г3 — парою UK/EN, EN без кирилиці", () => {
  for (const k of STR) {
    assert.equal(typeof UK[k], "string", `UK ${k}`); assert.equal(typeof EN[k], "string", `EN ${k}`);
    assert.ok(UK[k] && EN[k], k);
    assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(EN[k]), `EN ${k} без кирилиці`);
  }
  assert.equal(typeof UK.fgSelCount, "function"); assert.equal(typeof EN.fgSelCount, "function");
});
test("плашка й інструменти: «N вибрано» / «N selected»; «Вказівник · V», «Рука · H»", () => {
  setLang("uk");
  try {
    assert.equal(t("fgSelCount", 3), "3 вибрано");
    assert.deepEqual([t("fxToolSelect"), t("fgToolHand")], ["Вказівник · V", "Рука · H"]);
    setLang("en");
    assert.equal(t("fgSelCount", 2), "2 selected");
    assert.deepEqual([t("fxToolSelect"), t("fgToolHand")], ["Pointer · V", "Hand · H"]);
    assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(t("fgSelCount", 2)));
  } finally { setLang("uk"); }
});
