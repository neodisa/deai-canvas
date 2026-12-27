// «Режим агента» у налаштуваннях (A4): розділ у групі простору поруч з AGENTS.md; рядок середовища — ТА САМА картка, що в панелі (`runtimeRowHTML`), в оболонці `.set-row`; кнопки `data-agm-act`; частини розділу.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { connPageHTML } from "../app/connections-view.js";
import { AGENT_SECTION_PARTS, LOGIN_CMD, agentSectionHTML, runtimeRowHTML, settingsAgentHTML } from "../app/agent-views.js";
import { SECTIONS, navItems, readSec } from "../app/settings-model.js";

const EVIL = '<img src=x onerror=alert(1)>"\'';
const SP = { id: "studio", name: "Studio", path: "/u/work/studio", capabilities: { publish: null, comments: null, tokens: null } };
const view = (o = {}) => ({ space: SP, list: [], failed: null, busy: new Map(), sec: "agent", ...o });
// знімок A1 `Runtime.snapshot()` (+ A2 `busy`): {state, ready, claude:{found,path,version,tested}, auth:{state,method}, reason?, seam?}
const SNAP = (state, extra = {}) => ({
  state, ready: state === "ready", claude: { found: state !== "no-claude", path: "/x/claude", version: "2.1.0", tested: "2.1.0" },
  auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null }, ...extra,
});
const acts = (h) => [...h.matchAll(/data-agm-act="([\w-]+)"/g)].map((m) => m[1]);

test.beforeEach(() => setLang("uk"));

test("розділ «Режим агента» — у групі ПРОСТОРУ відразу після AGENTS.md; читається зі сховища", () => {
  assert.ok(SECTIONS.includes("agent"));
  assert.equal(readSec("agent"), "agent");
  const it = navItems();
  assert.deepEqual(it.map((x) => x.id).slice(2, 5), ["agents", "agent", "ctx"]);
  assert.deepEqual(it.find((x) => x.id === "agent"), { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" });
  for (const lang of ["uk", "en"]) assert.equal(typeof DICT[lang].setSecAgent, "string", lang);
});

test("рядок середовища — та сама картка, що в панелі: кожен стан A1 має свою дію, розмітка збігається з `runtimeRowHTML`", () => {
  const want = { ready: ["rt-recheck"], "no-claude": ["rt-recheck"], error: ["rt-recheck"], "not-logged-in": ["rt-copy", "rt-recheck"] };
  for (const [state, a] of Object.entries(want)) {
    const h = settingsAgentHTML(SNAP(state));
    assert.match(h, /class="set-row" data-state="/);
    assert.ok(h.includes(`data-state="${state}"`), state);
    assert.ok(h.includes(runtimeRowHTML(SNAP(state))), `${state}: розмітка — та сама, що в панелі`);
    assert.deepEqual(acts(h), a, state);
  }
  const win = settingsAgentHTML(SNAP("error", { reason: "platform" }));
  assert.deepEqual(acts(win), [], "на цій системі перевіряти знову нічого");
  assert.ok(win.includes(DICT.uk.agmRtPlatform));
  assert.ok(settingsAgentHTML(SNAP("no-claude")).includes(DICT.uk.agmRtNoClaude));
});

test("попередження про версію `claude`: тихий рядок під карткою (без кнопок, стан не змінюється), лише для `newer`/`older` і лише коли все готово; без `warning` рядка нема; версії екрановані", () => {
  const ver = (v) => ({ claude: { found: true, path: "/x/claude", version: v, tested: "2.1.0" } });
  for (const [warning, key] of [["newer", "agmRtWarnNewer"], ["older", "agmRtWarnOlder"]]) {
    for (const lang of ["uk", "en"]) {
      setLang(lang);
      const h = settingsAgentHTML(SNAP("ready", { warning, ...ver("2.9.0") }));
      assert.ok(h.includes(DICT[lang][key]("2.9.0", "2.1.0")), `${warning} ${lang}: текст із версіями`);
      assert.match(h, /<div class="agc-rt__warn" role="note">/);
      assert.match(h, /data-state="ready"/, "попередження не міняє стан");
      assert.deepEqual(acts(h), ["rt-recheck"], "і не додає кнопок");
    }
  }
  setLang("uk");
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready")), /agc-rt__warn/, "без `warning` рядка нема");
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { warning: "bogus" })), /agc-rt__warn/, "чужого значення не показуємо");
  assert.doesNotMatch(settingsAgentHTML(SNAP("no-claude", { warning: "newer" })), /agc-rt__warn/, "лише коли все готово");
  const evil = settingsAgentHTML(SNAP("ready", { warning: "newer", ...ver(EVIL) }));
  assert.ok(!evil.includes("<img"), "версія зі знімка екранується");
  assert.ok(settingsAgentHTML(SNAP("ready", { warning: "newer", claude: { found: true, path: "/x" } })).includes("agc-rt__warn"), "без версій у знімку — текст без чисел");
});

test("ні вузла, ні адаптера, ні встановлення: давні стани читаються «невідомо», кнопки встановлення чи оновлення нема", () => {
  for (const state of ["no-node", "old-node", "not-installed", "needs-update", "installing"]) {
    const h = settingsAgentHTML({ ...SNAP("ready"), state, adapter: { state, version: "0.1", error: "no-pin" } });
    assert.match(h, /class="set-row" data-state="unknown"/, state);
    assert.ok(h.includes(DICT.uk.agmRtUnknown), state);
    assert.doesNotMatch(h, /rt-install|data-th="rt"|adapter|Node\.js|npm|Встановити|Оновити/i, state);
    assert.deepEqual(acts(h), ["rt-recheck"], state);
  }
});

test("вхід невідомий (`auth.state: unknown`) — «не перевірено», а НЕ «не увійшли», без кнопки копіювання; вхід є — «ви ввійшли»", () => {
  const unknown = settingsAgentHTML(SNAP("ready", { auth: { state: "unknown", method: null } }));
  assert.ok(unknown.includes(DICT.uk.agmRtAuthUnknown) && /не перевірено/.test(unknown));
  assert.ok(!unknown.includes(DICT.uk.agmRtNotLoggedIn) && !unknown.includes(LOGIN_CMD));
  assert.deepEqual(acts(unknown), ["rt-recheck"]);
  assert.ok(settingsAgentHTML(SNAP("ready")).includes(DICT.uk.agmRtLoggedIn));
});

test("не залогінений: команда входу видна й має кнопку «Скопіювати команду»; решта станів її не мають", () => {
  const h = settingsAgentHTML(SNAP("not-logged-in"));
  assert.ok(h.includes(LOGIN_CMD) && h.includes(DICT.uk.agmRtLoginHow));
  assert.match(h, /data-agm-act="rt-copy"[^>]*>[^]*Скопіювати команду|Скопіювати команду[^]*data-agm-act="rt-copy"/);
  for (const s of ["ready", "no-claude", "error"]) assert.doesNotMatch(settingsAgentHTML(SNAP(s)), /rt-copy|claude auth login/, s);
});

test("рядок зайнятості: лише коли ходи йдуть (`busy` > 0)", () => {
  assert.ok(settingsAgentHTML(SNAP("ready", { busy: 2 })).includes(DICT.uk.agmRtBusy(2)));
  for (const busy of [0, undefined, null, -1, "x"]) assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { busy })), /agc-rt__busy/, String(busy));
});

test("англійська: тексти й кнопки з англійського словника", () => {
  setLang("en");
  const h = settingsAgentHTML(SNAP("not-logged-in"));
  assert.ok(h.includes(DICT.en.agmRtNotLoggedIn) && h.includes(DICT.en.agmRtCopyCmd) && h.includes(DICT.en.agmRtRecheck));
});

test("стан від сервера — дані: імена з прототипу й розмітка у версії не валять рядок і не друкують себе", () => {
  for (const state of ["constructor", "__proto__", "toString", "weird", 3, null, EVIL]) {
    const h = settingsAgentHTML({ state, claude: { version: "1" }, auth: { state: "logged-in" } });
    assert.match(h, /class="set-row" data-state="unknown"/, String(state));
    assert.doesNotMatch(h, /<img/i, String(state));
    assert.deepEqual(acts(h), ["rt-recheck"], String(state));
  }
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { claude: { found: true, version: EVIL } })), /<img/i, "версія `claude` екранується");
  assert.doesNotThrow(() => settingsAgentHTML({ state: "ready", auth: 5, claude: "x" }));
});

test("ще не прочитано — рядок «Перевіряю…» без кнопок; читання не вдалось — картка «невідомо» з «Перевірити знову»", () => {
  const loading = settingsAgentHTML(null);
  assert.match(loading, /data-state="loading"/);
  assert.ok(loading.includes(DICT.uk.agmRtChecking));
  assert.deepEqual(acts(loading), []);
  const failed = settingsAgentHTML(null, { failed: true });
  assert.match(failed, /data-state="failed"/);
  assert.ok(failed.includes(DICT.uk.agmRtUnknown));
  assert.deepEqual(acts(failed), ["rt-recheck"]);
  assert.equal(settingsAgentHTML(undefined, { failed: false }).includes('data-state="loading"'), true);
});

test("розділ — список частин: перша частина — рядок середовища, наступні плани дописують свої нижче", () => {
  assert.equal(typeof AGENT_SECTION_PARTS[0], "function");
  assert.match(agentSectionHTML({ runtime: SNAP("ready") }), /data-state="ready"/);
  AGENT_SECTION_PARTS.push(() => '<div id="later-part"></div>');
  try {
    const h = agentSectionHTML({ runtime: SNAP("ready") });
    assert.ok(h.indexOf('data-state="ready"') < h.indexOf('id="later-part"'), "додана частина стоїть НИЖЧЕ рядка середовища");
  } finally { AGENT_SECTION_PARTS.pop(); }
  assert.doesNotMatch(agentSectionHTML({ runtime: null }), /later-part/);
});

test("сторінка налаштувань: навігація, заголовок, картка середовища; кнопки середовища лише в цьому розділі", () => {
  const h = connPageHTML(view({ runtime: SNAP("ready") }));
  assert.match(h, /<h1 class="th-h" id="cn-title">Режим агента<\/h1>/);
  assert.match(h, /class="set-row" data-state="ready"/);
  assert.match(h, /data-th="csec" data-v="agent" aria-current="page"/);
  assert.ok(h.indexOf('data-v="agents"') < h.indexOf('data-v="agent"') && h.indexOf('data-v="agent"') < h.indexOf("Застосунок</h6>"), "кнопка стоїть у групі простору після AGENTS.md");
  assert.doesNotMatch(connPageHTML(view({ sec: "app", general: {} })), /data-agm-act/);
  assert.match(connPageHTML(view({ runtime: null })), /data-state="loading"/, "перший малюнок до відповіді — не порожній");
  assert.match(connPageHTML(view({ runtime: null, runtimeFailed: true })), /data-state="failed"/);
});

test("розділ не пропонує ні моделі, ні глибини, ні режиму за замовчуванням, ні швидкого режиму: їх ставить композер, а `config` потребує чату", () => {
  for (const runtime of [SNAP("ready"), SNAP("not-logged-in"), null]) {
    const h = connPageHTML(view({ runtime }));
    assert.doesNotMatch(h, /data-agm-menu|data-agm="|Opus|Sonnet|Haiku|Fable|\bfast\b/i);
  }
});
