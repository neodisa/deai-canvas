/**
 * «Коментар без режиму» (0.42), проводка в `app/app.js`, яку юніти моделей не бачать (`app.js` не імпортується в Node): C, G і пігулка
 * «Агент» — приціл на ОДИН коментар (`toggleAim`), кнопка «Коментарі» — лише панель, подія `mode` панелей не чіпає, адресат — у полі
 * (без памʼяті). Поведінку наживо — `tests/live/comments-team.test.mjs` і суміжні; тут — що проводка саме така.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DICT } from "../app/i18n.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const serve = readFileSync(new URL("../app/serve.py", import.meta.url), "utf8");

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
/** Рядок дії `BAR_ACTIONS` за ключем (разом із тілом до наступної дії: тіло `comments` — кілька рядків). */
const act = (key) => {
  const i = src.search(new RegExp(`^  ${key}: `, "m"));
  assert.ok(i >= 0, `у BAR_ACTIONS нема ${key}`);
  return src.slice(i, src.indexOf("\n  /*", i));
};

test("0.42: toggleAim і aimOff є; C/G/⌘K — `BAR_ACTIONS.askagent` → toggleAim()", () => {
  assert.match(src, /^function toggleAim\(aud, \{ fromReady = false \} = \{\}\) \{/m);
  assert.match(src, /^function aimOff\(\) \{/m);
  assert.match(act("askagent"), /askagent: \(v\) => \{ toggleAim\(v === 'local' \? 'local' : undefined\); \},/, "`data-val=local` лишився для сумісності, решта — без адресата");
  assert.match(act("cmtadd"), /cmtadd: \(\) => \{ toggleAim\('project'\); \},/, "«+» у панелі — приціл команди");
  const t = fn("toggleAim");
  assert.match(t, /L\.setCommentMode\(on, on \? want : undefined\)/);
  assert.match(src, /window\.__dcCmtStartAud = \(\) => cmtStartAud\(\);/);
  assert.doesNotMatch(t, /openAgent|setCommentsOpen|setAudience/, "приціл не відкриває панелей і не ставить адресата");
  assert.match(t, /walkStop\(\)/, "озброєння зупиняє прохід «Флоу»");
  assert.match(t, /api\.set\(false\)/, "озброєння вимикає інспектор");
});

test("0.42: кнопка «Коментарі» (`comments`) — лише панель: шар не озброює", () => {
  const c = act("comments");
  assert.match(c, /setCommentsOpen\(!cmtOpen\)/);
  assert.doesNotMatch(c, /toggleAim|setCommentMode|askagent|armAsk/);
  assert.doesNotMatch(fn("setCommentsOpen"), /setCommentMode|setAudience|toggleAim|cmtAim/, "панель прицілу не вмикає й не знімає");
});

test("0.42: подія `mode` — лише cmtAim/cmtTool/paintIsland: панелей (Коментарі, Агент) не відкриває й не закриває", () => {
  const ev = fn("onCommentsEvent");
  const i = ev.indexOf("m.ev === 'mode'");
  assert.ok(i > 0);
  const br = ev.slice(i);
  assert.match(br, /cmtAim = /);
  assert.match(br, /cmtTool = /);
  assert.match(br, /paintIsland\(\);/);
  assert.doesNotMatch(br, /setCommentsOpen|closeAgent|closeHistory|cmtOpen = |openAgent|paintComments/);
  assert.match(br, /paintCmtAdd\(\);/, "«+» у шапці оновлюється на місці, без перемальовки панелі");
});

test("0.42: Esc в оболонці — спершу приціл (панель лишається), потім панель «Коментарі»", () => {
  const aim = src.indexOf("if (cmtFree && (cmtAim || aimReqShown()) && ev.key === 'Escape') { ev.preventDefault(); aimOff(); return; }");
  const panel = src.indexOf("if (cmtFree && cmtOpen && ev.key === 'Escape') { setCommentsOpen(false); return; }");
  assert.ok(aim > 0 && panel > 0, "обидва рядки Esc є");
  assert.ok(aim < panel, "приціл — раніше за панель");
});

test("0.42: клавіші C і G (оболонка й рамка) — обидві `askagent`; `comments` клавішею не викликається", () => {
  assert.match(src, /\(\['c', 'g'\]\.includes\(ev\.key\.toLowerCase\(\)\) \|\| ev\.code === 'KeyC' \|\| ev\.code === 'KeyG'\)\) \{\s*ev\.preventDefault\(\); BAR_ACTIONS\.askagent\(\); return;/);
  const fk = fn("frameCmtKey");
  assert.match(fk, /k === 'c' \|\| ev\.code === 'KeyC' \|\| k === 'g' \|\| ev\.code === 'KeyG'\) \{ ev\.preventDefault\(\); ev\.stopPropagation\(\); BAR_ACTIONS\.askagent\(\); \}/);
  assert.doesNotMatch(fk, /BAR_ACTIONS\.comments/);
});

test("0.42: приціл знімається на екрані «Задачі», в чистому перегляді, при інструменті модуля, інспекторі й проході", () => {
  for (const f of ["enterHome", "toggleClean", "openModTool", "walkStart"]) assert.match(fn(f), /aimOff\(\);/, f);
  assert.match(act("inspector"), /if \(!api\.on\) aimOff\(\);/, "увімкнення інспектора знімає приціл");
  assert.match(fn("cmtViewSwitch"), /cmtAim = false; cmtAimAud = null; cmtTool = null;/, "перемикання виду — теж");
});

test("B2a: острівець: пігулка — агент (open), приціл лише C, G, ⌘K; режими — за cmtAim; «+» нема", () => {
  const pa = fn("paintIslandAgent");
  assert.match(pa, /open: agentOpen \|\| islandCmpOpen \|\| agmPress\.waiting\(\), place: agmListWaits\(islCards\) \? 'panel' : agentPlaceNow\(\),/);
  assert.doesNotMatch(pa, /aim: (?:cmtAim|aimShown)|panel: agentOpen/, "пігулка більше не знає про приціл");
  assert.doesNotMatch(pa, /addPressed|gArmed/);
  assert.match(fn("paintIsland"), /aim: aimShown\(\)\.aim,/);
  assert.match(fn("paintComments"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.match(fn("paintIsland"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/, "острівець сам читає інструмент перед малюванням: ні панель, ні подія `mode` його не випереджають");
});

test("0.42: Flow-клавіші не блокує відкрита панель «Коментарі» — лише приціл", () => {
  assert.match(fn("flowKeysEnabled"), /&& !aimShown\(\)\.aim && !ev\.repeat/);
  assert.doesNotMatch(fn("flowKeysEnabled"), /cmtOpen|gArmed/);
});

test("0.42: commentsHost — `live: true` і `enterSends: true`, без `defaultAudience`/`onAudiencePick`; памʼяті адресата (pinAud, gArmed, CMT_AUD_KEY, __dcPinAud) не лишилось", () => {
  const h = fn("commentsHost");
  assert.match(h, /\blive: true,/);
  assert.match(h, /\benterSends: true,/);
  assert.match(h, /startAudience: \(\) => cmtStartAud\(\),/, "стартовий адресат ⌥ — правило від панелі, не памʼять");
  assert.doesNotMatch(h, /defaultAudience|onAudiencePick/);
  for (const dead of [/\bpinAud\b/, /\bpinAudOk\b/, /\bgArmed\b/, /\bCMT_AUD_KEY\b/, /__dcPinAud/, /\bapplyPinAud\b/, /\barmAsk\b/, /\bdisarmG\b/, /\bcAud\b/, /dc-cmt-aud/]) {
    assert.doesNotMatch(src, dead, String(dead));
  }
  assert.match(src, /window\.__dcCmtAim = \(\) => cmtAim;/);
});

test("0.42 (⌥ всюди): ворота жесту — вид на екрані, без інспектора, модуля, чистого перегляду, діалогу, екрана «Задачі» й проходу; рамка — «Макет», полотна — свій вид", () => {
  const m = /^const cmtGestureOk = \(view\) => .*$/m.exec(src);
  assert.ok(m, "cmtGestureOk");
  assert.match(m[0], /mode3\(\) === view/);
  for (const need of ["!homeOpen", "!cleanView", "!inspectorApi()?.on", "!modOpen", "!shellModalOpen()", "!walk", "!pageAgent?.picking"]) assert.ok(m[0].includes(need), need);
  assert.match(src, /^window\.__dcCmtGesture = \(\) => cmtGestureOk\('layout'\);$/m, "рамка «Макета»");
  assert.match(src, /gesture: \(\) => cmtGestureOk\(src === 'flow' \? 'flow' : 'overview'\),/, "полотна «Огляд» і «Флоу» — через commentsHost");
});

test("0.42: підписи чипів адресата — «Агент» / «Коментарі» (uk), Agent / Comments (en); парні до DUAL_AUDIENCES_JS у serve.py", () => {
  assert.equal(DICT.uk.audChipLocal, "Агент");
  assert.equal(DICT.uk.audChipTeam, "Коментарі");
  assert.equal(DICT.en.audChipLocal, "Agent");
  assert.equal(DICT.en.audChipTeam, "Comments");
  const js = serve.slice(serve.indexOf('DUAL_AUDIENCES_JS = """'));
  assert.ok(js.includes(`var uk = { local: '${DICT.uk.audChipLocal}', team: '${DICT.uk.audChipTeam}'`));
  assert.ok(js.includes(`var en = { local: '${DICT.en.audChipLocal}', team: '${DICT.en.audChipTeam}'`));
  assert.match(js, /icon: 'agent', mark: 'agent'/);
  assert.match(js, /icon: 'comment', note: L\.note/);
});

test("0.42: HOST_ARG рамки — live, enterSends, gesture через window.parent.__dcCmtGesture; без defaultAudience/onAudiencePick/dc-cmt-aud", () => {
  const h = serve.slice(serve.indexOf('HOST_ARG = """'), serve.indexOf('"""', serve.indexOf('HOST_ARG = """') + 15));
  assert.match(h, /live: true,/);
  assert.match(h, /enterSends: true,/);
  assert.match(h, /gesture: function \(\) \{[^\n]*window\.parent\.__dcCmtGesture/);
  assert.match(h, /startAudience: function \(\) \{[^\n]*window\.parent\.__dcCmtStartAud/);
  assert.doesNotMatch(h, /defaultAudience|onAudiencePick|dc-cmt-aud/);
});

test("0.42: «Агент» і «Коментарі» — підписи в обох мовах; кнопка острівця «Коментарі» має title cmtTitle", () => {
  for (const lang of ["uk", "en"]) for (const k of ["agPanel", "cmtTitle", "cmtFormPh", "ptComment", "cmtFormSend"]) assert.equal(typeof DICT[lang][k], "string", `${lang}.${k}`);
  assert.equal(DICT.uk.cmtTitle, "Коментарі");
});

/** Приціл живе в шарі документа рамки: коли документ іде, оболонка не сміє показувати його ввімкненим над новою сторінкою. */
function frameAim({ surface = "frame", aim = true, taken = false } = {}) {
  const calls = [];
  const layer = { commentMode: aim, setCommentMode(on) { this.commentMode = on; calls.push(`layer:${on}`); } };
  const made = new Function("layer", "calls", "cmtSurface", "aim", "taken", `
    let cmtAim = aim, cmtAimAud = aim ? "local" : null, cmtTool = aim ? {} : null, aimReq = taken ? { taken: true } : { taken: false };
    let frameCmtReady = true, cmtSnap = {}, cmtTeamDown = {};
    const frame = { contentWindow: { CommentLayer: layer } };
    const aimReqSet = (v) => { calls.push("req:" + v); aimReq = v; };
    const paintCmtAdd = () => calls.push("add"), paintIsland = () => calls.push("island"), paintComments = () => calls.push("panel");
    function frameAimOff() ${fn("frameAimOff")}
    function dropFrameCmt({ sel = false } = {}) ${/\) \{\n {2}frameAimOff\(\);[\s\S]*?\n\}\n/.exec(src.slice(src.indexOf("function dropFrameCmt(")))[0].slice(2)}
    function frameCmtGone() ${fn("frameCmtGone")}
    return { gone: frameCmtGone, drop: dropFrameCmt, read: () => ({ cmtAim, cmtAimAud, cmtTool, frameCmtReady, aimReq }) };`)(layer, calls, () => surface, aim, taken);
  return { ...made, calls, layer };
}

test("рамка пішла з прицілом: шар старого документа й оболонка вимикають його одразу, залишок узятого запиту гаситься, запит у черзі — ні", () => {
  let h = frameAim();
  h.gone();
  assert.deepEqual([h.read().cmtAim, h.read().cmtAimAud, h.read().cmtTool, h.read().frameCmtReady, h.layer.commentMode], [false, null, null, false, false]);
  assert.ok(h.calls.includes("island") && h.calls.includes("add"), "кнопки перемальовано");
  assert.ok(!h.calls.some((c) => c.startsWith("req:")), "запит, що чекає шар, лишається");
  h = frameAim({ taken: true });
  h.gone();
  assert.equal(h.read().aimReq, null);
  h = frameAim({ surface: "flow" });
  h.gone();
  assert.deepEqual([h.read().cmtAim, h.read().frameCmtReady, h.calls], [true, true, []], "приціл «Флоу» — не рамки");
  h.drop();   // чужий документ у схованій рамці, поки на екрані «Флоу»
  assert.deepEqual([h.read().cmtAim, h.layer.commentMode], [true, true], "`dropFrameCmt` з іншого виду приціл не чіпає");
});

test("`pagehide` вішається на документ, що прислав `ready`: переходи повз `render()` теж гасять приціл", () => {
  assert.match(fn("onCommentsEvent"), /if \(src === 'frame'\) \{ frameCmtReady = true; try \{ frame\.contentWindow\.addEventListener\('pagehide', frameCmtGone\);/);
});
