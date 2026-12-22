/* Кожна названа відмова сервера про вибрані елементи має свій рядок (B3b). */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang, t } from "../app/i18n.js";
import { errorText } from "../app/agent-views.js";

for (const lang of ["uk", "en"]) test(`${lang}: чотири коди — не загальний рядок`, () => {
  setLang(lang);
  for (const c of ["bad-context", "context-count", "context-element", "context-total"]) {
    assert.notEqual(errorText(c), t("agmErrGeneric"), c);
    assert.ok(errorText(c).length > 10, c);
  }
});
