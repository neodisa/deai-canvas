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
  "panel:full": "5adabbea13470ea2c9dfe966bfcee9cc401db0899395353a9b97b0ba2dfd22eb",
  "panel:min": "1eb998600ab9081c9eeabc91704c71959b3fb5b6f5cb8b1ec8fb79ae53d26474",
  "panel:grid": "9549821faa560af7bcdde31fbb94b180fab79a0a38bca6e5f1a8b1eddf3336cb",
  "panel:sides": "f55871367eed1289b123a6ddfde5564ad55e0d534d12cb9c96d52b2b8d3c2f4f",
  "panel:nofill": "f08bc5397f694525322cb5d882e5657df9c73929a06528ba70b1acfe2f6b3661",
  "panel:mixed": "0755d06e5ff027e7fa24eec38a2c1b934c548c78dc9d8a4ee74f69b702857557",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "ae9b07a3de5c33a6586a8faad01e5398e9e2ecb6608a7de2b049b9d0a3eb20ae",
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
