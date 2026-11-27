/**
 * Геометрія кадру (T-45): де на знімку лежить кожен елемент сторінки — щоб піни
 * коментарів сіли на «Огляді» туди ж, куди в живому виді.
 *
 * ⛔ Знімається ТУТ, у затворі, а не в оболонці. Лише тут сторінка в тій самій
 * розкладці, що дала пікселі кадру: прокручено (`scrollPass`), ліниве
 * розморожено, анімації дограли й заморожені (`settle`), прокрутка знову в нулі.
 * Прихована копія сторінки в оболонці цього стану не повторить — reduced-motion
 * там не емулюється, reveal-анімації не стартують, — і пін сідав би поряд із
 * місцем, про яке коментар.
 *
 * Алгоритм — `window.CommentLayerAnchor` з `app/vendor/anchor.min.js`, тобто
 * ТОЙ САМИЙ відбиток, що бере comment-layer у живому виді. Своєї копії тут
 * немає свідомо: друга реалізація розійшлась би з першою мовчки.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assetsPageOf } from "../app/frame-nav.js";

/** Версія формату. Піднімаєш — усі кадри ТИХО перезнімуться (`geoMissingIds`). */
/* 2 (29.09.2026, етап 2 T-45): прапорці `hid`/`pe` для наведення. До випуску
   T-45 — кадри v1 існують лише на стендах гілки. */
/* 3 (етап А флоу 2): `flow` — розмічені елементи (`data-flow-el`), `links` — посилання на сторінки ітерації. */
export const GEO_VERSION = 3;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ANCHOR_BUNDLE = path.join(ROOT, "app", "vendor", "anchor.min.js");

/** Шлях посилання, обрізаний до `/it-assets/…`: під названою задачею `<base>` несе `/t/<id>`. */
export function itAssetsPath(pathname) {
  const i = String(pathname || "").indexOf("/it-assets/");
  return i < 0 ? null : pathname.slice(i);
}

// У файл геометрії лягає не більше ПРИЙНЯТИХ (розпізнаних `linkTo`) посилань; решта чернетці не потрібна.
const MAX_LINKS = 300;
// Стеля сирих <a>, що їдуть зі сторінки: інакше сторінка-каталог віддасть мегабайти. Стеля НА ВХОДІ, а не після
// фільтра, інакше зовнішні посилання меню витіснили б внутрішні — тому друга стеля (`MAX_LINKS`) рахує вже прийняті.
const MAX_RAW_LINKS = 5000;
// Розмічені елементи: не більше MAX_FLOW (перші виграють), імена довші за MAX_FLOW_NAME пропускаємо (НЕ обрізаємо:
// `el` ребра мусить збігатись із ім'ям дослівно), роль ріжемо до MAX_FLOW_ROLE.
const MAX_FLOW = 500;
const MAX_FLOW_NAME = 128;
const MAX_FLOW_ROLE = 32;

/** Розпізнавач посилань для `captureGeo`: шлях `/it-assets/…` → id відкривної сторінки ЦІЄЇ ітерації. Окремо від затвора,
 *  щоб його можна було перевірити без браузера. `tree` — сирі `pages` з `/api/iteration-pages`. */
export const makeLinkTo = (it, tree) => (pathname) => {
  const p = itAssetsPath(pathname);
  return p ? assetsPageOf(p, it, tree) : null;
};

/* Виконується В СТОРІНЦІ (page.evaluate): тут немає імпортів і немає змінних модуля — усе, що потрібно, приходить
   АРГУМЕНТОМ (`maxRaw`). Прямокутники — від документа (scrollX/Y), у тих самих координатах, що `els` якоря коментатора. */
const FLOW_GEO = (lim) => {
  const rect = (el) => { const r = el.getBoundingClientRect();
    return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; };
  // Масив пар, а не обʼєкт: імена на кшталт `__proto__`/`constructor` не мають губитись; обʼєкт збирає Node.
  const flow = [], at = new Map();
  for (const el of document.querySelectorAll("[data-flow-el]")) {
    const name = el.getAttribute("data-flow-el");
    if (!name || name.length > lim.maxName) continue;
    const r = rect(el), vis = r[2] > 0 && r[3] > 0;          // display:none / нульова ширина — прямокутника немає (`null`)
    const prev = at.get(name);
    if (prev) {                                              // перший ВИДИМИЙ виграє (прихована мобільна копія часто йде першою)
      if (!prev.r && vis) { prev.r = r; prev.role = (el.getAttribute("data-flow-role") || "").slice(0, lim.maxRole); }
      continue;
    }
    if (flow.length >= lim.maxFlow) continue;
    const e = { r: vis ? r : null, role: (el.getAttribute("data-flow-role") || "").slice(0, lim.maxRole) };
    at.set(name, e); flow.push([name, e]);
  }
  const origin = location.origin, links = [], seenL = new Set();
  for (const a of document.querySelectorAll("a[href]")) {
    let u; try { u = new URL(a.href); } catch { continue; }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.origin !== origin) continue;   // чуже походження й javascript:/tel: — не наше
    const p = u.pathname;
    const text = (a.textContent || "").trim().slice(0, 80), k = `${p}\n${text}`;
    if (seenL.has(k)) continue;                              // те саме посилання двічі (меню й підвал) — один запис
    seenL.add(k);
    links.push({ path: p, r: rect(a), text });
    if (links.length >= lim.maxRaw) break;                   // стеля: посилань на сторінці-каталозі буває тисячі
  }
  return { flow, links };
};

/**
 * Геометрія відкритої сторінки. Кличеться ПІСЛЯ кадру: затвор уже заморозив
 * сторінку, прямокутники більше не їдуть.
 *
 * `<script>` лягає в `<head>`: шляхи елементів рахуються від `body`, тож
 * вставка їх не зсуває.
 *
 * `linkTo(pathname)` — id сторінки ітерації за шляхом посилання (з можливим префіксом `/t/<id>`) або `null` (чужа
 * ітерація, файл, тека). Без розпізнавача посилань немає: краще порожньо, ніж шляхи, яких ніхто не прочитає.
 */
export async function captureGeo(page, { linkTo = () => null } = {}) {
  await page.addScriptTag({ content: readFileSync(ANCHOR_BUNDLE, "utf8") });
  const g = await page.evaluate(() => window.CommentLayerAnchor.geometry(document.body));
  const f = await page.evaluate(FLOW_GEO, { maxRaw: MAX_RAW_LINKS, maxFlow: MAX_FLOW, maxName: MAX_FLOW_NAME, maxRole: MAX_FLOW_ROLE });
  const flow = Object.create(null);                          // без прототипа: `constructor`/`__proto__` — звичайні імена
  for (const [name, e] of f.flow) flow[name] = e;
  const links = [];
  for (const l of f.links) {
    const to = linkTo(l.path);
    if (to) links.push({ to, r: l.r, text: l.text });
    if (links.length >= MAX_LINKS) break;                    // стеля прийнятих — ПІСЛЯ фільтра
  }
  return { v: GEO_VERSION, els: g.els, truncated: g.truncated, flow, links };
}

/** Атомарно: унікальний `.tmp` + rename, як `writeManifest` — битого JSON посеред
 *  прогону на диску не буває, навіть коли прогін убили. */
export function writeGeo(file, geo) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(geo));
  renameSync(tmp, file);
}

/**
 * Кадри, які Є, але без геометрії поточної версії.
 *
 * Окремо від `staleIds` навмисно. `stale` малює на картці бейдж «застаріло», а
 * дизайн тут не змінювався — змінився інструмент. Бейдж відправив би дизайнера
 * шукати правку, якої немає. Тому ці кадри йдуть лише в ПЕРЕЛІК на перезйомку
 * (`runCheck`/`runShoot`), а прапорець `stale` у манифесті лишається чесним.
 *
 * `geoProblem` — пробували на цьому штампі й не вийшло. Без цієї умови такий
 * кадр перезнімався б на кожному вході в «Огляд» вічно. Новий штамп (правка
 * макета) знімає кадр заново, і там геометрію спробують ще раз.
 */
export function geoMissingIds(manifest, ids) {
  const shots = (manifest && manifest.shots) || {};
  return ids.filter((id) => {
    const s = shots[id];
    return Boolean(s) && !s.geoProblem && (!s.geo || s.geo.v !== GEO_VERSION);
  });
}
