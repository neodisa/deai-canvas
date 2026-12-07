import assert from "node:assert/strict";
import test from "node:test";
import { agentRowHTML, agentRowsHTML } from "../app/first-run.js";
import { agentsOfferHTML, whatsNewCardHTML } from "../app/offers-view.js";
import { agentRows } from "../app/setup-model.js";

const E = (v, extra = "") => ({ version: v, lead: `Лід ${v}${extra}`, groups: [{ kind: "new", items: [{ t: "Назва", d: `опис ${v}` }] }, { kind: "changed", items: [{ t: "C і G", d: "— приціл" }] }] });
const label = (k) => ({ new: "Нове", changed: "Змінено", fixed: "Виправлено" })[k];

test("whatsNewCardHTML: розмітка за прототипом, один запис — без заголовка версії", () => {
  const h = whatsNewCardHTML({ title: "Що нового в Deai 0.42", entries: [E("0.42.0")], okLabel: "Зрозуміло", groupLabel: label });
  assert.match(h, /^<form class="cv-form wn" role="dialog" aria-modal="true" aria-labelledby="wn-h" novalidate><h2 class="cv-form-h" id="wn-h">Що нового в Deai 0.42<\/h2><div class="wn-body"><p class="wn-lead">Лід 0\.42\.0<\/p>/);
  assert.match(h, /<section><h3 class="wn-sec-h">Нове<\/h3><ul class="wn-list"><li><b>Назва<\/b> опис 0\.42\.0<\/li><\/ul><\/section><section><h3 class="wn-sec-h">Змінено<\/h3>/);
  assert.match(h, /<div class="cv-ask-row"><button type="submit" data-a="ok" data-autofocus>Зрозуміло<\/button><\/div><\/form>$/);
  assert.ok(!h.includes("wn-ver"));
});
test("whatsNewCardHTML: кілька записів — заголовок версії над кожним; усе екрановано", () => {
  const h = whatsNewCardHTML({ title: "<i>T</i>", entries: [E("0.43.0", "<script>"), E("0.42.0")], okLabel: "ОК", groupLabel: label });
  assert.equal((h.match(/class="wn-ver"/g) || []).length, 2);
  assert.ok(h.indexOf("0.43.0") < h.indexOf("0.42.0"), "новіші вище");
  assert.ok(!h.includes("<script>") && !h.includes("<i>T</i>"));
  assert.ok(h.includes("&lt;script&gt;") && h.includes("&lt;i&gt;T"));
});

const AG = (id, state, extra = {}) => ({ id, name: `Agent ${id}`, state, files: ["f"], ours: false, ...extra });
test("agentRowHTML: той самий рядок, що в складі agentRowsHTML (рефакторинг без зміни виводу)", () => {
  const agents = [AG("a", "missing"), AG("b", "stale"), AG("c", "ok", { ours: true })];
  const whole = agentRowsHTML({ agents, path: null, paths: {} });
  for (const r of agentRows(agents)) assert.ok(whole.includes(agentRowHTML(r, false)), r.id);
});
test("agentsOfferHTML: рядки агентів, без зайвих рядків; «Не зараз» → «Готово»; екранування; busy", () => {
  const rows = agentRows([AG("a", "missing"), AG("b", "stale")]);
  const h = agentsOfferHTML({ title: "Підключити агента до простору «<b>»?", rows, laterLabel: "Не зараз", doneLabel: "Готово" });
  assert.match(h, /^<form class="cv-form ao" role="dialog" aria-modal="true" aria-labelledby="ao-h" novalidate><h2 class="cv-form-h" id="ao-h">Підключити агента до простору «&lt;b&gt;»\?<\/h2><div class="set-rows fr-run">/);
  assert.equal((h.match(/data-th="ag" data-v="agent"/g) || []).length, 2);
  assert.match(h, /data-agent="a"[\s\S]*data-button="connect"/);
  assert.match(h, /data-agent="b"[\s\S]*data-button="update"/);
  for (const gone of ["fr-run-cmd", "fr-files", "othercopy", "runcopy"]) assert.ok(!h.includes(gone), gone);
  assert.match(h, /<button type="button" data-a="cancel" data-autofocus>Не зараз<\/button><\/div><\/form>$/);
  const done = agentsOfferHTML({ title: "T", rows: agentRows([AG("a", "ok", { ours: true })]), any: true, laterLabel: "Не зараз", doneLabel: "Готово" });
  assert.match(done, /<button type="submit" data-a="ok" data-autofocus>Готово<\/button>/);
  assert.ok(!done.includes("Не зараз"));
  const busy = agentsOfferHTML({ title: "T", rows, busy: true, laterLabel: "x", doneLabel: "y" });
  assert.equal((busy.match(/ disabled/g) || []).length, 2);
});
