// Охоронець стадії A: ні адаптера, ні встановлення, ні `/compact`, ні кільця контексту, ні давнього `reloadToken` у коді режиму агента (спека §8: кільце й `/compact` — стадія C; клієнт знає лише `onStale`).
// Дивиться на `app/*.js`, `app/*.css`, а шаблони встановлення й адаптера — ще й на `app/*.py` та `bin/*.py` (маршрут встановлення міг би прийти з сервера); шаблони `/compact` у `.py` не шукаються: `COMMANDS_ALLOWED` і `SLASH_ALLOWED` законно містять `autocompact`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const APP = new URL("../app/", import.meta.url);
const BIN = new URL("../bin/", import.meta.url);
const list = (dir, label, ...ext) => readdirSync(dir).filter((f) => ext.some((e) => f.endsWith(e))).sort().map((f) => [`${label}/${f}`, readFileSync(new URL(f, dir), "utf8")]);
const WEB = list(APP, "app", ".js", ".css");
const PY = [...list(APP, "app", ".py"), ...list(BIN, "bin", ".py")];
const FORBIDDEN = [   // [шаблон, чому, шукати й у `.py`]
  [/\/compact/, "`/compact` не відправляється (стадія C)", false],
  [/auto-?compact/i, "перемикача автостиснення нема (стадія C)", false],
  [/agc-ring/, "кільця контексту нема (стадія C)", false],
  [/rate[-_ ]?limit[-_ ]?meter/i, "лічильника ліміту нема (стадія C)", false],
  [/skill-?picker/i, "вибору скіла нема (стадія C)", false],
  [/runtime\/install/, "встановлення середовища нема: `claude` ставить дизайнер", true],
  [/rt-install|rt-update/, "кнопок «Встановити» й «Оновити» адаптера нема", true],
  [/claude-agent-acp/, "адаптера нема", true],
  [/reloadToken/, "опція клієнта називається `onStale`", false],
];
const PY_PATTERNS = FORBIDDEN.filter(([, , py]) => py);

test("у коді стадії A немає адаптера, встановлення, `/compact`, кільця контексту, лічильника ліміту, вибору скіла й `reloadToken`; у `.py` — адаптера й встановлення", () => {
  assert.ok(WEB.some(([n]) => n === "app/agent-views.js") && WEB.some(([n]) => n === "app/app.js"), "тест дивиться на правильну теку");
  assert.ok(PY.some(([n]) => n === "app/agent_hub.py") && PY.some(([n]) => n === "bin/deai-permission-mcp.py"), "і на `.py` обох тек");
  for (const [name, src] of WEB) for (const [re, why] of FORBIDDEN) assert.doesNotMatch(src, re, `${name}: ${why}`);
  for (const [name, src] of PY) for (const [re, why] of PY_PATTERNS) assert.doesNotMatch(src, re, `${name}: ${why}`);
});

test("панель і налаштування не мають швидкого режиму (його нема у `claude -p`; спека ще мала його від ACP)", () => {
  const read = (f) => WEB.find(([n]) => n === `app/${f}`)[1];
  const views = ["agent-views.js", "connections-view.js", "agent-mode.js", "agent-chat-model.js"].map(read).join("\n");
  assert.doesNotMatch(views, /\bfast\b|fastMode|fast_mode/i);
});

test("охоронець бачить заборонене: підкинутий рядок `/compact` у тексті ловиться, а в `.py` ловляться лише встановлення й адаптер", () => {
  assert.equal(FORBIDDEN.filter(([re]) => re.test('send("/compact")')).length, 1);
  assert.equal(PY_PATTERNS.filter(([re]) => re.test("_RT_INSTALL = '/api/agent/runtime/install'")).length, 1, "маршрут встановлення в `.py` ловиться");
  assert.equal(PY_PATTERNS.filter(([re]) => re.test("PKG = 'claude-agent-acp'")).length, 1, "назва адаптера в `.py` ловиться");
  assert.equal(PY_PATTERNS.filter(([re]) => re.test("COMMANDS_ALLOWED = ('compact', 'autocompact')  # /compact")).length, 0, "`autocompact` у `.py` — законний, його шаблони `.py` не шукають");
});
