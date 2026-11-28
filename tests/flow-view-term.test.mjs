import assert from "node:assert/strict";
import test from "node:test";
import { termLabel } from "../app/flow-view.js";
import { DICT } from "../app/i18n.js";

const trOf = (lang) => (k) => DICT[lang][k];
const start = (label) => ({ kind: "start", label });
const end = (label) => ({ kind: "end", label });

test("termLabel: kicker — «Старт»/«Фініш» мовою інтерфейсу", () => {
  assert.deepEqual(termLabel(start(""), trOf("uk")), { kick: "Старт", name: "" });
  assert.deepEqual(termLabel(end(""), trOf("uk")), { kick: "Фініш", name: "" });
  assert.equal(termLabel(start(""), trOf("en")).kick, DICT.en.flowStart);
  assert.equal(termLabel(end(""), trOf("en")).kick, DICT.en.flowEnd);
});
test("termLabel: типова назва (UK чи EN) — name порожня, у будь-якій мові інтерфейсу", () => {
  for (const lang of ["uk", "en"]) for (const l of ["uk", "en"]) {
    assert.equal(termLabel(start(DICT[l].flowStart), trOf(lang)).name, "", `Старт ${l} у ${lang}`);
    assert.equal(termLabel(end(DICT[l].flowEnd), trOf(lang)).name, "", `Фініш ${l} у ${lang}`);
  }
});
test("termLabel: власна назва — name === label (без зайвих пробілів по краях); не плутає Старт з Фінішем", () => {
  assert.deepEqual(termLabel(start("Вхід у кабінет"), trOf("uk")), { kick: "Старт", name: "Вхід у кабінет" });
  assert.equal(termLabel(end("Оплачено"), trOf("en")).name, "Оплачено");
  assert.equal(termLabel(start(DICT.uk.flowEnd), trOf("uk")).name, DICT.uk.flowEnd, "типова назва Фінішу на Старті — вже власна");
  assert.equal(termLabel(end(DICT.uk.flowStart), trOf("uk")).name, DICT.uk.flowStart);
  assert.equal(termLabel(start("  Вхід  "), trOf("uk")).name, "Вхід");
});
