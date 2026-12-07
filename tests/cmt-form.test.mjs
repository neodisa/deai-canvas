/** Вигляд і мова форми коментатора (0.35): що оболонка віддає в `host.theme` / `host.labels`. */
import assert from "node:assert/strict";
import test from "node:test";

import { CMT_THEME_KEYS, cmtLabels, cmtLabelsPins, cmtTheme } from "../app/cmt-form.js";
import { DICT, t } from "../app/i18n.js";

test("cmtTheme: лише відомі токени, обрізані; порожні пропущено", () => {
  const vars = { "--s2": " rgb(1, 2, 3) ", "--sel": "", "--bogus": "x" };
  assert.deepEqual(cmtTheme({ getPropertyValue: (k) => vars[k] ?? "" }), { s2: "rgb(1, 2, 3)" });
  assert.ok(CMT_THEME_KEYS.includes("on-sel") && CMT_THEME_KEYS.includes("sel-tint-2") && !CMT_THEME_KEYS.includes("s0"));
});

test("cmtLabels: усі вісім підписів є в обох мовах, шаблони зі своїми токенами", () => {
  const seen = Object.keys(cmtLabels((k) => k)).sort();
  assert.deepEqual(seen, ["area", "cancel", "clear", "multiTitle", "placeholder", "quote", "submit", "target"]);
  for (const lang of ["uk", "en"]) {
    for (const k of ["cmtFormPh", "cmtFormCancel", "cmtFormSubmit", "cmtFormTarget", "cmtFormQuote", "cmtFormArea", "cmtFormMulti", "cmtFormClear"]) {
      assert.equal(typeof DICT[lang][k], "string", `${lang}.${k}`);
    }
    assert.match(DICT[lang].cmtFormTarget, /\{tag\}.*\{text\}/);
    assert.match(DICT[lang].cmtFormQuote, /\{text\}/);
    assert.match(DICT[lang].cmtFormArea, /\{target\}/);
    assert.match(DICT[lang].cmtFormMulti, /\{n\}/);
  }
  assert.equal(cmtLabels(t).placeholder, "Що змінити?");
});

test("cmtLabelsPins: усе з cmtLabels, але кнопка й плейсхолдери за адресатом; cmtLabels без змін", () => {
  const k = cmtLabelsPins((x) => x);
  assert.deepEqual(k, { ...cmtLabels((x) => x), submit: "cmtFormSend", submitLocal: "cmtFormSendLocal", submitProject: "cmtFormSendProject", placeholderLocal: "cmtFormPh", placeholderProject: "ptComment",
    tagNames: { a: "fgUTagA", button: "fgUTagButton", input: "fgUTagInput", img: "fgUTagImg", h1: "fgUTagHeading", h2: "fgUTagHeading", h3: "fgUTagHeading" } });
  assert.ok(!("tagNames" in cmtLabels((x) => x)), "превʼю не отримує назв ролей");
  assert.equal(cmtLabels((x) => x).submit, "cmtFormSubmit", "превʼю лишається з «Коментувати»");
  assert.ok(!("placeholderLocal" in cmtLabels((x) => x)) && !("placeholderProject" in cmtLabels((x) => x)));
  /* 0.42: плейсхолдер агента — той самий «Що змінити?», що й загальний; коментаря — «Коментар»; кнопка — за адресатом (`submitLocal`/`submitProject`), `submit` — запасний */
  for (const lang of ["uk", "en"]) for (const key of ["cmtFormPh", "ptComment", "cmtFormSend", "cmtFormSendLocal", "cmtFormSendProject"]) assert.equal(typeof DICT[lang][key], "string", `${lang}.${key}`);
  assert.equal(DICT.uk.cmtFormPh, "Що змінити?");
  assert.equal(DICT.uk.ptComment, "Коментар");
  assert.equal(DICT.en.cmtFormPh, "What should change?");
  assert.equal(DICT.en.ptComment, "Comment");
  assert.equal(DICT.uk.cmtFormSend, "Надіслати");
  assert.equal(DICT.en.cmtFormSend, "Post");
  assert.equal(DICT.uk.cmtFormSendLocal, "Надіслати агенту");
  assert.equal(DICT.uk.cmtFormSendProject, "Коментувати");
  assert.equal(DICT.en.cmtFormSendLocal, "Send to agent");
  assert.equal(DICT.en.cmtFormSendProject, "Comment");
});
