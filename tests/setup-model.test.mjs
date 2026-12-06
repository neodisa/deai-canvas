import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { PW_STATE_KEY, agentRows, agentToastKey, otherAgentConfig, pwItem, pwLine, runCommand, shotsBlock, shq } from "../app/setup-model.js";

test("shotsBlock: бракує Playwright чи Chromium — рядок, причина й команда; без Node — без команди; решта — нічого не блокує", () => {
  const cmd = "cd /d && npm install && npx playwright install chromium";
  for (const state of ["no-playwright", "no-browser"]) {
    assert.deepEqual(shotsBlock({ state, command: cmd }), { lineKey: "frShotsNoBrowser", whyKey: "frShotsNoBrowserWhy", command: cmd });
  }
  assert.deepEqual(shotsBlock({ state: "no-node", command: null }), { lineKey: "frShotsNoNode", whyKey: "frShotsNoNodeWhy", command: "" });
  for (const s of [{ state: "ok" }, { state: "unknown" }, null, undefined, {}]) assert.equal(shotsBlock(s), null);
});

/* ── Рядки агентів (план В підключення агентів): `agents` з `GET /api/agents-md` → рядки Налаштувань ───────────── */
const FILES = ["CLAUDE.md", ".claude/settings.local.json", ".mcp.json"];
const AG = (state, o = {}) => ({ id: "claude", name: "Claude Code", state, word_file: null, files: FILES, ours: false, detected: true, ...o });
const R = (state, icon, tone, word, button, files = FILES) => ({ id: "claude", name: "Claude Code", state, files, icon, tone, word, button });

test("agentRows: значок, слово й кнопка за кожним станом", () => {
  assert.deepEqual(agentRows([AG("ok")]), [R("ok", "check", "ok", null, "disconnect")]);
  assert.deepEqual(agentRows([AG("missing")]), [R("missing", "dot", null, { key: "frAgentMissing", file: "" }, "connect")],
    "не підключено — нейтральна крапка, не попередження");
  for (const st of ["old", "stale"]) {
    assert.deepEqual(agentRows([AG(st)]), [R(st, "warn", "warn", { key: "frAgentNeedsUpdate", file: "" }, "update")], st);
  }
  assert.deepEqual(agentRows([AG("shared", { word_file: ".mcp.json" })]),
    [R("shared", "warn", "warn", { key: "frAgentShared", file: ".mcp.json" }, "disconnect")]);
  assert.deepEqual(agentRows([AG("unreadable", { word_file: ".mcp.json" })]),
    [R("unreadable", "warn", "warn", { key: "frAgentUnreadable", file: ".mcp.json" }, null)]);
  assert.deepEqual(agentRows([AG("elsewhere")]), [R("elsewhere", "warn", "warn", { key: "frAgentElsewhere", file: "" }, null)]);
});

test("agentRows: unreadable і elsewhere мають «Відключити», лише коли наш запис уже є", () => {
  for (const st of ["unreadable", "elsewhere"]) {
    assert.equal(agentRows([AG(st, { ours: true })])[0].button, "disconnect", st);
    assert.equal(agentRows([AG(st, { ours: "yes" })])[0].button, null, `${st}: лише true`);
  }
});

test("agentRows: порядок — порядок відповіді, від станів не залежить; сміття — пропуск", () => {
  const list = [AG("ok", { id: "kiro", name: "Kiro" }), AG("missing"), AG("stale", { id: "zed", name: "Zed" })];
  assert.deepEqual(agentRows(list).map((r) => r.id), ["kiro", "claude", "zed"]);
  assert.deepEqual(agentRows([AG("weird"), { id: 1, name: "x", state: "ok" }, { id: "x", state: "ok" }, null, AG("ok", { files: "x" })]),
    [R("ok", "check", "ok", null, "disconnect", [])]);
  assert.deepEqual(agentRows([AG("ok", { files: ["a", 2, null] })])[0].files, ["a"]);
  for (const v of [undefined, null, {}, "x"]) assert.deepEqual(agentRows(v), []);
});

test("agentToastKey: збій чи відповідь без state — «не вдалося»; інакше — за натиснутою кнопкою", () => {
  assert.equal(agentToastKey({ state: "ok" }, "connect"), "frAgentConnected");
  assert.equal(agentToastKey({ state: "ok" }, "update"), "frAgentUpdated");
  assert.equal(agentToastKey({ state: "missing" }, "disconnect"), "frAgentDisconnected");
  assert.equal(agentToastKey({ state: "missing", agentError: "changed" }, "connect"), "frAgentFailed");
  assert.equal(agentToastKey({ hook: { state: "ok" } }, "connect"), "frAgentFailed", "старий сервер без state");
  assert.equal(agentToastKey(null, "connect"), "frAgentFailed");
});

test("otherAgentConfig: сервер deai для списку серверів MCP; без шляху чи простору — порожньо", () => {
  assert.deepEqual(JSON.parse(otherAgentConfig("/opt/deai/bin/deai-mcp.py", "studio")),
    { mcpServers: { deai: { command: "python3", args: ["/opt/deai/bin/deai-mcp.py", "--space", "studio"] } } });
  for (const [p, sp] of [["", "s"], [null, "s"], ["/x", ""], ["/x", undefined]]) assert.equal(otherAgentConfig(p, sp), "");
});

test("рядки агентів: усі ключі слів, кнопок і тостів є в обох мовах; слова з файлом і тости з назвою — функції", () => {
  const keys = ["frAgentOk", "frAgentMissing", "frAgentNeedsUpdate", "frAgentShared", "frAgentUnreadable", "frAgentElsewhere",
    "frAgentConnect", "frAgentUpdate", "frAgentDisconnect", "frAgentsFiles", "frAgentsNone", "frAgentOther", "frAgentOtherCopy",
    "frAgentConnected", "frAgentUpdated", "frAgentDisconnected", "frAgentFailed", "frAgentOtherCopied"];
  for (const st of ["ok", "missing", "old", "stale", "shared", "unreadable", "elsewhere"]) {
    for (const r of agentRows([AG(st, { ours: true })])) if (r.word) assert.ok(keys.includes(r.word.key), r.word.key);
  }
  for (const lang of ["uk", "en"]) {
    for (const k of keys) assert.ok(DICT[lang][k] !== undefined, `${lang}: немає ключа ${k}`);
    assert.equal(DICT[lang].frAgentShared(".mcp.json").startsWith(".mcp.json "), true);
    assert.match(DICT[lang].frAgentFailed("Codex"), /Codex/);
    for (const k of Object.keys(DICT[lang])) assert.doesNotMatch(k, /^fr(Claude|Hook)/, `${lang}: ключ рядка 0.33–0.41 лишився: ${k}`);
  }
});

test("shq і runCommand: тека простору з шляху AGENTS.md; пробіли й лапки — у безпечних лапках", () => {
  assert.equal(shq("/Users/a/deai-work/p"), "/Users/a/deai-work/p");
  assert.equal(shq("/Users/a/My Work"), "'/Users/a/My Work'");
  assert.equal(shq("/x/it's"), "'/x/it'\\''s'");
  assert.equal(runCommand("/Users/a/deai-work/p/AGENTS.md"), "cd /Users/a/deai-work/p && claude");
  assert.equal(runCommand("/Users/a/Liga Tools/p/AGENTS.md"), "cd '/Users/a/Liga Tools/p' && claude");
  assert.equal(runCommand(""), "");
  assert.equal(runCommand(null), "");
});

const PUB = (settings, extra = {}) => ({ id: "static-publish", roles: ["publish"], enabled: true, status: "ok", settings, ...extra });
const PW = (set) => ({ key: "password", type: "secret", set });

test("pwLine: лише увімкнений постачальник publish із секретом password; три стани", () => {
  assert.deepEqual(pwLine(PUB([PW(true)])), { state: "set" });
  assert.deepEqual(pwLine(PUB([PW(false)])), { state: "unset" });
  assert.deepEqual(pwLine(PUB([PW(null)])), { state: "unknown" });
  assert.equal(pwLine(PUB([PW(true)], { enabled: false })), null);
  assert.equal(pwLine(PUB([PW(true)], { status: "missing" })), null);
  assert.equal(pwLine(PUB([PW(true)], { roles: ["tokens"] })), null);
  assert.equal(pwLine(PUB([{ key: "password", type: "string" }])), null);
  assert.equal(pwLine(PUB([{ key: "folder", type: "path" }])), null);
  assert.equal(pwLine(null), null);
});

test("pwItem: поле простору publish_password; нема поля — нема пункту", () => {
  assert.deepEqual(pwItem({ id: "p", publish_password: true }), { state: "set" });
  assert.deepEqual(pwItem({ id: "p", publish_password: false }), { state: "unset" });
  assert.deepEqual(pwItem({ id: "p", publish_password: null }), { state: "unknown" });
  assert.equal(pwItem({ id: "p" }), null);
  assert.equal(pwItem(null), null);
  assert.deepEqual(PW_STATE_KEY, { set: "frPwSet", unset: "frPwUnset", unknown: "frPwUnknown" });
});
