import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { SPEC_WORDS, SPEC_CHANGED, SPEC_ASK } from "./_island-words.mjs";

const KEY = { reading: "islWordReading", thinking: "islWordThinking", working: "islWordWorking", checking: "islWordChecking",
  finishing: "islWordFinishing", editing: "islWordEditing", waiting: "islWordWaiting", done: "islWordDone", stopped: "islWordStopped", off: "islWordOff" };

for (const lang of ["uk", "en"]) {
  test(`слова станів острівця (${lang}) — таблиця 3.2; «спокій» бере назву панелі`, () => {
    for (const [state, key] of Object.entries(KEY)) assert.equal(DICT[lang][key], SPEC_WORDS[lang][state], `${lang}.${key}`);
    assert.equal(DICT[lang].agTitle, SPEC_WORDS[lang].idle);
    assert.equal(DICT[lang].islChanged, SPEC_CHANGED[lang]);
  });
  test(`підпис «Запитати агента» (${lang}) — лише назва, без підказки клавіші`, () => {
    assert.equal(DICT[lang].islAskAgent, SPEC_ASK[lang]);
    assert.ok(!DICT[lang].islAskAgent.includes("·"), "без роздільника «·»");
    assert.ok(!DICT[lang].islAskAgent.includes("G"), "без клавіші G");
  });
}
