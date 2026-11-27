/**
 * Полотно режиму «Флоу» (DOM): каркас, камера, жести, зміна розміру.
 * Вузли, стрілки, анатомія — наступні задачі (8b…11) на цьому ж каркасі; тут лише те, без чого
 * вони не стоять: шари, камера з морфом «схема ↔ кадри», колесо й перетягування тла.
 *
 * Модуль не знає ні про `app.js`, ні про мережу: усе зовнішнє приходить у `deps` (контракт — у плані,
 * T8a), тож той самий код живе і в оболонці, і в окремій фікстурі живих тестів.
 */
import { t as tDefault } from "./i18n.js";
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
    return { flow, width, d, cells, L };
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
     Тимчасові прямокутники з підписом: каркас лише показує, де стоїть кожен вузол на поточному t, щоб було
     що тягати камерою. Справжні вузли (кадри, ромби, пігулки) — T8b. Текст — `textContent`, ніколи HTML. */
  function placeNodes() {
    if (!ctx) return;
    for (const el of world.children) {
      const b = boxAt(el.dataset.node, curT);
      if (!b) continue;
      el.style.left = `${b.x}px`; el.style.top = `${b.y}px`;
      el.style.width = `${b.w}px`; el.style.height = `${b.h}px`;
    }
  }

  function buildNodes() {
    world.replaceChildren();
    if (!ctx) return;
    for (const n of ctx.flow.nodes) {
      const el = document.createElement("div");
      el.className = `fv-node fv-${n.kind}`;
      el.dataset.node = n.id;
      const head = document.createElement("div");
      head.className = "fv-head";
      head.textContent = n.label ?? n.id;
      el.append(head);
      world.append(el);
    }
    placeNodes();
    reapply();
  }

  /* Вибір, ховер і пульс живуть у модулі й накладаються після кожної перебудови вузлів. */
  function reapply() {
    paintSel(); paintHov();
    const left = pulseEnd - performance.now();
    const el = pulseId && world.querySelector(`.fv-node[data-node="${CSS.escape(pulseId)}"]`);
    if (el && left > 0) {
      el.classList.add("pulse");
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => el.classList.remove("pulse"), left);
    }
  }

  /* ── камера ── */
  function setWorld() {
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
    world.style.setProperty("--k", String(1 / cam.s));
    world.style.setProperty("--t", String(Math.max(curT, 0)));
    world.style.setProperty("--fw", `${FW()}px`);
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
