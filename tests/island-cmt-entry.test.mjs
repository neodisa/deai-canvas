/**
 * Де відкривається список команди (B2b, Task 2): `cmt-entry.js` — вибір 5a/5b ОДНІЄЮ константою; модель меню й розмітка слухаються її.
 * Обидва види перевіряються тут обидва (змінити лише константу = лише цей файл і додаток плану).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { CMT_ENTRY, clickPlan, teamItem } from "../app/cmt-entry.js";
import { islandMenuModel, islandToolsHTML } from "../app/island.js";

setLang("uk");
const TOOL = { mode: "element", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };

test("типовий вигляд — 5a (`menu`): власник ще не обрав, тож змінити його — це один рядок", () => {
  assert.equal(CMT_ENTRY, "menu");
});

test("пункт «Коментарі команди»: лише в 5a і лише з каналом; число — рядком у kbd, від'ємне й сміття — 0", () => {
  assert.deepEqual(teamItem({ variant: "menu", team: true, count: 3, label: "Коментарі команди" }), { type: "item", icon: "comment", label: "Коментарі команди", kbd: "3", attrs: 'data-cmt="team"' });
  assert.equal(teamItem({ variant: "menu", team: false, count: 3 }), null, "без каналу списку нема");
  assert.equal(teamItem({ variant: "click", team: true, count: 3 }), null, "5b: пункту в меню нема");
  assert.equal(teamItem({ variant: "menu", count: -4 }).kbd, "0");
  for (const [c, want] of [[2.7, "2"], [Infinity, "0"], [-Infinity, "0"], [NaN, "0"], ["5", "5"], ["x", "0"], [null, "0"], [undefined, "0"], [-0.5, "0"], [1e3, "1000"]]) assert.equal(teamItem({ variant: "menu", count: c }).kbd, want, `число в меню: ${String(c)}`);   // F tidy: ціле, скінченне, не менше нуля
  assert.equal(teamItem({ variant: "menu", count: "x" }).kbd, "0");
  assert.equal(teamItem({ variant: "menu", count: 0 }).kbd, "0", "нуль показуємо: список порожній, але шлях до нього є");
});

test("клік: 5a — лише приціл, панель не чіпає; 5b — приціл разом з панеллю, другий клік закриває обидва", () => {
  for (const aimOn of [false, true]) for (const panelOpen of [false, true]) {
    assert.deepEqual(clickPlan({ variant: "menu", aimOn, panelOpen }), { aim: "toggle", panel: "keep" }, `5a ${aimOn}/${panelOpen}`);
  }
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: false }), { aim: "toggle", panel: "open" });
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: true }), { aim: "toggle", panel: "keep" }, "панель уже відкрита — лишається");
  assert.deepEqual(clickPlan({ variant: "click", aimOn: true, panelOpen: true }), { aim: "toggle", panel: "close" });
  assert.deepEqual(clickPlan({ variant: "click", aimOn: true, panelOpen: false }), { aim: "toggle", panel: "keep" }, "панелі нема що закривати");
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: false, team: false }), { aim: "toggle", panel: "keep" }, "без каналу панелі нема в обох видах");
});

test("модель меню: 5a — пункт команди під роздільником після режимів; на «Огляді» він єдиний; 5b — пункта нема", () => {
  const m = islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 7, entry: "menu" });
  assert.deepEqual(m.items.slice(-2).map((i) => [i.type, i.label ?? null, i.kbd ?? null]), [["sep", null, null], ["item", "Коментарі команди", "7"]]);
  assert.equal(m.items.at(-3).type, "check", "перед роздільником — заморозка");
  const ov = islandMenuModel({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, team: true, teamCount: 2 });
  assert.equal(ov.show, true);
  assert.deepEqual(ov.items.map((i) => i.type), ["item"], "без режимів роздільника нема: він відділяє те, чого немає");
  const b = islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 7, entry: "click" });
  assert.equal(b.items.some((i) => i.attrs?.includes("team")), false);
  assert.equal(islandMenuModel({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, team: true, entry: "click" }).show, false, "5b на «Огляді»: вибирати нема з чого");
  assert.equal(islandMenuModel({ aim: true, commentTool: TOOL, team: false }).items.some((i) => i.attrs?.includes("team")), false, "без каналу");
  assert.equal(islandMenuModel({ aim: false, commentsOn: false, team: true, teamCount: 3 }).show, false, "без прицілу й панелі меню нема: список відкривається після кліку по «Коментарі»");
});

test("розмітка тригера слухається того ж вибору: в 5b на «Огляді» тригера нема, в 5a є", () => {
  assert.match(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, entry: "menu" }), /data-act="cmtmenu"/);
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, entry: "click" }), /data-act="cmtmenu"/);
});

test("англійська: назва пункту — «Team comments»", () => {
  setLang("en");
  try { assert.equal(islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 1 }).items.at(-1).label, "Team comments"); } finally { setLang("uk"); }
});

test("меню без прицілу й без відкритих коментарів порожнє й не показується — навіть пункт команди не лишається", () => {
  const m = islandMenuModel({ screen: "task", aim: false, commentsOn: false, commentTool: TOOL, team: true, teamCount: 2 });
  assert.deepEqual([m.show, m.items], [false, []]);
  const on = islandMenuModel({ screen: "task", aim: true, commentTool: TOOL, team: true, teamCount: 2 });
  assert.equal(on.items.at(-1).attrs, 'data-cmt="team"', "приціл ввімкнено — пункт команди є");
});
