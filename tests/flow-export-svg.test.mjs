import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sceneToSvg, SHOT_HREF } from "../app/flow-export-svg.js";

const TOK = { main: "T-main", other: "T-other", back: "T-back", draft: "T-draft", removing: "T-removing", ink: "T-ink", muted: "T-muted", chip: "T-chip" };
const EVIL = '<img src=x onerror="window.__xss=1">&"\'';
const scene = () => ({ w: 2000, h: 900, t: 1, s: 1, level: "frames", items: [
  { type: "frame", id: "a", x: 0, y: 0, w: 1280, h: 800, src: "/shot?it=it1&node=welcome&v=abc", srcW: 1280, srcH: 2400, k: 1, caption: { text: EVIL, size: 22 } },
  { type: "frame", id: "b", x: 1500, y: 0, w: 400, h: 800, src: "javascript:alert(1)", srcW: 400, srcH: 800, k: 1, caption: { text: "b", size: 22 } },
  { type: "edge", d: "M1280 400H1500", head: "M1500 400l-10-5v10z", kind: "other", label: { text: EVIL, x: 1390, y: 380 } }] });
const FULL = { x: 0, y: 0, w: 2000, h: 900 };
const edge = (kind, extra = {}) => ({ type: "edge", d: "M0 0H10", head: "", kind, ...extra });
const withEdge = (e) => { const s = scene(); s.items.push(e); return sceneToSvg(s, TOK, { tile: FULL, scale: 1 }); };
const attrs = (svg, kind) => svg.match(new RegExp(`<path data-kind="${kind}"[^>]*>`))?.[0] ?? "";

test("SVG: текст і атрибути екрановано; href лише з /shot; жодних img/script/foreignObject", () => {
  const svg = sceneToSvg(scene(), TOK, { tile: FULL, scale: 0.5 });
  assert.ok(!/<(img|script|foreignObject)/i.test(svg));
  assert.ok(!svg.includes("javascript:"), "чужий href відкинуто");
  assert.match(svg, /href="\/shot\?it=it1&amp;node=welcome&amp;v=abc"/);
  assert.ok(svg.includes("&lt;img src=x"));
  assert.ok(!svg.includes("onerror=\"window"), "лапки в атрибутах екрановано");
});

test("SVG: кадр без знімка — заглушка, а не порожнеча; кадр поза плиткою не потрапляє в неї", () => {
  const s = scene(); s.items[1].src = null; s.items[1].noshot = true;
  assert.match(sceneToSvg(s, TOK, { tile: FULL, scale: 1 }), /data-noshot/);
  const tile = { x: 1400, y: 0, w: 600, h: 900 };
  assert.ok(!sceneToSvg(scene(), TOK, { tile, scale: 1 }).includes("node=welcome"), "кадр a поза плиткою");
});

test("SVG: viewBox — плитка, розмір — плитка · масштаб", () => {
  const svg = sceneToSvg(scene(), TOK, { tile: FULL, scale: 0.5 });
  assert.match(svg, /viewBox="0 0 2000 900"/);
  assert.match(svg, /width="1000" height="450"/);
});

test("види ребер: колір із токенів за kind; main товстіше за other; back суцільна 1.4", () => {
  const svg = [edge("main"), edge("other"), edge("back")].reduce((acc, e) => acc + withEdge(e), "");
  const m = attrs(withEdge(edge("main")), "main"), o = attrs(withEdge(edge("other")), "other"), b = attrs(withEdge(edge("back")), "back");
  assert.ok(m.includes('stroke="T-main"') && m.includes('stroke-width="2.6"') && !m.includes("dasharray"));
  assert.ok(o.includes('stroke="T-other"') && o.includes('stroke-width="1.4"') && !o.includes("dasharray"));
  assert.ok(b.includes('stroke="T-back"') && b.includes('stroke-width="1.4"') && !b.includes("dasharray"), "back — суцільна");
  assert.ok(svg.length > 0);
});

test("чернетка й «прибирається»: власний колір і пунктир v6; поверх kind", () => {
  const d = attrs(withEdge(edge("main", { draft: true })), "draft");
  assert.ok(d.includes('stroke="T-draft"') && d.includes('stroke-dasharray="7 5"') && d.includes('stroke-width="2"'));
  const r = attrs(withEdge(edge("other", { removing: true })), "removing");
  assert.ok(r.includes('stroke="T-removing"') && r.includes('stroke-dasharray="4 5"'));
});

test("товщина з ребра сцени (світова) має перевагу; без неї — мін. екранна / s", () => {
  assert.ok(attrs(withEdge(edge("back", { stroke: 3.2 })), "back").includes('stroke-width="3.2"'));
  const s = scene(); s.s = 0.5; s.items.push(edge("back"));
  assert.ok(attrs(sceneToSvg(s, TOK, { tile: FULL }), "back").includes('stroke-width="2.8"'));
});

test("невідомий kind — як other; стрілка має колір ребра", () => {
  const svg = withEdge(edge("zzz", { head: "M0 0l1 1z" }));
  assert.ok(attrs(svg, "other").includes("T-other"));
  assert.match(svg, /data-kind="other-head" fill="T-other"/);
});

test("clipPath id містить індекс сторінки й кадру — дві сторінки не ділять id", () => {
  const a = sceneToSvg(scene(), TOK, { tile: FULL, page: 0 }), b = sceneToSvg(scene(), TOK, { tile: FULL, page: 3 });
  assert.match(a, /id="fxc-0-0"/);
  assert.match(b, /id="fxc-3-0"/);
  assert.match(b, /clip-path="url\(#fxc-3-0\)"/);
});

test("кадр малюється повною висотою знімка й обрізається видимою областю", () => {
  const svg = sceneToSvg(scene(), TOK, { tile: FULL });
  assert.match(svg, /<image [^>]*width="1280" height="2400"/);
  assert.match(svg, /<clipPath id="fxc-0-0"><rect [^>]*height="800"/);
});

test("токени екрануються (атрибут не ламається); відсутній токен — currentColor", () => {
  const s = scene(); s.items.push(edge("main"));
  const svg = sceneToSvg(s, { ...TOK, main: 'x"onload="1' }, { tile: FULL });
  assert.ok(!svg.includes('onload="1'));
  assert.match(sceneToSvg(s, {}, { tile: FULL }), /stroke="currentColor"/);
});

test("SHOT_HREF: приймає лише /shot з безпечними символами", () => {
  assert.ok(SHOT_HREF.test("/shot?it=a&node=b"));
  for (const bad of ["javascript:1", "//evil/shot?a=1", "/shot?a=<b>", "/shot?", "https://x/shot?a=1", "/shot?a=1 2"]) assert.ok(!SHOT_HREF.test(bad), bad);
});

test("охоронець: у малювальнику нема літералів кольору", () => {
  const src = readFileSync(new URL("../app/flow-export-svg.js", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, "");
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/.test(src));
});

// ── ревʼю доріжки Д ──
import { spawnSync } from "node:child_process";
const CTRL = "a\u0000b\u0001c\u0008d\u000be\u000cf\u000eg\u001fh￾i￿j";
const xmlOk = (svg) => spawnSync("python3", ["-I", "-B", "-c", "import sys,xml.etree.ElementTree as E;E.fromstring(sys.stdin.read())"], { input: svg, encoding: "utf8" });

test("SVG лишається валідним XML: керівні символи в назвах, підписах, id і d вирізано", () => {
  const s = scene();
  s.items[0].caption.text = CTRL; s.items[0].id = CTRL;
  s.items.push({ type: "card", id: CTRL, x: 0, y: 0, w: 100, h: 60, title: CTRL, sub: CTRL, more: 2 },
    { type: "term", id: "t", x: 0, y: 100, w: 80, h: 30, text: CTRL }, { type: "decision", id: "d", x: 0, y: 200, w: 80, h: 60, text: CTRL },
    edge("main", { d: `M0 0${CTRL}H10`, head: `M1 1${CTRL}z`, label: { text: CTRL, x: 5, y: 5 } }));
  const svg = sceneToSvg(s, { ...TOK, main: CTRL }, { tile: FULL, scale: 1 });
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/.test(svg), "жодного забороненого символу");
  const r = xmlOk(svg);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(svg.includes("abcdefghij"), "решта тексту збережена");
});

test("SVG: зловмисний d екранується (лапки й < не вирвуться з атрибута)", () => {
  const svg = withEdge(edge("main", { d: 'M0 0"/><script>alert(1)</script><path d="', head: 'x"><b' }));
  assert.ok(!svg.includes("<script"), "тега з d не вийшло");
  assert.ok(!svg.includes('"><b'));
  assert.equal(xmlOk(svg).status, 0);
});

test("SVG: removing сильніше за draft (як у CSS полотна)", () => {
  const svg = withEdge(edge("other", { draft: true, removing: true }));
  assert.match(attrs(svg, "removing"), /stroke="T-removing"/);
  assert.equal(attrs(svg, "draft"), "");
});

test("SVG: підпис кадру без size — розумний розмір, ні NaN, ні 0", () => {
  const s = scene(); s.items[0].caption = { text: "Назва" };
  const svg = sceneToSvg(s, TOK, { tile: FULL, scale: 1 });
  assert.ok(!/NaN|undefined/.test(svg));
  assert.match(svg, /font-size="14"[^>]*>Назва</);
});

test("SVG: ребро, чия box ПОЗА плиткою, не потрапляє в неї; усередині — потрапляє", () => {
  const tile = { x: 0, y: 0, w: 500, h: 500 };
  const inside = edge("main", { d: "M1 1H9", box: { x: 0, y: 0, w: 10, h: 10 } });
  const outside = edge("other", { d: "M9000 9000H9100", box: { x: 9000, y: 9000, w: 100, h: 10 } });
  const s = scene(); s.items = [inside, outside];
  const svg = sceneToSvg(s, TOK, { tile, scale: 1 });
  assert.ok(svg.includes("M1 1H9"));
  assert.ok(!svg.includes("M9000 9000H9100"), "ребро поза плиткою відкинуто");
});
