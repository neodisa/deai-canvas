/**
 * Полотно режиму «Флоу» (DOM): каркас, камера, жести, зміна розміру.
 * Вузли, стрілки, анатомія — наступні задачі (8b…11) на цьому ж каркасі; тут лише те, без чого
 * вони не стоять: шари, камера з морфом «схема ↔ кадри», колесо й перетягування тла.
 *
 * Модуль не знає ні про `app.js`, ні про мережу: усе зовнішнє приходить у `deps` (контракт — у плані,
 * T8a), тож той самий код живе і в оболонці, і в окремій фікстурі живих тестів.
 */
import { t as tDefault } from "./i18n.js";
import { stateQuery } from "./flow-model.js";
import { dims, fitBest, fitTarget, gridLayout, lerpBox, placeCells, zoomT } from "./flow-layout.js";

const MIN_S = 0.03, MAX_S = 1.6;            // межі масштабу камери
const WHEEL_K = 0.005, PINCH_K = 0.012;     // фактор зуму: ⌘ + колесо / щипок трекпада (ctrl без ⌘)
const FLY_MS = 520;
const PULSE_MS = 1200;
const OPTS_KEY = "flow-view-opts";
const UI = ".fv-mini,.fv-zoom,.fv-legend";   // поверхні, що самі ловлять указівник: тло під ними не тягнемо

/* Типові налаштування виду. Порожні: перші (шари анатомії тощо) зʼявляються з T10a. */
const DEFAULTS = {};

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2);
const finite = (n) => Number.isFinite(n);

/**
 * Опис параметрів і повернення — у плані (Task 8a). Коротко: `root` — порожній контейнер, який полотно
 * займає цілком; `deps` — залежності (i18n, кадри, геометрія, збереження); повертає API полотна.
 * Спершу `show()`: `select`/`hover`/`focus` до першого `show()` губляться свідомо — вузлів ще немає, а вибір
 * іншого флоу (scope) скидається.
 */
export function createFlowView(root, deps) {
  /* `deps.*` читаємо В МОМЕНТ виклику, а не деструктуруємо при створенні: `setDeps` фікстури (і оболонка, що
     підміняє колбеки) мусять діяти без перестворення полотна. */
  const tr = (...a) => (deps.t ?? tDefault)(...a);
  const storage = { get: (k) => deps.storage?.get(k) ?? null, set: (k, v) => deps.storage?.set(k, v) };

  /* ── шари: ставимо ОДИН раз, show() лише перебудовує вузли ── */
  root.classList.add("fv-root");
  const stage = document.createElement("div");
  stage.className = "fv-stage";
  const edgesUnder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edgesUnder.setAttribute("class", "fv-edges fv-edges-under");
  const world = document.createElement("div");
  world.className = "fv-world";
  const edges = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edges.setAttribute("class", "fv-edges");
  const labels = document.createElement("div");
  labels.className = "fv-labels";
  const ports = document.createElement("div");
  ports.className = "fv-ports";                 // етап А: порожній (порти — етап Б)
  const mini = document.createElement("div");
  mini.className = "fv-mini";                   // малюється в T11
  const zoomBox = document.createElement("div");
  zoomBox.className = "fv-zoom";
  const zoomBtn = document.createElement("button");
  zoomBtn.type = "button";
  zoomBtn.className = "fv-zoom-pct";
  zoomBtn.title = tr("fvFit");
  zoomBox.append(zoomBtn);
  const legend = document.createElement("div");
  legend.className = "fv-legend";               // наповнюється в T9/T10a
  stage.append(edgesUnder, world, edges, labels, ports, mini, zoomBox, legend);
  root.replaceChildren(stage);

  /* ── стан ── */
  let cam = { x: 0, y: 0, s: 1 };
  let W = 0, H = 0;                 // розмір root, з яким камеру застосовано востаннє
  let ctx = null;                   // {flow, width, d, cells, L} — після show()
  let scope = null, needFit = false;
  let curT = -1;                    // t морфу, під який стоять вузли (−1 — ще не ставили)
  let flowing = false;              // триває політ камери: компенсацію якоря вимкнено
  let anim = 0, pulseTimer = 0;
  let selId = null, hovId = null, pulseId = null, pulseEnd = 0;   // стан виду переживає show(): вузли перебудовуються
  let opts = { ...DEFAULTS };
  let dead = false;
  try { Object.assign(opts, JSON.parse(storage.get(OPTS_KEY) ?? "null") ?? {}); } catch { /* зіпсоване — типові */ }

  const FW = () => ctx?.d.W ?? 1280;

  /* ── розкладка ── */
  function layout(parsed, flowId, width) {
    const flow = parsed?.flows?.find((f) => f.id === flowId);
    if (!flow) return null;
    const d = dims(width);
    const cells = placeCells(flow);
    /* Висота ряду в кадрах: `FOLD` — кадр першого екрана. Анатомія й стани (T10a) і довга сторінка (T10b)
       додадуть своє через `nearH`; поки що кадр без знімка й кадр зі знімком однакові. */
    const L = gridLayout(flow, cells, d, () => d.FOLD);
    return { flow, parsed, width, d, cells, L };
  }

  const boxAt = (id, tt) => {
    const a = ctx?.L.at.get(id);
    /* `t` затиснуто: між `show()` і першим `apply()` він ще −1, і `lerpBox` екстраполював би кадр за схему. */
    return a ? lerpBox(a.sm, a.sc, Math.min(1, Math.max(0, tt))) : null;
  };

  /** Межі вмісту у схемі (0) і в кадрах (1), із полями: довкола вузлів лишається повітря. */
  function boundsAt(tt) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (ctx) for (const n of ctx.flow.nodes) {
      const b = boxAt(n.id, tt);
      if (!b) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    }
    if (x0 === Infinity) return { x: 0, y: 0, w: 1000, h: 800 };
    return { x: x0 - 260, y: y0 - 300, w: x1 - x0 + 520, h: y1 - y0 + 540 };
  }

  /* ── вузли ──
     `show()` іде на КОЖЕН `render()` оболонки, тож вузли не перебудовуються, а ДИФАЮТЬСЯ за `data-node`:
     елемент (разом із `<img>`) живе, доки живе вузол, і чіпається лише те, що справді змінилось. Інакше
     кожна подія оболонки скидала б декодування кадрів — мигання. Текст усюди `textContent`, ніколи HTML. */
  const nodeEls = new Map();

  const mk = (tag, cls, ...kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.append(...kids);
    return el;
  };
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const part = (el, sel) => el.querySelector(`:scope > ${sel}`);

  /** Кадр: `<img>`, коли знімок є, інакше чесне «кадру ще немає» (причину збою, якщо є, — теж). Зйомку
   *  запускає оболонка, полотно лише показує стан. */
  function paintFrame(frame, key) {
    frame.dataset.key = key;
    /* Адресу, яку браузер не зміг завантажити (файл знімка видалено), більше не пробуємо, поки URL той самий:
       інакше значок «биття» у кадрі, а повтор у циклі `show()`. Новий URL (перезйомка) — пробуємо знову. */
    const raw = deps.shotSrc?.(key) ?? null;
    const src = raw && raw !== frame.dataset.bad ? raw : null;
    let img = part(frame, "img.fv-img"), no = part(frame, ".fv-noshot");
    if (src) {
      no?.remove();
      if (!img) {
        img = mk("img", "fv-img");
        img.alt = ""; img.draggable = false; img.decoding = "async";
        img.addEventListener("error", () => {
          if (dead || img.parentNode !== frame) return;
          frame.dataset.bad = img.getAttribute("src") ?? "";
          paintFrame(frame, frame.dataset.key);
        });
        frame.prepend(img);
      }
      if (img.getAttribute("src") !== src) img.src = src;
      return;
    }
    img?.remove();
    if (!no) { no = mk("div", "fv-noshot", mk("div", "fv-ns-t"), mk("div", "fv-ns-p")); frame.prepend(no); }
    setText(part(no, ".fv-ns-t"), tr("fvNoShot"));
    const pr = deps.shotInfo?.(key)?.problem;
    setText(part(no, ".fv-ns-p"), pr ? (typeof pr === "string" ? pr : String(pr.message ?? pr)) : "");
  }

  /** Підпис над кадром: назва + бейдж «застаріло», якщо знімок старіший за вміст. */
  function paintHead(head, label, key) {
    setText(part(head, ".fv-t"), label);
    const stale = !!deps.shotInfo?.(key)?.stale;
    let bdg = part(head, ".fv-bdg");
    if (stale) {
      if (!bdg) { bdg = mk("span", "fv-bdg"); head.append(bdg); }
      setText(bdg, tr("fvStale"));
    } else bdg?.remove();
  }

  const stateText = (st) => {
    const q = st ? stateQuery(st) : "";
    return q ? q.slice(1) : "";
  };

  function makeScreen(el) {
    el.append(
      mk("div", "fv-head", mk("span", "fv-t")),
      mk("div", "fv-frame"),
      mk("div", "fv-sc",
        mk("div", "fv-sc-bar", mk("i"), mk("i"), mk("i")),
        mk("div", "fv-sc-body", mk("div", "fv-sc-t"), mk("div", "fv-sc-s"), mk("div", "fv-sc-n"))),
      /* Під кадром: анатомія (T10a) і стани. Обгортка, а не два абсолютні блоки, — вони йдуть один за одним. */
      mk("div", "fv-below", mk("div", "fv-els"), mk("div", "fv-sts")));
  }

  function paintScreen(el, n) {
    const label = n.label ?? n.id;
    paintHead(part(el, ".fv-head"), label, n.key);
    paintFrame(part(el, ".fv-frame"), n.key);
    const body = part(el, ".fv-sc > .fv-sc-body");
    setText(part(body, ".fv-sc-t"), label);
    setText(part(body, ".fv-sc-s"), stateText(n.state));
    setText(part(body, ".fv-sc-n"), n.states.length ? tr("fvMoreStates", n.states.length) : "");
    /* Стани — рядок кадрів під екраном, дифом за `data-ref`: вузлами сітки вони не стають. */
    const box = part(el, ".fv-below > .fv-sts");
    const have = new Map([...box.children].map((c) => [c.dataset.ref, c]));
    const want = new Set();
    for (const st of n.states) {
      const ref = `${n.id}#${st.id}`;
      want.add(ref);
      let se = have.get(ref);
      if (!se) {
        se = mk("div", "fv-state", mk("div", "fv-head", mk("span", "fv-t")), mk("div", "fv-frame"));
        se.dataset.ref = ref;
        box.append(se);
      }
      paintHead(part(se, ".fv-head"), st.label ?? st.id, st.key);
      paintFrame(part(se, ".fv-frame"), st.key);
    }
    for (const [ref, se] of have) if (!want.has(ref)) se.remove();
    /* Порядок із файла: переставляємо лише коли він справді інший — `append` не перезавантажує `<img>`, але й
       зайвого руху DOM на кожен `show()` не треба. */
    const order = n.states.map((st) => `${n.id}#${st.id}`);
    if ([...box.children].some((c, i) => c.dataset.ref !== order[i]))
      for (const ref of order) box.append(part(box, `.fv-state[data-ref="${CSS.escape(ref)}"]`));
  }

  /* Ромб: підпис і всередині (кадри), і під ромбом (схема) — що видно, вирішує `--t`. */
  const makeDecision = (el) => el.append(mk("div", "fv-dec"), mk("div", "fv-dq-in"), mk("div", "fv-dq-out"));
  function paintDecision(el, n) {
    setText(part(el, ".fv-dq-in"), n.label);
    setText(part(el, ".fv-dq-out"), n.label);
  }

  const makeTerm = (el) => el.append(mk("div", "fv-term"));
  const paintTerm = (el, n) => setText(part(el, ".fv-term"), n.label);

  /* Вкладений флоу: назва — `label` вузла, інакше назва флоу від викликача; кроки — значки екранів і ромбів. */
  const makeSub = (el) => el.append(
    mk("div", "fv-sub-card", mk("div", "fv-sub-k"), mk("div", "fv-sub-t"), mk("div", "fv-sub-steps"), mk("div", "fv-sub-m")),
    mk("div", "fv-sub-sc"), mk("div", "fv-sub-out"));
  function paintSub(el, n) {
    const title = n.label || deps.flowTitle?.(n.flow) || n.flow;
    const card = part(el, ".fv-sub-card");
    setText(part(card, ".fv-sub-k"), tr("fvFlowK"));
    setText(part(card, ".fv-sub-t"), title);
    setText(part(el, ".fv-sub-sc"), title);
    const kids = (ctx.parsed?.flows?.find((f) => f.id === n.flow)?.nodes ?? []).filter((k) => k.kind === "screen" || k.kind === "decision");
    const scr = kids.filter((k) => k.kind === "screen").length;
    setText(part(card, ".fv-sub-m"), scr ? tr("fvSubScreens", scr) : tr("fvSubEmpty"));
    setText(part(el, ".fv-sub-out"), tr("fvSubOut", scr));
    const steps = part(card, ".fv-sub-steps");
    const sig = kids.map((k) => (k.kind === "decision" ? "d" : "s")).join("");
    if (steps.dataset.sig !== sig) {
      steps.dataset.sig = sig;
      steps.replaceChildren(...kids.flatMap((k, i) => [...(i ? [mk("b")] : []), mk("i", k.kind === "decision" ? "d" : "")]));
    }
  }

  const KINDS = {
    screen: { make: makeScreen, paint: paintScreen },
    decision: { make: makeDecision, paint: paintDecision },
    start: { make: makeTerm, paint: paintTerm },
    end: { make: makeTerm, paint: paintTerm },
    sub: { make: makeSub, paint: paintSub },
  };

  function placeNodes() {
    if (!ctx) return;
    for (const [id, el] of nodeEls) {
      const b = boxAt(id, curT);
      if (!b) continue;
      el.style.left = `${b.x}px`; el.style.top = `${b.y}px`;
      el.style.width = `${b.w}px`; el.style.height = `${b.h}px`;
    }
  }

  function buildNodes() {
    const keep = new Set();
    if (ctx) for (const n of ctx.flow.nodes) {
      const k = KINDS[n.kind];
      if (!k) continue;
      keep.add(n.id);
      let el = nodeEls.get(n.id);
      if (el && el.dataset.kind !== n.kind) { el.remove(); el = null; }     // той самий id, інший вигляд — перебудувати
      if (!el) {
        el = mk("div", `fv-node fv-${n.kind}`);
        el.dataset.node = n.id; el.dataset.kind = n.kind;
        k.make(el);
        nodeEls.set(n.id, el);
        world.append(el);
      }
      k.paint(el, n);
    }
    for (const [id, el] of nodeEls) if (!keep.has(id)) { el.remove(); nodeEls.delete(id); }
    placeNodes();
    reapply();
  }

  /* Вибір, ховер і пульс живуть у модулі й накладаються після кожної зміни вузлів. Пульс знімаємо з усіх,
     крім свого вузла, поки він ще триває: елементи переживають `show()`, а з ними й клас. */
  function reapply() {
    paintSel(); paintHov();
    clearTimeout(pulseTimer);
    const left = pulseEnd - performance.now();
    const el = pulseId ? nodeEls.get(pulseId) : null;
    for (const p of world.querySelectorAll(".pulse")) if (p !== el || left <= 0) p.classList.remove("pulse");
    if (el && left > 0) {
      el.classList.add("pulse");
      pulseTimer = setTimeout(() => el.classList.remove("pulse"), left);
    }
  }

  /* ── камера ── */
  function setWorld() {
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
    world.style.setProperty("--k", String(1 / cam.s));
    world.style.setProperty("--t", String(Math.max(curT, 0)));
    world.style.setProperty("--fw", `${FW()}px`);
    world.style.setProperty("--fh", `${ctx?.d.FOLD ?? 800}px`);
    world.style.setProperty("--f", String(ctx?.d.F ?? 1));
    stage.classList.toggle("micro", FW() * cam.s < 90);
    stage.style.backgroundSize = `${gridStep()}px ${gridStep()}px`;
    stage.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    zoomBtn.textContent = `${Math.round(cam.s * 100)}%`;
  }

  /* Крок сітки тла: кратний масштабу, але не густіший за 18 px — інакше далеко це суцільна пляма. */
  function gridStep() {
    let st = 100 * cam.s;
    while (st < 18) st *= 4;
    return st;
  }

  /** Застосувати камеру. Перетин порога морфу перекладає вузли; компенсація якоря тримає найближчий до
   *  `focal` вузол на місці, інакше зум «стрибав би» разом зі зміною розкладки. */
  function apply(focal) {
    if (dead) return;
    const tt = zoomT(cam.s, FW());
    if (tt !== curT) {
      let anchor = null, before = null;
      if (!flowing && ctx && curT >= 0) {
        const f = focal ?? { x: W / 2, y: H / 2 };
        const wx = (f.x - cam.x) / cam.s, wy = (f.y - cam.y) / cam.s;
        let best = Infinity;
        for (const n of ctx.flow.nodes) {
          const b = boxAt(n.id, curT);
          if (!b) continue;
          const dist = Math.hypot(b.x + b.w / 2 - wx, b.y + b.h / 2 - wy);
          if (dist < best) { best = dist; anchor = n.id; }
        }
        if (anchor) before = boxAt(anchor, curT);
      }
      curT = tt;
      placeNodes();
      if (anchor) {
        const after = boxAt(anchor, curT);
        cam.x -= (after.x - before.x) * cam.s;
        cam.y -= (after.y - before.y) * cam.s;
      }
      stage.classList.toggle("schema", tt < 0.5);
      /* Крайні положення окремо: лише там відповідний шар повністю прозорий і його можна ховати з доступу. */
      stage.classList.toggle("at-schema", tt === 0);
      stage.classList.toggle("at-frames", tt === 1);
    }
    setWorld();
  }

  function zoomAt(px, py, k) {
    const s2 = Math.max(MIN_S, Math.min(MAX_S, cam.s * k)), r = s2 / cam.s;
    cam = { x: px - (px - cam.x) * r, y: py - (py - cam.y) * r, s: s2 };
    apply({ x: px, y: py });
  }

  function cancelFly() { cancelAnimationFrame(anim); anim = 0; flowing = false; }

  /** Політ камери до цілі. Масштаб інтерполюється логарифмічно, а центр — у світових координатах:
   *  так зум «в’їжджає» у точку рівномірно, а не стрибає на кінці. `ms <= 0` — миттєво. */
  function flyTo(target, ms = FLY_MS) {
    cancelFly();
    if (!finite(target.s) || !finite(target.x) || !finite(target.y)) return;
    const c0 = [(W / 2 - cam.x) / cam.s, (H / 2 - cam.y) / cam.s], s0 = cam.s;
    const c1 = [(W / 2 - target.x) / target.s, (H / 2 - target.y) / target.s], s1 = target.s;
    const t0 = performance.now();
    flowing = true;
    const step = (now) => {
      /* Мітка кадру rAF буває РАНІШЕ за t0, а `ms = 0` — ділення на нуль. */
      const x = ms > 0 ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, k = ease(x);
      const s = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * k);
      const cx = c0[0] + (c1[0] - c0[0]) * k, cy = c0[1] + (c1[1] - c0[1]) * k;
      cam = { s, x: W / 2 - cx * s, y: H / 2 - cy * s };
      /* Прапор знімаємо ПІСЛЯ останнього `apply()`: інакше фінальний кадр компенсував би якір і камера
         лягала б повз ціль (виміряно: 15 px на флоу з кількома рядами). */
      apply();
      if (x >= 1) flowing = false;
      if (x < 1 && !dead) anim = requestAnimationFrame(step);
    };
    if (ms <= 0) step(t0); else anim = requestAnimationFrame(step);
  }

  const view = () => ({ W, H });
  const canFit = () => W > 0 && H > 0;

  function fitNow(ms = 0) {
    if (!canFit()) { needFit = true; return; }
    needFit = false;
    flyTo(fitBest(boundsAt, view(), FW()), ms);
  }

  /* ── жести: усе на `root`, не на `document` ── */
  const rel = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  function onWheel(e) {
    /* ⌘/ctrl + колесо над панеллю без `preventDefault` масштабувало б сторінку браузера, а не полотно. */
    if (e.target.closest?.(".fv-legend")) { if (e.ctrlKey || e.metaKey) e.preventDefault(); return; }
    e.preventDefault();
    cancelFly();
    if (e.ctrlKey || e.metaKey) {
      const p = rel(e);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? PINCH_K : WHEEL_K)));
    } else if (e.shiftKey && !e.deltaX) {
      cam = { ...cam, x: cam.x - e.deltaY }; apply();
    } else {
      cam = { ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY }; apply();
    }
  }

  let ptr = null;
  function onDown(e) {
    if (e.button !== 0 || e.target.closest?.(UI)) return;
    /* `target` — для T9: під захопленням указівника `click` падає на `root`, тож клік по вузлу/ребру виводиться
       з `pointerup` і цього елемента. */
    ptr = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, target: e.target };
    try { root.setPointerCapture(e.pointerId); } catch { /* синтетична подія без активного вказівника */ }
  }
  function onMove(e) {
    if (!ptr) return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (!ptr.moved && Math.hypot(dx, dy) > 4) {       // менше 4 px — це клік, а не пан
      ptr.moved = true;
      stage.classList.add("panning");
      cancelFly();
    }
    if (!ptr.moved) return;
    cam = { ...cam, x: ptr.cx + dx, y: ptr.cy + dy };
    apply();
  }
  function onUp(e) {
    if (!ptr) return;
    ptr = null;
    stage.classList.remove("panning");
    try { root.releasePointerCapture(e.pointerId); } catch { /* вже відпущено */ }
  }
  const onZoomBtn = () => fitNow(FLY_MS);

  root.addEventListener("wheel", onWheel, { passive: false });
  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", onUp);
  root.addEventListener("pointercancel", onUp);
  zoomBtn.addEventListener("click", onZoomBtn);

  /* Розмір root змінюється й без нашої участі (панель, вікно): камера мусить знати новий W×H, а той, хто
     показав порожній root, дочекається першого розміру й лише тоді впишеться. */
  const ro = new ResizeObserver(() => {
    if (dead) return;
    W = root.clientWidth; H = root.clientHeight;
    if (needFit && canFit()) fitNow(0); else apply();
  });
  ro.observe(root);
  W = root.clientWidth; H = root.clientHeight;
  setWorld();

  /* ── API ── */
  function show({ parsed, flowId, width, scope: sc } = {}) {
    if (dead) return;
    ctx = layout(parsed, flowId, width ?? 1280);
    curT = -1;                       // вузли ставляться наново під t поточної камери
    W = root.clientWidth; H = root.clientHeight;
    /* Той самий `scope` — камеру лишаємо: `render()` оболонки викликається на безліч подій і щоразу
       перечитує флоу, а вписувати щоразу — відібрати в людини її зум. Інший `scope` — вписуємо. */
    if (sc !== scope) {
      scope = sc; needFit = true;
      /* Вибір, ховер і пульс належать СВОМУ флоу: на іншому той самий `id` вузла означав би зовсім інший вузол
         (`a` є в кожному флоу), і вибір «воскресав» би там, де його ніхто не робив. */
      selId = null; hovId = null; pulseId = null; pulseEnd = 0;
      clearTimeout(pulseTimer);
    }
    /* Політ скасовуємо лише коли вписуємо: `render()` оболонки йде на кожну подію, і скасований посеред шляху
       політ заморозив би камеру на проміжному масштабі. */
    if (needFit && canFit()) cancelFly();
    buildNodes();                    // ПІСЛЯ скидання вибору іншого scope: reapply накладає те, що лишилось
    zoomBtn.title = tr("fvFit");          // мова могла змінитись
    if (needFit && canFit()) fitNow(0); else apply();
  }

  const refsOf = (id) => [...root.querySelectorAll("[data-node],[data-ref]")]
    .filter((el) => el.dataset.node === id || el.dataset.ref === id);

  function paintSel() {
    for (const el of root.querySelectorAll(".sel")) el.classList.remove("sel");
    if (selId) for (const el of refsOf(selId)) el.classList.add("sel");
  }
  function paintHov() {
    for (const el of root.querySelectorAll(".hov")) el.classList.remove("hov");
    if (hovId) for (const el of refsOf(hovId)) el.classList.add("hov");
  }
  function select(sel) {
    if (dead) return; selId = sel?.type === "node" ? sel.id : null; paintSel(); }
  function hover(id) {
    if (dead) return; hovId = id || null; paintHov(); }

  function focus(id, { pulse = false } = {}) {
    if (dead) return;
    const top = String(id).split("#")[0];
    const b = boxAt(top, 1);
    clearTimeout(pulseTimer);
    pulseId = null;
    for (const el of root.querySelectorAll(".pulse")) el.classList.remove("pulse");
    if (!b || !canFit()) return;
    const pad = { x: b.x - 140, y: b.y - 170, w: b.w + 280, h: Math.min(b.h, ctx.d.FOLD) + 290 };
    flyTo(fitTarget(pad, view(), 0.55, 30));
    if (pulse) {
      const el = world.querySelector(`.fv-node[data-node="${CSS.escape(top)}"]`);
      if (el) {
        void el.offsetWidth;                       // перезапуск анімації, якщо клас уже був
        el.classList.add("pulse");
        pulseId = top; pulseEnd = performance.now() + PULSE_MS;
        pulseTimer = setTimeout(() => el.classList.remove("pulse"), PULSE_MS);
      }
    }
  }

  function setOptions(partial) {
    if (dead) return;
    opts = { ...opts, ...partial };
    try { storage.set(OPTS_KEY, JSON.stringify(opts)); } catch { /* сховище недоступне — тримаємо в памʼяті */ }
    if (ctx) { buildNodes(); apply(); }
  }

  function destroy() {
    if (dead) return;
    dead = true;
    cancelFly();
    clearTimeout(pulseTimer);
    ro.disconnect();
    root.removeEventListener("wheel", onWheel);
    root.removeEventListener("pointerdown", onDown);
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerup", onUp);
    root.removeEventListener("pointercancel", onUp);
    zoomBtn.removeEventListener("click", onZoomBtn);
    nodeEls.clear();
    root.classList.remove("fv-root");
    root.replaceChildren();
  }

  return {
    show, select, hover, focus,
    /* Для живих тестів і T9: елемент під указівником у мить натискання (клік по вузлу виводиться з нього). */
    pointerTarget: () => ptr?.target ?? null,
    camera: () => ({ x: cam.x, y: cam.y, s: cam.s, W, H }),
    fit: () => { if (!dead) fitNow(0); },
    setOptions, options: () => ({ ...opts }),
    destroy,
  };
}
