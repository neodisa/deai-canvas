// flow-2c: П Т-В9 — PNG-малювальник: сцена (Т-В4) на Canvas 2D. Колір — лише з `tokens` оркестратора; інтерфейс, анатомія й піни у PNG не входять.
import { KIND, SHOT_HREF, textRuns } from "./flow-export-svg.js";

/** Стеля площі полотна: 16 Мп · 4 Б = 64 МБ (comment-layer тримає 6 Мп для знімків). */
export const PNG_MAX_PX = 16e6;

/** `scale = min(dpr, 2)`; над стелею площі — знижується до `√(max / (w·h))`, співвідношення сторін зберігається. Ніколи не більше `min(dpr, 2)`. */
export function pngSize(w, h, dpr, max = PNG_MAX_PX) {
  const w0 = Math.max(1, +w || 1), h0 = Math.max(1, +h || 1);
  let scale = Math.min(Number.isFinite(+dpr) && +dpr > 0 ? +dpr : 1, 2);
  if (w0 * h0 * scale * scale > max) scale = Math.sqrt(max / (w0 * h0));
  return { scale, cw: Math.max(1, Math.floor(w0 * scale)), ch: Math.max(1, Math.floor(h0 * scale)) };
}

/** Знімок кадру: лише власні `/shot?…` (той самий `SHOT_HREF`, що в SVG); поганий `src` не стає мережевим запитом. */
export async function loadShotImage(src) {
  if (!SHOT_HREF.test(String(src))) throw new Error("src outside the /shot whitelist");
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

const hit = (r, v) => r.x < v.x + v.w && r.x + r.w > v.x && r.y < v.y + v.h && r.y + r.h > v.y;

/**
 * Малює сцену на полотно і віддає PNG. `cam` = `{x, y, s}` (положення світу на екрані), `W×H` — розмір видимої області, `tokens` — як у `sceneToSvg`.
 * `loadImage(src)` → `Promise<ImageBitmap | HTMLImageElement>`; викликається лише для видимих кадрів із дозволеним `src`, кеш — у межах виклику.
 */
export async function paintPng(scene, { cam, W, H, dpr = 1, loadImage = loadShotImage, tokens = {} } = {}) {
  const { scale, cw, ch } = pngSize(W, H, dpr);
  const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(cw, ch) : Object.assign(document.createElement("canvas"), { width: cw, height: ch });
  const g = canvas.getContext("2d");
  const s = Number.isFinite(+cam?.s) && +cam.s > 0 ? +cam.s : 1, cx = +cam?.x || 0, cy = +cam?.y || 0;
  const col = (k) => tokens?.[k] ?? tokens?.ink ?? "black";
  const chip = tokens?.chip ?? "transparent", font = tokens?.font ?? "system-ui, sans-serif";
  g.fillStyle = tokens?.paper ?? "white";
  g.fillRect(0, 0, cw, ch);
  g.setTransform(scale * s, 0, 0, scale * s, scale * cx, scale * cy);
  const view = { x: -cx / s, y: -cy / s, w: W / s, h: H / s };
  const sSc = Number.isFinite(+scene.s) && +scene.s > 0 ? +scene.s : s;

  const vis = scene.items.filter((it) => {
    if (it.type === "edge") return !it.box || hit(it.box, view);
    const cap = it.type === "frame" ? (it.caption?.size ?? 14) * 1.5 : 0;
    return hit({ x: it.x, y: it.y - cap, w: it.w, h: it.h + cap }, view);
  });
  const cache = new Map();
  const imageOf = (src) => { if (!cache.has(src)) cache.set(src, Promise.resolve().then(() => loadImage(src)).catch(() => null)); return cache.get(src); };
  const wanted = [...new Set(vis.filter((it) => it.type === "frame" && it.src && SHOT_HREF.test(it.src)).map((it) => it.src))];
  const imgs = new Map(await Promise.all(wanted.map(async (src) => [src, await imageOf(src)])));

  const hair = 1.4 / s;                       // обводка — сталий екранний розмір, як на полотні
  const box = (it, r = 0, dash = null) => {
    g.beginPath();
    if (r) g.roundRect(it.x, it.y, it.w, it.h, r); else g.rect(it.x, it.y, it.w, it.h);
    g.fillStyle = chip; g.fill();
    g.lineWidth = hair; g.strokeStyle = col("muted"); g.setLineDash(dash ?? []); g.stroke(); g.setLineDash([]);
  };
  const text = (str, x, y, size, color, anchor) => {
    g.font = `${size}px ${font}`; g.fillStyle = color; g.textAlign = anchor === "middle" ? "center" : anchor === "end" ? "right" : "left"; g.textBaseline = "alphabetic";
    g.fillText(String(str ?? ""), x, y);
  };
  const runs = (it) => { for (const r of textRuns(it)) text(r.text, r.x, r.y, r.size, col(r.color), r.anchor); };

  for (const it of vis) {
    if (it.type === "edge") {
      const kind = it.removing ? "removing" : it.draft ? "draft" : (KIND[it.kind] ? it.kind : "other"), spec = KIND[kind], c = col(kind);
      const op = kind === "removing" ? 0.75 : 1;
      g.globalAlpha = op;
      g.lineWidth = Number.isFinite(it.stroke) ? it.stroke : spec.w / sSc;
      g.lineJoin = "round"; g.strokeStyle = c; g.fillStyle = c;
      g.setLineDash(spec.dash ? spec.dash.split(" ").map(Number) : []);
      g.stroke(new Path2D(it.d));
      g.setLineDash([]);
      if (it.head) g.fill(new Path2D(it.head));
      g.globalAlpha = 1;
      if (it.label?.text) {
        const size = it.label.size ?? 12 / sSc, len = String(it.label.text).length * size * 0.6, pad = size * 0.4;
        g.beginPath(); g.roundRect(it.label.x - len / 2 - pad, it.label.y - size, len + 2 * pad, size * 1.5, size / 2);
        g.fillStyle = chip; g.fill(); g.lineWidth = 1 / s; g.strokeStyle = col("muted"); g.stroke();
        text(it.label.text, it.label.x, it.label.y + size * 0.1, size, col("ink"), "middle");
      }
    } else if (it.type === "frame") {
      const csize = Number.isFinite(+it.caption?.size) && +it.caption.size > 0 ? +it.caption.size : 14;
      const img = it.src ? imgs.get(it.src) : null;
      if (img) {
        const k = it.k || 1, iw = it.srcW * k, ih = it.srcH * k;
        g.save(); g.beginPath(); g.rect(it.x, it.y, it.w, it.h); g.clip();
        g.drawImage(img, it.x + (it.w - iw) / 2, it.y, iw, ih);
        g.restore();
        g.beginPath(); g.rect(it.x, it.y, it.w, it.h); g.lineWidth = hair; g.strokeStyle = col("muted"); g.stroke();
      } else box(it, 0, [6 / s, 4 / s]);
      if (it.caption?.text) text(it.caption.text, it.x, it.y - csize * 0.35, csize, col("ink"), "start");
    } else if (it.type === "card") { box(it, 10); runs(it); }
    else if (it.type === "term" || it.type === "sub") { box(it, it.h / 2); runs(it); }
    else if (it.type === "decision") {
      const mx = it.x + it.w / 2, my = it.y + it.h / 2;
      g.beginPath(); g.moveTo(mx, it.y); g.lineTo(it.x + it.w, my); g.lineTo(mx, it.y + it.h); g.lineTo(it.x, my); g.closePath();
      g.fillStyle = chip; g.fill(); g.lineWidth = hair; g.strokeStyle = col("muted"); g.stroke();
      runs(it);
    }
  }
  return typeof canvas.convertToBlob === "function" ? canvas.convertToBlob({ type: "image/png" })
    : new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}
