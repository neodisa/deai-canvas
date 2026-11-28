/**
 * Редагування на полотні (етап Б): «+»-порти біля вибраного/наведеного вузла і вибір екрана від порта.
 * Модуль нічого не пише: усе, що змінює флоу, іде НАМІРОМ через `view.kit().intent` (закритий словник `INTENTS`, `flow-mutate.js`).
 * Шов із полотном — `view.on(hover|select|camera|render)` і `view.kit()`; сирого стану полотна модуль не знає.
 *
 * Протягування (Т-Б11): з порта — нова стрілка (на вузол/стан → `add-edge`; у порожнечу → вибір екрана → ОДИН `add-screen`/`add-decision` із `cell`);
 * з ручки кінця вибраного ребра — `redirect` на місці. Жест слухає `window` (а не елемент порта: порти на час жесту зникають), Esc/pointercancel/blur/destroy
 * чистять усе, що жест намалював. Гілка з рішення одразу просить підпис («Так / Ні»).
 *
 * Подвійний клік і клавіші (Т-Б12a): `kit().claimDbl` забирає подвійний клік у редагуванні (поле підпису/назви, наближення, «Макет», підфлоу);
 * F2 / Delete / Backspace діють лише там, де є відповідна кнопка панелі дій (Т-Б12b) і лише коли оболонка дозволила клавіші (`keysEnabled`).
 *
 * `deps`: `pages()` → `[{id, name, kind: "page"|"state"}]` — лише ВІДКРИВНІ сторінки й стани (теки не показуємо); `t` — переклад.
 */
import { t as tDefault } from "./i18n.js";
import { openInline } from "./flow-inline.js";
import { INLINE_MAX, OPP, SIDE_N, canRemove, canRename, connectIntent, dblAction, dropCellPlan, edgeRef, keyAction, pickerIntent, pickerItems, portPoints, portsOwner, redirectIntent, sidePoint, snapSide, targetOk, tmpPath } from "./flow-edit-geom.js";

export function createFlowEdit(view, deps = {}) {
  const kit = view.kit();
  const tr = (...a) => (deps.t ?? tDefault)(...a);
  let enabled = true, dragging = false, dead = false;
  let pick = null;                       // відкритий вибір екрана: {box, owner, side, close()}
  let portsKey = "";                     // що зараз намальовано в шарі портів: власник — щоб не пересоздавати кнопки (клік не губиться під час руху камери)
  let ied = null;                        // поле підпису гілки
  let endsKey = "";                      // чиї ручки кінців намальовано: `флоу|індекс ребра`
  let gest = null;                       // жест протягування: {kind, pid, started, last, els, …}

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
  function refresh() {
    if (dead) return;
    const active = enabled && kit.editable();
    if (!active && gest) { endGesture(); return; }          // readonly/edit:false посеред жесту (show() оболонки): жест скасовано, слід прибрано
    if (gest?.started) paintGesture();                      // камера поїхала (колесо, пан, автопан): стрілка й цілі — за новою камерою
    refreshPorts(active);
    refreshEnds(active);
  }
  /** Тільки наші кнопки: у шарі живуть ще й тимчасова стрілка та цільові точки жесту, їх `refresh` не чіпає. */
  const dropEls = (cls) => { for (const el of kit.ports.querySelectorAll(cls)) el.remove(); };
  function refreshPorts(active) {
    const layer = kit.ports;
    const owner = active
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
      if (el) { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; el.classList.toggle("on", pick?.owner === owner && pick.side === p.side); }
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
      if (el) { el.style.left = `${ends[end].x}px`; el.style.top = `${ends[end].y}px`; }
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
    b.textContent = "+";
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
      const flow = kit.flow()?.id, from = fromOf(owner), srcKind = nodeOf(owner)?.kind ?? "screen";
      closePick();
      /* Сторінка (чи стан), що ВЖЕ є вузлом цього флоу: другий кадр дані відхилили б (`dup-screen`), а намір власника — «піти на той екран»,
         тож це ребро до наявного вузла (`add-edge`), а не новий екран. Сам на себе ребра не тягнемо. */
      const target = it.kind === "page" || it.kind === "state" ? existingTarget(it.id) : null;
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
      (value) => { kit.intent({ op: "relabel", flow, target: { edge: ref }, field: "label", value }); });
  }
  const stageMid = () => { const b = kit.host.getBoundingClientRect(); return { x: b.width / 2, y: b.height / 2 }; };
  /** Підпис ребра (`label`) чи умова (`when`) — поле на місці → `relabel`. Ребро без сирого запису правці не дається. */
  function editEdgeText(i, field) {
    const flow = kit.flow(), e = flow?.edges?.[i], ref = edgeRef(e);
    if (!ref) return false;
    openField(kit.edgeAnchor(i) ?? stageMid(), { w: 160, value: (field === "when" ? e.when : e.label) ?? "", placeholder: tr(field === "when" ? "fxWhenField" : "fxLabelPlaceholder") },
      (value) => { kit.intent({ op: "relabel", flow: flow.id, target: { edge: ref }, field, value }); });
    return true;
  }
  /** Назва екрана, рішення чи підфлоу — поле на місці → `relabel(label)` з `target.node` (рішення має лише `label`, поля `question` нема). */
  function editNodeName(ref, field = "label") {
    const flow = kit.flow(), n = nodeOf(ref), r = kit.rectOf(ref);
    if (!flow || !n || !r) return false;
    const p = kit.toScreen(r.x, r.y), sc = kit.scale();
    openField({ x: p.x + (r.w * sc) / 2, y: p.y + (n.kind === "screen" ? 18 : (r.h * sc) / 2) }, { w: 200, value: n.label ?? "", placeholder: tr("fxNodeName") },
      (value) => { kit.intent({ op: "relabel", flow: flow.id, target: { node: n.id }, field, value }); });
    return true;
  }

  /* ── подвійний клік і клавіші (Т-Б12a) ── */
  const dep = (name) => deps[name] ?? kit.deps?.()[name];
  /** Опис елемента для правил `canRename`/`canRemove`: вузол/стан (`ref`) чи ребро (`{edge}`). `removing` стану — і його, і вузла-хазяїна. */
  function describe(target) {
    const flow = kit.flow();
    if (typeof target === "object") {
      const e = flow?.edges?.[target.edge];
      return e ? { type: "edge", removing: e.removing === true, raw: edgeRef(e) !== null } : null;
    }
    const [top, stId] = String(target).split("#"), n = nodeOf(top);
    if (!n) return null;
    if (stId === undefined) return { type: "node", kind: n.kind, removing: n.removing === true, raw: n.rawNode != null };
    const st = n.states?.find((x) => x.id === stId);
    return st ? { type: "state", removing: st.removing === true || n.removing === true, raw: st.rawState != null && n.rawNode != null } : null;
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
    if (n.kind !== "screen") return NONE;
    return info.type === "label" && canRename(describe(ref)) ? { type: "node-label", id: ref } : { type: "screen", id: ref };
  }
  function onDbl(info) {
    if (dead || !enabled || !kit.editable() || gest) return false;          // readonly/edit:false — типова навігація полотна: поле не відкривається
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
    } else if (act.do === "open-page") {
      const n = nodeOf(act.id);
      if (n && n.key != null && n.page != null) dep("onOpenPage")?.(n.page, null);       // чернетка без сторінки: відкривати нічого
    } else if (act.do === "open-state") {
      const [top, stId] = act.id.split("#"), n = nodeOf(top), sd = n?.states?.find((x) => x.id === stId);
      if (sd && !sd.pending) dep("onOpenPage")?.(sd.page ?? n.page, sd.page ? null : sd.id);
    }
    return true;                                                            // подію забрано, типової дії полотна нема (навіть для «none»)
  }
  const typing = (el) => el instanceof Element && (el.isContentEditable || !!el.closest("input,textarea,select,.fv-ied,.fv-pick"));
  /** F2 — «Назва», Delete/Backspace — «Прибрати» вибраного: лише де кнопка панелі дій є (Р12). Cmd+Z — не тут (оболонка). */
  function onKey(ev) {
    if (dead || !enabled || !kit.editable() || gest?.started || dragging || kit.nodeDragging()) return;
    const act = keyAction(ev);
    if (!act || typing(ev.target) || typing(document.activeElement) || ied || pick) return;
    if (dep("keysEnabled")?.(ev) !== true) return;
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
    if (edge) { kit.intent({ op: "remove-edge", flow: flow.id, edge: edgeRef(flow.edges[sel.id]) }); return; }
    const [node, state] = sel.id.split("#");
    kit.intent({ op: "remove-node", flow: flow.id, node, ...(state !== undefined ? { state } : {}) });
  }
  document.addEventListener("keydown", onKey);
  const offDbl = kit.claimDbl?.(onDbl) ?? (() => {});

  /* ── протягування стрілки й перепідключення кінця (Т-Б11) ──
     Слухаємо `window` у фазі захоплення: порт, що почав жест, на його час зникає (`setDragging`), а `pointerup` поза вікном теж мусить дійти. Окремо від жестів
     полотна (пан, перетягування вузла): натискання на порті/ручці до них не доходить (`stopPropagation`). */
  const UI_SEL = ".fv-mini,.fv-zoom,.fv-legend,.fv-ied,.fv-pick,.fv-show-btn";
  const DRAG_PX = 4;                                          // менше — це клік по порту (вибір екрана), а не жест
  const worldOf = (pt) => { const c = view.camera(); return { x: (pt.x - c.x) / c.s, y: (pt.y - c.y) / c.s }; };   // екранні точки стадії → світові
  const refRef = (n, st) => (st ? `${n}#${st}` : n);

  function startGesture(ev, spec) {
    if (gest || dead || !enabled || !kit.editable() || ev.button !== 0 || ev.isPrimary === false) return;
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
      return r ? { point: sidePoint(r, g.side), n: SIDE_N[g.side] } : null;
    }
    const c = view.camera();
    return { point: { x: c.x + g.fixedW.x * c.s, y: c.y + g.fixedW.y * c.s }, n: null };
  }
  /** Що під указівником: `{ref, kind, rect}` — вузол чи стан; `{empty: true}` — порожнеча полотна; `null` — поза стадією чи над її поверхнею (мінікарта, легенда…). */
  function overAt(cx, cy) {
    const rb = kit.host.getBoundingClientRect();
    if (cx < rb.left || cx > rb.right || cy < rb.top || cy > rb.bottom) return null;
    const el = document.elementFromPoint(cx, cy);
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

  const offs = ["hover", "select", "camera", "render"].map((ev) => view.on(ev, refresh));
  refresh();
  return {
    enable(on) { enabled = on !== false; if (!enabled) { endGesture(); closePick(); } refresh(); },
    /** Т-Б11: під час протягування стрілки порти джерела сховано. */
    setDragging(on) { dragging = !!on; refresh(); },
    closePick,
    destroy() {
      if (dead) return;
      endGesture(); closePick(); closeIed();
      document.removeEventListener("keydown", onKey); offDbl();
      for (const off of offs) off();
      dead = true;
      kit.ports.replaceChildren(); portsKey = ""; endsKey = "";
    },
  };
}
