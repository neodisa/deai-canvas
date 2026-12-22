/**
 * Токен UI й service worker (A3): першу сторінку оболонка отримує з токеном завжди, а ПІСЛЯ реєстрації `app/sw.js` навігацію тягне сам worker (заголовки `Mode: navigate`,
 * `Dest: empty`). Без токена в такій відповіді панель «Агент» мертва до першого ж перезавантаження: кожен запит 403 `ui-token`, а `fetch('/app/')` зі сторінки (режим
 * `cors`) токена не бачить — ось чому одужання від застарілого токена одне: перезавантажити сторінку (тост «Оновити сторінку»). Тест відкриває оболонку, чекає, поки worker візьме сторінку під контроль, перезавантажує її й питає маршрут агента.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { boot as bootKit } from "./_agent-kit.mjs";

const SHELL_PORT_BASE = 40900;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const probe = (page) => page.evaluate(async () => {
  const meta = document.querySelector('meta[name="deai-ui"]')?.content ?? null;
  const r = await fetch("/api/agent/runtime", { headers: { "X-Deai-UI": meta ?? "" } });
  return { meta: !!meta, status: r.status };
});

test("1: перезавантаження під контролем service worker усе ще несе токен UI, а `fetch` сторінки його не отримує", async (t) => {
  const { server, page } = await bootKit(browser, t, SHELL_PORT_BASE, "turn_text");
  assert.deepEqual(await probe(page), { meta: true, status: 200 }, "перший візит");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });   // після першого перезавантаження worker уже керує сторінкою
  await page.reload();
  await page.waitForSelector('#hud [data-island="agent"][data-act="agent"]', { timeout: 15000 });
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true, "навігацію веде worker");
  assert.deepEqual(await probe(page), { meta: true, status: 200 }, "перезавантаження під worker");
  const viaFetch = await page.evaluate(async () => (await (await fetch("/app/", { cache: "no-store" })).text()).includes('name="deai-ui"'));
  assert.equal(viaFetch, false, "скрипт сторінки токена з оболонки не дістає");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля
