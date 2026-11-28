/**
 * Редагування на полотні (етап Б): «+»-порти біля вибраного/наведеного вузла і вибір екрана від порта.
 * Модуль нічого не пише: усе, що змінює флоу, іде НАМІРОМ через `view.kit().intent` (закритий словник `INTENTS`, `flow-mutate.js`).
 * Шов із полотном — `view.on(hover|select|camera|render)` і `view.kit()`; сирого стану полотна модуль не знає.
 *
 * `deps`: `pages()` → `[{id, name, kind: "page"|"state"}]` — лише ВІДКРИВНІ сторінки й стани (теки не показуємо); `t` — переклад.
 */
import { t as tDefault } from "./i18n.js";
import { openInline } from "./flow-inline.js";
import { OPP, pickerItems, portPoints, portsOwner } from "./flow-edit-geom.js";

export function createFlowEdit(view, deps = {}) {
  const kit = view.kit();
  const tr = (...a) => (deps.t ?? tDefault)(...a);
  let enabled = true, dragging = false, dead = false;
  let pick = null;                       // відкритий вибір екрана: {box, owner, side, close()}
  let portsKey = "";                     // що зараз намальовано в шарі портів: власник — щоб не пересоздавати кнопки (клік не губиться під час руху камери)
  let ied = null;                        // поле підпису гілки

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
    const layer = kit.ports;
    const owner = enabled && kit.editable()
      ? portsOwner({ selected: selectedNode(), hovered: kit.hoverRef() ?? pick?.owner ?? null, dragging })
      : null;
    const node = owner ? nodeOf(owner) : null;
    const geo = node ? sizeOf(owner) : null;
    const pts = node && geo ? portPoints(geo.rect, owner.includes("#") ? "screen" : node.kind, geo.anatBottom) : [];
    if (!pts.length) { if (portsKey !== "") { layer.replaceChildren(); portsKey = ""; } return; }
    const key = `${owner}|${pts.map((p) => p.side).join("")}`;
    if (key !== portsKey) {
      layer.replaceChildren();
      for (const p of pts) layer.append(mkPort(owner, p.side));
      portsKey = key;
    }
    for (const p of pts) {
      const el = layer.querySelector(`.fv-port[data-side="${p.side}"]`);
      if (el) { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; el.classList.toggle("on", pick?.owner === owner && pick.side === p.side); }
    }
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
    b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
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
  function openPick(owner, side, at) {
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
      const intent = it.kind === "decision"
        ? { op: "add-decision", flow, from, side }
        : target
          ? { op: "add-edge", flow, from, to: target, fromSide: side, toSide: OPP[side] }
          : { op: "add-screen", flow, from, side, pageId: it.kind === "new" ? null : it.id, name: it.kind === "new" ? it.name : null };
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

  /* ── підпис нової гілки ── */
  function closeIed() { if (ied) { const i = ied; ied = null; i.close(); } }
  function openLabel(edgeId, fallback) {
    const e = kit.flow()?.edges?.[edgeId];
    if (!e) return;
    const flow = kit.flow().id;
    const a = kit.edgeAnchor(edgeId) ?? fallback;
    const chips = [{ label: tr("fxChipYes") }, { label: tr("fxChipNo") }];
    closeIed();
    ied = openInline(kit.host, { x: Math.max(4, a.x - 70), y: Math.max(4, a.y - 14), w: 140, h: 28 }, {
      chips, placeholder: tr("fxLabelPlaceholder"), maxLen: 80,
      onCommit: (value) => {
        ied = null;
        kit.intent({ op: "relabel", flow, target: { edge: { from: e.rawFrom ?? e.from, to: e.rawTo ?? e.to } }, field: "label", value });
      },
      onCancel: () => { ied = null; },
    });
  }

  const offs = ["hover", "select", "camera", "render"].map((ev) => view.on(ev, refresh));
  refresh();
  return {
    enable(on) { enabled = on !== false; if (!enabled) closePick(); refresh(); },
    /** Т-Б11: під час протягування стрілки порти джерела сховано. */
    setDragging(on) { dragging = !!on; refresh(); },
    closePick,
    destroy() {
      if (dead) return;
      closePick(); closeIed();
      for (const off of offs) off();
      dead = true;
      kit.ports.replaceChildren(); portsKey = "";
    },
  };
}
