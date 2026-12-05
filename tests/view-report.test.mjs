/**
 * Звіт вкладки «що відкрито» (план А підключення агентів): тіло з `curLoc()`, id вкладки, коли слати, і проводка в `app.js`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { VIEW_BEAT_MS, VIEW_TICK_MS, createViewReporter, makeTabId, uuid, viewBody } from "../app/view-report.js";

const LOC = { sp: "p", t: "pay", it: "it3", p: "checkout", st: null, m: null, fl: null, h: null };
const TAB = "tab_0123456789";

test("тіло: режим із curLoc, головний екран без задачі", () => {
  assert.deepEqual(viewBody(LOC, { tab: TAB, visible: true }),
    { tab: TAB, space: "p", task: "pay", it: "it3", page: "checkout", mode: "layout", visible: true });
  assert.equal(viewBody({ ...LOC, m: "o" }, { tab: TAB, visible: true }).mode, "overview");
  assert.equal(viewBody({ ...LOC, m: "f" }, { tab: TAB, visible: true }).mode, "flow");
  assert.deepEqual(viewBody({ ...LOC, h: "tasks" }, { tab: TAB, visible: false }),
    { tab: TAB, space: "p", task: null, it: null, page: null, mode: "home", visible: false });
  assert.equal(viewBody({ ...LOC, t: null }, { tab: TAB, visible: true }).mode, "home");
  assert.deepEqual(viewBody({ sp: null, t: "pay", it: null, p: null, m: null, h: null }, { tab: TAB, visible: 1 }),
    { tab: TAB, space: null, task: "pay", it: null, page: null, mode: "layout", visible: true });
});

test("id вкладки: 8–64 знаки [A-Za-z0-9_-]", () => {
  assert.match(makeTabId(), /^tab_[A-Za-z0-9_-]{4,60}$/);
  assert.equal(makeTabId(() => "a/b c"), "tab_abc0");
  assert.equal(makeTabId(() => "x".repeat(100)).length, 64);
  assert.notEqual(makeTabId(), makeTabId());
});

function harness() {
  const sent = [];
  const beacons = [];
  const st = { loc: { ...LOC }, visible: true, t: 0 };
  const r = createViewReporter({
    getLoc: () => st.loc, isVisible: () => st.visible, tab: TAB,
    send: (b) => sent.push(b), beacon: (b) => beacons.push(b), now: () => st.t,
  });
  return { r, sent, beacons, st };
}

test("шле на зміну, мовчить без змін, серцебиття лише видимої вкладки", () => {
  const { r, sent, st } = harness();
  assert.equal(r.tick(), true);
  st.t += VIEW_TICK_MS;
  assert.equal(r.tick(), false);
  st.loc = { ...LOC, it: "it4" };
  assert.equal(r.tick(), true);
  assert.equal(sent.at(-1).it, "it4");
  st.t += VIEW_BEAT_MS;
  assert.equal(r.tick(), true, "серцебиття видимої вкладки");
  st.visible = false;
  assert.equal(r.tick(), true, "приховали — одна звістка");
  st.t += VIEW_BEAT_MS * 5;
  assert.equal(r.tick(), false, "прихована вкладка мовчить");
  assert.equal(sent.length, 4);
});

test("pagehide: остання звістка «не видно» через beacon", () => {
  const { r, sent, beacons } = harness();
  r.leave();
  assert.deepEqual(beacons, [{ ...viewBody(LOC, { tab: TAB, visible: true }), visible: false }]);
  assert.deepEqual(sent, []);
});

test("проводка в app.js: тік, видимість, pagehide, без api() і без префікса задачі", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /import \{ VIEW_TICK_MS, createViewReporter, makeTabId \} from '\.\/view-report\.js';/);
  assert.match(src, /getLoc: curLoc,/);
  assert.match(src, /setInterval\(\(\) => viewReport\.tick\(\), VIEW_TICK_MS\);/);
  assert.match(src, /document\.addEventListener\('visibilitychange', \(\) => viewReport\.tick\(\)\);/);
  assert.match(src, /addEventListener\('pagehide', \(\) => viewReport\.leave\(\)\);/);
  assert.match(src, /fetch\('\/api\/view-state', \{ method: 'POST'.*keepalive: true \}\)\.catch\(\(\) => \{\}\)/);
  assert.match(src, /navigator\.sendBeacon\('\/api\/view-state', new Blob\(\[JSON\.stringify\(b\)\], \{ type: 'text\/plain;charset=UTF-8' \}\)\)/);
});

test("uuid: без crypto.randomUUID (незахищений контекст, старий рушій) — запасний id, канвас не падає", () => {
  for (const c of [null, {}, { randomUUID: "x" }]) assert.match(uuid(c), /^[a-z0-9]{8,}$/);
  assert.notEqual(uuid({}), uuid({}));
  assert.equal(uuid({ randomUUID: () => "u-1" }), "u-1");
});
