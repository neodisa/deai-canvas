// Ремонт клона перед знімком: те, чого html2canvas 1.4.1 не малює, перемальовується з уже завантажених пікселів. Пікселі перевіряє браузер,
// тут — що саме малюється, куди й коли не чіпається нічого.
import assert from "node:assert/strict";
import test from "node:test";

import { maskIcon, placeAt, repairClone } from "../src/shot-page.js";
import { shotScope } from "../src/shot-scope.js";

test("одна координата позиції: відсоток від вільного місця, пікселі, calc із сумою; чого не знаємо — null", () => {
  assert.deepEqual(["50%", "0%", "12px", "-3.5px", "0", "calc(100% - 10px)", "calc(50% + 4px)", "calc(10px + 25% - -5px)"].map((v) => placeAt(v, 200)),
    [100, 0, 12, -3.5, 0, 190, 104, 65]);
  for (const v of ["center", "calc(min(1px, 2px))", "3em", "", "7"]) assert.equal(placeAt(v, 200), null, v);
});

/* Клон: елементи з готовими обчисленими стилями й записом усього, що з ними зроблено. */
function world({ taint = false, probeFails = false } = {}) {
  const log = [];
  const canvas = () => {
    const calls = [];
    const g = new Proxy({}, { get: (t, p) => (p in t ? t[p] : (...a) => { calls.push([p, ...a]); }), set: (t, p, v) => { calls.push([`${String(p)}=`, v]); t[p] = v; return true; } });
    const c = { tagName: "CANVAS", calls, width: 0, height: 0, getContext: () => g,
      toDataURL: () => { if (taint) throw new Error("SecurityError"); return `data:image/png;base64,${log.length}`; } };
    log.push(c);
    return c;
  };
  class Image { decode() { return probeFails && String(this.src).startsWith("data:image/png") ? Promise.reject(new Error("csp")) : Promise.resolve(); } constructor() { this.naturalWidth = 48; this.naturalHeight = 48; this.complete = true; } }
  const view = { getComputedStyle: (n) => n.cs, Image, location: { origin: "http://c" } };
  const doc = { defaultView: view, baseURI: "http://c/p/", createElement: () => canvas() };
  const node = (tag, cs, more = {}) => {
    const set = {}, attrs = { ...more.attrs };
    const n = { tagName: tag, cs, set, attrs, children: [], textContent: "", parentElement: null, ownerDocument: doc,
      style: { setProperty: (k, v) => { set[k] = v; } }, removeAttribute: (k) => { delete attrs[k]; },
      getElementsByTagName: () => n.children.flatMap((c) => [c, ...c.getElementsByTagName("*")]), decode: () => Promise.resolve(), ...more };
    n.attrs = attrs;
    for (const c of n.children) c.parentElement = n;
    return n;
  };
  return { doc, node, canvases: log };
}
const box = (more = {}) => ({ width: "200px", height: "100px", boxSizing: "content-box", paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px",
  borderTopWidth: "0px", borderRightWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px", borderTopLeftRadius: "0px", borderTopRightRadius: "0px",
  borderBottomRightRadius: "0px", borderBottomLeftRadius: "0px", maskImage: "none", objectFit: "fill", objectPosition: "50% 50%", ...more });
const photo = (w, cs, more) => w.node("IMG", box(cs), { naturalWidth: 600, naturalHeight: 200, complete: true, src: "http://c/wide.png", attrs: { srcset: "a 2x", sizes: "1px" }, ...more });
const drawn = (canvas) => canvas.calls.find((c) => c[0] === "drawImage").slice(2);
const repair = (w, root, opts) => repairClone(w.doc, root, { scale: 2, ...opts });

test("object-fit: малюється те, що на екрані, — для cover, contain, none, scale-down і з object-position", async () => {
  for (const [cs, want] of [
    [{ objectFit: "cover" }, [-50, 0, 300, 100]],
    [{ objectFit: "contain" }, [0, 16.666666666666664, 200, 66.66666666666667]],
    [{ objectFit: "none" }, [-200, -50, 600, 200]],
    [{ objectFit: "scale-down" }, [0, 16.666666666666664, 200, 66.66666666666667]],
    [{ objectFit: "cover", objectPosition: "0% 0%" }, [0, 0, 300, 100]],
    [{ objectFit: "contain", objectPosition: "50% calc(100% - 3px)" }, [0, 30.33333333333333, 200, 66.66666666666667]],
  ]) {
    const w = world(), img = photo(w, cs);
    await repair(w, img);
    assert.deepEqual(drawn(w.canvases[0]).map((x) => Math.round(x * 1000) / 1000), want.map((x) => Math.round(x * 1000) / 1000), JSON.stringify(cs));
    assert.deepEqual([w.canvases[0].width, w.canvases[0].height], [400, 200]);
  }
});

test("клон дістає data:-картинку того самого розміру, без srcset; <source> у <picture> прибрано", async () => {
  const w = world(), removed = [];
  const img = photo(w, { objectFit: "cover" });
  img.parentElement = { tagName: "PICTURE", children: [{ tagName: "SOURCE", remove: () => removed.push(1) }, img] };
  await repair(w, img);
  assert.match(img.src, /^data:image\/png/);
  assert.deepEqual([img.set.width, img.set.height, img.set["object-fit"], img.set.flex, img.set["max-width"], img.set["min-height"]], ["200px", "100px", "fill", "0 0 auto", "none", "0"]);
  assert.deepEqual([img.attrs, removed], [{}, [1]]);
});

test("border-box із рамкою й полями: полотно — вміст; кути — радіус рамки мінус рамка й поле", async () => {
  const w = world();
  const img = photo(w, { objectFit: "cover", boxSizing: "border-box", width: "228px", height: "128px", paddingTop: "6px", paddingRight: "6px", paddingBottom: "6px", paddingLeft: "6px",
    borderTopWidth: "8px", borderRightWidth: "8px", borderBottomWidth: "8px", borderLeftWidth: "8px", borderTopLeftRadius: "50%", borderTopRightRadius: "20px 30px",
    borderBottomRightRadius: "10px", borderBottomLeftRadius: "0px" });
  await repair(w, img);
  const c = w.canvases[0];
  assert.deepEqual([c.width, c.height], [400, 200]);
  assert.deepEqual(c.calls.filter((x) => x[0] === "ellipse").map((x) => x.slice(1, 5)), [[194, 16, 6, 16], [200, 100, 0, 0], [0, 100, 0, 0], [100, 50, 100, 50]]);
  assert.ok(c.calls.findIndex((x) => x[0] === "clip") < c.calls.findIndex((x) => x[0] === "drawImage"));
  assert.equal(img.set.width, "228px");
});

test("велике фото: полотно не більше, ніж треба знімку, і не понад межу пікселів", async () => {
  const w = world();
  await repair(w, photo(w, { objectFit: "cover", width: "3000px", height: "2000px" }, { naturalWidth: 9000, naturalHeight: 6000 }));
  const c = w.canvases[0];
  assert.ok(c.width * c.height <= 4_000_000 && c.width * c.height > 3_900_000, `${c.width}x${c.height}`);
});

test("чого не чіпаємо: fill, не завантажена, чужа без CORS (отруєне полотно), data: заборонений сторінкою, незнана позиція, без розміру", async () => {
  const cases = [
    [{}, {}], [{ objectFit: "cover" }, {}, { complete: true, naturalWidth: 0 }], [{ objectFit: "cover" }, { taint: true }],
    [{ objectFit: "cover" }, { probeFails: true }], [{ objectFit: "cover", objectPosition: "3em 50%" }, {}], [{ objectFit: "cover", width: "auto" }, {}],
    [{ objectFit: "cover" }, {}, { complete: false, decode: () => new Promise(() => {}) }],
  ];
  for (const [n, [cs, opts, more]] of cases.entries()) {
    const w = world(opts), img = photo(w, cs, more);
    await repair(w, img, { wait: 20 });
    assert.deepEqual([img.src, img.set, img.attrs], ["http://c/wide.png", {}, { srcset: "a 2x", sizes: "1px" }], `випадок ${n}`);
  }
});

test("картинки всередині цілі — теж; одна зламана не губить решту", async () => {
  const w = world();
  const bad = photo(w, { objectFit: "cover" }, { decode: () => Promise.reject(new Error("broken")), complete: false });
  const good = photo(w, { objectFit: "cover" });
  await repair(w, w.node("DIV", box(), { children: [bad, good] }));
  assert.equal(bad.src, "http://c/wide.png");
  assert.match(good.src, /^data:/);
});

test("без вікна клона нічого не робиться", async () => {
  await repairClone({}, { getElementsByTagName: () => [] }, {});
});

const dot = (more = {}) => ({ maskImage: 'url("http://c/i.svg")', maskSize: "contain", maskPosition: "50% 50%", maskRepeat: "no-repeat", maskOrigin: "border-box", maskClip: "border-box",
  maskMode: "match-source", backgroundColor: "rgb(220, 0, 0)", backgroundImage: "none", boxShadow: "none", ...more });
const icon = (w, cs, more) => w.node("SPAN", box(dot(cs)), { offsetWidth: 40, offsetHeight: 20, ...more });

test("маска-значок: яку вміємо перемалювати", () => {
  const w = world();
  const ask = (cs, more) => { const el = icon(w, cs, more); return maskIcon(el, el.cs, "http://c/p/", "http://c"); };
  assert.equal(ask({}), "http://c/i.svg");
  assert.equal(ask({ maskImage: 'url("data:image/svg+xml,%3Csvg%3E")' }), "data:image/svg+xml,%3Csvg%3E");
  assert.equal(ask({ maskImage: undefined, webkitMaskImage: 'url("../i.svg")' }), "http://c/i.svg");
  assert.equal(ask({ maskRepeat: "repeat", maskSize: "100% 100%" }), "http://c/i.svg", "на весь бокс — повтор нічого не міняє");
  for (const cs of [{ maskImage: "none" }, { maskImage: "linear-gradient(black, transparent)" }, { maskImage: 'url("http://c/a.svg"), url("http://c/b.svg")' },
    { maskImage: 'url("http://cdn/i.svg")' }, { maskImage: 'url("#m")' }, { maskRepeat: "repeat" }, { maskMode: "luminance" }, { backgroundImage: "linear-gradient(red, blue)" },
    { borderTopWidth: "1px" }, { boxShadow: "rgb(0, 0, 0) 0px 0px 2px 0px" }, { maskOrigin: "content-box", paddingLeft: "4px" }, { maskClip: "text" }]) {
    assert.equal(ask(cs), null, JSON.stringify(cs));
  }
  assert.equal(ask({}, { children: [w.node("B", box())] }), null, "з вмістом");
  assert.equal(ask({}, { textContent: " Docs " }), null, "з текстом");
  assert.equal(maskIcon(w.node("IMG", box(dot())), box(dot()), "http://c/p/", "http://c"), null);
});

test("значок: колір тла крізь маску, з її розміром і позицією; у клоні лишається картинка тла без маски", async () => {
  for (const [cs, want] of [
    [{}, [10, 0, 20, 20]],
    [{ maskSize: "cover" }, [0, -10, 40, 40]],
    [{ maskSize: "auto" }, [-4, -14, 48, 48]],
    [{ maskSize: "10px" }, [15, 5, 10, 10]],
    [{ maskSize: "50% 100%", maskPosition: "0% 0%" }, [0, 0, 20, 20]],
    [{ maskSize: "auto 10px", maskPosition: "calc(100% - 2px) 100%" }, [28, 10, 10, 10]],
  ]) {
    const w = world(), el = icon(w, cs);
    await repair(w, el);
    const c = w.canvases[0];
    assert.deepEqual(drawn(c), want, JSON.stringify(cs));
    assert.deepEqual(c.calls.slice(c.calls.findIndex((x) => x[0] === "drawImage") + 1), [["globalCompositeOperation=", "source-in"], ["fillStyle=", "rgb(220, 0, 0)"], ["fillRect", 0, 0, 40, 20]]);
    assert.deepEqual([c.width, c.height], [80, 40]);
    assert.match(el.set["background-image"], /^url\("data:image\/png/);
    assert.deepEqual([el.set["background-color"], el.set["background-size"], el.set["background-repeat"], el.set["background-position"], el.set["background-origin"], el.set["mask-image"], el.set["-webkit-mask-image"]],
      ["transparent", "100% 100%", "no-repeat", "0 0", "border-box", "none", "none"]);
  }
});

test("значок: незнаний розмір, картинка не завантажилась, отруєне полотно — клон як був", async () => {
  for (const [n, [cs, opts]] of [[{ maskSize: "3em" }, {}], [{}, { taint: true }], [{}, { probeFails: true }], [{ maskPosition: "3em 0%" }, {}]].entries()) {
    const w = world(opts), el = icon(w, cs);
    await repair(w, el);
    assert.deepEqual(el.set, {}, `випадок ${n}`);
  }
  const w = world(), el = icon(w, {});
  w.doc.defaultView.Image = class { decode() { return Promise.reject(new Error("404")); } };
  await repair(w, el);
  assert.deepEqual(el.set, {});
});

test("тіньове дерево: вузол відповідає за свого господаря — без `instanceof` чужого вікна", () => {
  const node = (tag, ...children) => {
    const n = { tagName: tag, children, parentElement: null, root: null, getAttribute: () => null, namespaceURI: "",
      contains: (o) => o === n || n.children.some((c) => c.contains(o)), getElementsByTagName: () => n.children.flatMap((c) => [c, ...c.getElementsByTagName()]),
      closest: () => null, hasAttribute: () => false, getRootNode: () => n.root || { nodeType: 9 } };
    for (const c of children) c.parentElement = n;
    return n;
  };
  const shadow = (host, ...kids) => { for (const k of kids) { k.root = { nodeType: 11, host }; k.children.forEach((c) => { c.root = k.root; }); } return kids; };
  const card = node("X-CARD"), other = node("X-CARD"), target = node("DIV", card);
  target.ownerDocument = { getElementById: () => null };
  node("BODY", target, other);
  const [inner, style] = shadow(card, node("DIV", node("BUTTON")), node("STYLE"));
  const [deep] = shadow(inner.children[0], node("SPAN"));
  const [far] = shadow(other, node("DIV"));
  const ignore = shotScope(target);
  assert.deepEqual([inner, inner.children[0], style, deep].map(ignore), [false, false, false, false], "усе тіньове дерево картки в цілі");
  assert.equal(ignore(far), true, "тіньове дерево поза ціллю — як і її господар");
  for (const mark of ["data-comment-layer", "data-canvas-inspector", "data-deai-marks"]) {
    const ui = node("DIV");
    ui.getAttribute = (n) => (n === mark ? "" : null);
    ui.hasAttribute = (n) => n === mark;
    const page = node("BODY", ui), [panel] = shadow(ui, node("DIV"));
    page.ownerDocument = { getElementById: () => null };
    card.hasAttribute = () => false;
    assert.equal(shotScope(page)(panel), true, mark + ": наші тіньові дерева в знімок сторінки не йдуть");
  }
});
