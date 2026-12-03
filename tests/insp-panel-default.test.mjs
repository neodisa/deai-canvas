/**
 * Охоронець «Deai без змін» (0.32.0, Task 4): `panelHTML` і `inspectHTML` отримали опцію `readonly` для превʼю, і без неї їхній
 * вихід мусить лишитись БАЙТ У БАЙТ таким, яким був до неї. Знято ДО правки (коміт e6631a8): sha256 повного рядка розмітки на
 * дев'яти сценаріях. Змінилась розмітка свідомо — перезніми хеші разом із причиною в коміті; змінилась мовчки — тест червоний.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import { panelHTML } from "../app/insp-panel.js";
import { inspectHTML } from "../app/shell-inspect.js";
import { F, FULL_MODEL, MIN_MODEL } from "./_insp-fixtures.mjs";

setLang("uk");
const sha = (s) => createHash("sha256").update(s).digest("hex");

const grid = () => { const m = FULL_MODEL(); m.layout = { kind: "grid", dir: "row", ax: -1, ay: -1, gap: F() }; return m; };
const sides = () => {
  const m = FULL_MODEL();
  const P = (id, prop) => F({ id, props: [prop] });
  m.spacing = { ...m.spacing, sides: true,
    pad: { top: P("pt", "padding-top"), right: P("pr", "padding-right"), bottom: P("pb", "padding-bottom"), left: P("pl", "padding-left") },
    mar: { top: P("mt", "margin-top"), right: P("mr", "margin-right"), bottom: P("mb", "margin-bottom"), left: P("ml", "margin-left") } };
  return m;
};
const noFill = () => { const m = FULL_MODEL(); m.stroke = null; m.fill = null; m.fillAdd = { value: "#FFFFFF", token: "" }; return m; };
const mixed = () => {
  const m = MIN_MODEL();
  m.size = { w: F({ id: "w", props: ["width"], mixed: true, value: "", verdict: "unlinked", token: "" }),
    h: F({ id: "h", props: ["height"], kind: "ro", value: "auto", verdict: "token", token: "sp-1" }) };
  return m;
};

const PANEL = { full: FULL_MODEL(), min: MIN_MODEL(), grid: grid(), sides: sides(), nofill: noFill(), mixed: mixed() };
const S = (o = {}) => ({ shellMode: "layout", on: true, model: FULL_MODEL(), tune: null, tuneOther: 0, tuneMissing: [], ...o });

const GOLDEN = {
  "panel:full": "39bc5242ec805d1a6caf6cea25741acf81f33a5e25a2c4a9df1dd8db092ab6b2",
  "panel:min": "9c2cf82840513db7208e84001dd77f5d0a1c7769a07822fe3297000f3087b594",
  "panel:grid": "386e0678fbcee672fd56ce713af987b27bbc587593f69e536ee038bd3ceda702",
  "panel:sides": "151f458ba318012ed7734d6240d2bbfee58f7d0b66e35f1a8f0a7934c68fd5f7",
  "panel:nofill": "3f378b1e4b7b28482f3e781a78fe3ec1d0a616e4a38d9e2636d3a2965f5f4177",
  "panel:mixed": "8d760b2aa0bc5234a8071ce40f69aae91eeb68e15c3ba390f4f96efcc0210c04",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "d9bfd6669419038362050b21eaf8183d90608c387baa5bc561db3b034a022b85",
  "inspect:nomodel": "5a1efc55f005f8fcd5adc7d990e617616b3783d5508708a68017470d88860d6c",
};

for (const [name, m] of Object.entries(PANEL)) {
  test(`типова панель не змінилась: ${name}`, () => assert.equal(sha(panelHTML(m)), GOLDEN[`panel:${name}`]));
}
test("типова панель не змінилась: без моделі", () => assert.equal(sha(panelHTML(null)), GOLDEN["panel:null"]));
test("типова панель не змінилась: порожній обʼєкт опцій теж типовий", () => {
  assert.equal(sha(panelHTML(FULL_MODEL(), {})), GOLDEN["panel:full"]);
  assert.equal(sha(panelHTML(FULL_MODEL(), { readonly: false })), GOLDEN["panel:full"]);
});
test("типова оболонка панелі не змінилась: з моделлю", () => assert.equal(sha(inspectHTML(S())), GOLDEN["inspect:full"]));
test("типова оболонка панелі не змінилась: без моделі", () => assert.equal(sha(inspectHTML(S({ model: null }))), GOLDEN["inspect:nomodel"]));
