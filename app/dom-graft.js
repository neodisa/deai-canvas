/**
 * Перемальовка сторінки довкола одного вузла. Textarea, яку бодай на мить вийняли зі сторінки, Chromium позбавляє історії
 * «Скасувати» (перенесення через `replaceWith` теж виймання). Тож вузол і його предки лишаються на місці, а нова розмітка
 * стає довкола: сусіди й атрибути предків — нові. Сам вузол (вміст і атрибути, зокрема висота, яку потягнув користувач)
 * не чіпається.
 */

const syncAttrs = (node, from) => {
  for (const { name } of [...node.attributes]) if (!from.hasAttribute(name)) node.removeAttribute(name);
  for (const { name, value } of [...from.attributes]) if (node.getAttribute(name) !== value) node.setAttribute(name, value);
};

/** `keep` усередині `root`, `twin` — його відповідник у новій розмітці `fresh`. Ланцюги предків різні — `false`, DOM не змінено. */
export function graftAround(root, fresh, keep, twin) {
  const chain = [];
  let a = keep, b = twin;
  for (; a && a !== root; a = a.parentNode, b = b.parentNode) {
    if (!b || b === fresh || a.nodeName !== b.nodeName) return false;
    chain.push([a, b]);
  }
  if (a !== root || b !== fresh) return false;
  let at = root, from = fresh;
  for (const [node, like] of chain.reverse()) {
    for (const n of [...at.childNodes]) if (n !== node) n.remove();
    let past = false;
    for (const n of [...from.childNodes]) {
      if (n === like) past = true;
      else if (past) at.appendChild(n);
      else at.insertBefore(n, node);
    }
    if (node !== keep) syncAttrs(node, like);
    at = node;
    from = like;
  }
  return true;
}
