/* Чип екрана в полі чату: що дизайнер мав відкритим (вид і сторінка). Показано рівно те, що несе повідомлення. Контролер справжній, клієнт — заглушка. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setLang, t } from "../app/i18n.js";
import { composerParts } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";
import { createContextStore } from "../app/context-store.js";
import { createDrafts } from "../app/agent-drafts.js";

const PAGE = { view: "layout", it: "it1", id: "main", page: "Головна" };

for (const lang of ["uk", "en"]) test(`${lang}: чип — назва сторінки, «Флоу» чи «Огляд»; без ✕; чужа назва екранована`, () => {
  setLang(lang);
  for (const [screen, text, icon] of [[PAGE, "Головна", "page"], [{ view: "flow" }, t("viewFlow"), "flow"], [{ view: "overview" }, t("modeOverview"), "overview"]]) {
    const p = composerParts({ screen, ready: true });
    assert.match(p.chipsHTML, new RegExp(`#i-${icon}"`));
    assert.match(p.chipsHTML, new RegExp(`ds-chip__label" data-tip-overflow>${text}<`));
    assert.doesNotMatch(p.chipsHTML, /ds-chip__x/);
    assert.ok(p.chips.includes(`aria-label="${t("agmChipsAll")}"`), "група з чипом екрана — не «Пачка пінів»");
  }
  assert.doesNotMatch(composerParts({ screen: { ...PAGE, page: "<img src=x>" }, ready: true }).chipsHTML, /<img/);
  assert.equal(composerParts({ ready: true }).chipsHTML, "", "без екрана чипа нема");
  assert.equal(composerParts({ screen: PAGE, command: true, ready: true }).chipsHTML, "", "команда екрана не несе");
  setLang("uk");
});

async function boot({ turns = [], way = "inside" } = {}) {
  const sent = [];
  const seen = { now: PAGE };
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (task, p) => (p === "chats" ? { chats: [], current: "c1", way, commands: [{ name: "compact" }] } : { pending: [], turns }),
    taskPost: async (task, path, body) => { sent.push([path, body]); return {}; },
    stream: () => () => {},
  };
  const ctl = createAgentMode({ client, task: "t1", space: "s", key: "s|t1", drafts: createDrafts(), contexts: createContextStore(), sleep: async () => {}, onChange: () => {}, screen: () => seen.now });
  await ctl.init();
  return { ctl, seen, sends: () => sent.filter(([p]) => p === "send").map(([, b]) => b) };
}

test("повідомлення несе той екран, що був у мить відправки; чип показує той самий", async () => {
  const { ctl, seen, sends } = await boot();
  assert.match(ctl.composerParts({}).chipsHTML, /Головна/);
  ctl.setText("перше");
  await ctl.act("send", {});
  seen.now = { view: "flow" };
  assert.match(ctl.composerParts({}).chipsHTML, new RegExp(`>${t("viewFlow")}<`));
  ctl.setText("друге");
  const going = ctl.act("send", {});
  seen.now = { view: "overview" };                       // вид змінили, поки відправка йде
  await going;
  assert.deepEqual(sends().map((b) => b.screen), [PAGE, { view: "flow" }]);
});

test("команда й екран, якого нема, поля `screen` не дають", async () => {
  const { ctl, seen, sends } = await boot();
  ctl.setText("/compact");
  await ctl.act("send", {});
  seen.now = null;
  ctl.setText("x");
  await ctl.act("send", {});
  assert.deepEqual(sends().map((b) => "screen" in b), [false, false]);
});

/* Проводка в `app.js`: функції вирізаються з файла й виконуються на заглушках. */
const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const cut = (head) => { const i = SRC.indexOf(head); assert.ok(i >= 0, `у app.js нема «${head}»`); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const run = (deps, code) => new Function(...Object.keys(deps), code)(...Object.values(deps));

test("«Тут» — на задачі в просторі з текою в кожному з трьох видів; без задачі, простору чи теки — ні", () => {
  const allowed = (view, task, space) => run({ mode3: () => view, currentTaskId: task, spaceNow: () => space }, `${cut("function agmAllowed() {")}return agmAllowed();`);
  for (const view of ["layout", "flow", "overview"]) assert.equal(allowed(view, "t", { path: "/p" }), true, view);
  assert.equal(allowed("flow", "", { path: "/p" }), false);
  assert.equal(allowed("flow", "t", null), false);
  assert.equal(allowed("flow", "t", {}), false);
});

test("екран: у «Макеті» — відкрита сторінка з назвою, в інших видах — сам вид", () => {
  const screen = (view, pickedPage = "main") => run({ mode3: () => view, picked: "it1", pickedPage, panelPages: [], flattenPages: () => [{ page: { id: "main", name: "Головна" } }] }, `${cut("function agmScreen() {")}return agmScreen();`);
  assert.deepEqual(screen("layout"), PAGE);
  assert.equal(screen("layout", "gone"), null);
  assert.deepEqual(screen("flow"), { view: "flow" });
  assert.deepEqual(screen("overview"), { view: "overview" });
});

test("вибір елемента пропонується лише в «Макеті»; піти з нього — вибір знято", () => {
  assert.match(SRC, /pick: mode3\(\) === 'layout' && !agm\.openedCard\(\) \? \{ on: !!composerPick\?\.active, can: !composerPickBlocked\(\) \} : null \};/);
  assert.match(SRC, /if \(!opts\.pick\) composerPick\?\.cancel\(\);/);
});

test("назва флоу в картці — з файла й тоді, коли «Флоу» ще не відкривали", () => {
  const line = /\n  flowTitle: (\(id\) => [^\n]*),\n/.exec(SRC)[1];
  const title = (flowParsedNow, flowRaw) => run({ flowParsedNow, flowRaw }, `return (${line})("a");`);
  assert.equal(title(null, { flows: [{ id: "a", title: "Вхід" }] }), "Вхід");
  assert.equal(title({ flows: [{ id: "a", title: "Новий" }] }, { flows: [{ id: "a", title: "Вхід" }] }), "Новий");
  assert.equal(title(null, { flows: "зламано" }), "a");
  assert.equal(title(null, null), "a");
});

test("місце без вибору: «Макет» — не задане (над острівцем, C11), «Флоу» й «Огляд» — панель; обране лишається обраним усюди", () => {
  const saved = (view, stored) => run({ mode3: () => view, readPlace: () => stored, localStorage: {} }, `${cut("function agmSavedPlace() {")}return agmSavedPlace();`);
  assert.equal(saved("layout", null), null);
  for (const view of ["flow", "overview"]) assert.equal(saved(view, null), "panel", view);
  for (const view of ["layout", "flow", "overview"]) for (const stored of ["island", "panel"]) assert.equal(saved(view, stored), stored, `${view} ${stored}`);
});
