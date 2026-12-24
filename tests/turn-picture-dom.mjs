/* Крихітний DOM для правил картинки ходу: рівно те, що вони читають. */
import { stableId } from "../commenter/src/anchor.js";

export function el(tag, attrs = {}, ...kids) {
  const node = {
    tagName: tag.toUpperCase(), id: attrs.id || "", parentElement: null, children: [], attrs, style: attrs.style || {}, rect: attrs.rect || [0, 0, 0, 0],
    text: kids.filter((k) => typeof k === "string").join(""),
    shadowRoot: null, root: null,
    getRootNode() { return this.root || { nodeType: 9 }; },
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(""); },
    getAttribute(n) { return n in attrs ? String(attrs[n]) : null; },
    hasAttribute(n) { return n in attrs; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (x) => { for (const c of x.children) { if (sel === "*" || c.tagName.toLowerCase() === sel.toLowerCase()) out.push(c); walk(c); } };
      walk(this);
      return out;
    },
    closest(sel) {
      const names = sel.split(",");
      for (let n = this; n; n = n.parentElement) if (names.some((s) => (s[0] === "[" ? n.hasAttribute(s.slice(1, -1)) : n.tagName.toLowerCase() === s))) return n;
      return null;
    },
    getBoundingClientRect() { const [left, top, width, height] = this.rect; return { left, top, width, height }; },
    scrolls: [],
    scrollIntoView(o) { this.scrolls.push(o); },
    getContext() { throw new Error("запит контексту створив би його"); },
    src: attrs.src, currentSrc: attrs.src, complete: attrs.complete !== false, loading: attrs.loading,
  };
  for (const k of kids) if (typeof k !== "string") { k.parentElement = node; node.children.push(k); }
  node.nodeType = 1;
  node.childNodes = kids.map((k) => (typeof k === "string" ? { nodeType: 3, textContent: k } : k));
  return node;
}

export function page(body, { scrollX = 0, scrollY = 0, w = 1000, h = 700, pageW = 1000, pageH = 3000, theme = "", dark = false, origin = 0, ready = "complete", animations = [] } = {}) {
  const html = el("html", theme ? { "data-theme": theme } : {}, body);
  html.scrollWidth = pageW;
  html.scrollHeight = pageH;
  const win = {
    scrollX, scrollY, innerWidth: w, innerHeight: h,
    location: { origin: "http://canvas.test" },
    performance: { timeOrigin: origin },
    matchMedia: () => ({ matches: dark }),
    getComputedStyle: (n, pseudo) => (pseudo ? n.attrs[pseudo] || {} : n.style),
    __dcCanvas: (c) => c.attrs.context || "",                  // те, що памʼятає охоронець
    document: { documentElement: html, body, baseURI: "http://canvas.test/p/", readyState: ready, fonts: { status: "loaded" }, images: body.querySelectorAll("img"), getAnimations: () => animations },
  };
  return win;
}

/* Відбиток у тому вигляді, що дає коментатор (`CommentLayer._algo.fingerprint`), без його хешів. */
export const fingerprint = (tagPath) => (node, root) => ({
  tag: node.tagName.toLowerCase(), text: node.textContent.replace(/\s+/g, " ").trim().toLowerCase(), path: tagPath(node, root),
  stableId: stableId(node),                                       // справжнє правило коментатора
});
