// Розмітка режиму агента: екранування, режими без bypass, кнопки дозволів лише за запропонованими видами, композер, черга, середовище,
// «Працює…», «Деталі», результати по пінах, мовчання, збій. Налаштування — у формі події `config` (A2): {sessionId, model, mode, effort, held, pending}.
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import {
  UI_MODES, MODELS, EFFORTS, LOGIN_CMD, errorText, errorLineHTML, runtimeRowHTML, loadFailedHTML, waysHTML, statusHTML, modelMenuHTML, modeMenuHTML, chipsHTML, composerHTML, composerParts, placeButtonsHTML, queueRowHTML,
  permissionCardHTML, askCardHTML, workingHTML, detailsHTML, turnEndHTML, silentCardHTML, crashCardHTML, messageHTML, chatHTML,
} from "../app/agent-views.js";
import { newChat, applyEvent } from "../app/agent-chat-model.js";

setLang("en");
const EVIL = '<img src=x onerror=alert(1)>"\'';
const clean = (html) => { assert.doesNotMatch(html, /<img/i); return html; };
const DISABLED_SEND = /disabled[^>]*data-agm-act="send"|data-agm-act="send"[^>]*disabled/;

// подія A2 `config`: що застосовано (model, mode, effort), що відкладено на наступний хід (`held`) і що чекає наступного запуску процесу (`pending`)
const CONFIG = { sessionId: "s1", model: "opus", mode: "plan", effort: "high", held: {}, pending: {}, tools: ["Bash"] };
const cfg = (patch) => ({ ...CONFIG, ...patch });

// знімок A1 `Runtime.snapshot()` (+ A2 `busy`): {state, ready, claude:{found,path,version,tested}, auth:{state,method}, reason?, seam?}
const SNAP = (state, extra = {}) => ({
  state, ready: state === "ready", claude: { found: state !== "no-claude", path: "/x/claude", version: "2.1.0", tested: "2.1.0" },
  auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null }, ...extra,
});

test("середовище: кожен стан A1 має свій підпис і дію (claude не знайдено, не запускається, платформа, не увійшли, готово)", () => {
  const ok = runtimeRowHTML(SNAP("ready"));
  assert.match(ok, /Ready/); assert.match(ok, /2\.1\.0/); assert.match(ok, /you are signed in/); assert.match(ok, /rt-recheck/);
  const nc = runtimeRowHTML(SNAP("no-claude"));
  assert.match(nc, /Claude Code was not found/); assert.match(nc, /rt-recheck/);
  const bad = runtimeRowHTML(SNAP("error"));
  assert.match(bad, /Claude Code does not start/); assert.match(bad, /rt-recheck/);
  const win = runtimeRowHTML(SNAP("error", { reason: "platform" }));
  assert.match(win, /not available on this system/); assert.doesNotMatch(win, /does not start/); assert.doesNotMatch(win, /data-agm-act/, "на цій системі перевіряти знову нічого");
  assert.match(runtimeRowHTML(SNAP("not-logged-in")), /sign in to your account/);
});

test("середовище: ні вузла, ні адаптера, ні встановлення (carry-over 3, 4, 10 застаріли): жодного такого рядка, кнопки чи дії", () => {
  for (const s of ["ready", "no-claude", "error", "not-logged-in", "no-node", "installing", "needs-update", "not-installed"]) {
    const h = runtimeRowHTML({ ...SNAP(s), adapter: { error: "no-pin", version: "0.1" } });
    assert.doesNotMatch(h, /rt-install|adapter|Node\.js|Install|Update|Retry|npm/i, s);
  }
});

test("середовище: картка НІКОЛИ не друкує сирий текст знімка: `warning`, `error.text`, шлях до `claude` (F-11); лише підписи `t()` і рядок версії", () => {
  const h = runtimeRowHTML({ state: "ready", ready: true, warning: "RAW-WARNING <img src=x onerror=1>", error: { text: "RAW-ERROR" }, claude: { found: true, path: "/opt/secret/bin/claude", version: "9.9.9" },
    auth: { state: "logged-in", method: "RAW-METHOD" } });
  assert.match(h, /9\.9\.9/, "версію показуємо");
  assert.doesNotMatch(h, /RAW-WARNING|RAW-ERROR|RAW-METHOD|\/opt\/secret|<img/, "сирого тексту й шляху нема");
  const e = runtimeRowHTML({ state: "error", ready: false, warning: "RAW-WARNING", error: { text: "RAW-ERROR" }, claude: { found: true, path: "/opt/secret/bin/claude" } });
  assert.doesNotMatch(e, /RAW-WARNING|RAW-ERROR|\/opt\/secret/);
});

test("середовище: вхід невідомий (`auth.state: unknown`) — «не перевірено», а НЕ «не увійшли»; вхід є — «ви ввійшли»; вийшли — команда з копіюванням", () => {
  const unknown = runtimeRowHTML(SNAP("ready", { auth: { state: "unknown", method: null } }));
  assert.match(unknown, /sign-in not checked/); assert.doesNotMatch(unknown, /sign in to your account|rt-copy|claude auth login/);
  const out = runtimeRowHTML(SNAP("ready", { auth: { state: "logged-out", method: null } }));
  assert.match(out, /sign in to your account/); assert.match(out, /rt-copy/);
  assert.doesNotMatch(runtimeRowHTML(SNAP("ready")), /sign-in not checked|rt-copy/);
});

test("середовище: рядок зайнятості — лише коли ходи йдуть (`busy` > 0); без числа чи з нулем його нема", () => {
  assert.match(runtimeRowHTML(SNAP("ready", { busy: 2 })), /Agents are working right now: 2/);
  for (const busy of [0, undefined, null, -1, "x"]) assert.doesNotMatch(runtimeRowHTML(SNAP("ready", { busy })), /working right now|agc-rt__busy/, String(busy));
});

test("середовище: шов `seam` не має видимого тексту — лише `data-seam` на картці; решта розмітки та сама", () => {
  const seam = runtimeRowHTML(SNAP("ready", { seam: true }));
  assert.match(seam, /<div class="agc-rt" data-state="ready" data-seam="1">/);
  assert.equal(seam.replace(' data-seam="1"', ""), runtimeRowHTML(SNAP("ready")));
  assert.doesNotMatch(runtimeRowHTML(SNAP("ready")), /data-seam/); assert.doesNotMatch(runtimeRowHTML(SNAP("ready", { seam: false })), /data-seam/);
});

test("середовище: «не увійшли» — речення з командою `claude auth login` і кнопка «Скопіювати команду»; інші стани її не мають", () => {
  const h = runtimeRowHTML(SNAP("not-logged-in"));
  assert.match(h, /Open a terminal and run <code class="agc-code">claude auth login<\/code>/);
  assert.equal(LOGIN_CMD, "claude auth login");
  assert.match(h, /data-agm-act="rt-copy"[^>]*>[^]*Copy the command|Copy the command[^]*data-agm-act="rt-copy"/);
  assert.match(h, /rt-recheck/);
  for (const s of ["ready", "no-claude", "error"]) assert.doesNotMatch(runtimeRowHTML(SNAP(s)), /rt-copy|claude auth login/, s);
});

test("початкове читання не вдалось: один рядок помилки й «Перевірити знову», без сирого коду", () => {
  const h = loadFailedHTML();
  assert.match(h, /The action failed/); assert.match(h, /data-agm-act="rt-recheck"/); assert.match(h, /role="alert"/);
});

test("середовище: невідомий і ворожий стан не падають і не друкують себе", () => {
  assert.match(runtimeRowHTML(null), /State unknown/);
  clean(runtimeRowHTML({ state: EVIL }));
  assert.match(runtimeRowHTML({ state: EVIL }), /State unknown/);
  for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {          // M1: імена з прототипу не ключі
    assert.doesNotThrow(() => runtimeRowHTML({ state: k }), k);
    assert.match(runtimeRowHTML({ state: k }), /State unknown/, k);
  }
  assert.doesNotThrow(() => runtimeRowHTML({ state: "ready", auth: 5, claude: "x" }));
});

test("вкладки способу: «Тут» обирається завжди (середовище не готове — картка замість чату), без вимкнених пунктів і пояснень", () => {
  for (const html of [waysHTML({ way: "outside" }), waysHTML({ way: "inside" }), waysHTML({ way: "outside", ready: false })]) {
    assert.doesNotMatch(html, /disabled/); assert.doesNotMatch(html, /not ready|ds-seg__why/);
    assert.match(html, /data-value="inside"/); assert.match(html, /data-value="outside"/);
  }
  assert.match(waysHTML({ way: "inside" }), /aria-checked="true"[^>]*data-value="inside"/);
});

test("дві вкладки: «Картки · N» і «Чат»; число — бейджем ДС, лише коли не нуль", () => {
  const h = statusHTML({ tab: "cards", counts: { count: 3 } });
  assert.match(h, /<span>Cards<\/span><span class="ds-badge ds-badge--sm">3<\/span>/);
  assert.match(h, /<span>Chat<\/span>/);
  assert.equal((h.match(/role="radio"/g) || []).length, 2);
  assert.match(h, /aria-checked="true"[^>]*data-value="cards"/);
  assert.doesNotMatch(statusHTML({ tab: "chat" }), /ds-badge/);
});

test("без переліку від `claude` — чотири псевдоніми `--model` без жодної версії; зусилля — значення `--effort` без «default», якого маршрут не прийме", () => {
  assert.deepEqual(MODELS.map((m) => m.value), ["opus", "fable", "sonnet", "haiku"]);
  assert.deepEqual(MODELS.map((m) => m.name), ["Opus", "Fable", "Sonnet", "Haiku"]);
  assert.deepEqual([...EFFORTS], ["low", "medium", "high", "xhigh", "max"]);
});

test("меню моделі: на кнопці коротке імʼя поточної моделі; усередині секції «Модель» і «Зусилля»; галочки з `config`; швидкого режиму нема", () => {
  const h = modelMenuHTML(CONFIG);
  assert.match(h, /<span class="ds-btn__label">Opus<\/span>/);
  assert.match(h, /Model<\/div>/); assert.match(h, /Effort<\/div>/);
  assert.match(h, /aria-checked="true"[^>]*data-config="model" data-value="opus"/);
  assert.match(h, /aria-checked="true"[^>]*data-config="effort" data-value="high"/);
  assert.match(h, /aria-checked="false"[^>]*data-config="model" data-value="sonnet"/);
  for (const v of ["fable", "haiku"]) assert.match(h, new RegExp(`data-config="model" data-value="${v}"`));
  for (const v of ["low", "medium", "xhigh", "max"]) assert.match(h, new RegExp(`data-config="effort" data-value="${v}"`));
  assert.match(h, />Extra high</);
  assert.doesNotMatch(h, /Fast|fast|ultracode/i, "швидкого режиму в потоці A2 нема: жодного сліду (рядка, пункту, секції)");
  assert.doesNotMatch(h, /data-value="default"/, "«default» не можна поставити через маршрут");
  assert.doesNotMatch(h, />[^<]*\d\.\d[^<]*</, "жодної версії, написаної в коді");
});

const LIST = Object.freeze({ state: "ready", list: [
  { value: "default", id: "claude-sonnet-5-6", name: "Sonnet 5.6", about: "The usual choice", efforts: ["low", "medium", "high"] },
  { value: "opus[1m]", id: "claude-opus-5-6[1m]", name: "Opus 5.6 · 1M", about: "", efforts: null },
  { value: "haiku", id: null, name: "Haiku", about: "Quick", efforts: [] },
] });
const itemsOf = (h, config) => [...h.matchAll(new RegExp(`<button[^>]*data-config="${config}" data-value="([^"]*)"[^>]*>`, "g"))].map((m) => m[1]);
const itemOf = (h, value) => [...h.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => m[0]).find((b) => b.includes(`data-value="${value}"`));

test("меню моделі з переліком: назви й другий рядок — як дав `claude`, надсилається `value`; вибране впізнається за `value`, далі за `id`", () => {
  const h = modelMenuHTML(cfg({ model: "default", effort: null }), { models: LIST });
  assert.deepEqual(itemsOf(h, "model"), ["default", "opus[1m]", "haiku"]);
  assert.match(itemOf(h, "default"), /aria-checked="true"/);
  assert.match(itemOf(h, "default"), /<span class="ds-menu__label">Sonnet 5\.6<\/span>/, "у рядку лише назва");
  assert.match(itemOf(h, "default"), /data-tip="The usual choice"/, "англійське речення `claude` — у підказці рядка");
  assert.doesNotMatch(h, /ds-menu__why/);
  assert.doesNotMatch(itemOf(h, "opus[1m]"), /data-tip/);
  assert.match(h, /<span class="ds-btn__label">Sonnet 5\.6<\/span>/);
  const byId = modelMenuHTML(cfg({ model: "claude-opus-5-6[1m]" }), { models: LIST });
  assert.match(itemOf(byId, "opus[1m]"), /aria-checked="true"/);
  assert.equal(itemsOf(byId, "model").length, 3, "той самий вибір другим пунктом не показується");
});

test("вибране, якого в переліку нема, — ще один позначений пункт під своєю назвою; порожній чи чужий перелік — псевдоніми", () => {
  const alias = modelMenuHTML(cfg({ model: "opus" }), { models: LIST });
  assert.deepEqual(itemsOf(alias, "model"), ["default", "opus[1m]", "haiku", "opus"]);
  assert.match(itemOf(alias, "opus"), /aria-checked="true".*>Opus</);
  const full = modelMenuHTML(cfg({ model: "claude-sonnet-4-5" }));
  assert.deepEqual(itemsOf(full, "model"), ["opus", "fable", "sonnet", "haiku", "claude-sonnet-4-5"]);
  assert.match(full, /<span class="ds-btn__label">claude-sonnet-4-5<\/span>/, "версії не вигадуємо: пишемо те, що вибрано");
  const named = modelMenuHTML(cfg({ model: "claude-sonnet-4-5" }), { answered: { id: "claude-sonnet-4-5", name: "Sonnet 4.5" } });
  assert.match(named, /<span class="ds-btn__label">Sonnet 4\.5<\/span>/, "назву того самого id вже сказала відповідь");
  for (const models of [null, { state: "pending", list: [] }, { state: "unavailable" }, { list: "junk" }, { list: [null, { value: 5 }, {}] }]) {
    assert.deepEqual(itemsOf(modelMenuHTML(CONFIG, { models }), "model"), ["opus", "fable", "sonnet", "haiku"], JSON.stringify(models));
  }
  assert.match(modelMenuHTML(cfg({ model: null }), { models: LIST }), /<span class="ds-btn__label">Model<\/span>/);
  assert.equal(modelMenuHTML(null), "");
});

test("чуже з переліку екранується всюди: назва, другий рядок, значення, відповідь", () => {
  const bad = { list: [{ value: "x" + EVIL, id: null, name: "n" + EVIL, about: "a" + EVIL, efforts: null }] };
  const h = modelMenuHTML(cfg({ model: "x" + EVIL }), { models: bad, answered: { id: "y", name: "z" + EVIL } });
  clean(h); assert.match(h, /&lt;img/);
  clean(modelMenuHTML(cfg({ model: "weird" + EVIL }), { models: bad }));
});

test("рівні — лише ті, що має вибрана модель; збережений, якого вона не має, у меню нема — він уже типовий", () => {
  const offered = (h) => itemsOf(h, "effort");
  assert.deepEqual(offered(modelMenuHTML(cfg({ model: "default", effort: "high" }), { models: LIST })), ["low", "medium", "high"]);
  const stored = modelMenuHTML(cfg({ model: "default", effort: "max" }), { models: LIST });
  assert.deepEqual(offered(stored), ["low", "medium", "high"]);
  assert.doesNotMatch(stored, /data-config="effort" data-value="[a-z]+"[^>]*aria-checked="true"/);
  assert.equal(offered(modelMenuHTML(cfg({ model: "opus[1m]" }), { models: LIST })).length, 5, "`efforts: null` — не сказано: усі");
  const none = modelMenuHTML(cfg({ model: "haiku", effort: null }), { models: LIST });
  assert.deepEqual(offered(none), []); assert.doesNotMatch(none, /Effort<\/div>/);
});

test("хто відповів — лише в підказці й назві кнопки; кнопка каже те, що вибрано", () => {
  const answered = { id: "claude-opus-5-6", name: "Opus 5.6" };
  const trigger = (h) => h.match(/<button[^>]*data-agm-menu="model"[^>]*>.*?<\/button>/)[0];
  const h = trigger(modelMenuHTML(cfg({ model: "opus" }), { answered }));
  assert.match(h, /<span class="ds-btn__label">Opus<\/span>/);
  assert.match(h, /data-tip="Answered: Opus 5\.6"/);
  assert.match(h, /aria-label="Opus\. Answered: Opus 5\.6"/);
  assert.match(trigger(modelMenuHTML(cfg({ held: { model: "sonnet" } }), { answered })), /data-tip="Sonnet · from the next turn\. Answered: Opus 5\.6"/);
  assert.doesNotMatch(trigger(modelMenuHTML(CONFIG)), /data-tip/);
  const long = trigger(modelMenuHTML(cfg({ model: "m" }), { models: { list: [{ value: "m", name: "A very long model name that will not fit anywhere", about: "", efforts: null }] } }));
  assert.match(long, /data-tip="A very long model name that will not fit anywhere"/, "обрізана назва — ціла в підказці");
  assert.match(long, /<span class="ds-btn__label">A very long model name ?…<\/span>/);
});

test("композер передає перелік і відповідь у меню моделі", () => {
  const p = composerParts({ config: CONFIG, models: LIST, answered: { id: "a", name: "Sonnet 5.6" } });
  assert.match(p.left, /data-value="opus\[1m\]"/);
  assert.match(p.left, /Answered: Sonnet 5\.6/);
});

test("меню режиму: наші підписи, без bypass і без значень поза UI_MODES, поточний — з `config.mode`", () => {
  const h = modeMenuHTML(CONFIG);
  for (const w of ["Ask", "Edits", "Plan", "Auto"]) assert.ok(h.includes(w), w);
  assert.doesNotMatch(h, /bypassPermissions/); assert.doesNotMatch(h, /Bypass/); assert.doesNotMatch(h, /data-value="default"/);
  assert.match(h, /aria-checked="true"[^>]*data-value="plan"/);
  assert.match(h, /<span class="ds-btn__label">Plan<\/span>/);
  assert.deepEqual([...UI_MODES], ["manual", "acceptEdits", "plan", "auto"]);
  assert.match(modeMenuHTML(cfg({ mode: "bypassPermissions" })), /<span class="ds-btn__label">Ask<\/span>/, "чужий режим показується як «Питати», не як bypass");
  assert.equal(modeMenuHTML(null), "");
  const empty = { sessionId: null, model: null, mode: null, effort: null, held: {}, pending: {} };      // чат ще не створено: меню видно, значень нема (F-2)
  const mh = modeMenuHTML(empty);
  assert.match(mh, /<span class="ds-btn__label">Mode<\/span>/); assert.doesNotMatch(mh, /data-agm-mode="manual"/, "режиму не вигадуємо");
  assert.match(modelMenuHTML(empty), /<span class="ds-btn__label">Model<\/span>/, "без моделі — просто «Модель», без підпису «за замовчуванням»");
});

test("режим «Авто»: постійна тиха позначка на кнопці (`data-agm-mode`), `aria-label` називає режим; інші режими позначки не мають", () => {
  const h = modeMenuHTML(cfg({ mode: "auto" }));
  assert.match(h, /data-agm-menu="mode"[^>]*data-agm-mode="auto"/); assert.match(h, /aria-label="Mode: Auto"/);
  assert.match(modeMenuHTML(CONFIG), /data-agm-mode="plan"/); assert.match(modeMenuHTML(CONFIG), /aria-label="Mode: Plan"/);
  assert.match(modeMenuHTML(cfg({ held: { mode: "auto" } })), /data-agm-mode="auto"/, "показаний режим (з наступного ходу) теж позначений");
  assert.match(modeMenuHTML(CONFIG), /data-tip="Plan"/, "назва є в підказці: у вузькій панелі під час ходу на кнопці лише значок");
  assert.match(modeMenuHTML(cfg({ held: { mode: "auto" } })), /data-tip="Auto · from the next turn"/);
  assert.doesNotMatch(modeMenuHTML(cfg({ mode: null })), /<button[^>]*data-agm-menu="mode"[^>]*data-tip/, "без значка слово на кнопці лишається, підказка зайва");
});

test("позначка «з наступного ходу» — лише для зміненого ПІД ЧАС ходу (`held`); вибране в спокої (`pending`) просто показано: наступний хід і так перший", () => {
  for (const patch of [{ held: { model: "sonnet" } }, { pending: { model: "sonnet" } }]) {
    const h = modelMenuHTML(cfg(patch));
    assert.match(h, /Sonnet/);
    assert.equal(/Sonnet · from the next turn/.test(h), !!patch.held, JSON.stringify(patch));
    assert.match(h, /aria-checked="true"[^>]*data-config="model" data-value="sonnet"/);
    assert.match(h, /aria-checked="false"[^>]*data-config="model" data-value="opus"/);
  }
  assert.doesNotMatch(modelMenuHTML(cfg({ pending: { model: "opus" } })), /from the next turn/);
  assert.doesNotMatch(modelMenuHTML(cfg({ model: null, pending: { model: "opus", effort: "max" } })), /from the next turn/, "розмову відкрито знову, нічого не працює: позначка лише розтягувала б кнопку");
  assert.doesNotMatch(modeMenuHTML(cfg({ pending: { mode: "auto" } })), /from the next turn/);
  assert.match(modelMenuHTML(cfg({ held: { effort: "max" } })), /Opus · from the next turn/, "відкладене зусилля теж позначає кнопку моделі (меню одне)");
  assert.match(modeMenuHTML(cfg({ held: { mode: "auto" } })), /Auto · from the next turn/);
});

test("композер: поле ДС без плейсхолдера (лише aria-label), меню з налаштувань, чипи пачки", () => {
  const h = composerHTML({ config: CONFIG, pins: [{ id: "p1", n: 3, text: "Make it " + EVIL }], text: "go", ready: true });
  clean(h);
  assert.match(h, /class="ds-reply[^"]*"/); assert.match(h, /data-agm="field"/);
  assert.match(h, /aria-label="Message to the agent"/); assert.match(h, /placeholder="Write to the agent"/);
  assert.match(h, /data-agm-act="batch-remove" data-pin="p1"/); assert.match(h, /#3 Make it/);
  assert.match(h, /data-agm-menu="model"/); assert.match(h, /data-agm-menu="mode"/);
  assert.doesNotMatch(h, DISABLED_SEND);
});

test("композер: відправка вимкнена без готового середовища чи без вмісту; пачка без тексту відправляється", () => {
  assert.match(composerHTML({ ready: false, text: "go" }), DISABLED_SEND);
  assert.match(composerHTML({ ready: true, text: "  " }), DISABLED_SEND);
  assert.doesNotMatch(composerHTML({ ready: true, text: "", pins: [{ id: "p", n: 1 }] }), DISABLED_SEND);
});

test("композер під час ходу: «Стоп» ПОРУЧ із «Відправити» (відправка ставить наступну пачку в чергу)", () => {
  const h = composerHTML({ ready: true, running: true, text: "next" });
  assert.match(h, /data-agm-act="cancel"/); assert.doesNotMatch(h, DISABLED_SEND); assert.match(h, /data-agm-act="send"/);
  assert.doesNotMatch(composerHTML({ ready: true, running: false, text: "x" }), /data-agm-act="cancel"/);
  assert.match(composerHTML({ ready: true, text: "x", externalWorking: true }), /data-tip="Send\. An agent is already working in your own window/);
  assert.match(composerHTML({ ready: true, text: "x", pins: [{ id: "p", n: 1 }], externalWorking: true }), /data-tip="Send\. An agent is already working in your own window/);
  assert.doesNotMatch(composerHTML({ ready: true, text: "x" }), /already working/);
});

test("чипи: порожня пачка — нічого", () => { assert.equal(chipsHTML([]), ""); assert.equal(chipsHTML(null), ""); });

test("чип пінa, якого знімок ще не знає (без номера): без бульбашки й без «#?»; з номером — бульбашка агента й початок тексту", () => {
  const h = chipsHTML([{ id: "p1", n: null, text: "Make it blue" }, { id: "p2", n: 4, text: "Two" }]);
  assert.doesNotMatch(h, /#\?/); assert.doesNotMatch(h, /#null|#undefined/);
  const [first, second] = h.split('<span class="ds-chip ds-chip--item"').slice(1);
  assert.doesNotMatch(first, /ds-bubble/, "без номера бульбашки нема");
  assert.match(first, /ds-chip__label" data-tip-overflow>Make it blue</);
  assert.match(second, /<span class="ds-bubble ds-bubble--agent"><svg[^>]*>.*<span class="ds-bubble__n">4<\/span>/, "номер — бульбашка агента (силует логотипа)");
  assert.match(second, /ds-chip__label" data-tip-overflow>Two</, "номер у тексті чипа не повторюється");
  assert.match(first, /aria-label="Remove from the batch: Make it blue"/); assert.match(second, /aria-label="Remove from the batch: #4 Two"/);
  assert.match(second, /data-agm-act="batch-remove" data-pin="p2"/, "дія — на «×», сам чип не кнопка");
  assert.match(chipsHTML([{ id: "p3", n: 5, text: "x".repeat(60) }]), new RegExp(`ds-chip__label" data-tip-overflow>x{23}…<`), "довгий текст у чипі обрізано (чип не росте за рядок)");
  assert.match(chipsHTML([{ id: "p4", n: 6, text: "" }]), /data-tip-overflow>…</, "порожній текст — трикрапка, чип не кидає");
});

test("композер ДС: група чипів із назвою, поле, смуга; «Стоп» перед кнопкою відправки; без пачки шапки нема; дії лишились `data-agm-act`", () => {
  const h = composerHTML({ pins: [{ id: "p1", n: 1, text: "A" }], text: "", ready: true, running: true });
  assert.match(h, /^<div class="agc-cwrap"><div class="agc-queue-slot" data-cp="queue"><\/div><div class="ds-composer" role="group" aria-label="Agent composer" data-agm="composer"><div class="ds-composer__head"><div class="ds-composer__lead" data-cp="chips"><div class="ds-composer__chips" role="group" aria-label="Pin batch">/);
  assert.ok(h.indexOf('data-agm-act="cancel"') < h.indexOf('data-agm-act="send"'), "«Стоп» стоїть перед відправкою");
  assert.match(h, /<div class="ds-composer__bar"><div class="ds-composer__l" data-cp="left"><\/div><div class="ds-composer__r" data-cp="right">/, "лівий слот порожній: місце вибору не резервується");
  assert.doesNotMatch(composerHTML({ pins: [], ready: true }), /ds-composer__chips/, "без пачки групи чипів нема (слот порожній)");
  assert.doesNotMatch(h, /agc-composer|agc-chips|agc-bar/, "старих класів нема");
});

test("рядок черги за задачею називає чат, чий хід триває (назва; без назви — слово з переліку); за слотом лишає старий підпис", () => {
  const named = queueRowHTML({ state: "queued", reason: "task", pins: ["a"], waitingFor: { chat: "a-1", title: "Fix the header " + EVIL } });
  clean(named);
  assert.match(named, /Queued after the conversation “Fix the header/); assert.doesNotMatch(named, /still working on this task/);
  assert.match(queueRowHTML({ state: "queued", reason: "task", pins: [], waitingFor: { chat: "a-1", title: "  " } }), /Queued after the conversation “Untitled”/);
  assert.match(queueRowHTML({ state: "queued", reason: "task", pins: [], waitingFor: null }), /Waiting: an agent is still working on this task/);
  assert.match(queueRowHTML({ state: "queued", reason: "slot", pins: [], waitingFor: { chat: "a-1", title: "X" } }), /free slot/);
  assert.doesNotMatch(queueRowHTML({ state: "queued", reason: "slot", pins: [], waitingFor: { chat: "a-1", title: "X" } }), /“X”/);
});

test("рядок черги: «У черзі · N», причина, зняття; не в черзі — порожньо", () => {
  const q = queueRowHTML({ state: "queued", reason: "task", pins: ["a", "b"] });
  assert.match(q, /Queued · 2/); assert.match(q, /still working/); assert.match(q, /queue-cancel/);
  assert.match(queueRowHTML({ state: "queued", reason: "slot", pins: [] }), /free slot/);
  assert.doesNotMatch(queueRowHTML({ state: "queued", reason: "slot", pins: [] }), /Queued ·/);
  assert.equal(queueRowHTML({ state: "running" }), "");
  assert.equal(queueRowHTML(null), "");
});

// карта A1 `describe()`: `options` — РЯДКИ видів кнопок (не обʼєкти)
const PERM = { request: "r1", what: "run", target: "ls " + EVIL, options: ["allow_once", "allow_always", "reject_once"], tool: "mcp__server__tool_x" };

test("картка дозволу: лише запропоновані кнопки, ціль екранована, сирих імен інструментів немає", () => {
  const all = permissionCardHTML(PERM);
  clean(all);
  for (const k of ["allow_once", "allow_always", "reject_once"]) assert.match(all, new RegExp(`data-option="${k}"`));
  for (const w of [">Allow<", ">Always<", ">Reject<"]) assert.ok(all.includes(w), w);
  assert.match(all, /data-tip="Always this exact command" aria-label="Always this exact command"/);
  assert.match(permissionCardHTML({ ...PERM, what: "edit" }), /aria-label="Always for this"/);
  assert.doesNotMatch(all, /tool_x/);
  assert.doesNotMatch(all, /agc-card__hint|folder|path/i, "«Завжди» не обіцяє шляху чи теки й підпису не має");
  const some = permissionCardHTML({ ...PERM, options: ["allow_once", "bypass"] });
  assert.match(some, /allow_once/); assert.doesNotMatch(some, /allow_always|reject_once|bypass/);
  assert.match(permissionCardHTML({ ...PERM, answered: "reject_once" }), /Rejected/);
  assert.match(permissionCardHTML({ ...PERM, outside: true }), /Outside this task/);
});

test("картка дозволу: відповідь «в дорозі» — кнопок уже нема, підсумку ще нема; прототипні імена (`constructor`) не валять розмітку (M1)", () => {
  const h = permissionCardHTML({ ...PERM, answered: "pending" });
  assert.doesNotMatch(h, /data-agm-act="perm"/); assert.doesNotMatch(h, /agc-card__done/);
  for (const k of ["constructor", "__proto__", "toString"]) {
    assert.doesNotThrow(() => permissionCardHTML({ ...PERM, what: k, options: [k, "allow_once"] }), k);
    const x = permissionCardHTML({ ...PERM, what: k, options: [k, "allow_once"] });
    assert.match(x, /Action/); assert.equal((x.match(/data-agm-act="perm"/g) || []).length, 1, k);
  }
});

test("картка дозволу з обрізаною командою: повна команда під розгортанням (екранована), «завжди» не пропонуємо", () => {
  const h = permissionCardHTML({ ...PERM, truncated: true, full: "delete-all " + EVIL });
  clean(h);
  assert.match(h, /<details class="agc-card__full">/); assert.match(h, /delete-all/);
  assert.doesNotMatch(h, /data-option="allow_always"/);
  assert.match(h, /data-option="allow_once"/);
  assert.doesNotMatch(permissionCardHTML(PERM), /<details/);
});

test("`ExitPlanMode`: «Завжди» нема (A1 `NEVER_ALWAYS`), текст плану екранований; довгий план — під «Показати все»", () => {
  const plan = "1. Fix the header " + EVIL;
  const h = permissionCardHTML({ ...PERM, what: "other", tool: "ExitPlanMode", target: plan, full: plan, truncated: false });
  clean(h);
  assert.doesNotMatch(h, /data-option="allow_always"/); assert.match(h, /data-option="allow_once"/); assert.match(h, /data-option="reject_once"/);
  assert.match(h, /Fix the header/); assert.doesNotMatch(h, /<details/);
  const long = permissionCardHTML({ ...PERM, what: "other", tool: "ExitPlanMode", target: "1. Fix", full: "1. Fix the header " + EVIL + " and more", truncated: true });
  clean(long);
  assert.match(long, /<details class="agc-card__full"><summary>Show all<\/summary>/); assert.match(long, /and more/);
  assert.doesNotMatch(long, /data-option="allow_always"/);
});

test("картка `other` несе `full` (JSON входу) і `truncated`: розгортання «Показати все» (команда й адреса — «Показати всю команду»); «Завжди» зникає, коли людина не бачить усього (`truncated`, `overflow`)", () => {
  const other = { ...PERM, what: "other", tool: "mcp__mail__send", target: "mcp__mail__send {}", full: '{"to":"x"}', truncated: true };
  const h = permissionCardHTML(other);
  assert.match(h, /<summary>Show all<\/summary>/); assert.doesNotMatch(h, /Show the full command/); assert.doesNotMatch(h, /data-option="allow_always"/);
  assert.match(permissionCardHTML({ ...PERM, truncated: true, full: "x" }), /<summary>Show the full command<\/summary>/);
  assert.match(permissionCardHTML({ ...other, truncated: false }), /data-option="allow_always"/, "коротке й видиме все — «Завжди» є");
  assert.doesNotMatch(permissionCardHTML({ ...other, truncated: false, overflow: true }), /data-option="allow_always"/, "довше за ліміт: людина бачить не все");
  assert.doesNotMatch(permissionCardHTML({ ...other, truncated: false, full: undefined }), /<details/);
});

test("картка «поза задачею» лишає позначку й для `other` та `ExitPlanMode`", () => {
  assert.match(permissionCardHTML({ ...PERM, what: "other", outside: true }), /Outside this task/);
});

test("картка питання: значення лише з варіантів, власна відповідь окремим полем, усе екрановано", () => {
  const h = askCardHTML({ request: "q1", message: EVIL, questions: [{ key: "question_0", label: EVIL, custom: true, options: [{ value: "a", label: EVIL }] }, { key: "question_1", label: "Pick", multi: true, options: [{ value: "x", label: "X" }] }] });
  clean(h);
  assert.match(h, /<fieldset class="agc-q" data-key="question_0" data-multi="0">/); assert.match(h, /type="checkbox"/); assert.match(h, /class="agc-custom"/);
  assert.match(h, /ask-accept/); assert.match(h, /ask-decline/);
  assert.match(askCardHTML({ request: "q", questions: [], answered: "accept" }), /Answer sent/);
});

test("картка питання: значення поля — ПЕРВІСНИЙ підпис (`value`), показується очищений `label`; багатовибір — прапорці", () => {
  const h = askCardHTML({ request: "q1", questions: [{ key: "question_0", label: "Pick", multi: true, custom: true, options: [{ value: "Round\u202e (rec.)", label: "Round (rec.)" }] }] });
  assert.match(h, /type="checkbox"[^>]*value="Round\u202e \(rec\.\)"/); assert.match(h, /<span>Round \(rec\.\)<\/span>/);
});

test("картка питання: імʼя групи радіо несе id запиту — радіо двох карток не зливаються в одну групу; відповідь «в дорозі» — без кнопок", () => {
  const q = (request) => askCardHTML({ request, questions: [{ key: "question_0", label: "Pick", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }] });
  const names = (h) => [...h.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(names(q("r1")), ["agc-q-r1-0", "agc-q-r1-0"]);
  assert.notDeepEqual(names(q("r1")), names(q("r2")));
  assert.match(askCardHTML({ request: "x" + EVIL, questions: [{ key: "k", label: "L", options: [{ value: "a", label: "A" }] }] }), /name="agc-q-x&lt;img/);
  const pending = askCardHTML({ request: "r1", questions: [], answered: "pending" });
  assert.doesNotMatch(pending, /data-agm-act/); assert.doesNotMatch(pending, /agc-card__done/);
});

test("«Працює…»: підпис, дія й місце; без дії — лише підпис", () => {
  const w = workingHTML({ kind: "edit", title: "Edit " + EVIL, where: "index.html" });
  clean(w);
  assert.match(w, /Working…/); assert.match(w, /Editing/); assert.match(w, /index\.html/);
  assert.doesNotMatch(workingHTML(null), /agc-work__what/);
  assert.doesNotMatch(workingHTML({ kind: "weird" }), /agc-work__what/, "інструмент без свого імені другого «Працює» не дає");
  for (const k of ["constructor", "__proto__", "toString"]) { assert.doesNotThrow(() => workingHTML({ kind: k }), k); assert.doesNotMatch(workingHTML({ kind: k }), /agc-work__what/); }
});

test("поки запит чи питання без відповіді, рядка «Працює…» нема: агент не працює, а чекає; відповіли — повертається", () => {
  const ask = { type: "ask", request: "q1", questions: [{ key: "k", label: "L", options: [{ value: "a", label: "A" }], multi: false }] };
  const perm = { type: "permission", request: "p1", tool: "Bash", what: "run", target: "ls", options: ["allow_once", "reject_once"] };
  for (const [req, done] of [[perm, { type: "permission.done", request: "p1", outcome: "allow_once" }], [ask, { type: "ask.done", request: "q1", outcome: "accept" }]]) {
    const c = newChat();
    const running = { type: "tool", id: "t1", kind: "other", title: "mcp__x__y", status: "in_progress", locations: [] };
    for (const ev of [{ type: "user", text: "go", pins: [] }, { type: "turn", phase: "start" }, running, req]) applyEvent(c, ev);
    assert.doesNotMatch(chatHTML(c), /agc-work/, req.type);
    applyEvent(c, { ...running, id: "t2" });                     // паралельний інструмент: відповіді все ще чекають
    assert.doesNotMatch(chatHTML(c), /agc-work/, req.type + " + tool");
    applyEvent(c, done);
    assert.match(chatHTML(c), /agc-work__t">Working…/, req.type + " answered");
    assert.doesNotMatch(chatHTML(c), /agc-work__what/);
  }
});

test("«Працює…»: внутрішня назва інструмента (`mcp__…`, `сервер.дія`) не друкується — лише слово дії та місце", () => {
  for (const title of ["mcp__deai__flow_edit", "deai.flow_edit", "deai-flow-edit"]) {
    const w = workingHTML({ kind: "edit", title, where: "index.html" });
    assert.doesNotMatch(w, /mcp__|deai|flow_edit/, title); assert.match(w, /Editing: index\.html/); assert.match(w, /Editing/);
  }
  assert.match(workingHTML({ kind: "execute", title: "ls -la" }), /Running: ls -la/);
});

test("«Деталі»: інструменти без сирих імен, роздуми всередині, службові згорнуті не рахуються", () => {
  const rows = [
    { kind: "tool", tool: "execute", title: "ls -la", status: "completed", fold: false },
    { kind: "tool", tool: "other", title: "mcp__deai__heartbeat", status: "completed", fold: true },
    { kind: "thought", text: "thinking " + EVIL },
    { kind: "tool", tool: "edit", title: "Edit file", status: "stopped", fold: false },
  ];
  const h = detailsHTML(rows);
  clean(h);
  assert.match(h, /Details · 3/); assert.match(h, /ls -la/); assert.match(h, /stopped/);
  assert.doesNotMatch(h, /heartbeat/); assert.doesNotMatch(h, /execute/);
  assert.equal(detailsHTML([{ kind: "tool", fold: true, title: "x" }]), "");
});

test("«Деталі»: внутрішні назви (`mcp__сервер__дія`, `сервер.дія`) замінює слово дії; звичайні назви лишаються; прототипні види не валять", () => {
  const h = detailsHTML([
    { kind: "tool", tool: "edit", title: "mcp__deai__flow_edit", status: "completed", fold: false },
    { kind: "tool", tool: "search", title: "deai.comments", status: "completed", fold: false },
    { kind: "tool", tool: "constructor", title: "mcp__x__y", status: "completed", fold: false },
    { kind: "tool", tool: "read", title: "Read a.css", status: "completed", fold: false },
  ]);
  assert.doesNotMatch(h, /mcp__|deai|flow_edit|comments/);
  assert.match(h, /agc-tool__title">Editing</); assert.match(h, /agc-tool__title">Searching</); assert.match(h, /agc-tool__title">Working</); assert.match(h, /Read a\.css/);
});

test("кінець ходу: помилка — один рядок; зупинено; результати по пінах із «Повторити» лише для повернених", () => {
  const user = { kind: "user", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", n: 2, text: "Two " + EVIL }, { id: "c", n: 3, text: "Three" }] };
  const h = turnEndHTML({ kind: "turnEnd", results: { a: "done", b: "back", c: "question" } }, user);
  clean(h);
  assert.match(h, /Closed/); assert.match(h, /Back in the batch/); assert.match(h, /A question for you/);
  assert.equal((h.match(/data-agm-act="retry"/g) || []).length, 1);
  assert.match(h, /data-agm-act="retry" data-pin="b"/);
  const err = turnEndHTML({ kind: "turnEnd", error: { errKind: "auth", text: "401" } }, user);
  assert.equal((err.match(/role="alert"/g) || []).length, 1); assert.match(err, /not signed in/); assert.doesNotMatch(err, /agc-results/);
  assert.doesNotMatch(err, /401/, "сирий текст адаптера не друкуємо");
  assert.match(turnEndHTML({ kind: "turnEnd", cancelled: true }, user), /Stopped/);
  assert.match(turnEndHTML({ kind: "turnEnd", results: {} }, { kind: "user", pins: [] }), />Done</);
});

test("помилка ходу не друкує текст адаптера ні для якого виду: імена винятків і внутрішні коди лишаються поза UI (I8)", () => {
  const user = { kind: "user", pins: [] };
  for (const [errKind, text] of [["process", "OSError"], ["process", "chat did not open"], ["protocol", "-32603 Internal error"], ["gone", "-32002 missing"], ["limit", "429 rate_limit"], ["billing", "402"], ["auth", "401"], ["weird", "TypeError"]]) {
    const turn = turnEndHTML({ kind: "turnEnd", error: { errKind, text } }, user);
    const msg = messageHTML({ kind: "error", errKind, text });
    for (const h of [turn, msg]) { assert.ok(!h.includes(text), `${errKind}: ${text}`); assert.doesNotMatch(h, /agc-turn__why/); }
  }
  for (const k of ["constructor", "__proto__", "toString"]) {
    assert.doesNotThrow(() => turnEndHTML({ kind: "turnEnd", error: { errKind: k } }, user), k);
    assert.match(messageHTML({ kind: "error", errKind: k }), /Communication error/, k);
  }
});

test("«Агент мовчить»: «Зупинити» і «Чекати далі», після вибору кнопок нема", () => {
  const h = silentCardHTML({ kind: "silent", minutes: 20, dismissed: false });
  assert.match(h, /silent for 20 min/); assert.match(h, /data-agm-act="cancel"/); assert.match(h, /silent-wait/);
  assert.doesNotMatch(silentCardHTML({ kind: "silent", minutes: 20, dismissed: true }), /data-agm-act/);
});

test("збій процесу: «Перезапустити»", () => { assert.match(crashCardHTML(), /data-agm-act="restart"/); });

test("повідомлення: текст дизайнера й агента екрановано; номери пінів", () => {
  const u = messageHTML({ kind: "user", text: EVIL, pins: [{ id: "p", n: 4, text: EVIL }] });
  clean(u); assert.match(u, /ds-bubble__n">4</); assert.match(u, /agc-ubr__t">&lt;img/);
  clean(messageHTML({ kind: "text", text: EVIL }));
  clean(messageHTML({ kind: "error", errKind: "limit", text: EVIL }));
  assert.match(messageHTML({ kind: "error", errKind: "weird" }), /Communication error/);
});

test("повідомлення ходу, що йде: пін, змінений після відправки, має позначку «змінено після відправки»; чужі піни й завершений хід — ні", () => {
  const c = newChat();
  for (const ev of [{ type: "user", text: "go", turn: "t1", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", n: 2, text: "Two" }] }, { type: "turn", phase: "start" }]) applyEvent(c, ev);
  const h = chatHTML(c, { edited: ["b"] });
  assert.equal((h.match(/agc-ubr__edit/g) || []).length, 1);
  assert.match(h, /Two<\/span><span class="agc-ubr__edit">edited after sending<\/span>/);
  assert.doesNotMatch(chatHTML(c, { edited: [] }), /agc-ubr__edit/); assert.doesNotMatch(chatHTML(c), /agc-ubr__edit/);
  applyEvent(c, { type: "turn", phase: "end", results: {} });
  assert.doesNotMatch(chatHTML(c, { edited: ["b"] }), /agc-ubr__edit/, "хід завершено: позначки нема (пін знову в пачці)");
  const d = newChat();
  for (const ev of [{ type: "user", text: "old", turn: "t0", pins: [{ id: "b", n: 2, text: "Two" }] }, { type: "turn", phase: "end", results: {} },
    { type: "user", text: "new", turn: "t1", pins: [{ id: "c", n: 3, text: "Three" }] }, { type: "turn", phase: "start" }]) applyEvent(d, ev);
  assert.doesNotMatch(chatHTML(d, { edited: ["b"] }), /agc-ubr__edit/, "лише повідомлення ходу, що йде");
});

test("чат: службові рядки злито в «Деталі», «Працює…» поки хід іде, збій — картка, результати — по пінах", () => {
  const c = newChat();
  for (const ev of [
    { type: "user", text: "hi", pins: [{ id: "a", n: 1, text: "One" }] }, { type: "turn", phase: "start" },
    { type: "tool", id: "t1", kind: "read", title: "Read a.html", status: "completed", locations: [] },
    { type: "text", id: "x", text: "Done." },
    { type: "tool", id: "t2", kind: "edit", title: "Edit a.html", status: "in_progress", locations: ["a.html"] },
    { type: "thought", id: "m", text: "hmm" },
  ]) applyEvent(c, ev);
  const h = chatHTML(c);
  assert.equal((h.match(/<details class="agc-details">/g) || []).length, 2, "службові рядки по обидва боки тексту — два блоки");
  assert.match(h, /Working…/); assert.match(h, /Editing/); assert.match(h, /Done\./);
  applyEvent(c, { type: "turn", phase: "end", results: { a: "done" } });
  applyEvent(c, { type: "state", state: "error" });
  const h2 = chatHTML(c);
  assert.doesNotMatch(h2, /Working…/); assert.match(h2, /data-agm-act="restart"/); assert.match(h2, /Closed/);
});

test("коди помилок маршрутів → i18n; сирий код не показуємо", () => {
  assert.match(errorText("busy"), /already working/); assert.match(errorText("updating"), /canvas is updating/); assert.doesNotMatch(errorText("updating"), /updating"|error/); assert.match(errorText("runtime-not-ready"), /not ready/); assert.match(errorText("ui-token"), /reload the page/);
  for (const [code, re] of [["limit", /slots are taken/], ["empty", /Nothing to send/], ["no-chat", /wasn't found/], ["not-found", /wasn't found/], ["process", /stopped/], ["auth", /not signed in/]]) assert.match(errorText(code), re, code);
  for (const code of ["bad-config", "bad-option", "bad-answer", "bad-way", "foreign-origin", "body-too-large", "init"]) assert.equal(errorText(code), "The action failed", code);
  assert.equal(errorText("weird-code"), "The action failed");
  assert.equal(errorText(undefined), "The action failed");
  for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty"]) assert.equal(errorText(k), "The action failed", k);   // M1: ім'я з прототипу не ключ
  assert.match(errorText("task-missing"), /task folder was not found/); assert.match(errorText("answer-incomplete"), /Answer every question/);
  assert.equal(errorText("install-busy"), "The action failed", "маршруту встановлення нема: його код — звичайна невідома відмова");
});

test("рядок помилки дії екранує, а не вирізає символи: апостроф англійського рядка лишається (M2)", () => {
  assert.match(errorLineHTML("no-chat"), /The conversation wasn't found/);
  assert.match(errorLineHTML("no-chat"), /role="alert"/);
  assert.match(errorLineHTML("whatever"), /The action failed/);
});

test("кожен вид `error.kind` має людське речення без коду й без тексту помилки; `task-missing` — «Папку задачі не знайдено» (дій нема: спека їх не дає)", () => {
  const user = { kind: "user", pins: [] };
  const want = { auth: /not signed in/, limit: /usage limit/, billing: /billing problem/, process: /agent stopped/, gone: /can no longer be opened/, "task-missing": /task folder was not found/ };
  for (const [kind, re] of Object.entries(want)) {
    const turn = turnEndHTML({ kind: "turnEnd", error: { errKind: kind, text: "RAW-" + kind } }, user);
    const row = messageHTML({ kind: "error", errKind: kind, text: "RAW-" + kind });
    for (const h of [turn, row]) { assert.match(h, re, kind); assert.doesNotMatch(h, /RAW-|task-missing|errKind/, kind); }
  }
  assert.match(turnEndHTML({ kind: "turnEnd", error: { errKind: "protocol" } }, user), /Communication error/, "хід, що закінчився помилкою протоколу, — речення");
  assert.doesNotMatch(messageHTML({ kind: "error", errKind: "task-missing" }), /data-agm-act/, "кнопки спека не дає");
});

test("окрема помилка `protocol` (не завершила хід) нічого не показує; `gone` з повтору журналу — історія, без «Видалити»; жива `gone` — з «Видалити»", () => {
  assert.equal(messageHTML({ kind: "error", errKind: "protocol", text: "-32603" }), "");
  const replayed = messageHTML({ kind: "error", errKind: "gone", replay: true });
  assert.match(replayed, /can no longer be opened/); assert.doesNotMatch(replayed, /chat-delete-ask/);
  assert.match(messageHTML({ kind: "error", errKind: "gone", replay: false }), /chat-delete-ask/);
});

test("збій у повторі: хід закрито хабом (`state: failed`, `error: process`) — рядок збою в історії, не «Працює…» і не «Перезапустити»", () => {
  const c = newChat();
  for (const ev of [{ type: "history", phase: "reload" }, { type: "user", text: "go", turn: "t1", replay: true, pins: [{ id: "a", n: 1, text: "One" }] }, { type: "turn", phase: "start", id: "t1", replay: true },
    { type: "tool", id: "x", kind: "edit", title: "Edit", status: "stopped", replay: true }, { type: "turn", phase: "end", id: "t1", state: "failed", error: "process", results: {}, replay: true }]) applyEvent(c, ev);
  const h = chatHTML(c);
  assert.match(h, /The agent stopped/); assert.match(h, /stopped<\/span>/); assert.doesNotMatch(h, /Working…|data-agm-act="restart"/);
});

test("міст дозволів не зміг спитати (A8): один видимий рядок на хід поза «Деталями»; лише для невдалого інструмента з цим текстом; новий хід — свій рядок", () => {
  const DENY = "Deai could not ask the designer";
  const turn = (id, tools) => [{ type: "user", text: "go", turn: id }, { type: "turn", phase: "start", id },
    ...tools.flatMap(([tid, status, tail]) => [{ type: "tool", id: tid, kind: "edit", title: "Edit a.html", status: "in_progress", tail: "" }, { type: "tool", id: tid, kind: "edit", title: "Edit a.html", status, tail }]),
    { type: "turn", phase: "end", id, state: "completed", results: {} }];
  const build = (...evs) => { const c = newChat(); for (const ev of evs.flat()) applyEvent(c, ev); return chatHTML(c); };
  const lines = (h) => h.split("Deai could not ask you for permission").length - 1;
  const one = build(turn("t1", [["x", "failed", DENY], ["y", "failed", DENY]]));
  assert.equal(lines(one), 1, "дві відмови в одному блоці «Деталі» — один рядок");
  assert.doesNotMatch(one.replace(/<details[\s\S]*?<\/details>/g, ""), /Edit a\.html/);
  assert.match(one.replace(/<details[\s\S]*?<\/details>/g, ""), /Deai could not ask you for permission/, "рядок стоїть поза блоком «Деталі»");
  const split = build([{ type: "user", text: "go", turn: "t1" }, { type: "tool", id: "a", kind: "edit", title: "Edit", status: "failed", tail: DENY }, { type: "text", id: "m1", text: "Trying again" },
    { type: "tool", id: "b", kind: "edit", title: "Edit", status: "failed", tail: DENY }]);
  assert.equal(lines(split), 1, "дві відмови в двох блоках «Деталі» одного ходу — теж один рядок");
  assert.equal(lines(build(turn("t1", [["x", "completed", DENY]]))), 0, "успішний інструмент, що лише цитує текст, — не відмова моста");
  assert.equal(lines(build(turn("t1", [["x", "failed", "Permission denied"]]))), 0);
  assert.equal(lines(build(turn("t1", [["x", "failed", DENY]]), turn("t2", [["z", "failed", DENY]]))), 2, "кожен хід має свій рядок");
});

test("текст ліміту й оплати радить дочекатись або змінити акаунт у терміналі (спека A8)", () => {
  const user = { kind: "user", pins: [] };
  for (const kind of ["limit", "billing"]) {
    const h = turnEndHTML({ kind: "turnEnd", error: { errKind: kind } }, user);
    assert.match(h, /wait or switch account in the terminal/, kind);
  }
});

test("«↑» композера — кругла без числа: піни, покладені в поле, видні чипами", () => {
  const n = composerHTML({ ready: true, pins: [{ id: "a", n: 1 }, { id: "b", n: 2 }, { id: "c", n: 3 }] });
  assert.match(n, /ds-btn--icon[^>]*aria-label="Send"/); assert.doesNotMatch(n, /<span class="ds-btn__label">\d/);
  const none = composerHTML({ ready: true, text: "x" });
  assert.match(none, /ds-btn--icon[^>]*aria-label="Send"/);
});

test("блок черги над композером: заголовок «У черзі · N» з ×, рядки пінів (номер і текст), причина без пінів", () => {
  const q = { state: "queued", reason: "task", pins: ["a", "b"] };
  const h = composerHTML({ ready: true, queued: q, queuedPins: [{ id: "a", n: 1, text: "One " + EVIL }, { id: "b", n: 2, text: "Two" }] });
  clean(h);
  assert.ok(h.indexOf("agc-queue") < h.indexOf('data-agm="composer"'), "блок черги стоїть над полем");
  assert.match(h, /<span class="agc-queue__n">Queued · 2<\/span>/); assert.match(h, /data-agm-act="queue-cancel"/);
  assert.equal((h.match(/class="agc-q-row"/g) || []).length, 2); assert.match(h, /agc-q-row__t">One &lt;img/);
  assert.doesNotMatch(composerHTML({ ready: true, queued: null }), /agc-queue"/, "слот черги порожній, самого блоку нема");
  assert.doesNotMatch(composerHTML({ ready: true, queued: { state: "running" } }), /agc-queue"/);
});

test("помилка «розмови вже не відкрити» (gone): без тексту адаптера, з «Видалити», без «Перезапустити»", () => {
  const h = messageHTML({ kind: "error", errKind: "gone", text: "-32002 " + EVIL });
  clean(h);
  assert.match(h, /can no longer be opened/); assert.match(h, /data-agm-act="chat-delete-ask"/); assert.doesNotMatch(h, /-32002/);
  assert.doesNotMatch(messageHTML({ kind: "error", errKind: "limit", text: "x" }), /chat-delete-ask/);
  const c = newChat();
  applyEvent(c, { type: "error", kind: "gone", text: "x" });
  applyEvent(c, { type: "state", state: "error" });
  assert.doesNotMatch(chatHTML(c), /data-agm-act="restart"/); assert.match(chatHTML(c), /chat-delete-ask/);
  applyEvent(c, { type: "state", state: "idle" });
  applyEvent(c, { type: "state", state: "error" });
  assert.match(chatHTML(c), /data-agm-act="restart"/, "після нового збою процесу «Перезапустити» повертається");
});

test("збій ДО ходу (`error gone` → `state error` → `turn end error:gone`, без `turn start` і без `user`) — ОДИН алерт, і він лишає «Видалити» (F-1)", () => {
  const c = [{ type: "error", kind: "gone", text: "x" }, { type: "state", state: "error" }, { type: "turn", phase: "end", error: "gone", state: "failed" }].reduce((a, e) => applyEvent(a, e), newChat());
  const h = chatHTML(c);
  assert.equal((h.match(/role="alert"/g) || []).length, 1, "один алерт, а не два");
  assert.match(h, /data-agm-act="chat-delete-ask"/);
  const d = [{ type: "turn", phase: "start" }, { type: "error", kind: "limit", text: "x" }, { type: "turn", phase: "end", error: "limit", state: "failed" }].reduce((a, e) => applyEvent(a, e), newChat());
  assert.equal((chatHTML(d).match(/role="alert"/g) || []).length, 1, "збій під час ходу — як і був: один підсумок");
  const e = [{ type: "error", kind: "limit", text: "x" }, { type: "turn", phase: "end", error: "auth", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  assert.equal((chatHTML(e).match(/role="alert"/g) || []).length, 2, "інший вид помилки — окремий збій, а не дубль");
  const pr = [{ type: "error", kind: "process", text: "x" }, { type: "state", state: "error" }, { type: "turn", phase: "end", error: "process", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  const ph = chatHTML(pr);
  assert.equal((ph.match(/role="alert"/g) || []).length, 1, "збій процесу до ходу — теж ОДИН алерт: картка збою з «Перезапустити» (M-1)");
  assert.match(ph, /data-agm-act="restart"/);
  const ps = [{ type: "error", kind: "process", text: "x" }, { type: "turn", phase: "end", error: "process", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  assert.equal((chatHTML(ps).match(/role="alert"/g) || []).length, 1, "без `state error` картки збою нема: лишається окремий рядок");
});

test("результати пінів: бульбашка з номером, текст, результат; питання — тон «ask»; без номера — лише силует", () => {
  const user = { kind: "user", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", text: "No number" }, { id: "c", n: 3, text: "Three" }] };
  const h = turnEndHTML({ kind: "turnEnd", results: { a: "done", b: "back", c: "question" } }, user);
  assert.equal((h.match(/class="ds-bubble /g) || []).length, 3);
  assert.match(h, /ds-bubble--ask[^]*Three/); assert.match(h, /ds-bubble__n">1</); assert.doesNotMatch(h, /ds-bubble__n">undefined|ds-bubble__n">null/);
});

test("кнопки місця в шапці композера: над острівцем — «У панель» і «Згорнути»; в панелі — «В острівець» лише де острівцевий композер можливий; дії — оболонки", () => {
  const isl = placeButtonsHTML({ place: "island" });
  assert.match(isl, /data-agm-act="place" data-place="panel"/); assert.match(isl, /To the panel/);
  assert.match(isl, /data-agm-act="collapse"/); assert.match(isl, /Collapse/);
  assert.ok(isl.indexOf('data-place="panel"') < isl.indexOf("collapse"), "«У панель» перед «Згорнути» (дошка, екран 2)");
  const pan = placeButtonsHTML({ place: "panel", canIsland: true });
  assert.match(pan, /data-agm-act="place" data-place="island"/); assert.match(pan, /To the island/);
  assert.equal(placeButtonsHTML({ place: "panel", canIsland: false }), "", "острівцевого композера нема — кнопки теж");
  assert.equal(placeButtonsHTML(), "", "типово — панель без острівця");
});

test("композер: шапка з кнопками місця є й БЕЗ чипів; без них і без пачки — композер як був (жодної шапки)", () => {
  const withBtn = composerHTML({ ready: true, place: "island", pins: [] });
  assert.match(withBtn, /data-cp="right"><button[^>]*data-agm-act="place"/, "кнопки місця — у смузі під полем"); assert.doesNotMatch(withBtn, /ds-composer__chips/, "порожня група чипів не оголошується читачеві");
  assert.match(composerHTML({ ready: true }), /data-cp="top"><\/div>/, "шапка без чипів порожня (у CSS тоді прихована)");
  assert.match(composerHTML({ ready: true, canIsland: true }), /data-place="island"/);
});

test("відправка композера: чип дозволяє, без чипів і тексту вимкнена, хід у черзі сам по собі її не вмикає", () => {
  const c = (o) => composerHTML({ ready: true, ...o });
  assert.doesNotMatch(c({ pins: [{ id: "a", n: 1, text: "x" }] }), DISABLED_SEND);
  assert.match(c({}), DISABLED_SEND);
  assert.match(c({ queued: { state: "queued", pins: [] } }), DISABLED_SEND, "хід у черзі сам по собі: нічого нового слати");
  assert.doesNotMatch(c({ queued: { state: "queued", pins: [] }, text: "hi" }), DISABLED_SEND, "з текстом — жива");
});

test("шматки композера (B2a): ті самі, з яких складено перше малювання; помилка відправки — у примітці з реченням, без сирого коду; поле — не шматок", () => {
  const o = { ready: true, pins: [{ id: "a", n: 1, text: "x" }], queued: null, error: "busy" };
  const p = composerParts(o), h = composerHTML(o);
  for (const k of ["queue", "chips", "top", "note", "right", "field"]) assert.ok(k in p, k);
  assert.ok(h.includes(p.field) && h.includes(p.right) && h.includes(p.chips) && h.includes(p.note));
  assert.match(p.note, /role="alert"/); assert.match(p.note, /already working/); assert.doesNotMatch(p.note, />busy</);
  assert.equal(composerParts({ ready: true }).note, "", "без помилки примітки нема");
  assert.match(h, /^<div class="agc-cwrap"><div class="agc-queue-slot" data-cp="queue"><\/div><div class="ds-composer" role="group" aria-label="Agent composer"/);
});

test("кожен код, яким сервер відмовляє у відправці (і мережевий збій без коду), має речення; сирого коду дизайнер не бачить ніколи", () => {
  for (const code of ["cancelled", "no-chat", "not-found", "task-missing", "limit", "empty", "busy", "updating", "runtime-not-ready", "bad-way", "bad-option", "bad-config", "bad-answer", "error", undefined, null]) {
    const x = errorText(code);
    assert.ok(typeof x === "string" && x.length > 5, String(code));
    if (code) assert.ok(x !== code && !/[a-z]+-[a-z]+/.test(x), `сирий код «${code}» у «${x}»`);
  }
  assert.match(errorText("cancelled"), /cancelled/);
});

test("H-4: поле свого тексту на картці питання названо й на екрані, не лише для читача", () => {
  setLang("en");
  const h = askCardHTML({ request: "q", questions: [{ key: "k", label: "L", options: [], multi: false, custom: true }], answered: null });
  assert.match(h, /<input class="agc-custom" type="text" maxlength="500" placeholder="Your own answer" aria-label="Your own answer">/);
});

test("крок картки: що зроблено з яким файлом чи командою — без назви інструмента; довгий шлях — імʼя файла, весь — у підказці", () => {
  assert.match(workingHTML({ kind: "edit", title: "Edit src/components/header/styles.css", where: "src/components/header/styles.css" }), /data-tip="src\/components\/header\/styles\.css">Editing: styles\.css</);
  assert.match(workingHTML({ kind: "read", title: "Read a.css", where: "a.css" }), />Reading: a\.css</);
  assert.match(workingHTML({ kind: "search", title: "Grep --ds-g" }), />Searching: --ds-g</);
});

test("меню моделі: модель не вибрана, а в переліку є `default` — рівні лише цього рядка; галочка моделі не з’являється", () => {
  const h = modelMenuHTML(cfg({ model: "", effort: null }), { models: LIST });
  assert.deepEqual(itemsOf(h, "effort"), ["low", "medium", "high"]);
  assert.doesNotMatch(h, /aria-checked="true"[^>]*data-config="model"/);
  assert.deepEqual(itemsOf(modelMenuHTML(cfg({ model: "claude-sonnet-4-5", effort: null }), { models: LIST }), "effort"), [...EFFORTS], "вибрана модель поза переліком рівнів `default` не бере");
});

test("`ambiguous-task` — своїми словами: і в картці невдалого читання, і в помилці дії; обіцяння перейменувати нема (назва id не міняє)", () => {
  assert.equal(errorText("ambiguous-task"), "A task with this number exists in two spaces.");
  assert.match(loadFailedHTML("ambiguous-task"), /A task with this number exists in two spaces\./);
  assert.match(loadFailedHTML("boom"), /The action failed/);
});
