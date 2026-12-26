/**
 * Картки запитів над острівцем (B2b, Task 3), проводка: вузол живе в `.island` поза `.ds-island` і переживає перебудову за мови; клік іде лише через `clickGuard`;
 * слово «Чекає» й бурштинова крапка — від того самого моделю карток; «Чекає» не затирає «Зупинено». Поведінка наживо — `tests/live/island-cards.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { islandAgentModel } from "../app/island-agent.js";
import { islandHTML } from "../app/ds-island.js";
import { t } from "../app/i18n.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("вузол карток: один, у `.island` (не в `.ds-island`), доклеюється лише коли є що показувати", () => {
  assert.match(src, /const islCards = document\.createElement\('div'\);/);
  assert.match(src, /islCards\.id = 'isl-cards'; islCards\.className = 'isl-cards';/);
  assert.doesNotMatch(src, /islCards\.setAttribute\('aria-live'/, "група карток сама не `aria-live`: її вміст перемальовується, промовляє окрема область");
  const p = fn("paintIslandCards");
  assert.match(p, /if \(html && islCards\.parentNode !== islandEl\) islandEl\.append\(islCards\);/);
  assert.match(p, /if \(html !== islCardsHtml\)/, "розмітка не змінилась — вузол не чіпаємо (кнопка під курсором не перестворюється)");
  assert.equal(src.includes("islCards.after") || src.includes("ds-island').append(islCards") || src.includes('".ds-island").append(islCards'), false);
});

test("модель карток: чат на екрані → їх нема; лише «Тут» цієї задачі; область — з поточних задачі й чату; читання — `openAsks`", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const inside = !!agm && !homeOpen && agmAllowed\(\) && agm\.way\(\) === 'inside';/);
  assert.match(p, /scopeOf\(\{ task: currentTaskId, chat: agm\.state\.chatId \}\)/);
  assert.match(p, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat' && !agm\.historyOpen\(\);/, "картки в чаті, коли чат на екрані (панель на вкладці «Чат», не перелік розмов), а не щоразу, коли панель відкрита");
  assert.match(p, /islandCards\(\{ rows: inside \? openAsks\(agm\.state\.chat\) : \[\], chatVisible, allowed: inside, scope, prev: islCardsIds \}\)/);
  assert.match(p, /if \(scopeChanged\) \{ islCardsScope = scope; islCardsIds = \[\]; islCardsAt = new Map\(\); islCardsPrints = new Map\(\); islCardsSaid = new Set\(\); islCardsKept = null; \}/, "інша задача чи чат: попередні картки зникають одразу, нові — як новачки");
});

test("клік: лише через `clickGuard` з ПОТОЧНИМИ задачею й чатом, живим рядком запиту і ВІКОМ картки; потім воротар відповіді; утримання — лише коли запит справді йде", () => {
  const m = /islCards\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n\}\);/.exec(src);
  assert.ok(m, "обробник кліку карток");
  const b = m[1];
  assert.match(b, /clickGuard\(\{ act: el\.dataset\.agmAct, request, onCard: list\?\.dataset\.scope, now: scopeOf\(\{ task: currentTaskId, chat: agm\.state\.chatId \}\)/);
  assert.match(b, /const row = agm\.state\.chat\.byId\.get\(`\$\{kind\}:\$\{request\}`\);/);
  assert.match(b, /row, at: Date\.now\(\), since: Number\(el\.dataset\.since\), shownAt: islCardsAt\.get\(`\$\{kind\}:\$\{request\}`\), until: islCardsGuardUntil, shown: islCardsPrints\.get\(`\$\{kind\}:\$\{request\}`\) \?\? ''/, "F-4: клік звіряється з відбитком НАМАЛЬОВАНОГО запиту; нема відбитка — порожній рядок, тож відмова");
  const iGuard = b.indexOf("if (!g.ok) return;"), iGate = b.indexOf("answerGate("), iHold = b.indexOf("islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS)"), iDisp = b.indexOf("agmDispatch(el)");
  assert.ok(iGuard !== -1 && iGuard < iGate && iGate < iHold && iHold < iDisp, "порядок: охоронець → воротар відповіді → утримання → відправка");
  assert.match(b, /answerGate\(\{ act: el\.dataset\.agmAct, row, answers: readAnswers\(card\) \}\)/);
  assert.match(b, /if \(!gate\.ok\) \{[^}]*errorLineHTML\('answer-incomplete'\)[^}]*return;\s*\}/, "недообрана відповідь: ті самі слова, що в панелі, всередині картки; нічого не йде");
  assert.equal((b.match(/agmDispatch\(/g) ?? []).length, 1, "жодного іншого шляху до контролера");
  assert.doesNotMatch(b, /agm\.act\(/, "картка не кличе контролер напряму");
});

test("перемальовка карток: форма питання (радіо, прапорці, текст «Інше») і фокус переживають її; набір і вік карток ведуться на кожен малюнок", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const here = scopeChanged \? \{\} : snapshotAsks\(islCards\);/);
  assert.match(p, /const fk = scopeChanged \? null : cardFocusKey\(document\.activeElement, islCards\);/);
  assert.match(p, /restoreAsks\(islCards, picked\);/);
  assert.ok(p.indexOf("snapshotAsks(islCards)") < p.indexOf("islCards.innerHTML = html") && p.indexOf("islCards.innerHTML = html") < p.indexOf("restoreAsks(islCards, picked)"), "знімок ДО перемальовки, повернення — ПІСЛЯ");
  assert.match(p, /const same = cardRefocus\(islCards, fk\);/);
  assert.match(p, /\(same \?\? islandEl\.querySelector\('\[data-island="agent"\]\[data-act="agent"\]'\)\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.match(p, /const changed = changedIds\(islCardsPrints, model\.rows\);/, "F-4: запит із тим самим ключем, але іншим змістом (id знову `r1` після `reset`), — змінений");
  assert.match(p, /islCardsGuardUntil = holdAfter\(\{ prev: islCardsIds, ids: model\.ids, at: now, until: islCardsGuardUntil, changed \}\);/, "будь-яка зміна набору чи змісту — утримання для всіх");
  assert.match(p, /islCardsAt = stampShown\(islCardsAt, model\.ids, now, changed\);/);
  assert.match(p, /islCardsPrints = printsOf\(model\.rows\);/);
  assert.ok(p.indexOf("changedIds(") < p.indexOf("holdAfter(") && p.indexOf("holdAfter(") < p.indexOf("islCardsIds = model.ids;") && p.indexOf("islCardsIds = model.ids;") < p.indexOf("islCardsPrints = printsOf("), "утримання рахується до того, як набір і відбитки запамʼятались");
  assert.match(p, /if \(scopeChanged\) \{[^}]*islCardsPrints = new Map\(\);/, "інша область — відбитки теж забуті");
});

test("жива область: створена раз, порожня, лишається в DOM (не display:none), промовляє лише НОВІ запити наявними рядками словника, очищається разом з картками", () => {
  assert.match(src, /islCardsLive\.id = 'isl-cards-live'; islCardsLive\.className = 'ds-island__live'; islCardsLive\.setAttribute\('role', 'status'\);\nislandEl\.append\(islCardsLive\);/);
  const a = fn("islCardsAnnounce");
  assert.match(a, /const fresh = model\.rows\.filter\(\(r\) => !islCardsSaid\.has\(`\$\{r\.kind\}:\$\{r\.request\}`\)\);/);
  assert.match(a, /islCardsSaid = new Set\(model\.ids\);/);
  assert.match(a, /askToastPlan\(fresh\.map/, "ті самі рядки, що в тоста про запит");
  assert.match(a, /plan\.key === 'agmAskAway' \? t\('islWordWaiting'\) : t\(plan\.key, plan\.arg\)/, "без назви задачі — слово «Чекає», не «в іншій задачі»");
  assert.match(a, /if \(!model\.show\) \{ islCardsSay\(''\); return; \}/);
  assert.match(a, /if \(fresh\.length > 1\) \{ islCardsSay\(t\('islCardsMany', fresh\.length\)\); return; \}/, "F-6: кілька нових запитів однієї задачі — «Запитів агента: N», не речення про N задач (`agmAskMany`)");
  assert.ok(a.indexOf("if (!fresh.length) return;") > -1 && a.indexOf("fresh.length > 1") > a.indexOf("if (!fresh.length) return;") && a.indexOf("fresh.length > 1") < a.indexOf("askToastPlan("), "після перевірки «нових нема» (вона є) і до плану тоста");
  assert.match(a, /islCardsSay\(plan \? /);
  const say = fn("islCardsSay");
  assert.match(say, /const k = \+\+islCardsLiveSeq;\n  if \(islCardsLive\.textContent\) islCardsLive\.textContent = '';\n  if \(text\) setTimeout\(\(\) => \{ if \(k === islCardsLiveSeq\) islCardsLive\.textContent = text; \}, 60\);/, "область спершу порожніє, текст стає через мить: той самий рядок двічі поспіль теж промовляється; застарілий таймер не пише");
  assert.match(fn("paintIslandCards"), /islCardsAnnounce\(model\);/);
  assert.equal(/\.isl-cards-live|#isl-cards-live[^{]*\{[^}]*display:none/.test(css), false, "область не ховається display:none");
});

test("панель і вкладка міняють, де картки: відкриття й закриття панелі та вкладка перемальовують острівець", () => {
  assert.match(fn("openAgent"), /paintAgent\(true\);\n  paintIslandAgent\(\);/);
  assert.match(fn("closeAgent"), /paintIsland\(\);\n  paintIslandAgent\(\);/);
  assert.match(src, /function agmSyncCap\(\) \{ if \(composerVisible\(\) !== capSeenVisible \|\| \(agentOpen && agm\?\.tab\(\) === 'chat'\) !== islCardsSeenChat\) paintIslandAgent\(\); \}/);
  assert.match(fn("paintIslandCards"), /islCardsSeenChat = chatVisible;/);
});

test("пілюля: запит чекає → слово «Чекає» і бурштинова крапка; «Зупинено» запит не затирає; крапка — той самий модель карток", () => {
  const p = fn("paintIslandAgent");
  assert.match(p, /const cards = paintIslandCards\(\);/);
  assert.match(p, /const waits = cards\.show \|\| !!agm\?\.asking\?\.\(\);[\s\S]*const state = waits && state0 !== 'stopped' \? 'waiting' : busy \? 'working' : state0;/);
  assert.match(p, /alert: sum\.redDot, wait: waits, chips/);
});

test("події чату оновлюють картки навіть без малювання чату (панель закрита); тост про запит мовчить, коли картка на екрані над острівцем", () => {
  assert.match(fn("agmPaintParts"), /if \(ps\.has\('chat'\)\) paintIslandAgent\(\);/);
  assert.match(src, /function agmCardVisible\(\) \{ return \(agentOpen \|\| islCardsOn\) && !homeOpen/);
});

test("перебудова острівця (мова) переносить вузол карток", () => {
  assert.match(host, /const cards = host\.querySelector\("#isl-cards"\);/);
  assert.match(host, /const live = host\.querySelector\("#isl-cards-live"\);/);
  assert.match(host, /if \(live\) host\.append\(live\);\n  if \(cards\) host\.append\(cards\);/, "область й картки — після острівця: Tab від пілюлі йде інструментами, потім картками");
});

test("стилі карток — в `agent-mode.css` (у `ds.css` їх не пустить лінтер: селектор не `.ds-*`); вузол стоїть над усім острівцем і не перекриває сам острівець", () => {
  assert.match(css, /\.island>\.isl-cards\{position:absolute;left:50%;bottom:calc\(100% \+ var\(--ds-g-3\)\);/);
  assert.match(css, /\.island>\.isl-cards:empty\{display:none\}/);
});

test("бурштинова крапка — токен `--ds-warn`, у тому ж місці, що червона (клас-модифікатор, не окремий елемент)", () => {
  const ds = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  assert.ok(ds.includes(".ds-island__alert--wait{background:var(--ds-warn)}"));
  assert.ok(ds.includes("background:var(--ds-danger)"), "червона лишилась як була");
});

test("пілюля в ДС: `wait` дає бурштинову крапку в тому ж місці, червона `alert` її витісняє; текст крапки в назву не йде (слово стану вже «Чекає»)", () => {
  const model = (o) => islandAgentModel({ state: "waiting", t, ...o });
  const dot = (agent) => (islandHTML({ agent, toolsHTML: "" }).match(/<span class="ds-island__alert[^"]*"/) ?? [null])[0];
  assert.equal(dot(model({ wait: true })), '<span class="ds-island__alert ds-island__alert--wait"');
  assert.equal(dot(model({ wait: true, alert: true })), '<span class="ds-island__alert"', "червона сильніша");
  assert.equal(dot(model({})), null);
  assert.equal(model({ wait: true }).wait, true);
  assert.equal(islandAgentModel({ state: "working", t, wait: true }).wait, false, "бурштин — лише за слова «Чекає»");
  assert.doesNotMatch(islandHTML({ agent: model({ wait: true }), toolsHTML: "" }), /aria-label="Агент: Чекає,/);
});

test("пілюля в ДС на місці: стара крапка знімається, нова (червона чи бурштинова) ставиться з моделі — одним шляхом `alertHTML(agent)`", () => {
  const ds = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(ds, /pill\.querySelector\("\.ds-island__alert"\)\?\.remove\(\);\n  const dot = alertHTML\(agent\);\n  if \(dot\) pill\.insertAdjacentHTML\("beforeend", dot\);/);
  assert.equal((ds.match(/alertHTML\(/g) ?? []).length, 2, "розмітка пілюлі + оновлення на місці");
});

test("фокус у картці переживає перемальовку: той самий елемент → пілюля, НІКОЛИ кнопка дії іншої картки; не падає на body", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const fk = scopeChanged \? null : cardFocusKey\(document\.activeElement, islCards\);/);
  assert.match(p, /\(same \?\? islandEl\.querySelector\('\[data-island="agent"\]\[data-act="agent"\]'\)\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.ok(p.indexOf("const fk") < p.indexOf("islCards.innerHTML = html"), "фокус запамʼятовується ДО перемальовки");
  assert.match(p, /if \(fk\) \{/, "відновлення — лише коли фокус був у картці");
  assert.match(p, /if \(same && fk\.custom && fk\.start !== null\) same\.setSelectionRange\?\.\(fk\.start, fk\.end\);/, "виділення в полі «Інше» теж повертається");
});

test("рядок «Дайте відповідь на кожне питання» всередині картки зникає, щойно людина щось змінила в ній (`change` чи `input`)", () => {
  assert.match(src, /for \(const type of \['change', 'input'\]\) islCards\.addEventListener\(type, \(e\) => \{ const err = e\.target\.closest\?\.\('\.agc-card'\)\?\.querySelector\('\.agc-turn--err'\); if \(err\) \{ err\.remove\(\); islandEl\.__fit\?\.rebase\?\.\(\); \} \}\);/);
  const click = /islCards\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n\}\);/.exec(src)[1];
  assert.match(click, /errorLineHTML\('answer-incomplete'\)\);\n    islandEl\.__fit\?\.rebase\?\.\(\);/, "рядок додано й база зсуву перебрана (висота картки не є зсувом під курсор)");
});

test("F-5: інша задача чи чат — НЕ переносимо ні півзаповнену форму, ні фокус зі СТАРИХ карток у нові (id `r1` є в кожному чаті); фокус зі старих карток іде на пілюлю", () => {
  const p = fn("paintIslandCards");
  const sc = p.indexOf("const scopeChanged = scope !== islCardsScope;"), rs = p.indexOf("if (scopeChanged) {");
  assert.ok(sc > 0 && rs > sc, "зміну області визначено ДО скидання стану");
  assert.match(p, /if \(scopeChanged\) \{ islCardsScope = scope;[^}]*islCardsKept = null; \}/, "зміна області знімає й збережену форму");
  assert.match(p, /const here = scopeChanged \? \{\} : snapshotAsks\(islCards\);/, "форма старих карток нових не торкається");
  assert.match(p, /const fk = scopeChanged \? null : cardFocusKey\(document\.activeElement, islCards\);/, "фокус старої картки в нову не переходить");
  assert.match(p, /const focusLeft = scopeChanged && islCards\.contains\(document\.activeElement\);/);
  assert.match(p, /\} else if \(focusLeft\) islandEl\.querySelector\('\[data-island="agent"\]\[data-act="agent"\]'\)\?\.focus\(\{ preventScroll: true \}\);/, "фокус зі старих карток — на пілюлю, не на body");
  assert.ok(p.indexOf("const focusLeft") < p.indexOf("islCards.innerHTML = html"), "фокус запамʼятовується ДО перемальовки");
});

test("F-7: поки картки сховані (панель відкрилась, інша вкладка), останній знімок форми цієї області лежить; картки тієї ж області повертають його; усе, що змінилось, відкидається; інша область його скидає", () => {
  const p = fn("paintIslandCards");
  assert.match(src, /islCardsKept = null[,;]/, "стан оголошено");
  assert.match(p, /const had = Object\.keys\(here\)\.length > 0;/);
  assert.match(p, /if \(!html && had && !scopeChanged && inside && openAsks\(agm\.state\.chat\)\.length\) islCardsKept = \{ picked: here, prints: prevPrints \};/, "зберігаємо, коли картки зникають, а запити ще відкриті");
  assert.match(p, /const picked = html && !had && islCardsKept \? pickedStillValid\(\{ picked: islCardsKept\.picked, prints: islCardsKept\.prints, now: islCardsPrints \}\) : here;/, "повертаємо лише те, що ще те саме (відбиток запиту не змінився)");
  assert.match(p, /if \(html\) islCardsKept = null;/, "один раз");
  assert.ok(p.indexOf("const prevPrints = islCardsPrints;") > 0 && p.indexOf("const prevPrints") < p.indexOf("islCardsPrints = printsOf(model.rows);"), "відбитки ДО оновлення");
  assert.ok(p.indexOf("islCardsKept = {") < p.indexOf("islCards.innerHTML = html") && p.indexOf("islCards.innerHTML = html") < p.indexOf("restoreAsks(islCards, picked)"), "знімок береться з вузла ДО його перепису");
});
