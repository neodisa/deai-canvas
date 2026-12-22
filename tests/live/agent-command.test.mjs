/**
 * Слеш-команда справді команда (B3b, задача 1) проти ПІДРОБНОГО `claude`, який поводиться як документовано. Тести ПОСЛІДОВНО (смуга портів — на кожен тест своя).
 *   1 команда йде сама рядком, пачка (чип піна) лишається, у чаті — роздільник «Розмову стиснуто», на кнопці нема числа
 *   2 простір з увімкненими навичками: рядок навичок команду не випереджає
 *   3 поки команда йде — «Стискаю розмову», потім роздільник
 *   4 нема що стискати — дизайнер бачить відповідь `claude`
 */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { P, ROOT, addPin, batchOf, boot as bootKit, field, openInside, persisted, send } from "./_agent-kit.mjs";

const SKILLS_PORT_BASE = 50200;
const BATCH_PORT_BASE = 50100;
const HOLD_PORT_BASE = 50300;
const NOTHING_PORT_BASE = 50400;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/** Фальшивий `claude` із журналом (`DEAI_AGENT_CLAUDE_CMD` — початок команди; прапори дописує бігун). */
function claude(name) {
  const dir = mkdtempSync(path.join(tmpdir(), "dc-cmd-"));
  const log = path.join(dir, "fake.log");
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sys.argv[3]), sys.argv[4])))";
  const cmd = execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, name, log], { encoding: "utf8" }).trim();
  return { log, env: { DEAI_AGENT_CLAUDE_CMD: cmd } };
}
const contents = (log) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [])
  .filter((r) => r.kind === "user").map((r) => JSON.parse(r.msg).message.content);
const boot = (t, port, a) => bootKit(browser, t, port, null, ["t1"], a.env);
const SEP = `${P} .agc-sep`;

async function command(page, text) {
  await field(page).fill(`${text} `);                 // пропуск у кінці: меню «/» закрите; сервер обрізає крайні пропуски
  await send(page).click();
}

test("1: команда йде сама рядком; пачка лишається; роздільник у чаті; на кнопці нема числа пачки", async (t) => {
  const a = claude("turn_text");
  const { page } = await boot(t, BATCH_PORT_BASE, a);
  await openInside(page);
  await addPin(page, "пін у пачку", 80);
  await persisted(page, "пін у пачку");
  await page.waitForSelector(`${P} [data-agm-act="batch-remove"]`, { timeout: 20000 });
  await field(page).fill("/compact");
  await page.waitForSelector(`${P} [data-agm-act="send"][aria-label="Надіслати команду. Пачка лишиться"]`, { timeout: 5000 });   // смуга композера перемальовується наступним кадром
  assert.equal((await send(page).innerText()).trim(), "");
  await command(page, "/compact");
  await page.waitForSelector(SEP, { timeout: 20000 });
  assert.equal((await page.locator(SEP).innerText()).trim(), "Розмову стиснуто");
  assert.deepEqual(contents(a.log), ["/compact"]);
  assert.equal(await page.locator(`${P} [data-agm-act="batch-remove"]`).count(), 1, "чип піна лишився в композері");
  assert.equal((await batchOf(page)).length, 1);
  assert.deepEqual(page.__errors, []);
});

test("2: у просторі з увімкненими навичками команда лишається командою", async (t) => {
  const a = claude("turn_text");
  const { page, server } = await boot(t, SKILLS_PORT_BASE, a);
  const dir = path.join(server.home, ".claude", "skills", "alpha");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), "---\ndescription: Alpha does things\n---\n");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.locator('[data-agb="skills"] [data-agb-skill="alpha"]').click();
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [aria-checked="true"]'));
  await page.click('[data-act="settings"]');
  await openInside(page);
  await command(page, "/compact");
  await page.waitForSelector(SEP, { timeout: 20000 });
  assert.deepEqual(contents(a.log), ["/compact"], "рядка навичок перед командою нема");
});

test("3: поки команда йде — «Стискаю розмову», потім роздільник", async (t) => {
  const a = claude("compact_hold");
  const { page } = await boot(t, HOLD_PORT_BASE, a);
  await openInside(page);
  await command(page, "/compact");
  await page.waitForSelector(`${P} .agc-work__t:text("Стискаю розмову")`, { timeout: 20000 });
  writeFileSync(`${a.log}.release`, "");
  await page.waitForSelector(SEP, { timeout: 20000 });
  await page.waitForSelector(`${P} .agc-work`, { state: "detached", timeout: 5000 });   // межа приходить раніше за кінець ходу: рядок «Стискаю» зникає з ним
});

test("4: нема що стискати — відповідь `claude` видно в чаті", async (t) => {
  const a = claude("compact_nothing");
  const { page } = await boot(t, NOTHING_PORT_BASE, a);
  await openInside(page);
  await command(page, "/compact");
  await page.waitForSelector(`${P} :text("Not enough messages to compact.")`, { timeout: 20000 });
  assert.equal(await page.locator(SEP).count(), 0);
});

guardRealDeai();
