/* Острівець v2 у застосунку (спека компонентів 8.1): старі вузли й імена не повертаються. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DICT } from "../app/i18n.js";

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
const LEGACY = /claudeHud|claude-hud|isl-claude|claude-island|claude-dot|claude-age|lbl-claude|islandParts|ISLAND_SHELL|claude-pulse/;

test("старий статус-табличка Claude зникла з розмітки, коду, стилів і словника", () => {
  for (const f of ["index.html", "app.js", "claude-status.js", "island.js", "styles.css", "i18n.js"]) assert.doesNotMatch(read(f), LEGACY, f);
  for (const lang of ["uk", "en"]) for (const k of ["claudeWorking", "claude_waiting", "claude_blocked", "claude_done", "ageMin"]) {
    assert.equal(DICT[lang][k], undefined, `${lang}.${k}`);
  }
});

test("стилі: правил старої пігулки (.isl-agent*, .ap-*) і групи нема", () => {
  assert.doesNotMatch(read("styles.css").replace(/\/\*[\s\S]*?\*\//g, ""), /\.(isl-agent|isl-agentgrp|isl-agent-add|ap-q|ap-n|ap-w|ap-t)\b/);
});

test("island.js: лише інструменти — пігулки й «+» агента в ньому нема, imports марки нема", () => {
  assert.doesNotMatch(read("island.js"), /isl-agent|agentBtn|askBtn|data-act="agent"|data-act="askagent"|agentMarkSlot/);
});

test("app.js: острівець будується раз і міняється лише через updateIsland; paintClaude кличе paintIslandAgent; intro з INTRO_MS", () => {
  const src = read("app.js");
  assert.match(src, /mountIsland\(islandEl, islandAgentModel\(/);
  assert.equal((src.match(/mountIsland\(/g) ?? []).length, 1, "острівець перебудовується");
  assert.match(src, /updateIsland\(islandEl, agent, islandEnv\)/);
  assert.match(src, /function paintClaude\(force = false\) \{\s*paintIslandAgent\(\);/);
  assert.match(src, /performance\.now\(\) - islandBoot < INTRO_MS/);
  assert.doesNotMatch(src, /islTools\.querySelector\('\[data-act="agent"\]'\)/, "пігулка не в #isl-tools");
});

test("island-host.js: атрибути делегації дає ДС (agent.attrs, add.attrs) — мосту, що домальовує data-act, нема", () => {
  assert.doesNotMatch(read("island-host.js"), /function bridge|bridge\(|setAttribute\("data-act"/);
});

test("превʼю не отримує острівця: ds-island.js, island-host.js і island-agent.js не їдуть у publish/shell/", () => {
  const m = read("serve.py").match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/)[1];
  assert.doesNotMatch(m, /'ds-island|island-host|island-agent/);
});

test("app.js: знімок done бере лише свіжий набір сторінок (recentAt), а набір скидається зі зміною задачі чи ітерації", () => {
  const src = read("app.js");
  assert.match(src, /doneSnapshot\(islandSnap \? 'done' : islandPrevState, finished \? 'done' : state, freshRecent\(recentPages, recentAt, Date\.now\(\)\)/);
  assert.match(src, /recentAt = Date\.now\(\);/, "опит it-stamp відмічає час");
  assert.match(src, /ctx !== recentCtx\) \{[^}]*recentPages = new Set\(\)/, "набір скидається зі зміною контексту");
});

test("app.js: збій читання хука — повтор для того самого простору не частіше, ніж раз на HOOK_RETRY_MS (без шквалу запитів на кожну перемальовку)", () => {
  const src = read("app.js");
  assert.match(src, /const HOOK_RETRY_MS = 30000;/);
  assert.match(src, /if \(hookSt\.retrySid === sid && Date\.now\(\) < hookSt\.retryAt\) return;/, "пауза перед повтором не перевіряється");
  assert.match(src, /hookSt\.retrySid = sid; hookSt\.retryAt = Date\.now\(\) \+ HOOK_RETRY_MS;/, "збій не ставить паузу");
});
