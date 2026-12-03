/* Галочка в квадратику «Опублікувати» (острівець 2c, пункт 8): справжній сервер ЛІГА-простору, справжній Chromium.
   Позначена — колір позначки `--on-sel`; не позначена — прозора, зокрема й під курсором (`.dd-item:hover .ico`). */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";
import { hermeticLiga } from "./_liga-supabase.mjs";

const PORT_BASE = 16800;
const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

test("галочка .chk: позначена — --on-sel; не позначена — не видно й під курсором", async (t) => {
  const { dir } = taskFixture({ html: PAGE });
  const fake = path.join(mkdtempSync(path.join(tmpdir(), "dc-chk-")), "mute.json");
  const { child, url } = await startServer(dir, { portBase: PORT_BASE, env: { DC_TEAMS_FAKE: fake }, supabase: true });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const seen = await hermeticLiga(context);
  t.after(() => assert.deepEqual(seen.outside, [], "запити поза машиною: герметичність порушена"));
  const page = await context.newPage();
  await page.goto(`${url}/app/`);
  await page.waitForSelector('#bar [data-dd="pub"]');

  const item = '#bar .dd--right [data-act="togglepub"]';
  const open = async () => {
    if (!(await page.locator("#bar .dd--right").count())) await page.click('#bar [data-dd="pub"]');
    await page.waitForSelector(item);
  };
  const color = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).color, sel);
  const onSel = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--on-sel)";
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });

  await open();
  await page.waitForSelector(`${item} .chk--on`);   // фікстурна ітерація позначена для публікації
  assert.equal(await color(`${item} .chk--on>.ico`), onSel, "позначена — галочка кольору позначки");

  await page.click(item);
  await open();
  await page.waitForSelector(`${item} .chk:not(.chk--on)`);
  const NONE = "rgba(0, 0, 0, 0)";
  await page.mouse.move(0, 0);
  assert.equal(await color(`${item} .chk>.ico`), NONE, "не позначена — галочки не видно");
  await page.hover(item);
  assert.equal(await color(`${item} .chk>.ico`), NONE, "і під курсором — не видно");
});
