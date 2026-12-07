/** Проводка діалогів після оновлення в `app/app.js` (його Node не імпортує): черга, ключі, правило «ніколи поверх іншого діалогу». */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let d = 0;
  for (let i = open; i < src.length; i += 1) { if (src[i] === "{") d += 1; else if (src[i] === "}") { d -= 1; if (d === 0) return src.slice(open, i + 1); } }
  throw new Error(name);
};

test("offersTick: «Що нового» раніше за «Підключити»; не поверх діалогу/палітри; повтор раз на 1,5 с", () => {
  const b = fn("offersTick");
  assert.ok(b.indexOf("offerSt.wnPlan") < b.indexOf("openAgentsOffer"), "спершу «Що нового»");
  assert.match(b, /offerSt\.open \|\| shellModalOpen\(\)/);
  assert.match(b, /setTimeout\(offersTick, 1500\)/);
});
test("«Що нового»: ключі, ⌘K не пише seen; пункт палітри — лише з записом", () => {
  assert.match(fn("offersCheckWhatsNew"), /lsSet\(SEEN_VER_KEY, plan\.nextSeenVer\)/);
  assert.match(fn("openWhatsNew"), /if \(mark\) lsSet\(SEEN_WN_KEY, cur\)/);
  assert.match(src, /whatsnew: \(\) => \{[^\n]*openWhatsNew\(\[[^\n]*, false\)/);
  assert.match(src, /whatsNew: !!whatsNewFor\(updateInfo\?\.current\)/);
});
test("«Підключити»: закриття будь-яким способом пише версію; не через agentsSt; hookSt.agents", () => {
  const b = fn("openAgentsOffer");
  assert.match(b, /finally \{[\s\S]*lsSet\(agentsOfferKey\(sid\), cur\)/);
  assert.doesNotMatch(b, /agentsSt|paintHome/);
  assert.match(b, /\/api\/agents-md', \{ space: sid, agent: id, connect:/);
  assert.match(src, /hookSt\.agents = Array\.isArray\(r\?\.agents\)/);
  assert.match(fn("agentsOfferNow"), /offerSt\.wnChecked/, "«Підключити» чекає перевірки «Що нового»");
});

test("«Підключити»: перемальовка зберігає первинну «Не зараз» (askForm вішає її один раз), під час запиту клік гаситься; hookSt — лише для активного простору", () => {
  const b = fn("openAgentsOffer");
  assert.match(b, /const cancel0 = form\.querySelector\('\[data-a="cancel"\]'\)/);
  assert.match(b, /fresh\.replaceWith\(cancel0\)/);
  assert.match(b, /st\.busy && ev\.target\.closest\('\[data-a="cancel"\]'\)\) \{ ev\.stopPropagation\(\)/);
  assert.match(b, /if \(spaceNow\(\)\?\.id === sid\) adoptHookState\(sid, data\)/);
});
