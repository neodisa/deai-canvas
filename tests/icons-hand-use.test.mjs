// Охоронець набору B: symbol більше не несе `fill`, «без заливки» стоїть на зовнішньому <svg>, який пишуть
// ico / icoInline. Тож кожен файл застосунку, що збирає <svg> руками з `<use href="#i-…">`, мусить сам
// ставити fill="none" — інакше тіло іконки (контур-path без fill) заллється чорним.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../app/", import.meta.url));
const files = readdirSync(APP, { recursive: true })
  .filter((f) => f.endsWith(".js") && !f.startsWith("vendor") && f !== "icons.js");

test("svg, зібраний руками з <use #i-…>, ставить fill=\"none\" (набір B)", () => {
  const offenders = [];
  let seen = 0;
  for (const f of files) {
    const src = readFileSync(path.join(APP, f), "utf8");
    if (!/['"`]#i-[a-z]/.test(src)) continue;
    seen += 1;
    if (!/setAttribute\(\s*['"]fill['"]\s*,\s*['"]none['"]\s*\)|fill="none"/.test(src)) offenders.push(f);
  }
  assert.ok(seen >= 1, "охоронець не знайшов жодного <use #i-…> — шаблон пошуку застарів");
  assert.deepEqual(offenders, []);
});
