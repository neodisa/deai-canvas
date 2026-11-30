/**
 * Розміщення поповерів дизайн-системи Visual v2 (спека компонентів, 4): меню, тултіп, будь-який поповер — одна функція
 * замість двох сьогоднішніх (`placeTip` у `tooltip.js`, `popPlace` в `ask.js`). Під якорем, вирівняно за його початком
 * (або центром); біля краю вікна — зсув усередину; не влазить знизу, а згори влазить — над якорем; ніде — притиснуто.
 * `place` — чиста функція (тест у node); `placeEl` — єдиний DOM-шар: міряє й ставить `left` / `top`.
 */
export const PLACE_GAP = 6;
export const PLACE_PAD = 8;

/** `anchor` — прямокутник якоря (`{ left, right, top, bottom }`), `w`×`h` — розмір поповера, `vw`×`vh` — вікно. */
export function place({ anchor, w, h, vw, vh, side = "below", align = "start", gap = PLACE_GAP, pad = PLACE_PAD }) {
  if (side !== "below" && side !== "above") throw new RangeError(`place side: ${side}`);
  if (align !== "start" && align !== "center") throw new RangeError(`place align: ${align}`);
  const x = align === "center" ? (anchor.left + anchor.right) / 2 - w / 2 : anchor.left;
  const left = Math.max(pad, Math.min(x, vw - w - pad));
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - h;
  const fitsBelow = below + h <= vh - pad;
  const fitsAbove = above >= pad;
  let s = side;
  if (s === "below" && !fitsBelow && fitsAbove) s = "above";
  else if (s === "above" && !fitsAbove && fitsBelow) s = "below";
  const top = Math.max(pad, Math.min(s === "below" ? below : above, vh - h - pad));
  return { left: Math.round(left), top: Math.round(top), side: s };
}

/** Поставити видимий `el` (з `position: fixed`) біля `anchorEl`. Повертає результат `place`. */
export function placeEl(el, anchorEl, opts = {}) {
  const win = el.ownerDocument.defaultView;
  const r = place({ anchor: anchorEl.getBoundingClientRect(), w: el.offsetWidth, h: el.offsetHeight, vw: win.innerWidth, vh: win.innerHeight, ...opts });
  el.style.left = `${r.left}px`;
  el.style.top = `${r.top}px`;
  return r;
}
