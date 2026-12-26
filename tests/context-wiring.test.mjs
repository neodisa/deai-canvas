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
  assert.match(SRC, /\n {4}if \(!putCtx\.into\(el, markup\)\) el\.innerHTML = markup;\n/, 'нова розмітка стає довкола поля, не виймаючи його');
  assert.match(SRC, /const putCtx = ctxSt\.hold\(\);[\s\S]{0,900}el\.innerHTML =[\s\S]{0,300}\n {4}putCtx\(\);/, 'поле інструкцій переживає перемальовку сторінки');
});

/* `keepFocus` — справжній текст з `app.js`, з підставними `document` і станом набору. */
const keepFocus = (() => {
  const body = /\nfunction keepFocus\(root, redo\) \{\n[\s\S]*?\n\}\n/.exec(SRC)[0];
  return (env) => new Function("document", "focusKey", "CSS", "env", `let homeRepainting = false;
    const homeComposing = env.homeComposing === true, ctxComposing = env.ctxComposing === true;
    ${body} return keepFocus;`)(env.document, env.focusKey, { escape: String }, env);
})();

function caretCase({ key = "#ctx-q", fresh = [0, 0], composing = false } = {}) {
  const calls = [];
  const node = (at) => ({ selectionStart: at[0], selectionEnd: at[1], dataset: {}, focus() {}, setSelectionRange: (a, b) => calls.push([a, b]) });
  const old = node([2, 3]);
  const next = node(fresh);
  let drawn = false;
  const root = { contains: () => true, querySelectorAll: () => [drawn ? next : old] };
  keepFocus({ document: { activeElement: old }, focusKey: () => key, ctxComposing: composing })(root, () => { drawn = true; });
  return calls;
}

test("каретка поля «Контексту» вертається, лише коли зсунулась, і ніколи посеред набору через метод уведення", () => {
  assert.deepEqual(caretCase(), [[2, 3]]);
  assert.deepEqual(caretCase({ fresh: [2, 3] }), []);
  assert.deepEqual(caretCase({ composing: true }), []);
  assert.deepEqual(caretCase({ key: '[data-th="ctx"]' }), []);
  assert.match(SRC, /addEventListener\('compositionstart', \(ev\) => \{ if \(ev\.target\.id\?\.startsWith\('ctx-'\)\) ctxComposing = true; \}\);/);
  assert.match(SRC, /addEventListener\('compositionend', \(ev\) => \{ if \(ev\.target\.id\?\.startsWith\('ctx-'\)\) ctxComposing = false; \}\);/);
});

test("голова розділу має «Знайти контекст» поруч з оцінкою", () => {
  const src = readFileSync(new URL("../app/connections-view.js", import.meta.url), "utf8");
  assert.match(src, /contextHeadHTML\(v\.context \?\? \{\}\) \+ contextFindHTML\(v\.context \?\? \{\}\)/);
});

test("«Контекст» дістає виділене на сторінці: по ньому клік по рядку відрізняє виділення", () => {
  assert.match(readFileSync(new URL("../app/app.js", import.meta.url), "utf8"), /selection: \(\) => getSelection\(\),/);
});
