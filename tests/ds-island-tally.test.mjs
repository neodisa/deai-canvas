/* Острівець, етап B1: число «Зовні» — нейтральний торець ПІГУЛКИ (`agent.count.cap`): розмітка, назва з числом, перевірки входу, CSS, вітрина.
   Бейдж і окремий лічильник (`agent.counter`, 0.42) лишаються як були — їх прибирає B2. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML } from "../app/ds-island.js";
import { CASES } from "../app/ds-gallery.js";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const CAP = { text: 2, cap: true, label: "2 comments waiting" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("торець-число: у пігулці, після слова, текстом без бейджа; пігулка — одна кнопка (своїх кнопки, підказки й фокуса в числа нема)", () => {
  const html = islandHTML({ agent: agent("working", { count: CAP }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-island__tally">2<\/span><\/span><\/button><\/div>/);
  assert.doesNotMatch(html, /ds-badge|ds-island__counter|data-island="count"/);
  const pill = html.slice(html.indexOf('<button type="button" class="ds-island__pill"'), html.indexOf("</button>") + 9);
  assert.match(pill, /ds-island__tally/);
  assert.equal((pill.match(/data-tip=/g) ?? []).length, 1, "лише підказка пігулки");
});

test("назва пігулки несе число: «Агент: Працює, 2 коментарі чекають»; у спокої — «Агент, …»; червона крапка йде після числа", () => {
  const label = (a) => islandHTML({ agent: a }).match(/class="ds-island__pill"[^>]* aria-label="([^"]*)"/)[1];
  assert.equal(label(agent("working", { count: CAP })), "Agent: Working, 2 comments waiting");
  assert.equal(label(agent("idle", { count: CAP })), "Agent, 2 comments waiting");
  assert.equal(label(agent("waiting", { count: CAP, alert: "1 check" })), "Agent: Waiting, 2 comments waiting, 1 check");
  assert.equal(label(agent("working", { count: { text: 2, tone: "warn" } })), "Agent: Working", "бейдж без `cap` у назву, як і було, не йде");
});

test("перевірки входу: торець-число без назви чи разом із окремим лічильником — помилка; текст екранується", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { count: { text: 1, cap: true } }) }), /label/);
  assert.throws(() => islandHTML({ agent: agent("idle", { count: CAP, counter: { label: "Panel" } }) }), /no separate counter/);
  assert.doesNotMatch(islandHTML({ agent: agent("idle", { count: { text: "<b>", cap: true, label: "<i>" } }) }), /<(b|i)>/);
});

test("бейдж у пігулці без `cap` — байт у байт як було (`.ds-island__count` > badge)", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, alert: "2 checks pending", pressed: true }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/span><span class="ds-island__alert" aria-hidden="true"><\/span><\/button><\/div>/);
});

test("оновлення на місці: `syncCount` лишає вузол торця й міняє лише текст; поява й зникнення — вставка й зняття", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("function syncCount("), src.indexOf("/** Торець на місці"));
  assert.match(f, /if \(count\?\.cap && tally\) \{ if \(tally\.textContent !== String\(count\.text\)\) tally\.textContent = String\(count\.text\); return; \}/);
  assert.match(f, /box\.innerHTML = countHTML\(count\);/);
});

test("CSS торця-числа: нейтральний --ds-press, шов --ds-line-2 зліва, закруглений праворуч; пігулка без правого відступу", () => {
  const r = rule(".ds-island__tally");
  assert.match(r, /background:var\(--ds-press\)/);
  assert.match(r, /box-shadow:inset 1px 0 0 var\(--ds-line-2\)/);
  assert.match(r, /border-radius:0 var\(--ds-r-full\) var\(--ds-r-full\) 0/);
  assert.match(r, /align-self:stretch/);
  assert.match(rule(".ds-island__pill:has(>.ds-island__count>.ds-island__tally)"), /padding-right:0/);
  assert.doesNotMatch(r, /--ds-accent|--ds-on-accent/, "без заливки акцентом");
});

test("вітрина: число «Зовні» у станах пігулки — rest, hover, focus; примус — на пігулці", () => {
  const t = CASES.filter((c) => c.component === "island" && c.variant === "tally");
  assert.deepEqual(t.map((c) => c.state), ["rest", "hover", "focus"]);
  assert.match(t[1].html, /data-island="agent" data-ds-force="hover"/);
  assert.match(t[2].html, /data-island="agent" data-ds-force="focus"/);
  assert.match(t[0].html, /aria-label="Agent: Working, 2 comments waiting"/);
});
