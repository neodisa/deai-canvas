/**
 * Єдине поле правки на місці (полотно, дерево, шари): один рядок чи кілька, необовʼязкові чипи-підказки.
 * Модуль імпортується і в Node (чиста `normalize` під юнітами), і в браузері: DOM торкається лише `openInline`.
 *
 * Значення йде в поле лише через `.value`/`textContent`, ніколи як HTML: назву макета пише людина, і вона може містити що завгодно.
 */

const DEF_MAX = 200;
/* Керівні символи без \t \n \r (їх обробляємо окремо) і DEL: у назві чи підписі їм нічого робити. */
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Значення поля → те, що зберігаємо: керівні символи геть, `\r\n`/`\r` → `\n`, таб → пробіл, у однорядковому `\n` → пробіл,
 *  обрізати краї, стеля `maxLen` кодових точок (емодзі не рветься навпіл). Не рядок — порожньо. */
export function normalize(v, { maxLen = DEF_MAX, multiline = false } = {}) {
  if (typeof v !== "string") return "";
  let s = v.replace(CTRL, "").replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  if (!multiline) s = s.replace(/\n/g, " ");
  s = s.trim();
  const cps = [...s];
  if (cps.length > maxLen) s = cps.slice(0, maxLen).join("").trimEnd();
  return s;
}

/**
 * `host` — позиційований елемент (поле лягає в нього абсолютно); `rect` — `{x, y, w, h}` екранні в `host`;
 * `opts` — `{value, multiline, chips: [{label, value}], placeholder, maxLen, onCommit(value), onCancel(), width}`.
 * Enter — зберегти (Shift+Enter — новий рядок у multiline), Esc — скасувати, blur — зберегти. Чип зберігає ОДРАЗУ на `pointerdown`
 * (його значення йде в `onCommit`, поле закривається; blur, що настає потім, другого `onCommit` не дає). Enter під час IME-композиції
 * не чіпаємо. Порожній чи незмінений рядок — `onCancel`. Повертає `{close()}` — закрити без жодного колбека.
 */
export function openInline(host, rect, opts = {}) {
  const { multiline = false, chips = [], placeholder = "", maxLen = DEF_MAX, onCommit, onCancel, width } = opts;
  const norm = (v) => normalize(v, { maxLen, multiline });
  const initial = norm(String(opts.value ?? ""));
  let done = false;

  const box = document.createElement("div");
  box.className = "fv-ied";
  box.style.left = `${rect.x}px`;
  box.style.top = `${rect.y}px`;
  box.style.width = `${width ?? rect.w}px`;
  const field = document.createElement(multiline ? "textarea" : "input");
  if (!multiline) field.type = "text";
  else field.rows = 3;
  field.className = "fv-ied-f";
  field.value = String(opts.value ?? "");
  field.placeholder = placeholder;
  field.spellcheck = false;
  field.autocomplete = "off";
  if (!multiline) field.style.height = `${rect.h}px`;
  box.append(field);

  const finish = (kind, value) => {
    if (done) return;
    done = true;
    box.remove();
    try {
      if (kind === "ok") onCommit?.(value);
      else onCancel?.();
    } catch { /* колбек власника не ламає поле: воно вже закрито */ }
  };
  const commit = () => {
    const v = norm(field.value);
    if (v === "" || v === initial) finish("no");
    else finish("ok", v);
  };

  if (chips.length) {
    const row = document.createElement("div");
    row.className = "fv-ied-chips";
    for (const c of chips) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fv-chip";
      b.textContent = String(c.label ?? "");
      /* `pointerdown`, а не `click`: до `click` поле встигло б втратити фокус, і blur-commit зберіг би введене замість чипа.
         `preventDefault` тримає фокус у полі, а `done` глушить blur, що настане після закриття. */
      b.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const v = norm(String(c.value ?? c.label ?? ""));
        if (v === "") finish("no");
        else finish("ok", v);
      });
      row.append(b);
    }
    box.append(row);
  }

  field.addEventListener("keydown", (ev) => {
    if (ev.isComposing || ev.keyCode === 229) return;       // IME: Enter/Esc належать композиції
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish("no"); return; }
    if (ev.key === "Enter") {
      if (multiline && ev.shiftKey) return;                  // новий рядок
      ev.preventDefault(); ev.stopPropagation();
      commit();
      return;
    }
    ev.stopPropagation();                                     // решта клавіш — для поля, не для гарячих клавіш полотна й оболонки
  });
  field.addEventListener("blur", () => commit());
  /* Натискання всередині поля не мусить дійти до жестів полотна (пан тла, вибір). */
  box.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  box.addEventListener("wheel", (ev) => ev.stopPropagation());

  host.append(box);
  field.focus();
  field.select();
  return { close() { if (done) return; done = true; box.remove(); } };
}
