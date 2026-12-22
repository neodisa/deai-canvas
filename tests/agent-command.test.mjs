/* Слеш-команда у вебі (B3b): кнопка відправки, рядок черги, роздільник стиснення, «Стискаю розмову», торець острівця. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";
import { EVENT_TYPES } from "../app/agent-client.js";
import { applyEvent, newChat } from "../app/agent-chat-model.js";
import { chatHTML, composerParts, queueRowHTML } from "../app/agent-views.js";
import { islandSendModel } from "../app/island-agent.js";
import { HINT_KEYS, isCommandText } from "../app/slash-menu.js";

const CMDS = [{ name: "context" }, { name: "compact" }];
const parts = (o) => composerParts({ pins: [{ id: "a", n: 1, text: "x" }, { id: "b", n: 2, text: "y" }], ready: true, ...o });
const feed = (...evs) => evs.reduce((c, ev) => applyEvent(c, ev), newChat());

test("команда — лише з початку поля й лише з переліку сервера", () => {
  for (const s of ["/compact", "  /compact keep  ", "/context\nx"]) assert.equal(isCommandText(s, CMDS), true, s);
  for (const s of ["", "/co", "/compactx", "say /compact", "/review"]) assert.equal(isCommandText(s, CMDS), false, s);
  assert.equal(isCommandText("/compact", null), false);
  assert.deepEqual(Object.keys(HINT_KEYS).sort(), ["shrink", "usage"]);
});

for (const lang of ["uk", "en"]) test(`${lang}: на команді кнопка без числа пачки, з поясненням; чіпи пачки лишаються`, () => {
  setLang(lang);
  const p = parts({ command: true, text: "/x" });
  assert.match(p.right, new RegExp(`aria-label="${t("agmSendCommand")}"`));
  assert.doesNotMatch(p.right, /ds-btn__label/);
  assert.match(p.chipsHTML, /data-pin="a"/);
  assert.match(parts({ command: false }).right, /<span class="ds-btn__label">2<\/span>/);
});

test("черга з командою показує саму команду: пінів у неї нема", () => {
  setLang("uk");
  const h = queueRowHTML({ state: "queued", reason: "slot", command: "compact", text: "/x keep <b>" }, []);
  assert.match(h, /agc-q-row__t">\/x keep &lt;b&gt;</);
  assert.doesNotMatch(queueRowHTML({ state: "queued", reason: "slot", text: "plain" }, []), /agc-q-row/);
});

test("подія межі доходить до чату й малюється роздільником; `user` команди стиснення міняє «Працює…» на «Стискаю розмову»", () => {
  assert.ok(EVENT_TYPES.includes("compacted"));
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const h = chatHTML(feed({ type: "user", text: "go" }, { type: "compacted", trigger: "auto" }));
    assert.match(h, new RegExp(`class="agc-sep" role="separator" aria-label="${t("agmCompacted")}"`));
    const run = chatHTML(feed({ type: "user", text: "/x", command: "shrink" }, { type: "turn", phase: "start", id: "t1" }));
    assert.ok(run.includes(t("agmCompacting")) && !run.includes(t("agmWorking")));
    const other = chatHTML(feed({ type: "user", text: "/x", command: "usage" }, { type: "turn", phase: "start", id: "t1" }));
    assert.ok(other.includes(t("agmWorking")) && !other.includes(t("agmCompacting")));
  }
});

test("торець: пачка за командою в черзі — «наступна», а не «долити»", () => {
  const base = { where: "s", inside: true, ready: true, pending: 2, draft: "", t };
  setLang("uk");
  assert.equal(islandSendModel({ ...base, queued: { state: "queued" } }).label, t("islSendMergeLabel", 2));
  assert.equal(islandSendModel({ ...base, queued: { state: "queued", command: "compact" } }).label, t("islSendNextLabel", 2));
});

test("контролер: кнопка перемальовується, коли поле стає командою; зняту команду не кладе перед набраним", () => {
  const src = readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8");
  assert.match(src, /if \(st\.sendError \|\| was !== commandNow\(\)\) \{ st\.sendError = null; changed\(\["composer"\]\); \}/);
  assert.match(src, /canIsland, command: commandNow\(\),/);
  assert.match(src, /&& !\(back\.command && st\.text\.trim\(\)\)/);
});
