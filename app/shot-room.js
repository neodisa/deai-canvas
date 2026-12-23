/* Кімната прихованого кадру (C2): наша порожня сторінка на ІНШОМУ імені сервера (`127.0.0.1`), без жодного скрипта макета. Сховище цього імені під
 * оболонкою на `localhost` — окреме: кімната стирає його дочиста й кладе туди знімок пари, а після знімка стирає знову. Знімок приходить
 * повідомленням і ніколи не йде через сервер, адресу чи журнал.
 * Стирається ЛИШЕ своє. Без розділення сховищ це імʼя — сховище канваса, який хтось відкривав на `127.0.0.1`, тож кімната тримає в ньому власну
 * мітку (порожню базу: `localStorage.clear()` макета її не чіпає). Є що завгодно, а мітки нема, — не чіпає нічого. */

export const ROOM_MARK = 'dc-shot-room';

const done = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

/** Приватна файлова система цього імені; `null` — браузер її не дає, тоді й сторінка в ній нічого не лишила. */
const files = async (win) => { try { return await win.navigator.storage.getDirectory(); } catch { return null; } };
async function names(dir) {
  const out = [];
  if (dir) for await (const name of dir.keys()) out.push(name);
  return out;
}

/** Чи це сховище кімнати: мітка є — так; порожньо — стає ним (мітка ставиться ДО знімка); інакше чуже. */
async function ours(win) {
  const dbs = await win.indexedDB.databases();
  if (dbs.some((db) => db.name === ROOM_MARK)) return true;
  if (dbs.length || win.localStorage.length || win.sessionStorage.length || (await win.caches.keys()).length
    || (await win.navigator.serviceWorker.getRegistrations()).length || (await names(await files(win))).length) return false;
  (await done(win.indexedDB.open(ROOM_MARK))).close();
  return true;
}

/** Стерти все, що це імʼя зберігає (крім мітки), і покласти знімок; `false` — сховище чуже, нічого не зачеплено. Базу, яку ще тримає чужий документ,
 *  чекаємо: межу часу ставить той, хто кличе. */
export async function fill(win, { local = [], session = [] }) {
  if (!(await ours(win))) return false;
  win.localStorage.clear();
  win.sessionStorage.clear();
  for (const db of await win.indexedDB.databases()) if (db.name !== ROOM_MARK) await done(win.indexedDB.deleteDatabase(db.name));
  for (const key of await win.caches.keys()) await win.caches.delete(key);
  for (const registration of await win.navigator.serviceWorker.getRegistrations()) await registration.unregister();
  const dir = await files(win);
  for (const name of await names(dir)) await dir.removeEntry(name, { recursive: true });
  for (const [k, v] of local) win.localStorage.setItem(k, v);
  for (const [k, v] of session) win.sessionStorage.setItem(k, v);
  return true;
}

/** Слухає лише свою батьківську сторінку й лише з точного походження оболонки; відкрита верхньою сторінкою — не робить нічого. */
export function startRoom(win) {
  if (win.parent === win) return;
  const shell = `http://localhost:${win.location.port}`;
  win.addEventListener('message', async (e) => {
    if (e.source !== win.parent || e.origin !== shell || e.data?.dc !== 'fill') return;
    let reply = { ok: true };
    try { if (!(await fill(win, e.data))) reply = { ok: false, foreign: true }; } catch { reply = { ok: false }; }
    win.parent.postMessage({ dc: 'filled', nonce: e.data.nonce, ...reply }, shell);
  });
  win.parent.postMessage({ dc: 'room' }, shell);
}

if (typeof window !== 'undefined') startRoom(window);
