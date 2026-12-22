/* Острівець, етап B1, після ревʼю: `aria-keyshortcuts` поряд із `data-tip-kbd`; заблокований інструмент «Флоу» — `aria-disabled` (а не `disabled`: на вимкненій кнопці
   браузер може не слати наведення, і підказка мовчить); кнопка «Заморозити» не набуває тла натиснутого (правило на майбутнє: B2-3 замінює її меню режимів). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { ariaKeys } from "../app/key-hint.js";
import { islandToolsHTML } from "../app/island.js";

setLang("uk");
const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const STYLES = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const FE = (o) => ({ tool: "select", canUndo: false, canRedo: false, ...o });
const btn = (h, act, val) => h.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*data-val="${val}"[^>]*>`))[0];

test("ariaKeys: літера чи цифра — як є; модифікатори й Enter — іменами; те, чого ARIA не записати (кирилиця, «⇧⌘\\»), — порожньо", () => {
  assert.equal(ariaKeys("C"), "C");
  assert.equal(ariaKeys("7"), "7");
  assert.equal(ariaKeys("⌘K", true), "Meta+K");
  assert.equal(ariaKeys("⌘↵", true), "Meta+Enter");
  assert.equal(ariaKeys("⌘K", false), "Control+K", "не Apple: ⌘ — це Control (як `keyHint`)");
  assert.equal(ariaKeys("⌘↵", false), "Control+Enter");
  assert.equal(ariaKeys("⇧⌥A"), "Shift+Alt+A");
  assert.equal(ariaKeys("⇧⌘Z", false), "Shift+Control+Z");
  assert.equal(ariaKeys("Esc"), "Escape", "«Esc» — `Escape` в ARIA");
  assert.equal(ariaKeys("⎋"), "Escape");
  assert.equal(ariaKeys("Ф"), "", "кириличний двійник не оголошується");
  assert.equal(ariaKeys("⇧⌘\\"), "");
  assert.equal(ariaKeys(""), "");
  assert.equal(ariaKeys(null), "");
});

test("кнопки острівця з клавішею: `aria-keyshortcuts` одразу після `data-tip-kbd`; без клавіші чи з не-ARIA клавішею — атрибута нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", modTools: [{ key: "m/a", label: "A", letter: "J" }, { key: "m/b", label: "B", letter: "Ж" }, { key: "m/c", label: "C" }] });
  const one = (key) => h.match(new RegExp(`<button[^>]*data-val="m/${key}"[^>]*>`))[0];
  assert.match(one("a"), / data-tip-kbd="J" aria-keyshortcuts="J">/);
  assert.match(one("b"), / data-tip-kbd="Ж">/);
  assert.doesNotMatch(one("b"), /aria-keyshortcuts/);
  assert.doesNotMatch(one("c"), /data-tip-kbd|aria-keyshortcuts/);
  assert.match(h, /data-act="inspector"[^>]* data-tip-kbd="I" aria-keyshortcuts="I" aria-description=/);
  const fx = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({}) });
  assert.match(btn(fx, "fxtool", "decision"), / data-tip-kbd="D" aria-keyshortcuts="D">/);
});

test("заблокований інструмент «Флоу»: `aria-disabled=\"true\"`, не `disabled` (наведення доходить, підказка видно); вільний — без жодного з двох", () => {
  const locked = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) {
    assert.match(btn(locked, "fxtool", id), / aria-disabled="true"/, id);
    assert.doesNotMatch(btn(locked, "fxtool", id), / disabled[ >]/, id);
    assert.match(btn(locked, "fxtool", id), / data-tip="/, id);
  }
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({}) }), /aria-disabled|disabled/);
});

test("вигляд «вимкнено» лишається: правило для `[aria-disabled=\"true\"]` поруч із `:disabled`, без наведення", () => {
  assert.match(STYLES, /\.isl-btn\[data-act="fxtool"\]:is\(:disabled,\[aria-disabled="true"\]\)\{cursor:default;opacity:\.4\}/);
  assert.match(STYLES, /\.isl-btn\[data-act="fxtool"\]:is\(:disabled,\[aria-disabled="true"\]\):hover\{background:none\}/);
});

test("клік і клавіша на заблокованому інструменті відмовлені й без `disabled`: `setTool` кладе «select», поки полотно під замком (`toolActive` знає про замок)", () => {
  const f = read("flow-edit.js");
  assert.match(f, /const canEdit = \(\) => enabled && kit\.editable\(\) && !kit\.locked\(\);/);
  assert.match(f, /const toolActive = \(\) => !dead && canEdit\(\);/);
  assert.match(f, /function setTool\(next\) \{\n.*\n    const to = toolActive\(\) \? next : "select";\n    const ok = to === next;/);
  assert.match(read("app.js"), /fxtool: \(val\) => \{ if \(mode3\(\) === 'flow'\) flowEdit\?\.setTool\(val\); \},/);
});

test("«Заморозити» лишається як була: правила натиснутості виключають `.isl-freeze` (її натиснутість — колір `isl-freeze--on`, не тло); B2-3 замінює кнопку меню", () => {
  assert.match(STYLES, /\.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\)\{background:rgba\(255,255,255,\.18\)\}/);
  assert.match(STYLES, /\.ds-island \.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\)\{background:var\(--ds-selected\)\}/);
  assert.match(STYLES, /\.ds-island \.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\):hover\{background:var\(--ds-selected\)\}/);
  assert.doesNotMatch(STYLES, /\.isl-btn:where\(\[aria-pressed="true"\]\)/, "жодного правила натиснутості без виключення");
  assert.match(STYLES, /\.isl-freeze--on\{color:var\(--open\)\}/);
});

/* Клік і Enter на заблокованому інструменті (D-5): справжній код `toolActive`/`setTool`/`onToolKey` із `flow-edit.js`, виконаний на заглушках, як у `agent-behaviour-glue.test.mjs`.
   Кнопка з `aria-disabled` усе ще клікається й фокусується, тож відмова мусить бути в коді, а не в `disabled`. Enter на кнопці дає той самий клік → `fxtool` → `setTool`. */
const FEJS = read("flow-edit.js");
const cutFE = (from, to) => {
  const i = FEJS.indexOf(from);
  assert.ok(i >= 0, `у flow-edit.js нема маркера «${from}»`);
  const j = FEJS.indexOf(to, i + from.length);
  assert.ok(j > i, `у flow-edit.js нема кінця «${to}»`);
  return FEJS.slice(i, j);
};
const TOOL_SRC = cutFE("const toolActive = () =>", "  /** Що під указівником для інструмента") + cutFE("function onToolKey(ev) {", "\n  }\n") + "\n  }\n";
const makeTool = new Function("d", `const { dead, canEdit, TOOLS, kit, pointerOf, toolKey, typing, closePick, refresh, toolSubs, dep } = d;
let tool = "select", tp = null, pick = null, gest = null, dragging = false, ied = false;
const focusOffCanvas = () => false, document = { activeElement: null };
${TOOL_SRC}
return { setTool, onToolKey, get tool() { return tool; } };`);
function toolRig(editable) {
  const log = [];
  const kit = { stage: { classList: { toggle() {} } }, nodeDragging: () => false, setPointer: () => {}, pointerMode: () => "none" };
  const api = makeTool({ dead: false, canEdit: () => editable, TOOLS: ["select", "hand", "screen", "decision", "transition"], kit, pointerOf: () => "x",
    toolKey: (ev) => ({ d: "decision", v: "select" })[ev.key] ?? null, typing: () => false, closePick() {}, refresh() { log.push("refresh"); }, toolSubs: new Set([(e) => log.push(`emit:${e.tool}`)]), dep: () => () => true });
  return { api, log };
}
test("клік на заблокованому інструменті (aria-disabled, не disabled): `setTool` відмовляє, інструмент і підписники не змінюються; вільний — ставить", () => {
  const locked = toolRig(false);
  assert.equal(locked.api.setTool("decision"), false);
  assert.equal(locked.api.tool, "select");
  assert.deepEqual(locked.log, []);
  const free = toolRig(true);
  assert.equal(free.api.setTool("decision"), true);
  assert.equal(free.api.tool, "decision");
  assert.deepEqual(free.log, ["refresh", "emit:decision"]);
});

test("Enter і клавіша інструмента під замком: нічого не змінюється; без замка клавіша ставить інструмент", () => {
  let prevented = 0;
  const press = (rig, key) => rig.api.onToolKey({ key, target: {}, preventDefault() { prevented += 1; }, stopPropagation() {}, repeat: false });
  const locked = toolRig(false);
  press(locked, "d"); press(locked, "Enter");
  assert.equal(locked.api.tool, "select");
  assert.deepEqual(locked.log, []);
  assert.equal(prevented, 0, "під замком клавішу не глушимо: вона йде далі, як без інструментів");
  const free = toolRig(true);
  press(free, "Enter");
  assert.equal(free.api.tool, "select", "Enter сам інструмента не ставить");
  press(free, "d");
  assert.equal(free.api.tool, "decision");
});

/* R-5: назва кнопки не повторює клавішу, яку вже читає `aria-keyshortcuts` (інакше читач скаже її двічі: «Вказівник · V, V»). Превʼю лишається як було (там `title`, а не ДС-підказка). */
const MODES5 = { mode: "text", freeze: false, modes: ["element", "text", "multi", "area"], canFreeze: true };
const SHELL5 = [
  { screen: "task", mode: "overview", flow: true, flowEdit: FE({}) },
  { screen: "task", mode: "overview", flow: true, flowEdit: FE({ locked: true }) },
  { screen: "task", mode: "layout", aim: true, commentTool: MODES5, inspectorOn: true, modTools: [{ key: "m/a", label: "Probe", letter: "J" }, { key: "m/b", label: "Cyr", letter: "Ж" }] },
  { screen: "home" },
];
const buttons = (h) => [...h.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
const attr = (b, n) => (b.match(new RegExp(` ${n}="([^"]*)"`)) ?? [])[1];
test("кнопка острівця з `aria-keyshortcuts`: `aria-label` — назва без клавіші (uk й en); без `aria-keyshortcuts` (кирилиця) назва лишається як була", () => {
  let seen = 0;
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    for (const opt of SHELL5) for (const b of buttons(islandToolsHTML(opt))) {
      const label = attr(b, "aria-label"), kbd = attr(b, "data-tip-kbd");
      if (attr(b, "aria-keyshortcuts") === undefined) { if (kbd) assert.ok(label.includes(kbd) || !label.includes(" · "), `${lang} ${b}`); continue; }
      seen += 1;
      assert.ok(!label.includes(` · ${kbd}`), `${lang}: назва «${label}» повторює клавішу «${kbd}»`);
      if (attr(b, "data-act") === "fxtool") assert.equal(label, attr(b, "data-tip"), `${lang} ${attr(b, "data-val")}: назва = підказка без клавіші`);
    }
  }
  setLang("uk");
  assert.ok(seen >= 8, `перевірено ${seen} кнопок із клавішею`);
  const fx = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({}) });
  assert.match(btn(fx, "fxtool", "select"), / aria-label="Вказівник" data-tip="Вказівник" data-tip-kbd="V" aria-keyshortcuts="V">/);
});

test("превʼю: кнопки з `title` (без ДС-підказки) і з назвою, як була; клавіша лишається в `title`", () => {
  const h = islandToolsHTML({ tools: ["cmt", "insp", "clean"], commentsOn: true });
  assert.doesNotMatch(h, /aria-keyshortcuts|data-tip/);
  assert.match(h, /aria-label="Коментарі, відкритих: 0" title="Коментарі · C"|aria-label="Коментарі" title="Коментарі · C"/);
  assert.match(h, /aria-label="Інспектор" title="Інспектор · I · Alt/);
});
