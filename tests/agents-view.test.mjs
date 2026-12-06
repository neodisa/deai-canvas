import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { setLang } from "../app/i18n.js";
import { agentsActsHTML, agentsBodyHTML, agentsKind, canUpdate } from "../app/agents-view.js";

test.beforeEach(() => setLang("uk"));

const BLOCK = "<!-- deai:begin v0.31.0 · x -->\n## Tasks\n<!-- deai:end -->\n";
const FILE = { ok: true, path: "/u/space/AGENTS.md", exists: true, hasBlock: true, outdated: false, newer: false,
  version: "0.31.0", fileVersion: "0.31.0", block: BLOCK, own: "\n## Team\n- note\n" };
const text = (h) => h.replace(/<[^>]*>/g, "");
const btn = (h, v) => new RegExp(`<button[^>]*data-th="ag" data-v="${v}"[^>]*>`).exec(h)?.[0] ?? null;

test("canUpdate: лише застарілий або файл без блока; новіший — ні; нема файла — ні", () => {
  assert.equal(canUpdate({ ...FILE, outdated: true }), true);
  assert.equal(canUpdate({ ...FILE, hasBlock: false, block: null }), true);
  assert.equal(canUpdate(FILE), false);
  assert.equal(canUpdate({ ...FILE, newer: true }), false);
  assert.equal(canUpdate({ ...FILE, newer: true, outdated: true }), false, "новіший ніколи не оновлюється, навіть якщо відповідь суперечлива");
  assert.equal(canUpdate({ exists: false }), false);
  assert.equal(canUpdate(null), false);
});

test("agentsKind: loading / error / nofolder / nofile / file", () => {
  assert.equal(agentsKind(null), "loading");
  assert.equal(agentsKind({ loading: true }), "loading");
  assert.equal(agentsKind({ failed: { code: "no-folder" } }), "nofolder");
  assert.equal(agentsKind({ failed: { code: "x" } }), "error");
  assert.equal(agentsKind({ exists: false }), "nofile");
  assert.equal(agentsKind(FILE), "file");
});

test("актуальний: «Скопіювати» активна, «Оновити з шаблону» неактивна, плашки нема, обидві частини переглядача", () => {
  const acts = agentsActsHTML(FILE);
  assert.doesNotMatch(btn(acts, "copy"), /disabled/);
  assert.match(btn(acts, "update"), /disabled/);
  const h = agentsBodyHTML(FILE);
  assert.doesNotMatch(h, /class="note"/);
  assert.match(h, /<div class="agm-bar">[^]*?<span>\/u\/space\/AGENTS\.md<\/span>/);
  assert.ok(btn(h, "copypath"), "копіювати шлях");
  assert.match(h, /<div class="agm-part"><div class="agm-g">З шаблону · Deai 0\.31\.0<\/div><pre role="region" tabindex="0" aria-label="З шаблону · Deai 0\.31\.0">/);
  assert.match(h, /<div class="agm-part agm-own"><div class="agm-g">Ваше · не чіпається<\/div><pre role="region" tabindex="0" aria-label="Ваше · не чіпається">\n## Team/);
});

test("застарілий: плашка з версіями й кнопкою, «Оновити» в голові активна", () => {
  const a = { ...FILE, outdated: true, fileVersion: "0.30.0" };
  assert.doesNotMatch(btn(agentsActsHTML(a), "update"), /disabled/);
  const h = agentsBodyHTML(a);
  assert.match(h, /<div class="note" role="status">[^]*?<p>Шаблон Deai 0\.31\.0 новіший за цей файл \(0\.30\.0\)\.<\/p>/);
  assert.doesNotMatch(btn(h, "update"), /disabled/);
});

test("новіший: плашка «оновіть Deai», обидві кнопки «Оновити» неактивні", () => {
  const a = { ...FILE, newer: true, fileVersion: "9.9.9" };
  assert.match(btn(agentsActsHTML(a), "update"), /disabled/);
  const h = agentsBodyHTML(a);
  assert.match(h, /<p>Цей блок записав новіший Deai \(9\.9\.9\) — оновіть Deai\.<\/p>/);
  assert.match(btn(h, "update"), /disabled/);
  assert.match(h, /З шаблону · Deai 9\.9\.9/, "ліва колонка — версія файла, а не поточна");
});

test("без блока: «Оновити» активна, частини «З шаблону» нема, весь текст — «Ваше»", () => {
  const a = { ...FILE, hasBlock: false, block: null, fileVersion: null, own: "# Мій файл\n" };
  assert.doesNotMatch(btn(agentsActsHTML(a), "update"), /disabled/);
  const h = agentsBodyHTML(a);
  assert.doesNotMatch(h, /З шаблону/);
  assert.match(h, /agm-own[^]*# Мій файл/);
});

test("порожнє «Ваше» (лише пробіли й переводи рядків) — частину не показуємо", () => {
  assert.doesNotMatch(agentsBodyHTML({ ...FILE, own: "\n" }), /agm-own/);
  assert.doesNotMatch(agentsBodyHTML({ ...FILE, own: "  \n\t" }), /agm-own/);
  assert.match(agentsBodyHTML({ ...FILE, own: "x" }), /agm-own/);
});

test("нема файла: «AGENTS.md ще нема» + «Створити»; голова без кнопок", () => {
  const a = { exists: false, hasBlock: false, path: "/u/space/AGENTS.md" };
  assert.equal(agentsActsHTML(a), "");
  const h = agentsBodyHTML(a);
  assert.match(h, /AGENTS\.md ще нема/);
  assert.ok(btn(h, "create"));
  assert.doesNotMatch(h, /class="agm"/);
});

test("нема теки: повідомлення без жодної кнопки", () => {
  const a = { failed: { code: "no-folder" } };
  assert.equal(agentsActsHTML(a), "");
  const h = agentsBodyHTML(a);
  assert.equal(text(h).trim(), "У цього простору нема теки");
  assert.doesNotMatch(h, /<button/);
});

test("збій читання: повідомлення й «Спробувати ще»; завантаження: статус", () => {
  assert.ok(btn(agentsBodyHTML({ failed: { code: "boom" } }), "retry"));
  assert.match(agentsBodyHTML({ loading: true }), /role="status"/);
  assert.equal(agentsActsHTML({ loading: true }), "");
});

test("екранування: вміст файла, шлях і версії не стають розміткою", () => {
  const evil = '<img src=x onerror=alert(1)>&"\'';
  const h = agentsBodyHTML({ ...FILE, outdated: true, block: evil, own: evil, path: evil, fileVersion: evil, version: evil });
  assert.doesNotMatch(h, /<img/);
  assert.ok(h.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.doesNotMatch(h, /onerror=alert\(1\)>/);
});

test("busy: кнопки запису вимкнені", () => {
  assert.match(btn(agentsActsHTML({ ...FILE, outdated: true }, true), "update"), /disabled/);
  assert.match(btn(agentsBodyHTML({ exists: false }, true), "create"), /disabled/);
  assert.match(btn(agentsBodyHTML({ ...FILE, outdated: true }, true), "update"), /disabled/);
});

test("en: ті самі стани англійською", () => {
  setLang("en");
  const h = agentsBodyHTML({ ...FILE, outdated: true, fileVersion: "0.30.0" });
  assert.match(h, /Deai template 0\.31\.0 is newer than this file \(0\.30\.0\)\./);
  assert.match(agentsBodyHTML({ exists: false }), /AGENTS\.md doesn.t exist yet/);
});

test("a11y: прокручувані частини файла фокусовні й мають імʼя; код «unreadable» — стан помилки з «Спробувати ще»", () => {
  const h = agentsBodyHTML(FILE);
  assert.match(h, /<pre role="region" tabindex="0" aria-label="З шаблону · Deai 0\.31\.0">/);
  assert.match(h, /<pre role="region" tabindex="0" aria-label="Ваше · не чіпається">/);
  setLang("en");
  assert.match(agentsBodyHTML(FILE), /<pre role="region" tabindex="0" aria-label="From template · Deai 0\.31\.0">/);
  setLang("uk");
  assert.equal(agentsKind({ failed: { code: "unreadable" } }), "error");
  assert.ok(btn(agentsBodyHTML({ failed: { code: "unreadable" } }), "retry"));
  assert.match(agentsBodyHTML({ failed: { code: "unreadable" } }), /role="alert"/);
});

test("простір імен переглядача — `.agm`: у CSS нема голих `.ag`/`.ag-bar`/… (їх ділила б панель «Агент»), `.agm` має рамку", () => {
  const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
  assert.match(css, /^\.agm\{border:1px solid var\(--line\)/m, "правило .agm з рамкою");
  assert.doesNotMatch(css, /^\.ag\{/m, "голе правило `.ag{…}` (рамка переглядача) повернулось: воно б’є й по панелі «Агент»");
  for (const n of ["acts", "bar", "own", "part", "g"]) assert.doesNotMatch(css, new RegExp(`^\\.ag-${n}\\b`, "m"), `голе .ag-${n} у CSS`);
  const view = readFileSync(new URL("../app/agents-view.js", import.meta.url), "utf8");
  assert.doesNotMatch(view, /class="ag[ "]|ag-(acts|bar|body|empty|g|own|part)\b/, "розмітка переглядача несе старі імена");
});

test("блоки файла: role=region і видимий :focus-visible на pre (токени, без колірних літералів)", () => {
  const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
  const m = css.match(/\.agm pre:focus-visible\{([^}]*)\}/);
  assert.ok(m, "правило :focus-visible для .agm pre");
  assert.match(m[1], /outline:\s*2px solid var\(--sel\)/);
  assert.doesNotMatch(m[1], /#[0-9a-f]{3,8}\b|rgb|hsl|oklch/i);
});

/* ── «Перший запуск» (0.33.0): над файлом — як запустити агента й чи прочитає його Claude Code ───────────── */
const A = (claude, o = {}) => ({ exists: true, hasBlock: true, outdated: false, newer: false, version: "0.33.0", fileVersion: "0.33.0",
  block: "b", own: "", text: "t", path: "/Users/a/deai-work/p/AGENTS.md", claude, ...o });

test("AGENTS.md: рядок «Запуск агента» з командою cd <тека> && claude і копіюванням", () => {
  const h = agentsBodyHTML(A({ state: "ok", path: "/Users/a/deai-work/p/CLAUDE.md" }));
  assert.match(h, /<div class="set-rows fr-run">/);
  assert.match(h, /<code class="cn-code" id="fr-run-cmd">cd \/Users\/a\/deai-work\/p &amp;&amp; claude<\/code>/);
  assert.match(h, /data-th="ag" data-v="runcopy"/);
  assert.ok(h.indexOf("fr-run") < h.indexOf('class="agm"'), "рядки — над файлом");
});

/* ── Рядки агентів (план В підключення агентів): рядок кожного агента, «Які файли пише Deai», «Інший агент» ────────── */
const PATHS = { mcp: "/opt/deai/bin/deai-mcp.py" };
const AGT = (id, name, state, o = {}) => ({ id, name, state, word_file: null, files: [`.${id}/a.json`], ours: false, detected: true, ...o });
const withAgents = (agents, busy = false, o = {}) => agentsBodyHTML(A(undefined, { agents, paths: PATHS, space: "studio", ...o }), busy);
const rowOf = (h, id) => h.split('<div class="set-row"').find((x) => x.startsWith(` data-agent="${id}"`)) ?? "";
const agentBtn = (h, id) => /<button[^>]*data-v="agent"[^>]*>[^<]*</.exec(rowOf(h, id))?.[0] ?? null;

test("рядок агента, не підключено: нейтральна крапка, «не підключено» й головна «Підключити»", () => {
  const r = rowOf(withAgents([AGT("claude", "Claude Code", "missing")]), "claude");
  assert.match(r, /^ data-agent="claude" data-state="missing"><span class="fr-ic"><svg[^>]*><use href="#i-dot"\/>/);
  assert.match(r, /<span class="set-row-t">Claude Code<\/span><span class="set-row-s">не підключено<\/span>/);
  assert.equal(agentBtn(withAgents([AGT("claude", "Claude Code", "missing")]), "claude"),
    '<button type="button" class="ctl ctl--pri" data-th="ag" data-v="agent" data-agent="claude" data-connect="1" data-button="connect">Підключити<');
});

test("рядок агента, підключено: зелена галочка з підписом для зчитувача, без слова, тиха «Відключити»", () => {
  const h = withAgents([AGT("codex", "Codex", "ok")]);
  const r = rowOf(h, "codex");
  assert.match(r, /<span class="fr-ic fr-ic--ok" aria-label="підключено"><svg[^>]*><use href="#i-check"\/>/);
  assert.doesNotMatch(r, /set-row-s/);
  assert.match(agentBtn(h, "codex"), /class="ctl ctl--out"[^>]*data-connect="0" data-button="disconnect">Відключити</);
});

test("рядок агента: old і stale — «потрібно оновити» й головна «Оновити» (та сама дія, що «Підключити»)", () => {
  for (const st of ["old", "stale"]) {
    const h = withAgents([AGT("cursor", "Cursor", st)]);
    assert.match(rowOf(h, "cursor"), /fr-ic fr-ic--warn"><svg[^>]*><use href="#i-warn"\/>[\s\S]*потрібно оновити/, st);
    assert.match(agentBtn(h, "cursor"), /class="ctl ctl--pri"[^>]*data-connect="1" data-button="update">Оновити</, st);
  }
});

test("рядок агента: shared — файл у слові й «Відключити»; unreadable й elsewhere — без кнопки, доки нашого нема", () => {
  const sh = withAgents([AGT("gemini", "Gemini CLI", "shared", { word_file: ".gemini/settings.json" })]);
  assert.match(rowOf(sh, "gemini"), /\.gemini\/settings\.json у git — Deai його не змінює/);
  assert.match(agentBtn(sh, "gemini"), />Відключити</);
  const un = withAgents([AGT("zed", "Zed", "unreadable", { word_file: ".zed/settings.json" })]);
  assert.match(rowOf(un, "zed"), /\.zed\/settings\.json не читається/);
  assert.equal(agentBtn(un, "zed"), null);
  assert.match(agentBtn(withAgents([AGT("zed", "Zed", "unreadable", { word_file: ".zed/settings.json", ours: true })]), "zed"), />Відключити</);
  const el = withAgents([AGT("claude", "Claude Code", "elsewhere")]);
  assert.match(rowOf(el, "claude"), /не діє: тека простору в іншому git-репозиторії/);
  assert.equal(agentBtn(el, "claude"), null);
});

test("рядки агентів ідуть у порядку відповіді, за ними «Які файли пише Deai» й «Інший агент» — усе над файлом", () => {
  const h = withAgents([AGT("kiro", "Kiro", "ok"), AGT("claude", "Claude Code", "missing", { files: ["CLAUDE.md", ".mcp.json"] })]);
  const at = (x) => h.indexOf(x);
  assert.ok(at('data-agent="kiro"') < at('data-agent="claude"'));
  assert.ok(at('data-agent="claude"') < at('class="fr-files"'));
  assert.ok(at('class="fr-files"') < at('data-v="othercopy"'));
  assert.ok(at('data-v="othercopy"') < at('class="agm"'));
  assert.match(h, /<details class="fr-files"><summary>Які файли пише Deai<\/summary><dl><dt>Kiro<\/dt><dd><code>\.kiro\/a\.json<\/code><\/dd>/);
  assert.match(h, /<dt>Claude Code<\/dt><dd><code>CLAUDE\.md<\/code> <code>\.mcp\.json<\/code><\/dd><\/dl><\/details>/);
  assert.match(h, /<span class="set-row-t">Інший агент<\/span><\/div><div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="othercopy"><svg[^>]*><use href="#i-copy"\/><\/svg>Скопіювати налаштування<\/button>/);
});

test("агентів не знайдено: один рядок без кнопки, без розкриття файлів; «Інший агент» лишається", () => {
  const h = withAgents([]);
  assert.match(h, /<span class="set-row-s fr-none">Агентів на цьому компʼютері не знайдено<\/span>/);
  assert.doesNotMatch(h, /fr-files|data-v="agent"/);
  assert.match(h, /data-v="othercopy"/);
});

test("старий сервер без `agents`: лише «Запуск агента»; без шляху сервера MCP — без «Іншого агента»", () => {
  const old = agentsBodyHTML(A(undefined));
  assert.match(old, /fr-run-cmd/);
  assert.doesNotMatch(old, /data-agent=|fr-files|fr-none|othercopy/);
  assert.doesNotMatch(withAgents([AGT("kiro", "Kiro", "ok")], false, { paths: {} }), /othercopy/);
  const nofile = withAgents([AGT("kiro", "Kiro", "missing")], false, { exists: false, hasBlock: false, text: "", block: null });
  assert.match(nofile, /data-agent="kiro"[\s\S]*data-v="create"/, "файла ще нема — рядки є й над «Створити»");
});

test("рядки агентів: кнопки заблоковані, поки busy", () => {
  const h = withAgents([AGT("kiro", "Kiro", "missing"), AGT("zed", "Zed", "ok")], true);
  assert.match(agentBtn(h, "kiro"), / disabled>/);
  assert.match(agentBtn(h, "zed"), / disabled>/);
});

test("рядки агентів англійською", () => {
  setLang("en");
  const h = withAgents([AGT("kiro", "Kiro", "missing"), AGT("zed", "Zed", "ok"), AGT("amp", "Amp", "stale")]);
  assert.match(rowOf(h, "kiro"), /not connected[\s\S]*>Connect</);
  assert.match(rowOf(h, "zed"), /aria-label="connected"[\s\S]*>Disconnect</);
  assert.match(rowOf(h, "amp"), /needs an update[\s\S]*>Update</);
  assert.match(h, /<summary>Which files Deai writes<\/summary>/);
  assert.match(h, /Another agent[\s\S]*Copy the settings/);
});

test("рядки агентів: ворожі назви, стани, файли й id не потрапляють у розмітку сирими", () => {
  const h = withAgents([AGT('"><x', '<x y="1">', "shared", { word_file: "<x>", files: ["<x>"] }), AGT("ok", "Ok", '"><x')]);
  assert.doesNotMatch(h, /<x/);
});
