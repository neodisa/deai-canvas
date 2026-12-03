/* Галочка в квадратику дропдауну смуги (`.chk`, «Опублікувати»: «Показати в превʼю», «Сповіщати Teams»). Не позначена —
   галочки не видно (квадратик прозорий за кольором), позначена — колір позначки `--on-sel`. Іконка бере колір квадратика:
   правила `.dd-item .ico`, `.dd-item:hover .ico` і `.dd-item[aria-checked=true] .ico` фарбують саму іконку, тож власне
   правило галочки стоїть пізніше за них і не слабше (острівець 2c, пункт 8). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("styles.css: галочка .chk бере колір квадратика — правило пізніше за кожне, що фарбує іконку пункту", () => {
  /* Суперник — ОСТАННЯ копія правила (`lastIndexOf`): пізніша, скажімо в блоці теми, перебила б галочку. */
  const at = (s, last = false) => { const i = last ? css.lastIndexOf(s) : css.indexOf(s); assert.ok(i >= 0, `нема «${s}»`); return i; };
  const own = at(".chk>.ico,.dd-item .chk>.ico{color:inherit}");
  for (const s of [".dd-item .ico{", ".dd-item:hover .ico{", ".dd-item[aria-checked=true] .ico{", ".chk{", ".chk--on{"]) {
    assert.ok(at(s, true) < own, `«${s}» стоїть після правила галочки й перебиває його`);
  }
});
