/* Натискання «Агента» до першого читання (`app/press-wait.js`): чиста машина станів із підробними таймерами, «чи відомо вже місце», і проводка в `app.js`, яку Node
   не виконує (звіряємо джерело). Саму гонку в браузері тримає живий `agent-open-race`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PRESS_WAIT_MS, createPressWait, placeKnown } from "../app/press-wait.js";

function rig() {
  const log = [], timers = new Map();
  let known = false, next = 1;
  const w = createPressWait({
    known: () => known, open: () => log.push("open"), repaint: () => log.push("paint"),
    set: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id; },
    clear: (id) => timers.delete(id),
  });
  return { w, log, timers, learn: () => { known = true; } };
}

test("натискання тримається: пілюля перемальовується, таймер на 1 с; повторне hold другого таймера не ставить", () => {
  const { w, log, timers } = rig();
  assert.equal(w.waiting(), false);
  w.hold();
  assert.equal(w.waiting(), true);
  assert.deepEqual(log, ["paint"]);
  assert.deepEqual([...timers.values()].map((x) => x.ms), [PRESS_WAIT_MS]);
  assert.equal(PRESS_WAIT_MS, 1000);
  w.hold();
  assert.equal(timers.size, 1);
});

test("settle: поки місце невідоме, нічого; щойно відоме — відкриває один раз і знімає таймер", () => {
  const { w, log, timers, learn } = rig();
  w.settle();
  assert.deepEqual(log, [], "без натискання settle мовчить");
  w.hold(); w.settle();
  assert.deepEqual(log, ["paint"]);
  learn(); w.settle();
  assert.deepEqual(log, ["paint", "open", "paint"]);
  assert.equal(w.waiting(), false);
  assert.equal(timers.size, 0, "таймер знято: пізній час нічого не відкриє вдруге");
  w.settle();
  assert.deepEqual(log, ["paint", "open", "paint"]);
});

test("час вийшов — відкриває те, що є, і більше не чекає: пізня відповідь нічого не переносить", () => {
  const { w, log, timers, learn } = rig();
  w.hold();
  [...timers.values()][0].fn();
  assert.deepEqual(log, ["paint", "open", "paint"]);
  assert.equal(w.waiting(), false);
  learn(); w.settle();
  assert.deepEqual(log, ["paint", "open", "paint"]);
});

test("cancel знімає натискання: ні таймера, ні відкриття; `true` лише коли було що скасовувати", () => {
  const { w, log, timers, learn } = rig();
  assert.equal(w.cancel(), false);
  assert.deepEqual(log, []);
  w.hold();
  assert.equal(w.cancel(), true);
  assert.equal(w.waiting(), false);
  assert.equal(timers.size, 0);
  learn(); w.settle();
  assert.deepEqual(log, ["paint", "paint"]);
});

test("placeKnown: дані задачі в дорозі — ні; без контролера — так; збій читання — так; інакше чати, а для «Тут» і середовище", () => {
  assert.equal(placeKnown({ booting: true, controller: false }), false);
  assert.equal(placeKnown({ booting: true, controller: true, loaded: true, way: "outside" }), false);
  assert.equal(placeKnown({ controller: false }), true);
  assert.equal(placeKnown({ controller: true, loaded: false, failed: true }), true);
  assert.equal(placeKnown({ controller: true, loaded: false, way: "outside" }), false, "чати не прочитані");
  assert.equal(placeKnown({ controller: true, loaded: true, way: "outside", runtimeSeen: false }), true, "«Зовні» середовища не чекає");
  assert.equal(placeKnown({ controller: true, loaded: true, way: "inside", runtimeSeen: false }), false);
  assert.equal(placeKnown({ controller: true, loaded: true, way: "inside", runtimeSeen: true }), true);
});

test("модуль чистий: ні DOM, ні мережі, ні `t`", () => {
  const f = readFileSync(new URL("../app/press-wait.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(f, /document|window|fetch\(|\bt\(/);
});

test("проводка: кожен вхід і кожна причина забути натискання", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const body = (name) => { const a = src.indexOf(`function ${name}(`); assert.ok(a >= 0, name); return src.slice(a, src.indexOf("\n}", a)); };
  assert.match(src, /import \{ createPressWait, placeKnown \} from '\.\/press-wait\.js';/);
  assert.match(src, /const agmPress = createPressWait\(\{ known: \(\) => agmPlaceKnown\(\), open: \(\) => agmOpenNow\(\), repaint: \(\) => agmPressPaint\(\) \}\);/);
  const at = body("openAgentAtPlace");
  assert.match(at, /if \(homeOpen \|\| cleanView\) return;\n  agmEnsure\(\);\n  if \(agmSavedPlace\(\) !== 'panel' && !agmPlaceKnown\(\)\) \{ agmPress\.hold\(\); return; \}\n  agmOpenNow\(\);/, "збережена панель не чекає; невідоме місце тримає натискання");
  assert.match(src, /function agmOpenNow\(\) \{ if \(agentPlaceNow\(\) === 'island'\) openIslandComposer\(\); else openAgent\(\); \}/);
  const known = body("agmPlaceKnown");
  assert.match(known, /booting: curTask === null && !tasksErr, controller/, "види не різняться: контролер є в кожному");
  assert.match(known, /failed: !!agm && agm\.loadFailed\(\)/);
  assert.match(known, /runtimeSeen: !!agm && agm\.state\.runtime !== null/);
  assert.match(body("paintIslandAgent"), /open: agentOpen \|\| islandCmpOpen \|\| agmPress\.waiting\(\), place:/, "пілюля натиснута, поки чекає");
  const paint = body("agmPressPaint");
  assert.match(paint, /if \(islandReady\) paintIslandAgent\(\);/);
  assert.match(paint, /setAttribute\('aria-pressed', String\(agmPress\.waiting\(\)\)\)/);
  assert.match(body("agmPaintParts"), /if \(!agm\) return;\n  agmPress\.settle\(\);/);
  assert.match(body("toggleAgent"), /^function toggleAgent\(\) \{\n  if \(agmPress\.cancel\(\)\) return;/, "друге натискання скасовує");
  assert.match(body("openAgent"), /if \(homeOpen \|\| cleanView\) return;\n  agmPress\.cancel\(\);/, "названа картка чи інший вхід відкривають одразу");
  assert.match(body("openIslandComposer"), /islandCmpOpen\) return;\n  agmPress\.cancel\(\);/);
  assert.match(body("agmDrop"), /if \(agm\) agmPress\.cancel\(\);/);
  assert.match(body("switchTask"), /^function switchTask\(val\) \{\n  agmPress\.cancel\(\);/);
  assert.match(body("toggleClean"), /if \(on\) agmPress\.cancel\(\);/);
  assert.match(body("agentSync"), /if \(homeOpen \|\| cleanView \|\| mode3\(\) !== 'layout' \|\| cmtOpen \|\| modOpen \|\| histOpen \|\| inspectorApi\(\)\?\.on\) agmPress\.cancel\(\);/);
  assert.match(src, /if \(cmtFree && ev\.key === 'Escape' && agmPress\.cancel\(\)\) \{ ev\.preventDefault\(\); return; \}\n  if \(cmtFree && islandCmpOpen && ev\.key === 'Escape'/, "Esc: спершу натискання, що чекає");
});
