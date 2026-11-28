/**
 * Навігація оболонки (0.40): власний стек Назад/Вперед + запис місця в адресу. Залежності (вікно, місце, «веди в місце») приходять
 * ззовні — модуль не знає про `app.js` і тестується на фальшивому вікні.
 *
 * ⛔ НЕ історія браузера. Кожне присвоєння `frame.src` і кожен перехід за посиланням у макеті додають запис у ЗАГАЛЬНУ історію
 * сеансу вікна, тож `history.back()/go()` ходило б спершу по записах iframe. Адреса лише ОПИСУЄ місце (`replaceState`, ніколи
 * `pushState`), а Назад/Вперед — `entries[]` + `index` тут.
 *
 *  · `sync()` — ЄДИНЕ місце запису адреси. Запис у стек — лише під ЖЕТОНОМ (`open()`/`close()`): дія-перехід відкриває його на
 *    мутації стану, перший `sync()` під ним, що ЗМІНИВ місце, записує рівно один запис і спалює жетон; `sync()` із тим самим місцем (сторонній
 *    `render()` до мутації стану) жетона не споживає; `close()` у `finally` знімає. Ні ранній вихід, ні сторонній `render()` жетона не лишають.
 *  · Поки працює `goTo` із цього модуля, `sync()` стримано (`held`): проміжні записи з `enterHome`/`wiz.requestExit` не
 *    затирають місця призначення; наприкінці стек осідає ОДИН раз із фінальним нормалізованим місцем (`settle`).
 *  · `goTo` → `true` | `false` (відмова, індекс лишається) | `'gone'` (задачі нема: запис викидаємо й ідемо до сусіднього).
 *  · Стек живе в `store` (sessionStorage); на старті місце з адреси, що відрізняється від збереженого поточного запису
 *    (глибоке посилання), додається новим записом.
 */
import { formatLocation, parseLocation } from "./location-model.js";

export const NAV_CAP = 100;

/**
 * Старт: чи йти ЗА СЕРВЕРОМ, а не за задачею з адреси (чисто, щоб тестувати). Посилання (`navigate`) — явний намір: задачу
 * перемикаємо. Перезавантаження й «назад/вперед» браузера (`reload`, `back_forward`) серверну задачу НЕ перемикають: її міг змінити
 * агент, CLI чи інше вікно, і ⌘R мовчки скасував би це. Тоді задача, ітерація, сторінка й стан з адреси відкидаються (їхній
 * сенс — у ТІЙ задачі), лишається вигляд оболонки (`m`/`v`/`h`).
 */
export function bootFollowsServer(navType, loc, current) {
  return navType !== "navigate" && Boolean(loc.t) && loc.t !== current;
}

/**
 * Mac-подібна платформа (чисто): `userAgentData.platform` → `platform` → `userAgent`. `navigator.platform` буває порожнім (застарілий,
 * у частині збірок його вже не віддають), і тоді Mac мовчки впав би в гілку Ctrl: ⌘[ перестав би працювати. Перший непорожній
 * відповідач вирішує; нічого не відповіло (або `navigator` кидає) — не Mac.
 */
export function isMacPlatform(nav) {
  try {
    const n = nav === undefined ? navigator : nav;
    for (const v of [n?.userAgentData?.platform, n?.platform, n?.userAgent]) {
      if (typeof v === "string" && v.trim()) return /Mac|iPhone|iPad|iPod/i.test(v);
    }
  } catch (e) { /* без navigator — не Mac */ }
  return false;
}

/**
 * Підказка з клавішею під платформу (чисто): тексти словника пишуть ⌘; на не-Mac показуємо Ctrl (⇧⌘Z → Ctrl+Shift+Z, ⌘Z → Ctrl+Z).
 * `mac` не задано — визначаємо за `isMacPlatform()`. Інші символи рядка не чіпає.
 */
export function keyHint(text, mac) {
  const m = mac === undefined ? isMacPlatform() : mac === true;
  return m || typeof text !== "string" ? text : text.replaceAll("⇧⌘", "Ctrl+Shift+").replaceAll("⌘", "Ctrl+");
}

/**
 * Ідентифікатор клавіші (чисто): якщо `key` — один друкований ASCII-символ, вирішує він (Dvorak/Colemak: фізична F там видає `u`/`e`
 * і не мусить красти ⌘U/⌘E); інакше (нелатинська розкладка, мертві клавіші) — фізичний `code`. Латинь `key` — у нижньому регістрі.
 */
export function keyId(ev) {
  const key = String(ev.key || "");
  return /^[\x20-\x7e]$/.test(key) ? key.toLowerCase() : String(ev.code || "");
}

/**
 * Клавіша навігації (чисто): `-1` для ⌘[ / `1` для ⌘], інакше `0`. Модифікатор — платформний: на Mac лише ⌘ (`metaKey`), інакше лише Ctrl
 * (Ctrl+[ на Mac і ⌘[ на Windows — чужі гарячі клавіші, їх не перехоплюємо). `code` поруч із `key`: на українській розкладці `[` — `х`.
 */
export function navKeyDir(ev, mac) {
  if (ev.isComposing || ev.altKey || ev.shiftKey) return 0;
  if (!(mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey)) return 0;
  const k = keyId(ev);
  if (k === "[" || k === "BracketLeft") return -1;
  if (k === "]" || k === "BracketRight") return 1;
  return 0;
}

/**
 * Клавіша пошуку (чисто): `'find'` для ⌘F, `'next'` для ⌘G, `'prev'` для ⇧⌘G, інакше `null`. Платформний модифікатор — той самий, що в
 * `navKeyDir`: на Mac лише ⌘, інакше лише Ctrl. На Mac Ctrl+F — «курсор уперед» у текстових полях, Ctrl+G — «перервати»: їх
 * перехоплювати не можна; так само ⌘F на Windows. `code` поруч із `key`: на українській розкладці `F` — `а`, `G` — `п`.
 * Shift має сенс лише для G; Alt/композиція — не наше.
 */
export function findKeyOf(ev, mac) {
  if (ev.isComposing || ev.altKey) return null;
  if (!(mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey)) return null;
  const k = keyId(ev);
  if (k === "f" || k === "KeyF") return ev.shiftKey ? null : "find";
  if (k === "g" || k === "KeyG") return ev.shiftKey ? "prev" : "next";
  return null;
}

// Поля вводу, де ⌘Z/Ctrl+Z — вбудоване скасування тексту, а не наше: рядкові `input`, `textarea`, `select`, `contenteditable`. Кнопки, прапорці й повзунки — не текстові.
const NON_TEXT_INPUT = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);
function inTextField(t) {
  try {
    if (!t || typeof t !== "object") return false;
    if (t.isContentEditable === true) return true;
    const tag = String(t.tagName || "").toUpperCase();
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    return tag === "INPUT" && !NON_TEXT_INPUT.has(String(t.type || "text").toLowerCase());
  } catch (e) { return false; }
}

/**
 * Клавіша скасування (чисто): `'undo'` для ⌘Z / Ctrl+Z, `'redo'` для ⇧⌘Z / Ctrl+⇧Z (і Ctrl+Y поза Mac), інакше `null`. Платформний модифікатор — як у `navKeyDir`/`findKeyOf`:
 * на Mac лише ⌘, інакше лише Ctrl (Ctrl+Z на Mac і ⌘Z на Windows — чужі). `keyId`: на українській розкладці `Z` — `я`, `Y` — `н` (за фізичним `code`); Dvorak/Colemak — за `key`.
 * У текстовому полі (`ev.target`) — `null`: там діє вбудоване скасування. Alt і композиція — не наше.
 */
export function undoKeyOf(ev, mac) {
  if (ev.isComposing || ev.altKey) return null;
  if (!(mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey)) return null;
  if (inTextField(ev.target)) return null;
  const k = keyId(ev);
  if (k === "z" || k === "KeyZ") return ev.shiftKey ? "redo" : "undo";
  if (!mac && (k === "y" || k === "KeyY")) return ev.shiftKey ? null : "redo";
  return null;
}

export function createNav({ win, store = null, getLoc, goTo, onChange = () => {}, cap = NAV_CAP }) {
  const norm = (loc) => formatLocation(loc);
  const urlOf = (hash) => `${win.location.pathname}${win.location.search}${hash}`;
  let entries = [];
  let index = 0;
  let held = 0;
  let token = null;
  let chain = Promise.resolve();

  const load = () => {
    try {
      const o = JSON.parse(store?.get?.() ?? "null");
      if (o && Array.isArray(o.entries) && o.entries.length && o.entries.every((x) => typeof x === "string")
        && Number.isInteger(o.index) && o.index >= 0 && o.index < o.entries.length) return o;
    } catch (e) { /* зіпсоване — починаємо з нуля */ }
    return null;
  };
  const save = () => { try { store?.set?.(JSON.stringify({ entries, index })); } catch (e) { /* без сховища стек живе до перезавантаження */ } };
  const trim = () => { while (entries.length > cap) { entries.shift(); index -= 1; } if (index < 0) index = 0; };
  /* `replaceState` може кинути (SecurityError, ліміт частоти браузера): адреса лише ОПИСУЄ місце, тож її відмова не мусить валити `sync()` у `render()`. */
  const write = (hash) => {
    try { if (win.location.hash !== hash) win.history.replaceState(win.history.state, "", urlOf(hash)); } catch (e) { /* адреса лишається старою */ }
  };

  const startHash = norm(parseLocation(win.location.hash));
  const saved = load();
  if (saved) {
    entries = saved.entries.slice();
    index = saved.index;
    trim();   // збережений стек довший за стелю (стелю зменшили чи сховище підмінили) — обрізаємо одразу
    if (startHash && entries[index] !== startHash) { entries.splice(index + 1); entries.push(startHash); index = entries.length - 1; trim(); }
  } else {
    entries = [startHash];
  }
  save();

  const flags = () => `${index > 0}|${index < entries.length - 1}`;
  let shown = flags();
  const notify = () => { const f = flags(); if (f !== shown) { shown = f; onChange(); } };

  /** Місце осіло: поточний запис = фінальне нормалізоване місце; адреса — те саме. */
  function settle() {
    const h = norm(getLoc());
    entries[index] = h;
    write(h);
    save();
    notify();
  }
  function append(h) {
    entries.splice(index + 1);
    entries.push(h);
    index = entries.length - 1;
    trim();
  }

  function open() { token = { used: false }; return token; }
  function close(tk) { if (token === tk) token = null; }

  function sync() {
    if (held) return;
    const h = norm(getLoc());
    /* Жетон спалюється ЛИШЕ записом: сторонній `render()` до мутації стану (те саме місце) його не споживає. */
    if (token && !token.used && h !== entries[index]) {
      token.used = true;
      append(h); write(h); save(); notify();
      return;
    }
    if (h !== entries[index]) { entries[index] = h; save(); }
    write(h);
    notify();
  }
  /** Зафіксувати поточне місце як перехід негайно (дії, що не роблять `render()`, напр. вибір сторінки в «Огляді»). */
  function record() { const tk = open(); sync(); close(tk); }

  const run = (task) => { const p = chain.then(task, task); chain = p.catch(() => {}); return p; };
  const lead = async (loc) => {
    held += 1;
    try { return await goTo(loc); } catch (e) { return false; } finally { held -= 1; }
  };

  function step(dir) {
    return run(async () => {
      /* Жетон дії, що не встигла закритись, не вмикає запис під час Назад/Вперед. Ціна: повільна дія, що відкрила жетон ДО Назад,
       свого запису не отримає (її місце осяде як оновлення) — вибрано замість хибного запису місця призначення. */
      token = null;
      for (;;) {
        const to = index + dir;
        if (to < 0 || to >= entries.length) return false;
        const r = await lead(parseLocation(entries[to]));
        if (r === true) { index = to; settle(); return true; }
        if (r === "gone") {
          entries.splice(to, 1);
          if (dir < 0) index -= 1;
          save(); notify();
          continue;
        }
        settle();   // відмова: стан міг зсунутись (скасований діалог) — місце осідає як є, індекс той самий
        return false;
      }
    });
  }

  /* `hashchange`, що прийшов під час `goTo`, не губиться: `run` ставить його в чергу. Вписане місце знімаємо СИНХРОННО в мить події
   * (осідання попереднього переходу перепише адресу), а виконуємо вже після нього. */
  win.addEventListener("hashchange", () => {
    const typed = win.location.hash;
    run(async () => {
      token = null;   // та сама ціна, що в `step()`: відкритий жетон не перетворює вписане місце на сторонній запис
      const h = norm(parseLocation(typed));
      if (!h) { write(entries[index]); return; }   // порожня адреса (стерли hash): повертаємо поточне місце
      if (h === entries[index]) return;
      const r = await lead(parseLocation(h));
      if (r === true) {
        const now = norm(getLoc());
        if (now !== entries[index]) append(now); else entries[index] = now;
        write(now); save(); notify();
      } else {
        write(entries[index]);   // відмова чи такого місця нема — адреса вертається
      }
    });
  });

  return {
    open, close, sync, record,
    canBack: () => index > 0,
    canFwd: () => index < entries.length - 1,
    back: () => step(-1),
    forward: () => step(1),
    entries: () => entries.slice(),
    index: () => index,
  };
}
