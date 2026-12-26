/**
 * Поводження розділу «Контекст» (D1): стан, запити й фокус. Розмітку дає `context-view.js`. DOM — лише через `root()`
 * (пошук частини за `data-ctx`); решта приходить ззовні, тож модуль тестується без браузера.
 *
 * Правила. «Інструкції» — власна частина AGENTS.md простору: поле не перемальовується, поки людина пише (міняються лише інші
 * частини). Набране не губиться: незбережене лежить у `storage` під простором, а зміна файла ззовні (git, редактор, друге
 * вікно) не затирається мовчки. Відповідь, що спізнилась (інший простір, новіший запит чи наш запис), не малюється поверх.
 *
 * Основа чернетки (`base`) — відбиток тексту, НА ЯКОМУ її набрано. Міняють її лише вибір людини («Взяти з файла», «Залишити
 * моє»), вдалий запис і поле без незбереженого (бере файл як є). Прочитане з диска саме основу не посуває — інакше чернетка
 * після перезавантаження записалась би поверх чужої зміни без вибору.
 * Поповер «Додати скіл», поки відкритий, перемальовує лише свої рядки й список за ним.
 */
import { PARTS, alertLines, canTick, ctxBroken, held, ownerRow, pickRows, saidText, statusClass, statusWordHTML, sumText } from "./context-view.js";
import { searchKey } from "./ds-menu.js";
import { graftAround } from "./dom-graft.js";

export const SAVE_DELAY = 600;
const DRAFT = "deai.ctxDraft.";

export function createContext({ api, post, root, spaceId, shown, paint, keep, focus, storage, place, openSec,
  selection = () => null, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const fresh = (space) => ({
    space, data: null, ins: null, failed: null, draft: "", synced: "", base: "", theirs: null, notesState: "", saveErr: null,
    adding: { open: false }, picker: { open: false, q: "" }, find: null, added: null, err: null, seq: 0, writes: 0, pending: new Set(), said: "",
  });
  let cur = fresh(null);
  let timer = null;
  let chain = Promise.resolve();
  let runs = 0;                                   // номер «Додати»: відповідь знає, чиє це поле
  const queue = (fn) => { chain = chain.then(fn).catch(() => {}); return chain; };

  /* Ключ чернетки спільний для вікон: прибираємо його, лише коли там те, що це вікно щойно зберегло (`synced`) чи само
     відкинуло (`dropped`). Чужу чернетку не чіпаємо.
     Відома межа: ключ один на простір. Коли в обох вікнах незбережений текст, пізніший набір лягає поверх чужої чернетки, і
     вікно, чиє збереження не вдалося, після перезавантаження її вже не знайде (на його екрані текст лишається). */
  const store = (s, dropped = s.synced) => {
    if (s !== cur && s.space === cur.space) return;   // пішли з простору й повернулись: чернетку веде вже новий стан
    try {
      if (s.draft === s.synced) {
        const kept = stored(s.space)?.text;
        if (kept === s.synced || kept === dropped) storage.removeItem(DRAFT + s.space);
      } else storage.setItem(DRAFT + s.space, JSON.stringify({ base: s.base, text: s.draft }));
    } catch { /* сховище заповнене чи вимкнене: набране лишається в полі */ }
  };
  const stored = (space) => {
    try {
      const d = JSON.parse(storage.getItem(DRAFT + space));
      return typeof d?.text === "string" && typeof d?.base === "string" ? d : null;
    } catch { return null; }
  };

  /* Перемальовує названі частини на місці; фокус усередині повертає `keep`. */
  const paintParts = (s, ...names) => {
    if (s !== cur || !shown() || !s.data) return;
    for (const name of names) {
      if (name === "status") { paintStatus(s); continue; }
      if (name === "alerts") {                    // ті самі слова не переставляємо
        const said = alertLines(s).join("\n");
        if (said === s.said) continue;
        s.said = said;
      }
      const node = root()?.querySelector(`[data-ctx="${name}"]`);
      if (!node) continue;
      keep(() => { node.outerHTML = PARTS[name](s); });
    }
  };
  const PAGE = ["head", "findbtn", "alerts", "status", "main"];
  /* Вузол `role="status"` не замінюється: зчитувач оголошує зміну лише в тому, що вже стоїть на сторінці. */
  const paintStatus = (s) => {
    const word = root()?.querySelector('[data-ctx="word"]');
    if (word) {
      const html = statusWordHTML(s);
      word.className = statusClass(s);
      if (word.ctxShown !== html) { word.innerHTML = html; word.ctxShown = html; }
    }
    paintParts(s, "acts");
  };
  const ownState = (s) => (s.ins?.readonly ?? "") + (s.ins?.path ?? "");

  /* Відповіді сервера стають станом. `ins` — власна частина AGENTS.md (`null` — читали лише контекст). */
  const apply = (s, r, ins = null) => {
    const first = s.data === null;
    const before = ctxBroken(s.data);
    const text = s.draft;
    const own = ownState(s);
    const wasReadonly = !!s.ins?.readonly;
    s.data = r;
    s.failed = null;
    const pruned = prune(s);
    if (ins) {
      s.ins = { readonly: ins.readonly, path: ins.path };
      if (first) {
        s.draft = s.synced = ins.text;
        s.base = ins.hash;
        s.notesState = ins.text ? "saved" : "";
        const d = stored(s.space);
        if (d && d.text !== ins.text) {
          s.draft = d.text;
          s.base = d.base;
          s.notesState = "";
          if (d.base !== ins.hash) { s.theirs = ins; s.notesState = "conflict"; }
          else if (!ins.readonly) later(s);
          /* лише читання: набране показуємо — його можна скопіювати */
        } else store(s);
      } else if (ins.hash !== s.base) {
        if (s.draft === s.synced) { s.draft = s.synced = ins.text; s.base = ins.hash; }
        else if (ins.text === s.draft) { s.synced = ins.text; s.base = ins.hash; s.notesState = ""; store(s); }
        else { s.theirs = ins; s.notesState = "conflict"; }
      } else if (s.notesState === "conflict" || (wasReadonly && !ins.readonly && s.draft !== s.synced)) {
        /* Файл такий, на якому набрано (вернувся до основи чи в нього знову можна писати): вибирати нема з чого. */
        s.theirs = null;
        s.synced = ins.text;
        s.notesState = s.draft === ins.text && ins.text ? "saved" : "";
        store(s);
        if (s.draft !== s.synced && !ins.readonly) later(s);
      }
    }
    if (s !== cur) return;
    const full = first || own !== ownState(s) || before !== ctxBroken(r);
    if (full && !s.picker.open) { paint(); return; }
    if (s.draft !== text) {
      const field = root()?.querySelector("#ctx-notes");
      if (field) field.value = s.draft;
    }
    paintParts(s, ...PAGE);
    if (pruned) say(s);
  };

  /* Зі знайденого йде те, що вже в контексті: ні позначки, ні місця в запиті воно не має. `true` — щось пішло. */
  function prune(s) {
    const f = s.find;
    if (f?.state !== "done") return false;
    let gone = false;
    for (const key of [...f.sel, ...Object.keys(f.refused)]) {
      if (held(s, key)) { f.sel.delete(key); delete f.refused[key]; gone = true; }
    }
    const seen = [["f", f.r.folders], ["s", f.r.skills]].flatMap(([kind, rows]) => rows.map((_, i) => held(s, `${kind}:${i}`))).join();
    if (seen !== f.seen) { f.seen = seen; gone = true; }
    return gone;
  }
  /* Вузол стану пошуку лишається тим самим: міняється лише текст. */
  const say = (s) => {
    const node = s === cur && shown() && s.data ? root()?.querySelector('[data-ctx="said"]') : null;
    if (node) node.textContent = saidText(s);
  };

  const q = (space) => `?space=${encodeURIComponent(space)}`;

  async function load(force = false) {
    const space = spaceId();
    if (!space) return;
    if (cur.space !== space) {
      flush();
      cur = fresh(space);
    }
    const s = cur;
    const seq = ++s.seq;
    const writes = s.writes;
    if (force && s.failed) { s.failed = null; paint(); }
    let r, ins;
    try { [r, ins] = await Promise.all([api(`/api/space-context${q(space)}`), api(`/api/space-instructions${q(space)}`)]); } catch (e) {
      if (s !== cur || seq !== s.seq || s.data) return;
      s.failed = { code: e?.code ?? null };
      if (shown()) paint();
      return;
    }
    if (s !== cur || seq !== s.seq || writes !== s.writes) return;      // наш запис новіший за цю відповідь
    if (s.data && s.notesState !== "conflict" && JSON.stringify(s.data) === JSON.stringify(r) && ins.hash === s.base
      && (ins.readonly ?? null) === (s.ins?.readonly ?? null)) return;
    apply(s, r, ins);
  }

  async function saveNotes(s) {
    if (!s.data || !s.ins || s.ins.readonly || s.draft === s.synced || s.notesState === "conflict") return;
    const text = s.draft;
    s.notesState = "saving";
    paintParts(s, "status");
    const base = s.base;
    /* Записане: відбиток і те, що тепер у файлі. */
    const written = (hash) => {
      s.writes += 1;
      s.synced = text;
      s.base = hash;
      s.saveErr = null;
      s.notesState = s.draft === text ? "saved" : "";
      store(s);
      /* Пішли з простору й повернулись, поки йшов запис: новий стан читав файл ДО нього — це наш запис, а не чужа зміна. */
      if (cur !== s && cur.space === s.space && cur.data && cur.base === base) {
        cur.writes += 1;
        cur.synced = text;
        cur.base = hash;
        if (cur.draft === text) cur.notesState = "saved";
        store(cur);
        paintParts(cur, "status");
      }
    };
    try {
      const r = await post("/api/space-instructions", { space: s.space, text, base });
      written(r.hash);
      paintParts(s, "status");
      try { apply(s, await api(`/api/space-context${q(s.space)}`)); } catch { /* оцінка оновиться з наступним читанням */ }
    } catch (e) {
      s.notesState = "failed";
      s.saveErr = e?.code ?? null;
      if (e?.code === "changed") {
        try {
          const theirs = await api(`/api/space-instructions${q(s.space)}`);
          /* У файлі вже те, що ми надсилали (відповідь загубилась, записав попередній стан), — це не конфлікт. */
          if (theirs.text === text && !theirs.readonly) { written(theirs.hash); paintParts(s, "status"); return; }
          s.theirs = theirs;
          s.notesState = "conflict";
        } catch { /* лишається «не збереглося» */ }
      }
      store(s);
      paintParts(s, "status");
    }
  }
  const save = (s) => queue(() => saveNotes(s));
  const stopTimer = () => { if (timer !== null) { clearTimer(timer); timer = null; } };
  const later = (s) => { stopTimer(); timer = setTimer(() => { timer = null; save(s); }, SAVE_DELAY); };
  /** Зберегти набране зараз (поле втратило фокус, людина йде зі сторінки чи з простору). */
  function flush() {
    stopTimer();
    return cur.space ? save(cur) : chain;
  }

  /* Стан того самого простору, який зараз на екрані: пішли з простору й повернулись — це вже інший обʼєкт. */
  const live = (s) => (cur.space === s.space ? cur : s);

  /* Одна зміна (крім інструкцій): по черзі; відмову віддає тому, хто просив. */
  const change = (s, body, done, refused) => queue(async () => {
    try {
      arrived(s, await post("/api/space-context", { space: s.space, ...body }), done);
    } catch (e) {
      const code = e?.code ?? null;
      const max = body.op?.startsWith("folder") ? s.data?.limits.folders : s.data?.limits.skills;
      if (refused) refused(code, max);
      else refuse(live(s), code, max);
    }
  });

  const refuse = (s, code, max) => { s.err = { code, max }; paintParts(s, "alerts"); };

  /* Відповідь на зміну — стану того самого простору, який зараз на екрані. */
  const arrived = (s, r, done) => {
    const at = live(s);
    at.writes += 1;                             // читання, що почалось до зміни, її вже не відкотить
    at.err = null;
    done?.();
    if (at !== s && !at.data) { load(); return; }   // новий стан ще не прочитаний, а читання в дорозі вже старе: читаємо знову
    apply(at, r);
    paintParts(at, "alerts");
  };

  /* Перемикач скіла чи пайплайна: поки зміна в дорозі, другий клік по тій самій кнопці нічого не шле — вона ще показує старий стан. */
  const once = (s, kind, k, body) => {
    const key = `${kind}\0${k.from}\0${k.name}`;
    if (s.pending.has(key)) return chain;
    s.pending.add(key);
    return change(s, body).finally(() => s.pending.delete(key));
  };

  const sel = (v, id) => `[data-th="ctx"][data-v="${v}"]${id === undefined ? "" : `[data-id="${id}"]`}`;
  /* Фокус після «×»: наступний рядок на тому самому місці, інакше попередній, інакше «Додати». */
  const afterRemove = (s, v, i, n, add) => { if (s === cur) focus(n > 0 ? sel(v, Math.min(i, n - 1)) : sel(add)); };

  /* Помилка під полем шляху зникає з набором — на місці: заміна поля обірвала б набір через метод уведення. */
  const clearPathError = () => {
    const field = root()?.querySelector("#ctx-path");
    field?.removeAttribute?.("aria-invalid");
    field?.removeAttribute?.("aria-describedby");
    root()?.querySelector("#ctx-path-err")?.remove?.();
    const add = root()?.querySelector(sel("folder-save"));
    if (add) add.disabled = false;
  };

  async function folderSave(s) {
    const a = s.adding;
    if (!a.open || a.busy) return;
    const run = ++runs;
    s.adding = { ...a, busy: true, err: null, run };
    paintParts(s, "main");
    const body = a.move ? { op: "folder-move", path: a.move, to: a.path } : { op: "folder-add", path: a.path };
    /* Поки йшла відповідь, поле могли скасувати чи відкрити інше: його не закриваємо й чужу помилку під ним не ставимо. */
    const mine = () => live(s) === s && s.adding.run === run;
    let ok = false;
    await change(s, body, () => { if (mine()) { ok = true; s.adding = { open: false }; } }, (code, max) => {
      if (!mine()) { refuse(live(s), code, max); return; }
      s.adding = { ...s.adding, busy: false, err: code ?? "save", max };
      paintParts(s, "main");
      if (s === cur) focus("#ctx-path");
    });
    if (!ok || s !== cur) return;
    paintParts(s, "main");
    focus(s.data.folders.length >= s.data.limits.folders ? sel("folder-remove", s.data.folders.length - 1) : sel("folder-open"));
  }
  const folderCancel = (s) => {
    const move = s.adding.move;
    const i = s.data.folders.findIndex((f) => f.path === move);
    s.adding = { open: false };
    paintParts(s, "main");
    focus(i >= 0 ? sel("folder-move", i) : sel("folder-open"));
  };

  /* ── «Знайти контекст» (D3) ── */
  const nothingAdded = (s) => !s.data.folders.length && !s.data.skills.length;

  async function find(s) {
    if (s.find?.state === "searching") return;
    const mine = s.find = { state: "searching" };
    s.added = null;
    s.adding = { open: false };
    s.err = null;
    paintParts(s, "alerts", "findbtn", "main");
    say(s);
    focus(sel("find-cancel"));
    let r = null;
    try { r = await api(`/api/space-find${q(s.space)}`); } catch { /* нижче — «не вдалося» */ }
    if (s.find !== mine) return;                       // скасовано
    const ticked = (rows, kind) => rows.flatMap((x, i) => (x.tick ? [`${kind}:${i}`] : []));
    s.find = r && r.ok !== false ? { state: "done", r, sel: new Set([...ticked(r.folders, "f"), ...ticked(r.skills, "s")]), busy: false, refused: {} } : { state: "failed" };
    prune(s);
    if (s !== cur || !shown()) return;                  // інший простір чи розділ: ні малювання, ні фокуса
    const waiting = root()?.querySelector(sel("find-cancel"))?.matches?.(":focus");   // людина тим часом пише — фокус не забираємо
    paintParts(s, "findbtn", "main");
    say(s);
    const first = s.find.state === "done" && [...s.find.r.folders.map((_, i) => `f:${i}`), ...s.find.r.skills.map((_, i) => `s:${i}`)].find((key) => !held(s, key) && canTick(s, key));
    if (!waiting) return;
    if (first) focus(`#ctx-${first.replace(":", "")}`);
    //: «Скасувати» — лише коли рядки на екрані; після збою це «Повторити», після «нічого» — «Шукати ще раз».
    else focus(sel(s.find.state === "done" && [...s.find.r.folders.map((_, i) => `f:${i}`), ...s.find.r.skills.map((_, i) => `s:${i}`)].some((key) => !held(s, key))
      ? "find-cancel" : "find"));
  }
  const findClose = (s) => {
    if (s.find?.busy) return;                           // додавання вже в дорозі
    s.find = null;
    s.added = null;
    s.err = null;
    paintParts(s, "alerts", "findbtn", "main");
    say(s);
    focus(sel("find"));
  };

  /* Фокус після відповіді на «Додати вибране»: лише там, де людина ще чекає, — не з поля інструкцій. */
  const back = (s, selector) => {
    const waits = s === cur && shown() && !root()?.querySelector("#ctx-notes")?.matches?.(":focus");
    if (waits) focus(selector);
    return waits;
  };

  /* Зняття теки знімає і її скіли: без теки їх не додати. */
  const untick = (f, key) => {
    f.sel.delete(key);
    const [kind, i] = key.split(":");
    if (kind === "f") f.r.skills.forEach((k, n) => { if (ownerRow(f.r, k) === Number(i)) f.sel.delete(`s:${n}`); });
  };
  /* `true` — позначку перемкнуто. */
  function tick(s, key) {
    const f = s.find;
    if (f?.state !== "done" || f.busy) return;
    if (!canTick(s, key)) return;                      // відмічений зняти можна завжди
    if (f.sel.has(key)) untick(f, key);
    else {
      const [kind, i] = key.split(":");
      if (kind === "s") { const own = ownerRow(f.r, f.r.skills[Number(i)]); if (own >= 0 && !held(s, `f:${own}`)) f.sel.add(`f:${own}`); }
      f.sel.add(key);
    }
    delete f.refused[key];
    paintParts(s, "rows", "addbtn");                   // вузол суми (`role="status"`) лишається тим самим
    const sum = root()?.querySelector('[data-ctx="sum"]');
    if (sum) sum.textContent = sumText(s);
    return true;
  }

  /* Клік по рядку — те саме, що по позначці, з фокусом на ній. Виділяли текст у рядку — це не клік. */
  function rowClick(s, key) {
    const row = root()?.querySelector(sel("row", key));
    const picked = selection();
    if (picked && !picked.isCollapsed && (row?.contains?.(picked.anchorNode) || row?.contains?.(picked.focusNode))) return;
    if (tick(s, key)) focus(`#ctx-${key.replace(":", "")}`);
  }

  function addPicked(s) {
    const f = s.find;
    if (f?.state !== "done" || f.busy || !f.sel.size) return chain;
    f.busy = true;
    paintParts(s, "rows", "addbtn");
    say(s);
    const picked = (rows, kind) => rows.filter((_, i) => f.sel.has(`${kind}:${i}`));
    const folders = picked(f.r.folders, "f").map((x) => x.path);
    const skills = picked(f.r.skills, "s").map(({ name, from }) => ({ name, from }));
    const pipe = s.data.pipeline ? null : skills.find((k) => k.name === f.r.pipeline?.name && k.from === f.r.pipeline?.from) ?? null;
    return queue(async () => {
      let r;
      try { r = await post("/api/space-context", { space: s.space, op: "add-many", folders, skills, pipeline: pipe }); }
      catch (e) {
        f.busy = false;
        const code = e?.code ?? null;
        const max = code === "too-many-skills" ? s.data.limits.skills : s.data.limits.folders;
        if (code?.startsWith("too-many")) {            // інше вікно зайняло місця: лічильники мусять це показати
          try {
            const fresh = await api(`/api/space-context${q(s.space)}`);
            const at = live(s);
            if (at !== s && !at.data) load(); else apply(at, fresh);   // новий стан ще читається: цілим його прочитає `load`
          } catch { /* лишаються старі */ }
        }
        refuse(live(s), code, max);
        paintParts(s, "main");
        say(s);
        back(s, sel("add-picked"));
        return;
      }
      f.busy = false;
      if (r.ok === false) {                            // нічого не записано: відмовлені рядки позначаємо й знімаємо
        if (live(s) !== s) { refuse(live(s), r.code); return; }   // рядків того пошуку вже нема
        const keyOf = (row) => (row.path === undefined
          ? `s:${f.r.skills.findIndex((k) => k.name === row.name && k.from === row.from)}`
          : `f:${f.r.folders.findIndex((x) => x.path === row.path)}`);
        const at = r.rows.map((row) => [keyOf(row), row.code]).filter(([key]) => !key.endsWith(":-1"));
        for (const [key, code] of at) { untick(f, key); f.refused[key] = code; }
        paintParts(s, "main");
        say(s);
        /* Фокус прокрутки не рухає: перший відмовлений рядок із причиною ставимо на середину вікна самі. */
        if (back(s, at.length ? `#ctx-${at[0][0].replace(":", "")}` : sel("add-picked")) && at.length) {
          root()?.querySelector(sel("row", at[0][0]))?.scrollIntoView?.({ block: "center" });
        }
        return;
      }
      const added = { folders: folders.length, skills: skills.length };
      arrived(s, r, () => { s.find = null; live(s).added = added; });
      paintParts(s, "findbtn", "main");
      say(live(s));
      back(s, sel("find"));                              // кнопка пошуку в голові: «×» прибирав би без питання
    });
  }

  const menuNode = () => root()?.querySelector("#ctx-menu");
  /* Активний пункт: прокрутити до нього й назвати зчитувачу через поле. */
  const showActive = (s) => {
    const field = root()?.querySelector("#ctx-q");
    const n = s.picker.active ?? 0;
    const option = root()?.querySelector(`#ctx-opt-${n}`);
    if (option) field?.setAttribute("aria-activedescendant", option.id);
    else field?.removeAttribute("aria-activedescendant");
    option?.scrollIntoView({ block: "nearest" });
  };
  const paintList = (s) => { paintParts(s, "list"); if (s === cur) showActive(s); };

  /* Показати поповер над «Додати скіл»; закриття самим браузером (клік повз) знімає й стан. */
  function showMenu(s) {
    const menu = menuNode();
    if (!menu) return false;
    if (menu.matches(":popover-open")) return true;
    menu.showPopover();
    place(menu, root().querySelector(sel("pick-open")));
    menu.addEventListener("toggle", (e) => {
      if (e.newState !== "closed" || !menu.isConnected || !s.picker.open) return;
      s.picker = { open: false, q: "" };
      paintParts(s, "menu", "main");                 // порожній стан і «Додати» знову такі, як без меню
    });
    menu.addEventListener("mousedown", (e) => { if (e.target.tagName !== "INPUT") e.preventDefault(); });   // фокус лишається в полі
    focus("#ctx-q");
    showActive(s);
    return true;
  }

  async function pickOpen(s) {
    s.picker = { open: true, q: s.picker.open ? s.picker.q : "", active: 0 };
    if (menuNode()?.matches(":popover-open")) { paintList(s); focus("#ctx-q"); }   // «Повторити» зникає з-під фокуса
    else paintParts(s, "main", "menu");                // закритий поповер міг лишитись зі старим пошуком — будуємо наново
    showMenu(s);
    const mine = s.picker;
    let r = null;
    try { r = await api(`/api/space-skills${q(s.space)}`); } catch { /* нижче — «не вдалося» */ }
    if (s.picker !== mine) return;
    if (r) Object.assign(mine, { groups: r.groups, slow: r.slow, slowSkills: r.slowSkills, failed: false });
    else mine.failed = true;
    paintList(s);
  }
  const atLimit = (s) => s.data.skills.length >= s.data.limits.skills;
  const pickClose = (s) => {
    s.picker = { open: false, q: "" };
    menuNode()?.hidePopover();
    paintParts(s, "menu", "main");
    /* На межі «Додати скіл» вимкнена й фокуса не бере: тоді — «×» останнього скіла. */
    focus(nothingAdded(s) ? sel("find") : atLimit(s) ? sel("skill-remove", s.data.skills.length - 1) : sel("pick-open"));
  };

  /** Після кожної перемальовки сторінки: розділ щойно показано — читаємо свіже; відкритий поповер — показати знову. */
  let wasShown = false;
  function attach() {
    const on = shown();
    const entered = on && !wasShown;
    wasShown = on;
    if (cur.data) cur.said = alertLines(cur).join("\n");     // щойно намальоване разом зі сторінкою
    if (entered && cur.data) load();
    if (cur.picker.open && !(on && showMenu(cur))) cur.picker = { open: false, q: "" };
  }

  /** Перед повною перемальовкою сторінки. `into(el, html)` малює нову розмітку ДОВКОЛА поля інструкцій, не виймаючи його
      (`false` — поля нема чи воно іншого простору: малює викликач); повернене після малювання доводить поле до стану й ставить
      на місце той самий вузол стану. */
  function hold() {
    const field = shown() ? root()?.querySelector("#ctx-notes") : null;
    const word = shown() ? root()?.querySelector('[data-ctx="word"]') : null;
    const top = field?.scrollTop ?? 0;
    const put = () => {
      const next = field && root()?.querySelector("#ctx-notes");
      if (next && next.dataset.space === field.dataset.space) {
        if (next !== field) {
          field.readOnly = next.readOnly;
          field.placeholder = next.placeholder;
          next.replaceWith(field);
        }
        if (field.value !== cur.draft) field.value = cur.draft;
        field.scrollTop = top;
      }
      const fresh = word && root()?.querySelector('[data-ctx="word"]');
      if (fresh && fresh !== word) {
        word.className = fresh.className;
        if (word.innerHTML !== fresh.innerHTML) word.innerHTML = fresh.innerHTML;
        word.ctxShown = undefined;
        fresh.replaceWith(word);
      }
    };
    put.into = (el, html) => {
      if (!field) return false;
      const page = el.ownerDocument.createElement("template");
      page.innerHTML = html;
      const twin = page.content.querySelector("#ctx-notes");
      if (!twin || twin.dataset.space !== field.dataset.space || !graftAround(el, page.content, field, twin)) return false;
      field.readOnly = twin.readOnly;
      field.placeholder = twin.placeholder;
      return true;
    };
    return put;
  }

  function act(v, id) {
    const s = cur;
    /* Обидва «Повторити» зникають з-під фокуса: далі — поле інструкцій. */
    if (v === "reload") return load(true).then(() => { if (s === cur && s.data) focus("#ctx-notes"); });
    if (!s.data) return chain;
    const i = Number(id);
    if (v === "find") return find(s);
    if (v === "find-cancel") findClose(s);
    else if (v === "tick") tick(s, id);
    else if (v === "row") rowClick(s, id);
    else if (v === "add-picked") return addPicked(s);
    else if (v === "folder-open") { s.find = null; s.adding = { open: true, path: "" }; paintParts(s, "findbtn", "main"); focus("#ctx-path"); }
    else if (v === "folder-move") {
      const f = s.data.folders[i];
      if (f) { s.adding = { open: true, move: f.path, path: f.path }; paintParts(s, "main"); focus("#ctx-path"); }
    } else if (v === "folder-cancel") folderCancel(s);
    else if (v === "folder-save") return folderSave(s);
    else if (v === "folder-remove") {
      const f = s.data.folders[i];
      if (f) return change(s, { op: "folder-remove", path: f.path }).then(() => { if (!s.err) afterRemove(s, "folder-remove", i, s.data.folders.length, "folder-open"); });
    } else if (v === "skill-remove") {
      const k = s.data.skills[i];
      if (k && !s.pending.has(`skill\0${k.from}\0${k.name}`)) {
        return once(s, "skill", k, { op: "skill-remove", name: k.name, from: k.from }).then(() => { if (!s.err) afterRemove(s, "skill-remove", i, s.data.skills.length, nothingAdded(s) ? "find" : "pick-open"); });
      }
    } else if (v === "pipe") {
      const k = s.data.skills[i];
      if (k) {
        const on = s.data.pipeline?.name === k.name && s.data.pipeline?.from === k.from;
        return once(s, "pipe", k, on ? { op: "pipeline" } : { op: "pipeline", name: k.name, from: k.from });
      }
    } else if (v === "pick-open") { s.find = null; paintParts(s, "findbtn"); return pickOpen(s); }
    else if (v === "pick-close") pickClose(s);
    else if (v === "pick") {
      const [g, n] = String(id).split(":").map(Number);
      const row = pickRows(s.picker).find((r) => r.g === g && r.i === n);
      if (row) {
        const has = s.data.skills.some((k) => k.name === row.s.name && k.from === row.s.from);
        if (!has && atLimit(s)) return chain;
        return once(s, "skill", row.s, { op: has ? "skill-remove" : "skill-add", name: row.s.name, from: row.s.from }).then(() => { if (s.picker.open) paintList(s); });
      }
    } else if (v === "open-agents" || v === "connect") { flush(); openSec("agents"); }
    else if (v === "notes-retry") { s.notesState = ""; focus("#ctx-notes"); return save(s); }
    else if ((v === "notes-take" || v === "notes-keep") && !s.theirs) return chain;   // конфлікт уже зник, а кнопка ще була під пальцем
    else if (v === "notes-take") {
      const mine = s.draft;
      s.draft = s.synced = s.theirs.text;
      s.base = s.theirs.hash;
      s.notesState = "saved";
      store(s, mine);
      paint();
      focus("#ctx-notes");
    } else if (v === "notes-keep") {
      s.base = s.theirs.hash;
      s.synced = s.theirs.text;
      s.notesState = "";
      focus("#ctx-notes");
      return save(s);
    }
    return chain;
  }

  /** Подія `input` поля розділу; `true` — це було наше поле. */
  function input(target) {
    const s = cur;
    if (!s.data) return false;
    if (target.id === "ctx-notes") {
      const was = s.draft;
      s.draft = target.value;
      /* Набрали назад останній збережений текст: вибирати нема з чого. Якщо це й текст файла — набране далі лежить поверх нього. */
      if (s.draft === s.synced && s.theirs) {
        if (s.theirs.text === s.synced) s.base = s.theirs.hash;
        s.theirs = null;
        s.notesState = "";
      }
      if (s.notesState !== "conflict") s.notesState = "";
      store(s, was);
      paintParts(s, "status");
      later(s);
    } else if (target.id === "ctx-q") {
      s.picker.q = target.value;
      s.picker.active = 0;
      paintList(s);
    } else if (target.id === "ctx-path") {
      s.adding.path = target.value;
      if (s.adding.err) { s.adding = { ...s.adding, err: null }; clearPathError(); }
    } else return false;
    return true;
  }

  /** Enter і Escape в полі шляху, клавіші поповера; `true` — клавішу спожито. */
  function key(ev) {
    const id = ev.target?.id;
    if (ev.isComposing || !cur.data) return false;
    /* Escape з пошуку чи зі знайденого — те саме, що «Скасувати». */
    const th = ev.target?.dataset;
    if (ev.key === "Escape" && cur.find && th?.th === "ctx" && ["tick", "find", "find-cancel", "add-picked"].includes(th.v)) { findClose(cur); return true; }
    if (id === "ctx-path" && ev.key === "Enter") { folderSave(cur); return true; }
    if (id === "ctx-path" && ev.key === "Escape") { folderCancel(cur); return true; }
    if (id !== "ctx-q") return false;
    if (ev.key === "Tab" && !ev.shiftKey && cur.picker.failed) return false;       // далі — «Повторити» в поповері
    const rows = cur.picker.groups ? pickRows(cur.picker) : [];
    const r = searchKey({ count: rows.length, index: cur.picker.active ?? 0 }, ev.key);
    if (!r) return false;
    if ("close" in r) {
      pickClose(cur);
      return r.close === "esc";             // Tab іде далі вже від кнопки
    }
    if ("focus" in r) { cur.picker.active = r.focus; paintList(cur); } else act("pick", `${rows[r.run].g}:${rows[r.run].i}`);
    return true;
  }

  return { view: () => cur, load, act, input, key, flush, attach, hold, idle: () => chain };
}
