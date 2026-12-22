// Охоронець стадії A: ні адаптера, ні встановлення, ні `/compact`, ні кільця контексту, ні давнього `reloadToken` у коді режиму агента (спека §8: кільце й `/compact` — стадія C; клієнт знає лише `onStale`).
// Дивиться на ВЕСЬ код застосунку: `app/**` (`.js`, `.mjs`, `.css`, `.html`, `.py`, з підтеками; пропускає лише `app/vendor` — чужий код — і `app/fonts` — шрифти), `bin/*.py` і `package.json` з `package-lock.json` (адаптер міг би прийти як залежність).
// Шаблони `/compact`, встановлення й адаптера шукаються й у `.py`; автостиснення — лише в веб-коді: `COMMANDS_ALLOWED` і `SLASH_ALLOWED` рантайму законно містять `autocompact`. Кожен шаблон має свій позитивний зразок: охоронець, що нічого не ловить, нічого не вартий.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const APP = new URL("../app/", import.meta.url);
const BIN = new URL("../bin/", import.meta.url);
const ROOT = new URL("../", import.meta.url);
const SKIP_DIRS = new Set(["vendor", "fonts"]);   // `app/vendor` — чужий код, `app/fonts` — шрифти: не код режиму агента
/** Усі файли з потрібними розширеннями під текою, з підтеками (крім `SKIP_DIRS`): `[мітка, текст]`, відсортовано. */
function walk(dir, label, exts) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) out.push(...walk(new URL(`${e.name}/`, dir), `${label}/${e.name}`, exts)); }
    else if (exts.some((x) => e.name.endsWith(x))) out.push([`${label}/${e.name}`, readFileSync(new URL(e.name, dir), "utf8")]);
  }
  return out;
}
const WEB = walk(APP, "app", [".js", ".mjs", ".css", ".html"]);
const PY = [...walk(APP, "app", [".py"]), ...walk(BIN, "bin", [".py"])];
const PKG = ["package.json", "package-lock.json"].map((f) => [f, readFileSync(new URL(f, ROOT), "utf8")]);
const SCOPES = { web: [WEB], code: [WEB, PY], all: [WEB, PY, PKG] };   // де шукати шаблон
const FORBIDDEN = [   // [шаблон, чому, де, позитивний зразок]
  [/\/compact/, "`/compact` не відправляється (стадія C)", "code", 'send("/compact")'],
  [/auto[-_ ]?compact/i, "перемикача автостиснення нема (стадія C)", "web", "const autoCompact = true;"],
  [/agc-ring/, "кільця контексту нема (стадія C)", "web", '<div class="agc-ring">'],
  [/rate[-_ ]?limit[-_ ]?meter/i, "лічильника ліміту нема (стадія C)", "web", "const rate_limit_meter = 1;"],
  [/skill[-_ ]?picker/i, "вибору скіла нема (стадія C)", "web", "const skill_picker = 1;"],
  [/runtime\/install/, "встановлення середовища нема: `claude` ставить дизайнер", "code", "_RT = '/api/agent/runtime/install'"],
  [/\brt[-_]?(install|update)\b/i, "кнопок «Встановити» й «Оновити» адаптера нема", "code", 'data-agm-act="rt_update"'],
  [/claude-(code|agent)-acp/, "адаптера нема", "all", '"@zed-industries/claude-code-acp": "^1"'],
  [/reload[-_ ]?token/i, "опція клієнта називається `onStale`", "web", "createClient({ reload_token: 1 })"],
];
const FAST = /\bfast\b|fastMode|fast_mode/i;

test("у коді стадії A немає адаптера, встановлення, `/compact`, кільця контексту, лічильника ліміту, вибору скіла й `reloadToken` (усюди, де цей шаблон має сенс)", () => {
  const names = (list) => list.map(([n]) => n);
  assert.ok(names(WEB).includes("app/agent-views.js") && names(WEB).includes("app/app.js"), "тест дивиться на правильну теку");
  assert.ok(names(PY).includes("app/agent_hub.py") && names(PY).includes("bin/deai-permission-mcp.py"), "і на `.py` обох тек");
  assert.ok(names(WEB).some((n) => /^app\/[^/]+\/[^/]+\.(js|mjs|css|html)$/.test(n)), "підтеки `app/` теж скануються");
  assert.ok(names(WEB).some((n) => n.endsWith(".html")), "і `.html`");
  assert.ok(!names(WEB).some((n) => n.startsWith("app/vendor/") || n.startsWith("app/fonts/")), "чужий код і шрифти пропущено");
  assert.deepEqual(names(PKG), ["package.json", "package-lock.json"]);
  for (const [re, why, where] of FORBIDDEN) for (const list of SCOPES[where]) for (const [name, src] of list) assert.doesNotMatch(src, re, `${name}: ${why}`);
});

test("кожен шаблон охоронця має позитивний зразок і ловить його", () => {
  for (const [re, why, , sample] of FORBIDDEN) assert.match(sample, re, why);
});

test("панель, налаштування й `app/agent_*.py` не мають швидкого режиму (його нема у `claude -p`; спека ще мала його від ACP)", () => {
  const read = (f) => WEB.find(([n]) => n === `app/${f}`)[1];
  const views = ["agent-views.js", "connections-view.js", "agent-mode.js", "agent-chat-model.js"].map(read).join("\n");
  assert.doesNotMatch(views, FAST);
  const agentPy = PY.filter(([n]) => /^app\/agent_[^/]*\.py$/.test(n));
  assert.ok(agentPy.length >= 5, "агентні `.py` знайдено");
  for (const [name, src] of agentPy) assert.doesNotMatch(src, FAST, name);
  for (const sample of ["fast", "const fastMode = 1", "fast_mode = True"]) assert.match(sample, FAST, sample);
});

test("`autocompact` у `.py` законний: його шаблон шукається лише в веб-коді, а `/compact` — і в `.py`", () => {
  const legit = "COMMANDS_ALLOWED = ('compact', 'autocompact')";
  for (const [re, , where] of FORBIDDEN) if (SCOPES[where].includes(PY)) assert.doesNotMatch(legit, re, `у \`.py\` законний рядок не ловиться: ${re}`);
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test("autocompact") && where === "web"), "шаблон автостиснення — лише веб");
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test('send("/compact")') && SCOPES[where].includes(PY)), "`/compact` у `.py` ловиться");
});
