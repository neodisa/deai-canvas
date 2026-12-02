/* Хелпери живих тестів дропдауна шаблонів. Файл НЕ `*.test.mjs` навмисно (як `fixture.mjs`). */
export const vpBtn = (page) => page.locator("#bar .vp-dd > .ctl");
export const activeTpl = (page) => page.locator("#bar .vp-dd").getAttribute("data-on");

export async function openVpMenu(page) {
  if ((await vpBtn(page).getAttribute("aria-expanded")) !== "true") await vpBtn(page).click();
  await page.locator("#bar .dd--tpl").waitFor();
}
/** Обрати шаблон за id (вбудовані: desktop | tablet | mobile; власні: t1, t2…) — у будь-якому режимі. */
export async function pickTemplate(page, id) {
  await openVpMenu(page);
  await page.locator(`#bar .dd--tpl [data-act="tpl"][data-val="${id}"]`).click();
}
/** Створити власний шаблон через «＋ Новий шаблон»: повертає id нового. Меню по завершенні закрите. */
export async function createTemplate(page, { name, w = "", h = "" }) {
  await openVpMenu(page);
  await page.locator('#bar .dd--tpl [data-act="tplnew"]').click();
  const ed = page.locator("#bar .tpl-ed");
  await ed.locator('[data-f="name"]').fill(name);
  await ed.locator('[data-f="w"]').fill(String(w));
  await ed.locator('[data-f="h"]').fill(String(h));
  await ed.locator('[data-f="name"]').press("Enter");
  await ed.waitFor({ state: "detached" });
  const id = await activeTpl(page);
  await page.keyboard.press("Escape");
  await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
  return id;
}
