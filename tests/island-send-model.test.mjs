// Модель кнопок відправки (`islandSendModel`): торець капсули, кругла «↑ N» композера й підказка черги — одна функція на всі стани (рішення 07.12, правила 1 і 5; C5–C7).
import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { capOf, islandSendModel } from "../app/island-agent.js";
import { queueWhy } from "../app/agent-chat-model.js";
import { createIslandSendRows } from "./_send-rows.mjs";

const tr = (lang) => (key, ...a) => { const v = DICT[lang][key]; if (v === undefined) throw new Error(key); return typeof v === "function" ? v(...a) : v; };
const SLOT = { state: "queued", reason: "slot", pins: ["a", "b"] };
const TASK = { state: "queued", reason: "task", pins: ["a"] };
const CHAT = { state: "queued", reason: "task", pins: ["a"], waitingFor: { title: "  Second   chat  " } };
const BASE = { where: "cap", inside: true, ready: true, running: false, pending: 0, queued: null, external: false, draft: "" };
const pick = (m) => ({ show: m.show, kind: m.kind, pressed: m.pressed, n: m.n, icon: m.icon, action: m.action, disabled: m.disabled });

/* Торець (композер закритий): стан → вид і дія. Рядки — «що бачить дизайнер» за таблицею рішень 07.12; текст — окремо, нижче, у двох мовах. */
const CAP = [
  ["не «Тут» (Зовні, Огляд, Флоу): торця нема, навіть із пачкою", { inside: false, pending: 3 }, { show: false, action: null }],
  ["пачка порожня, черги нема: торця нема", {}, { show: false, action: null }],
  ["пачка 3, хід не йде: заповнений «↑ 3», шле пачку", { pending: 3 }, { show: true, kind: "primary", pressed: null, n: 3, icon: "up", action: "send", disabled: false }],
  ["пачка 3, хід іде: той самий торець (піде після поточної), можна поставити в чергу", { pending: 3, running: true }, { show: true, kind: "primary", pressed: false, n: 3, icon: "up", action: "send" }],
  ["пачка порожня, є хід у черзі: порожній торець із годинником, «натиснуто», другий клік скасовує", { queued: SLOT }, { show: true, kind: "default", pressed: true, n: 2, icon: "clock", action: "queue-cancel", disabled: false }],
  ["те саме, поки хід іде", { queued: SLOT, running: true }, { show: true, kind: "default", pressed: true, n: 2, icon: "clock", action: "queue-cancel" }],
  ["у черзі 2 і прийшов 1 новий: заповнений, лічить ТІЛЬКИ новий (C6), шле й зливає", { queued: SLOT, pending: 1, running: true }, { show: true, kind: "primary", pressed: null, n: 1, icon: "up", action: "send" }],
  ["середовище не готове, пачка 2: торець із причиною, дія — відкрити агента (не слати)", { ready: false, pending: 2 }, { show: true, kind: "default", pressed: null, n: 2, icon: "up", action: "open", disabled: false }],
  ["середовище не готове й нічого не чекає: торця нема", { ready: false }, { show: false }],
  ["чужий агент працює, пачка 2: торець той самий (лише попередження в підказці), не вимкнений", { external: true, pending: 2 }, { show: true, kind: "primary", n: 2, action: "send", disabled: false }],
  ["текст чернетки торця не стосується: чернетка є, пачки нема — торця нема (C7)", { draft: "hello" }, { show: false, action: null }],
  ["текст чернетки не додає торцю кнопки й не міняє число", { pending: 1, draft: "hello" }, { show: true, n: 1, action: "send" }],
];
for (const [name, over, want] of CAP) {
  test(`торець: ${name}`, () => {
    const m = islandSendModel({ ...BASE, ...over, t: tr("uk") });
    for (const [k, v] of Object.entries(want)) assert.deepEqual(m[k], v, `${k}`);
  });
}

test("торець: порожній торець у черзі кінчає порожнім «show: false» без ходу, а хід без пінів (старий журнал) лічить нуль, а не NaN", () => {
  const m = islandSendModel({ ...BASE, queued: { state: "queued", reason: "slot" }, t: tr("uk") });
  assert.equal(m.n, 0); assert.equal(m.action, "queue-cancel");
  assert.equal(islandSendModel({ ...BASE, pending: "x", t: tr("uk") }).show, false, "нечислова пачка — нуль");
  assert.equal(islandSendModel({ ...BASE, pending: -4, t: tr("uk") }).show, false, "від'ємна пачка — нуль");
});

test("торець: тексти двома мовами (мітка, підказка, причина черги) за рядками таблиці", () => {
  const rows = createIslandSendRows();
  for (const lang of ["uk", "en"]) {
    const t = tr(lang);
    for (const [name, over, label, tip] of rows) {
      const m = islandSendModel({ ...BASE, ...over, t });
      assert.equal(m.label, label(t), `${lang}: мітка — ${name}`);
      assert.equal(m.tip, tip(t), `${lang}: підказка — ${name}`);
    }
  }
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

test("кругла «↑ N» композера: ті самі підписи, що були в панелі; чернетка дозволяє відправку, хід у черзі сам по собі — ні; без готового середовища вимкнена", () => {
  const t = tr("uk");
  const r = (over) => islandSendModel({ ...BASE, where: "round", ...over, t });
  assert.deepEqual(pick(r({})), { show: true, kind: "ghost", pressed: null, n: 0, icon: "up", action: "send", disabled: true }, "порожньо: тиха й вимкнена");
  assert.equal(r({ draft: "hi" }).disabled, false, "текст дозволяє відправку");
  assert.equal(r({ draft: "   " }).disabled, true, "пробіли — не текст");
  assert.equal(r({ pending: 2 }).disabled, false);
  assert.equal(r({ queued: SLOT }).disabled, true, "хід у черзі сам по собі: нічого нового слати, кнопка вимкнена (N3)");
  assert.equal(r({ queued: SLOT, pending: 1 }).disabled, false, "у черзі й є новий пін: слати можна");
  assert.equal(r({ queued: SLOT, draft: "hi" }).disabled, false, "у черзі й є текст: слати можна");
  assert.equal(r({ pending: 2, ready: false }).disabled, true, "середовище не готове");
  assert.equal(r({ pending: 2 }).label, `${t("agmSend")}: 2`);
  assert.equal(r({ pending: 2, external: true }).tip, t("agmExternalWarn"), "підказка з пачкою — попередження (як було)");
  assert.equal(r({ external: true }).label, `${t("agmSend")}. ${t("agmExternalWarn")}`, "без пачки попередження — у назві");
  assert.equal(r({ pending: 2, running: true }).action, "send", "під час ходу кругла відправка ставить пачку в чергу тим самим кліком");
});

test("`capOf`: модель → `agent.send` ДС (число рядком, стала дія делегації); нема торця — `null`", () => {
  const t = tr("uk");
  assert.equal(capOf(islandSendModel({ ...BASE, t })), null);
  assert.equal(capOf(null), null);
  assert.deepEqual(capOf(islandSendModel({ ...BASE, pending: 3, t })), { text: "3", kind: "primary", pressed: null, icon: "up", label: `${t("agmSend")}: 3`, tip: t("islSendTip", 3), attrs: 'data-act="agentcap"' });
  const hollow = capOf(islandSendModel({ ...BASE, queued: SLOT, t }));
  assert.deepEqual([hollow.kind, hollow.pressed, hollow.icon, hollow.text], ["default", true, "clock", "2"]);
});

test("«0» ніде: хід у черзі лише з текстом і «не готове» без пінів — тексти без числа, торець лише з годинником (I3)", () => {
  const TEXT_ONLY = { state: "queued", reason: "slot", pins: [] };
  for (const lang of ["uk", "en"]) {
    const t = tr(lang);
    const q = islandSendModel({ ...BASE, queued: TEXT_ONLY, t });
    assert.equal(q.label, t("islSendQueuedLabel0")); assert.equal(q.tip, `${t("islSendQueuedTip0")}. ${t("agmQueueSlot")}`);
    const nr = islandSendModel({ ...BASE, ready: false, queued: TEXT_ONLY, t });
    assert.equal(nr.label, t("islSendNotReadyLabel0"));
    assert.equal(capOf(q).text, "", "торець без числа: лише годинник");
    assert.equal(capOf(nr).text, "");
    // жоден рядок жодного стану не містить нуля
    for (const over of [{ queued: TEXT_ONLY }, { queued: { state: "queued", reason: "slot" } }, { ready: false, queued: TEXT_ONLY }, { queued: SLOT }, { pending: 2 }]) {
      const m = islandSendModel({ ...BASE, ...over, t }), c = capOf(m);
      for (const x of [m.label, m.tip, c.text]) assert.doesNotMatch(x, /(^|\D)0(\D|$)/, `${lang}: «0» у «${x}»`);
    }
  }
});
