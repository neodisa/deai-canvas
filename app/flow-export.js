// flow-2c: П Т-В9 — оркестратор експорту флоу: PDF (друк браузера), PNG, Markdown. DOM є, знання `app.js` — ні: усе через `deps`.
// Експорт НІЧОГО не пише у файли власника: PDF — друк, PNG і текст — завантаження чи буфер обміну.
import { A3, estimateBytes, fitDocumentBudget, planDocument, planFlowPages } from "./flow-export-plan.js";
import { flowMarkdown } from "./flow-export-md.js";
import { paintPng } from "./flow-export-png.js";
import { sceneToSvg } from "./flow-export-svg.js";
import { flowCrumbs, flowTree } from "./flow-tree.js";
import { t as tDefault } from "./i18n.js";

/** Імʼя файла: лише `[A-Za-z0-9_-]`, послідовності решти → «-», краї обрізано; порожнє → `flow`. */
export const safeName = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "flow";

const pad2 = (n) => String(n).padStart(2, "0");
const dmy = (d) => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
const boxOf = (sc) => ({ x: sc.x0, y: sc.y0, w: Math.max(1, sc.w - sc.x0), h: Math.max(1, sc.h - sc.y0) });

/** Кольори для друку: ті самі токени, що малює полотно (з `getComputedStyle` сцени), у формі, яку чекають `sceneToSvg` і `paintPng`. Порожні не передаються. */
export function readTokens(stage) {
  const cs = getComputedStyle(stage), v = (n) => cs.getPropertyValue(n).trim() || undefined;
  const all = { main: v("--fv-main"), other: v("--fv-edge"), back: v("--fv-edge"), draft: v("--fv-draft"), removing: v("--bad-ink"), ink: v("--text"), muted: v("--muted"), chip: v("--card"), paper: v("--bg") };
  return Object.fromEntries(Object.entries(all).filter(([, x]) => x));
}

/**
 * Корінь друку `#fx-print`: перша(і) сторінка(и) — зміст (лише коли флоу більше одного), далі плитки кожного флоу.
 * Сторінка = шапка (шлях · ітерація · дата) + SVG плитки + підвал «Сторінка N з M». Усі шапки й підвали — `textContent`;
 * через `insertAdjacentHTML` іде лише рядок `sceneToSvg` (екранований за побудовою).
 * @param doc `planDocument(...)`: `{tocPages, entries: [{title, crumbs, plan, scenes: {frames, schema}, firstPage}], total}`
 */
export function buildPrintRoot(doc, { t = tDefault, date = "", iteration = "", tokens = {} } = {}) {
  const root = document.createElement("div");
  root.id = "fx-print";
  /* `@page` — лише в корені друку: правило в `styles.css` робило б A3 альбомну для КОЖНОГО `window.print()` застосунку. Стиль іде в DOM разом із коренем і зникає разом із ним. */
  const pageRule = document.createElement("style");
  pageRule.textContent = "@page{size:A3 landscape;margin:8mm}";
  root.append(pageRule);
  for (const [k, p] of [["ink", "--fx-ink"], ["muted", "--fx-muted"], ["paper", "--fx-paper"]]) if (tokens[k]) root.style.setProperty(p, tokens[k]);
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
  const page = (head, fillBody, foot) => {
    const p = el("section", "fx-page"), b = el("div", "fx-b");
    fillBody(b);
    p.append(el("div", "fx-h", head), b, el("div", "fx-f", foot));
    return p;
  };
  const meta = (s) => [s, iteration, date].filter(Boolean).join(" · ");
  let n = 0;
  const foot = (extra) => [t("fexPage", n, doc.total), extra].filter(Boolean).join(" · ");

  if (doc.tocPages) {
    const per = Math.ceil(doc.entries.length / doc.tocPages);
    for (let i = 0; i < doc.tocPages; i++) {
      n++;
      root.append(page(meta(t("fexToc")), (b) => {
        const list = el("div", "fx-toc");
        for (const e of doc.entries.slice(i * per, (i + 1) * per)) {
          const r = el("div", "fx-toc-r");
          r.append(el("span", "", e.crumbs.join(" / ")), el("span", "", String(e.firstPage)));
          list.append(r);
        }
        b.append(list);
      }, foot()));
    }
  }
  for (const e of doc.entries) {
    const scene = e.plan.level === "frames" ? e.scenes.frames : e.scenes.schema;
    e.plan.tiles.forEach((tile, i) => {
      n++;
      const extra = e.plan.tiles.length > 1 ? t("fexPart", tile.col + 1, tile.row + 1) : e.plan.level === "schema" && e.plan.why ? t("fexSchemaNote", e.plan.why) : "";
      root.append(page(meta(e.crumbs.join(" / ")), (b) => b.insertAdjacentHTML("beforeend", sceneToSvg(scene, tokens, { tile, scale: e.plan.scale, page: n })), foot(extra)));
    });
  }
  return root;
}

/** Safari не блокує `print()`: корінь тримаємо до `afterprint`, але не довше за цю межу (захист, якщо подія не прийде). */
export const PRINT_FALLBACK_MS = 60000;
/** «Усі флоу»: скільки максимум чекати знімки й геометрію ОДНОГО флоу. Далі друкуємо те, що є (кадри без знімка — сірі заглушки). */
export const SETTLE_MAX_MS = 15000;
const STALE = Object.assign(new Error("flow-export: stale"), { stale: true });

/** Друк: ставить `body.fx-printing`, кличе `window.print()`, прибирає корінь і клас на `afterprint` і одразу після повернення (ідемпотентно). Без `window.print` — тост, у DOM нічого.
 *  Справжній `print()` блокує вкладку й повертає `undefined` — тоді прибираємо одразу після повернення. Якщо повернув обіцянку (обгортка, вбудований перегляд) — тримаємо корінь, поки вона не закінчиться
 *  або не прийде `afterprint`: від цього залежить і `busy()` оркестратора (він знімається, коли друк закінчено). */
export async function printRoot(root, { toast, t = tDefault, fallbackMs = PRINT_FALLBACK_MS } = {}) {
  if (typeof window.print !== "function") { toast?.(t("fexPrintFail")); return; }
  let ended, fired = false, timer;
  const over = new Promise((r) => { ended = r; });
  const done = () => { window.removeEventListener("afterprint", onAfter); root.remove(); document.body.classList.remove("fx-printing"); ended(); };
  const onAfter = () => { fired = true; done(); };
  window.addEventListener("afterprint", onAfter);
  document.body.append(root);
  document.body.classList.add("fx-printing");
  try {
    const r = window.print();
    if (fired) return;                                                                          // Chrome: print() блокує, afterprint уже прийшов — корінь прибрано
    if (r && typeof r.then === "function") await Promise.race([r.then(() => {}, () => {}), over]);
    else await Promise.race([over, new Promise((res) => { timer = setTimeout(res, fallbackMs); })]);   // Safari: print() повертає одразу, а діалог ще малюється з кореня
  } finally { clearTimeout(timer); done(); }
}

/** Знімки друк бере з SVG `<image>`: чекаємо завантаження й декодування ВСІХ (плитками по 4), інакше аркуш вийде порожнім. */
async function preload(root) {
  const hrefs = [...new Set([...root.querySelectorAll("image")].map((i) => i.getAttribute("href")).filter(Boolean))];
  for (let i = 0; i < hrefs.length; i += 4) {
    await Promise.all(hrefs.slice(i, i + 4).map(async (h) => { const im = new Image(); im.src = h; try { await im.decode(); } catch { /* зламаний знімок — порожнє місце, не збій друку */ } }));
  }
}

/** Запис одного флоу для документа: план, обидві сцени на масштабі плитки (рівень вибере бюджет документа), обсяг знімків. */
function collectEntry(view, parsed, flowId, W) {
  const f1 = view.sceneAt(1, 1), s1 = view.sceneAt(0, 1);
  const framesBox = boxOf(f1), schemaBox = boxOf(s1);
  const bytes = estimateBytes(f1.items.filter((i) => i.type === "frame" && i.src));
  const plan = planFlowPages({ framesBox, schemaBox, W, bytes });
  const schemaPlan = planFlowPages({ framesBox, schemaBox, W, bytes: Infinity });
  const crumbs = flowCrumbs(parsed, flowId).map((c) => c.title);
  return { flowId, title: crumbs[crumbs.length - 1] ?? flowId, crumbs, plan, schemaPlan, bytes,
    scenes: { frames: plan.level === "frames" ? view.sceneAt(1, plan.scale) : null, schema: view.sceneAt(0, schemaPlan.scale) } };
}

/**
 * @param deps `{ t, view(), parsed(), flowId(), width(), iteration(), mkLiteView(host), toast(msg), copy(text) → Promise<boolean>, download(blob, name), print(root) → Promise<void>, now() }`
 * Знімки (`src`/розмір) сцена бере з залежностей самого виду, окремого `shots` оркестратору не треба.
 */
export function createFlowExport(deps) {
  let busy = false;
  const t = (...a) => (deps.t ?? tDefault)(...a);
  const items = () => [
    { kind: "pdf1", label: t("fexPdfOne"), sub: t("fexPdfOneS") },
    { kind: "pdfall", label: t("fexPdfAll"), sub: t("fexPdfAllS") },
    { kind: "png", label: t("fexPng") },
    { kind: "md", label: t("fexMd"), sub: t("fexMdS") },
  ];
  const stamp = (iteration) => ({ date: dmy(deps.now ? deps.now() : new Date()), iteration });
  /** Знімок «покоління» (задача + ітерація) на старті запуску: зміна посеред експорту скасовує його, а не мішає ітерації. */
  const watch = () => { const g0 = deps.gen?.(); return () => { if (deps.gen && deps.gen() !== g0) throw STALE; }; };
  const countNoShots = (docEntries) => docEntries.reduce((s, e) => s + (e.plan.level === "frames" ? e.scenes.frames.items.filter((i) => i.type === "frame" && i.noshot).length : 0), 0);

  async function printDoc(entries, tokens, { iteration, guard }) {
    guard();
    const fitted = fitDocumentBudget(entries);
    const doc = planDocument(fitted);
    const miss = countNoShots(doc.entries);
    if (miss) deps.toast(t("fexNoShots", miss));
    const root = buildPrintRoot(doc, { t, tokens, ...stamp(iteration) });
    await preload(root);
    guard();
    await (deps.print ? deps.print(root) : printRoot(root, { toast: deps.toast, t, fallbackMs: deps.printFallbackMs }));
  }

  async function pdf1() {
    const guard = watch(), iteration = String(deps.iteration?.() ?? "");
    const view = deps.view(), parsed = deps.parsed(), id = deps.flowId();
    await printDoc([collectEntry(view, parsed, id, deps.width())], readTokens(view.kit().stage), { iteration, guard });
  }

  async function pdfall() {
    const guard = watch(), iteration = String(deps.iteration?.() ?? "");
    const view = deps.view(), parsed = deps.parsed(), W = deps.width(), tokens = readTokens(view.kit().stage);
    const flows = [];
    const walk = (n) => { if (n.steps > 0) flows.push(n.id); n.kids.forEach(walk); };
    flowTree(parsed).forEach(walk);
    if (!flows.length) { deps.toast(t("fexFail")); return; }
    const entries = [];
    for (let i = 0; i < flows.length; i++) {
      deps.toast(t("fexProgress", i + 1, flows.length));
      const host = document.createElement("div");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText = "position:fixed;left:-20000px;top:0;width:1600px;height:1000px;pointer-events:none;visibility:hidden";
      document.body.append(host);
      const lite = deps.mkLiteView(host);
      try {
        lite.show({ parsed, flowId: flows[i], width: W, lite: true, readonly: true });
        let timer;
        try { await Promise.race([lite.settled(), new Promise((r) => { timer = setTimeout(r, deps.settleMaxMs ?? SETTLE_MAX_MS); })]); } finally { clearTimeout(timer); }
        guard();
        entries.push(collectEntry(lite, parsed, flows[i], W));
      } finally { lite.destroy(); host.remove(); }       // по одному: у памʼяті живий лише один вид
    }
    await printDoc(entries, tokens, { iteration, guard });
  }

  async function png() {
    const guard = watch(), iteration = String(deps.iteration?.() ?? "");
    const view = deps.view(), cam = view.camera(), kit = view.kit();
    const scene = view.sceneAt(kit.t(), cam.s);
    const miss = scene.level === "frames" ? scene.items.filter((i) => i.type === "frame" && i.noshot).length : 0;
    if (miss) deps.toast(t("fexNoShots", miss));
    const blob = await paintPng(scene, { cam, W: cam.W, H: cam.H, dpr: globalThis.devicePixelRatio || 1, tokens: readTokens(kit.stage) });
    guard();
    const name = `flow-${safeName(deps.flowId())}-${safeName(iteration)}.png`;
    deps.download(blob, name);
    deps.toast(t("fexToastSaved", name));
  }

  async function md() {
    const parsed = deps.parsed(), id = deps.flowId();
    const text = flowMarkdown(parsed, id, { t });
    const crumbs = flowCrumbs(parsed, id), title = crumbs[crumbs.length - 1]?.title ?? id;
    if (await deps.copy(text)) { deps.toast(t("fexToastCopied", title)); return; }
    const name = `${safeName(id)}.md`;
    deps.download(new Blob([text], { type: "text/markdown" }), name);
    deps.toast(t("fexToastSaved", name));
  }

  const KINDS = { pdf1, pdfall, png, md };
  async function run(kind) {
    if (busy) { deps.toast(t("fexBusy")); return; }
    if (!KINDS[kind]) return;
    busy = true;
    try { await KINDS[kind](); }
    catch (e) { if (e !== STALE) console.error("flow-export", e); deps.toast(t("fexFail")); }
    finally { busy = false; }
  }
  return { items, run, busy: () => busy };
}

/**
 * Лише для живих тестів: монтує друкований корінь `#fx-print` із `pages` плиток однієї рукописної сцени (і лишає його в DOM — для `page.pdf()`),
 * `evil` — розмітка в підписі кадру й назві флоу (перевірка, що вона лишається текстом). `viaPrint` — пройти справжній `printRoot` (з `toast`).
 */
export async function mountPrintFixture({ pages = 1, evil = "", viaPrint = false, toast = () => {} } = {}) {
  const w = A3.w - 48, h = A3.h - 48, title = evil || "Fixture";
  const items = [{ type: "frame", id: "f", x: 40, y: 60, w: 300, h: 200, src: null, noshot: true, srcW: 300, srcH: 200, k: 1, caption: { text: evil || "welcome", size: 16 } },
    { type: "term", id: "s", x: 40, y: 10, w: 120, h: 36, text: "Start" }];
  const scene = { w: w * pages, h, x0: 0, y0: 0, t: 1, s: 1, level: "frames", items };
  const plan = { level: "frames", scale: 1, why: null, cols: pages, rows: 1, tiles: Array.from({ length: pages }, (_, i) => ({ col: i, row: 0, x: i * w, y: 0, w, h })) };
  const doc = planDocument([{ title, crumbs: [title], plan, scenes: { frames: scene, schema: scene } }]);
  const root = buildPrintRoot(doc, { tokens: {}, date: "01.01.2026", iteration: "it1" });
  if (viaPrint) { await printRoot(root, { toast }); return; }
  document.body.append(root);
  document.body.classList.add("fx-printing");
}
