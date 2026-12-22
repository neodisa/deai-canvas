// Проводка чипа «Контекст» (D2). Сам `app.js` у вузлі не запускається, тож це вихідний текст; поведінку стережуть
// `tests/context-chip.test.mjs` і живі тести. Місце чипа в композері — чисті будівники, їх кличемо.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { composerHTML, composerParts } from "../app/agent-views.js";
import { composerShellHTML } from "../app/ds-composer.js";
import { setLang } from "../app/i18n.js";

const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const SRC = read("app.js");
const CHIP = '<button class="ds-chip ag-ctx"></button>';

test("композер: чип стоїть над полем перед пачкою, поза її названою групою; без нього розмітка та сама", () => {
  setLang("en");
  assert.equal(composerParts({ lead: CHIP }).chips, CHIP, "без пачки у слоті лише чип");
  const full = composerParts({ lead: CHIP, pins: [{ id: "a", n: 1, text: "x" }] });
  assert.match(full.chips, /^<button class="ds-chip ag-ctx"><\/button><div class="ds-composer__chips" role="group" aria-label="Pin batch">/);
  assert.match(composerHTML({ lead: CHIP, ready: true }), /data-cp="chips"><button class="ds-chip ag-ctx"><\/button><\/div>/);
  assert.equal(composerParts({}).chips, "");
  assert.match(composerShellHTML({ fieldHTML: "<i></i>", beforeChipsHTML: "<b></b>" }), /data-cp="chips"><b><\/b><\/div>/);
  setLang("uk");
});

test("контролер віддає композеру те, що дала оболонка", () => {
  const mode = read("agent-mode.js");
  assert.match(mode, /const composerOptsOf = \(\{ place = "panel", canIsland = false, pick = null, lead = "" \} = \{\}\) =>/);
  assert.match(mode, /context: contextNow\(\), pick, lead, error:/);
  assert.match(SRC, /can: !composerPickBlocked\(\) \}, lead: chipHTML\(agmChipData\(\), 'ag-ctxpop'\) \};/);
});

test("app.js: у «Зовні», де поля повідомлення нема, чип стоїть під шапкою панелі; поповер — поза панеллю", () => {
  assert.match(SRC, /agentUi\.statusHTML = inside \? agm\.statusBarHTML\(\) : agm\?\.loaded\(\) \? chipHTML\(agmChipData\(\), 'ag-ctxpop'\) : '';/);
  assert.match(read("index.html"), /<\/aside>\n<div id="ag-ctxpop" class="ag-ctxpop" popover="auto" role="dialog"/);
});

test("app.js: дані читаються з перемальовкою й тіком, зміна перемальовує обидва місця й відкритий поповер", () => {
  assert.match(SRC, /onChange: \(\) => \{ paintAgent\(\); agmSchedule\(\['composer'\]\); agmChipPaint\(\); \},/);
  assert.match(SRC, /agm\.poll\(\); agmChipSync\(\);/);
  assert.match(SRC, /ctxChip\.stale\(\); agmChipSync\(\);/);
  assert.match(SRC, /agmPress\.settle\(\);[^\n]*\n {2}agmChipSync\(\);/);
  assert.match(SRC, /task: currentTaskId, chat: agm\.state\.chatId \|\| '', way: agm\.way\(\)/);
  assert.match(SRC, /const agmChipData = \(\) => \(agm && ctxChip\.key === agm\.key \? ctxChip\.data : null\);/, "дані іншої задачі не показуються й до першого читання");
});

test("app.js: натиск по чипу не йде в контролер, фокус вертається на чип, «Налаштувати» веде в розділ контексту, поповер не переживає задачу", () => {
  assert.match(SRC, /if \(el\.dataset\.agmAct === 'context'\) return;/);
  assert.match(SRC, /if \(!document\.activeElement \|\| document\.activeElement === document\.body\) agmChipButton\(\)\?\.focus/);
  assert.match(SRC, /setConnSec\('ctx'\);\n {2}navigating\(\(\) => enterConnections\(\)\);/);
  assert.match(SRC, /if \(ctxPop\.matches\(':popover-open'\)\) ctxPop\.hidePopover\(\);/);
});

test("app.js: Escape при відкритому поповері лише закриває його (типова дія), до композера й панелі не доходить", () => {
  assert.match(SRC, /document\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape' && ctxPop\.matches\(':popover-open'\)\) e\.stopPropagation\(\); \}, true\);/);
});

test("стилі: чип і поповер — токени ДС; у шапці композера чип не тисне пачку", () => {
  const css = read("styles.css");
  const rules = css.split("\n").filter((l) => /\.ag-ctx/.test(l)).join("\n");
  assert.match(rules, /\.ds-composer__lead:has\(>\.ag-ctx\)\{display:flex;/);
  assert.match(rules, /\.ds-composer__lead:has\(>\.ag-ctx\)>\.ds-composer__chips\{flex:1\}/);
  assert.match(rules, /\.ag-ctxrow__n\{[^}]*text-overflow:ellipsis/);
  assert.doesNotMatch(rules, /#[0-9a-f]{3}|var\(--(s\d|hi|dim|line|ok|warn)\)/);
});
