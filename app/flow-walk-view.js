// flow-2c: П Т-В8 — панелька проходу над острівцем: ‹ «Крок N з M · Назва» › · чипи гілок · «Макет» · «Відкрити підфлоу» · ✕.
// Малює модель `walkBarModel` (flow-walk.js, Т-В2). Усі назви — лише `textContent`; кнопки — справжні <button> з `aria-label`. Без залежності від app.js.

import { icoInline } from "./icons.js";

/** `left` панельки проходу в px усередині `#flow-root`: її центр = центр острівця (острівець стоїть по центру ВІКНА й не рухається від панелей,
 *  а `#flow-root` стискають панелі — тож рівняємо панельку на острівець, а не навпаки). Ціле: півпікселі розмивають текст. */
export function walkAxisLeft(islandRect, rootRect) {
  return Math.round(islandRect.left + islandRect.width / 2 - rootRect.left);
}

/** Затискає центр панельки в межах хоста (`#flow-root` має overflow:hidden; з двома відкритими панелями він вужчий за панельку —
 *  без затиску «Макет» і ✕ обрізало б). Хост вужчий за панельку з відступами — центруємо в ньому. */
export function walkClampLeft(axis, barWidth, hostWidth, pad = 14) {
  if (hostWidth < barWidth + 2 * pad) return hostWidth / 2;
  return Math.min(Math.max(axis, barWidth / 2 + pad), hostWidth - barWidth / 2 - pad);
}

/**
 * @param {HTMLElement} host  позиціонований предок (полотно «Флоу»)
 * @param {{t:Function, onPrev:Function, onNext:Function, onPick:(to:string)=>void, onOpenPage:(page:string)=>void,
 *          onOpenSub:(flowId:string)=>void, onClose:Function, bottomInset:()=>number, axis?:()=>number}} deps
 * @returns {{show:(model:object)=>void, hide:()=>void, el:HTMLElement, destroy:()=>void}}
 */
export function createWalkBar(host, deps) {
  const { t } = deps;
  const mk = (tag, cls, attrs = {}) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  // P3: ‹ | [«Крок N з M · Назва» + смуга + чипи] | › | роздільник | «Макет»/підфлоу | ✕
  const iconBtn = (act, icon, label) => {
    const b = mk("button", "fv-walk-b", { type: "button", "data-act": act, "aria-label": label });
    b.innerHTML = icoInline(icon, 16);                       // сталий SVG з icons.js; даних користувача тут нема
    return b;
  };
  const el = mk("div", "fv-walk", { role: "toolbar", "aria-labelledby": "fv-walk-now" });
  el.hidden = true;
  const prev = iconBtn("prev", "chevleft", t("fwkPrev"));
  const mid = mk("div", "fv-walk-mid");
  const now = mk("div", "fv-walk-now", { id: "fv-walk-now", "aria-live": "polite" });
  const cnt = mk("span", "fv-walk-cnt"), ttl = mk("b", "fv-walk-ttl"), tag = mk("span", "fv-walk-tag");
  now.append(cnt, ttl, tag);
  const prog = mk("div", "fv-walk-prog", { "aria-hidden": "true" });
  const tools = mk("span", "fv-walk-tools");          // чипи гілок / «Кінець шляху» — перебудовуються на кожен show
  mid.append(now, prog, tools);
  const next = iconBtn("next", "chevright", t("fwkNext"));
  const sep = mk("span", "fv-walk-sep", { "aria-hidden": "true" });
  const side = mk("span", "fv-walk-side");            // «Макет» / «Відкрити підфлоу»
  const close = iconBtn("close", "x", t("fwkClose"));
  el.append(prev, mid, next, sep, side, close);
  host.append(el);

  // P2: центр панельки — центр острівця (він по центру ВІКНА), а не 50% полотна: панелі стискають #flow-root без resize вікна
  const place = () => {
    el.style.bottom = `${Math.max(0, Number(deps.bottomInset?.()) || 0) + 16}px`;
    const ax = typeof deps.axis === "function" ? Number(deps.axis()) : NaN;
    if (Number.isFinite(ax)) el.style.left = `${Math.round(host.clientWidth > 0 ? walkClampLeft(ax, el.offsetWidth, host.clientWidth) : ax)}px`;
    else el.style.removeProperty("left");                    // осі нема (фікстура) — CSS-типове 50%
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest?.("button");
    if (!b || !el.contains(b) || b.disabled) return;
    const m = model;
    if (b.dataset.pick !== undefined) return deps.onPick?.(b.dataset.pick);
    switch (b.dataset.act) {
      case "prev": return deps.onPrev?.();
      case "next": return deps.onNext?.();
      case "close": return deps.onClose?.();
      case "page": return m?.openPage && deps.onOpenPage?.(m.openPage);
      case "sub": return m?.openSub && deps.onOpenSub?.(m.openSub);
    }
  });
  const onResize = () => { if (!el.hidden) place(); };
  window.addEventListener("resize", onResize);
  // панелі стискають #flow-root без resize вікна — спостерігаємо сам хост (у фікстурах без ResizeObserver просто нема)
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
  ro?.observe(host);

  let model = null;
  function show(m) {
    model = m ?? null;
    if (!model) { hide(); return; }
    const set = (n, v) => { const x = String(v ?? ""); if (n.textContent !== x) n.textContent = x; };
    set(cnt, model.counter); set(ttl, model.title); set(tag, model.tag);
    tag.hidden = !model.tag;
    el.dataset.kind = model.kind ?? "main";
    prog.replaceChildren(...(model.seg ?? []).map((c) => mk("i", `fv-walk-seg ${c}`)));
    prev.disabled = !model.canPrev;
    next.disabled = !model.canNext;
    const kids = [];
    const ch = model.choices ?? [];
    if (ch.length >= 2) {
      const grp = mk("span", "fv-walk-ch", { role: "group", "aria-label": t("fwkChoose") });
      for (const c of ch) {
        const b = mk("button", `fv-walk-chip${c.main ? " main" : ""}`, { type: "button", "data-pick": String(c.to) });
        b.insertAdjacentHTML("afterbegin", icoInline("ango", 14, "ico fv-walk-go"));
        const lab = mk("span", "fv-walk-chl"); lab.textContent = String(c.label ?? c.to); b.append(lab);
        if (c.sub) { const s = mk("small", ""); s.textContent = String(c.sub); b.append(s); }
        grp.append(b);
      }
      kids.push(grp);
    }
    if (model.done) { const d = mk("span", "fv-walk-done"); d.textContent = String(model.done); kids.push(d); }
    tools.replaceChildren(...kids);
    const sk = [];
    if (model.openPage) { const b = mk("button", "fv-walk-b txt", { type: "button", "data-act": "page", "aria-label": t("fwkOpenPage") }); b.textContent = t("fwkOpenPage"); sk.push(b); }
    if (model.openSub) { const b = mk("button", "fv-walk-b txt", { type: "button", "data-act": "sub", "aria-label": t("fwkOpenSub") }); b.textContent = t("fwkOpenSub"); sk.push(b); }
    side.replaceChildren(...sk);
    sep.hidden = sk.length === 0;
    el.hidden = false;
    place();
  }
  function hide() { el.hidden = true; model = null; }
  function destroy() { window.removeEventListener("resize", onResize); ro?.disconnect(); el.remove(); }
  return { show, hide, el, destroy };
}
