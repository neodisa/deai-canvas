/** Картки команди: чим сторінка годує чисті модулі (`app/app.js`) і що роблять кнопки. Поведінку наскрізь тримає `tests/live/agent-team-cards.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
function fn(name) {
  const at = app.indexOf(`function ${name}(`);
  assert.ok(at >= 0, name);
  return app.slice(at, app.indexOf("\n}\n", at));
}

test("коментар команди — лише не місцевий; запит «команді» бачить обидва списки окремо", () => {
  assert.match(app, /const agmTeamComment = \(id\) => cmtHeld\(\)\?\.comments\?\.find\(\(c\) => c && c\.id === id && audOf\(c\) !== 'local'\) \?\? null;/);
  assert.match(app, /setTeamComments\(\(\) => \{ const s = cmtHeld\(\), all = s\?\.comments \?\? \[\]; return \{ local: all\.filter\(\(c\) => c && audOf\(c\) === 'local'\), team: all\.filter\(\(c\) => c && audOf\(c\) !== 'local'\), read: !!s \|\| cmtSearchedOut\(!!s\) \}; \}\);/);
  assert.match(fn("agmPinInfo"), /if \(team\) \{ const c = agmTeamComment\(id\);/);
});

test("свіже читання цілі запиту: сховище шару на екрані, повз знімок вкладки, з межею часу; потім перемальовка", () => {
  assert.match(app, /const st = cmtLayer\(\)\?\.store; if \(typeof st\?\.refresh !== 'function'\) return null;/);
  assert.match(app, /Promise\.race\(\[Promise\.resolve\(st\.refresh\(true\)\), new Promise\(\(r\) => setTimeout\(r, 10000\)\)\]\)/);
  assert.match(app, /setTeamRefresh\(agmTeamFresh, \(\) => agmPinsMoved\(\)\);/);
});

test("тони пінів дістають місцеві id, рядок «не прочитались» — стан команди з відповіді сервера", () => {
  assert.match(fn("paintPinStates"), /local: all\.filter\(\(c\) => audOf\(c\) === 'local'\)\.map\(\(c\) => c\.id\)/);
  assert.match(fn("agmCardsData"), /team: agm\.cards\(\)\?\.team, way: agm\.way\(\), teamItem/);
});

test("«Відповісти» відкриває «Коментарі» з полем цього коментаря з усіх місць; «Закрити» закриває наявним шляхом", () => {
  const reply = fn("agmTeamReply");
  for (const step of [/cmtQuery = ''/, /setCommentsOpen\(true\)/, /showComment\(id\)/, /BAR_ACTIONS\.cmtreply\(id\)/]) assert.match(reply, step);
  assert.match(fn("agmCardAct"), /else if \(act === 'reply'\) agmTeamReply\(value\);/);
  assert.match(app, /onTeamReply: \(id\) => agmTeamReply\(id\), onTeamResolve: \(id\) => onAgentEvent\(\{ type: 'fe-resolve', source: 'team', id \}\),/);
});

test("під зрізом і пошуком картки команди фільтрує спільне правило, а рядок «не прочитались» лишається", () => {
  assert.match(app, /const shown = \(c\) => every \|\| !isTeamKey\(c\?\.card\) \|\| teamShown\(teamItem\(idOfKey\(c\.card\)\), \{ query: q, scope: agentUi\.scope, inScope, matches: matchesQuery \}\);/);
  assert.match(app, /team: agm\.cards\(\)\?\.team, way: agm\.way\(\), teamItem, footer: agm\.footerMode\(\) \};/);
  assert.match(fn("agmIslandCards"), /agmCardsData\(model, true\)/, "острівець рахує й сховані панеллю картки команди");
});

test("«Відповісти» розгортає «З попередніх ітерацій»; «читаємо» входить у відбиток переліку; утриманий Enter не дозволяє", () => {
  assert.match(app, /if \(agmTeamComment\(id\)\?\.scope === 'earlier'\) cmtExpanded\.earlier = true;/);
  assert.match(app, /g\.down \? \[g\.down\.at, !!g\.down\.reading\] : null/);
  assert.match(app, /if \(e\.repeat && e\.key === 'Enter' && e\.target\.closest\?\.\('\.agc-card--team \[data-option="allow_once"\]'\)\) e\.preventDefault\(\);/);
  assert.equal((app.match(/since: Number\(el\.dataset\.since\)/g) || []).length, 2, "острівець і чат із відкритою карткою");
  assert.match(app, /young\(Number\(el\.dataset\.since\), at\)/, "рядок переліку");
});
