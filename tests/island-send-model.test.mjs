// Моделі кнопок відправки: торець капсули «↑ N» (картки, які можна віддати) і кругла «↑» композера.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { capOf, islandCardsCap, islandSendModel } from "../app/island-agent.js";
import { queueWhy } from "../app/agent-chat-model.js";

const tr = (lang) => (key, ...a) => { const v = DICT[lang][key]; if (v === undefined) throw new Error(key); return typeof v === "function" ? v(...a) : v; };
const SLOT = { state: "queued", reason: "slot", pins: ["a", "b"] };
const TASK = { state: "queued", reason: "task", pins: ["a"] };
const CHAT = { state: "queued", reason: "task", pins: ["a"], waitingFor: { title: "  Second   chat  " } };

test("торець: нема чого віддавати — нема й торця", () => {
  for (const n of [0, -2, undefined, NaN]) assert.equal(islandCardsCap({ n, t: tr("uk") }), null, String(n));
});

test("торець: «↑ N», назва «Надіслати · N», підказка «Віддати всі · N» — двома мовами; чужий агент лише дописує попередження", () => {
  for (const lang of ["uk", "en"]) {
    const t = tr(lang);
    assert.deepEqual(islandCardsCap({ n: 3, t }), { show: true, kind: "primary", pressed: null, n: 3, icon: "up", label: t("islCapLabel", 3), tip: t("agkAll", 3), action: "send" });
    assert.equal(islandCardsCap({ n: 3, external: true, t }).tip, `${t("agkAll", 3)}. ${t("agmExternalWarn")}`);
  }
});

test("торець: середовище не готове — причина в назві, дія «відкрити», нічого не віддає", () => {
  const t = tr("uk");
  const m = islandCardsCap({ n: 2, ready: false, t });
  assert.deepEqual([m.kind, m.action, m.label, m.tip], ["default", "open", t("islSendNotReadyLabel", 2), t("islSendNotReadyTip")]);
});

test("`capOf`: модель → `agent.send` ДС (число рядком, стала дія делегації); нема торця — `null`", () => {
  const t = tr("uk");
  assert.equal(capOf(null), null);
  assert.deepEqual(capOf(islandCardsCap({ n: 3, t })), { text: "3", kind: "primary", pressed: null, icon: "up", label: t("islCapLabel", 3), tip: t("agkAll", 3), attrs: 'data-act="agentcap"' });
});

test("причина черги: слот, задача, «у чаті X» (назва без зайвих пробілів, не довша за 40), безіменний чат — слово «Чат»; без ходу в черзі — порожньо", () => {
  const t = tr("uk");
  assert.equal(queueWhy(SLOT, t), t("agmQueueSlot"));
  assert.equal(queueWhy(TASK, t), t("agmQueueTask"));
  assert.equal(queueWhy(CHAT, t), t("agmQueueTaskChat", "Second chat"));
  assert.equal(queueWhy({ ...CHAT, waitingFor: { title: " " } }, t), t("agmQueueTaskChat", t("agmHistUntitled")));
  assert.equal(queueWhy({ ...CHAT, waitingFor: { title: "x".repeat(60) } }, t), t("agmQueueTaskChat", `${"x".repeat(39)}…`));
  assert.equal(queueWhy({ state: "running" }, t), "");
  assert.equal(queueWhy(null, t), "");
});

test("кругла «↑» композера: без числа пачки; чернетка чи чипи дозволяють відправку; без готового середовища вимкнена", () => {
  const t = tr("uk");
  const r = (over) => islandSendModel({ ready: true, t, ...over });
  assert.deepEqual(r({}), { kind: "ghost", icon: "up", label: t("agmSend"), disabled: true }, "порожньо: тиха й вимкнена");
  assert.equal(r({ draft: "hi" }).disabled, false, "текст дозволяє відправку");
  assert.equal(r({ draft: "   " }).disabled, true, "пробіли — не текст");
  assert.equal(r({ pending: 2 }).disabled, false);
  assert.equal(r({ pending: 2 }).label, t("agmSend"), "числа на кнопці й у назві нема: піни видні чипами");
  assert.equal(r({ pending: 2, ready: false }).disabled, true, "середовище не готове");
  assert.equal(r({ external: true }).label, `${t("agmSend")}. ${t("agmExternalWarn")}`);
});
