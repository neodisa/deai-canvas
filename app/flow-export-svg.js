// flow-2c: Д Т-В4 — SVG плитки зі сцени (для друку). Чиста: рядок, без DOM. Колір — лише з `tokens` оркестратора.
import { esc as escRaw } from "./esc.js";

/** Керівні символи, заборонені в XML 1.0 (лишаються \t \n \r): без них SVG не розбирає жоден XML-парсер. Спільний `esc` не чіпаємо. */
const esc = (s) => escRaw(String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ""));

/** Знімки — лише власні `/shot?…` (дозволено ще `! ' ( ) *`, яких `encodeURIComponent` не екранує). */
export const SHOT_HREF = /^\/shot\?[A-Za-z0-9_=&%.~@!'()*-]+$/;

// Вид ребра → товщина (екранні px) і пунктир, як у v6. `back` — суцільна 1.4.
export const KIND = {   // порядок пріоритету: removing > draft (як у CSS полотна)
  main: { w: 2.6, dash: "" },
  other: { w: 1.4, dash: "" },
  back: { w: 1.4, dash: "" },
  draft: { w: 2, dash: "7 5" },
  removing: { w: 1.4, dash: "4 5" },
};

/** Розмір тексту елемента: `it.size` (світові px, його кладе `sceneAt` за правилом екрана при цьому масштабі), якщо він скінченний і додатний; інакше типовий. */
const sizeOf = (it, def) => (Number.isFinite(+it.size) && +it.size > 0 ? +it.size : def);

/**
 * Рядки тексту вузла (термінал, підфлоу, рішення, картка схеми): спільні для SVG і PNG-малювальника, щоб вони не розходились.
 * `color` — ключ токена (`ink` | `muted`). Відступи пропорційні розміру: типові розміри дають старі 14/13/16·12 і зсуви 5/26/46.
 * @returns {{text:string, x:number, y:number, size:number, color:string, anchor:string}[]}
 */
export function textRuns(it) {
  if (it.type === "card") {
    const ts = sizeOf(it, 16), ss = ts * 0.75, pad = ts * 14 / 16, runs = [{ text: it.title, x: it.x + pad, y: it.y + ts * 26 / 16, size: ts, color: "ink", anchor: "start" }];
    if (it.sub) runs.push({ text: it.sub, x: it.x + pad, y: it.y + ts * 46 / 16, size: ss, color: "muted", anchor: "start" });
    if (it.more) runs.push({ text: `+${it.more}`, x: it.x + it.w - pad, y: it.y + ts * 26 / 16, size: ss, color: "muted", anchor: "end" });
    return runs;
  }
  if (it.type === "term" || it.type === "sub") { const sz = sizeOf(it, 14); return [{ text: it.text, x: it.x + it.w / 2, y: it.y + it.h / 2 + sz * 5 / 14, size: sz, color: "ink", anchor: "middle" }]; }
  if (it.type === "decision") { const sz = sizeOf(it, 13); return [{ text: it.text, x: it.x + it.w / 2, y: it.y + it.h / 2 + sz * 5 / 13, size: sz, color: "ink", anchor: "middle" }]; }
  return [];
}

const n = (v) => (Number.isFinite(+v) ? +(+v).toFixed(2) : 0);
const hit = (it, t) => it.x < t.x + t.w && it.x + it.w > t.x && it.y < t.y + t.h && it.y + it.h > t.y;

/**
 * @param scene   сцена (див. контракт у плані Т-В4); `edge.kind` ∈ main | other | back, `draft?`/`removing?`.
 * @param tokens  `{main, other, back, draft, removing, ink, muted, chip?}` — рядки кольору; літералів тут нема.
 * @param opts    `{ tile = весь габарит, scale = 1, page = 0 }` — `page` входить в id обрізань (один документ — багато `<svg>`).
 */
export function sceneToSvg(scene, tokens = {}, { tile, scale = 1, page = 0 } = {}) {
  const T = tile ?? { x: 0, y: 0, w: scene.w, h: scene.h };
  const col = (k) => esc(tokens?.[k] ?? "currentColor");
  const chip = tokens?.chip ? esc(tokens.chip) : "none";
  const out = [];
  const text = (s, x, y, size, fill, anchor = "start") =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" fill="${fill}" text-anchor="${anchor}" font-family="inherit">${esc(s)}</text>`;
  const run = (it) => textRuns(it).map((r) => text(r.text, r.x, r.y, r.size, col(r.color), r.anchor)).join("");
  const shape = (it, tag, extra = "") =>
    `<${tag} x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" fill="${chip}" stroke="${col("muted")}" stroke-width="1.4"${extra}/>`;

  scene.items.forEach((it, i) => {
    if (it.type === "edge") {
      if (it.box && !hit(it.box, T)) return;
      const kind = it.removing ? "removing" : it.draft ? "draft" : (KIND[it.kind] ? it.kind : "other");
      const spec = KIND[kind];
      const c = col(kind);
      const sw = Number.isFinite(it.stroke) ? it.stroke : spec.w / (scene.s || 1);
      const dash = spec.dash ? ` stroke-dasharray="${spec.dash}"` : "";
      const op = kind === "removing" ? ' opacity=".75"' : "";
      let g = `<path data-kind="${kind}" stroke="${c}"${dash} stroke-width="${n(sw)}" fill="none" stroke-linejoin="round"${op} d="${esc(it.d)}"/>`;
      if (it.head) g += `<path data-kind="${kind}-head" fill="${c}" stroke="none"${op} d="${esc(it.head)}"/>`;
      if (it.label?.text) {
        const size = it.label.size ?? 12 / (scene.s || 1), len = String(it.label.text).length * size * 0.6, pad = size * 0.4;
        g += `<rect x="${n(it.label.x - len / 2 - pad)}" y="${n(it.label.y - size)}" width="${n(len + 2 * pad)}" height="${n(size * 1.5)}" rx="${n(size / 2)}" fill="${chip}" stroke="${col("muted")}" stroke-width="1"/>`
          + text(it.label.text, it.label.x, it.label.y + size * 0.1, size, col("ink"), "middle");
      }
      out.push(g);
      return;
    }
    if (!hit(it, T)) return;
    if (it.type === "frame") {
      const csize = Number.isFinite(+it.caption?.size) && +it.caption.size > 0 ? +it.caption.size : 14;
      const cap = it.caption?.text ? text(it.caption.text, it.x, it.y - csize * 0.35, csize, col("ink")) : "";
      if (it.src && SHOT_HREF.test(it.src)) {
        const id = `fxc-${page}-${i}`, k = it.k || 1, iw = it.srcW * k, ih = it.srcH * k;
        out.push(`<g data-frame="${esc(it.id)}"><clipPath id="${id}"><rect x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}"/></clipPath>`
          + `<image href="${esc(it.src)}" x="${n(it.x + (it.w - iw) / 2)}" y="${n(it.y)}" width="${n(iw)}" height="${n(ih)}" preserveAspectRatio="none" clip-path="url(#${id})"/>`
          + shape(it, "rect", ' fill-opacity="0"') + cap + "</g>");
      } else {
        out.push(`<g data-frame="${esc(it.id)}" data-noshot="1">${shape(it, "rect", ' stroke-dasharray="6 4"')}${cap}</g>`);
      }
    } else if (it.type === "card") {
      out.push(`<g data-card="${esc(it.id)}">${shape(it, "rect", ' rx="10"')}${run(it)}</g>`);
    } else if (it.type === "term" || it.type === "sub") {
      out.push(`<g data-${it.type}="${esc(it.id)}">${shape(it, "rect", ` rx="${n(it.h / 2)}"`)}${run(it)}</g>`);
    } else if (it.type === "decision") {
      const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
      out.push(`<g data-decision="${esc(it.id)}"><polygon points="${n(cx)},${n(it.y)} ${n(it.x + it.w)},${n(cy)} ${n(cx)},${n(it.y + it.h)} ${n(it.x)},${n(cy)}" fill="${chip}" stroke="${col("muted")}" stroke-width="1.4"/>${run(it)}</g>`);
    }
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(T.x)} ${n(T.y)} ${n(T.w)} ${n(T.h)}" width="${n(T.w * scale)}" height="${n(T.h * scale)}">${out.join("")}</svg>`;
}
