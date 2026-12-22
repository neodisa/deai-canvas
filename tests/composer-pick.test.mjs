/* Вибір елемента кнопкою композера (B3b): один приціл, скасування, проводка оболонки. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";
import { createComposerPick, pickBlocked } from "../app/composer-pick.js";
import { composerParts } from "../app/agent-views.js";

const ok = { layout: true, visible: true, doc: true };

test("вибирати можна лише в «Макеті» живої задачі з композером на екрані й без інструмента модуля", () => {
  assert.equal(pickBlocked(ok), false);
  for (const over of [{ layout: false }, { home: true }, { presenting: true }, { module: true }, { visible: false }, { doc: false }]) assert.equal(pickBlocked({ ...ok, ...over }), true, JSON.stringify(over));
});

function rig({ blocked = false, doc = {} } = {}) {
  const seen = { agents: [], picked: [], changes: 0, before: 0, back: 0 };
  const state = { blocked, rival: false, at: "s|t it1 p1" };
  const makeAgent = () => {
    let done;
    const a = { destroyed: 0, pickElement: () => new Promise((r) => { done = r; }), destroy() { a.destroyed++; done?.(null); }, choose: (el) => done(el) };
    seen.agents.push(a);
    return a;
  };
  const pick = createComposerPick({ getDoc: () => doc, makeAgent, onPicked: (el) => seen.picked.push(el), onChange: () => seen.changes++,
    before: () => seen.before++, blocked: () => state.blocked, rival: () => state.rival, scope: () => state.at, onCancelled: () => seen.back++ });
  return { pick, seen, state };
}
const tick = () => new Promise((r) => setImmediate(r));

test("вибір: спершу знімає інші приціли, віддає елемент один раз і прибирає помічника", async () => {
  const { pick, seen } = rig();
  pick.start();
  assert.equal(pick.active, true);
  assert.equal(seen.before, 1);
  seen.agents[0].choose("EL");
  await tick();
  assert.deepEqual([pick.active, seen.picked, seen.agents[0].destroyed], [false, ["EL"], 1]);
});

test("повторна кнопка, Esc (`cancel`), інший приціл і зниклий макет знімають вибір без чипа", async () => {
  for (const stop of [(r) => r.pick.toggle(), (r) => r.pick.cancel(), (r) => { r.state.rival = true; r.pick.sync(); }, (r) => { r.state.blocked = true; r.pick.sync(); }]) {
    const r = rig();
    r.pick.start();
    stop(r);
    await tick();
    assert.deepEqual([r.pick.active, r.seen.picked, r.seen.agents[0].destroyed], [false, [], 1]);
  }
});

test("заблокований — не починає; `sync` без вибору нічого не робить; клік повз елементи — без чипа", async () => {
  const b = rig({ blocked: true });
  await b.pick.start();
  assert.deepEqual([b.pick.active, b.seen.agents.length, b.seen.before], [false, 0, 0]);
  b.pick.sync();
  assert.equal(b.seen.changes, 0);
  const r = rig();
  r.pick.start();
  r.seen.agents[0].choose(null);
  await tick();
  assert.deepEqual([r.pick.active, r.seen.picked], [false, []]);
});

test("документ макета йде (`pagehide`) — вибір знімається разом із ним, а не на `load` нового: інакше кнопка натиснута над новою сторінкою, клік по якій іде в сам макет", async () => {
  const on = new Map();
  const doc = { defaultView: { addEventListener: (type, f) => on.set(type, f), removeEventListener: (type, f) => { if (on.get(type) === f) on.delete(type); } } };
  const r = rig({ doc });
  r.pick.start();
  on.get("pagehide")();
  await tick();
  assert.deepEqual([r.pick.active, r.seen.picked, r.seen.agents[0].destroyed, on.size], [false, [], 1, 0]);
  r.pick.start();
  r.seen.agents[1].choose("EL");
  await tick();
  assert.deepEqual([r.seen.picked, on.size], [["EL"], 0], "після вибору слухача не лишається");
});

test("оболонка повела рамку на іншу сторінку чи задачу: наступна перемальовка острівця знімає вибір, старий документ ще на екрані", async () => {
  const r = rig();
  r.pick.start();
  r.pick.sync();
  assert.equal(r.pick.active, true);
  r.state.at = "s|t it1 p2";
  r.pick.sync();
  assert.deepEqual([r.pick.active, r.seen.agents[0].destroyed], [false, 1]);
});

for (const lang of ["uk", "en"]) test(`${lang}: кнопка ліворуч у композері — натиснута під час вибору, вимкнена, коли вибирати нема на чому; без вибору її нема`, () => {
  setLang(lang);
  const on = composerParts({ ready: true, pick: { on: true, can: true } }).left;
  assert.match(on, new RegExp(`aria-label="${t("agmPick")}"`));
  assert.match(on, /aria-pressed="true"/);
  assert.match(on, /data-agm-act="pick"/);
  assert.doesNotMatch(on, / disabled/);
  assert.match(composerParts({ ready: true, pick: { on: false, can: false } }).left, / disabled/);
  assert.equal(composerParts({ ready: true }).left, "");
});

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };

test("проводка: перемальовки знімають вибір, ⌥-жест і Esc його бачать, інші приціли гасяться на старті", () => {
  assert.match(fn("paintIslandAgent"), /composerPick\?\.sync\(\);[^\n]*\n\}\n$/, "усі перемальовки острівця йдуть сюди: і `paintIsland`, і закриття секції, і `agmSyncCap`");
  assert.match(fn("paintIsland"), /paintIslandAgent\(\);/);
  assert.match(fn("closeIslandComposer"), /paintIslandAgent\(\);/);
  assert.match(SRC, /const cmtGestureOk = [^\n]*!composerPick\?\.active;/);
  assert.match(SRC, /ev\.key === 'Escape' && composerPick\?\.active\) \{ ev\.preventDefault\(\); ev\.stopImmediatePropagation\(\); composerPick\.cancel\(\{ refocus: true \}\); \}/);
  assert.match(SRC, /rival: \(\) => cmtAim \|\| !!aimReqShown\(\) \|\| !!inspectorApi\(\)\?\.on,/);
  assert.match(SRC, /before: \(\) => \{\n    pageAgent\?\.cancelPick\(\);\n    aimOff\(\);/);
  assert.match(SRC, /frame\.addEventListener\('load', \(\) => \{ composerPick\?\.cancel\(\);/);
  assert.match(SRC, /if \(el\.dataset\.agmAct === 'pick'\) \{ composerPick\?\.toggle\(\); return; \}/);
});

test("модульний міст до вибору композера не дотягується; композера в «Зовні» нема, отже й кнопки", () => {
  for (const f of ["module-host.js", "page-rules.js"]) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8"), /pickElement/);
  assert.doesNotMatch(readFileSync(new URL("../app/outside-model.js", import.meta.url), "utf8"), /pick/);
  assert.match(readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8"), /if \(st\.way !== "inside" \|\| !usable\(\)\) return null;/);
});

test("клік по старому макету після переходу на іншу задачу чи сторінку чипа не дає", async () => {
  for (const at of ["s|t2 it1 p1", "s|t it2 p1", "s|t it1 p2"]) {
    const r = rig();
    r.pick.start();
    r.state.at = at;
    r.seen.agents[0].choose("EL");
    await tick();
    assert.deepEqual([r.pick.active, r.seen.picked, r.seen.agents[0].destroyed], [false, [], 1], at);
  }
});

test("скасований людиною вибір (кнопка, Esc, клік повз) вертає фокус на кнопку; знятий перемальовкою чи виконаний — ні", async () => {
  for (const [stop, back] of [[(r) => r.pick.toggle(), 1], [(r) => r.pick.cancel({ refocus: true }), 1], [(r) => r.seen.agents[0].choose(null), 1],
    [(r) => r.pick.cancel(), 0], [(r) => { r.state.rival = true; r.pick.sync(); }, 0], [(r) => r.seen.agents[0].choose("EL"), 0]]) {
    const r = rig();
    r.pick.start();
    stop(r);
    await tick();
    assert.equal(r.seen.back, back, String(stop));
  }
});

test("проводка: екрани, що ховають композер без перемальовки острівця, знімають вибір самі; місце вибору й кнопка фокуса названі", () => {
  assert.match(fn("toggleClean"), /composerPick\?\.cancel\(\);/);
  assert.match(fn("enterHome"), /composerPick\?\.cancel\(\);/);
  assert.match(fn("agmPaintComposer"), /if \(!parts\) composerPick\?\.cancel\(\);/);
  assert.match(SRC, /if \(!agm\.hostWanted\(\)\) composerPick\?\.cancel\(\);/);
  assert.match(SRC, /scope: \(\) => `\$\{agm\?\.key\} \$\{picked\} \$\{pickedPage\}`,/);
  assert.match(SRC, /onCancelled: \(\) => composerEl\.querySelector\('\[data-agm-act="pick"\]'\)\?\.focus\(\{ preventScroll: true \}\),/);
});
