// Відповіді картки питання → тіло `answer` для сервера. Чистий: читає лише `querySelectorAll`, `dataset`, `value`, `checked` переданої картки,
// тож перевіряється підробним деревом. Правило сервера (`agent_policy.build_answer`): значення — лише з перелічених варіантів, вільний текст — у полі
// `<ключ>_custom`, невибране питання в тіло НЕ потрапляє.
const FIELD = "fieldset[data-key]";

/** Один набір полів: `{key, multi, selected:[…значення], custom}` → частина тіла. */
export function answerOf({ key, multi, selected, custom }) {
  const out = {};
  const sel = (selected || []).filter((v) => typeof v === "string" && v !== "");
  const text = typeof custom === "string" ? custom.replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === "\n" || ch === "\t" ? ch : "")).trim() : "";   // як `clean_text` сервера: без керівних і форматних знаків (крім \n і \t) — інакше «Інше» з самих таких знаків пройшло б тут і впало б там `bad-answer`
  // одиночний вибір — РІВНО одне з двох (A1 `build_answers`): вписаний текст — явна відповідь, тож він перемагає позначений радіо; багатовибір — обидва
  if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];
  if (text) out[key + "_custom"] = text;
  return out;
}

/** Чи кожне питання картки має відповідь (варіант або власний текст): сервер питання без відповіді відхиляє (`bad-answer`), тож без цього запит не йде. */
export function answersComplete(questions, body) {
  if (!Array.isArray(questions) || !questions.length || !body) return false;
  return questions.every((q) => {
    const v = body[q.key];
    return (Array.isArray(v) ? v.length > 0 : typeof v === "string" && v !== "") || (typeof body[q.key + "_custom"] === "string" && body[q.key + "_custom"] !== "");
  });
}

/** Усі набори картки питання. */
export function readAnswers(card) {
  const body = {};
  if (!card || typeof card.querySelectorAll !== "function") return body;
  for (const fs of card.querySelectorAll(FIELD)) {
    const selected = [...fs.querySelectorAll("input:checked")].map((i) => i.value);
    const c = fs.querySelector(".agc-custom");
    Object.assign(body, answerOf({ key: fs.dataset.key, multi: fs.dataset.multi === "1", selected, custom: c ? c.value : "" }));
  }
  return body;
}

/**
 * Недообрані відповіді ВСІХ карток питань у `root` (чат): `{ "<запит>|<ключ>|v|<значення>": true, "<запит>|<ключ>|c": "<свій текст>" }`. Чат перемальовується цілим,
 * тож без цього вибір радіо чи вписаний текст зникав би з будь-якою подією. Ключ несе id запиту: картки двох запитів не плутаються.
 */
const OPT = 'input[type="radio"],input[type="checkbox"]';
export function snapshotAsks(root) {
  const snap = {};
  if (!root || typeof root.querySelectorAll !== "function") return snap;
  for (const card of root.querySelectorAll(".agc-card--ask")) {
    for (const fs of card.querySelectorAll(FIELD)) {
      const base = `${card.dataset.request}|${fs.dataset.key}`;
      for (const i of fs.querySelectorAll(OPT)) if (i.checked) snap[`${base}|v|${i.value}`] = true;
      const c = fs.querySelector(".agc-custom");
      if (c && c.value) snap[`${base}|c`] = c.value;
    }
  }
  return snap;
}

/** Повернути знімок `snapshotAsks` у свіжо намальовані картки (їхній ключ — той самий запит, ключ питання й значення). */
export function restoreAsks(root, snap) {
  if (!root || typeof root.querySelectorAll !== "function" || !snap) return;
  for (const card of root.querySelectorAll(".agc-card--ask")) {
    for (const fs of card.querySelectorAll(FIELD)) {
      const base = `${card.dataset.request}|${fs.dataset.key}`;
      for (const i of fs.querySelectorAll(OPT)) if (snap[`${base}|v|${i.value}`] === true) i.checked = true;
      const c = fs.querySelector(".agc-custom");
      if (c && typeof snap[`${base}|c`] === "string") c.value = snap[`${base}|c`];
    }
  }
}
