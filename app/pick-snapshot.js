// Елемент макета → те, що піде агентові (B3b): селектор, назва для чипа, обрізаний очищений знімок. Чисто: лише читає вузол (`nodeType`, `localName`,
// `attributes`, `childNodes`, `parentElement`, `children`), тож тестується на простих обʼєктах. Сервер (`agent_context.py`) очищує все ще раз і не вірить
// цьому файлу; тут очищення потрібне, щоб чуже не летіло навіть запитом, а межі — щоб відмова прийшла дизайнерові ДО відправки.
import { esc } from "./esc.js";

/** Ті самі числа — в `agent_context.py`; рівність пінить тест. */
export const LIMITS = Object.freeze({ elements: 5, html: 2500, selector: 300, label: 80, page: 120, total: 16 * 1024 });

const DROP_TAGS = new Set(["script", "style", "template", "noscript", "iframe", "object", "embed"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const DROP_ATTRS = new Set(["value", "srcdoc", "nonce", "integrity", "checked", "selected", "ping"]);
const DATA = /(^|[\s("'=,])data:/i;
const FILE = /(^|[\s("'=,])file:(?=[/\\])/i;                              // шлях на машині: так само
/** `логін:пароль@` перед хостом адреси. */
const USERINFO = /((?:^|[\s("'=,])(?:[a-z][a-z0-9+.-]*:)?[/\\]{2})(?:[^/\\?#\s"'():@]*:(?!\s|\d{1,5}(?:[\s),;"']|$))[^/\\?#"'<>@]*@(?:[^/\\?#\s"'()<>@]*@)*|[^/\\?#\s"'()]*@)/gi;   // пароль буває з дужками й пробілом; `хост:порт` перед пробілом — не пароль
/** Адреси: запит і фрагмент часто несуть токени. Фрагмент лишається, лише коли все значення — фрагмент (`#pricing`). */
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "poster", "srcset", "xlink:href", "cite", "background", "imagesrcset"]);
const PLAIN = /^[A-Za-z0-9_-]{1,32}$/;                                     // значення `data-*` лишається лише таким; інакше імʼя без значення
/** Гачки тестів — імена вузлів, а не дані: довші й з крапкою чи двокрапкою. */
const TEST_HOOKS = new Set(["data-testid", "data-test", "data-qa", "data-cy"]);
const HOOK = /^[A-Za-z0-9_.:-]{1,64}$/;
const CSS_URL = /(url\(\s*)("[^"]*"|'[^']*'|[^)"'\s]*)/gi;
const OWN_CLASSES = new Set(["cl-hl", "cl-msel", "cl-el-flash"]);          // наші класи підсвітки (дзеркало сервера)
/** Наші шари на сторінці (той самий перелік, що `OURS` у `page-agent.js`). */
const OUR_MARKS = ["data-deai-marks", "data-comment-layer", "data-canvas-inspector"];
const NAME = /^[a-zA-Z][a-zA-Z0-9_:.-]*$/;
/** Те саме екранування, що в `html.escape` сервера: інакше чесний знімок виріс би там і отримав відмову. */
const escText = (s) => esc(s).replace(/&quot;/g, '"');                      // у тексті сервер лапок не чіпає; набране «&quot;» на цей момент уже `&amp;quot;`
const escAttr = (s) => esc(s).replace(/'/g, "&#x27;");                        // апостроф спільна `esc` лишає, а сервер екранує
/** Керівні й невидимі символи геть (лишаються перенос і табуляція), роздільники рядків — пропуском. */
const clean = (s) => String(s ?? "").replace(/[\u2028\u2029]/g, " ").replace(/(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}]/gu, "");
/** Обрізаємо по знаках, а не по половинках пар UTF-16: пів емодзі не записати в UTF-8. */
const oneLine = (s, cap) => { const x = Array.from(clean(s).replace(/\s+/g, " ").trim()); return x.length > cap ? `${x.slice(0, cap - 1).join("")}…` : x.join(""); };
/** Те саме для зрізу за довжиною рядка: відрізану першу половину пари геть. */
const noHalf = (s) => s.replace(/[\uD800-\uDBFF]$/, "");

const attrsOf = (el) => Array.from(el.attributes || []);
const attr = (el, name) => attrsOf(el).find((a) => a.name === name)?.value ?? null;
const hidden = (el) => attr(el, "hidden") !== null || (el.localName === "input" && String(attr(el, "type")).toLowerCase() === "hidden");
const ours = (el) => OUR_MARKS.some((m) => el.hasAttribute?.(m) === true) || attr(el, "id") === "cl-down";
const skipped = (el) => DROP_TAGS.has(el.localName) || hidden(el) || ours(el);
/** Чи набирає людина вміст цього вузла: `<textarea>` або редагований блок (сам чи предок; найближчий `contenteditable` вирішує). */
function typed(el) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.localName === "textarea") return true;
    const own = attr(n, "contenteditable");
    if (own !== null) return String(own).toLowerCase() !== "false";
  }
  return false;
}
/** ЄДИНИЙ обхід умісту: і знімок, і назва беруть дітей лише звідси, тож сховане, службове й набране не може потрапити ні в те, ні в те. */
const content = (el) => (skipped(el) || typed(el) ? [] : Array.from(el.childNodes || []).filter((n) => n.nodeType === 3 || (n.nodeType === 1 && !skipped(n) && NAME.test(n.localName))));

/** Адреса без запиту й фрагмента. Лишаються фрагмент на все значення (`#pricing`) і маршрут `#/…` — без його власного запиту. */
function cutUrl(value) {
  if (value.trim().startsWith("#") && !value.trim().startsWith("#/")) return value;
  const at = value.indexOf("#");
  const head = (at < 0 ? value : value.slice(0, at)).split("?")[0];
  const frag = at < 0 ? "" : value.slice(at + 1);
  return frag.startsWith("/") ? `${head}#${frag.split("?")[0]}` : head;
}
const cssUrl = (all, open, inner) => { const q = inner[0] === '"' || inner[0] === "'" ? inner[0] : ""; return `${open}${q}${cutUrl(q ? inner.slice(1, -1) : inner)}${q}`; };

/** Одне правило для атрибута (те саме — `attr_value` у `agent_context.py`; рівність пінить спільна фікстура). → значення чи `null` (атрибут геть). */
export function attrValue(name, value) {
  if (!NAME.test(name) || DROP_ATTRS.has(name) || name.startsWith("on")) return null;
  value = clean(value);                                              // СПЕРШУ очистити: невидимий знак попереду сховав би схему від правил нижче
  const scheme = value.replace(/[\t\n\r]/g, "");                        // браузер переноси й табуляції в адресі пропускає
  if (/^\s*(javascript|vbscript):/i.test(scheme)) return null;
  if (name.startsWith("data-")) return (TEST_HOOKS.has(name) ? HOOK : PLAIN).test(value) ? value : "";
  if (DATA.test(value)) return "data:(removed)";
  if (FILE.test(scheme)) return "file:(removed)";
  value = value.replace(USERINFO, "$1");
  if (name === "srcset" || name === "imagesrcset") return value.replace(/[?#]\S*/g, "");
  if (URL_ATTRS.has(name)) return cutUrl(value);
  if (name === "style") return value.replace(CSS_URL, cssUrl);
  if (name === "class") {
    const words = value.split(/\s+/).filter(Boolean);
    if (words.some((w) => OWN_CLASSES.has(w))) return words.filter((w) => !OWN_CLASSES.has(w)).join(" ") || null;
  }
  return value;
}

function openTag(el) {
  let out = `<${el.localName}`;
  for (const { name, value } of attrsOf(el)) {
    const kept = attrValue(name, value);
    if (kept !== null) out += ` ${name}="${escAttr(clean(kept))}"`;
  }
  return `${out}>`;
}

/** → `{ html, trimmed }`. Бюджет — на весь рядок разом із закривальними тегами: обрізаний знімок лишається правильною розміткою. */
export function snapshotOf(el, max = LIMITS.html) {
  let out = "", owed = 0, trimmed = false;
  const fits = (n) => out.length + owed + n <= max;
  const walk = (node) => {
    if (trimmed) return;
    if (node.nodeType === 3) {
      const text = escText(clean(node.textContent).replace(/\s+/g, " "));
      if (!text) return;
      if (fits(text.length)) { out += text; return; }
      const room = max - out.length - owed - 1;
      const cut = noHalf(text.slice(0, Math.max(0, room))).replace(/&[^;]*$/, "");      // не різати посеред `&amp;`
      if (cut) out += `${cut}…`;
      trimmed = true;
      return;
    }
    if (node.nodeType !== 1 || skipped(node) || !NAME.test(node.localName)) return;
    const open = openTag(node), close = VOID.has(node.localName) ? "" : `</${node.localName}>`;
    if (!fits(open.length + close.length)) { trimmed = true; return; }
    out += open;
    owed += close.length;
    for (const child of content(node)) walk(child);
    owed -= close.length;
    out += close;
  };
  walk(el);
  return { html: out, trimmed };
}

/** Селектор від елемента вгору до найближчого простого `id` чи до `body`; задовгий втрачає ВЕРХНІ ланки (ціль — праворуч). */
export function selectorOf(el, max = LIMITS.selector) {
  const parts = [];
  for (let n = el; n && n.nodeType === 1 && n.localName !== "html"; n = n.parentElement) {
    const id = attr(n, "id");
    if (id && /^[A-Za-z][\w-]*$/.test(id)) { parts.unshift(`#${id}`); break; }
    const same = Array.from(n.parentElement?.children || []).filter((c) => c.localName === n.localName);
    parts.unshift(same.length > 1 ? `${n.localName}:nth-of-type(${same.indexOf(n) + 1})` : n.localName);
    if (n.localName === "body") break;
  }
  while (parts.length > 1 && parts.join(" > ").length > max) parts.shift();
  return noHalf(parts.join(" > ").slice(0, max));
}

/** Видимі слова піддерева: тим самим обходом, що знімок, без схованого стилем (`display:none` у знімку лишається, у назві — ні). */
const shown = (el) => el.ownerDocument?.defaultView?.getComputedStyle?.(el)?.display !== "none";
const wordsOf = (el) => content(el).map((n) => (n.nodeType === 3 ? n.textContent : shown(n) ? wordsOf(n) : "")).join("");

/** Назва для чипа: `тег «слова»` — з `aria-label`, `alt`, `title` чи видимого тексту; без слів — лише тег. */
export function labelOf(el) {
  const named = ["aria-label", "alt", "title"].map((n) => (attr(el, n) === null ? "" : attrValue(n, attr(el, n))));
  const own = content(el).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ");
  const words = oneLine([...named, own, wordsOf(el)].find((x) => String(x ?? "").trim()) || "", 48);
  return oneLine(words ? `${el.localName} «${words}»` : el.localName, LIMITS.label);
}

export function contextItem(el, { page = "" } = {}) {
  const { html, trimmed } = snapshotOf(el);
  return { selector: selectorOf(el), label: labelOf(el), page: oneLine(page, LIMITS.page), html, ...(trimmed ? { trimmed: true } : {}) };
}

/** Байти так, як міряє сервер: компактний JSON у UTF-8. */
export const bytesOf = (items) => new TextEncoder().encode(JSON.stringify(items)).length;

/** Додати вибране до переліку: той самий елемент тієї самої сторінки замінюється; понад межу — названа відмова, перелік не міняється. */
export function addContext(list, item) {
  const at = list.findIndex((x) => x.page === item.page && x.selector === item.selector);
  const next = at < 0 ? [...list, item] : list.map((x, i) => (i === at ? item : x));
  if (next.length > LIMITS.elements) return { list, error: "context-count" };
  if (bytesOf(next) > LIMITS.total) return { list, error: "context-total" };
  return { list: next, error: null };
}
