// Вибір елемента кнопкою композера (B3b): чип у повідомленні — без піна й без форми. Власний помічник сторінки над документом макета, окремий від
// помічника модулів (`page-agent.js`, інший екземпляр): модульний міст його не бачить. Приціл один: кнопка вимикає приціл коментаря, інспектор і вибір
// модуля, а все, що вмикає когось із них чи прибирає макет або композер, знімає цей вибір (`sync`).

/** Чому кнопка вибору вимкнена: вибирати є що лише в «Макеті» живої задачі, з композером на екрані й без інструмента модуля. */
export const pickBlocked = ({ layout = false, home = false, presenting = false, module = false, visible = false, doc = false } = {}) => !layout || home || presenting || module || !visible || !doc;

/**
 * `getDoc` → документ макета чи `null`; `makeAgent(doc)` → помічник із `pickElement()` і `destroy()`; `onPicked(el)` — елемент вибрано (документ ще живий);
 * `onChange()` — стан кнопки змінився; `scope()` — задача й сторінка зараз (вибір, почутий уже в іншому місці, відкидається); `onCancelled()` — вибір скасувала людина: фокус назад на кнопку;
 * `before()` — зняти інші приціли; `blocked()` — `pickBlocked` зараз; `rival()` — увімкнено інший приціл.
 */
export function createComposerPick({ getDoc, makeAgent, onPicked, onChange, before = () => {}, blocked = () => false, rival = () => false, scope = () => "", onCancelled = () => {} }) {
  let run = null;
  const end = (agent) => { try { agent.destroy(); } catch (e) { /* документ рамки вже вивантажено */ } };
  const cancel = ({ refocus = false } = {}) => {
    const r = run;
    if (!r) return false;
    run = null;
    end(r.agent);
    onChange();
    if (refocus) onCancelled();
    return true;
  };
  async function start() {
    cancel();
    if (blocked()) return;
    before();
    const doc = getDoc();
    if (!doc) return;
    const agent = makeAgent(doc);
    const mine = run = { agent, at: scope() };
    onChange();
    let el = null;
    try { el = await agent.pickElement(); } catch (e) { el = null; }
    if (run !== mine) return;                 // скасовано, поки вибирали: `cancel` уже прибрав помічника
    run = null;
    try { if (el && scope() === mine.at) onPicked(el); } finally { end(agent); onChange(); }
    if (!el) onCancelled();                   // Esc у самому макеті чи клік повз елементи
  }
  return {
    get active() { return !!run; },
    start, cancel,
    toggle() { return run ? cancel({ refocus: true }) : start(); },
    /** Кличе оболонка після кожної перемальовки острівця: інший приціл чи зниклий макет знімають вибір. */
    sync() { if (run && (blocked() || rival())) cancel(); },
  };
}
