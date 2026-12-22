// Проводка «Контексту» в `app.js` (D1). Сам `app.js` у вузлі не запускається, тож це вихідний текст; поведінку стережуть
// `tests/context-settings.test.mjs` і жива сюїта `tests/live/space-context.test.mjs`.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

test("app.js: контролер створено з охоронцем показу; кліки, набір, клавіші, втрата фокуса й читання — до нього", () => {
  assert.match(SRC, /import \{ createContext \} from '\.\/context-settings\.js';/);
  assert.match(SRC, /shown: \(\) => connOpen\(\) && connSec === 'ctx',/);
  assert.match(SRC, /case 'ctx': ctxSt\.act\(v, b\.dataset\.id\); break;/);
  assert.match(SRC, /if \(homePage === 'conn' && ctxSt\.input\(ev\.target\)\) return;/);
  assert.match(SRC, /if \(ctxSt\.key\(ev\)\) \{ ev\.preventDefault\(\); ev\.stopPropagation\(\); return; \}/);
  assert.match(SRC, /if \(ev\.target\.id === 'ctx-notes' && !homeRepainting\) ctxSt\.flush\(\);/);
  assert.match(SRC, /\n {2}ctxSt\.load\(\);/);
  assert.match(SRC, /context: ctxSt\.view\(\)\.space === connState\.spaceId \? ctxSt\.view\(\) : undefined,/);
  assert.match(SRC, /const ctxCaret = key\?\.startsWith\('#ctx-'\)/);
  assert.match(SRC, /place: \(menu, anchor\) => placeEl\(menu, anchor, \{ side: 'above' \}\),/);
  assert.match(SRC, /openSec: \(sec\) => \{ setConnSec\(sec\); paintHome\(\); if \(sec === 'agents'\) loadAgents\(\); \},/);
  assert.match(SRC, /\n {2}agbAttach\(\);\n {2}ctxSt\.attach\(\);\n\}/);
  assert.match(SRC, /const putCtx = ctxSt\.hold\(\);[\s\S]{0,900}el\.innerHTML = [\s\S]{0,300}\n {4}putCtx\(\);/, 'поле інструкцій переживає перемальовку сторінки');
});
