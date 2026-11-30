/**
 * Перевірка флоу (спека §10): перелік проблем, які канвас показує на полотні, а агент — у `bin/flow-check.mjs`.
 * Чистий модуль без DOM. Проблеми ЧИТАННЯ файла (`parsed.problems`) сюди не входять — їх уже сказав `readFlows`.
 *
 * `geoOf(key)` — геометрія кадру v3 або `null`. Викликач віддає кадри ТИПОВОЇ ширини: на вужчих елементи можуть
 * бути сховані, і перевірка брехала б `el-missing`/`el-nowhere`.
 */
import { t } from "./i18n.js";

// Ключ вершини: `\0` не трапляється в id, тож вузол `a#b` (v1) не плутається зі станом `b` вузла `a`.
const vk = (id, st) => (st ? `${id}\0${st}` : id);
const ref = (id, st) => (st ? `${id}#${st}` : id);

export function checkFlows(parsed, geoOf) {
  const out = [];
  for (const flow of parsed.flows) checkOne(flow, geoOf, out);
  for (const p of parsed.orphans) out.push({ code: "page-outside", flow: null, ref: p.id, text: t("chkPageOutside", p.name ?? p.id) });
  // Пункт анатомії власника, який агент ще не зробив. `removing` — протилежна тема («прибрати»), її не рахуємо.
  // Назви сторінки в `parsed.pages` нема (там лише `data`/`anat`), тож у тексті — id.
  for (const [id, info] of Object.entries(parsed.pages ?? {})) for (const a of info.anat ?? []) {
    if (a.draft && !a.removing) out.push({ code: "anat-draft", flow: null, ref: id, layer: a.layer, anatText: a.text, text: t("chkAnatDraft", id, a.layer, a.text) });
  }
  return out;
}

function checkOne(flow, geoOf, out) {
  // Флоу без вузлів — контейнер для вкладених або щойно створений: про нього мовчимо (прототип v4).
  if (!flow.nodes.length) return;
  const add = (code, ref, text) => out.push({ code, flow: flow.id, ref, text });
  // вершини графа: вузли й стани екранів, у порядку файла
  const verts = [];
  for (const n of flow.nodes) {
    verts.push({ k: vk(n.id), ref: n.id, node: n, st: null, label: n.label, key: n.key, draft: n.draft });
    for (const s of n.states) verts.push({ k: vk(n.id, s.id), ref: ref(n.id, s.id), node: n, st: s, label: `${n.label} · ${s.label}`, key: s.key, draft: n.draft || s.draft });
  }
  const out_ = new Map(verts.map((v) => [v.k, []]));    // вихідні ребра вершини
  for (const e of flow.edges) out_.get(vk(e.from, e.fromState))?.push(e);

  /* Чернетки не судимо: власник ще будує, агент не дописав. Флоу `draft` мовчить про Старт/Фініш/зʼєднаність,
     вузол чи стан `draft` — не «недосяжний», не «глухий кут», не «рішення без гілок». Кадрові перевірки (`el-*`, `dup-frame`)
     чернеток не стосуються самі: ключ кадру `null`. */
  const fd = flow.draft === true;
  const starts = flow.nodes.filter((n) => n.kind === "start");
  if (!fd) {
    if (!starts.length) add("no-start", null, t("chkNoStart", flow.title));
    for (const s of starts.slice(1)) add("many-start", s.id, t("chkManyStart"));
    if (!flow.nodes.some((n) => n.kind === "end")) add("no-end", null, t("chkNoEnd", flow.title));
  }
  for (const s of starts) if (!fd && !s.draft && !out_.get(vk(s.id)).length) add("start-alone", s.id, t("chkStartAlone"));

  // Досяжність — від ПЕРШОГО Старту. Без Старту не судимо: `no-start` уже сказав головне.
  // Решта Стартів не «недосяжні» — про них каже `many-start`.
  if (starts.length && !fd) {
    const seen = new Set([vk(starts[0].id)]);
    const q = [vk(starts[0].id)];
    while (q.length) for (const e of out_.get(q.shift()) ?? []) {
      const k = vk(e.to, e.toState);
      if (!seen.has(k)) { seen.add(k); q.push(k); }
    }
    for (const v of verts) if (!seen.has(v.k) && !v.draft && v.node.kind !== "start") add("unreachable", v.ref, t("chkUnreachable", v.label));
  }

  // Фініш — кінець; `sub` повертає до батька; Старт без ребер — це `start-alone`; рішення без виходів — це
  // `decision-branches`. Стани — накладки під екраном (меню, модалка, банер) і повертаються до нього самі: глухим
  // кутом буває лише екран (рішення власника, прототип v4).
  for (const v of verts) {
    if (!fd && !v.draft && !v.st && !["end", "sub", "start", "decision"].includes(v.node.kind) && !out_.get(v.k).length) add("dead-end", v.ref, t("chkDeadEnd", v.label));
  }

  for (const v of verts) {
    if (fd || v.draft || v.node.kind !== "decision") continue;
    const n = out_.get(v.k).filter((e) => e.kind === "branch").length;
    // Щонайменше дві: вибір з 3+ варіантів (розділи, тарифи) — законне рішення. Правило «рівно дві» штовхало агента
    // дробити такий вибір на ланцюжок «Так / Ні», і флоу переставав збігатися з інтерфейсом.
    if (n < 2) add("decision-branches", v.ref, t("chkDecisionBranches", v.label, n));
  }

  // Елементи: `el` ребра шукаємо на сторінці вершини, З ЯКОЇ воно виходить. Спершу всі `el-nowhere`, потім усі `el-missing`.
  const geoFlow = (v) => {
    if (!v.key) return null;
    const g = geoOf(v.key);
    if (!g || typeof g.flow !== "object" || g.flow === null || Array.isArray(g.flow)) return null;   // без геометрії про елементи не судимо
    return g.flow;
  };
  for (const v of verts) {
    const gf = geoFlow(v);
    if (!gf) continue;
    const mine = out_.get(v.k);
    for (const [el, info] of Object.entries(gf)) {
      const role = info?.role || "go";
      if (role === "go" && !mine.some((e) => e.el === el)) add("el-nowhere", v.ref, t("chkElNowhere", v.label, el));
    }
  }
  for (const v of verts) {
    const gf = geoFlow(v);
    if (!gf) continue;
    for (const e of out_.get(v.k)) {
      if (e.el && !Object.hasOwn(gf, e.el)) add("el-missing", `${ref(e.from, e.fromState)}→${ref(e.to, e.toState)}`, t("chkElMissing", v.label, e.el));
    }
  }

  // Кадр, що вже був у цьому флоу: сторінка і екраном, і станом під іншим екраном.
  const frames = new Set();
  for (const v of verts) {
    if (!v.key) continue;
    if (frames.has(v.key)) add("dup-frame", v.ref, t("chkDupFrame", v.label));
    frames.add(v.key);
  }
}
