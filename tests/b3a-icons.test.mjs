/* Іконки B3a (ICONS.md, «B3a icons»): нові імена, їхній малюнок за правилами набору й місце в перемикачі способу агента. */
import assert from "node:assert/strict";
import test from "node:test";
import { APP_NAMES, SET } from "../bin/icons-set.mjs";
import { ICONS } from "../app/icons.js";
import { waysHTML } from "../app/agent-views.js";

test("імена `pick`, `wayin`, `wayout` (і `dockpanel`, `dockisland` з B2a) є в ядрі й мають малюнок", () => {
  for (const [name, obj] of [["pick", "pick"], ["wayin", "way-inside"], ["wayout", "way-outside"], ["dockpanel", "dock-panel"], ["dockisland", "dock-island"]]) {
    assert.equal(APP_NAMES[name], obj, name);
    assert.ok(SET[obj], obj);
    assert.match(ICONS[name], new RegExp(`<symbol id="i-${name}" `), name);
  }
});
test("`pick`: рамка розімкнена навколо вказівника (відрізків рамки більше одного шляху), вказівник — тіло, що заливається; `way-inside`: рамка й одна крапка", () => {
  assert.match(SET.pick, /^<path d="M[^"]+Z"\/>/, "вказівник — закрите тіло першим");
  assert.ok((SET.pick.match(/<path /g) || []).length >= 2, "рамка — окремі відкриті лінії");
  assert.equal((SET["way-inside"].match(/fill="currentColor" stroke="none"/g) || []).length, 1);
  assert.equal((SET["way-outside"].match(/fill="currentColor" stroke="none"/g) || []).length, 1);
});
test("перемикач способу в панелі: «Тут» — `wayin`, «Зовні» — `wayout`; старі `agent` і `ext` лишаються іменами для інших місць", () => {
  const h = waysHTML({ way: "inside" });
  const icons = [...h.matchAll(/<button[^>]*data-value="(\w+)"[\s\S]*?<\/button>/g)].map((m) => [m[1], /#i-(\w+)/.exec(m[0])?.[1]]);
  assert.deepEqual(icons, [["inside", "wayin"], ["outside", "wayout"]], "кожен спосіб — зі своїм значком");
  assert.doesNotMatch(h, /#i-agent"|#i-ext"/);
  assert.ok(ICONS.agent && ICONS.ext);
});
