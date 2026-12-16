/* Острівець, етап B1: слова «у роботі» з трикрапкою під одним переливом (`agent.shimmer`) — розмітка, резерв ширини (М7) у двох мовах, назва без
   трикрапки, CSS (рух × `--ds-move`, «менше руху» — рівний `fg-2`), контраст із токенів. Рух і ширина в браузері — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, BUSY_STATES } from "../app/ds-island.js";
import { islandWords } from "../app/island-agent.js";
import { staticKey } from "../app/island-host.js";
import { DICT } from "../app/i18n.js";
import { CASES } from "../app/ds-gallery.js";
import { dsTheme, contrast } from "./_ds-eval.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const box = (html) => html.match(/<span class="ds-island__word" aria-hidden="true">([\s\S]*?)<\/span><span class="ds-island__count">/)[1];
const reserveOf = (html) => [...box(html).matchAll(/<span class="ds-island__w" data-reserve>([^<]*)<\/span>/g)].map((m) => m[1]);
const visibleOf = (html) => box(html).match(/<span class="(ds-island__w[^"]*)">([^<]*)<\/span>$/).slice(1);

test("слова «у роботі» — шість станів; решта (спокій, чекає, готово, зупинено, вимкнено) без перелива", () => {
  assert.deepEqual([...BUSY_STATES], ["reading", "thinking", "working", "checking", "finishing", "editing"]);
  assert.ok(Object.isFrozen(BUSY_STATES));
});

test("з `shimmer`: видиме слово «у роботі» — слово + «…» одним елементом із класом перелива; решта станів — як були", () => {
  for (const s of BUSY_STATES) assert.deepEqual(visibleOf(islandHTML({ agent: agent(s, { shimmer: true }) })), ["ds-island__w ds-island__w--busy", `${WORDS[s]}…`], s);
  for (const s of ["idle", "waiting", "done", "stopped", "off"]) assert.deepEqual(visibleOf(islandHTML({ agent: agent(s, { shimmer: true }) })), ["ds-island__w", WORDS[s]], s);
});

test("без `shimmer` розмітка така, як була: слова без трикрапки, без класу перелива, резерв — слова мови", () => {
  const html = islandHTML({ agent: agent("working") });
  assert.doesNotMatch(html, /…|ds-island__w--busy/);
  assert.deepEqual(reserveOf(html), Object.values(WORDS));
});

test("резерв ширини (М7): слова «у роботі» — із трикрапкою, решта — як є; однаковий у КОЖНОМУ стані, тож ширина не залежить від стану", () => {
  const sets = Object.keys(WORDS).map((s) => reserveOf(islandHTML({ agent: agent(s, { shimmer: true }) })));
  for (const r of sets) assert.deepEqual(r, sets[0]);
  assert.deepEqual(sets[0], ["Agent", "Reading…", "Thinking…", "Working…", "Checking…", "Finishing…", "Editing…", "Waiting", "Done", "Stopped", "Off"]);
});

test("слово, яке ділять стани (в `waiting` і `working` одне), лишається в резерві раз: у станах «у роботі» — з трикрапкою", () => {
  const words = { ...WORDS, waiting: "Busy", working: "Busy" };
  assert.equal(reserveOf(islandHTML({ agent: agent("idle", { words, shimmer: true }) })).filter((w) => w.startsWith("Busy")).length, 2, "«Busy…» і «Busy» — різні рядки");
});

test("кожне слово «у роботі» є в обох мовах, без власної трикрапки (її кладе ДС), і входить у резерв із нею", () => {
  for (const lang of ["uk", "en"]) {
    const words = islandWords((k) => DICT[lang][k]);
    for (const s of BUSY_STATES) {
      assert.ok(words[s] && words[s].trim() === words[s], `${lang}.${s}: слово є`);
      assert.ok(!/[….]$/.test(words[s]), `${lang}.${s}: трикрапка не подвоюється`);
    }
    const html = islandHTML({ agent: { state: "working", words, name: "N", live: "L", shimmer: true } });
    for (const s of BUSY_STATES) assert.ok(reserveOf(html).includes(`${words[s]}…`), `${lang}.${s}: у резерві`);
  }
});

test("назва пігулки й жива область — без трикрапки: перелив не змінює того, що читає екран", () => {
  const html = islandHTML({ agent: agent("working", { shimmer: true }) });
  assert.match(html, /aria-label="Agent: Working" data-tip="Agent"/);
  assert.match(html, /<div class="ds-island__live" role="status">Agent: working<\/div>/);
});

test("CSS: градієнт у тексті, анімація `ds-island-shimmer` із тривалістю × --ds-move (без руху — не йде), крива токена, без літералів у значеннях", () => {
  const r = CSS.match(/\.ds-island__w--busy\{([^}]*)\}/)[1];
  assert.match(r, /-webkit-background-clip:text;background-clip:text/);
  assert.match(r, /animation:ds-island-shimmer calc\(var\(--ds-d-4\) \* var\(--_beats\) \* var\(--ds-move\)\) var\(--ds-ease-in-out\) infinite/);
  assert.match(r, /linear-gradient\(to right,var\(--ds-fg-2\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-2\) var\(--_b\)\)/);
  assert.match(CSS, /@keyframes ds-island-shimmer\{to\{background-position:var\(--_to\) 0\}\}/);
});

test("«менше руху»: анімації нема, колір — рівний fg-2, градієнта нема (окремий шлях)", () => {
  const m = CSS.match(/@media \(prefers-reduced-motion:reduce\)\{\.ds-island__w--busy\{([^}]*)\}\}/);
  assert.ok(m, "правило під reduced motion");
  assert.match(m[1], /animation:none;color:var\(--ds-fg-2\);background-image:none/);
});

test("контраст перелива: найдалі від тла — fg-3, рівний колір «менше руху» — fg-2; обидва ≥ 4,5:1 на raised в усіх просторах і обох темах", () => {
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    for (const name of ["--ds-fg-3", "--ds-fg-2"]) {
      const r = contrast(t.rgb(name), t.rgb("--ds-bg-raised"));
      assert.ok(r >= 4.5, `space ${space} contrast ${c} ${scene} ${name}: ${r.toFixed(2)}`);
    }
  }
});

test("слово на місці: після `swapText` клас перелива ставить саме новий видимий елемент за станом (не успадковує поточного)", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(src, /out\.push\(\.\.\.swapText\(box, wordOf\(agent\), env\)\);\n.*\n {2}box\.querySelector\(":scope > \.ds-island__w:not\(\[data-reserve\]\):not\(\[data-leaving\]\)"\)\?\.classList\.toggle\("ds-island__w--busy", busyOf\(agent\)\);/);
  assert.match(readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8"), /Object\.values\(agent\.words\), !!agent\.shimmer\]\)/, "прапор перелива — у статичному ключі: зміна перебудовує резерв");
});

test("вітрина: слова з перелівом — читає, працює, редагує й «чекає» без нього", () => {
  const s = CASES.filter((c) => c.component === "island" && c.variant === "shimmer");
  assert.deepEqual(s.map((c) => c.state), ["reading", "working", "editing", "waiting"]);
  assert.match(s[1].html, /ds-island__w ds-island__w--busy">Working…</);
  assert.doesNotMatch(s[3].html, /ds-island__w--busy">/);
});

test("перелив — статична частина капсули: його вмикання чи вимкнення міняє ключ острівця (резерв ширини перебудовується), а той самий вибір — ні", () => {
  const key = (more) => staticKey(agent("idle", more));
  assert.notEqual(key({ shimmer: true }), key({}), "ввімкнули перелив — резерв інший, острівець перебудовується");
  assert.equal(key({ shimmer: true }), key({ shimmer: true }));
  assert.equal(key({}), key({ shimmer: false }), "`false` і відсутній — те саме");
});
