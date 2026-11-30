/**
 * Редагування на полотні (етап Б): «+»-порти біля вибраного/наведеного вузла і вибір екрана від порта.
 * Модуль нічого не пише: усе, що змінює флоу, іде НАМІРОМ через `view.kit().intent` (закритий словник `INTENTS`, `flow-mutate.js`).
 * Шов із полотном — `view.on(hover|select|camera|render|lock|pointer)` і `view.kit()`; сирого стану полотна модуль не знає.
 *
 * Протягування (Т-Б11): з порта — нова стрілка (на вузол/стан → `add-edge`; у порожнечу → вибір екрана → ОДИН `add-screen`/`add-decision` із `cell`);
 * з ручки кінця вибраного ребра — `redirect` на місці. Жест слухає `window` (а не елемент порта: порти на час жесту зникають), Esc/pointercancel/blur/destroy
 * чистять усе, що жест намалював. Гілка з рішення одразу просить підпис («Так / Ні»).
 *
 * Подвійний клік і клавіші (Т-Б12a): `kit().claimDbl` забирає подвійний клік у редагуванні (поле підпису/назви, наближення, «Макет», підфлоу);
 * F2 / Delete / Backspace діють лише там, де є відповідна кнопка панелі дій (Т-Б12b) і лише коли оболонка дозволила клавіші (`keysEnabled`).
 *
 * Панелі дій (Т-Б12b): `.fv-act` над вибраним вузлом/станом/ребром. Набір кнопок — лише з `actionsFor` (`flow-edit-geom.js`), та сама логіка, що в клавіш
 * (`canRename`/`canRemove`): кнопки й клавіші розійтися не можуть. Кнопки шлють ті самі наміри, що клавіші й поля; «Не прибирати» (I-11) просить в оболонки
 * `deps.removeEditOf(ref) → editId | null` і віддає `deps.onUnremove(editId)`, самого наміру не шле.
 *
 * Інструменти створення (Т-Б21e, D8): V «Вибір» · S «Екран» · D «Рішення» · A «Перехід» (`setTool`/`tool()`/`on("tool")`, клавіші, курсор `fv-tool-<tool>` на стадії).
 * S/D кліком у порожню клітинку створюють екран (через той самий вибір екрана, `add-screen` без `from`) чи рішення (`add-decision`); A — протягування стрілки від вузла
 * (той самий жест, що з порта). Інструмент лишається після створення; readonly/`edit:false`/`enable(false)` повертають «Вибір». Кнопки на острівці підключає оболонка.
 *
 * `deps`: `pages()` → `[{id, name, kind: "page"|"state"}]` — лише ВІДКРИВНІ сторінки й стани (теки не показуємо); `t` — переклад.
 */
import { t as tDefault } from "./i18n.js";
import { icoInline, KIND_ICON } from "./icons.js";
import { LAYER_META } from "./flow-anatomy.js";
import { openInline } from "./flow-inline.js";
import { INLINE_MAX, OPP, SIDE_N, TOOLS, actionsFor, canRemove, canRename, connectIntent, dblAction, dropCellPlan, edgeRef, exitSideToward, keyAction, moreActs, moreItems, pickerIntent, pickerItems, placePanel, portPoints, portsOwner, redirectIntent, sidePoint, snapSide, targetOk, tmpPath, toolClick, toolDrag, toolKey } from "./flow-edit-geom.js";
import { installTabBridge, isCompact } from "./flow-edit-ui.js";
import { groupBox, pointerOf, removeOrder } from "./flow-select.js";

export function createFlowEdit(view, deps = {}) {
  const kit = view.kit();
  const tr = (...a) => (deps.t ?? tDefault)(...a);
  let enabled = true, dragging = false, dead = false;
  let pick = null;                       // відкритий вибір екрана: {box, owner, side, close()}
  let portsKey = "";                     // що зараз намальовано в шарі портів: власник — щоб не пересоздавати кнопки (клік не губиться під час руху камери)
  let ied = null;                        // поле підпису гілки
  let endsKey = "";                      // чиї ручки кінців намальовано: `флоу|індекс ребра`
  let panel = null;                      // панель дій: {el, key}
  let panelOff = false;                  // змістова дія закрила панель — до наступного `select` вона не повертається
  let gest = null;                       // жест протягування: {kind, pid, started, last, els, …}
  let tool = "select";                   // активний інструмент створення (Т-Б21e)
  const toolSubs = new Set();            // слухачі `on("tool")`
  let toolCell = null;                   // підсвітка клітинки під курсором для S/D
  let lastPt = null;                     // останній указівник над полотном: {clientX, clientY}
  let tp = null;                         // натискання S/D у порожнечі, що чекає відпускання: {pid, x, y}
  let gbox = null, pill = null;          // Г3: спільна рамка групи й плашка «N вибрано · Прибрати» ({el, key})
  let pillOff = false;                   // Г3: «Прибрати» групи сховало плашку — до наступного вибору (як `panelOff`)

  const nodeOf = (ref) => kit.flow()?.nodes.find((n) => n.id === String(ref).split("#")[0]) ?? null;
  const fromOf = (ref) => { const [node, state] = String(ref).split("#"); return { node, state: state ?? null }; };
  /** Вузол (і стан) цього флоу, що показує сторінку `pageId`; `null` — сторінки у флоу ще нема. */
  function existingTarget(pageId) {
    for (const n of kit.flow()?.nodes ?? []) {
      if (n.page === pageId) return { node: n.id, state: null };
      const st = (n.states ?? []).find((x) => x.page === pageId);
      if (st) return { node: n.id, state: st.id };
    }
    return null;
  }
  const selectedNode = () => { const s = kit.selection(); return s?.type === "node" ? s.id : null; };

  /* ── порти ── */
  function sizeOf(ref) {
    const r = kit.rectOf(ref);
    if (!r) return null;
    const a = kit.rectOf(ref, { withAnatomy: true }) ?? r;
    const s = kit.scale(), p = kit.toScreen(r.x, r.y);
    return { rect: { x: p.x, y: p.y, w: r.w * s, h: r.h * s }, anatBottom: kit.toScreen(0, a.y + a.h).y };
  }
  /** Змістові жести дозволені: редагування ввімкнене і полотно не під замком (`comment` — вузли бере коментатор; `walk` — лише читання). */
  const canEdit = () => enabled && kit.editable() && !kit.locked();
  function refresh() {
    if (dead) return;
    const active = canEdit();
    if (kit.locked()) { closePick(); closeIed(); }           // замок: відкритий вибір екрана й поле правки не переживають
    if (!active) dropPanel();
    if (!active && tool !== "select") setTool("select");     // readonly/edit:false/enable(false): інструмент створення не лишається
    syncPointer();                                          // Г3: режим лівої кнопки — за остаточним інструментом і дозволом правки (до раннього виходу нижче)
    if (!active && gest) { dropGroup(); endGesture(); return; }          // readonly/edit:false посеред жесту (show() оболонки): жест скасовано, слід прибрано; рамка й плашка групи — теж (`refreshGroup` нижче не дістанеться)
    if (gest?.started) paintGesture();                      // камера поїхала (колесо, пан, автопан): стрілка й цілі — за новою камерою
    refreshPorts(active);
    refreshEnds(active);
    refreshPanel(active);
    refreshGroup(active);
    paintToolCell();
  }
  /** Тільки наші кнопки: у шарі живуть ще й тимчасова стрілка та цільові точки жесту, їх `refresh` не чіпає. */
  const dropEls = (cls) => { for (const el of kit.ports.querySelectorAll(cls)) el.remove(); };
  function refreshPorts(active) {
    const layer = kit.ports;
    const owner = active && kit.pointerMode?.() !== "hand"   // Г3: «Рука» (H чи затиснутий пробіл) — навігація: портів нема
      ? portsOwner({ selected: selectedNode(), hovered: kit.hoverRef() ?? pick?.owner ?? null, dragging })
      : null;
    const node = owner ? nodeOf(owner) : null;
    const geo = node ? sizeOf(owner) : null;
    const pts = node && geo ? portPoints(geo.rect, owner.includes("#") ? "screen" : node.kind, geo.anatBottom) : [];
    if (!pts.length) { if (portsKey !== "") { dropEls(".fv-port"); portsKey = ""; } return; }
    const key = `${owner}|${pts.map((p) => p.side).join("")}`;
    if (key !== portsKey) {
      dropEls(".fv-port");
      for (const p of pts) layer.append(mkPort(owner, p.side));
      portsKey = key;
    }
    for (const p of pts) {
      const el = layer.querySelector(`.fv-port[data-side="${p.side}"]`);
      if (el) { el.style.left = `${Math.round(p.x)}px`; el.style.top = `${Math.round(p.y)}px`; el.classList.toggle("on", pick?.owner === owner && pick.side === p.side); }
    }
  }
  /** Ручки кінців вибраного ребра (`.fv-end[data-end]`): лише для ребра з сирим записом у файлі й не «прибираного»; на час жесту їх нема. */
  function refreshEnds(active) {
    const sel = kit.selection(), e = active && !dragging && sel?.type === "edge" ? kit.flow()?.edges?.[sel.id] : null;
    const ends = e && e.rawEdge != null && !e.removing ? kit.edgeEnds(sel.id) : null;
    if (!ends) { if (endsKey !== "") { dropEls(".fv-end"); endsKey = ""; } return; }
    const key = `${kit.flow().id}|${sel.id}`;
    if (key !== endsKey) {
      dropEls(".fv-end");
      for (const end of ["from", "to"]) kit.ports.append(mkEnd(sel.id, end));
      endsKey = key;
    }
    for (const end of ["from", "to"]) {
      const el = kit.ports.querySelector(`.fv-end[data-end="${end}"]`);
      if (el) { el.style.left = `${Math.round(ends[end].x)}px`; el.style.top = `${Math.round(ends[end].y)}px`; }
    }
  }
  function mkEnd(edgeId, end) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fv-end";
    b.dataset.end = end;
    b.setAttribute("aria-label", tr(end === "from" ? "fxEndFrom" : "fxEndTo"));
    b.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
      const edge = kit.flow()?.edges?.[edgeId];
      if (edge) startGesture(ev, { kind: "reattach", edgeId, end, edge: { ...edge } });
    });
    b.addEventListener("pointerup", (ev) => ev.stopPropagation());
    b.addEventListener("click", (ev) => ev.stopPropagation());
    return b;
  }
  function mkPort(owner, side) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fv-port";
    b.dataset.side = side;
    b.dataset.owner = owner;
    b.title = tr("fxPortAdd");
    b.setAttribute("aria-label", tr("fxPortAdd"));
    /* Натискання на порті не мусить дійти до жестів полотна (пан тла, вибір, перетягування вузла). */
    b.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); startGesture(ev, { kind: "arrow", owner, side }); });
    b.addEventListener("pointerup", (ev) => ev.stopPropagation());
    b.addEventListener("click", (ev) => { ev.stopPropagation(); openPick(owner, side, { x: parseFloat(b.style.left), y: parseFloat(b.style.top) }); });
    return b;
  }

  /* ── вибір екрана ── */
  function closePick() {
    if (!pick) return;
    const p = pick; pick = null;
    p.close();
    refresh();
  }
  function openPick(owner, side, at, { plan = null } = {}) {
    closePick();
    closeIed();
    const host = kit.host, hb = host.getBoundingClientRect();
    const box = document.createElement("div");
    box.className = "fv-pick";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "fv-pick-in";
    input.placeholder = tr("fxPickPlaceholder");
    input.spellcheck = false;
    input.autocomplete = "off";
    const list = document.createElement("div");
    list.className = "fv-pick-list";
    box.append(input, list);
    const inFlow = new Set((kit.flow()?.nodes ?? []).filter((n) => n.page).map((n) => n.page));
    let items = [], idx = 0;
    const choose = (it) => {
      if (!it) return;
      const flow = kit.flow()?.id, from = owner ? fromOf(owner) : null, srcKind = owner ? (nodeOf(owner)?.kind ?? "screen") : null;
      closePick();
      /* Сторінка (чи стан), що ВЖЕ є вузлом цього флоу: другий кадр дані відхилили б (`dup-screen`), а намір власника — «піти на той екран»,
         тож це ребро до наявного вузла (`add-edge`), а не новий екран. Сам на себе ребра не тягнемо. */
      const target = it.kind === "page" || it.kind === "state" ? existingTarget(it.id) : null;
      if (!from) {                                             // інструмент «Екран» (Т-Б21e): сторінка, що вже є у флоу, — не дубль, а тост; решта — вузол-чернетка в клітинці
        if (it.kind !== "decision" && target) { dep("toast")?.(tr("fxAlreadyInFlow")); return; }
        kit.intent(pickerIntent(it, plan));
        return;
      }
      if (target && target.node === from.node && target.state === from.state) return;
      const intent = it.kind !== "decision" && target
        ? { op: "add-edge", flow, from, to: target, fromSide: side, toSide: OPP[side] }
        : pickerIntent(it, plan ?? { flow, from, side });
      kit.intent(intent).then((r) => {
        /* З рішення виходить гілка: одразу просимо її підпис (чипи «Так / Ні»), ребро — з результату наміру. */
        if (!dead && r?.ok && srcKind === "decision" && r.focus?.type === "edge") openLabel(r.focus.id, at);
      });
    };
    const paint = () => {
      items = pickerItems(deps.pages?.() ?? [], input.value);
      idx = Math.min(idx, items.length - 1);
      list.replaceChildren(...items.map((it, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `fv-pick-i ${it.kind}${i === idx ? " on" : ""}`;
        b.dataset.kind = it.kind;
        const label = document.createElement("span");
        label.textContent = it.kind === "new" ? tr("fxPickNewScreen", it.name) : it.kind === "decision" ? tr("fxPickDecision") : String(it.name ?? it.id);
        b.append(label);
        const tag = it.kind === "state" ? tr("fxPickState") : (it.kind === "page" && inFlow.has(it.id)) ? tr("fxPickInFlow") : "";
        if (tag) { const g = document.createElement("span"); g.className = "fv-pick-tag"; g.textContent = tag; b.append(g); }
        /* `pointerdown`, а не `click`: поле пошуку не встигає віддати фокус і закрити вибір раніше. */
        b.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ev.stopPropagation(); choose(it); });
        return b;
      }));
    };
    input.addEventListener("input", () => { idx = 0; paint(); });
    input.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;       // IME: Enter/Esc належать композиції
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closePick(); return; }
      if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); choose(items[idx]); return; }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        idx = (idx + (ev.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
        paint();
      }
      ev.stopPropagation();                                    // решта клавіш — для поля, не для гарячих клавіш полотна
    });
    box.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    box.addEventListener("wheel", (ev) => ev.stopPropagation());
    /* Клік повз вибір закриває його без наміру (порти й сам вибір — не «повз»). */
    const away = (ev) => { if (!box.contains(ev.target) && !(ev.target instanceof Element && ev.target.closest(".fv-port"))) closePick(); };
    document.addEventListener("pointerdown", away, true);
    paint();
    host.append(box);
    /* Біля порта, але в межах полотна: праворуч-вниз від точки, а де не вміщується — лівіше й вище. */
    const w = box.offsetWidth || 240, h = box.offsetHeight || 200;
    box.style.left = `${Math.max(4, Math.min(at.x + 14, hb.width - w - 4))}px`;
    box.style.top = `${Math.max(4, Math.min(at.y - 14, hb.height - h - 4))}px`;
    pick = { box, owner, side, close() { document.removeEventListener("pointerdown", away, true); box.remove(); } };
    input.focus();
    refresh();
  }

  /* ── поле правки на місці: підпис гілки, підпис/назва за подвійним кліком чи F2 (Т-Б12a) ── */
  function closeIed() { if (ied) { const i = ied; ied = null; i.close(); } }
  /** Єдине місце, де відкривається поле: стеля довжини однакова для всіх (`INLINE_MAX`), одне поле за раз, у межах полотна. */
  function openField(at, { w = 160, value = "", placeholder = "", chips = [] }, onCommit) {
    closePick();
    closeIed();
    kit.anatCancel?.();
    const hb = kit.host.getBoundingClientRect();
    ied = openInline(kit.host, { x: Math.max(4, Math.min(at.x - w / 2, hb.width - w - 4)), y: Math.max(4, Math.min(at.y - 14, hb.height - 32)), w, h: 28 }, {
      value, chips, placeholder, maxLen: INLINE_MAX,
      onCommit: (v) => { ied = null; onCommit(v); },
      onCancel: () => { ied = null; },
    });
  }
  function openLabel(edgeId, fallback) {
    const e = kit.flow()?.edges?.[edgeId], ref = edgeRef(e);
    if (!ref) return;
    const flow = kit.flow().id;
    const a = kit.edgeAnchor(edgeId) ?? fallback;
    openField(a, { w: 140, placeholder: tr("fxLabelPlaceholder"), chips: [{ label: tr("fxChipYes") }, { label: tr("fxChipNo") }] },
      (value) => { send({ op: "relabel", flow, target: { edge: ref }, field: "label", value }); });
  }
  /** Змістовий намір з панелі чи клавіші: панель закривається одразу (повертається з наступним вибором). Розкладка (`edge-layout`) іде повз це — вона не «зміст». */
  function send(it) {
    panelOff = true;
    refresh();
    return kit.intent(it);
  }
  const stageMid = () => { const b = kit.host.getBoundingClientRect(); return { x: b.width / 2, y: b.height / 2 }; };
  /** Підпис ребра (`label`) чи умова (`when`) — поле на місці → `relabel`. Ребро без сирого запису правці не дається. */
  function editEdgeText(i, field) {
    const flow = kit.flow(), e = flow?.edges?.[i], ref = edgeRef(e);
    if (!ref) return false;
    openField(kit.edgeAnchor(i) ?? stageMid(), { w: 160, value: (field === "when" ? e.when : e.label) ?? "", placeholder: tr(field === "when" ? "fxWhenField" : "fxLabelPlaceholder") },
      (value) => { send({ op: "relabel", flow: flow.id, target: { edge: ref }, field, value }); });
    return true;
  }
  /** Назва екрана, рішення чи підфлоу — поле на місці → `relabel(label)` з `target.node` (рішення має лише `label`, поля `question` нема). */
  function editNodeName(ref, field = "label") {
    const flow = kit.flow(), n = nodeOf(ref), r = kit.rectOf(ref);
    if (!flow || !n || !r) return false;
    const p = kit.toScreen(r.x, r.y), sc = kit.scale();
    openField({ x: p.x + (r.w * sc) / 2, y: p.y + (n.kind === "screen" ? 18 : (r.h * sc) / 2) }, { w: 200, value: n.label ?? "", placeholder: tr("fxNodeName") },
      (value) => { send({ op: "relabel", flow: flow.id, target: { node: n.id }, field, value }); });
    return true;
  }

  /* ── подвійний клік і клавіші (Т-Б12a) ── */
  const dep = (name) => deps[name] ?? kit.deps?.()[name];
  /** Опис елемента для правил `canRename`/`canRemove`: вузол/стан (`ref`) чи ребро (`{edge}`). `removing` стану — і його, і вузла-хазяїна. */
  function describe(target) {
    const flow = kit.flow();
    if (typeof target === "object") {
      const e = flow?.edges?.[target.edge];
      return e ? { type: "edge", edgeKind: e.kind, removing: e.removing === true, raw: edgeRef(e) !== null } : null;
    }
    const [top, stId] = String(target).split("#"), n = nodeOf(top);
    if (!n) return null;
    /* `openable` — є що показати в «Макеті» (кадр зі сторінкою; чернетка без сторінки й стан-чернетка — ні); `anat` — у екрана є сторінка, куди писати анатомію. */
    if (stId === undefined) return { type: "node", kind: n.kind, removing: n.removing === true, raw: n.rawNode != null, openable: n.key != null && n.page != null, framed: n.key != null, anat: n.page != null };
    const st = n.states?.find((x) => x.id === stId);
    return st ? { type: "state", removing: st.removing === true || n.removing === true, raw: st.rawState != null && n.rawNode != null, openable: !st.pending, framed: st.key != null } : null;
  }
  const NONE = { type: "none" };
  /** Що вдарили подвійним кліком → вхід `dblAction`. Недоступне для правки (прибране, без сирого запису) — не поле: екран тоді просто навігація, решта — нічого. */
  function dblInfoOf(info) {
    const flow = kit.flow();
    if (!flow) return NONE;
    if (info.type === "edge" || (info.type === "label" && info.of === "edge")) {
      const e = flow.edges[info.id];
      return e && canRename(describe({ edge: info.id })) ? { type: "edge-label", id: info.id, edgeKind: e.kind } : NONE;
    }
    const ref = String(info.id);
    if (ref.includes("#")) return { type: "state", id: ref };
    const n = nodeOf(ref);
    if (!n) return NONE;
    if (n.kind === "decision") return canRename(describe(ref)) ? { type: "decision", id: ref } : NONE;
    if (n.kind === "sub") return { type: "sub", id: ref };
    if (n.kind === "start" || n.kind === "end") return canRename(describe(ref)) ? { type: "term", id: ref } : NONE;
    if (n.kind !== "screen") return NONE;
    return info.type === "label" && canRename(describe(ref)) ? { type: "node-label", id: ref } : { type: "screen", id: ref };
  }
  /** «Макет»: сторінка екрана чи стану (стан-URL — його id як параметр). Чернетка без сторінки й стан-чернетка — відкривати нічого. */
  function openMockup(ref) {
    const [top, stId] = String(ref).split("#"), n = nodeOf(top);
    if (!n) return;
    if (stId === undefined) { if (n.key != null && n.page != null) dep("onOpenPage")?.(n.page, null); return; }
    const sd = n.states?.find((x) => x.id === stId);
    if (sd && !sd.pending) dep("onOpenPage")?.(sd.page ?? n.page, sd.page ? null : sd.id);
  }
  function onDbl(info) {
    if (dead || !canEdit() || gest) return false;          // readonly/edit:false — типова навігація полотна: поле не відкривається
    const d = dblInfoOf(info);
    const r = d.type === "screen" || d.type === "state" ? kit.rectOf(d.id) : null;
    const act = dblAction(d, { t: kit.t(), s: kit.scale(), focusS: d.type === "screen" ? kit.focusScale(d.id) : null, nodeW: r ? r.w * kit.scale() : 0, stageW: kit.host.getBoundingClientRect().width });
    if (act.do === "inline") {
      if (act.target.edge !== undefined) editEdgeText(act.target.edge, act.field);
      else editNodeName(act.target.node, act.field);
    } else if (act.do === "open-flow") {
      const n = nodeOf(act.id);
      if (n?.flow) dep("onOpenFlow")?.(n.flow);
    } else if (act.do === "focus") {
      view.focus(act.id);
    } else if (act.do === "open-page" || act.do === "open-state") {
      openMockup(act.id);
    }
    return true;                                                            // подію забрано, типової дії полотна нема (навіть для «none»)
  }
  /** Намір «Прибрати» вибраного — ОДИН для клавіші Delete й кнопки панелі: ребро — з `edgeRef`, вузол чи його стан — `node` (+ `state`). */
  function removeIntentOf(sel) {
    const flow = kit.flow();
    if (sel.type === "edge") return { op: "remove-edge", flow: flow.id, edge: edgeRef(flow.edges[sel.id]) };
    const [node, state] = sel.id.split("#");
    return { op: "remove-node", flow: flow.id, node, ...(state !== undefined ? { state } : {}) };
  }
  /** Г3: що з групи можна прибрати — у порядку `removeOrder` (ребра, стани, вузли) і лише те, що дозволяє `canRemove` (Старт, Фініш, уже прибране — ні). */
  const removableOf = (items) => removeOrder(items).filter((it) => canRemove(describe(it.type === "edge" ? { edge: it.id } : it.id)));
  /** Г3: прибрати групу — по наміру на елемент, ОДНИМ кроком ⌘Z (`kit.intents` → `commitMany`). Панель і плашка ховаються до наступного вибору. → чи було що прибирати. */
  function removeMany(items) {
    if (dead || !canEdit() || !kit.flow()) return false;
    const list = removableOf(items).map(removeIntentOf);
    if (!list.length) return false;
    panelOff = true; pillOff = true;
    refresh();
    void kit.intents(list);
    return true;
  }
  const typing = (el) => el instanceof Element && (el.isContentEditable || !!el.closest("input,textarea,select,.fv-ied,.fv-pick"));
  /** Фокус стоїть поза полотном (картка агента, рядок дерева, кнопка оболонки…): клавіші полотна — не його. Нікуди не сфокусовано (`body`) — полотно. */
  const focusOffCanvas = () => { const a = document.activeElement; return !!a && a !== document.body && a !== document.documentElement && !kit.host.contains(a); };
  /** F2 — «Назва», Delete/Backspace — «Прибрати» вибраного: лише де кнопка панелі дій є (Р12). Cmd+Z — не тут (оболонка). */
  function onKey(ev) {
    if (dead || !canEdit() || gest?.started || dragging || kit.nodeDragging()) return;
    if (kit.marquee?.()) return;                            // посеред рамки вибір ще провізорний: Delete не має прибрати групу, яку людина ще не відпустила
    const act = keyAction(ev);
    if (!act || typing(ev.target) || typing(document.activeElement) || focusOffCanvas() || ied || pick) return;
    if (dep("keysEnabled")?.(ev) !== true) return;
    /* Г3: група — лише Delete/Backspace («Прибрати» всього, що можна; F2 групі не дається). */
    const all = kit.selectionAll?.() ?? [];
    if (all.length > 1) {
      if (act === "remove" && removeMany(all)) ev.preventDefault();
      return;
    }
    const sel = kit.selection(), flow = kit.flow();
    if (!sel || !flow) return;
    const edge = sel.type === "edge";
    const d = describe(edge ? { edge: sel.id } : sel.id);
    if (!(act === "rename" ? canRename(d) : canRemove(d))) return;
    ev.preventDefault();
    if (act === "rename") {
      if (edge) editEdgeText(sel.id, flow.edges[sel.id].kind === "when" ? "when" : "label");
      else editNodeName(sel.id);
      return;
    }
    send(removeIntentOf(sel));
  }
  /* Захоплення (capture), як і в клавіш інструментів: глобальна клавіша оболонки F2 («перейменувати задачу») стоїть на `document` у фазі спливання й раніше за нас
     забирала F2 у вибраного екрана. Ми діємо лише там, де є що перейменувати, і тоді `preventDefault` — оболонка бачить `defaultPrevented` і мовчить. */
  document.addEventListener("keydown", onKey, true);
  const offTabBridge = installTabBridge({ getPanel: () => panel ?? pill, isDead: () => dead, canKeys: (ev) => canEdit() && dep("keysEnabled")?.(ev) === true, typing, offCanvas: focusOffCanvas });
  const offDbl = kit.claimDbl?.(onDbl) ?? (() => {});

  /* ── панелі дій вузла й ребра (Т-Б12b) ──
     Один `.fv-act` у шарі `.fv-ports`: над вибраним, слідує за камерою, перемальовується на `select`/`camera`/`render`/`hover`. Набір кнопок — `actionsFor`
     (єдине джерело з клавішами). Елементи зберігаються, поки набір і позначки не змінились: клік не губиться під час руху камери. */
  const ICON = {
    mk: '<path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M11.5 9.5v4h-9v-9h4"/>',
    open: '<path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"/>',
    anat: '<rect x="2.5" y="2.5" width="11" height="5" rx="1"/><path d="M2.5 10.5h11M2.5 13.5h7"/>',
    txt: '<path d="M3 4V3h10v1M8 3v10M6 13h4"/>',
    cmt: '<path d="M3 3h10v7H7.5L4.5 13v-3H3z"/>',
    comment: '<path d="M13.5 8.2a5.3 5.3 0 0 1-5.3 5.3 5.6 5.6 0 0 1-2.3-.5l-3 .9.9-3A5.3 5.3 0 0 1 8.2 2.7a5.3 5.3 0 0 1 5.3 5.5z"/>',
    del: '<path d="M2.5 4h9M5.5 4V2.5h3V4M4 4l.6 8h4.8L10 4"/>',
    keep: '<path d="M3 8.5l3 3 7-7"/>',
    elbow: '<path d="M2.5 12.5h5v-9h6"/>',
    curve: '<path d="M2.5 12.5C8 12.5 8 3.5 13.5 3.5"/>',
    straight: '<path d="M2.5 12.5l11-9"/>',
    go: '<path d="M2 8h10M9 5l3 3-3 3"/>',
    when: '<path d="M2 8h10" stroke-dasharray="2.5 2"/><path d="M9 5l3 3-3 3"/>',
    back: '<path d="M13 8H4M7 5L4 8l3 3"/>',
  };
  /** `group` — кнопки однієї групи стоять поруч, між групами роздільник; `icon` — лише іконка (підпис у title/aria-label), інакше іконка й підпис. */
  const ACT = {
    layout: { group: "nav", icon: "mk", key: "fxActOpenLayout" }, comment: { group: "nav", icon: "comment", key: "fpnComment" }, open: { group: "nav", icon: "open", key: "fxActOpen" },
    state: { group: "add", kind: "state", key: "fxActState" }, anatomy: { group: "add", icon: "anat", key: "fxActAnatomy" }, extract: { group: "add", kind: "sub", key: "fxActSub" },
    name: { group: "text", icon: "txt", key: "fxActName" },
    elbow: { group: "route", icon: "elbow", key: "fxActElbow", only: true }, curve: { group: "route", icon: "curve", key: "fxActCurve", only: true }, straight: { group: "route", icon: "straight", key: "fxActStraight", only: true },
    go: { group: "kind", icon: "go", key: "fxActClick", only: true }, when: { group: "kind", icon: "when", key: "fxActWhen", only: true }, back: { group: "kind", icon: "back", key: "fxActBack", only: true },
    label: { group: "text", icon: "txt", key: "fxActLabel" }, note: { group: "text", icon: "cmt", key: "fxActNote" },
    more: { group: "end", sprite: "dots", only: true, key: "fgActMore" },
    remove: { group: "end", icon: "del", key: "fxActRemove" }, unremove: { group: "end", icon: "keep", key: "fxActUnremove" },
  };
  const svgIcon = (name) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("width", "15"); s.setAttribute("height", "15"); s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.5"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICON[name];                                  // сталі розмітки вище; даних користувача тут нема
    return s;
  };
  /** Іконка кнопки: типи вузлів і «⋯» — з єдиного набору `icons.js` (інлайн: панель живе й там, де спрайта нема); решта — локальні 16-grid. */
  const iconEl = (a) => {
    if (!a.kind && !a.sprite) return svgIcon(a.icon);
    const w = document.createElement("span");
    w.innerHTML = icoInline(a.kind ? KIND_ICON[a.kind] : a.sprite, 15);   // сталий SVG з icons.js; даних користувача тут нема
    return w.firstElementChild;
  };
  /** Що зараз показує панель: вибір, його опис, список кнопок і чи є що «не прибирати». `null` — панелі нема (вибору нема, елемент зник, Старт…). */
  function panelState() {
    const sel = kit.selection(), flow = kit.flow();
    if (!sel || !flow) return null;
    const d = describe(sel.type === "edge" ? { edge: sel.id } : sel.id);
    if (!d) return null;
    const uid = unremoveId(sel, d);
    const acts = actionsFor(d, { unremove: uid !== null });
    /* «Коментар» — дія оболонки, не намір: лише для екрана й рядка стану, у яких є кадр (`openable`: ті самі, що мають «Макет»; `framed` — є ключ знімка, те саме правило, що `hasFrame` у `flow-view.js`; Старт, Фініш, рішення й підфлоу кадру не мають),
       і лише коли оболонка дала `onComment`. Стоїть одразу після «Макет»; «Нотатка» (`note`) — окрема дія ребра для агента. */
    if (d.openable && d.framed && (d.type === "state" || d.kind === "screen") && typeof dep("onComment") === "function") {
      const at = acts.indexOf("layout");
      if (at >= 0) acts.splice(at + 1, 0, "comment");
    }
    return acts.length ? { sel, d, acts, uid } : null;
  }
  /** Ref для `deps.removeEditOf`: `{node}` / `{edge}` / `{state: "вузол#стан"}`. Стан, прибраний разом з вузлом, питає про вузол (запис — його). */
  function removeRefOf(sel) {
    const flow = kit.flow();
    if (sel.type === "edge") { const r = edgeRef(flow?.edges?.[sel.id]); return r ? { edge: r } : null; }
    const [top, stId] = sel.id.split("#"), n = nodeOf(top);
    if (!n) return null;
    if (stId === undefined) return { node: n.id };
    return n.states?.find((x) => x.id === stId)?.removing === true ? { state: sel.id } : { node: n.id };
  }
  /** id запису `remove-*` (`new`, без відповідей), що прибрав цей елемент, — лише для прибраного елемента й лише якщо оболонка його назвала. Збій оболонки — «запису нема». */
  function unremoveId(sel, d) {
    if (!d.removing) return null;
    const fn = dep("removeEditOf"), ref = typeof fn === "function" ? removeRefOf(sel) : null;
    if (!ref) return null;
    try { const id = fn(ref); return typeof id === "string" && id !== "" ? id : null; } catch { return null; }
  }
  function dropPanel() { closeMenu(); if (panel) { panel.el.remove(); panel = null; } }
  function mkAct(act, on) {
    const m = ACT[act], label = tr(m.key);
    const b = document.createElement("button");
    b.type = "button";
    b.className = m.only ? "ic" : "";
    b.dataset.act = act;
    b.title = label;
    b.setAttribute("aria-label", label);
    if (on !== undefined) b.setAttribute("aria-pressed", String(on));
    b.append(iconEl(m));
    if (!m.only) { const t = document.createElement("span"); t.textContent = label; b.append(t); }
    return b;
  }
  function buildPanel(st, key) {
    const el = document.createElement("div");
    el.className = "fv-act";
    el.setAttribute("role", "toolbar");
    el.setAttribute("aria-label", tr("fxActBar"));
    const e = st.sel.type === "edge" ? kit.flow()?.edges?.[st.sel.id] : null;
    const route = e?.route === "straight" || e?.route === "curve" ? e.route : "elbow";
    let prev = null;
    for (const act of st.acts) {
      const g = ACT[act].group;
      if (prev !== null && g !== prev) { const i = document.createElement("i"); i.className = "sep"; el.append(i); }
      prev = g;
      el.append(mkAct(act, g === "route" ? act === route : g === "kind" ? act === e?.kind : undefined));
    }
    /* Натискання в панелі не доходить до жестів полотна: пан тла, вибір, перетягування вузла, подвійний клік. */
    for (const type of ["pointerdown", "pointerup", "click", "dblclick", "contextmenu"]) el.addEventListener(type, (ev) => ev.stopPropagation());
    el.addEventListener("click", (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest("[data-act]") : null;
      if (b && el.contains(b)) onAct(b.dataset.act);
    });
    kit.ports.append(el);
    panel = { el, key };
  }
  function refreshPanel(active) {
    const st = active && !dragging && !gest?.started && !kit.nodeDragging() && !panelOff ? panelState() : null;
    if (!st) { dropPanel(); return; }
    /* Де стоїть вибране на екрані; поза полотном панелі нема (вона не мусить висіти край екрана без вузла). */
    const hb = kit.host.getBoundingClientRect(), bounds = { w: hb.width, h: hb.height };
    let anchor, own = null, avoid = [], gap = 10;
    if (st.sel.type === "edge") {
      const a = kit.edgeAnchor(st.sel.id), ends = kit.edgeEnds(st.sel.id);
      if (!a || a.x < 0 || a.x > bounds.w || a.y < 0 || a.y > bounds.h) { dropPanel(); return; }
      anchor = { x: a.x, top: a.y, bottom: a.y };
      if (ends) avoid = [ends.from, ends.to];
      gap = 16;
    } else {
      const g = sizeOf(st.sel.id);
      if (!g || g.rect.x > bounds.w || g.rect.x + g.rect.w < 0 || g.rect.y > bounds.h || g.rect.y + g.rect.h < 0) { dropPanel(); return; }
      anchor = { x: g.rect.x + g.rect.w / 2, top: g.rect.y, bottom: Math.max(g.rect.y + g.rect.h, g.anatBottom) };
      own = g.rect;
      avoid = portPoints(g.rect, st.sel.id.includes("#") ? "screen" : nodeOf(st.sel.id)?.kind, g.anatBottom);
      gap = 38;                                              // над верхнім портом (він стоїть на 22 px зовні, ще 11 — його радіус)
    }
    const e = st.sel.type === "edge" ? kit.flow()?.edges?.[st.sel.id] : null;
    const key = `${kit.flow()?.id}|${st.sel.type}|${st.sel.id}|${st.acts.join(",")}|${e?.route ?? ""}|${e?.kind ?? ""}`;
    if (!panel || panel.key !== key) {
      /* Панель перебудовується (інші дії для того самого вибору, зміна лінії тощо): якщо фокус був у ній чи в її меню — повертаємо його на кнопку з тим
         самим `data-act` у новій панелі, якщо така є; інакше клавіатурний шлях губився б посеред дії. */
      const f = document.activeElement, own = panel && f instanceof Element && panel.el.contains(f);
      const keep = own ? f.closest("[data-act]")?.dataset.act ?? (menu && menu.el.contains(f) ? (menu.kind === "more" ? "more" : "anatomy") : null) : null;
      dropPanel(); buildPanel(st, key);
      if (keep) panel.el.querySelector(`:scope > [data-act="${keep}"]`)?.focus();
    }
    panel.el.classList.toggle("compact", isCompact(own ? own.w : null));       // UI-16: вузол < 300 px на екрані — лише іконки (клас ДО виміру розміру)
    const at = placePanel({ size: { w: panel.el.offsetWidth, h: panel.el.offsetHeight }, anchor, bounds, avoid, own, gap });
    panel.el.style.left = `${at.left}px`; panel.el.style.top = `${at.top}px`;
  }
  /* ── Г3: група (вибрано більше одного) — спільна рамка `.fv-gbox` і плашка `.fv-act.fv-selbar` «N вибрано · Прибрати» (вигляд — прототип v8 P15) ──
     Обидві — у шарі портів (екранні px), перемальовуються на тих самих подіях, що й панель дій; місце плашки — той самий `placePanel` (над групою по центру,
     нема місця — під нею, затиснуто в межі полотна). Група повністю поза полотном — нічого не малюємо. Кнопка «Прибрати» — та сама, що в панелі одиночного вибору. */
  function groupRects(items) {
    const out = [];
    for (const it of items) {
      if (it.type === "edge") {
        const e = kit.edgeEnds(it.id);
        if (e) out.push({ x0: Math.min(e.from.x, e.to.x), y0: Math.min(e.from.y, e.to.y), x1: Math.max(e.from.x, e.to.x), y1: Math.max(e.from.y, e.to.y) });
        continue;
      }
      const g = sizeOf(it.id);                             // низ — з «анатомією» (розгорнута довга сторінка, підписи під кадром), як у панелі одиночного вибору
      if (g) out.push({ x0: g.rect.x, y0: g.rect.y, x1: g.rect.x + g.rect.w, y1: Math.max(g.rect.y + g.rect.h, g.anatBottom) });
    }
    return out;
  }
  function dropGroup() { gbox?.remove(); gbox = null; pill?.el.remove(); pill = null; }
  const GPAD = 8;                        // поле спільної рамки довкола групи, px
  function refreshGroup(active) {
    const items = active && !dragging && !gest?.started && !kit.nodeDragging() ? kit.selectionAll?.() ?? [] : [];
    const gb = items.length > 1 ? groupBox(groupRects(items)) : null;
    const hb = kit.host.getBoundingClientRect();
    if (!gb || gb.x1 < 0 || gb.y1 < 0 || gb.x0 > hb.width || gb.y0 > hb.height) { dropGroup(); return; }
    const x = gb.x0 - GPAD, y = gb.y0 - GPAD, w = gb.x1 - gb.x0 + 2 * GPAD, h = gb.y1 - gb.y0 + 2 * GPAD;
    if (!gbox) {
      gbox = document.createElement("div");
      gbox.className = "fv-gbox";
      for (const c of ["tl", "tr", "bl", "br"]) { const i = document.createElement("i"); i.className = c; gbox.append(i); }
      kit.ports.append(gbox);
    }
    gbox.style.left = `${x}px`; gbox.style.top = `${y}px`; gbox.style.width = `${w}px`; gbox.style.height = `${h}px`;
    if (pillOff) { pill?.el.remove(); pill = null; return; }
    const can = removableOf(items).length > 0, key = `${items.length}|${can}`;
    if (!pill || pill.key !== key) { pill?.el.remove(); pill = { el: buildPill(items.length, can), key }; kit.ports.append(pill.el); }
    const at = placePanel({ size: { w: pill.el.offsetWidth, h: pill.el.offsetHeight }, anchor: { x: x + w / 2, top: y, bottom: y + h },
      bounds: { w: hb.width, h: hb.height }, own: { x, y, w, h }, gap: 10 });
    pill.el.style.left = `${at.left}px`; pill.el.style.top = `${at.top}px`;
  }
  function buildPill(n, can) {
    const el = document.createElement("div");
    el.className = "fv-act fv-selbar";
    el.setAttribute("role", "toolbar");
    el.setAttribute("aria-label", tr("fgSelBar"));
    const b = document.createElement("b");
    b.textContent = tr("fgSelCount", n);
    const rm = mkAct("remove");
    rm.disabled = !can;                                     // у групі нема що прибирати (лише Старт/Фініш чи вже прибране) — кнопка є, але вимкнена
    el.append(b, rm);
    /* Натискання в плашці не доходить до жестів полотна (пан, рамка, вибір, подвійний клік). */
    for (const type of ["pointerdown", "pointerup", "click", "dblclick", "contextmenu"]) el.addEventListener(type, (ev) => ev.stopPropagation());
    rm.addEventListener("click", () => { removeMany(kit.selectionAll?.() ?? []); });
    return el;
  }
  /** Куди ставити поле, що відкривається з панелі: просто під нею. */
  function underPanel() {
    const hb = kit.host.getBoundingClientRect(), pb = panel?.el.getBoundingClientRect();
    return pb ? { x: pb.left - hb.left + pb.width / 2, y: pb.bottom - hb.top + 18 } : stageMid();
  }
  /* Меню «Анатомія» (Т-Б14): шари екрана з лічильниками під панеллю дій. Вибір вмикає прихований шар (налаштування ВИДУ — у файл не пишеться) і відкриває поле
     вводу в його групі (саме поле живе на полотні: `kit.anatAdd`). Меню — дочірнє панелі, тож зникає разом із нею. */
  const ANAT_LAYERS = [["data", "fvAnData"], ["input", "fvAnInput"], ["go", "fvAnGo"], ["inplace", "fvAnInplace"], ["exit", "fvAnExit"]];
  let menu = null;                       // {el, away, key}
  function closeMenu() {
    if (!menu) return;
    const m = menu; menu = null;
    document.removeEventListener("pointerdown", m.away, true);
    document.removeEventListener("keydown", m.key, true);
    /* Фокус був усередині меню (Esc чи вибір пункту з клавіатури): без повернення він падає на `body` і клавіатурний шлях «вузол → панель» обривається.
       Повертаємо на кнопку-тригер своєї панелі; якщо панель зараз знімається (`dropPanel`), це безпечний холостий хід. */
    const hadFocus = m.el.contains(document.activeElement);
    m.el.remove();
    if (hadFocus) panel?.el.querySelector(`:scope > [data-act="${m.kind === "more" ? "more" : "anatomy"}"]`)?.focus();
  }
  /** Меню — дитя вузької (compact) панелі з `left:0; min-width:100%`, тож біля правого краю воно вилазило за полотно. Міряємо ПІСЛЯ відкриття: правий край поза
   *  полотном — притискаємо меню правим краєм до панелі; якщо тоді вилізе ліворуч — лишаємо як було (краще обрізане справа, ніж ліворуч, де його не знайти). */
  function keepMenuInside(el) {
    const lim = kit.host.getBoundingClientRect();
    if (el.getBoundingClientRect().right > lim.right + 0.5) {
      el.classList.add("fv-act-menu--end");
      if (el.getBoundingClientRect().left < lim.left - 0.5) el.classList.remove("fv-act-menu--end");
    } else if (el.getBoundingClientRect().left < lim.left - 0.5) el.classList.add("fv-act-menu--start");   // «Ще» стоїть правим краєм: біля лівого краю вилазить ліворуч
  }
  function openAnatomyMenu(id) {
    if (menu?.kind === "anatomy") { closeMenu(); return; }   // повторний клік по «Анатомія» закриває меню; чуже («Ще») — закриваємо й відкриваємо своє
    if (menu) closeMenu();
    const counts = kit.anatomy?.(id);
    if (!counts || !panel) return;
    closePick(); closeIed(); kit.anatCancel?.();
    const el = document.createElement("div");
    el.className = "fv-act-menu";
    el.setAttribute("role", "menu");
    for (const [layer, key] of ANAT_LAYERS) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.layer = layer;
      b.setAttribute("role", "menuitem");
      const lab = document.createElement("span");
      lab.textContent = tr("fxAnatMenuCount", tr(key), counts[layer] ?? 0);   // текст — лише textContent
      b.append(lab);
      b.insertAdjacentHTML("afterbegin", icoInline(LAYER_META[layer].icon, 14));
      b.title = tr(LAYER_META[layer].tip);
      b.addEventListener("click", () => {
        closeMenu();
        const o = view.options();
        if (!o.els || !o.an[layer]) view.setOptions({ an: { [layer]: true }, els: true });
        if (kit.t() < 0.6) view.focus(id);                  // у схемі анатомії не видно: наблизити до кадрів, інакше поле вводу було б невидиме
        kit.anatAdd?.(id, layer);
      });
      el.append(b);
    }
    panel.el.append(el);
    keepMenuInside(el);
    const away = (ev) => { if (!(ev.target instanceof Element) || !el.contains(ev.target) && !ev.target.closest('.fv-act [data-act="anatomy"]')) closeMenu(); };
    const key = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeMenu(); } };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    menu = { el, away, key, kind: "anatomy" };
  }
  /** «Ще» (P14/P19): форма лінії й «Нотатка агенту» для ребра, «У підфлоу» для екрана. */
  function openMoreMenu(st) {
    const had = menu?.kind === "more";
    if (menu) closeMenu();
    if (had || !panel) return;                              // повторний клік по «Ще» закриває меню
    closePick(); closeIed(); kit.anatCancel?.();
    const el = document.createElement("div");
    el.className = "fv-act-menu fv-act-menu--more";
    el.setAttribute("role", "menu");
    const heads = { route: "fgMoreRoute", agent: "fgMoreAgent" };
    const e = st.sel.type === "edge" ? kit.flow()?.edges?.[st.sel.id] : null;
    const route = e?.route === "straight" || e?.route === "curve" ? e.route : "elbow";   // та сама формула, що в `onAct`
    for (const g of moreItems(st.d)) {
      if (heads[g.group]) { const h = document.createElement("div"); h.className = "fv-menu-h"; h.textContent = tr(heads[g.group]); el.append(h); }
      for (const act of g.acts) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.more = act; b.setAttribute("role", "menuitem");   // НЕ `data-act`: клік панелі `.fv-act` ловить `[data-act]` (меню — її нащадок) і виконав би дію вдруге
        if (g.group === "route") b.setAttribute("aria-pressed", String(route === act));
        b.append(iconEl(ACT[act]));
        const lab = document.createElement("span"); lab.textContent = tr(ACT[act].key); b.append(lab);
        b.addEventListener("click", () => { closeMenu(); onAct(act); });
        el.append(b);
      }
    }
    panel.el.append(el);
    keepMenuInside(el);
    const away = (ev) => { if (!(ev.target instanceof Element) || !el.contains(ev.target) && !ev.target.closest('.fv-act [data-act="more"]')) closeMenu(); };
    const key = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeMenu(); } };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    menu = { el, away, key, kind: "more" };
  }
  function onAct(act) {
    const st = dead ? null : panelState();
    if (!st || !(st.acts.includes(act) || moreActs(st.d).includes(act))) return;   // «Ще»-дії не в `st.acts`, але легальні; панель застаріла (вибір змінився, елемент прибрано) — кнопка нічого не робить
    const { sel } = st, flow = kit.flow().id;
    const e = sel.type === "edge" ? kit.flow().edges[sel.id] : null, ref = e ? edgeRef(e) : null;
    const text = (placeholderKey, make) => openField(underPanel(), { w: 200, placeholder: tr(placeholderKey) }, (value) => { send(make(value)); });
    switch (act) {
      case "layout": openMockup(sel.id); break;
      case "comment": dep("onComment")?.(sel.id); break;
      case "open": { const n = nodeOf(sel.id); if (n?.flow) dep("onOpenFlow")?.(n.flow); break; }
      case "anatomy": openAnatomyMenu(sel.id); break;
      case "more": openMoreMenu(st); break;
      case "state": text("fxStateName", (name) => ({ op: "add-state", flow, node: sel.id, name })); break;
      case "extract": text("fxSubName", (title) => ({ op: "extract", flow, node: sel.id, title })); break;
      case "name": editNodeName(sel.id); break;
      case "elbow": case "curve": case "straight":
        if (ref && (e.route === "straight" || e.route === "curve" ? e.route : "elbow") !== act) kit.intent({ op: "edge-layout", flow, edge: ref, route: act });   // розкладка: без правки, панель лишається
        break;
      case "go": case "back": if (ref && e.kind !== act) send({ op: "relabel", flow, target: { edge: ref }, field: "kind", value: act }); break;
      case "when":
        if (ref) openField(underPanel(), { w: 200, value: e.when ?? "", placeholder: tr("fxWhenField") }, (when) => { send({ op: "relabel", flow, target: { edge: ref }, field: "kind", value: "when", when }); });
        break;
      case "label": editEdgeText(sel.id, "label"); break;
      case "note": if (ref) text("fxNoteField", (t) => ({ op: "note", flow, edge: ref, text: t })); break;
      case "remove": send(removeIntentOf(sel)); break;
      case "unremove": { const id = st.uid; panelOff = true; refresh(); dep("onUnremove")?.(id); break; }
    }
  }

  /* ── протягування стрілки й перепідключення кінця (Т-Б11) ──
     Слухаємо `window` у фазі захоплення: порт, що почав жест, на його час зникає (`setDragging`), а `pointerup` поза вікном теж мусить дійти. Окремо від жестів
     полотна (пан, перетягування вузла): натискання на порті/ручці до них не доходить (`stopPropagation`). */
  const UI_SEL = ".fv-mini,.fv-zoom,.fv-legend,.fv-ied,.fv-pick,.fv-show-btn,.fv-act";
  const DRAG_PX = 4;                                          // менше — це клік по порту (вибір екрана), а не жест
  const worldOf = (pt) => { const c = view.camera(); return { x: (pt.x - c.x) / c.s, y: (pt.y - c.y) / c.s }; };   // екранні точки стадії → світові
  const refRef = (n, st) => (st ? `${n}#${st}` : n);

  function startGesture(ev, spec) {
    if (gest || dead || !canEdit() || ev.button !== 0 || ev.isPrimary === false) return;
    const flow = kit.flow()?.id;
    if (!flow) return;
    const g = { ...spec, flow, pid: ev.pointerId, x0: ev.clientX, y0: ev.clientY, last: { clientX: ev.clientX, clientY: ev.clientY }, started: false, els: null, offs: [] };
    if (g.kind === "arrow") {
      g.from = fromOf(g.owner);
      g.srcKind = nodeOf(g.owner)?.kind ?? "screen";
      g.banned = [g.owner];                                   // у самого себе (вузол І стан) стрілки нема
    } else {
      const e = g.edge, ends = kit.edgeEnds(g.edgeId);
      if (!ends) return;
      g.fixedW = worldOf(g.end === "to" ? ends.from : ends.to);   // нерухомий кінець — у світових px: ребро може піти за межі екрана, поки автопан везе камеру
      g.banned = [refRef(e.from, e.fromState), refRef(e.to, e.toState)];   // свій кінець (нічого міняти) і протилежний (петля)
    }
    const mine = (e) => e.pointerId === g.pid;
    const on = (type, fn) => { window.addEventListener(type, fn, true); g.offs.push(() => window.removeEventListener(type, fn, true)); };
    on("pointermove", (e) => {
      if (!mine(e)) return;
      g.last = { clientX: e.clientX, clientY: e.clientY };
      if (!g.started) {
        if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < DRAG_PX) return;
        beginGesture();
      }
      paintGesture();
      view.autopan?.(g.last);
    });
    on("pointerup", (e) => {
      if (!mine(e)) return;
      if (!g.started) { endGesture(); return; }                // клік по порту: далі спрацює його `click`
      g.last = { clientX: e.clientX, clientY: e.clientY };
      finishGesture();
    });
    on("pointercancel", (e) => { if (mine(e)) endGesture(); });
    on("keydown", (e) => {
      if (e.key === "Escape") { if (g.started) { e.stopPropagation(); e.preventDefault(); } endGesture(); return; }
      if (g.started) e.stopPropagation();                      // під рукою — лише жест: гарячі клавіші полотна й оболонки мовчать
    });
    on("blur", (e) => { if (e.target === window) endGesture(); });      // blur елемента (знятий порт) теж ловиться у фазі захоплення — він не про вікно
    gest = g;
  }
  function beginGesture() {
    const g = gest;
    g.started = true;
    closePick();
    closeIed();
    dragging = true;
    kit.stage.classList.add("fv-arrowing");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "fv-tmp");
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path"), head = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("class", "fv-tmp-line"); head.setAttribute("class", "fv-tmp-head");
    svg.append(line, head);
    kit.ports.append(svg);
    g.els = { svg, line, head, dots: new Map(), cell: null };
    refresh();                                                // порти джерела — геть, ручки — геть
  }
  /** Звідки йде стрілка: екранна точка, нормаль і прямокутник джерела. `null` — джерело зникло (вузол прибрано, інший флоу). */
  function originOf(g) {
    if (g.kind === "arrow") {
      const r = sizeOf(g.owner)?.rect;
      if (r && g.dyn) g.side = exitSideToward(r, stagePt(g), nodeOf(g.owner)?.kind);   // інструмент «Перехід»: стрілка виходить стороною, що дивиться на указівник
      return r ? { point: sidePoint(r, g.side), n: SIDE_N[g.side] } : null;
    }
    const c = view.camera();
    return { point: { x: c.x + g.fixedW.x * c.s, y: c.y + g.fixedW.y * c.s }, n: null };
  }
  /** Верхній елемент під точкою, КРІЗЬ бейджі об'єктів (`.fv-obadges`): бейдж — не поверхня, а позначка на вузлі; стрілка, відпущена над ним, влучає у вузол під ним. */
  function hitAt(cx, cy) {
    const all = document.elementsFromPoint(cx, cy);
    return all.find((e) => !e.closest(".fv-obadges")) ?? null;
  }
  /** Що під указівником: `{ref, kind, rect}` — вузол чи стан; `{empty: true}` — порожнеча полотна; `null` — поза стадією чи над її поверхнею (мінікарта, легенда…). */
  function overAt(cx, cy) {
    const rb = kit.host.getBoundingClientRect();
    if (cx < rb.left || cx > rb.right || cy < rb.top || cy > rb.bottom) return null;
    const el = hitAt(cx, cy);
    if (!(el instanceof Element) || !kit.host.contains(el) || el.closest(UI_SEL)) return null;
    const ref = kit.refAt(el);
    if (!ref) return { empty: true };
    const n = nodeOf(ref), rect = sizeOf(ref)?.rect;
    return n && rect ? { ref, kind: n.kind, rect } : null;
  }
  const stagePt = (g) => { const rb = kit.host.getBoundingClientRect(); return { x: g.last.clientX - rb.left, y: g.last.clientY - rb.top }; };
  function paintGesture() {
    const g = gest;
    if (!g?.started || !g.els) return;
    const o = kit.flow()?.id === g.flow ? originOf(g) : null;
    if (!o) { endGesture(); return; }
    const p = stagePt(g), over = overAt(g.last.clientX, g.last.clientY);
    const tgt = over?.ref && targetOk(over, g.banned) ? over : null;
    const side = tgt ? snapSide(tgt.rect, p, o.point) : null;
    const end = tgt ? sidePoint(tgt.rect, side) : p;
    const path = tmpPath(o.point, o.n, end, tgt ? SIDE_N[side] : null);
    g.els.line.setAttribute("d", path.d);
    g.els.head.setAttribute("d", path.head);
    /* Цільові точки — на сторонах валідної цілі; сторона, до якої прилипає курсор, світиться. Старт і сам початок точок не мають. */
    const dots = g.els.dots;
    if (!tgt || dots.get("ref") !== tgt.ref) {
      for (const [k, el] of dots) if (k !== "ref") el.remove();
      dots.clear();
      if (tgt) {
        dots.set("ref", tgt.ref);
        for (const sd of ["R", "L", "B", "T"]) {
          const el = document.createElement("div");
          el.className = "fv-tport";
          el.dataset.side = sd;
          kit.ports.append(el);
          dots.set(sd, el);
        }
      }
    }
    if (tgt) for (const sd of ["R", "L", "B", "T"]) {
      const el = dots.get(sd), q = sidePoint(tgt.rect, sd);
      el.style.left = `${q.x}px`; el.style.top = `${q.y}px`; el.classList.toggle("on", sd === side);
    }
    /* Порожнеча — клітинка, у яку впаде новий екран (лише для нової стрілки; перепідключення нового екрана не створює). */
    const w0 = kit.toWorld(g.last.clientX, g.last.clientY);
    const cb = g.kind === "arrow" && over?.empty ? kit.cellBox(w0.x, w0.y) : null;
    if (cb) {
      let el = g.els.cell;
      if (!el) { el = document.createElement("div"); el.className = "fv-dropcell"; g.els.cell = el; }
      if (!el.isConnected) kit.world.append(el);              // `show()` оболонки міг перебудувати світ посеред жесту
      el.style.left = `${cb.x}px`; el.style.top = `${cb.y}px`; el.style.width = `${cb.w}px`; el.style.height = `${cb.h}px`;
    } else if (g.els.cell) { g.els.cell.remove(); g.els.cell = null; }
  }
  function finishGesture() {
    const g = gest, o = originOf(g), p = stagePt(g), over = overAt(g.last.clientX, g.last.clientY), w = kit.toWorld(g.last.clientX, g.last.clientY);
    const sameFlow = kit.flow()?.id === g.flow;
    endGesture();
    if (!o || !sameFlow || !over) return;
    if (g.kind === "reattach") {
      const it = over.ref ? redirectIntent({ flow: g.flow, edge: g.edge, end: g.end, over }) : null;
      if (it) kit.intent(it);
      return;
    }
    if (over.ref) {
      const it = connectIntent({ flow: g.flow, from: g.from, over, p, fromSide: g.side, srcPoint: o.point });
      if (!it) return;                                        // Старт чи сам початок
      kit.intent(it).then((r) => {
        /* З рішення виходить гілка: одразу просимо її підпис («Так / Ні»), ребро — з результату наміру. */
        if (!dead && r?.ok && g.srcKind === "decision" && r.focus?.type === "edge") openLabel(r.focus.id, p);
      });
      return;
    }
    /* Порожнеча: екран народжується разом з наміром, після вибору — сам жест нічого не створює. */
    const plan = dropCellPlan({ flow: g.flow, from: g.from, fromSide: g.side, cell: kit.cellAt(w.x, w.y) });
    if (plan) openPick(g.owner, g.side, p, { plan });
  }
  /** Кінець жесту будь-яким шляхом: слухачі зняті, слід прибрано, порти (і ручки) повернуті. */
  function endGesture() {
    const g = gest;
    if (!g) return;
    gest = null;
    for (const off of g.offs) off();
    if (!g.started) return;
    view.autopan?.(null);
    g.els?.svg.remove(); g.els?.cell?.remove();
    for (const [k, el] of g.els?.dots ?? []) if (k !== "ref") el.remove();
    kit.stage.classList.remove("fv-arrowing");
    dragging = false;
    refresh();
  }

  /* ── інструменти створення V / S / D / A (Т-Б21e) ──
     Чиста модель — `TOOLS`/`toolKey`/`toolClick`/`toolDrag` у `flow-edit-geom.js`; тут лише стан, клавіші й жести. Нічого нового не малюємо й не вибираємо:
     «Екран» відкриває ТОЙ САМИЙ вибір екрана (Т-Б10), «Перехід» запускає ТОЙ САМИЙ жест протягування (Т-Б11), підсвітка цілі — ТА САМА `.fv-dropcell`. */
  const toolActive = () => !dead && canEdit();
  /** Г3: режим лівої кнопки полотна — від інструмента й дозволу правки (`pointerOf`); пробіл полотно додає саме. */
  const syncPointer = () => kit.setPointer?.(pointerOf(tool, toolActive()));
  const emitTool = () => { for (const fn of [...toolSubs]) { try { fn({ tool }); } catch { /* чужий слухач */ } } };
  /** Поставити інструмент; `false` — не поставлено (невідомий, редагування вимкнено). Вимкнене редагування завжди дає «Вибір». Подія `tool` — лише на справжню зміну. */
  function setTool(next) {
    if (!TOOLS.includes(next)) return false;                 // невідоме імʼя: нічого не міняємо
    const to = toolActive() ? next : "select";
    const ok = to === next;
    if (to !== tool) {
      tool = to;
      tp = null;
      if (pick && !pick.owner) closePick();                   // вибір екрана, відкритий інструментом, не переживає зміну інструмента
      for (const t of TOOLS) kit.stage.classList.toggle(`fv-tool-${t}`, t !== "select" && t === tool);
      refresh();                                               // режим лівої кнопки й порти («Рука» їх ховає) — за новим інструментом
      emitTool();
    }
    return ok;
  }
  /** Що під указівником для інструмента: як `overAt`, але порт, ручка й цільова точка — не порожнеча (вони мають свої жести), а ребро — не порожнеча теж. */
  function toolOver(cx, cy) {
    const rb = kit.host.getBoundingClientRect();
    if (cx < rb.left || cx > rb.right || cy < rb.top || cy > rb.bottom) return null;
    if (document.elementFromPoint(cx, cy)?.closest(".fv-obadge")) return null;          // клік по самому бейджу — його справа (скоуп), не інструмента
    const el = hitAt(cx, cy);
    if (!(el instanceof Element) || !kit.host.contains(el) || el.closest(`${UI_SEL},.fv-port,.fv-end[data-end],.fv-tport`)) return null;
    if (kit.edgeAt(el) !== null) return { edge: true };
    return overAt(cx, cy);
  }
  /** Підсвітка клітинки під указівником (S/D) — `.fv-dropcell` у світі полотна; є лише коли інструмент той, указівник над порожнечею, жесту й вибору екрана нема. */
  function paintToolCell() {
    const want = lastPt && (tool === "screen" || tool === "decision") && toolActive() && !gest && !pick && !kit.nodeDragging() && kit.pointerMode?.() !== "hand";
    const over = want ? toolOver(lastPt.clientX, lastPt.clientY) : null;
    const w = over?.empty ? kit.toWorld(lastPt.clientX, lastPt.clientY) : null;
    const cb = w ? kit.cellBox(w.x, w.y) : null;
    if (!cb) { if (toolCell) { toolCell.remove(); toolCell = null; } return; }
    if (!toolCell) { toolCell = document.createElement("div"); toolCell.className = "fv-dropcell"; }
    if (!toolCell.isConnected) kit.world.append(toolCell);   // `show()` міг перебудувати світ
    toolCell.style.left = `${cb.x}px`; toolCell.style.top = `${cb.y}px`; toolCell.style.width = `${cb.w}px`; toolCell.style.height = `${cb.h}px`;
  }
  function onToolMove(ev) { lastPt = { clientX: ev.clientX, clientY: ev.clientY }; paintToolCell(); }
  function onToolLeave() { lastPt = null; paintToolCell(); }
  /** Натискання інструментом. «Перехід» на вузлі — жест протягування (канвас не бачить натискання: ні вибору, ні перетягування вузла); S/D по вузлу чи ребру — нічого й ніде;
   *  S/D у порожнечі — чекаємо відпускання без руху (рух — це пан, його канвас робить сам). */
  function onToolDown(ev) {
    if (tool === "select" || tool === "hand" || kit.pointerMode?.() === "hand" || !toolActive() || gest || ev.button !== 0 || ev.isPrimary === false) return;   // Г3: «Рука» й пробіл — лише пан
    const over = toolOver(ev.clientX, ev.clientY);
    if (!over) return;
    if (tool === "transition") {
      if (!over.ref) return;                                   // порожнеча й ребро — як завжди (пан тла, вибір ребра)
      ev.stopPropagation();                                    // вузол під «Переходом»: ні вибору, ні перетягування вузла — навіть Фініш, з якого стрілки нема
      const d = toolDrag(tool, over);
      if (!d) return;
      startGesture(ev, { kind: "arrow", owner: d.owner, side: exitSideToward(over.rect, { x: ev.clientX - kit.host.getBoundingClientRect().left, y: ev.clientY - kit.host.getBoundingClientRect().top }, over.kind), dyn: true });
      return;
    }
    if (over.empty) { tp = { pid: ev.pointerId, x: ev.clientX, y: ev.clientY }; return; }
    ev.stopPropagation();                                     // вузол/ребро/стан під S чи D: не вибираємо, не тягнемо
  }
  function onToolUp(ev) {
    const press = tp;
    if (!press || ev.pointerId !== press.pid) return;
    tp = null;
    if (ev.type !== "pointerup" || !toolActive() || gest || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) >= DRAG_PX) return;
    const flow = kit.flow()?.id, over = toolOver(ev.clientX, ev.clientY), w = over?.empty ? kit.toWorld(ev.clientX, ev.clientY) : null;
    const r = flow ? toolClick(tool, over, w ? kit.cellAt(w.x, w.y) : null, flow) : null;
    if (!r) return;
    if (r.pick) {
      const rb = kit.host.getBoundingClientRect();
      openPick(null, null, { x: ev.clientX - rb.left, y: ev.clientY - rb.top }, { plan: r.pick });
    } else kit.intent(r);
  }
  /** Клавіші V/S/D/A (Esc — повернути «Вибір»): ті самі запобіжники, що в F2/Delete (Т-Б12a): редагування, `keysEnabled`, не в полі, не під час жесту. */
  function onToolKey(ev) {
    if (!toolActive() || gest || dragging || kit.nodeDragging()) return;
    const esc = ev.key === "Escape" && tool !== "select" && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229;
    const to = esc ? "select" : toolKey(ev);
    if (!to || typing(ev.target) || typing(document.activeElement) || focusOffCanvas() || ied || pick) return;
    if (dep("keysEnabled")?.(ev) !== true) return;
    if (esc) { ev.preventDefault(); ev.stopPropagation(); }     // Esc спершу повертає «Вибір»; вибір і драбинка Escape оболонки — наступним натисканням
    else if (ev.repeat) return;
    else ev.preventDefault();
    setTool(to);
  }
  kit.host.addEventListener("pointerdown", onToolDown, true);
  kit.host.addEventListener("pointermove", onToolMove);
  kit.host.addEventListener("pointerleave", onToolLeave);
  window.addEventListener("pointerup", onToolUp, true);
  window.addEventListener("pointercancel", onToolUp, true);
  document.addEventListener("keydown", onToolKey, true);

  const offSel = view.on("select", (p) => { if (!p?.moved) { panelOff = false; pillOff = false; } });   // новий вибір (і повторний `select()` оболонки) повертає панель і плашку; `{moved:true}` — вибір лише зсунувся разом з даними (зникла власна чернетка): сховане після «Прибрати» не вертаємо
  const offs = [offSel, ...["hover", "select", "camera", "render", "lock", "pointer"].map((ev) => view.on(ev, refresh))];   // Г3: "pointer" — пробіл узяв/віддав «Руку»
  refresh();
  return {
    enable(on) { enabled = on !== false; if (!enabled) { endGesture(); closePick(); } refresh(); },
    /** Т-Б11: під час протягування стрілки порти джерела сховано. */
    setDragging(on) { dragging = !!on; refresh(); },
    closePick,
    /** Т-Б21e: активний інструмент (`select|screen|decision|transition`). */
    tool: () => tool,
    setTool,
    /** Г3: прибрати все вибране (контекстне меню оболонки) → чи було що прибирати. */
    removeSelection: () => removeMany(kit.selectionAll?.() ?? []),
    /** Г3: скільки з вибраного можна прибрати (пункт «Прибрати вибране» меню полотна є лише коли > 0). */
    removable: () => (!dead && canEdit() ? removableOf(kit.selectionAll?.() ?? []).length : 0),
    /** Т-Б21e: `on("tool", fn)` — `fn({tool})` на кожну зміну інструмента; повертає відписку. Інших подій тут нема. */
    on(type, fn) {
      if (type !== "tool" || typeof fn !== "function") return () => {};
      toolSubs.add(fn);
      return () => { toolSubs.delete(fn); };
    },
    destroy() {
      if (dead) return;
      endGesture(); closePick(); closeIed(); closeMenu();
      if (toolCell) { toolCell.remove(); toolCell = null; }
      for (const t of TOOLS) kit.stage.classList.remove(`fv-tool-${t}`);
      kit.setPointer?.("pan");
      kit.host.removeEventListener("pointerdown", onToolDown, true); kit.host.removeEventListener("pointermove", onToolMove); kit.host.removeEventListener("pointerleave", onToolLeave);
      window.removeEventListener("pointerup", onToolUp, true); window.removeEventListener("pointercancel", onToolUp, true); document.removeEventListener("keydown", onToolKey, true);
      toolSubs.clear();
      document.removeEventListener("keydown", onKey, true); offTabBridge(); offDbl();
      for (const off of offs) off();
      dead = true;
      kit.ports.replaceChildren(); portsKey = ""; endsKey = ""; panel = null; gbox = null; pill = null;
    },
  };
}
