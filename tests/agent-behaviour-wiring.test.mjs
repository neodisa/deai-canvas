// Проводка «Хуків» і «Скілів» у `app.js` (A5, спека A3a): читання при вході, ручки сегмента після перемальовки, дія кнопок, пошук лише списку, запис і читання з охоронцем
// черговості. Сам `app.js` у вузлі не запускається, тож це вихідний текст; поведінку стереже жива сюїта `tests/live/agent-behaviour.test.mjs`.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

test("проводка в app.js: читання при вході, ручки сегмента після перемальовки, дія кнопок, пошук лише списку, запис з seq-охороною", () => {
  assert.match(SRC, /case 'ag': agentsAction\(v, b\); break;\n {6}case 'agb': agbAction\(v, b\); break;/);
  assert.match(SRC, /restoreSpName\(spn\);\n  refocusMore\(menuFor\);\n  agbAttach\(\);/);
  assert.match(SRC, /\n {2}if \(connSec === 'agent'\) agmRtLoad\(true\);\n {2}agbLoad\(\);   \/\/ «Хуки» і «Скіли» цього простору[^\n]*\n/);
  assert.match(SRC, /case 'csec':[^\n]*if \(connSec === 'agent'\) \{ agmRtLoad\(true\); agbLoad\(\); \}/);
  assert.match(SRC, /if \(ev\.target\.id === 'agb-q'\) \{ agbSearch\(ev\.target\.value, ev\.isComposing\); return; \}/);
  assert.match(SRC, /el\.addEventListener\('compositionend', \(ev\) => \{ if \(ev\.target\.id === 'agb-q'\) agbSearch\(ev\.target\.value, false\); \}\);/);
  assert.match(SRC, /behaviour: agbView\(\),/, "сторінка налаштувань малює те, що дає `agbView` (вибір лише свого простору)");
  const save = SRC.slice(SRC.indexOf("function agbChange"), SRC.indexOf("const agbSetHooks"));
  assert.match(save, /agb\.want = \{ \.\.\.agb\.want, \.\.\.patch \};/, "клік міняє бажану зміну одразу, без добудови з того, що вкладка колись прочитала");
  assert.doesNotMatch(save, /agb\.data\.hooks, skills: agb\.data\.skills/, "бажана зміна не несе поля, яких не клікали");
  assert.match(save, /if \(agb\.busy \|\| !sid \|\| !agb\.want\) return;/);
  assert.match(save, /machinePost\('behaviour', \{ space: sid, \.\.\.sent \}\)/, "запис несе лише те, що клікнули");
  assert.match(save, /if \(r && agb\.want !== sent\) \{ agbFlush\(\); return; \}/, "новіший бажаний стан іде, щойно прийде відповідь («останній виграє»)");
  assert.doesNotMatch(save, /seq !== agb\.seq|\+\+agb\.seq/, "відповідь запису застосовується незалежно від читань, що летять");
  assert.match(save, /else \{ if \(code !== 'not-found'\) toast\(errorText\(code\)\); agbPaint\(\); \}/, "відмова — короткий тост (видалений простір його не дає) і одразу назад до того, що знає сервер");
  assert.match(save, /const sid = agb\.space, epoch = agb\.epoch;/, "запис запам'ятовує епоху простору");
  assert.match(save, /if \(epoch !== agb\.epoch\) return;[^\n]*\n {2}agb\.busy = false;/, "`busy` знімає лише запис поточної епохи");
  assert.match(save, /agbLoad\(!r\);/, "після відповіді й після відмови — перечитати (відмова ще й перемальовує з того, що знає сервер)");
  const load = SRC.slice(SRC.indexOf("async function agbLoad"), SRC.indexOf("/** Клік по сегменту"));
  assert.match(load, /if \(!sid \|\| connSec !== 'agent'\) return;/);
  assert.match(load, /if \(seq !== agb\.seq \|\| agb\.space !== sid\) return;/);
  assert.match(load, /if \(force \|\| behaviourSig\(agbView\(\)\) !== before\) agbPaint\(\);/, "перемальовка лише на зміну (чи примусово після відмови запису)");
  assert.match(load, /agb\.data === null && !agb\.failed/, "збій при вже наявній відповіді лишає її");
  assert.match(load, /if \(agb\.space !== sid\) \{ Object\.assign\(agb, \{ space: sid, data: null, failed: false, q: '', busy: false, want: null \}\); agb\.seq \+= 1; agb\.epoch \+= 1; agbPaint\(\); \}/, "інший простір — спершу «Читаю…», не чужий вибір");
  const search = SRC.slice(SRC.indexOf("function agbSearch"), SRC.indexOf("function agbAction"));
  assert.doesNotMatch(search, /paintHome|agbPaint/, "пошук не перемальовує сторінку");
  assert.match(search, /const live = homeNode\(\)\?\.querySelector\('#agb-live'\);/, "пошук пише результат у сталу область");
  assert.match(search, /if \(live\) live\.textContent = agb\.data && agb\.q\.trim\(\) && !box\?\.querySelector\('\[data-agb-skill\]'\) \? t\('filterNone'\) : '';/, "порожній список — «Нічого не знайдено», інакше область чиститься");
});

test("перемальовка частин не губить стан сторінки: фокус вертається на той самий прапорець (по імені), сторінка не гортається, поле пошуку тримає фокус і каретку", () => {
  const paint = SRC.slice(SRC.indexOf("function agbPaint"), SRC.indexOf("/** Одне читання"));
  assert.doesNotMatch(paint, /paintHome|scrollTop|scrollIntoView|scrollTo\(/, "міняються лише вузли двох частин, сторінка не перемальовується й не гортається");
  assert.match(paint, /old\.replaceWith\(box\.firstElementChild\)/);
  assert.match(paint, /const skill = a\?\.closest\?\.\('\[data-agb-skill\]'\)\?\.dataset\.agbSkill \?\? null;/, "перед перемальовкою запам'ятовується, який прапорець у фокусі");
  assert.match(paint, /if \(skill\) agbNode\('skills'\)\?\.querySelector\(`\[data-agb-skill="\$\{CSS\.escape\(skill\)\}"\]`\)\?\.focus\(\{ preventScroll: true \}\);/, "після нового впорядкування фокус на тому ж імені, без прокрутки");
  assert.match(paint, /const caret = a\?\.id === 'agb-q' \? \[a\.selectionStart, a\.selectionEnd\] : null;/);
  assert.match(paint, /q\?\.focus\(\{ preventScroll: true \}\); try \{ q\?\.setSelectionRange\(caret\[0\], caret\[1\]\); \}/, "поле пошуку: фокус і каретка вертаються");
  const flush = SRC.slice(SRC.indexOf("async function agbFlush"), SRC.indexOf("const agbSetHooks"));
  assert.match(flush, /if \(behaviourSig\(agbView\(\)\) !== before\) agbPaint\(\);/, "відповідь запису, що змінила порядок, перемальовує частини (і лише їх)");
});

test("перемальовка всієї сторінки налаштувань не губить каретку поля пошуку скілів", () => {
  const keep = SRC.slice(SRC.indexOf("function keepFocus"), SRC.indexOf("function mountNewForm"));
  assert.match(keep, /const caret = key === '#th-q' \|\| key === '#agb-q' \? \[a\.selectionStart, a\.selectionEnd\] : null;/);
});
