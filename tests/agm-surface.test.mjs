/* Поверхня контролера «Агент» (B3a): кожен метод, який `app.js` викликає на `agm.`, справді є в об'єкті контролера. Тести проводки читають лише текст `app.js` і не спіймали б виклику неіснуючого методу
   (виклик неіснуючого методу в браузері — TypeError на першому малюванні, і жоден тест із фейками цього не бачив). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const MODE = readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8");
const body = MODE.slice(MODE.indexOf("const controller = {"));
const names = new Set([...body.matchAll(/^ {4}(?:async )?([A-Za-z_]\w*)\s*(?:\(|:|,)/gm)].map((m) => m[1]));

test("кожен `agm.<метод>(…)` з app.js є в контролері; кожен `agm.<поле>` без дужок — поле контролера або його `state`", () => {
  const calls = new Set([...APP.matchAll(/\bagm\??\.([A-Za-z_]\w*)\(/g)].map((m) => m[1]));
  assert.ok(calls.size >= 8, `знайдено лише ${calls.size} викликів: регексп перестав їх бачити`);
  const missing = [...calls].filter((c) => !names.has(c));
  assert.deepEqual(missing, [], `app.js викликає на agm: ${missing.join(", ")}, а контролер їх не має`);
  assert.ok(names.has("state") && names.has("way") && names.has("canCompose"), "регексп бачить контролер");
});
test("`agm.state.<поле>` — поле стану контролера", () => {
  const stateKeys = new Set([...(/runtime: null, way: "outside"[\s\S]*?\n  \};/.exec(MODE)?.[0] ?? "").matchAll(/\b([A-Za-z_]\w*):/g)].map((m) => m[1]));
  stateKeys.add("loaded"); stateKeys.add("chatId"); stateKeys.add("chat"); stateKeys.add("batch");
  const used = new Set([...APP.matchAll(/\bagm\??\.state\??\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  const missing = [...used].filter((u) => !stateKeys.has(u));
  assert.deepEqual(missing, [], missing.join(", "));
});
