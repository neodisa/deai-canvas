import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";

// Ключі за реальним кодом: cmxEmptyOpen / cmxWith (рішення ДВ16), значення — з таблиці плану.
const ROWS = [
  ["ptComment", "Коментар", "Comment"], ["ptCommentTip", "Коментар · C", "Comment · C"],
  ["ptAsk", "Запитати агента", "Ask the agent"], ["ptAskTip", "Запитати агента · G", "Ask the agent · G"],
  ["ptCommentPh", "Напишіть коментар", "Write a comment"], ["ptAskPh", "Що агенту змінити тут?", "What should the agent change here?"],
  ["cmtFormSend", "Надіслати", "Post"],
  ["ptOnScreens", "Коментарі ставляться на екрани — клацніть по екрану", "Comments go on screens — click a screen"],
  ["cmxEmptyOpen", "Відкритих коментарів немає", "No open comments"],
  ["agxTunerReset", "Скинути правки тюнера", "Discard tuner tweaks"], ["agxTakeBack", "Забрати в агента", "Take back from the agent"],
  ["cmxWith", "в агента", "with the agent"], ["agxReopen", "Відкрити знову", "Reopen"],
];
const MOVED = ["agxTunerTitle", "agxTunerResetAsk"];

test("рядки v6: кожен ключ є в UK і EN з дослівним значенням", () => {
  for (const [k, uk, en] of ROWS) { setLang("uk"); assert.equal(t(k), uk, `${k} uk`); setLang("en"); assert.equal(t(k), en, `${k} en`); }
});
test("agxTunerTitle: відмінювання UK і однина EN", () => {
  setLang("uk"); assert.deepEqual([1, 2, 5, 11, 12, 14, 21, 24].map((n) => t("agxTunerTitle", n)), ["1 правка стилю", "2 правки стилю", "5 правок стилю", "11 правок стилю", "12 правок стилю", "14 правок стилю", "21 правка стилю", "24 правки стилю"]);
  setLang("en"); assert.deepEqual([1, 3].map((n) => t("agxTunerTitle", n)), ["1 style tweak", "3 style tweaks"]);
});
test("повторно використані ключі існують (не дублюються з новим текстом)", () => {
  setLang("uk");
  for (const k of ["cmtTitle", "cmtClosed", "cmtResolve", "agDelegate", "cmtFormCancel", "cmtNoMatch", "agTitle"]) assert.notEqual(t(k), k, k);
  assert.equal(t("cmtReplies", 2).includes("2"), true);
});
test("ключі проходу 2 оголошені один раз у блоці pass2 кожного словника (без дублів і порожніх маркерів)", () => {
  const src = readFileSync(new URL("../app/i18n.js", import.meta.url), "utf8");
  for (const k of [...ROWS.map((r) => r[0]), ...MOVED]) assert.equal((src.match(new RegExp(`^\\s+${k}:`, "gm")) || []).length, 2, `${k}: рівно по одному в uk і en`);
  const blocks = src.split("/* flow-2c: pass2 */");
  assert.equal(blocks.length, 3, "по одному маркеру в UK і EN");
  for (const part of [blocks[1], blocks[2]]) {
    const body = part.split(/\n\s*\/\*/)[0];
    for (const k of [...ROWS.map((r) => r[0]), ...MOVED]) assert.match(body, new RegExp(`^\\s+${k}:`, "m"), `${k} у блоці pass2`);
  }
  for (const m of src.matchAll(/\/\* flow-2c: [^*]+\*\/\n(?=\s*\/\*)/g)) assert.fail(`порожній маркер: ${m[0].trim()}`);
});
