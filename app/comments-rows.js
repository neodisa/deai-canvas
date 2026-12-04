/**
 * Поведінка рядків панелі «Коментарі» — спільна для оболонки (`app.js`) і превʼю (`ext-comments.js`): панель працює однаково всюди
 * (рішення власника 04.12.2026, варіант A). Розмітку малює `comments-view.js` (`rows: true`), дії рядка (`cmtrow`, `cmtsearch`) —
 * у кожного хоста свої; тут лише слухачі на корені панелі:
 *  · рядок (`.cmt-row`, `tabindex=0`) — Enter/Пробіл вибирає (`onRow`), ↑/↓ ходять між рядками. Лише коли фокус на САМОМУ рядку:
 *    кнопки, поля й пошук усередині лишаються своїми;
 *  · поле пошуку `#cmt-q` — Esc закриває й очищає (`clearSearch`; `stopPropagation`: панель лишається); порожнє поле, з якого пішов
 *    фокус, закривається (`closeSearch`), непорожній запит тримає його відкритим.
 * Стану модуль не тримає: чи відкритий пошук і чи йде перемальовка, питає в хоста (`searching()`, `painting()`).
 */
export function attachCommentRows(root, { searching, painting = () => false, closeSearch, clearSearch, onRow }) {
  const doc = () => root.ownerDocument || document;
  /* Фокус іде з порожнього пошуку на `pointerdown` по рядку чи кнопці: перемальовка саме тоді замінила б вузол під натисканням, і клік
     пропав би. Тримаємо прапорець, поки натиснуто; після відпускання (клік уже відпрацював) порожній пошук без фокуса закриваємо. */
  let ptrDown = false;
  root.addEventListener("pointerdown", () => {
    ptrDown = true;
    const win = doc().defaultView || window;
    const up = () => {
      ptrDown = false;
      win.removeEventListener("pointerup", up, true); win.removeEventListener("pointercancel", up, true);
      setTimeout(() => {
        const q = searching() && !painting() ? root.querySelector("#cmt-q") : null;
        if (q && q.value === "" && doc().activeElement !== q) closeSearch();
      }, 0);
    };
    win.addEventListener("pointerup", up, true); win.addEventListener("pointercancel", up, true);
  }, true);
  root.addEventListener("focusout", (ev) => {
    if (painting() || ev.target.id !== "cmt-q" || ev.target.value !== "" || !searching()) return;
    if (ev.relatedTarget?.closest?.('[data-act="cmtsearch"]') || ptrDown) return;
    closeSearch();
  });
  root.addEventListener("keydown", (ev) => {
    const row = ev.target.classList?.contains("cmt-row") ? ev.target : null;
    if (row && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.isComposing) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onRow(row.dataset.val); return; }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        const rows = [...root.querySelectorAll(".cmt-row")];
        rows[rows.indexOf(row) + (ev.key === "ArrowDown" ? 1 : -1)]?.focus();
        return;
      }
    }
    if (ev.target.id === "cmt-q" && ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); clearSearch(); }
  });
}
