// Контролер режиму агента («Тут»): тримає стан (середовище, спосіб, чат, пачка, текст композера), ходить у сервер через клієнт і віддає
// розмітку ЧАСТИНАМИ (шапка, тіло чату, композер) — кожна перемальовується окремо, щоб потік SSE не знищував меню, IME й прокрутку.
// Чистий: ні DOM, ні `window`; клієнт, планувальник опитування й довідники пінів приходять ззовні, тому весь потік перевіряється у node.
// `app.js` лише вставляє частини в панель, передає кліки (`act`) і не лізе в стан. Вихід агента — ненадійний текст: екранує розмітка.
// Синк після ходу (AI-коміт, GitLab, дашборд) робить СЕРВЕР для задачі ходу: тут його не викликаємо, інакше він пройшов би двічі.
import { idOfKey, isTeamKey, teamCommentHTML, teamMadeHTML } from "./agent-team-cards.js";
import { listenerOf } from "./agent-cards.js";
import { newChat, applyEvent, seedPending, openAsks, notWaiting, canSend, dismissSilent, partsFor, markAnswering } from "./agent-chat-model.js";
import { answersComplete } from "./agent-answers.js";
import { createDrafts, withoutSent } from "./agent-drafts.js";
import { isCommandText } from "./slash-menu.js";
import { createContextStore } from "./context-store.js";
import { HISTORY_PAGE, historyHTML, listed } from "./agent-history.js";
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { waysHTML, statusHTML, runtimeRowHTML, loadFailedHTML, composerHTML, composerParts, sentChoice, listMode, chatHTML, errorLineHTML, cardHeadHTML, cardEmptyHTML, threadHTML, threadInTurns, elsewhereHTML, permissionCardHTML, askCardHTML, cardNotesHTML, alwaysHTML, alwaysCount, ownWordsHTML, waitRowHTML, queuedHTML } from "./agent-views.js";

export const INIT_TRIES = 3;                                      // перше читання чатів і пачки: стільки спроб, між ними INIT_RETRY_MS
export const INIT_RETRY_MS = 2000;
const SEAM_WARNED = new Set();                                    // шов `DEAI_AGENT_CLAUDE_CMD` попереджає один раз на завантаження сторінки (спільна множина модуля; тести дають свою)
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const BATCH_EVERY = 5;
const PIN_TRIES = 20, PIN_WAIT_MS = 250;                           // запис піна коментатором: пʼять секунд, далі — відмова
export const POLL_MIN_MS = 1000;                                // `poll()` ходить на сервер не частіше, хто б його не кликав (ритм задає `agent-poll.js`)
const HIST_ACTS = new Set(["history", "history-back", "chat-new", "chat-open", "hist-del", "hist-del-no", "hist-del-yes", "hist-more"]);
const RELOAD_BATCH = new Set(["turn", "reset", "history"]);      // після них пачка на сервері могла змінитись (хід закінчився, повернулись піни)
const TABS = new Set(["chat", "cards"]);                 // стара вкладка («open», «work», «done») читається як «Картки»
const CHAT_ACTS = new Set(["send", "config", "restart", "chat-delete"]);   // дії, чий `not-found` означає «чату вже нема» (а не «запиту вже нема»)
/** Дії, що належать розмові на екрані (ревʼю C1, R-1): одні двері для всіх — розмова береться один раз і їде в запит, під перемиканням дія не йде,
 * а відповідь застосовується лише тоді, коли на екрані досі та сама розмова. Нову дію треба віднести сюди або в перелік `tests/agent-gate.test.mjs`. */
export const CHAT_ACTIONS = new Set(["send", "retry", "cancel", "queue-cancel", "config", "perm", "ask-accept", "ask-decline", "shrink", "restart", "chat-delete", "menu-open"]);
const CARD_ACTS = Object.freeze({ perm: "permission", "ask-accept": "ask", "ask-decline": "ask" });
const RELOAD_CHATS = (ev) => ev.type === "reset" || (ev.type === "history" && ev.phase === "reload");   // ринг перечитано: відкриті картки беремо з рядка чату наново
const sigOf = (b) => JSON.stringify({ p: b.pending, t: b.turns.map((x) => [x.id, x.state, x.pins, x.reason, x.waitingFor || null, x.card || null]), h: b.handed, n: [b.listener, b.listenerWho], l: b.last ? [b.last.id, b.last.state, b.last.results ?? null, b.last.pins ?? null] : null, e: b.edited });
const arr = (x) => (Array.isArray(x) ? x : []);
/** Останній завершений хід з відповіді сервера (B2b): `turns` у ній — лише ЖИВІ ходи, а завершений лежить у `last`; його результати дають галочки на пінах, без нього «зроблено» ніколи б не зʼявилось. */
const lastOf = (b) => (b.last && typeof b.last === "object" && !Array.isArray(b.last) ? b.last : null);
const batchFrom = (b) => ({ pending: arr(b.pending), turns: arr(b.turns), handed: arr(b.handed), listener: listenerOf(b.listener).state, listenerWho: listenerOf(b.listener).who,
  external: b.external === true, edited: arr(b.edited), last: lastOf(b) });

/** Контролер, створений для іншої задачі чи простору, не годиться: ключ `простір|задача` не збігається (`resetPerTaskState` мовчить про `currentTaskId` до кінця читань). */
export const isStale = (ctl, key) => !!ctl && ctl.key !== key;

/** Стеля тіла маршруту (`agent_routes.BODY_MAX`; рівність пінить тест). */
const BODY_MAX = 64 * 1024;
/** Стільки разів картка без розмови пробує відкритись сама. */
const OPEN_TRIES = 3;

export function createAgentMode({
  client, task, space = "", key = "", onChange = () => {}, onSendError = () => {}, onLostText = () => {}, drafts = createDrafts(), pinInfo = () => [], pinIds = () => null, pinThread = () => [], teamComment = () => null, onTeamReply = () => {}, onTeamResolve = async () => {}, onReopen = async () => true, settled = async () => {}, settleMs = 3000, author = () => "", onSaid = () => {}, newId = () => crypto.randomUUID(), takeRowDraft = () => "", snapMark = null, now = () => Date.now(),
  onIsland = () => null, tab = "cards", turnShot = null, contexts = createContextStore(), sleep = defaultSleep, onAnswered = () => {}, openedChats = new Set(), screen = () => null, warn = (...a) => console.warn(...a), warned = SEAM_WARNED,
}) {
  const st = {
    runtime: null, way: "outside", cards: null, rev: "", card: null, answering: new Set(), chatId: null, chats: [], chat: newChat(), openCmds: [], realCmds: new Set(), batch: batchFrom({}), text: key ? drafts.get(key) : "", error: null, sendError: null, stop: null,
    tab, counts: {}, cardsBusy: new Set(), asks: [], wanted: null, ownOff: false, models: null, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, polledAt: -Infinity,
  };
  let disposed = false;
  /** B3a: порожній перелік команд чату береться з відповіді `chats`. Подія `commands` від справжнього `init` (без позначки `opening`) його замінює, і відтоді цей чат більше не засівається, навіть коли перетин порожній (`realCmds`, за id чату). */
  const seedOpening = () => { if (!st.chat.commands.length && st.openCmds.length && !st.realCmds.has(st.chatId)) applyEvent(st.chat, { type: "commands", commands: st.openCmds }); };
  let flying = "";   // текст ЦІЄЇ відправки в дорозі (контролер шле одну за раз; відправки знятого контролера тієї ж задачі — не його)
  let dead = false;   // токен застарів: новий дає лише перезавантаження сторінки, тож контролер більше нічого не просить і рядок «оновіть сторінку» не зникає
  /* Знімок коментарів ОБОЛОНКИ на мить створення контролера міг бути ще від попередньої задачі (він скидається лише коли рамка перезавантажилась): перелік відкритих
     пінів вважаємо живим, лише коли знімок із того часу змінився. Без `snapMark` (тести) — завжди живий. */
  const mark0 = typeof snapMark === "function" ? snapMark() : undefined;
  const liveIds = () => (typeof snapMark === "function" && snapMark() === mark0 ? null : pinIds());
  const textKey = () => (st.card ? `${key}|${st.card.key}` : key);
  let insideTab = null;                                        // вкладка «Тут», поки спосіб «Зовні» (там лише перелік)
  if (st.text.trim()) st.tab = "chat";                        // набране в полі чату не ховаємо: перший погляд — там, де воно стоїть
  const ready = () => !!(st.runtime && st.runtime.ready);
  const usable = () => ready() && st.loaded;
  /* Рядок черги й торець капсули — про хід розмови на екрані; ходи інших розмов лише лічаться. */
  const ofScreen = (t) => !t.chat || t.chat === st.chatId;
  /* «Чат» показує лише ходи самих розмов: черга карток — на їхніх картках. */
  const chatTurns = () => st.batch.turns.filter((t) => t.state === "queued" && !t.card);
  const queued = () => chatTurns().findLast(ofScreen) || null;
  /** Решта черги ЦІЄЇ розмови, крім показаного ходу: перші слова кожного — щоб повідомлення, за яким стала команда, не виглядало загубленим. */
  const waiting = (shown) => chatTurns().filter((t) => ofScreen(t) && t !== shown).map((t) => t.text || pinInfo(t.pins || [])[0]?.text || t.context?.[0]?.label || "");
  /** Поле — команда (`/назва …` з переліку сервера): вона піде сама, пачка лишиться. */
  const commandNow = () => isCommandText(st.text, st.openCmds);
  /** Вибрані на макеті елементи цієї задачі (B3b). */
  const contextNow = () => (key ? contexts.get(key) : []);
  /* Запити, на які відповіли з цього вікна: перелік сервера ще може їх називати (опит, що вже був у дорозі), тут їх уже нема. */
  const answered = new Set();
  /* Недозаповнена відповідь на питання агента: ОДНА на запит (ключ — розмова й id), спільна для рядка переліку, відкритої картки, чату й картки над
     острівцем. `print` — саме питання: після `reset` id `r1` означає вже інше. Забувається, коли запит відповіли чи забрали. */
  const half = new Map();
  const questionOf = (row) => JSON.stringify([row.message || "", arr(row.questions).map((q) => [q.key, q.label, !!q.multi, !!q.custom, arr(q.options).map((o) => o.value)])]);
  const listedAsk = (chat, request) => arr(st.cards?.cards).map((c) => c?.request).find((q) => q && q.request === request && q.chat === chat);
  /** Рядок запиту, відповідь на який набирають: з розмови на екрані, інакше — з переліку карток. */
  const askedRow = (chat, request) => (chat === st.chatId && st.chat.byId.get("ask:" + request)) || askRowOf(listedAsk(chat, request));
  const askKey = (a) => `${a && a.chat}/${a && a.request}`;
  const titleOf = (chatId) => String(st.chats.find((c) => c && c.id === chatId)?.title || "");
  /** Щойно почата розмова в переліку ще без назви: називаємо першими словами її першого повідомлення — з розмови на екрані чи з її живого ходу. */
  const firstWords = (chatId) => {
    const said = chatId === st.chatId ? st.chat.rows.find((r) => r.kind === "user" && !r.command) : null;
    const turn = said || st.batch.turns.find((t) => t.chat === chatId && !t.card && !t.command);
    return turn ? turn.text || arr(turn.pins).map((p) => (typeof p === "string" ? pinInfo([p])[0]?.text : p.text))[0] || "" : "";
  };
  /** Відкриті запити ЦІЄЇ задачі (чужі задачі й простори ведуть тост і бейдж оболонки). */
  const taskAsks = () => st.asks.filter((x) => x && x.space === space && x.task === task && typeof x.chat === "string");
  /** Перший (найдавніший) запит задачі, якого самого на екрані нема: `shown` — розмови, чиї запити видно. */
  const elsewhere = (shown = new Set([st.chatId])) => {
    const a = taskAsks().find((x) => !shown.has(x.chat));
    if (!a) return null;
    const card = a.card || cardOfChat(a.chat);                                     // розмова картки називається її коментарем
    return card ? { chat: a.chat, card: true, title: keyPin(card)?.text || (cardNumber(card) ? `#${cardNumber(card)}` : "") } : { chat: a.chat, title: titleOf(a.chat) || firstWords(a.chat) };
  };
  /** «Стиснути зараз»: назва команди — лише з переліку сервера (за ключем підказки); чи можна й чому ні. */
  const shrinkCommand = () => st.openCmds.find((c) => c && c.hint === "shrink") || null;
  const canShrink = () => {
    if (st.chat.turnOpen || queued()) return { ok: false, why: "agmShrinkBusy" };
    return shrinkCommand() && st.chat.rows.some((r) => r.kind === "user" && !r.command) ? { ok: true } : { ok: false, why: "agmShrinkNothing" };
  };
  /** Вибране на картках, розмови яких нема на екрані: `ключ → {chat, values: {mode?, model?, effort?}}` — єдине місце, відкрита картка читає звідси.
   *  `chat` — розмова картки, яка вже була в мить вибору (лише вона прийме його, коли відкриється), чи `null`: тоді вибране їде тільки з віддачею з
   *  цього вікна, а розмова, яку почали деінде, лишає своє. Живе, доки не пішло з карткою чи коментар не закрили або видалили; «назад» його не губить.
   *  Перезавантаження забуває — тоді картка знову показує підвал. */
  const choices = new Map();
  /** Перелік карток, яким його малює вікно: ще не записаний режим картки — вже її власний (слово в рядку й «↑» з переліку). */
  const listCards = (v) => (v && choices.size ? { ...v, cards: arr(v.cards).map((c) => (choices.get(c?.card)?.values.mode ? { ...c, mode: choices.get(c.card).values.mode } : c)) } : v);
  /** Розмова картки є (за переліком чи з неї щойно віддали), а її рядок ще не прочитаний: з чим піде хід — невідомо, доки не прийде відповідь. */
  const unread = (card) => !card.row && !st.chatId && !!(card.sent || cardOf(card.key)?.chat);
  /** Налаштування відкритої картки — ті, що на кнопках: вони ж і йдуть із «↑». Картка без розмови бере підвал, з якого її відкрили, і своє вибране;
   *  непрочитана — лише відоме напевно (щойно віддане чи режим із переліку), без підвалу. */
  const cardConfig = (card) => ({ ...(st.chat.config || configOf(card.row) || (unread(card) ? { ...EMPTY_CONFIG, ...(card.sent || { mode: cardOf(card.key)?.mode || null }) } : { ...noChat(), ...card.footer })),
    ...(st.chatId ? {} : choices.get(card.key)?.values) });   // розмова, що не відкрилась, має свої налаштування в `card.row`
  /** Налаштування, які зараз на кнопках композера: відкритої картки чи розмови «Чату». */
  const shownConfig = () => (st.card ? cardConfig(st.card) : st.chat.config || configOf(rowOf()) || noChat());
  /** Що їде з кожним ходом і карткою: рівно намальоване. «Зовні» нічого з цього не несе. */
  const chosen = () => (st.way === "inside" ? sentChoice(shownConfig(), st.models) : {});
  /** Власні режими карток для віддачі з переліку — читаються наново в мить віддачі: щойно вибране в картці перелік вікна може ще не знати.
   *  «Зовні» (`footer` нема) режимів нема. */
  async function ownModes(footer) {
    if (!footer) return new Map();
    const v = await client.taskGet(task, "cards?rev=").catch(() => null);
    return new Map(arr(listCards(Array.isArray(v?.cards) ? v : st.cards)?.cards).map((c) => [c.card, c.mode]));
  }
  /** Параметри композера (`null`, коли його показувати нема чого: не «Тут» чи середовище не готове). */
  /** Свої повідомлення «Чату», що чекають за карткою в роботі: вони стоять у розмові, а не рядком над полем. */
  /** Розмови, чиї запити видно в композерному виді: розмова на екрані; під переліком розмов — жодна. */
  const onScreen = () => new Set([...(st.history ? [] : [st.chatId]), onIsland()]);
  const behindCard = () => (!st.card && running()?.card ? chatTurns().filter(ofScreen) : []);
  /** Хід відкритої картки урвано чи її знято з причиною: «↑» її поля й порожнім віддає картку знову, як «↑» на рядку. */
  const again = () => { const c = st.card && arr(st.cards?.cards).find((x) => x.card === st.card.key); return !!c && (c.state === "returned" || (c.state === "open" && !!(c.reason || c.unsent))); };
  const composerOptsOf = ({ place = "panel", canIsland = false, pick = null } = {}) => {
    if (st.way !== "inside" || !usable()) return null;
    const q = queued();
    /* Хто відповів: кінець ходу цієї розмови новіший за її рядок; картка без розмови — те, що сказав перелік. */
    const who = () => ({ models: st.models, answered: st.chat.answered || rowOf()?.answered || (st.card ? cardOf(st.card.key)?.model : null) || null });
    if (st.card) {
      return { ...who(), usage: st.chat.usage, ownOff: st.ownOff, config: shownConfig(), pins: [], text: st.text, ready: true, running: st.chat.turnOpen, queued: q, queuedPins: q ? pinInfo(q.pins || []) : [], place: "panel", canIsland: false,
        context: [], error: st.sendError || "", rate: st.chat.usage ? st.chat.usage.rate : null, card: { n: keyPin(st.card.key)?.n ?? cardOf(st.card.key)?.n ?? "", team: isTeamKey(st.card.key), again: again() }, other: elsewhere(onScreen()) };
    }
    const queuedElsewhere = chatTurns().filter((t) => !ofScreen(t)).length;
    return { ...who(), usage: st.chat.usage, ownOff: st.ownOff, canShrink: canShrink(), other: elsewhere(onScreen()), queuedElsewhere, config: shownConfig(), pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
      queuedMore: waiting(q), quietQueue: place !== "island" && st.tab === "chat" && !st.history && behindCard().length > 0,
      queued: q, queuedPins: q ? pinInfo(q.pins || []) : [], externalWorking: st.batch.external, place, canIsland, command: commandNow(), context: contextNow(), screen: screen(), pick, error: st.sendError || "", rate: st.chat.usage ? st.chat.usage.rate : null };
  };
  /* Вкладка, перелік і розмова визначають, що на екрані. Кожен запит малювання запамʼятовує, з яким станом його зроблено. */
  const drawn = {};
  const view = () => JSON.stringify([st.tab, st.history, st.chatId]);
  const changed = (parts = ["head", "chat", "composer"]) => { if (!disposed) { for (const p of parts) drawn[p] = view(); try { onChange(parts); } catch { /* перемальовка не валить контролер */ } } };
  /** Дія поміняла вкладку, перелік чи розмову й не намалювала цього сама — домальовуємо тут, а не в кожній дії окремо. */
  const repaint = (before) => {
    const now = view();
    if (now === before) return;
    const stale = ["head", "chat", "composer"].filter((p) => drawn[p] !== now);
    if (stale.length) changed(stale);
  };
  const guard = async (fn) => { try { st.error = null; return await fn(); } catch (e) { st.error = (e && e.code) || "error"; if (st.error === "ui-token") { dead = true; closeStream(); } return null; } };
  /** Збій читання, який ми свідомо ковтаємо (пачку оновить наступний опит), — крім застарілого токена: тоді контролер «мертвий», як після події `stale`. */
  const swallow = (e) => { if (!dead && e && e.code === "ui-token") { dead = true; st.error = "ui-token"; closeStream(); changed(["chat"]); } };
  /** Знімок рантайму з шовом `seam` (тест-режим `DEAI_AGENT_CLAUDE_CMD`): без видимого тексту, лише одне попередження в консолі на завантаження сторінки. */
  const noteSeam = () => { if (st.runtime && st.runtime.seam === true && !warned.has("seam")) { warned.add("seam"); warn("agent: the test seam DEAI_AGENT_CLAUDE_CMD is active (seam)"); } };
  const rowOf = () => (st.card?.row && st.card.row.id === st.chatId ? st.card.row : st.chats.find((c) => c && c.id === st.chatId) || null);   // розмови картки в переліку `chats` нема
  /** Налаштування з рядка чату (так їх записав хаб; своїх типових значень інтерфейс не має). Меню бере їх і тоді, коли модель чату ще порожня (перемикання, читання перед потоком). */
  const configOf = (r) => r && { sessionId: r.sessionId || null, model: r.model || null, mode: r.mode || null, effort: r.effort || null, ...(r.autoCompact ? { autoCompact: r.autoCompact } : {}), held: r.held && typeof r.held === "object" ? { ...r.held } : {}, pending: {} };
  /** Відкриті запити чату (рядок чату): після перезавантаження вкладки, `reset` і `history reload` картки відновлюються з нього. */
  const seed = () => {
    const r = rowOf();
    if (!r) return;
    if (!st.chat.stateSeen && typeof r.live === "string" && r.live) st.chat.state = r.live;   // події `state` після `reset` ще не було (могла випасти з кільця): стан — з рядка чату; новіша подія його не перетре
    if (!st.chat.config) st.chat.config = configOf(r);           // меню налаштувань видно ДО першої події `config`; подія пізніше замінить це
    seedPending(st.chat, r.pending);
  };
  const EMPTY_CONFIG = Object.freeze({ sessionId: null, model: null, mode: null, effort: null, held: {}, pending: {} });   // чату ще нема: меню видно, значень нема
  /** Значення композера, коли чату нема: типові з переліку карток (з ними сервер і почне хід). */
  const noChat = () => ({ ...EMPTY_CONFIG, ...st.cards?.defaults });
  let creating = null;
  /** Чат задачі створюється, коли дизайнер уперше відкриває меню налаштувань чи відправляє: `chat {action:'new'}` лише пише рядок із типовими значеннями хаба (процес не стартує). */
  /* → id розмови, для якої діяти, чи `null`: поки нова створювалась, на екрані відкрили іншу. Тоді порожню нову не показуємо й не лишаємо в переліку. */
  const ensureChat = () => (st.chatId || st.card ? Promise.resolve(st.chatId) : (creating ||= (async () => {
    try {
      const r = await client.taskPost(task, "chat", { action: "new" });
      if (st.chatId) { await client.taskPost(task, "chat", { action: "delete", chat: r.chat.id }).catch(swallow); return null; }
      st.chatId = r.chat.id;
      st.chats = [...st.chats.filter((c) => c && c.id !== r.chat.id), r.chat];
      seed();
      return r.chat.id;
    } finally { creating = null; }
  })()));
  /* ---------- історія розмов (C1) ---------- */
  const q = (id) => String(id).replace(/["\\]/g, "\\$&");                    // id у селекторі фокуса
  const rowById = (id) => st.chats.find((c) => c && c.id === id) || null;
  const FIELD = ".ds-reply__ta";           // поле композера: після «Нової розмови» й відкриття розмови набирають одразу
  function closeHistory(focus = true) {
    if (!st.history) return;
    st.history = false; st.histConfirm = null; st.error = null;
    if (focus) st.focus = '[data-agm-act="history"]';
    changed(["head", "chat", "composer"]);      // хто б не закрив перелік, чат і його картки мають одразу стати на екран
  }
  /** Перелік перечитується, поки відкритий: інше вікно могло створити чи видалити розмову. Перемальовка — лише коли він справді змінився. */
  async function refreshHistory() {
    const before = JSON.stringify(st.chats);
    try { await reloadChats(); } catch (e) { swallow(e); return; }
    if (JSON.stringify(st.chats) !== before) changed(["chat", "composer"]);
  }
  /** Розмова на екрані, в якій ще нічого не сказано: «Нова розмова» її переюзає, а не плодить порожні. */
  const unused = () => !st.chatId || (!st.chat.rows.length && !listed(rowById(st.chatId)));
  /** Інша розмова стає тією, що на екрані: старий потік закрито, модель чату порожня, пачка, вибране й чернетка задачі лишаються. */
  function switchTo(id) {
    closeStream(); st.chatId = id; st.chat = newChat(); seedOpening();
    st.history = false; st.histConfirm = null; st.sendError = null; st.error = null;
    changed(["head", "chat", "composer"]);      // одразу: під іменем нової розмови не лишається ні картки, ні черги попередньої
  }
  async function newConversation() {
    if (unused()) { closeHistory(); st.focus = FIELD; return; }
    await guard(async () => {
      const r = await client.taskPost(task, "chat", { action: "new" });
      st.chats = [r.chat, ...st.chats.filter((c) => c && c.id !== r.chat.id)];
      switchTo(r.chat.id);
      seed();
      ensureStream(false);
      st.focus = FIELD;
    });
  }
  async function openConversation(id) {
    if (id === st.chatId) { closeHistory(); st.focus = FIELD; reopenIfClosed(); return; }
    await guard(async () => {
      await client.taskPost(task, "chat", { action: "open", chat: id });      // сервер робить її поточною й підіймає; відмова нічого не перемикає
      switchTo(id);
      st.focus = FIELD;
      openedChats.add(id);
      await openStream();
    });
    if (st.error === "not-found") { const why = st.error; await refreshHistory(); st.error = why; }
  }
  async function deleteConversation(id) {
    const order = st.chats.filter(listed).map((c) => c.id), at = order.indexOf(id);
    let gone = false;
    await guard(async () => {
      try { await client.taskPost(task, "chat", { action: "delete", chat: id }); gone = true; }
      catch (e) { if (e && e.code === "not-found") gone = true; else throw e; }      // інше вікно вже видалило
    });
    st.histConfirm = null;
    if (!gone) { const why = st.error; await refreshHistory(); st.error = why; return; }
    st.chats = st.chats.filter((c) => c && c.id !== id);
    if (id === st.chatId) { closeStream(); st.chatId = null; st.chat = newChat(); seedOpening(); }
    const next = order[at + 1] ?? order[at - 1];
    st.focus = next ? `[data-agm-act="chat-open"][data-chat="${q(next)}"]` : '[data-agm-act="chat-new"]';
    await refreshHistory();
  }
  async function historyAct(name, data) {
    const id = typeof data.chat === "string" ? data.chat : "";
    switch (name) {
      case "history":
        if (st.history) { closeHistory(); reopenIfClosed(); break; }
        if (st.way !== "inside" || !usable()) return;
        st.tab = "chat"; st.history = true; st.histConfirm = null; st.histShown = HISTORY_PAGE; st.error = null;
        st.focus = '[data-agm-act="history-back"]';
        changed(["head", "chat", "composer"]);
        await refreshHistory();
        return;
      case "history-back": closeHistory(); reopenIfClosed(); break;
      case "chat-new": case "chat-open": case "hist-del-yes": {
        if (st.switching || st.sending || st.waying) return;              // відправка в дорозі несе id розмови: під нею не перемикаємо
        if (name === "hist-del-yes" && st.histConfirm !== id) return;
        st.switching = true;
        try { if (name === "chat-new") await newConversation(); else if (name === "chat-open") await openConversation(id); else await deleteConversation(id); }
        finally { st.switching = false; }
        break;
      }
      case "hist-del": {
        const row = rowById(id);
        if (!row || row.busy) return;
        st.histConfirm = id; st.error = null; st.focus = ".cfm-no";
        break;
      }
      case "hist-del-no": st.histConfirm = null; st.focus = `[data-agm-act="hist-del"][data-chat="${q(id)}"]`; break;
      case "hist-more": {
        const next = st.chats.filter(listed)[st.histShown];
        st.histShown += HISTORY_PAGE;
        if (next) st.focus = `[data-agm-act="chat-open"][data-chat="${q(next.id)}"]`;
        break;
      }
    }
    changed();
  }
  /* ---------- відкрита картка ---------- */
  const cardOf = (k) => arr(st.cards?.cards).find((c) => c && c.card === k) || null;
  /** Пін картки: місцевий — з панелі, командний — з коментарів команди (id обох може збігтися). */
  const keyPin = (k) => pinInfo([idOfKey(k)], isTeamKey(k))[0];
  async function readCardRow(card) {
    const r = await client.taskGet(task, `cards/chat?card=${encodeURIComponent(card.key)}`);
    if (r && r.chat) card.row = r.chat;
  }
  /** Чия це розмова: ключ картки чи `null` (розмова «Чату»). Картку називає запит машини, далі — перелік карток. */
  const cardOfChat = (id) => (id && (st.asks.find((a) => a && a.space === space && a.task === task && a.chat === id && a.card)?.card || arr(st.cards?.cards).find((c) => c && c.chat === id)?.card)) || null;
  /** Розмова картки буває на екрані лише відкритою карткою: «Чат» її не показує, хоч би як просили. */
  async function showCard(k) {
    if (st.card?.key === k) { st.card.failed = null; st.tab = "chat"; changed(); return; }
    await controller.act("card-open", { key: k });
  }
  /** Чи записано зроблене з піном: перелік карток сервера перестав бачити старе (`stale`). `false` — не записалось. */
  async function written(k, stale) {
    for (let i = 0; i < PIN_TRIES && !disposed; i++) {          // задачу змінили — чекати нема кому
      await loadCards().catch(swallow);
      if (!stale(cardOf(k) || {})) return true;
      await sleep(PIN_WAIT_MS);
    }
    return false;
  }
  /** Закрита картка спершу відкриває пін, тим самим шляхом, що й кнопка «Відкрити знову», і чекає запису: інакше віддача прочитає ще закритий. */
  async function reopened(k) {                                                      // лише «↑» без слів: набране відкриває сам `cards/say`
    if (isTeamKey(k) || cardOf(k)?.state !== "done") return "";      // закритий коментар команди ми не відкриваємо: відмову скаже сервер
    if (!await onReopen(k.slice("local:".length))) return "no-card";                 // коментаря вже нема
    return await written(k, (c) => c.state === "done") ? "" : "pin-unsaved";         // є, та відкритим не записався
  }
  /** Вибране на картці, доки її розмова не відкривалась, лягає в неї: останнє слово дизайнера перемагає. Вибране, коли розмови ще не було, в чужу не
   *  пишеться — лишається її власне. Відмову видно тостом. */
  async function applyChoice(card) {
    const tried = {};
    for (let entry; (entry = choices.get(card.key)) && entry.chat === card.row.id;) {   // поки пишемо, розмови на екрані нема: новий вибір теж лягає сюди
      const next = Object.entries(entry.values).filter(([key, value]) => tried[key] !== value);
      if (!next.length) break;
      for (const [configId, value] of next) {                                          // доки пишеться, запис лежить: «↑» з переліку його ще бачить
        tried[configId] = value;
        try { await client.taskPost(task, "config", { chat: card.row.id, configId, value }); card.row = { ...card.row, [configId]: value }; }
        catch (e) { if (e?.code === "ui-token") throw e; try { onSendError(e?.code || "error", true); } catch { /* не валить */ } }
      }
    }
    choices.delete(card.key);                                                          // далі вибране тримає розмова
  }
  /** Показати розмову картки: вона стає тією, що на екрані; картку, яку ще не віддавали, — порожньою. */
  async function showCardChat() {
    const card = st.card;
    if (!card?.row) return;
    await client.taskPost(task, "chat", { action: "open", chat: card.row.id });   // піднімає процес; поточною розмова картки не стає
    if (st.card !== card) return;
    await applyChoice(card);
    if (st.card !== card) return;
    openedChats.add(card.row.id);
    st.chatId = card.row.id;
    await openStream();
  }
  /** Що в рядку картки дає право на нові спроби: стан і розмова. Решта (кроки роботи) міняється без упину. */
  const rowMark = (k) => { const c = cardOf(k); return JSON.stringify([c?.state, c?.chat]); };
  /** Картка без розмови: прочитати її й відкрити. Невдачу рахуємо — після `OPEN_TRIES` опит більше не просить, доки не зміниться рядок картки в переліку чи дизайнер не клацне. */
  async function tryCardChat(card) {
    await guard(async () => { if (!card.row) await readCardRow(card); await showCardChat(); });
    if (st.card === card && !st.chatId && st.error) card.failed = { n: (card.failed?.n ?? 0) + 1, row: rowMark(card.key) };
  }
  async function openCard(k) {
    if (typeof k !== "string" || st.way !== "inside" || !usable() || st.switching || st.sending) return;
    st.switching = true;
    try {
      const footer = st.card ? st.card.footer : sentChoice(shownConfig(), st.models);
      if (isTeamKey(k) && footer.mode === "auto") footer.mode = "acceptEdits";    // командній картці сервер «Авто» не дає
      const card = { key: k, row: null, back: st.card ? st.card.back : st.chatId, footer };
      if (!await guard(async () => { await Promise.all([readCardRow(card), loadCards()]); return true; })) {
        if (dead) { changed(["chat"]); return; }                                  // рядок «оновіть сторінку»
        const code = st.error; st.error = null;                                   // картки нема де показати помилку: тост одразу, а не рядок у «Чаті» згодом
        try { onSendError(code, true); } catch { /* не валить */ }
        return;
      }
      if (st.way !== "inside") return;                                            // спосіб перемкнули, поки читали
      if (key) drafts.set(textKey(), st.text);
      /* Набране в рядку, який ще не відповідь картці (вона в роботі чи в черзі), — та сама чернетка: інакше набране в картці мовчки заступило б його. */
      if (key && !drafts.get(draftKey(k))) { const typed = takeRowDraft(k); if (typed) drafts.set(draftKey(k), typed); }
      st.card = card;
      st.text = key ? drafts.get(textKey()) : "";
      st.tab = "chat";
      switchTo(null);
      await tryCardChat(card);
      st.focus = FIELD;
      if (st.error) changed();
    } finally { st.switching = false; }
  }
  /** Назад до переліку (чи будь-яка дія, що веде з картки): на екрані знову розмова «Чату». */
  function leaveCard(tab = "cards") {
    if (!st.card) return false;
    const { back } = st.card;
    if (key) drafts.set(textKey(), st.text);
    st.card = null;
    st.text = key ? drafts.get(key) : "";
    st.tab = tab;
    switchTo(back);
    ensureStream();
    loadCards().then((fresh) => { if (fresh) changed(["head"]); }, swallow);   // вибране в картці (режим) перелік має показати одразу
    return true;
  }
  /** Єдине місце, де міняється спосіб. «Зовні» — лише перелік: відкрита картка й перелік розмов закриваються (набране — у своїх чернетках), а вкладка, що була, чекає на «Тут». */
  function setWay(way) {
    st.way = way;
    if (way !== "outside") { if (insideTab) { st.tab = insideTab; insideTab = null; } return; }
    insideTab ??= st.card ? "cards" : st.tab;
    closeHistory(false);
    leaveCard();
    st.tab = "cards";
  }
  /* ---------- що йде перед чим ---------- */
  const running = () => st.batch.turns.find((t) => t.state === "running") || null;
  const cardNumber = (key) => arr(st.cards?.cards).find((c) => c.card === key)?.n ?? keyPin(key)?.n ?? "";
  const jobText = (turn) => turn.text || pinInfo(turn.pins || [])[0]?.text || "";
  /** «Чат» чекає, поки агент робить картку (хоч би з якої ітерації): яку саме, і кнопка в неї. */
  function nowCardHTML() {
    const run = running();
    if (!run?.card || !chatTurns().length) return "";
    const text = keyPin(run.card)?.text || "";
    return waitRowHTML("clock", tr("agkNowCard", cardNumber(run.card), text), `<button type="button" class="ds-btn ds-btn--ghost ds-btn--xs" data-agm-act="card-open" data-key="${esc(run.card)}"><span class="ds-btn__label">${esc(tr("agkOpenCard"))}</span></button>`);
  }
  /** Чим зайнято, поки картка в черзі. */
  function queuedBehind(c) {
    const run = running();
    if (run?.card && run.card !== st.card?.key) return tr("agkQueuedCard", cardNumber(run.card));
    if (run && !run.card) return tr("agkQueuedByChat");
    return tr(c.wait === "slot" ? "agkQueuedSlot" : c.wait === "task" ? "agkQueuedTask" : "agkQueuedLine");
  }
  /** Віддача з `cards/send`. Картинка «було / стало»: знімок «було» готується першим піном до запиту, відправка його не чекає; хід без картинки, чужий
   *  першому піну чи збій — `sent(null)`, і ніщо на неї не чекає. */
  async function handOver(body, path = "cards/send") {
    const first = body.card || body.cards[0];
    const shot = st.way === "inside" ? turnShot?.sendingCard(first.slice("local:".length)) : null;
    let out = null;
    try { out = await client.taskPost(task, path, body); }
    finally { const t = out?.turns?.[0]; shot?.sent(t?.picture && (!t.card || t.card === first) ? t : null, t?.chat); }
    return out;
  }
  /* Набране на картці: одна чернетка на картку для поля рядка й поля відкритої картки, тут. Разом із текстом живе його `id` (ключ репліки на сервері):
   * той самий текст шле той самий `id`, інший — новий. `saving` — картка, чиї слова саме йдуть: зайнята для всіх виходів. */
  const saving = new Set();
  const draftKey = (k) => `${key}|${k}`;
  const idKey = (k) => `id|${key}|${k}`;
  const busyCard = (k) => saving.has(k) || st.cardsBusy.has(k);
  const forget = (k, text) => {
    drafts.set(draftKey(k), withoutSent(drafts.get(draftKey(k)), text));
    drafts.set(idKey(k), "");
    if (st.card?.key === k) { st.text = drafts.get(draftKey(k)); changed(["composer"]); }
  };
  const setCardDraft = ({ key: k, text }) => { drafts.set(draftKey(k), String(text)); if (st.card?.key === k) { st.text = String(text); changed(["composer"]); } };
  function sayId(k, text) {
    const kept = drafts.get(idKey(k)), cut = kept.indexOf(" ");
    if (cut > 0 && kept.slice(cut + 1) === text) return kept.slice(0, cut);
    const id = newId();
    drafts.set(idKey(k), `${id} ${text}`);
    return id;
  }
  /** Черга записів шару коментарів дописана (✓, натиснута щойно, не ляже поверх відкриття коментаря); не дочекались — `false`. */
  const layerWritten = () => new Promise((done) => {
    const late = setTimeout(() => done(false), settleMs);
    Promise.resolve(settled()).then(() => { clearTimeout(late); done(true); }, () => { clearTimeout(late); done(false); });
  });
  /** Слова картці — один шлях для поля рядка й відкритої картки, «Тут» і «Зовні»: сервер сам пише репліку чи `note`, відкриває коментар і віддає
   *  (`cards/say`). Відмова — одне повідомлення, хоч би що на екрані, набране лишається. `false` — не пішли, `null` — картка вже зайнята. */
  async function say(k, opts = {}, listed = false) {
    const text = drafts.get(draftKey(k));
    if (disposed || !text.trim()) return false;
    if (busyCard(k)) return null;
    const refused = (code) => { try { onSendError(code, true); } catch { /* не валить */ } };
    if (dead || st.waying) { refused(dead ? "ui-token" : "way-changed"); return false; }
    const id = sayId(k, text);
    saving.add(k);
    try {
      if (!await layerWritten()) { if (!disposed) refused("pin-unsaved"); return false; }
      if (disposed) return false;
      if (listed) {                                                                // з переліку — `modes` завжди (див. `sendCards`)
        const mode = opts.mode && listMode(opts.mode, (await ownModes(opts.mode)).get(k));
        opts = { ...opts, ...(mode ? { mode } : {}), modes: mode !== opts.mode ? { [k]: mode } : {} };
      }
      const r = await handOver({ card: k, text, id, author: String(author() || ""), ...opts }, "cards/say");
      if (r?.said === "note" && r.skipped?.[k]) { refused("card-busy"); return false; }
      forget(k, text);
      if (opts.mode) choices.delete(k);                                             // пішло з карткою в її розмову
    } catch (e) {
      const code = e?.code || "error";
      if (code === "ui-token") swallow(e);
      if (!disposed) refused(code);
      if (code === "way-changed") await reloadChats().then(() => { setWay(st.wayNow || st.way); }, swallow);
      return false;
    } finally { saving.delete(k); }
    if (disposed) return true;
    await loadBatch().catch(swallow);
    try { onSaid(); } catch { /* не валить */ }                              // репліку й відкритий коментар показує шар коментарів — після переліку карток
    changed();
    return true;
  }
  /** Текст, що повернувся з черги «Чату», поки відкрита картка: у чернетку «Чату», перед набраним; команду — лише в порожню. */
  function toChatDraft(text, command = false) {
    if (!key) return;
    const had = drafts.get(key);
    if (command && had.trim()) return;
    drafts.set(key, had.trim() ? `${text}\n${had}` : text, flying);
  }
  /** «↑» поля відкритої картки: той самий `say`, з вибором режиму й моделі з її розмови. */
  async function sendNote() {
    const card = st.card;
    if (!card || st.sending || (!st.text.trim() && !again())) return;
    st.sending = true; st.sendError = null;
    try {
      if (unread(card)) {                                          // чекаємо відповідь і йдемо зі своїм; не прийшла — звичайна відмова, набране в полі
        const code = await readCardRow(card).then(() => (card.row ? "" : "no-chat"), (e) => e?.code || "error");
        if (code === "ui-token") { swallow({ code }); return; }
        if (code) { try { onSendError(code, true); } catch { /* не валить */ } return; }
        if (st.card !== card) return;
      }
      const opts = chosen();
      if (st.text.trim() ? await say(card.key, opts) : await sendCards([card.key], true)) card.sent = opts;
    } finally {
      st.sending = false;
      if (st.card === card && !st.chatId) { card.failed = null; card.row = null; await tryCardChat(card); }
      changed();
    }
  }
  /* ---------- забрати назад: недонесені слова, дозволи «Завжди» ---------- */
  /** Перечитати те, де лежать дозволи розмови (`always`): переліку чатів і відкритої картки. */
  async function readAlways() {
    await Promise.all([reloadChats(), st.card ? readCardRow(st.card) : null].map((p) => Promise.resolve(p).catch(swallow)));
  }
  async function takeBack(request) {
    if (disposed || dead) return;
    try { await request(); } catch (e) { if (e?.code === "ui-token") swallow(e); else { try { onSendError(e?.code || "error"); } catch { /* не валить */ } } }
    await Promise.all([loadBatch().catch(swallow), readAlways()]);
    changed();
  }
  /* ---------- запит агента в картці переліку ---------- */
  const reqKey = (q) => `${q.chat}|${q.request}`;
  /** Рядок запиту картки — тим самим, яким його малює чат (`seedPending`); відповідь у дорозі кнопок не має. `null` — не картка дозволу чи питання. */
  function askRowOf(ask) {
    const row = ask && typeof ask === "object" ? seedPending(newChat(), [ask]).rows[0] : null;
    if (row && st.answering.has(reqKey(ask))) row.answered = "pending";
    return row || null;
  }
  /** Відповідь із картки переліку: запит мусить стояти в переліку карток, і відповідають саме його розмові. */
  async function answerCard({ act, request, conversation, option, answers }) {
    const ask = arr(st.cards?.cards).map((c) => c?.request).find((q) => q && q.request === request && q.chat === conversation);
    const row = askRowOf(ask);
    if (disposed || dead || !row || row.answered !== null || !Object.hasOwn(CARD_ACTS, act)) return;
    if (act === "ask-accept" && !answersComplete(row.questions, answers)) { try { onSendError("answer-incomplete"); } catch { /* не валить */ } return; }
    st.answering.add(reqKey(ask));
    changed(["head"]);
    const at = { chat: conversation, request };
    try {
      if (act === "perm") await client.taskPost(task, "permission", { ...at, option });
      else await client.taskPost(task, "answer", { ...at, ...(act === "ask-accept" ? { action: "accept", answers: answers || {} } : { action: "decline" }) });
    } catch (e) {
      if (e?.code !== "not-found") {                        // `not-found` — запит уже закритий (друге вікно): перелік скаже сам
        st.answering.delete(reqKey(ask));
        if (e?.code === "ui-token") swallow(e); else { try { onSendError(e?.code || "error"); } catch { /* не валить */ } }
        changed(["head"]);
        return;
      }
    }
    answered.add(askKey(at));
    half.delete(askKey(at));
    st.asks = st.asks.filter((a) => askKey(a) !== askKey(at));
    try { onAnswered(); } catch { /* не валить */ }
    await loadBatch().catch(swallow);
    if (option === "allow_always") await readAlways();
    changed();
  }
  /** Чат зник (`no-chat`, `not-found` на маршруті чату): панель не лишається з мертвим `chatId` і відкритим потоком. */
  async function lostChat() {
    closeStream(); st.chatId = null; st.chat = newChat(); seedOpening();
    try { await reloadChats(); } catch { /* список перечитається згодом */ }
    st.error = null;
  }
  let batchBusy = false, batchAgain = false;
  /** Перечитування пачки зливається: один запит у польоті й один відкладений прапорець (сотня подій поспіль не дає сотні запитів). */
  function reloadBatch() {
    if (dead) return;
    if (batchBusy) { batchAgain = true; return; }
    batchBusy = true;
    loadBatch().then(() => changed(["head", "chat", "composer"]), swallow).finally(() => { batchBusy = false; if (batchAgain) { batchAgain = false; reloadBatch(); } });
  }
  async function reloadChats() {
    const c = await client.taskGet(task, "chats");
    if (disposed) return;
    st.chats = arr(c.chats);
    st.current = c.current || null; st.wayNow = c.way || null;
    if (st.histConfirm && !st.chats.some((r) => r && r.id === st.histConfirm)) st.histConfirm = null;   // рядок видалили в іншому вікні: питання нема про що, і Escape знову закриває перелік
    st.ownOff = c.ownCompactOff === true;
    st.models = c.models || st.models;                        // перелік моделей: останній прочитаний, із `chats` чи з `cards`
    st.openCmds = arr(c.commands);                            // B3a: перелік команд для меню «/» — із відповіді `chats`: нового чату, потоку й `init` до першого ходу ще нема
    if (st.card) await readCardRow(st.card).catch(swallow);
    seedOpening();
    seed();
  }

  let cardsSeq = 0;
  /** Перелік карток (`GET cards`): `true` — змінився, `false` — той самий чи відповідь застаріла. Незмінений сервер називає `{rev, same}`. */
  async function loadCards() {
    const my = ++cardsSeq;
    const v = await client.taskGet(task, `cards?rev=${encodeURIComponent(st.rev)}`);
    if (disposed || my !== cardsSeq || !v || v.same === true || !Array.isArray(v.cards)) return false;
    for (const k of choices.keys()) {                                              // коментар закрили чи видалили — вибране з ним
      const of = (view) => arr(view?.cards).find((c) => c?.card === k);
      const was = of(st.cards), now = of(v);
      /* Сервер показує для картки інший режим, ніж досі (розмову створило інше вікно), — рядок іде за сервером. */
      if (was && (!now || (now.state === "done" && was.state !== "done") || (now.mode && now.mode !== was.mode))) choices.delete(k);
    }
    st.cards = v; st.rev = String(v.rev || "");
    st.models = v.models || st.models;
    return true;
  }
  let batchSeq = 0, polls = 0;
  async function loadBatch() {
    await Promise.all([readBatch(), loadCards().catch(swallow)]);
  }
  async function readBatch() {
    const my = ++batchSeq;                                         // читання пачки йдуть паралельно (опит, відправка, реконсиляція): береться лише найновіша відповідь
    const b = await client.taskGet(task, "batch");
    if (!disposed && my === batchSeq) st.batch = batchFrom(b);
  }
  function closeStream() { if (st.stop) st.stop(); st.stop = null; }
  /** `fresh` — перечитати чати ПЕРЕД засівом: рядок чату в пам'яті міг застаріти (відкриті картки й налаштування беремо зі свіжого). Перше читання (`load`) щойно прочитало чати: `fresh: false`. */
  async function openStream(fresh = true) {
    if (st.opening) return;
    st.opening = true;
    try {
      closeStream();
      st.chat = newChat(); seedOpening();
      if (fresh) { try { await reloadChats(); } catch { /* лишаємо те, що є */ } }
      if (disposed || st.way !== "inside" || !ready()) return;   // поки читали чати, дизайнер перемкнув на «Зовні» (чи середовище впало): потоку не відкриваємо
      seed();
      st.stop = st.chatId ? client.stream(task, st.chatId, (ev) => controller.onEvent(ev)) : null;
    } finally { st.opening = false; }
  }
  /** Потік чату — лише коли «Тут», середовище готове й чат є (і ще не відкритий): викликається після кожної зміни, що могла це дозволити. */
  function ensureStream(fresh = true) { if (!disposed && !dead && st.way === "inside" && ready() && st.chatId && !st.stop && !st.opening) openStream(fresh); }
  /**
   * «Чат» у «Тут» показує розмову, що закрита (канвас перезапускали, чат закрили): її відкриває `chat {action:'open'}` — один раз на чат за завантаження сторінки
   * (`openedChats` живе в оболонці), коли панель видима, вкладка — «Чат» і середовище готове. Повтор власного журналу Deai приходить потоком (`history reload`, далі події з `replay:true`).
   */
  const opening = new Set();                                      // чати, чий `open` ще в дорозі (подвійний виклик не шле другий запит)
  async function reopenIfClosed() {
    if (disposed || dead || !st.shown || st.way !== "inside" || st.tab !== "chat" || !usable() || !st.chatId) return;
    const row = st.chats.find((c) => c && c.id === st.chatId);
    if (!row || row.live !== "closed" || !row.sessionId || openedChats.has(row.id)) return;
    if (opening.has(row.id)) return;
    opening.add(row.id);
    let ok = false;
    // У `openedChats` чат потрапляє ЛИШЕ після успішного `open`: невдалий (мережа, `busy`) повторюється при наступному показі панелі чи вкладки.
    try {
      await guard(async () => {
        try { await client.taskPost(task, "chat", { action: "open", chat: row.id }); row.live = "starting"; ok = true; }
        catch (e) { if (st.chatId === row.id || e?.code === "ui-token") throw e; }    // запізніла відмова: на екрані вже інша розмова, їй ця помилка не належить
      });
    } finally { opening.delete(row.id); }
    if (ok) openedChats.add(row.id);
    ensureStream();
    changed(["composer"]);
  }
  /**
   * Перше читання: середовище, чати й пачка ПАРАЛЕЛЬНО, але чати й пачка застосовуються, щойно прийшли ОБИДВІ, не чекаючи проби середовища (холодна проба — до ~30 с — не тримає
   * ні спосіб, ні лічильники острівця); середовище застосовується, коли б не прийшло (`startRuntime`). Збій середовища не блокує решту; `loaded` дають лише чати й пачка.
   * `ui-token` у будь-якому читанні робить контролер мертвим. → `true`, коли чати й пачку прочитано.
   */
  let rtPending = false;
  function startRuntime() {
    if (rtPending || disposed || dead) return;
    rtPending = true;
    client.machineGet("runtime").then((v) => {
      rtPending = false;
      if (disposed || dead || !v) return;
      st.runtime = v; noteSeam(); ensureStream(false); reopenIfClosed(); changed();
    }, (e) => { rtPending = false; if (!disposed) swallow(e); });
  }
  async function load(withRuntime = true) {
    if (withRuntime) startRuntime();
    const cardsRead = loadCards().catch(swallow);
    const [chats, batch] = await Promise.allSettled([client.taskGet(task, "chats"), client.taskGet(task, "batch")]);
    if (disposed) return false;
    for (const r of [chats, batch]) if (r.status === "rejected") swallow(r.reason);
    if (dead) return false;
    if (chats.status !== "fulfilled" || batch.status !== "fulfilled") { st.loadCode = chats.reason?.code || batch.reason?.code || null; return false; }
    const c = chats.value, b = batch.value;
    setWay(c.way || "outside");
    st.chatId = c.current || null;
    st.models = c.models || st.models;
    st.ownOff = c.ownCompactOff === true;
    st.chats = arr(c.chats);
    st.batch = batchFrom(b);
    await cardsRead;                                          // перший показ — одразу зі станами карток
    if (disposed) return false;
    st.openCmds = arr(c.commands);                            // B3a: перелік команд для меню «/» — із відповіді `chats`: нового чату, потоку й `init` до першого ходу ще нема
    seedOpening();
    st.loaded = true;
    st.loadFailed = false;
    ensureStream(false);
    noteSeam();
    reopenIfClosed();
    return true;
  }

  const controller = {
    state: st,
    key,
    /** Перше читання з обмеженим повтором (`INIT_TRIES` спроб, `INIT_RETRY_MS` між ними); до успіху панель показує рядок помилки й «Перевірити знову». */
    async init() {
      if (st.loading) return;
      st.loading = true;
      try {
        for (let i = 0; i < INIT_TRIES && !disposed; i++) {
          if (await load(!st.runtime)) break;
          if (dead) break;                                        // токен застарів: повтор нічого не дасть, панель покаже рядок «оновіть сторінку»
          st.loadFailed = true;
          changed();
          if (i < INIT_TRIES - 1) await sleep(INIT_RETRY_MS);
        }
      } finally { st.loading = false; }
      changed();
      if (st.wanted && st.loaded) { const id = st.wanted; st.wanted = null; controller.openChat(id); }
    },
    /** Подія SSE → модель чату. `turn`, `reset` і `history` перечитують пачку: хід міг закінчитися, поки клієнт відставав. Перемальовується лише те, що подія міняє. */
    onEvent(ev) {
      if (disposed || !ev || typeof ev !== "object") return;
      if (ev.type === "stale") {                                  // токен застарів: нове з'єднання знову дістало б 403, лише перезавантаження сторінки допоможе (тост — в оболонці)
        dead = true; st.error = "ui-token"; closeStream(); changed(["chat"]);
        return;
      }
      if (ev.type === "error" && ev.kind === "protocol") {          // не фатальна: нічого не показуємо й не перемальовуємо (перемальовка стерла б недообрану картку питання), лише консоль
        if (!ev.replay) warn("agent: protocol error (non-fatal)");
        return;
      }
      if (ev.type === "commands" && ev.opening !== true) st.realCmds.add(st.chatId);   // перелік від `init`, не відкривальний хабу
      applyEvent(st.chat, ev);
      if (ev.type === "reset") seedOpening();                       // `reset` скидає чат: перелік команд лишається
      if (ev.type === "state" && ev.local === true) closeStream();     // потік здався після всіх спроб: `st.stop` більше не «живий», відправка відкриє його наново
      if (ev.type === "closed" && ev.reason === "task-moved") {         // задачу перенесли: чат тихо відкривається наново (без тексту), один раз на перенесення
        const row = rowOf();
        if (row) { row.live = "closed"; openedChats.delete(row.id); reopenIfClosed(); }
      }
      if (ev.type === "closed" && ev.reason === "deleted" && !ev.replay) {   // чат видалили (інше вікно): та сама дорога, що й «чат зник» (F-3), без жодного тексту
        lostChat().then(() => changed(["chat", "composer"]), () => {});
        return;
      }
      // Повтор журналу (`replay`) не перечитує нічого: сто повторених ходів не дають сотні запитів; живі події зливаються в один запит.
      if (!ev.replay && RELOAD_CHATS(ev)) reloadChats().then(() => changed(["chat", "composer"]), () => {});
      if (!ev.replay && RELOAD_BATCH.has(ev.type)) { reloadBatch(); if (st.history && ev.type === "turn") refreshHistory(); }
      const parts = partsFor(ev.type);
      if (parts.length) changed(parts);
    },
    dispose() { disposed = true; closeStream(); drafts.flush(); },   // відкладені записи чернеток — у сховище, поки сторінка жива
    way: () => st.way,
    footerMode: () => chosen().mode || "",
    cardDraft: (k) => drafts.get(draftKey(k)),
    /** Хост (чат і композер) потрібен у «Тут» і поки перше читання не вдалось: тоді в ньому рядок помилки з «Перевірити знову». */
    hostWanted: () => st.way === "inside" || (!st.loaded && (st.loadFailed || dead)),
    /** Композер можна показати (спосіб «Тут» і середовище готове): ним умикається композер над острівцем і торець капсули. */
    canCompose: () => st.way === "inside" && usable(),
    loadFailed: () => !st.loaded && st.loadFailed,
    running: () => st.chat.turnOpen,
    pendingCount: () => st.batch.pending.length,
    /** Хід у черзі (`{ pins, reason, waitingFor }`) чи `null`: торець капсули й підказка читають причину звідси. */
    /** Підпис пачки й ходів: ключ мемо моделі панелі (піни в пачці не рахуються «очікує агента»). Прапорець `external` сюди не входить. */
    batchSig: () => sigOf(st.batch),
    /** Чи активна «Відправити» просто зараз (для оновлення кнопки без перемальовки поля при наборі). */
    canSendNow: () => st.way === "inside" && !st.waying && !st.sending && st.card ? !!st.text.trim() || again() : st.way === "inside" && !st.waying && !st.sending && canSend({ pending: st.batch.pending.length, text: st.text, ready: usable(), queuedTurn: false }),
    asks: () => openAsks(st.chat).length,
    inBatch: (pinId) => notWaiting(pinId, st.batch),
    batch: () => st.batch,
    /** Чати цієї задачі, де агент чекає відповіді: рядок картки з таким чатом стоїть у «Чекають на вас». */
    askingChats() {
      const set = new Set(st.asks.filter((a) => a && a.space === space && a.task === task).map((a) => a.chat));
      if (openAsks(st.chat).length) set.add(st.chatId);
      return set;
    },
    /** Текст поля. Нова правка знімає помилку відправки з рядка-примітки композера (вона жила до наступної правки чи відправки). */
    setText(v) {
      const was = commandNow();
      st.text = String(v || "");
      if (key) drafts.set(textKey(), st.text, st.card ? "" : flying);
      if (st.sendError || was !== commandNow()) { st.sendError = null; changed(["composer"]); }   // кнопка відправки міняється, коли поле стає командою й коли перестає нею бути
    },
    /** Елемент, вибраний на макеті, стає чипом повідомлення; понад межу — названа відмова в примітці композера, перелік не міняється. */
    addContext(item) {
      if (!key || disposed) return;
      const refused = contexts.add(key, item);
      st.sendError = refused && refused.replace("context-", "pick-");   // відмова самого вибору: про межу композера, черга тут ні до чого
      changed(["composer"]);
    },
    /** Текст, що повернувся з зупиненої черги («Зупинити й оновити»): лягає в поле ПЕРЕД тим, що вже набрано. */
    prefill(text) {
      const s = String(text || "");
      if (!s.trim()) return;
      if (st.card) { toChatDraft(s); changed(["composer"]); return; }   // відкрита картка має своє поле: чатове чекає в чернетці «Чату»
      st.text = st.text.trim() ? `${s}\n${st.text}` : s;
      if (st.loaded && st.way !== "inside") insideTab = "chat"; else st.tab = "chat";   // повернутий текст має бути видно (у «Зовні» — щойно повернеться «Тут»)
      if (key) drafts.set(textKey(), st.text, st.card ? "" : flying);
      changed(["composer"]);
    },
    setCounts(c) { st.counts = c || {}; },
    /** Відкриті запити всієї машини (опит оболонки `GET asks`): з них — банер про іншу розмову цієї задачі. */
    setAsks(list) {
      const seen = () => JSON.stringify([[...controller.askingChats()].sort(), taskAsks().map((x) => x.chat)]);
      const before = elsewhere()?.chat, asked = seen();
      const named = new Set(arr(list).map(askKey));
      for (const k of answered) if (!named.has(k)) answered.delete(k);
      for (const [k, kept] of half) { if (named.has(k)) kept.seen = true; else if (kept.seen) half.delete(k); }   // запит був і зник: забрали чи відповіли деінде
      st.asks = arr(list).filter((a) => !answered.has(askKey(a)));
      if (elsewhere()?.chat !== before) { changed(["composer"]); if (st.history) refreshHistory(); }
      if (seen() !== asked) changed(["head"]);                                   // рядок під переліком карток живе в шапковій частині
    },
    /** Хто в цій задачі чекає відповіді: спершу розмова на екрані, далі інша (для слова й кліку пілюлі). `null` — ніхто. */
    asking() {
      if (openAsks(st.chat).length) return { chat: st.chatId, here: true };
      const a = elsewhere();
      return a ? { chat: a.chat, here: false } : null;
    },
    /** «Картки»: рядок про запит, якого нема під жодним показаним рядком переліку (`shown` — розмови показаних запитів). */
    askLine: (shown) => (st.way === "inside" ? elsewhereHTML(elsewhere(new Set([...shown, onIsland()]))) : ""),
    /** «Відкрити» з того рядка: та розмова чи картка, і фокус у її поле. */
    openAsk(id) { if (id === st.chatId && !st.card) st.focus = FIELD; controller.openChat(id); },
    /** Відкрити названу розмову (тост «Відкрити», клік пілюлі): до першого читання — запамʼятати, потім виконати. */
    openChat(id) {
      if (!st.loaded) { st.wanted = id; return; }
      if (st.way !== "inside") return;                                          // «Зовні»: лише перелік, розмов тут не показують
      const plain = () => {
        leaveCard("chat");
        const before = view();
        st.tab = "chat";
        closeHistory(false);
        if (id && id !== st.chatId) controller.act("chat-open", { chat: id });
        else reopenIfClosed();
        repaint(before);
      };
      const pick = () => { const k = cardOfChat(id); if (k) showCard(k); else plain(); };
      /* Розмови нема ні в переліку «Чату», ні серед відомих карток: вона може бути карткою, про яку ще не читали. */
      if (id && id !== st.chatId && id !== st.card?.back && !cardOfChat(id) && !st.chats.some((c) => c && c.id === id)) loadCards().catch(swallow).then(pick);
      else pick();
    },
    /** Панель видима? Закрита панель не відкриває закриті чати (їх дивляться, а не фонові). */
    setShown(on) { const v = !!on; if (st.shown === v) return; st.shown = v; if (!v) leaveCard(); reopenIfClosed(); },
    tab: () => st.tab,
    /** Вкладка, яку варто памʼятати для задачі: у «Зовні» — та, що була в «Тут». */
    keptTab: () => insideTab ?? st.tab,
    /** Остання відповідь `GET cards`; `null` — ще не читали. */
    cards: () => listCards(st.cards),
    ready,
    loaded: () => st.loaded,
    external: () => st.batch.external,

    /** Опит «чужий агент у вікні дизайнера й пачка з іншого вікна»: перечитує пачку, перемальовує лише коли щось змінилось. */
    /** Опит: перелік карток щоразу; пачка — коли перелік змінився, і раз на `BATCH_EVERY` опитів (чужий агент і друге вікно переліку не міняють). */
    async poll() {
      if (disposed || dead || !st.loaded || now() - st.polledAt < POLL_MIN_MS) return true;
      st.polledAt = now();
      if (st.history) await refreshHistory();
      const before = sigOf(st.batch), ext = st.batch.external;
      let moved = false;
      try {
        moved = await loadCards();
        if (moved || !st.cards || ++polls % BATCH_EVERY === 0) await readBatch();
      } catch (e) { swallow(e); return false; }
      /* Картка без розмови на екрані: вона зʼявилась у переліку або не відкрилась минулого разу. */
      if (st.card?.failed && st.card.failed.row !== rowMark(st.card.key)) st.card.failed = null;
      const again = !!st.card && !st.chatId && !st.switching && (st.card.failed ? st.card.failed.n < OPEN_TRIES : moved || !!st.error) && !!(st.card.row || cardOf(st.card.key)?.chat);
      if (again) await tryCardChat(st.card);
      if (moved || again || sigOf(st.batch) !== before) changed(["head", "chat", "composer"]);   // пачка міняє й чат: позначка «змінено після відправки» живе в ньому
      else if (st.batch.external !== ext) changed(["head", "composer"]);   // чужий агент з'явився чи зник: підказка торця капсули (рядок голови) і композера міняються разом
      return true;
    },

    /** Шапка: вкладки способу (йдуть у шапку панелі) і смуга статусів (лише для «Тут»). */
    leadHTML: () => (st.loaded ? waysHTML({ way: st.way }) : ""),   // спосіб відомий лише після читання чатів: до того вкладки показали б «Зовні» для простору в «Тут»
    statusBarHTML() {
      if (st.way !== "inside") return "";
      if (!st.card) return statusHTML({ tab: st.tab, counts: st.counts });
      const pin = keyPin(st.card.key) || {};
      const c = arr(st.cards?.cards).find((x) => x.card === st.card.key) || {};
      return cardHeadHTML({ n: pin.n ?? c.n, text: pin.text, tone: c.state === "waiting" ? "ask" : "ink", live: c.state === "working" });
    },
    /** Картка запиту для рядка переліку (`ask` — `request` картки з `GET cards`): коротке «Завжди», свої імена радіо. */
    askCardFor(ask) {
      const row = askRowOf(ask);
      if (!row) return "";
      return row.kind === "permission" ? permissionCardHTML(row, ask.chat, { short: true }) : askCardHTML(row, ask.chat, { group: "list-" });
    },
    keepAnswers(chat, request, snap) {
      const key = askKey({ chat, request }), row = askedRow(chat, request);
      if (!row || row.answered !== null) return;
      if (!snap || !Object.keys(snap).length) half.delete(key);
      else half.set(key, { print: questionOf(row), snap: { ...snap }, seen: st.asks.some((a) => askKey(a) === key) });
    },
    /** Набране на цей запит чи `null`. */
    answersOf(chat, request) {
      const key = askKey({ chat, request }), kept = half.get(key);
      const row = kept && askedRow(chat, request);
      if (!row) return null;
      if ((row.answered && row.answered !== "pending") || questionOf(row) !== kept.print) { half.delete(key); return null; }
      return { ...kept.snap };
    },
    /** Ключ відкритої картки чи `null`. */
    openedCard: () => st.card?.key ?? null,
    /** Ходи чату для «Карток»: що йде й що чекає. */
    chatJobs: () => st.batch.turns.filter((t) => !t.card && (t.state === "running" || t.state === "queued")).map((t) => ({ state: t.state, text: jobText(t) })),
    /** Кнопка історії в шапці панелі (між пошуком і «Закрити»): лише «Тут» з готовим середовищем. */
    headHTML: () => (st.way === "inside" && usable() && !st.card ? `<button class="ag-ib" type="button" data-agm-act="history" aria-pressed="${st.history}" title="${esc(tr("agmHistory"))}" aria-label="${esc(tr("agmHistory"))}">${ico("clock", 16)}</button>` : ""),
    historyOpen: () => st.history && st.way === "inside",
    /** Тіло: збій першого читання — рядок помилки; середовище не готове — його картка ЗАМІСТЬ чату; інакше чат. Помилка дії — рядком під ним. */
    bodyHTML() {
      if (!st.loaded && dead) return errorLineHTML("ui-token");           // застарілий токен на першому читанні: рядок «оновіть сторінку», не картка повтору
      if (!st.loaded && st.loadFailed) return loadFailedHTML(st.loadCode);           // спосіб невідомий (чати не прочитано): рядок помилки стоїть у хості в будь-якому способі
      if (st.way !== "inside") return "";
      const line = st.error ? errorLineHTML(st.error) : "";
      if (!ready()) return (st.runtime || st.loaded ? runtimeRowHTML(st.runtime) : "") + line;
      if (st.history) return historyHTML({ rows: st.chats, current: st.chatId, confirm: st.histConfirm, shown: st.histShown, now: now() }) + line;
      if (st.card) {
        const id = idOfKey(st.card.key), c = cardOf(st.card.key) || {};
        const theirs = isTeamKey(st.card.key);
        const said = theirs ? teamComment(id) : null;          // що з коментарем зараз — знає саме вікно: закритому кнопки не пропонуємо
        const thread = arr(pinThread(id)), woven = !theirs && threadInTurns(st.chat.rows, thread);   // нитка піна читається всередині ходів; інакше — вгорі. Нитка команди — лише в її блоці (місцевий пін із тим самим id — не вона)
        const words = theirs ? teamCommentHTML(said) + (c.state === "made" && said && said.status !== "resolved" ? teamMadeHTML(id, { opened: true }) : "") : ownWordsHTML(pinInfo([id])[0]?.text) + threadHTML(woven ? [] : thread);
        return words + (st.chat.rows.length ? chatHTML(st.chat, { conversation: st.chatId, results: false, own: id, thread: woven ? thread : null, pictureTurn: c.picture?.turn ?? "" }) : c.state === "queued" || st.card.row ? "" : cardEmptyHTML()) + line
          + (c.state === "queued" ? waitRowHTML("clock", queuedBehind(c)) : "") + cardNotesHTML({ ...c, unread: c.unheard }, { drop: `data-agm-act="drop-note" data-key="${esc(st.card.key)}"` })
          + alwaysHTML(alwaysCount(st.card.row?.always), 'data-agm-act="forget-chat"');
      }
      return chatHTML(st.chat, { edited: st.batch.edited, conversation: st.chatId })
        + queuedHTML(behindCard().map((t) => ({ ...t, pins: pinInfo(t.pins || []) }))) + nowCardHTML() + line + alwaysHTML(alwaysCount(rowOf()?.always), 'data-agm-act="forget-chat"');
    },
    /** `place` — де композер зараз (`island`|`panel`), `canIsland` — чи є куди з панелі піти (кнопки місця в шапці). Перша побудова; далі — `composerParts`. */
    composerHTML(o) { const x = composerOptsOf(o); return x ? composerHTML(x) : ""; },
    /** Шматки для окремого малювання (поле серед них немає). */
    composerParts(o) { const x = composerOptsOf(o); return x ? composerParts(x) : null; },

    /** Дія кнопки (`data-agm-act`) → запит. `data` — `dataset` елемента плюс зібрані відповіді форми питання. */
    async act(name, data = {}) {
      if (name === "menu-open") return controller.perform(name, data);      // без домальовування: перемальовка закрила б меню, що відкривається
      const before = view();
      try { return await controller.perform(name, data); } finally { repaint(before); }
    },
    /** Сама дія. Кличе її лише `act`. */
    async perform(name, data) {
      if (name === "card-team-reply") { onTeamReply(data.id); return; }
      if (name === "card-resolve") { await onTeamResolve(data.id); await loadCards().catch(swallow); changed(); return; }
      if (name === "cards-reload") {                 // «Повторити»: сервер читає сховище зараз; доки читає — рядок це каже, далі — що вийшло
        try {
          await client.taskPost(task, "cards/team-again", {});
          for (let i = 0; i < 60 && !disposed; i += 1) { await loadCards(); changed(); if (!st.cards?.team?.reading) break; await sleep(500); }
        } catch (e) { swallow(e); }
        changed(); return;
      }
      if (name === "card-say") { if (data.text !== undefined) setCardDraft(data); return say(data.key, chosen(), st.card?.key !== data.key); }
      if (name === "card-draft") return setCardDraft(data);
      if (name === "card-answer") { await answerCard(data); return; }
      if (name === "drop-note") { await takeBack(() => client.taskPost(task, "cards/drop-note", { card: data.key })); return; }
      if (name === "forget-always") { await takeBack(() => client.taskPost(task, "cards/forget-always", {})); return; }
      if (name === "forget-chat") { const chat = st.chatId; if (chat) await takeBack(() => client.taskPost(task, "config", { chat, configId: "always", value: [] })); return; }
      if (name === "card-open") { await openCard(data.key); return; }
      if (name === "card-close") { const k = st.card?.key; if (leaveCard()) changed(); return k; }
      if (name === "chat-open" && cardOfChat(data.chat)) { await showCard(cardOfChat(data.chat)); return; }
      if (st.card && (name === "tab" || name === "way" || name === "card-chat" || HIST_ACTS.has(name))) leaveCard(name === "tab" || (name === "way" && data.value === "outside") ? "cards" : st.tab);
      if (st.card && name === "send") { await sendNote(); return; }
      if (st.card && name === "config" && !st.chatId) {
        const k = st.card.key, chat = st.card.row?.id || cardOf(k)?.chat || null, was = choices.get(k);
        choices.set(k, { chat, values: { ...(was?.chat === chat ? was.values : {}), [data.config]: data.value } });
        changed(["composer"]); return;
      }
      if (name === "tab") { if (st.loaded && st.way !== "inside") return; closeHistory(false); st.tab = TABS.has(data.value) ? data.value : "cards"; if (st.tab === "chat") reopenIfClosed(); return; }
      if (name === "silent-wait") { dismissSilent(st.chat); changed(["chat"]); return; }
      if (dead) { if (name === "way") changed(["head"]); return; }
      if (HIST_ACTS.has(name)) { await historyAct(name, data); return; }    // інші дії лишаються без зайвого очікування: охоронці подвійного кліку синхронні
      if (name === "card-send") { await sendCards(data.keys); return; }
      if (name === "card-cancel") { await cancelCard(data.key); return; }
      if (name === "card-chat") { closeHistory(false); st.tab = "chat"; changed(); if (data.chat && data.chat !== st.chatId) await controller.act("chat-open", { chat: data.chat }); else reopenIfClosed(); return; }
      const scoped = CHAT_ACTIONS.has(name);
      if (scoped && st.switching) return;                        // розмова перемикається: дія пішла б у ту, яку щойно лишили; чернетка лишається
      /* Картка намальована для своєї розмови: натиск із картки іншої розмови не йде (номери запитів у різних розмовах можуть збігтися). */
      if (scoped && data.conversation !== undefined && data.conversation !== st.chatId) return;
      const at = { chat: st.chatId, done: false };               // розмова цієї дії: береться один раз, до першого очікування
      const left = () => scoped && !at.done && st.chatId !== at.chat;
      if (name === "way" || name === "send") closeHistory(false);                 // відправлене має бути видно
      if (name === "menu-open") {                                  // перше відкриття меню створює чат; перемальовки нема (вона закрила б меню, що відкривається)
        let id;
        await guard(async () => { try { id = await ensureChat(); } catch (e) { if (st.chatId && e?.code !== "ui-token") { id = null; return; } throw e; } });
        if (id === null) { await reloadChats().catch(swallow); changed(["head"]); }   // поки чат створювався, відкрили інший: лише перелік і шапка
        return;
      }
      if (name === "way") { if (st.waying || st.sending) { changed(["head"]); return; } st.waying = true; }   // перемикання не перекриває друге перемикання чи відправку (відповіді прийшли б не в тому порядку); проігноване — перемальовуємо шапку: сегмент уже пересунувся сам
      const sends = name === "send" || name === "retry" || name === "shrink";
      if (sends) {
        if (st.sending || st.waying || st.way !== "inside") return;   // подвійний клік, перемикання в дорозі чи «Зовні»: відправка не йде
        if (name === "send" && !canSend({ pending: st.batch.pending.length, text: st.text, ready: usable(), queuedTurn: false })) return;
        if (name === "retry" && !usable()) return;
        if (name === "shrink" && !(usable() && st.chatId && canShrink().ok)) return;
        st.sendError = null;
        st.sending = true;
      }
      /* Картка дозволу чи питання закривається ОДРАЗУ (кнопки зникають, повторний клік другого запиту не шле); невдалий запит повертає її. */
      const card = Object.hasOwn(CARD_ACTS, name) ? CARD_ACTS[name] : null;
      if (name === "ask-accept") {                                // сервер відхилив би питання без відповіді (`bad-answer`): не шлемо, картка лишається відкритою
        const askRow = st.chat.byId.get("ask:" + data.request);
        if (!askRow || askRow.answered !== null) return;
        if (!answersComplete(askRow.questions, data.answers)) { st.error = "answer-incomplete"; changed(["chat"]); return; }
      }
      if (card) {
        const row = st.chat.byId.get(card + ":" + data.request);
        if (row && row.answered !== null) return;
        markAnswering(st.chat, card, data.request);
        changed(["chat"]);
      }
      let failed = false, done = false, lost = null;             // `lost` — причина відправки, що не пройшла, коли на екрані вже не та розмова
      try {
        await guard(async () => {
          try {
            await run(name, data, at);
            done = true;
          } catch (e) {
            if (left() && e?.code !== "ui-token") { if (sends) lost = e?.code || "error"; return; }     // запізніла відмова дії іншої розмови тутешнього не міняє
            if (card && e && e.code === "not-found") { done = true; return; }     // запит уже закритий (друге вікно, власний подвійний клік): підсумок прийде подією
            failed = true;
            throw e;
          }
        });
      } finally { if (sends) st.sending = false; if (name === "way") st.waying = false; }
      if (card && done) {                                        // рядок «чекає» і слово пілюлі — одразу, не через опит
        const key = askKey({ chat: at.chat, request: data.request });
        answered.add(key);
        half.delete(key);
        st.asks = st.asks.filter((a) => askKey(a) !== key);
        try { onAnswered(); } catch { /* сповіщення не валить контролер */ }
      }
      /* Збій відправки видно в композері й, коли композера нема на екрані, тостом (рішення викликача). Композер належить задачі: і тоді, коли розмову тим часом прибрано чи замінено —
         текст вернувся в поле, і це не може статися мовчки (сама дизайнерка під час відправки розмов не перемикає). */
      const sendFail = sends ? lost || (failed && st.error) || null : null;
      if (sendFail) { st.sendError = sendFail; try { onSendError(sendFail); } catch { /* сповіщення не валить контролер */ } }
      if (left() && !dead) { await reloadChats().catch(swallow); changed(st.history ? ["head", "chat", "composer"] : ["head", "composer"]); return; }   // лише перелік і шапка
      if (st.error === "no-chat" || (st.error === "not-found" && CHAT_ACTS.has(name))) await lostChat();
      if (sendFail && !dead) st.error = null;   // K-2: помилка відправки стоїть В ОДНОМУ місці — у примітці композера; рядка в чаті (стадія A) вона більше не дає
      if (card && failed) markAnswering(st.chat, card, data.request, false);
      changed();
    },
  };

  /** «↑» картки й «Віддати всі»: по ходу на картку («Тут») чи позначка для агента у вікні дизайнера («Зовні»). Що перелік показує з «↑», те й іде: другого
   *  відбору тут нема (вже віддане чи в черзі сервер пропускає сам). Повторний натиск, поки запит іде, нічого не шле; натиск, що нічого не відправив з іншої
   *  причини, каже чому. */
  async function sendCards(keys, opened = false) {
    const cards = arr(keys).filter((k) => typeof k === "string" && !busyCard(k));
    if (disposed || !cards.length) return;
    const refused = (code) => { st.sendError = code; try { onSendError(code); } catch { /* сповіщення не валить контролер */ } };
    if (dead || st.waying) { refused(dead ? "ui-token" : "way-changed"); changed(); return; }
    for (const k of cards) st.cardsBusy.add(k);
    st.sendError = null;
    try {
      const opts = chosen();                                      // до першого очікування: те, що було на кнопках у мить натиску
      /* Закрита картка з недонесеними словами: спершу пін відкривається знову, тим самим шляхом, що й кнопка «Відкрити знову». */
      for (const k of cards) { const stuck = await reopened(k); if (stuck || disposed) throw Object.assign(new Error(stuck), { code: stuck }); }
      const own = opened ? null : await ownModes(opts.mode);
      const modes = own && Object.fromEntries(cards.map((k) => [k, listMode(opts.mode, own.get(k))]).filter(([, mode]) => mode !== opts.mode));
      await handOver({ cards, ...opts, ...(modes ? { modes } : {}) });   // `modes` є (хай порожній) — віддача з переліку: сервер бере найсуворіший із `mode`, `modes[картка]` і рядка картки; з відкритої картки вирішує її кнопка
      if (opts.mode) for (const k of cards) choices.delete(k);
    } catch (e) {
      const code = e?.code || "error";
      if (code === "ui-token") { swallow(e); return; }
      if (disposed) return;                                        // відмова для задачі, якої вже нема на екрані: тост у новій був би чужим
      refused(code);
      if (code === "way-changed") await reloadChats().then(() => { setWay(st.wayNow || st.way); }, swallow);
    } finally { for (const k of cards) st.cardsBusy.delete(k); }
    const sent = !st.sendError;
    await loadBatch().catch(swallow);
    if (st.way === "inside" && !st.card) { if (!st.chatId) await reloadChats().then(() => { st.chatId = st.current || st.chatId; }, swallow); ensureStream(); }
    changed();
    return sent;
  }
  async function cancelCard(card) {
    if (dead || disposed || typeof card !== "string") return;
    st.sendError = null;
    try { await client.taskPost(task, "cards/cancel", { card }); }
    catch (e) { const code = e?.code || "error"; if (code === "ui-token") { swallow(e); return; } st.sendError = code; try { onSendError(code); } catch { /* не валить */ } }
    await loadBatch().catch(swallow);
    changed();
  }

  async function run(name, data, at) {
    /** Досі та сама розмова, для якої дію зроблено: лише тоді відповідь міняє те, що на екрані. */
    const mine = () => st.chatId === at.chat;
    switch (name) {
      case "way": {
        const r = await client.machinePost("way", { space, way: data.value });
        const kept = insideTab;
        setWay(r.way);
        if (st.way === "inside" && !kept) st.tab = st.text.trim() ? "chat" : "cards";
        await loadBatch().catch(swallow);
        if (st.way === "inside") { ensureStream(); reopenIfClosed(); } else closeStream();
        break;
      }
      case "send": case "retry": {
        if (name === "retry") await client.taskPost(task, "batch", { add: [data.pin] });
        const text = name === "send" ? st.text : "";          // текст береться ДО будь-якого очікування: дописане за час запиту лишається в полі
        /* Елементи їдуть лише з повідомленням із композера (не з командою) і зникають тільки після прийняття. */
        const elements = name === "send" && !commandNow() ? contextNow().slice() : [];
        const seen = name === "send" && !commandNow() ? screen() : null;   // екран у мить відправки: той самий, що на чипі
        if (key && text.trim() !== "") { drafts.sendStart(key, text); flying = text; }   // відправлюване зникає з чернетки (памʼять і сховище) ДО запиту, кадр не потрібен
        if (elements.length) contexts.sendStart(key, elements);
        try {
          at.chat ||= await ensureChat();
          if (!at.chat) throw Object.assign(new Error("busy"), { code: "busy" });   // відкрили іншу розмову, поки створювалась ця: нічого не шлемо, текст вертається
          if (!st.stop) await openStream();
          const body = { text, chat: at.chat, ...(elements.length ? { context: elements } : {}), ...(seen ? { screen: seen } : {}) };
          if (new TextEncoder().encode(JSON.stringify(body)).length > BODY_MAX) throw Object.assign(new Error("message-too-large"), { code: "message-too-large" });   // сервер відмовив би 413 до читання: називаємо причину й нічого не шлемо
          /* «Було» знімається паралельно: відправка його не чекає (C2). */
          const shot = turnShot?.sending(name === "retry" ? [...st.batch.pending, data.pin] : st.batch.pending);
          let reply = null;
          try { reply = await client.taskPost(task, "send", body); }
          finally { shot?.sent(reply?.turn, at.chat); }              // і коли відправка впала: «було» на неї не чекає
          if (elements.length && !reply?.turn?.command) contexts.sent(key, elements);   // команда елементів не бере: чипи зникають, лише коли сервер не назвав хід командою
          else if (elements.length) contexts.abort(key, elements);
        } catch (e) {
          if (elements.length) contexts.abort(key, elements);
          if (text.trim() === "") throw e;
          if (key) { drafts.abort(key, text); flying = ""; }                                  // «у дорозі» знімається ДО зливання: інакше чернетка зрізала б текст, що вертається (F-1)
          if (disposed) { try { onLostText(text); } catch { /* не валить контролер */ } }   // задачу змінили, поки відправка йшла: текст зливає хазяїн (у живий контролер тієї ж задачі чи в чернетку), тут його не пишемо
          else if (key) { drafts.set(key, st.text); }                              // контролер живий: поле й так має весь текст
          throw e;
        }
        if (name === "send") st.text = withoutSent(st.text, text);   // відправлене зникає з поля; дописане за час запиту лишається (без провідних пробілів)
        if (key && text.trim() !== "") { drafts.sent(key, text); flying = ""; if (!disposed) drafts.set(key, st.text); }
        await loadBatch().catch(swallow);   // запит уже прийнято: збій перечитування пачки не помилка — наступний опит чи подія її оновлять
        break;
      }
      case "cancel": await client.taskPost(task, "cancel", at.chat ? { chat: at.chat } : {}); break;
      case "shrink": {                                           // команда йде сама (B3b): пачка, вибране й чернетка лишаються
        const text = `/${shrinkCommand().name}`;
        if (!st.stop) await openStream();
        await client.taskPost(task, "send", { text, chat: at.chat });
        await loadBatch().catch(swallow);
        break;
      }
      case "queue-cancel": {
        const mine = queued();
        if (!mine) { await loadBatch().catch(swallow); break; }      // свого ходу в черзі вже нема: чужий × не знімає
        const r = await client.taskPost(task, "queue", { cancel: true, ...(mine && mine.chat ? { chat: mine.chat } : {}) });
        turnShot?.cancelled(mine.id);                        // знятий хід картки не матиме: пара зі знімком сховищ не чекає
        const back = r && r.back;                            // текст зі знятого ходу вертається в поле, піни — в пачку (їх повертає сервер)
        if (back && Array.isArray(back.context) && key) contexts.restore(key, back.context);
        /* Зняту команду вертаємо лише в порожнє поле: перед набраним вона взяла б його собі як продовження. */
        if (back && typeof back.text === "string" && back.text.trim() && st.card) toChatDraft(back.text, !!back.command);
        else if (back && typeof back.text === "string" && back.text.trim() && !(back.command && st.text.trim())) { st.text = st.text.trim() ? `${back.text}\n${st.text}` : back.text; if (key) drafts.set(key, st.text); }
        await loadBatch().catch(swallow);
        break;
      }
      case "perm":
        await client.taskPost(task, "permission", { chat: at.chat, request: data.request, option: data.option });
        if (data.option === "allow_always") await readAlways();
        break;
      case "ask-accept": await client.taskPost(task, "answer", { chat: at.chat, request: data.request, action: "accept", answers: data.answers || {} }); break;
      case "ask-decline": await client.taskPost(task, "answer", { chat: at.chat, request: data.request, action: "decline" }); break;
      case "config": {
        at.chat ||= await ensureChat();
        if (!at.chat) break;
        const r = await client.taskPost(task, "config", { chat: at.chat, configId: data.config, value: data.value });
        if (!mine()) break;
        if (r && r.held === true && st.chat.config) {       // під час ходу налаштування чекає його кінця: на кнопці «з наступного ходу», а не помилка
          st.chat.config = { ...st.chat.config, held: { ...(st.chat.config.held || {}), [data.config]: data.value } };
        } else if (!st.stop) {
          // Потоку нема (вибір до першої відправки): подія `config` нікуди не прийшла, а відповідь маршруту несе лише `held`. Значення лежить у рядку чату (його записав хаб): перечитуємо чати
          // й засіваємо з СВІЖОГО рядка. Локально значення не пишемо — єдине джерело сервер (правило F-2). З відкритим потоком подія `config` уже все оновила: удруге не застосовуємо.
          await reloadChats();
          if (mine() && rowOf()) { st.chat.config = null; seed(); }
        }
        break;
      }
      case "context-remove": { const i = Number(data.i); if (key && Number.isInteger(i)) contexts.remove(key, i); st.sendError = null; changed(["composer"]); break; }
      case "batch-add": await client.taskPost(task, "batch", { add: data.ids || [] }); await loadBatch().catch(swallow); break;
      case "batch-remove": await client.taskPost(task, "batch", { remove: data.ids || (data.pin ? [data.pin] : []) }); await loadBatch().catch(swallow); break;
      case "restart": {
        const id = at.chat;
        if (!id || opening.has(id)) break;                         // подвійний клік: другий `open` не йде (хаб двічі повторив би журнал)
        opening.add(id);
        try { await client.taskPost(task, "chat", { action: "open", chat: id }); } finally { opening.delete(id); }
        openedChats.add(id);                                       // лише після успішного `open`, як у `reopenIfClosed`
        if (mine()) await openStream();
        break;
      }
      case "chat-delete":
        await client.taskPost(task, "chat", { action: "delete", chat: at.chat });
        if (mine()) { closeStream(); st.chatId = null; st.chat = newChat(); seedOpening(); at.done = true; }
        break;
      case "rt-recheck": {
        try { st.runtime = await client.machineGet("runtime?fresh=1"); } catch (e) { if (st.loaded) throw e; }
        if (!st.loaded && !st.loading) { st.loading = true; try { st.loadFailed = !(await load(false)); } finally { st.loading = false; } }   // перше читання не вдалось — «Перевірити знову» повторює його
        noteSeam();
        ensureStream();
        break;
      }
      default: break;
    }
  }
  return controller;
}
