/* «Око» коментарів (сховати піни): `aria-pressed` перемикається, а натиснуте мусить і виглядати натиснутим — так само, як
   `.insp-ib[aria-pressed="true"]` інспектора. Кнопка є в рядковій панелі (`.ag-ib`) і в старій панелі превʼю (`.icob`, там же
   «Додати коментар»). Лише наявні токени; правило стоїть після `:hover`, тож натиснуте лишається натиснутим і під курсором. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const RULE = '.ag-ib[aria-pressed="true"],.icob[aria-pressed="true"]{background:var(--s4);color:var(--hi)}';

test("styles.css: натиснуті .ag-ib і .icob мають власний вигляд — фон --s4, колір --hi, як у .insp-ib", () => {
  assert.ok(css.includes(RULE), `нема правила ${RULE}`);
  assert.ok(css.includes('.insp-ib[aria-pressed="true"]{background:var(--s4);color:var(--hi)}'), "зразок .insp-ib змінився — звір правило");
});

test("styles.css: правило натиснутого стоїть після :hover обох кнопок (натиснуте під курсором не блідне до --s3)", () => {
  const own = css.indexOf(RULE);
  for (const s of [".ag-ib:hover", ".icob:hover{"]) {
    const i = css.lastIndexOf(s);
    assert.ok(i >= 0, `нема «${s}»`);
    assert.ok(i < own, `«${s}» стоїть після правила натиснутого`);
  }
});
