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
  class Image { decode() { return probeFails && String(this.src).startsWith("data:image/") ? Promise.reject(new Error("csp")) : Promise.resolve(); } constructor() { this.naturalWidth = 48; this.naturalHeight = 48; this.complete = true; } }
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
  const order = c.calls.map((x) => x[0]).filter((x) => ["scale", "clip", "drawImage"].includes(x));
  assert.deepEqual(order, ["scale", "clip", "drawImage"]);
  assert.deepEqual(c.calls.find((x) => x[0] === "scale"), ["scale", 2, 2], "полотно в CSS-пікселях, щільність знімка");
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
  const loose = node("A");
  loose.root = { nodeType: 1, host: "example.com" };     // відчеплене посилання: корінь — воно саме, а `host` — частина адреси
  assert.equal(ignore(loose), true);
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

/* Те, що знайшли мутаційні рядки: кожне правило, яке можна було прибрати непомітно. */
const ellipses = (c) => c.calls.filter((x) => x[0] === "ellipse").map((x) => x.slice(3, 5));

test("радіуси, більші за бік, стискаються разом — як у CSS", async () => {
  const w = world(), all = "200px";
  await repair(w, photo(w, { objectFit: "cover", borderTopLeftRadius: all, borderTopRightRadius: all, borderBottomRightRadius: all, borderBottomLeftRadius: all }));
  assert.deepEqual(ellipses(w.canvases[0]), [[50, 50], [50, 50], [50, 50], [50, 50]]);
});

test("scale-down малої картинки — її власний розмір; відсоток замість пікселів і порожній вміст — не чіпаємо", async () => {
  const small = world();
  await repair(small, photo(small, { objectFit: "scale-down" }, { naturalWidth: 50, naturalHeight: 20 }));
  assert.deepEqual(drawn(small.canvases[0]), [75, 40, 50, 20]);
  for (const cs of [{ width: "50%" }, { height: "50%" }, { boxSizing: "border-box", width: "10px", paddingLeft: "6px", paddingRight: "6px" }, { objectPosition: "3em 50%" }]) {
    const w = world(), img = photo(w, { objectFit: "cover", ...cs });
    await repair(w, img);
    assert.deepEqual([img.set, w.canvases.length], [{}, 0], JSON.stringify(cs));
  }
});

test("src стає новим, поки srcset ще стоїть; з <picture> ідуть лише <source>", async () => {
  const w = world(), removed = [];
  const img = photo(w, { objectFit: "cover" });
  const at = [];
  let src = img.src;
  Object.defineProperty(img, "src", { get: () => src, set: (v) => { at.push({ ...img.attrs }); src = v; } });
  const kid = (tagName) => ({ tagName, remove: () => removed.push(tagName) });
  img.parentElement = { tagName: "PICTURE", children: [kid("SOURCE"), kid("SCRIPT"), img] };
  await repair(w, img);
  assert.deepEqual([at, removed], [[{ srcset: "a 2x", sizes: "1px" }], ["SOURCE"]]);
});

const web = { maskImage: undefined, maskRepeat: undefined, maskSize: undefined, maskPosition: undefined, webkitMaskImage: 'url("http://c/i.svg")' };

test("значок лише з -webkit- властивостями: повтор, розмір і позиція читаються звідти", async () => {
  for (const [more, want] of [[{ webkitMaskRepeat: "no-repeat", webkitMaskSize: "10px 10px", webkitMaskPosition: "0% 100%" }, [0, 10, 10, 10]],
    [{ webkitMaskRepeat: "repeat", webkitMaskSize: "100% 100%", webkitMaskPosition: "50% 50%" }, [0, 0, 40, 20]]]) {
    const w = world(), el = icon(w, { ...web, ...more });
    await repair(w, el);
    assert.deepEqual(drawn(w.canvases[0]), want, JSON.stringify(more));
  }
});

test("розмір маски: одне значення — друге auto, за пропорцією картинки", async () => {
  for (const [maskSize, want] of [["10px", [15, 7.5, 10, 5]], ["auto 10px", [10, 5, 20, 10]], ["20px auto", [10, 5, 20, 10]]]) {
    const w = world();
    w.doc.defaultView.Image = class { constructor() { Object.assign(this, { complete: true, naturalWidth: 48, naturalHeight: 24 }); } decode() { return Promise.resolve(); } };
    await repair(w, icon(w, { maskSize }));
    assert.deepEqual(drawn(w.canvases[0]), want, maskSize);
  }
});

test("маску своєї адреси беруть у режимі CORS, data: — без нього", async () => {
  for (const [url, mode] of [["http://c/i.svg", "anonymous"], ["data:image/svg+xml,x", undefined]]) {
    const w = world(), made = [];
    const Real = w.doc.defaultView.Image;
    w.doc.defaultView.Image = class extends Real { constructor() { super(); made.push(this); } };
    await repair(w, icon(w, { maskImage: `url("${url}")` }));
    assert.equal(made.find((i) => i.src === url).crossOrigin, mode, url);
  }
});

test("маска, що не довантажилась за строк, елемент без розміру, незнаний розмір чи позиція — ні полотна, ні змін", async () => {
  const slow = world();
  slow.doc.defaultView.Image = class { constructor() { Object.assign(this, { complete: false, naturalWidth: 48, naturalHeight: 48 }); }
    decode() { return String(this.src).startsWith("data:") ? Promise.resolve() : new Promise(() => {}); } };
  const el = icon(slow, {});
  await repair(slow, el, { wait: 20 });
  assert.deepEqual([el.set, slow.canvases.length], [{}, 0]);
  for (const [cs, more] of [[{}, { offsetWidth: 0 }], [{}, { offsetHeight: 0 }], [{ maskSize: "3em" }, {}], [{ maskPosition: "3em 0%" }, {}]]) {
    const w = world(), node = icon(w, cs, more);
    await repair(w, node);
    assert.deepEqual([node.set, w.canvases.length], [{}, 0], JSON.stringify([cs, more]));
  }
});

test("збій на одному елементі не відпускає знімок, поки решта ще ремонтується", async () => {
  const w = world();
  const bad = photo(w, { objectFit: "cover" }, { decode: () => { throw new Error("boom"); } });   // ремонт цього елемента кидає
  const good = photo(w, { objectFit: "cover" }, { complete: false, decode: () => new Promise((ok) => setTimeout(ok, 15)) });
  await repair(w, w.node("DIV", box(), { children: [bad, good] }));
  assert.match(good.src, /^data:/);
});

/* Ремонт не сміє спиняти сторінку: по одній картинці, зі спільним строком і з ходом для сторінки між ними. */
const two = (w, more = [{}, {}]) => more.map((m) => photo(w, { objectFit: "cover" }, { ...m }));
const fixed = (imgs) => imgs.map((i) => i.src.startsWith("data:"));

test("по одній: між картинками сторінка дістає хід, за замовчуванням — новою задачею", async () => {
  const w = world(), log = [];
  const imgs = two(w);
  const make = w.doc.createElement;
  w.doc.createElement = () => { log.push("draw"); return make(); };
  await repair(w, w.node("DIV", box(), { children: imgs }), { turn: async () => { log.push("turn"); } });
  assert.deepEqual(log, ["draw", "turn", "draw", "turn"]);
  const Real = globalThis.MessageChannel;
  let tasks = 0;
  globalThis.MessageChannel = class extends Real { constructor() { super(); tasks += 1; } };
  try {
    const again = world();
    await repair(again, again.node("DIV", box(), { children: two(again) }));
  } finally { globalThis.MessageChannel = Real; }
  assert.equal(tasks, 2);
});

test("строк вийшов — решта лишається, як її малює бібліотека; ще не завантажена не забирає строк у готових", async () => {
  const w = world(), imgs = two(w);
  await repair(w, w.node("DIV", box(), { children: imgs }), { wait: 20, turn: () => new Promise((ok) => setTimeout(ok, 30)) });
  assert.deepEqual(fixed(imgs), [true, false]);
  const s = world(), late = two(s, [{ complete: false, decode: () => new Promise(() => {}) }, {}]);
  await repair(s, s.node("DIV", box(), { children: late }), { wait: 20 });
  assert.deepEqual(fixed(late), [false, true]);
});

test("лише те, що в знімку: поза боксом цілі (чи заданою ділянкою) картинку не чіпаємо", async () => {
  const at = (left, top) => ({ getBoundingClientRect: () => ({ left, top, width: 200, height: 100 }) });
  for (const [opts, want] of [[{}, [true, false, false, false, false]], [{ area: { left: 0, top: 5000, width: 200, height: 100 } }, [false, false, false, false, true]]]) {
    const w = world(), imgs = two(w, [at(0, 0), at(200, 0), at(0, -100), at(-200, 0), at(0, 5000)]);
    await repair(w, w.node("DIV", box(), { children: imgs, ...at(0, 0) }), opts);
    assert.deepEqual(fixed(imgs), want, JSON.stringify(opts));
  }
});

test("останній `decode()` чекає не довше за той самий строк", async () => {
  const w = world(), img = photo(w, { objectFit: "cover" }, { decode: () => (img.src.startsWith("data:") ? new Promise(() => {}) : Promise.resolve()) });
  await repair(w, img, { wait: 20 });
  assert.match(img.src, /^data:/);
});

test("сторінка забороняє data: — питаємо раз на знімок і нічого не малюємо", async () => {
  const w = world({ probeFails: true }), asked = [];
  const Real = w.doc.defaultView.Image;
  w.doc.defaultView.Image = class extends Real { decode() { asked.push(String(this.src).slice(0, 10)); return super.decode(); } };
  const imgs = two(w);
  await repair(w, w.node("DIV", box(), { children: imgs }));
  assert.deepEqual([asked, w.canvases.length, fixed(imgs)], [["data:image"], 0, [false, false]]);
  const none = world(), probes = [];
  none.doc.defaultView.Image = class { constructor() { probes.push(1); } };
  await repair(none, none.node("DIV", box()));
  assert.equal(probes.length, 0, "нема чого ремонтувати — нема й питання");
});

test("кодування — поза головним потоком (`toBlob`); отруєне полотно чи мовчазний `toBlob` — картинка лишається", async () => {
  const Real = globalThis.FileReader;
  globalThis.FileReader = class { readAsDataURL(blob) { queueMicrotask(() => { this.result = blob.url; this.onload(); }); } };
  try {
    for (const [toBlob, want] of [[(done) => queueMicrotask(() => done({ url: "data:image/png;base64,QkxPQg==" })), "data:image/png;base64,QkxPQg=="],
      [() => { throw new Error("SecurityError"); }, "http://c/wide.png"], [() => {}, "http://c/wide.png"], [(done) => done(null), "http://c/wide.png"]]) {
      const w = world(), img = photo(w, { objectFit: "cover" });
      const make = w.doc.createElement;
      w.doc.createElement = () => Object.assign(make(), { toBlob, toDataURL: () => { throw new Error("синхронне кодування"); } });
      await repair(w, img, { wait: 20 });
      assert.equal(img.src, want);
    }
  } finally { globalThis.FileReader = Real; }
});

test("елемент, стиль якого не читається, не зупиняє ремонт решти", async () => {
  const w = world(), bad = w.node("SPAN", null), good = photo(w, { objectFit: "cover" });
  const read = w.doc.defaultView.getComputedStyle;
  w.doc.defaultView.getComputedStyle = (n) => { if (n === bad) throw new Error("boom"); return read(n); };
  await repair(w, w.node("DIV", box(), { children: [bad, good] }));
  assert.match(good.src, /^data:/);
});
