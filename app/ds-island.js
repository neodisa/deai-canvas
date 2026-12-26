/**
 * Острівець дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): пігулка висотою `--ds-h-island` на `raised`
 * з тінню `e-2` внизу робочої зони. Ліворуч — капсула «Агент»: дві сусідні кнопки в одній групі (кнопку в кнопку не
 * вкладаємо) — пігулка [марка агента · слово стану · бейдж] і внутрішній «+» («Запитати агента»). Праворуч —
 * інструменти (`toolsHTML`, вміст лишається за `island.js`); у `done` під ними — чипи змінених сторінок. Без агента
 * острівець — лише інструменти (превʼю).
 *
 * Стан агента живе лише в пігулці (рішення власника 30.11 і 01.12): марку рухає `agent-mark.js` (власний годинник,
 * rAF; острівець лише каже їй стан), поруч — слово стану. Усі слова мови стоять в одній клітинці грида, видиме — одне:
 * ширина капсули однакова в кожному стані (М7), стан читається словом, а не лише рухом (М11). Повний текст стану —
 * у прихованій живій області `role="status"` поза кнопками; вона змінюється лише на справжню зміну стану (одне
 * оголошення). Зміни — лише через `setIslandAgent`: слово міняє `swapText`, чипи проявляються по черзі (`rise`,
 * крок 24 мс) і йдуть разом. Край рядка чипів гасне лише тоді, коли за ним сховано чип (`data-ds-more`, `attachIsland`).
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { ICONS, ico } from "./icons.js";
import { ariaKeys } from "./key-hint.js";
import { badgeHTML, chipHTML } from "./ds-tag.js";
import { swapText, rise, duration, cssCurve, canMove } from "./motion.js";
import { agentMarkSlot, mountMarks } from "./agent-mark.js";

/** Стани агента в острівці → поза марки (`agent-mark.js` v4). Слова й тексти — від викликача (i18n). */
export const ISLAND_STATES = Object.freeze({
  idle: "idle", reading: "scan", thinking: "think", working: "work", checking: "search", finishing: "write",
  editing: "fix", waiting: "ask", done: "done", stopped: "error", off: "off",
});
/** Стани «у роботі»: слово з трикрапкою під одним переливом (`agent.shimmer`). «Чекає», «Готово», «Зупинено», «Вимкнено» й спокій — без. */
export const BUSY_STATES = Object.freeze(["reading", "thinking", "working", "checking", "finishing", "editing"]);
const ELLIPSIS = "\u2026";
/** Видиме слово стану: у роботі й з `agent.shimmer` — слово й трикрапка (її кладе ДС, не словник: у двох мовах вона та сама). */
const busyOf = (agent, state = agent.state) => !!agent.shimmer && BUSY_STATES.includes(state);
const wordOf = (agent, state = agent.state) => `${agent.words[state]}${busyOf(agent, state) ? ELLIPSIS : ""}`;

/** Види торця капсули (`agent.send`): `primary` — світла заливка («піде зараз»), `default` — звичайна кнопка. «У черзі» — не вид, а `pressed`. */
export const SEND_KINDS = Object.freeze(["primary", "default"]);
/** Крок черги чипів, мс (× `--ds-motion`). */
export const CHIP_STAGGER = 24;
/** Розмір марки в пігулці, px. */
export const ISLAND_MARK = 22;
/** Вітання марки на початку сесії (`intro` → поза `appear`), мс: обчислений кінець треку `appear` у `agent-mark.js` v4
 *  (`__tracks().hybrid.appear.end`; тест звіряє). Викликач тримає `intro`, доки воно не мине. */
export const ISLAND_INTRO_MS = 2440;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Торець у нормалізованому вигляді: перевіряє вид і назву, дає значення за замовчуванням (одне джерело для розмітки й оновлення на місці). */
function sendOf(send) {
  const kind = send.kind ?? "primary";
  if (!SEND_KINDS.includes(kind)) throw new RangeError(`island send kind: ${kind}`);
  if (!send.label) throw new Error("island send needs a label");
  if (!Object.hasOwn(ICONS, send.icon ?? "up")) throw new RangeError(`island send icon: ${send.icon}`);
  return { kind, label: send.label, tip: send.tip ?? send.label, kbd: send.kbd ?? "", text: send.text == null ? "" : String(send.text),
    icon: send.icon ?? "up", pressed: send.pressed == null ? null : !!send.pressed };
}

function checkAgent(agent) {
  if (!agent) return;
  if (!has(ISLAND_STATES, agent.state)) throw new RangeError(`island state: ${agent.state}`);
  if (!agent.words || !agent.words[agent.state]) throw new Error(`island agent needs a word for ${agent.state}`);
  if (!agent.name) throw new Error("island agent needs a name");
  if (!agent.live) throw new Error("island agent needs a live text");
  if (agent.send) {
    if (agent.add || agent.count) throw new Error("island send carries the count itself: no add or count");
    sendOf(agent.send);
  }
  if (agent.count?.cap) {
    if (!agent.count.label) throw new Error("island count cap needs a label (it joins the accessible name of the pill)");
  }
}

/** Поза марки: `intro` — щойно почалась сесія (`appear` раз; викликач тримає його, доки марка вітається). */
const markOf = (agent) => (agent.intro && agent.state !== "off" ? "appear" : ISLAND_STATES[agent.state]);
/** Доступна назва пігулки: у спокої — назва панелі; інакше — назва й видиме слово (мітка в імені, WCAG 2.5.3); текст
 *  червоної крапки — теж тут (колір не єдиний носій, М11). */
const labelOf = (agent) => (agent.state === "idle" ? agent.name : `${agent.name}: ${agent.words[agent.state]}`)
  + (agent.count?.cap ? `, ${agent.count.label}` : "") + (agent.alert ? `, ${agent.alert}` : "");
/** Бейдж або — `count.cap` — нейтральний торець ПІГУЛКИ («Зовні»: число без стрілки, не кнопка; вся капсула — одна кнопка). */
const countHTML = (count) => (!count ? "" : count.cap ? `<span class="ds-island__tally">${esc(String(count.text))}</span>`
  : badgeHTML({ text: String(count.text), tone: count.tone ?? "neutral", size: "sm" }));
/** Одне місце під крапку (рішення C8): червона «полотно помітило» (`alert`) сильніша за бурштинову «чекає відповіді» (`wait`; текст не потрібен — слово стану й так «Чекає»). */
const alertHTML = (agent) => (agent.alert ? '<span class="ds-island__alert" aria-hidden="true"></span>'
  : agent.wait ? '<span class="ds-island__alert ds-island__alert--wait" aria-hidden="true"></span>' : "");

/**
 * Які краї рядка чипів гаснуть: `start` / `end` / обидва — лише той, за яким сховано більше за поле рядка (`start`, `end` —
 * поля, px), тобто чип, а не порожнє поле. Майже вміщений рядок не гасне зовсім: згасання не каже «далі ще», коли далі нічого.
 */
export function chipsEdges({ scrollLeft, scrollWidth, clientWidth, start, end }) {
  const tail = scrollWidth - clientWidth - scrollLeft;
  return [scrollLeft > start + 0.5 ? "start" : "", tail > end + 0.5 ? "end" : ""].filter(Boolean).join(" ");
}

const WATCHED = new WeakMap();
function watchChips(row) {
  const win = row?.ownerDocument?.defaultView;
  if (!win || WATCHED.has(row)) return;   // нема рядка або інертний документ (DOMParser, <template>) — нічого
  const sync = () => {
    const cs = win.getComputedStyle(row);
    const v = chipsEdges({ scrollLeft: row.scrollLeft, scrollWidth: row.scrollWidth, clientWidth: row.clientWidth,
      start: parseFloat(cs.paddingLeft) || 0, end: parseFloat(cs.paddingRight) || 0 });
    if (v) row.setAttribute("data-ds-more", v); else row.removeAttribute("data-ds-more");
  };
  row.addEventListener("scroll", sync, { passive: true });
  const ro = typeof win.ResizeObserver === "function" ? new win.ResizeObserver(sync) : null;
  if (ro) { ro.observe(row); for (const chip of row.children) ro.observe(chip); }
  WATCHED.set(row, { ro, sync });
  sync();
}
function unwatchChips(row) {
  const w = row && WATCHED.get(row);
  if (!w) return;
  w.ro?.disconnect();
  row.removeEventListener("scroll", w.sync);
  WATCHED.delete(row);
}

/** Після вставки `islandHTML` у документ: рядок чипів стежить за прокруткою й розміром і гасить лише ті краї, за якими
 *  сховано чип (`chipsEdges`). Повторний виклик нічого не дублює; без острівця, без рядка чипів чи в інертному документі —
 *  нічого. Нові рядки `setIslandAgent` підключає сам. */
export function attachIsland(island) {
  watchChips(island?.querySelector(":scope > .ds-island__chips:not([data-leaving])"));
}

/** Чи рядок `row` уже показує `html` (`chipsHTML`): порівняння вузлів, а не тексту, без стану спостерігача (`data-ds-more`).
 *  Так само для рядка, який вставив `setIslandAgent`, і для того, що намалював `islandHTML`. */
function sameChips(row, html) {
  const tpl = row.ownerDocument.createElement("template");
  tpl.innerHTML = html;
  const cur = row.cloneNode(true);
  cur.removeAttribute("data-ds-more");
  return cur.isEqualNode(tpl.content.firstElementChild);
}

function chipsHTML(chips, chipsLabel) {
  if (!chipsLabel) throw new Error("island chips need a chipsLabel");
  return `<div class="ds-island__chips"><span class="ds-island__chips-label">${esc(chipsLabel)}</span>`
    + chips.map((c) => chipHTML({ label: c.label, icon: c.icon ?? "page", attrs: c.attrs ?? "" })).join("") + "</div>";
}

/** Торець капсули (`agent.send`, рішення 07.12 «Зрощена»): правий край капсули цілком — кнопка «↑ N». `pressed`: нема — звичайна дія,
 *  `false` — її можна поставити в чергу, `true` — стоїть у черзі (порожній торець). Підказка (`tip`) — коротка фраза, назва (`label`) — повна. */
function sendHTML(send) {
  const s = sendOf(send);
  return `<button type="button" class="ds-btn ds-island__send${s.kind === "primary" ? " ds-btn--primary" : ""}" data-island="send"${extra(send.attrs)}`
    + `${s.pressed == null ? "" : ` aria-pressed="${s.pressed}"`} aria-label="${esc(s.label)}" data-tip="${esc(s.tip)}"${s.kbd ? ` data-tip-kbd="${esc(s.kbd)}"` : ""}${ariaKeys(s.kbd) ? ` aria-keyshortcuts="${ariaKeys(s.kbd)}"` : ""}>`
    + `${ico(s.icon, 16)}${s.text ? `<span class="ds-island__send-n">${esc(s.text)}</span>` : ""}</button>`;
}

function agentHTML(agent) {
  const reserve = [...new Set(Object.keys(agent.words).map((s) => wordOf(agent, s)))]
    .map((w) => `<span class="ds-island__w" data-reserve>${esc(w)}</span>`).join("");
  const add = agent.add ? buttonHTML({ label: agent.add.label, icon: "plus", kind: "ghost", size: "sm", iconOnly: true,
    kbd: agent.add.kbd ?? null, pressed: !!agent.add.pressed, attrs: `data-island="add"${extra(agent.add.attrs)}` }) : "";
  return `<div class="ds-island__agent" role="group" aria-label="${esc(agent.name)}"${agent.send ? ' data-cap="send"' : ""}>`
    + `<button type="button" class="ds-island__pill" data-island="agent"${extra(agent.attrs)} aria-pressed="${!!agent.pressed}" aria-label="${esc(labelOf(agent))}"`
    + ` data-tip="${esc(agent.tip ?? agent.name)}"${agent.description ? ` aria-description="${esc(agent.description)}"` : ""}><span class="ds-island__mark" aria-hidden="true">${agentMarkSlot(markOf(agent), ISLAND_MARK, agent.key ?? "island")}</span>`
    + `<span class="ds-island__word" aria-hidden="true">${reserve}<span class="ds-island__w${busyOf(agent) ? " ds-island__w--busy" : ""}">${esc(wordOf(agent))}</span></span>`
    + `<span class="ds-island__count">${countHTML(agent.count)}</span>${alertHTML(agent)}</button>`
    + `${add}${agent.send ? sendHTML(agent.send) : ""}</div>`;
}

/**
 * Острівець. `agent` — `{ state, words, name, live, key, intro, pressed, count, alert, add, attrs }` або `null` (лише
 * інструменти): `words` — слово для кожного стану мови (усі тримають ширину; з `shimmer: true` слова станів `BUSY_STATES` ідуть із трикрапкою
 * під одним переливом, і в резерві теж зі нею — ширина пігулки не залежить від стану, М7), `name` — назва панелі («Агент»), `live` —
 * повний текст стану для читача екрана, `key` — ключ годинника марки (за замовчуванням `island`), `count` —
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `tip` і `description` — підказка пігулки (`data-tip`, типово `name`) і її довгий опис
 * (`aria-description`; без нього атрибута нема): обидва `setIslandAgent` міняє на місці; `count.cap` — число нейтральним торцем у самій пігулці (`{ text, cap: true, label }`: `label` —
 * «2 коментарі чекають» — іде в назву пігулки; не кнопка, не має підказки й фокуса); `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
 * край: «↑ N»; без `add` і `count` — число несе сам торець); `attrs` — довірені атрибути викликача на пігулці (`agent.attrs`), у «+»
 * (`agent.add.attrs`) і в торці (`agent.send.attrs`), сталі: `setIslandAgent` їх не міняє. Окремої кнопки-лічильника (`agent.counter`, 0.42) більше нема:
 * число живе лише в торці («Тут») або в нейтральному торці пігулки («Зовні»). `chips` (`[{ label, icon, attrs }]`) — лише після скінченого ходу (`done` чи `waiting`), з видимим
 * підписом `chipsLabel`. `topHTML` — верхня секція (композер над островком): острівець у повному розмірі, ряд по центру під нею; далі її
 * відкриває й закриває `setIslandTop`. Марку домальовує `mountMarks` (`agent-mark.js`) після вставки в документ.
 */
export function islandHTML({ agent = null, toolsHTML = "", chips = [], chipsLabel = "", attrs = "", topHTML = "" } = {}) {
  checkAgent(agent);
  if (chips.length && agent?.state !== "done" && agent?.state !== "waiting") throw new Error("island chips belong to a finished turn");
  return `<div class="ds-island" data-tip-side="above"${agent ? ` data-state="${agent.state}"` : ""}${topHTML ? ' data-top="open"' : ""}${extra(attrs)}>`
    + `${topHTML ? `<div class="ds-island__top">${topHTML}</div>` : ""}<div class="ds-island__row">`
    + `${agent ? agentHTML(agent) : ""}<div class="ds-island__tools">${toolsHTML}</div></div>`
    + `${chips.length ? chipsHTML(chips, chipsLabel) : ""}${agent ? `<div class="ds-island__live" role="status">${esc(agent.live)}</div>` : ""}</div>`;
}

/** Число пігулки на місці: торець (`count.cap`) лишається тим самим вузлом, міняється лише текст; поява й зникнення — вставка й зняття. */
export function syncCount(box, count) {
  const tally = box.querySelector(":scope > .ds-island__tally");
  if (count?.cap && tally) { if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }
  box.innerHTML = countHTML(count);
}

/** Торець на місці (`agent.send`): зʼявився — вставляється, зник — знімається (фокус із нього йде на пігулку), лишився — той самий вузол міняє
 *  вигляд, назву, число й іконку. Нічого не перебудовується: острівець, марка, жива область і фокус ті самі. */
export function syncSend(island, agent) {
  const group = island.querySelector(".ds-island__agent");
  const cur = group.querySelector(':scope > [data-island="send"]');
  if (!agent.send) {
    if (cur) {
      if (cur.contains(cur.ownerDocument.activeElement)) group.querySelector(".ds-island__pill").focus({ preventScroll: true });
      cur.remove();
    }
    group.removeAttribute("data-cap");
    return;
  }
  const s = sendOf(agent.send);
  if (!cur) { group.insertAdjacentHTML("beforeend", sendHTML(agent.send)); group.setAttribute("data-cap", "send"); return; }
  cur.classList.toggle("ds-btn--primary", s.kind === "primary");
  if (s.pressed == null) cur.removeAttribute("aria-pressed"); else cur.setAttribute("aria-pressed", String(s.pressed));
  cur.setAttribute("aria-label", s.label);
  cur.setAttribute("data-tip", s.tip);
  if (s.kbd) cur.setAttribute("data-tip-kbd", s.kbd); else cur.removeAttribute("data-tip-kbd");
  if (ariaKeys(s.kbd)) cur.setAttribute("aria-keyshortcuts", ariaKeys(s.kbd)); else cur.removeAttribute("aria-keyshortcuts");
  const n = cur.querySelector(":scope > .ds-island__send-n");
  if (!s.text) n?.remove();
  else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }
  else cur.insertAdjacentHTML("beforeend", `<span class="ds-island__send-n">${esc(s.text)}</span>`);
  if (cur.querySelector(":scope > svg use")?.getAttribute("href") !== `#i-${s.icon}`) {
    cur.querySelector(":scope > svg")?.remove();
    cur.insertAdjacentHTML("afterbegin", ico(s.icon, 16));
  }
}

/**
 * Змінити стан агента на місці (`agent` — як в `islandHTML`, разом із `chips` і `chipsLabel`; острівець має бути
 * зібраний з агентом). Нічого не перестворюється: марка отримує нову позу тим самим ключем (годинник іде далі,
 * `agent-mark.js` змішує з пози на екрані), слово — `swapText` (М4, М7), назва пігулки, бейдж, крапка й «+» — одразу.
 * Жива область міняє текст лише тоді, коли він інший: повторна перемальовка того самого стану нічого не оголошує.
 * Чипи: прихід `done` — кожен підіймається по черзі (`rise`, крок 2, затримка `CHIP_STAGGER` × номер); вихід із `done`
 * — гаснуть разом (крок 1, `ease-in`) і зникають; `done` → `done` з іншими чипами чи підписом — заміна одразу, а з тими
 * самими рядок лишається як є (прокрутка й згасання теж): застосунок перемальовує острівець на будь-яку зміну моделі.
 * Повертає масив анімацій.
 */
export function setIslandAgent(island, agent, env) {
  if (!agent) throw new Error("setIslandAgent needs an agent");
  checkAgent(agent);
  const chips = agent.chips ?? [];
  if (chips.length && agent.state !== "done" && agent.state !== "waiting") throw new Error("island chips belong to a finished turn");
  if (chips.length && !agent.chipsLabel) throw new Error("island chips need a chipsLabel");
  const out = [];
  island.setAttribute("data-state", agent.state);
  const slot = island.querySelector(".ds-island__mark > [data-am-slot]");
  const mark = markOf(agent);
  if (slot.getAttribute("data-am-state") !== mark) { slot.setAttribute("data-am-state", mark); mountMarks(slot.parentElement); }
  const box = island.querySelector(".ds-island__word");
  out.push(...swapText(box, wordOf(agent), env));
  /* `swapText` дає новому слову клас поточного: перелив — лише на слові «у роботі», і те саме слово в іншому стані його не тримає */
  box.querySelector(":scope > .ds-island__w:not([data-reserve]):not([data-leaving])")?.classList.toggle("ds-island__w--busy", busyOf(agent));
  const pill = island.querySelector(".ds-island__pill");
  pill.setAttribute("aria-label", labelOf(agent));
  pill.setAttribute("aria-pressed", String(!!agent.pressed));
  pill.setAttribute("data-tip", agent.tip ?? agent.name);
  if (agent.description) pill.setAttribute("aria-description", agent.description); else pill.removeAttribute("aria-description");
  syncCount(pill.querySelector(".ds-island__count"), agent.count);
  pill.querySelector(".ds-island__alert")?.remove();
  const dot = alertHTML(agent);
  if (dot) pill.insertAdjacentHTML("beforeend", dot);
  const add = island.querySelector('[data-island="add"]');
  if (add) add.setAttribute("aria-pressed", String(!!agent.add?.pressed));
  syncSend(island, agent);
  const live = island.querySelector(".ds-island__live[role=status]");
  if (live.textContent !== agent.live) live.textContent = agent.live;
  const old = island.querySelector(":scope > .ds-island__chips:not([data-leaving])");
  if (old && chips.length) {
    const html = chipsHTML(chips, agent.chipsLabel);
    if (sameChips(old, html)) { watchChips(old); return out; }   // ті самі чипи й підпис — рядок лишається (прокрутка, фокус, згасання) і під наглядом
    unwatchChips(old); old.outerHTML = html; attachIsland(island); return out;
  }
  if (old) {
    unwatchChips(old);
    old.setAttribute("data-leaving", "");
    const fade = typeof old.animate === "function"
      ? old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(1, env.scale ?? 1), easing: cssCurve("in"), fill: "forwards" }) : null;
    if (fade) { fade.finished.then(() => old.remove(), () => {}); out.push(fade); } else old.remove();
  }
  if (chips.length) {
    island.querySelector(":scope > .ds-island__row").insertAdjacentHTML("afterend", chipsHTML(chips, agent.chipsLabel));
    const row = island.querySelector(":scope > .ds-island__chips:not([data-leaving])");
    watchChips(row);
    [...row.querySelectorAll(".ds-chip")].forEach((chip, i) => { const a = rise(chip, env, { delay: i * CHIP_STAGGER }); if (a) out.push(a); });
  }
  return out;
}

/* ───── Верхня секція: композер над островком (рішення 07.12, «Рух») ───── */

/** `clip-path` для рамки `inner` усередині рамки `outer` (обидві — `getBoundingClientRect`): `inset(… round R)`, px, не менше нуля. Чиста. */
export function topClip(inner, outer, radius) {
  const px = (n) => `${Math.max(0, Math.round(n * 100) / 100)}px`;
  return `inset(${px(inner.top - outer.top)} ${px(outer.right - inner.right)} ${px(outer.bottom - inner.bottom)} ${px(inner.left - outer.left)} round ${radius})`;
}

const TOP_RUNS = new WeakMap();
/** Тінь на час маски (R-3): `clip-path` острівця зрізає його зовнішню тінь на весь рух і повертає її одразу в кінці, тож поки маска йде, тінь малює ОБГОРТКА острівця —
 *  `filter` зі стилю ДС (слід за видимою, обрізаною формою). Ставимо там, де ставимо маску, знімаємо в `settle` (будь-який кінець); власний фільтр обгортки повертаємо. */
const CAST = "var(--ds-e-2-cast)";
const castOn = (island, run) => { const w = island.parentElement; if (!w || run.cast) return; run.cast = { w, prev: w.style.filter }; w.style.filter = CAST; };
const castOff = (run) => { const c = run.cast; if (!c) return; run.cast = null; c.w.style.filter = c.prev; };

/** Помилка створення анімації (`animate` кинув): `setIslandTop` її ловить, усе інше пропускає. */
class AnimateFailed extends Error {}
const play = (el, frames, opts) => { try { return el.animate(frames, opts); } catch (e) { throw new AnimateFailed(e?.message, { cause: e }); } };

/**
 * Верхня секція острівця на місці (`content`: рядок розмітки, вузол — його перепідвішують, а не перестворюють, — або `null` — закрити).
 * Нічого не перебудовується: острівець, марка й жива область ті самі, секція зʼявляється й зникає вставкою й зняттям.
 *
 * Відкриття: острівець одразу в повному розмірі, а видно його маска `clip-path` від рамки старого острівця до повної (крок 3, `ease-out`,
 * радіус — справжній `--_r` острівця, не літерал); секція проявляється за той самий час; діти ряду доїжджають із місць, де стояли (поміряна
 * різниця, не число). Закриття: маска стискається до рамки острівця без секції (її міряємо, ненадовго сховавши секцію й повернувши — фокус
 * лишається), `ease-in-out`; секція гасне кроком 2, `ease-in`. «Менше руху» (`canMove`) — лише згасання секції. Сховане вікно — без анімацій.
 *
 * Перерване (відкрив → закрив → відкрив) веде з видимого місця: початок маски — поточний `clip-path`, прозорість — поточна. Кінцевий вигляд ставимо
 * САМІ, не покладаємось на `fill` чи `finished`: `settle` знімає всі анімації й у закритті прибирає секцію й `data-top`; він іде від `finished`
 * усіх анімацій (`allSettled`: скасована теж кінець) і від запасного таймера. Новіший виклик знімає попередній, не чіпаючи DOM.
 * Порядок у кадрі: СПОЧАТКУ `setIslandAgent`, ПОТІМ `setIslandTop` — друга міряє місця дітей ряду, а перша їх міняє (торець зʼявляється, слово змінюється);
 * навпаки ковзання дітей поїхало б до застарілого місця. `setIslandAgent` секції не торкається (тест).
 * Секція, зібрана `topHTML`, про рядок нічого не знає: перший такий самий рядок вставиться в неї ще раз (один раз), далі — ні. Вміст зі станом (поле, яке вводять)
 * тому завжди передають ВУЗЛОМ, а не рядком.
 * Повертає `{ animations, done }`: `done` виконується, коли кінцевий вигляд поставлено (чи виклик витіснено новішим).
 */
export function setIslandTop(island, content, env) {
  const doc = island.ownerDocument, win = doc.defaultView;
  const run = TOP_RUNS.get(island) ?? { gen: 0, anims: [], finish: null, html: null, done: null, cast: null };
  TOP_RUNS.set(island, run);
  const row = island.querySelector(":scope > .ds-island__row");
  const kids = [...row.children];
  const topNow = () => island.querySelector(":scope > .ds-island__top");
  const open = content != null;
  const moving = run.anims.some((a) => a.playState === "running");
  const top0 = topNow();
  const settled = island.getAttribute("data-top") === "open" && !moving;

  /* Однакового вмісту не вставляємо вдруге: той самий вузол уже стоїть — нічого; той самий рядок, що й востаннє, — нічого (інакше `innerHTML` скинув би введене
     в полі секції й зіпсував фокус). Новий рядок чи інший вузол — міняємо; `run.html` — що вставлено рядком востаннє (нова чи знята секція — нічого). */
  const put = (top) => {
    if (typeof content === "string") {
      if (run.html === content) return;
      top.innerHTML = content;
      run.html = content;
    } else {
      if (top.childNodes.length === 1 && top.firstChild === content) return;
      /* Вузол, що вже стоїть в іншому місці сторінки (композер із панелі), переносимо `moveBefore`, де він є: фокус, виділення й відкрите меню лишаються; без нього — звичайна вставка. */
      if (content.isConnected && content.parentNode && top.isConnected && typeof top.moveBefore === "function") {
        for (const k of [...top.childNodes]) if (k !== content) k.remove();
        try { top.moveBefore(content, null); run.html = null; return; } catch { /* вставка нижче */ }
      }
      top.replaceChildren(content);
      run.html = null;
    }
  };
  /* Повтор у тому ж напрямку (відкриття, що йде, і ще «відкрити»; закриття, що йде, і ще «закрити») нічого не перезапускає: вміст ставимо за тими самими
     правилами, а анімації, їхній запасний таймер і `done` лишаються й повертаються ті самі. Покоління не змінюємо, тож `settle` першого виклику чинний.
     План B2 кличе цю функцію на кожному кадрі, тож це — договір, а не оптимізація. Інший напрямок працює, як раніше (нижче). */
  if (moving && top0 && island.getAttribute("data-top") === (open ? "open" : "closing")) {
    if (open) put(top0);
    return { animations: run.anims, done: run.done };
  }
  /* Міряємо лише тоді, коли рух справді почнеться (кожне читання розмірів чи стилю — примусова розкладка, а ця функція йде щокадру): не в спокої («відкрито» чи
     «закрито»), не при повторі, не в схованому вікні. Що видно зараз (разом з анімацією, що ще йде) — ДО зняття попередніх анімацій (`prev` нижче). */
  const quiet = (open && settled && top0) || (!open && !top0);
  const animated = typeof island.animate === "function" && !doc.hidden;
  let frame0 = null, kids0 = null, clip0 = "none", fade0 = null;
  if (!quiet && animated) {
    frame0 = island.getBoundingClientRect();
    kids0 = kids.map((k) => k.getBoundingClientRect());
    clip0 = moving ? win.getComputedStyle(island).clipPath : "none";
    fade0 = moving && top0 ? win.getComputedStyle(top0).opacity : null;
  }
  const gen = ++run.gen;
  const prev = run.finish;
  run.finish = null;
  prev?.(true);                                           // попередній виклик: анімації знято, «готово» виконано, DOM не чіпаємо

  let resolve;
  const done = new Promise((r) => { resolve = r; });
  if (quiet) { if (open) put(top0); resolve(); return { animations: [], done }; }   // уже відкрито: лише вміст, без руху; закрити те, чого нема, — нічого

  const radius = animated ? win.getComputedStyle(island).getPropertyValue("--_r").trim() || "0px" : "0px";
  const move = animated && canMove(env);
  const scale = env.scale ?? 1;
  const ms3 = duration(3, scale), ms2 = duration(2, scale);
  const later = env.setTimeout ?? win.setTimeout.bind(win), cancelLater = env.clearTimeout ?? win.clearTimeout.bind(win);
  const anims = [];
  const report = env.reportError ?? win.reportError?.bind(win);
  /* Діти ряду доїжджають на поміряну різницю `dx` (не на число): відкриття — із попереднього місця до природного, закриття — до нового й там лишаються. */
  const glide = (dxOf, forward) => kids.forEach((k, i) => {
    const dx = dxOf(k, i);
    if (Math.abs(dx) < 0.5) return;
    anims.push(play(k, forward ? [{ transform: "none" }, { transform: `translateX(${dx}px)` }] : [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
      { duration: ms3, easing: cssCurve("out"), ...(forward ? { fill: "forwards" } : {}) }));
  });

  /* Анімацію можна не створити (кидає `animate`: некоректні кадри, зламаний вузол): тоді що встигло створитись — скасовуємо, а кінцевий вигляд ставить `settle`
     нижче, так само як без руху. Через `animate` виклик не кидає назовні й не лишає острівець на півдорозі; будь-яка інша помилка йде далі. */
  try {
    if (open) {
      let top = top0;
      if (!top) { top = doc.createElement("div"); top.className = "ds-island__top"; island.prepend(top); run.html = null; }
      put(top);
      island.setAttribute("data-top", "open");
      if (animated) {
        if (move) {
          anims.push(play(island, [{ clipPath: clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClientRect(), radius) }, { clipPath: `inset(0px round ${radius})` }],
            { duration: ms3, easing: cssCurve("out") }));
          castOn(island, run);
          glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, false);
        }
        anims.push(play(top, [{ opacity: fade0 ?? 0 }, { opacity: 1 }], { duration: ms3, easing: cssCurve("out") }));
      }
    } else {
      const top = top0;
      const active = top.contains(doc.activeElement) ? doc.activeElement : null;
      let small = frame0, kids1 = kids0;
      if (animated) {
        top.style.display = "none"; island.removeAttribute("data-top");
        small = island.getBoundingClientRect(); kids1 = kids.map((k) => k.getBoundingClientRect());
        top.style.display = ""; island.setAttribute("data-top", "closing");
        if (active && doc.activeElement !== active) active.focus({ preventScroll: true });
        if (move) {
          anims.push(play(island, [{ clipPath: clip0 !== "none" ? clip0 : `inset(0px round ${radius})` }, { clipPath: topClip(small, frame0, radius) }],
            { duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));
          castOn(island, run);
          glide((k, i) => kids1[i].left - kids0[i].left, true);
        }
        anims.push(play(top, [{ opacity: fade0 ?? 1 }, { opacity: 0 }], { duration: ms2, easing: cssCurve("in"), fill: "forwards" }));
      } else island.setAttribute("data-top", "closing");
    }
  } catch (e) {
    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна
    try { report?.(e.cause ?? e); } catch { /* звіт не мусить ламати кінцевий стан */ }     // збій анімації не мовчить: причина — у `reportError` середовища (у браузері `window.reportError`)
    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }
    anims.length = 0;
  }

  run.anims = anims;
  run.done = done;
  let timer = 0;
  const settle = (superseded = false) => {
    if (!superseded && run.gen !== gen) return;
    cancelLater(timer);
    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }
    castOff(run);
    if (run.gen === gen) { run.anims = []; run.finish = null; }
    if (!superseded && !open) { topNow()?.remove(); island.removeAttribute("data-top"); }
    resolve();
  };
  run.finish = settle;
  if (!anims.length) settle();
  else {
    Promise.allSettled(anims.map((a) => a.finished)).then(() => settle());
    timer = later(() => settle(), Math.max(ms3, ms2) + 80);   // запасний кінець: у сховану вкладку `finished` може не прийти
  }
  return { animations: anims, done };
}
