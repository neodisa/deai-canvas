// flow-2c: П Т-В8 — панелька проходу над острівцем: ‹ «Крок N з M · Назва» › · чипи гілок · «Макет» · «Відкрити підфлоу» · ✕.
// Малює модель `walkBarModel` (flow-walk.js, Т-В2). Усі назви — лише `textContent`; кнопки — справжні <button> з `aria-label`. Без залежності від app.js.

/** `left` панельки проходу в px усередині `#flow-root`: її центр = центр острівця (острівець стоїть по центру ВІКНА й не рухається від панелей,
 *  а `#flow-root` стискають панелі — тож рівняємо панельку на острівець, а не навпаки). Ціле: півпікселі розмивають текст. */
export function walkAxisLeft(islandRect, rootRect) {
  return Math.round(islandRect.left + islandRect.width / 2 - rootRect.left);
}

/**
 * @param {HTMLElement} host  позиціонований предок (полотно «Флоу»)
 * @param {{t:Function, onPrev:Function, onNext:Function, onPick:(to:string)=>void, onOpenPage:(page:string)=>void,
 *          onOpenSub:(flowId:string)=>void, onClose:Function, bottomInset:()=>number}} deps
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
  const btn = (cls, act, glyph, label) => {
    const b = mk("button", cls, { type: "button", "data-act": act, "aria-label": label });
    b.textContent = glyph;
    return b;
  };
  const el = mk("div", "fv-walk", { role: "toolbar", "aria-labelledby": "fv-walk-now" });
  el.hidden = true;
  const prev = btn("fv-walk-b", "prev", "‹", t("fwkPrev"));
  const now = mk("div", "fv-walk-now", { id: "fv-walk-now", "aria-live": "polite" });
  const cnt = mk("span", "fv-walk-cnt"), ttl = mk("b", "fv-walk-ttl");
  now.append(cnt, ttl);
  const next = btn("fv-walk-b", "next", "›", t("fwkNext"));
  const tools = mk("span", "fv-walk-tools");          // чипи й «Макет»/«Відкрити підфлоу» — перебудовуються на кожен show (їх мало)
  const close = btn("fv-walk-b", "close", "✕", t("fwkClose"));
  el.append(prev, now, next, tools, close);
  host.append(el);

  const place = () => { el.style.bottom = `${Math.max(0, Number(deps.bottomInset?.()) || 0) + 16}px`; };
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

  let model = null;
  function show(m) {
    model = m ?? null;
    if (!model) { hide(); return; }
    if (cnt.textContent !== String(model.counter ?? "")) cnt.textContent = String(model.counter ?? "");
    if (ttl.textContent !== String(model.title ?? "")) ttl.textContent = String(model.title ?? "");
    prev.disabled = !model.canPrev;
    next.disabled = !model.canNext;
    const kids = [];
    const ch = model.choices ?? [];
    if (ch.length >= 2) {
      const grp = mk("span", "fv-walk-ch", { role: "group", "aria-label": t("fwkChoose") });
      for (const c of ch) {
        const b = mk("button", `fv-walk-chip${c.main ? " main" : ""}`, { type: "button", "data-pick": String(c.to) });
        b.textContent = String(c.label ?? c.to);
        grp.append(b);
      }
      kids.push(grp);
    }
    if (model.openPage) { const b = mk("button", "fv-walk-b txt", { type: "button", "data-act": "page", "aria-label": t("fwkOpenPage") }); b.textContent = t("fwkOpenPage"); kids.push(b); }
    if (model.openSub) { const b = mk("button", "fv-walk-b txt", { type: "button", "data-act": "sub", "aria-label": t("fwkOpenSub") }); b.textContent = t("fwkOpenSub"); kids.push(b); }
    tools.replaceChildren(...kids);
    el.hidden = false;
    place();
  }
  function hide() { el.hidden = true; model = null; }
  function destroy() { window.removeEventListener("resize", onResize); el.remove(); }
  return { show, hide, el, destroy };
}
