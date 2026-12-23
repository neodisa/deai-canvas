/*!
 * comment-layer — drop-in Figma-style comments for AI-generated web UIs.
 * A comment is a change request; when its region is regenerated it auto-resolves.
 *
 * Usage:
 *   <script src="comment-layer.js"></script>
 *   <script>
 *     CommentLayer.init({ projectId: 'my-app' });   // localStorage by default
 *     // after your AI rewrites the UI:
 *     CommentLayer.regenerated();
 *   </script>
 *
 * Everything lives in a Shadow DOM so host styles never collide with the widget.
 * No build step, no framework assumptions.
 */
import { buildContextBundle, iterationOf } from './context-bundle.js';
import { ICONS as SET_ICONS, ICON_ATTRS } from './icons.js';
import { LOGO_OUTLINE, LOGO_WINDOW, logoPinPath, logoPinWidth } from './logo-pin.js';
import { audiencesHTML, notifyAudience } from './audiences.js';
import { aimCursorCss } from './aim-cursor.js';
import { shotScope } from './shot-scope.js';
import { liftSvgTarget, normalizeClone, canvasColorConverter } from './shot-colors.js';
import { realBackground, shippedLib, libSources, freezeEndless, holdEndless, repairClone, FLASH_ID } from './shot-page.js';
import { fingerprint, findMatch, classify, MATCH_THRESHOLD } from './anchor.js';

(function (global) {
  'use strict';

  // Алгоритм якоря — у ./anchor.js (T-45): один на віджет, затвор і «Огляд».
  // ⌘/Ctrl+Enter — «надіслати» у формах коментаря (не під IME): так само, як відповіді й правки на панелі хоста.
  const isCmdEnter = (e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing;
  /* ===========================================================================
   * 2. Storage adapters. Default = localStorage (zero-config). Pass your own
   *    (e.g. the Supabase adapter) via init({ storage: adapter }).
   *    Adapter contract:  load(): Comment[]   save(comments): void
   * ========================================================================= */
  function LocalStorageAdapter(projectId) {
    const key = 'comment-layer:' + projectId;
    return {
      load() { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } },
      save(comments) { localStorage.setItem(key, JSON.stringify(comments)); },
    };
  }

  /* ===========================================================================
   * 3. Identity (lightweight — a name, stored locally). Real auth is a later
   *    concern handled by the Supabase adapter.
   * ========================================================================= */
  /* Імʼя автора: явне (`opts.user`) → уже введене на цьому походженні
     (localStorage) → запасне від хоста (`opts.defaultUser`, T-45: оболонка
     канваса знає особу машини) → `prompt()` → «Anonymous».
     ⛔ `prompt()` лише ПІД ОХОРОНОЮ і лише останнім: браузер уміє його вимкнути —
     Chrome після «не показувати діалоги» мовчки віддає null, а вбудований
     браузер Electron КИДАЄ «prompt() is not supported». До T-45 цей виняток
     обривав збереження коментаря в обох режимах, і кнопка «Comment» не робила
     нічого (живий огляд власника 29.09.2026). Канонічне пояснення про діалоги —
     `design-canvas/app/ask.js`. */
  function getUser(preset, fallback, host) {
    if (preset && preset.name) return preset;
    let name = null;
    try { name = localStorage.getItem('comment-layer:user'); } catch (e) { name = null; }
    /* Хост, що сам питає імʼя (`host.userName`, 0.32.0 — публічне превʼю): `prompt()` НЕ викликається НІКОЛИ — ні тут, ні
       коли хост імені не дав. Порожнє імʼя — «Anonymous» БЕЗ запису в localStorage, щоб оболонка могла спитати ще раз. */
    if (!name && host && typeof host.userName === 'function') {
      try { name = String(host.userName() || '').trim(); } catch (e) { name = ''; }
      if (!name && fallback && fallback.name) name = String(fallback.name).trim();
      if (!name) return { name: 'Anonymous' };
      try { localStorage.setItem('comment-layer:user', name); } catch (e) { /* приватне вікно — імʼя на сесію */ }
      return { name };
    }
    if (!name && fallback && fallback.name) name = String(fallback.name).trim();
    if (!name) {
      try { name = (prompt('Your name (for comments):', '') || '').trim(); } catch (e) { name = ''; }
      name = name || 'Anonymous';
    }
    try { localStorage.setItem('comment-layer:user', name); } catch (e) { /* приватне вікно — імʼя на сесію */ }
    return { name };
  }

  /* ===========================================================================
   * 4. The widget (Shadow DOM). Pins overlay the host page; a side panel lists
   *    open comments and history.
   * ========================================================================= */
  // Іконки — набір Deai: копія, згенерована з набору ядра (`./icons.js`, ICONS.md; сітка 16, лінія 1.25). Хост обирає
  // значок аудиторії (bot, team…) за ІМЕНЕМ — віджет не знає, що означають його канали. icon(name, size) → розмітка.
  // Марка агента — не іконка набору: це сам логотип Deai (контур і вікно рамки з ./logo-pin.js, копія app/logo.js), сітка 283, заливка.
  const MARKS = {
    // У шапці форми піна, коли хост задав адресата з маркою `agent`, — логотип 16 px; на сторінці пін із цією маркою сам стає
    // силуетом логотипа з номером усередині (_paintPin, logoPinSVG; спека пінів 2.1).
    agent: '<path fill-rule="evenodd" d="' + LOGO_OUTLINE + LOGO_WINDOW + '"/>',
  };
  const ICONS = { ...SET_ICONS, ...MARKS };
  const MARK_ATTRS = 'viewBox="0 0 283 283" fill="currentColor"';
  /**
   * Підпис ширини, на якій поставлено пін.
   *
   * Коментар «цей список має бути вертикально» був прочитаний як вимога на ВСІХ
   * ширинах, хоча дизайнер дивився мобільну версію — раунд правок пішов не туди
   * (03.09.2026). Дані були тут від початку: `meta.viewport` пишеться при
   * створенні піна. Бракувало виводу.
   *
   * ⚠️ Межі 768/1024 — ТІ САМІ, що в `bin/inbox.py` на боці пайплайну.
   * Розійдуться — і той самий пін читатиметься як «планшет» в одному місці й
   * «мобільна» в іншому; це гірше за відсутність підпису.
   */
  /**
   * ДЕ на сторінці стоїть пін — словами (fb-06102026-c38f46).
   *
   * У SPA елемента піна часто немає в DOM: він на іншому кроці `@switch`, в
   * закритому оверлеї чи іншій вкладці. Повернути той стан ми не можемо (він
   * живе в застосунку, не в URL), тож хоча б кажемо, де шукати: найближчий
   * видимий заголовок над елементом і активний крок/вкладку (`aria-current`,
   * `aria-selected`, `aria-pressed`) у мить створення піна.
   */
  /* `opts.heading === false` — без заголовка: проєктні піни їдуть у Supabase, а ПІБ
     у заголовку («Картка клієнта: …») надійно не розпізнати (TD-36). */
  function captureContext(el, root, opts) {
    const withHeading = !(opts && opts.heading === false);
    const clip = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const shown = (n) => n.getClientRects().length > 0;
    /* ⛔ PII (ревʼю 1.51): контекст проєктних пінів їде в Supabase. Довга цифрова
       серія — це ЄДРПОУ, ІПН, номер справи, а не «де я»: такий текст не беремо. */
    const clean = (t) => t && !/\d{6,}/.test(t.replace(/[\s-]/g, ''));
    let heading = '';
    for (const h of root.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
      if (h !== el && !h.contains(el)
          && !(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const t = clip(h.textContent);
      if (withHeading && shown(h) && clean(t)) heading = t;   // останній чистий перед елементом
    }
    const active = [];
    for (const a of root.querySelectorAll('[aria-current]:not([aria-current="false"]),[aria-selected="true"],[aria-pressed="true"]')) {
      /* Крок/вкладка — коротка мітка. Вибраний РЯДОК таблиці чи списку — це дані
         (ПІБ, назва компанії), а не навігація: їх пропускаємо. */
      if (a.closest('tr,[role="row"],[role="gridcell"],[role="option"]')) continue;
      const t = clip(a.textContent);
      if (t.length > 30 || !clean(t)) continue;
      if (t && shown(a) && !active.includes(t) && t !== heading) active.push(t);
      if (active.length === 2) break;
    }
    return heading || active.length ? { heading, active } : null;
  }

  /** Сторінка з тегу версії піна/застосунку: усе після ПЕРШОГО `/` (`"1/holovna"` → `"holovna"`, `"3"` → `""`). */
  function pageOf(v) {
    if (typeof v !== 'string') return '';
    const i = v.indexOf('/');
    return i < 0 ? '' : v.slice(i + 1);
  }

  /** Рядок для картки з `meta.ctx`: «Крок 2» · розділ «Ваш партнер». */
  function ctxLine(ctx) {
    if (!ctx || typeof ctx !== 'object') return '';
    const parts = (Array.isArray(ctx.active) ? ctx.active : []).map((a) => `«${a}»`);
    if (ctx.heading) parts.push(`розділ «${ctx.heading}»`);
    return parts.join(' · ');
  }

  // Is `a` a text-entry field the user is typing into right now?
  function isTypingField(a) {
    if (!a || a.nodeType !== 1) return false;
    const tag = (a.tagName || '').toLowerCase();
    const isField = tag === 'textarea' || tag === 'select' || a.isContentEditable
      || (tag === 'input' && !/^(checkbox|radio|button|submit|reset|file|range|color|image)$/i.test(a.type || 'text'));
    if (!isField) return false;
    // Canvas and diagram editors park focus in an off-screen 1px field to capture
    // keys. That is not typing, and it must not disable the shortcuts.
    const w = a.ownerDocument.defaultView || window;
    const r = a.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= w.innerHeight || r.left >= w.innerWidth) return false;
    const st = w.getComputedStyle(a);
    return st.visibility !== 'hidden' && st.opacity !== '0';
  }
  // Where a key event really came from (may live in another, ancestor document).
  function keyOrigin(e) {
    if (!e) return null;
    const p = typeof e.composedPath === 'function' ? e.composedPath() : null;
    return (p && p[0]) || e.target || null;
  }
  // Typing = the event's origin OR the focused element of our own document is a field.
  function typingIn(e, active) {
    return isTypingField(keyOrigin(e)) || isTypingField(active);
  }

  function vpBand(w) {
    const n = Number(w);
    if (!Number.isFinite(n) || !n) return '?';
    if (n < 768) return 'мобільна';
    if (n < 1024) return 'планшет';
    return 'десктоп';
  }

  function icon(n, s) {
    const attrs = Object.prototype.hasOwnProperty.call(MARKS, n) ? MARK_ATTRS : ICON_ATTRS;
    return '<svg class="ic" width="' + (s || 16) + '" height="' + (s || 16) + '" ' + attrs + '>' + (ICONS[n] || '') + '</svg>';
  }

  /* Шапка форми піна. Марка в ній — лише коли адресата ЗАДАВ хост (`setAudience`), а його аудиторія просить марку полем `mark` (імʼя
     значка зі списку ICONS; коментатор не знає, що це за канал). Без `setAudience` (превʼю, будь-який інший хост) `mark` порожній і розмітка
     лишається байт у байт як була. */
  function cselHTML(inner, mark) {
    return '<div class="csel">' + (mark ? '<span class="cagent" aria-hidden="true">' + icon(mark, 16) + '</span>' : '') + inner + '</div>';
  }

  /* Пін агента — силует логотипа (спека пінів 2.1): номер у тілі (є завжди, і в каналі без команди), ширина під номер
     (logoPinWidth: 24, 30, 36). Під ним два шари одного контуру: кільце вибору (.lgr, видно лише в .sel) і заливка (.lgf) з кільцем
     паперу знизу (paint-order) — тон і стани дає CSS (.pin.lg). Висота 24 — як у бульбашки; на телефоні CSS масштабує висоту,
     ширина йде за нею. */
  function logoPinSVG(label) {
    const w = logoPinWidth(label, 24), d = logoPinPath(w, 24);
    return '<svg class="lgs" width="' + w + '" height="24" viewBox="0 0 ' + w + ' 24" aria-hidden="true">'
      + '<path class="lgr" d="' + d + '"/><path class="lgf" d="' + d + '"/></svg>';
  }

  /* Номер підказки піна агента — силует логотипа 20 px, як .ds-bubble--agent (спека пінів 3.1): ширина під номер (20, 25, 30). */
  function bubbleSVG(label) {
    const w = logoPinWidth(label, 20);
    return '<svg width="' + w + '" height="20" viewBox="0 0 ' + w + ' 20" aria-hidden="true"><path d="' + logoPinPath(w, 20) + '"/></svg>';
  }
  /* Тони піна «Тут» (B2b): пачка — порожній контур; у роботі — чорнило з живою зеленою крапкою; зроблено — приглушений з галочкою до наступної відправки; бурштин «чекає» лишається
     в основному STYLE. Правила приходять ОКРЕМИМ <style data-cl-tones> і лише коли хост вперше передав ці списки в setPinState: без хоста розмітка й STYLE байт-у-байт ті самі
     (золоті еталони). --po — копія токена ДС --ds-ok у hex (як --pp, --pi, --pa; копію звіряє tests/commenter-pin-palette.test.mjs). */
  const TONE_CSS = `
    .root{--po:#6CD092}
    .pin.batch{color:var(--pi)}
    .pin.batch:not(.lg){background:none;box-shadow:inset 0 0 0 1.5px var(--pi),0 0 0 1.5px var(--pp)}
    .pin.work{color:var(--pp)}
    .pin.work:not(.lg){background:var(--pi);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.work::after{content:"";position:absolute;top:-2px;right:-2px;width:7px;height:7px;border-radius:50%;background:var(--po);box-shadow:0 0 0 1.5px var(--pp)}
    .pin.done{color:color-mix(in srgb,var(--pi) 55%,var(--pp))}
    .pin.done:not(.lg){background:var(--pp)}
    .pin.batch.sel:not(.lg),.pin.work.sel:not(.lg),.pin.done.sel:not(.lg){box-shadow:0 0 0 2px var(--pp),0 0 0 3.5px var(--pt),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.done::before{content:"";position:absolute;z-index:1;top:-1px;right:-1px;width:2.5px;height:5px;box-sizing:border-box;border:solid var(--pi);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
    .pin.lg.batch .lgf{fill:none;stroke:var(--pi);stroke-width:1.5px}
    .pin.lg.work .lgf{fill:var(--pi)}
    .pin.lg.done .lgf{fill:var(--pp);stroke:var(--pi);stroke-width:1.5px}
    @media (prefers-reduced-motion:no-preference){.pin.work::after{animation:cl-live 1.6s ease-in-out infinite}}
    @keyframes cl-live{50%{opacity:.35}}
  `;


  const STYLE = `
    :host{all:initial}
    *{box-sizing:border-box;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
    .root{position:fixed;inset:0;pointer-events:none;z-index:2147483000;
      --s1:#15181D;--s2:#1B1F26;--s3:#232830;--line:#2A2F38;--line2:#39414C;
      --hi:#F4F6F9;--mid:#A2A9B2;--lo:#6E7681;--white:#fff;--onwhite:#14171C;
      --open:#FBBC55;--openbg:rgba(251,188,85,.13);--ok:#6AD09D;--okbg:rgba(106,208,157,.13);
      --bad:#F37373;--badbg:rgba(243,115,115,.13);--r:12px;--rsm:8px;color:var(--hi);
      --pp:#FDFDFD;--pi:#181818;--pa:#EFBA64}
    .root svg{display:block}
    /* Пін (спека пінів, 2): бульбашка, гострий нижній лівий кут якої стоїть у точці коментаря. Тон — скільки пін просить
       уваги: папір — прочитано; чорнило — нове для тебе (fresh) або агентський (agent — силует логотипа, .lg); бурштин — агент
       чекає відповіді (ask). --pp, --pi, --pa — копія токенів ДС --ds-pin-paper, --ds-pin-ink, --ds-warn у hex (принцип 6:
       своя палітра; копію звіряє tests/commenter-pin-palette.test.mjs). Стан дає хост (setPinState); без нього — папір. */
    .pin{--pt:var(--pi);position:fixed;transform:translate(0,-100%);transform-origin:0 100%;display:flex;align-items:center;
      justify-content:center;gap:2px;min-width:24px;height:24px;padding:0 5px;border-radius:12px 12px 12px 2px;
      background:var(--pp);color:var(--pi);font-weight:600;font-size:12px;line-height:1;font-variant-numeric:tabular-nums;
      box-shadow:0 0 0 1px rgba(0,0,0,.1),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3);
      pointer-events:auto;cursor:pointer;transition:transform .16s ease-out,background-color .32s ease-out,color .32s ease-out}
    .pin:hover{transform:translate(0,-100%) scale(1.08)}
    .pin .ic{flex:none;width:14px;height:14px}
    .pin.fresh,.pin.agent{background:var(--pi);color:var(--pp);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.ask{--pt:var(--pa);background:var(--pa);color:var(--pi);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.sel,.pin.sel:hover{transform:translate(0,-100%) scale(1.17);box-shadow:0 0 0 2px var(--pp),0 0 0 3.5px var(--pt),0 6px 16px -4px rgba(0,0,0,.3)}
    /* Пін агента — силует логотипа з номером у тілі (спека пінів 2.1). У точці коментаря — кінчик хвоста: --tip від лівого краю
       (76.98 з 283 висоти), низ; тут і центр ховеру й вибору. Висота --lh, тіло з номером --lb (255.6 з 283). Тон — заливка .lgf
       (чорнило; бурштин, коли агент чекає), кільце паперу 1.5 px — її обвідка під заливкою; вибір — папір 2 px і кільце тону .lgr. */
    .pin.lg{--tip:6.53px;--lh:24px;--lb:21.68px;display:grid;min-width:0;height:auto;padding:0;border-radius:0;background:none;
      box-shadow:none;transform:translate(calc(0px - var(--tip)),-100%);transform-origin:var(--tip) 100%;
      filter:drop-shadow(0 1px 1px rgba(0,0,0,.2)) drop-shadow(0 4px 5px rgba(0,0,0,.22))}
    .pin.lg:hover{transform:translate(calc(0px - var(--tip)),-100%) scale(1.08)}
    .pin.lg.sel,.pin.lg.sel:hover{transform:translate(calc(0px - var(--tip)),-100%) scale(1.17);box-shadow:none}
    .pin.lg>*{grid-area:1/1}
    .pin.lg .lgs{width:auto;height:var(--lh);overflow:visible}
    .pin.lg .lgf{fill:var(--pi);stroke:var(--pp);stroke-width:3px;stroke-linejoin:round;paint-order:stroke;transition:fill .32s ease-out}
    .pin.lg.ask .lgf{fill:var(--pa)}
    .pin.lg .lgr{display:none;fill:none;stroke:var(--pt);stroke-width:7px;stroke-linejoin:round}
    .pin.lg.sel .lgr{display:inline}
    .pin.lg.sel .lgf{stroke-width:4px}
    .pin.lg>span{align-self:start;display:flex;align-items:center;justify-content:center;height:var(--lb)}
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
    /* Режим «полотно» (T-45): позицію несе обгортка .cp (transform на кожен кадр
       камери, без transition), ховер лишається за самим .pin. */
    .cp{position:fixed;left:0;top:0;pointer-events:none}
    .root.canvas .cp .pin{position:static;pointer-events:auto}
    .root.canvas .pin.off{min-width:0;height:20px;padding:0 8px;border-radius:10px;font-size:11px;
      box-shadow:0 0 0 1px rgba(0,0,0,.12),0 1px 2px rgba(0,0,0,.18);transform:translate(0,-130%);transform-origin:50% 50%;white-space:nowrap}
    .root.canvas .pin.off:hover{transform:translate(0,-130%) scale(1.06)}
    /* Кластер — один пін: гліф коментаря й кількість; тон — найгучніший серед учасників. */
    .root.canvas .pin.cluster .ic{width:12px;height:12px}
    .clhov{position:fixed;left:0;top:0;display:none;pointer-events:none;border:2px solid #181818;border-radius:3px;
      box-shadow:0 0 0 3px rgba(253,253,253,.55);box-sizing:border-box}
    .root.canvas .mode[data-mode="text"],.root.canvas .mode[data-mode="multi"],.root.canvas .mode[data-mode="area"],
    .root.canvas .mfreeze{display:none}
    .root.canvas .panel{top:var(--cl-top,0px);height:calc(100% - var(--cl-top,0px))}
    .root.canvas .panel,.root.canvas .compose{cursor:auto;user-select:text;-webkit-user-select:text}
    .modes{position:fixed;left:50%;bottom:4px;transform:translateX(-50%);opacity:0;pointer-events:none;
      display:flex;gap:3px;align-items:center;background:var(--s1);border:1px solid var(--line2);border-radius:12px;padding:4px;
      z-index:2147483250;box-shadow:0 24px 60px rgba(0,0,0,.6);transition:opacity .2s ease,bottom .2s ease}
    .modes.shift{left:calc(50% - 186px)}
    .modes.show{opacity:1;bottom:20px;pointer-events:auto}
    .modes .mode{font:600 12px/1 inherit;border-radius:8px;padding:8px 12px;cursor:pointer;display:inline-flex;align-items:center;gap:7px;
      border:0;background:transparent;color:var(--mid);transition:background .12s,color .12s}
    .modes .mode svg{width:15px;height:15px}
    .modes .mode:hover{background:var(--s3);color:var(--hi)}
    .modes .mode.active{background:var(--white);color:var(--onwhite)}
    /* Freeze is a toggle, not one of the modes — separate it and give it its own
       on-state so it never reads as "the selected mode". */
    .modes .mfreeze{margin-left:3px;border-left:1px solid var(--line2);border-radius:0 8px 8px 0;padding-left:13px}
    .modes .mfreeze.on{color:var(--open)}
    .modes .mfreeze.on:hover{background:var(--openbg);color:var(--open)}
    .mcompose{position:fixed;right:20px;bottom:80px;width:300px;display:none;flex-direction:column;
      background:var(--s1);border:1px solid var(--line2);border-radius:var(--r);padding:12px;pointer-events:auto;
      z-index:2147483250;box-shadow:0 24px 60px rgba(0,0,0,.6);transition:right .2s ease}
    .mcompose.show{display:flex}
    .mcompose.shift{right:378px}
    .mchead{font-size:12px;color:var(--mid);margin-bottom:8px;display:flex;align-items:center;gap:6px}
    .mchead svg{width:14px;height:14px}
    .mchead b{color:var(--hi);font-variant-numeric:tabular-nums}
    .mcta{width:100%;height:70px;resize:none;background:var(--s2);color:var(--hi);border:1px solid var(--line);border-radius:var(--rsm);padding:9px 10px;font:14px/1.5 inherit;outline:none}
    .mcta::placeholder{color:var(--lo)}
    .mcta:focus{border-color:var(--line2)}
    .mcompose .row{display:flex;gap:8px;margin-top:10px;justify-content:flex-end}
    .mcompose .row button{font:600 13px/1 inherit;border-radius:var(--rsm);padding:9px 13px;cursor:pointer;border:1px solid var(--line2);background:transparent;color:var(--mid);display:inline-flex;align-items:center;gap:7px}
    .mcompose .row button:hover{background:var(--s3);color:var(--hi)}
    .mcompose .row button svg{width:14px;height:14px}
    .mcompose .row .primary{background:var(--white);border-color:var(--white);color:var(--onwhite)}
    .mcompose .row .primary:hover{background:#e7eaef}
    .clarea{position:fixed;border:2px dashed var(--open);background:var(--openbg);z-index:2147483000;pointer-events:none;border-radius:6px}
    .mtag{font-size:10.5px;font-weight:600;color:var(--mid);background:var(--s3);border:1px solid var(--line);border-radius:999px;padding:2px 8px;display:inline-flex;align-items:center;gap:4px}
    .mtag svg{width:12px;height:12px}
    .handle{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:2147483200;pointer-events:auto;cursor:pointer;
      display:flex;flex-direction:column;align-items:center;gap:9px;border:0;border-radius:16px 0 0 16px;
      background:var(--white);color:var(--onwhite);padding:16px 11px;
      box-shadow:-8px 0 28px rgba(0,0,0,.45);transition:right .2s ease,transform .2s ease,background .12s,padding .12s}
    .handle:hover{transform:translateY(-50%) translateX(-4px);padding-left:15px}
    .handle:active{transform:translateY(-50%) translateX(-1px)}
    .handle.shift{right:372px}
    .handle svg{width:18px;height:18px}
    .handle .hlabel{writing-mode:vertical-rl;transform:rotate(180deg);font:600 12px/1 inherit;letter-spacing:.03em}
    .handle.active{background:var(--open)}
    .handle.active:hover{background:#f6c877}
    .cbadge{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;
      border-radius:999px;background:var(--onwhite);color:var(--white);font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}
    .handle.active .cbadge{background:rgba(20,23,28,.22);color:var(--onwhite)}
    .pins.hide{display:none}
    .panel{position:fixed;top:0;right:0;width:372px;height:100%;background:var(--s1);border-left:1px solid var(--line);
      pointer-events:auto;display:flex;flex-direction:column;transform:translateX(100%);transition:transform .2s ease;z-index:2147483150}
    .panel.show{transform:none}
    .head{padding:16px 14px 14px 18px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}
    .head .ttl{font-size:15px;font-weight:600;letter-spacing:-.01em}
    .count{font-size:12px;font-weight:600;color:var(--mid);background:var(--s3);border-radius:999px;padding:2px 9px;font-variant-numeric:tabular-nums}
    .head .eye{margin-left:auto}
    .iconbtn{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;cursor:pointer;background:transparent;border:1px solid transparent;color:var(--mid);transition:background .12s,color .12s;padding:0}
    .iconbtn:hover{background:var(--s3);color:var(--hi)}
    .iconbtn svg{width:17px;height:17px}
    .toolbar{display:flex;gap:8px;align-items:center;padding:12px 14px 4px}
    .searchwrap{flex:1;display:flex;align-items:center;gap:8px;background:var(--s2);border:1px solid var(--line);border-radius:var(--rsm);padding:0 10px;transition:border-color .12s}
    .searchwrap:focus-within{border-color:var(--line2)}
    .searchwrap .si{color:var(--lo);display:flex}
    .searchwrap .si svg{width:16px;height:16px}
    .search{flex:1;background:none;border:0;outline:none;color:var(--hi);font:14px inherit;padding:9px 0}
    .search::placeholder{color:var(--lo)}
    .searchx{background:none;border:0;color:var(--mid);cursor:pointer;padding:0 2px;display:flex}
    .searchx[hidden]{display:none}
    .searchx svg{width:15px;height:15px}
    .searchx:hover{color:var(--hi)}
    .sort{cursor:pointer;font:600 12px/1 inherit;white-space:nowrap;border:1px solid var(--line2);background:transparent;color:var(--mid);border-radius:var(--rsm);padding:9px 11px}
    .sort:hover{background:var(--s3);color:var(--hi)}
    .tabs{display:flex;gap:2px;background:var(--s2);border:1px solid var(--line);border-radius:10px;padding:3px;margin:12px 14px 6px}
    /* The OPTIONAL audience row sits right above the Open/Closed one and
       borrows its whole look; only the gap to the row below is its own. */
    /* Аудиторія — НЕ фільтр. До 02.09.2026 вона стояла рядком «.tabs» над
       «Open/Closed» і виглядала дослівно як він: дві однакові пари пілюль,
       і сказати, котра з них аудиторія, було неможливо (скріншот власника).
       Тепер вона в шапці, поруч із заголовком, і відрізняється трьома
       речами одразу: іншим місцем, іншим кольором активного стану
       («--open», власний акцент віджета, проти білого у фільтра) і
       АСИМЕТРІЄЮ — назву показує лише активна. Остання й робить стан
       «максимально очевидним»: у смузі завжди читається ім'я поточної
       аудиторії, а друга є голою іконкою, по якій клікають. */
    .head .auds{display:flex;gap:2px;background:var(--s3);border:1px solid var(--line);
      border-radius:999px;padding:2px;flex:none}
    /* 28px — не стиль, а підлога: правило проєкту «жодна ціль не менша за
       28px по короткій стороні». Власник просив «маленький такий перемикач»,
       і 28 лишає його малим (значкові кнопки шапки — 34, вкладки фільтра —
       32), але вже влучним. Разом із «padding:2px» і рамкою обгортки це дає
       рівно 34px — тобто рядок аудиторій стає однієї висоти зі значковими
       кнопками поруч, і шапка не розʼїжджається. */
    .head .aud{display:inline-flex;align-items:center;gap:5px;height:28px;min-width:28px;
      justify-content:center;padding:0 8px;
      border:0;border-radius:999px;background:transparent;color:var(--mid);cursor:pointer;
      font:600 11px/1 inherit;transition:background .12s,color .12s}
    .head .aud:hover{color:var(--hi)}
    .head .aud .ic{width:14px;height:14px;display:block;flex:none}
    .head .aud .aud-t{display:none}
    .head .aud.active{background:var(--open);color:var(--onwhite)}
    .head .aud.active .aud-t{display:inline}
    .tab{flex:1;cursor:pointer;font:600 12px/1 inherit;padding:8px 6px;border-radius:7px;border:0;background:transparent;color:var(--mid);transition:color .12s}
    .tab:hover{color:var(--hi)}
    .tab.active{background:var(--white);color:var(--onwhite);box-shadow:0 1px 2px rgba(0,0,0,.4)}
    .tab.active:hover{color:var(--onwhite)}
    .list{overflow:auto;padding:10px 14px 20px;flex:1}
    .sect{color:var(--lo);font-size:11px;text-transform:uppercase;letter-spacing:.08em;margin:8px 4px 4px}
    .empty{color:var(--mid);font-size:12.5px;line-height:1.5;padding:10px 4px}
    .cl-prev{margin-top:10px;border-top:1px solid var(--line)}
    .cl-prev>summary{cursor:pointer;list-style:none;padding:9px 4px;font-size:11.5px;font-weight:600;color:var(--mid);display:flex;align-items:center;gap:6px}
    .cl-prev>summary::-webkit-details-marker{display:none}
    .cl-prev>summary svg{width:13px;height:13px}
    .cl-prev-item{padding:8px;margin:4px 0;background:var(--s3);border:1px solid var(--line);border-radius:9px}
    .cl-prev-meta{font-size:10.5px;color:var(--mid);margin-bottom:4px}
    .cl-prev-text{font-size:12.5px;line-height:1.45;margin-bottom:8px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
    .cl-carry{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;padding:5px 10px}
    .cl-carry svg{width:13px;height:13px}
    .c{position:relative;border:1px solid var(--line);border-radius:var(--r);padding:12px 13px;margin-bottom:10px;background:var(--s2);
      cursor:pointer;transition:border-color .12s,background .12s,box-shadow .12s}
    .c:hover{border-color:var(--line2);background:#1e232b;box-shadow:0 0 0 1px rgba(255,255,255,.03)}
    .jump{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;color:var(--lo);cursor:pointer;transition:background .12s,color .12s}
    .jump:hover{background:var(--s3);color:var(--hi)}
    .jump svg{width:15px;height:15px}
    [data-tip]{position:relative}
    [data-tip]::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%) translateY(3px);
      background:#0B0D10;color:var(--hi);border:1px solid var(--line2);border-radius:7px;padding:5px 9px;font:600 11px/1.1 inherit;white-space:nowrap;
      opacity:0;pointer-events:none;transition:opacity .12s ease,transform .12s ease;z-index:2147483300;box-shadow:0 8px 22px rgba(0,0,0,.5)}
    [data-tip]:hover::after{opacity:1;transform:translateX(-50%) translateY(0)}
    .jump[data-tip]::after,.head [data-tip]::after{bottom:auto;top:calc(100% + 6px);left:auto;right:0;transform:translateY(-3px)}
    .jump[data-tip]:hover::after,.head [data-tip]:hover::after{transform:translateY(0)}
    .c .shot{display:block;margin-top:10px;max-width:100%;border:1px solid var(--line);border-radius:9px;cursor:zoom-in}
    .c .otherpage{display:inline-flex;align-items:center;gap:5px;margin-top:8px;font-size:11.5px;color:var(--open)}
    .c .otherpage svg{width:13px;height:13px}
    .c .offscreen{display:flex;align-items:flex-start;gap:6px;margin-top:8px;font-size:11.5px;line-height:1.4;color:var(--lo)}
    .c .offscreen svg{width:13px;height:13px;flex:none;margin-top:2px}
    .c .top{display:flex;align-items:center;gap:8px;margin-bottom:8px}
    .seq{min-width:22px;height:20px;padding:0 6px;border-radius:6px;background:var(--white);color:var(--onwhite);font:800 10.5px/1 inherit;display:grid;place-items:center;flex:none;font-variant-numeric:tabular-nums}
    .c .who{font-weight:600;font-size:13px;color:var(--hi)}
    .badge{margin-left:auto;font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;display:inline-flex;align-items:center;gap:5px}
    .badge .d{width:6px;height:6px;border-radius:50%}
    .badge.open{background:var(--openbg);color:var(--open)}
    .badge.open .d{background:var(--open)}
    .badge.resolved{background:var(--okbg);color:var(--ok)}
    .badge.resolved .d{background:var(--ok)}
    .c .body{font-size:13.5px;line-height:1.5;color:#dbe0e7}
    .c .meta{color:var(--lo);font-size:11.5px;margin-top:9px;font-variant-numeric:tabular-nums}
    .c .when{color:var(--lo);font-size:11.5px;margin-top:4px;display:flex;align-items:center;gap:5px}
    .c .vptag{color:var(--lo)}
    .c .when svg{width:12px;height:12px}
    .c .acts{display:flex;gap:6px;margin-top:11px}
    .c .acts button{width:30px;height:30px;border-radius:7px;cursor:pointer;border:1px solid transparent;background:transparent;color:var(--mid);display:grid;place-items:center;padding:0;transition:background .12s,border-color .12s,color .12s}
    .c .acts button svg{width:15px;height:15px}
    .c .acts button:hover{background:var(--s3);color:var(--hi)}
    .c .acts .ghost{border-color:var(--line2)}
    .c .acts .primary{background:var(--white);border-color:var(--white);color:var(--onwhite)}
    .c .acts .primary:hover{background:#e7eaef}
    .c .acts .danger:hover{background:var(--badbg);color:var(--bad);border-color:transparent}
    .csel{font-size:12.5px;line-height:1.45;color:var(--mid);border-left:2px solid var(--open);background:rgba(251,188,85,.08);border-radius:0 6px 6px 0;padding:6px 10px;font-style:italic}
    .c .csel{margin-top:8px}
    .compose .csel{margin-bottom:10px}
    .cagent{display:inline-block;margin-right:6px;vertical-align:-3px;color:var(--hi,var(--mid))}
    .clmark{background:rgba(251,188,85,.32);color:var(--hi);border-radius:2px;padding:0 1px}
    .editform textarea.editta{width:100%;height:72px;resize:vertical;background:var(--s2);color:var(--hi);border:1px solid var(--line);border-radius:var(--rsm);padding:9px 10px;font:14px/1.5 inherit;margin-bottom:8px;outline:none}
    .editform textarea.editta:focus{border-color:var(--line2)}
    .c.hist{opacity:.72}
    .c.hist:hover{opacity:1}
    @keyframes cl-flash{0%{box-shadow:0 0 0 2px var(--white),0 0 20px rgba(255,255,255,.35);border-color:var(--white)}100%{box-shadow:none}}
    .c.flash{animation:cl-flash 1.3s ease}
    .compose{position:fixed;width:290px;background:var(--s1);border:1px solid var(--line2);border-radius:var(--r);padding:12px;
      box-shadow:0 24px 60px rgba(0,0,0,.6);pointer-events:auto;z-index:2147483100}
    .compose textarea{width:100%;height:70px;resize:none;background:var(--s2);color:var(--hi);border:1px solid var(--line);border-radius:var(--rsm);padding:9px 10px;font:14px/1.5 inherit;outline:none}
    .compose textarea::placeholder{color:var(--lo)}
    .compose textarea:focus{border-color:var(--line2)}
    .compose .row{display:flex;gap:8px;margin-top:10px;justify-content:flex-end}
    .compose .caud{display:flex;gap:6px;margin-top:8px}
    .compose .caud-b{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:0 10px;border-radius:var(--rsm);border:1px solid var(--line);background:var(--s2);color:var(--lo);font:12px/1 inherit;cursor:pointer}
    .compose .caud-b[aria-pressed="true"]{border-color:var(--line2);color:var(--hi)}
    .compose .caud-note{min-height:0;margin-top:4px;font-size:11px;color:var(--lo)}
    .compose .caud-note:empty{display:none}
    .mcompose .caud{display:flex;gap:6px;margin-top:8px}
    .mcompose .caud-b{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:0 10px;border-radius:var(--rsm);border:1px solid var(--line);background:var(--s2);color:var(--lo);font:12px/1 inherit;cursor:pointer}
    .mcompose .caud-b[aria-pressed="true"]{border-color:var(--line2);color:var(--hi)}
    .mcompose .caud-note{min-height:0;margin-top:4px;font-size:11px;color:var(--lo)}
    .mcompose .caud-note:empty{display:none}
    .compose button{font:600 13px/1 inherit;border-radius:var(--rsm);padding:9px 13px;cursor:pointer;border:1px solid var(--line2);background:transparent;color:var(--mid);display:inline-flex;align-items:center;gap:7px}
    .compose button:hover{background:var(--s3);color:var(--hi)}
    .compose button svg{width:14px;height:14px}
    .compose button.primary{background:var(--white);border-color:var(--white);color:var(--onwhite)}
    .compose button.primary:hover{background:#e7eaef}
    .cllb{position:fixed;inset:0;background:rgba(6,7,9,.86);z-index:2147483400;display:flex;align-items:center;justify-content:center;padding:32px;pointer-events:auto;cursor:zoom-out}
    .cllb img{max-width:92vw;max-height:92vh;border-radius:10px;border:1px solid var(--line2);box-shadow:0 30px 90px rgba(0,0,0,.7)}
    .pfoot{display:flex;align-items:center;gap:7px;padding:9px 14px;border-top:1px solid var(--line);font-size:11.5px;color:var(--lo);flex:none}
    .pfoot kbd{font:700 10px/1 inherit;background:var(--s2);border:1px solid var(--line2);border-bottom-width:2px;border-radius:5px;padding:3px 6px;color:var(--mid)}
    /* Підказка піна (спека пінів 2.7): картка коментаря ДС на плаваючій поверхні — номер бульбашкою в тоні й формі цього піна,
       автор, текст у чотири рядки. Свої hex-копії токенів ДС (принцип 6): --ov — --ds-bg-overlay, --f1 — --ds-fg-1, рамка —
       --ds-line-1 (fg-1 на 10 %), тінь — --ds-e-2; копію звіряє tests/commenter-pin-palette.test.mjs. Рух — як у тултіпа ДС:
       лише прозорість (крок 1). */
    .pinpop{--ov:#222222;--f1:#f3f3f3;position:fixed;max-width:260px;display:grid;gap:4px;padding:12px;border-radius:10px;background:var(--ov);color:var(--f1);
      box-shadow:inset 0 1px 0 0 rgba(255,255,255,.06),0 10px 28px -6px rgba(0,0,0,.55),0 2px 6px -2px rgba(0,0,0,.35),inset 0 0 0 1px rgba(243,243,243,.1);
      font-size:13px;line-height:18px;z-index:2147483260;pointer-events:none;opacity:0;transition:opacity .1s cubic-bezier(.2,.8,.2,1)}
    .pinpop.show{opacity:1}
    .pinpop .pptop{display:flex;align-items:center;gap:6px;min-width:0}
    .pinpop .who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
    .pinpop .ppbody{overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
    /* Номер — копія .ds-bubble (спека пінів 3.1), 20 px: кругла з гострим нижнім лівим кутом; .lg — силует логотипа, номер у тілі. */
    .pinpop .bub{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 3px;
      border-radius:999px 999px 999px 2px;background:var(--pp);color:var(--pi);box-shadow:inset 0 0 0 1px rgba(24,24,24,.1);
      font-size:11px;line-height:14px;font-weight:600;font-variant-numeric:tabular-nums}
    .pinpop .bub.ink{background:var(--pi);color:var(--pp);box-shadow:0 0 0 1.5px var(--pp)}
    .pinpop .bub.ask{background:var(--pa);box-shadow:0 0 0 1.5px var(--pp)}
    .pinpop .bub.lg{display:inline-grid;min-width:0;padding:0;border-radius:0;background:none;box-shadow:none}
    .pinpop .bub.lg>*{grid-area:1/1;overflow:visible}
    .pinpop .bub.lg path{fill:var(--pp);stroke:rgba(24,24,24,.1);stroke-width:1px;stroke-linejoin:round;paint-order:stroke}
    .pinpop .bub.lg.ink path{fill:var(--pi);stroke:var(--pp);stroke-width:3px}
    .pinpop .bub.lg.ask path{fill:var(--pa);stroke:var(--pp);stroke-width:3px}
    .pinpop .bub.lg>span{align-self:start;display:flex;align-items:center;justify-content:center;height:18.06px}

    /* Controls that only exist on touch / narrow screens are hidden by default. */
    .modes .mstop{display:none}
    .sheetpeek{display:none}
    .sheetgrab{display:none}
    .sheetscrim{display:none}

    /* ---- Mobile / narrow screens (≤640px) ----------------------------------
       One round comment FAB starts/stops commenting; the mode bar gains a
       second "Show comments" row that pulls the review panel up as a bottom
       sheet. Nothing else sits on the page. Desktop layout is untouched. */
    @media (max-width:640px){
      /* Review panel → bottom sheet (slides up from the bottom). */
      .panel{top:auto;bottom:0;left:0;right:0;width:100%;height:86vh;border-left:0;
        border-top:1px solid var(--line);border-radius:18px 18px 0 0;transform:translateY(100%);
        box-shadow:0 -18px 50px rgba(0,0,0,.55)}
      /* base .panel.show{transform:none} lands it fully open at the bottom */
      .pfoot{display:none}                              /* “C to comment” hint — no key on touch */

      .sheetgrab{display:block;flex:none;width:38px;height:4px;border-radius:999px;
        background:var(--line2);margin:9px auto 3px;cursor:pointer}

      /* Dim, tap-to-close scrim behind the open sheet (sits above the mode bar). */
      .sheetscrim{position:fixed;inset:0;background:rgba(6,7,9,.5);z-index:2147483255;
        opacity:0;pointer-events:none;transition:opacity .2s ease}
      .panelopen .sheetscrim{display:block;opacity:1;pointer-events:auto}
      .panel{z-index:2147483260}                        /* sheet above the scrim & mode bar */

      /* One round icon-only FAB: tap to start/stop commenting. */
      .handle{top:auto;bottom:calc(18px + env(safe-area-inset-bottom));right:16px;transform:none;
        width:56px;height:56px;padding:0;gap:0;justify-content:center;border-radius:999px;
        box-shadow:0 10px 28px rgba(0,0,0,.5)}
      .handle:hover{transform:none;padding:0}
      .handle:active{transform:scale(.94)}
      .handle.shift{right:16px}                         /* ignore desktop side-shift */
      .handle svg{width:23px;height:23px}
      .handle .hlabel{display:none}                     /* icon-only on mobile */
      .handle .cbadge{position:absolute;top:-4px;right:-4px}

      .arming .handle{display:none}                     /* while commenting, the mode bar takes over */
      .panelopen .handle{opacity:0;pointer-events:none}

      .modes{left:12px;right:12px;transform:none;bottom:calc(12px + env(safe-area-inset-bottom));
        flex-wrap:wrap}                                  /* modes on row 1, "Show comments" on row 2 */
      .modes.show{bottom:calc(12px + env(safe-area-inset-bottom))}
      .modes.shift{left:12px}
      .modes .mode{flex:1;justify-content:center;padding:12px 6px;font-size:12.5px}
      .modes .mode[data-mode="area"]{display:none}      /* drag-select doesn't map to touch */
      .modes .mstop{display:inline-flex;flex:0 0 auto}

      /* Second row of the mode bar: Freeze toggle + "Show comments" (pulls up the
         review sheet). Modes and Done stay on row 1. */
      .sheetpeek{display:inline-flex;align-items:center;justify-content:center;gap:7px;
        flex:1 1 55%;margin-top:4px;padding:11px 6px;cursor:pointer;
        border:0;border-top:1px solid var(--line);background:transparent;color:var(--mid);
        font:600 12.5px/1 inherit;border-radius:0 0 9px 0;transition:background .12s,color .12s}
      .sheetpeek:hover{background:var(--s3);color:var(--hi)}
      .sheetpeek svg{width:15px;height:15px}
      .modes .mfreeze{flex:1 1 35%;margin:4px 0 0;padding:11px 6px;
        border:0;border-top:1px solid var(--line);border-radius:0 0 0 9px}

      /* Composers dock above the (now two-row) mode bar, so their action
         buttons never hide behind it. */
      .mcompose{left:12px;right:12px;width:auto;bottom:calc(126px + env(safe-area-inset-bottom))}
      .mcompose.shift{right:12px}
      .mcta{font-size:16px}                             /* ≥16px avoids iOS auto-zoom */

      .compose{left:12px !important;right:12px !important;width:auto !important;
        top:auto !important;bottom:calc(126px + env(safe-area-inset-bottom)) !important}
      .compose textarea{font-size:16px}

      .search{font-size:16px}
      .pin{min-width:30px;height:30px;border-radius:15px 15px 15px 2px}   /* larger tap target */
      .pin.lg{--tip:8.16px;--lh:30px;--lb:27.1px}                         /* those 30 px for the logo: tip and body scale with it */
    }
    .root.hosted .handle,.root.hosted .panel,.root.hosted .sheetscrim,.root.hosted .sheetpeek,.root.hosted .modes{display:none !important}
  `;

  /* Вигляд форм від хоста (`host.theme`): окремий лист, що додається в тіньовий корінь ЛИШЕ коли тема прийнята (`_applyTheme`).
     `STYLE` не чіпаємо: без теми розмітка й правила — ті самі, що й були. Токени (`--s2`, `--sel`…) ставить на `.root` сама
     `_applyTheme`; запасні значення в `var()` — на випадок, коли хост дав не всі. Той самий вигляд — і для `.compose`, і
     для форми «Кілька» (`.mcompose`). */
  const THEME_STYLE = `
    .root.themed .compose,.root.themed .mcompose{--r:8px;--rsm:6px;width:300px;background:var(--s2);border:1px solid var(--line2);border-radius:var(--r);padding:10px;
      box-shadow:0 16px 44px rgba(0,0,0,.5);font-family:system-ui,sans-serif}
    .root.themed .compose *,.root.themed .mcompose *{font-family:system-ui,sans-serif}
    .root.themed .compose .csel{margin:0 0 8px;padding:0;border:0;background:none;border-radius:0;font-style:normal;font-size:11.5px;color:var(--dim,var(--lo));
      white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .root.themed .compose textarea::placeholder{color:var(--dim,var(--lo))}
    .root.themed .compose .csel code{font:11px ui-monospace,monospace;color:var(--mid);background:var(--s3);border:1px solid var(--line);border-radius:4px;padding:0 4px;margin-right:4px}
    .root.themed .compose .csel svg{display:inline-block;vertical-align:-2px}
    .root.themed .mchead{font-size:11.5px;color:var(--dim,var(--lo));margin-bottom:8px}
    .root.themed .compose textarea,.root.themed .mcta{height:72px;background:var(--s1);color:var(--hi);border:1px solid var(--line);border-radius:var(--rsm);padding:7px 8px;font-size:13px;line-height:1.45}
    .root.themed .compose textarea:focus,.root.themed .mcta:focus{border-color:var(--sel,var(--white))}
    .root.themed .compose .caud,.root.themed .mcompose .caud{gap:0;margin:0 0 10px;border:1px solid var(--line);border-radius:var(--rsm);overflow:hidden}
    .root.themed .compose .caud-b,.root.themed .mcompose .caud-b{flex:1;justify-content:center;min-height:28px;border:0;border-radius:0;background:none;color:var(--dim,var(--lo));font-size:12px}
    .root.themed .compose .caud-b+.caud-b,.root.themed .mcompose .caud-b+.caud-b{border-left:1px solid var(--line)}
    .root.themed .compose .caud-b[aria-pressed="true"],.root.themed .mcompose .caud-b[aria-pressed="true"]{background:var(--sel-tint-2,rgba(255,255,255,.12));color:var(--hi)}
    .root.themed .compose .caud-note,.root.themed .mcompose .caud-note{color:var(--dim,var(--lo))}
    .root.themed .compose .row,.root.themed .mcompose .row{gap:6px;margin-top:10px}
    .root.themed .compose .row button,.root.themed .mcompose .row button{height:28px;padding:0 12px;border-radius:var(--rsm);font:500 12px/1 system-ui,sans-serif;border:1px solid var(--line2);background:var(--s3);color:var(--hi)}
    .root.themed .compose .row button:hover,.root.themed .mcompose .row button:hover{background:var(--s4,var(--s3))}
    .root.themed .compose .row button.primary,.root.themed .mcompose .row button.primary{background:var(--sel,var(--white));border-color:var(--sel,var(--white));color:var(--on-sel,var(--onwhite));font-weight:600}
    .root.themed .compose .row button.primary:hover,.root.themed .mcompose .row button.primary:hover{background:var(--sel-hover,var(--sel,var(--white)))}
  `;
  /* Дозволені токени теми й підписи форми (`host.theme`, `host.labels`). */
  const THEME_KEYS = ['s1', 's2', 's3', 's4', 'line', 'line2', 'hi', 'mid', 'lo', 'dim', 'sel', 'sel-hover', 'sel-tint-2', 'on-sel', 'open', 'bad', 'local-pin'];
  const LABEL_KEYS = ['placeholder', 'cancel', 'submit', 'target', 'quote', 'area', 'multiTitle', 'clear', 'placeholderLocal', 'placeholderProject', 'submitLocal', 'submitProject'];

  /* ===========================================================================
   * 5. Controller
   * ========================================================================= */
  const CommentLayer = {
    version: '1.3.0',   // bump on release; exposed so hosts/self-hosters can check what they run
    _inited: false,
    /**
     * `opts.anchors` — режим «полотно» (T-45, Design Canvas «Огляд»). Без нього
     * поведінка рівно як до T-45: піни в DOM сторінки. З ним віджет живе в
     * документі оболонки і позицій у DOM не шукає — питає постачальника:
     *   mount: Element          куди покласти шар (прихований → шар прихований)
     *   active(): boolean       чи полотно зараз на екрані (клавіші лише тоді)
     *   place(comments)         → [{key, x, y, ids, cluster, vis}] екранні точки
     *   reveal(comment)         переліт камери до піна
     *   revealKey(key)          клік по кластеру
     *   subscribe(fn)           постачальник кличе fn() на кадр камери / зміну розкладки
     *   top(): number           (необовʼязково) верх полотна у вікні — нижче за смугу хоста
     *   hit(x, y)               (етап 2) ціль під курсором: {key, rect, fp, anchor, meta, …} | null
     *   armed(on)               (етап 2) режим коментування ввімкнено/вимкнено — хост гасить свій клік
     *   enrich(target)          (етап 2) → Promise<{fp, htmlSnapshot}|null>: повний відбиток і HTML
     *   shot(target)            (етап 2) → Promise<dataURL|null>: скриншот для картки
     * Межа та сама, що в Claude Design: полотно не знає про треди, віджет — про камеру.
     */
    init(opts = {}) {
      if (this._inited) return this;
      this.opts = opts;
      this.anchors = opts.anchors && typeof opts.anchors.place === 'function' ? opts.anchors : null;
      this.projectId = opts.projectId || 'default';
      this.target = (typeof opts.target === 'string' ? document.querySelector(opts.target) : opts.target) || document.body;
      this.store = opts.storage && typeof opts.storage === 'object' ? opts.storage : LocalStorageAdapter(this.projectId);
      this.user = opts.user || null;
      this.appVersion = opts.version != null ? opts.version : null;
      this.freeze = opts.freeze !== false;   // hold the host page still while commenting; opt out with freeze:false
      if (this.anchors) this.freeze = false;  // полотно — не сторінка: заморожувати нічого
      this.appLocal = !!opts.local;   // «Локальні · мені»: канал без команди — усі піни агента (силует логотипа з номером)
      /* Режим хоста (Deai 0.26.0): ручку й власну панель тримає ОБОЛОНКА; коментатор малює піни, форму й рядок режимів
         і повідомляє хоста колбеками (`onReady`/`onChange`/`onSelect`/`onMode`). Без `host` — поведінка як до 0.26.0. */
      this._hostOpts = opts.host && typeof opts.host === 'object' ? opts.host : null;
      this.comments = this.store.load();
      this._backupKey = 'comment-layer:backup:' + this.projectId;
      this._recoverBackup();          // resurrect anything a failed write left behind
      this._backfillSeq();            // give legacy comments a stable number too
      // Monotonic display numbering: remember the highest seq ever issued (per project,
      // in localStorage) so deleting a comment never frees its number for reuse.
      this._seqHighKey = 'comment-layer:seqmax:' + this.projectId;
      this._seqHigh = this.comments.reduce((m, c) => Math.max(m, (c.meta && c.meta.seq) || 0), 0);
      try { this._seqHigh = Math.max(this._seqHigh, parseInt(localStorage.getItem(this._seqHighKey) || '0', 10) || 0); } catch (e) {}
      this.commentMode = false;
      this._aimAud = null; this._aimCssNow = '';   // стартовий адресат прицілу (живий хост) і курсор, що зараз виставлено
      this.pending = null;
      this._buildUI();
      this._relocate();
      this._render();
      if (opts.autoDetectRegeneration) this._watch();
      // Live updates: re-render when the backing store reports external changes
      // (e.g. another reviewer added a comment) — no page reload needed.
      if (this.store.subscribe) this.store.subscribe((comments) => this._onExternalChange(comments));
      if (this.anchors) {
        // Полотно рухає камера, а не скрол: постачальник кличе нас на кожен її кадр.
        this.anchors.subscribe(() => { if (!this._dead) this._placePins(); });
      } else {
        window.addEventListener('scroll', () => this._placePins(), true);
        window.addEventListener('resize', () => this._placePins());
      }
      this._inited = true;
      this._emit('onReady');
      this._emitChange();
      return this;
    },

    // Merge an authoritative set from the store with any local-only (unsynced)
    // comments, then re-render. Never drops a local comment the server lacks yet.
    _onExternalChange(external) {
      // Знищений інстанс (оболонка перемкнула канал): сховище відписати нічим —
      // Supabase-адаптер `unsubscribe` не має, — тому гасимо тут.
      if (this._dead || !Array.isArray(external)) return;
      const byId = new Map(external.map((c) => [c.id, c]));
      // Keep a local comment the server lacks ONLY if it's still unsynced (pending).
      // A synced comment now absent was deleted elsewhere → let it go (live delete).
      for (const local of this.comments) {
        if (!local._pending) continue;
        const ext = byId.get(local.id);
        if (!ext) byId.set(local.id, local);
        // Сховище може показати пін ОПТИМІСТИЧНО, до підтвердження запису
        // (локальний адаптер сповіщає одразу в save). Позначку не губимо: інакше
        // впалий запис лишає пін поза бекапом — тільки в памʼяті вікна (fb 05.11.2026).
        else {
          ext._pending = true;
          // Відповіді «у польоті» (ще не підтверджені) не губимо: зовнішня копія може бути
          // без них. Локальна версія перекриває зовнішню з тим самим id, нова — додається.
          const mine = Array.isArray(local.replies) ? local.replies.filter((r) => r && r._pending) : [];
          if (mine.length) ext.replies = mergeReplies(ext.replies, mine);
          // Видалена «у польоті» відповідь не воскресає зі застарілої зовнішньої копії.
          const gone = Array.isArray(local._goneReplies) ? local._goneReplies : [];
          if (gone.length) {
            ext._goneReplies = gone;
            if (Array.isArray(ext.replies)) ext.replies = ext.replies.filter((r) => !(r && gone.indexOf(r.id) >= 0));
          }
        }
      }
      this.comments = [...byId.values()];
      this._seqHigh = this.comments.reduce((m, c) => Math.max(m, (c.meta && c.meta.seq) || 0), this._seqHigh || 0);
      this._relocate();
      this._render();
    },

    _buildUI() {
      const host = document.createElement('div');
      host.setAttribute('data-comment-layer', '');
      this._host = host;
      ((this.anchors && this.anchors.mount) || document.body).appendChild(host);
      const sh = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style'); style.textContent = STYLE; sh.appendChild(style);
      const root = document.createElement('div'); root.className = 'root' + (this.appLocal ? ' local' : '') + (this.anchors ? ' canvas' : '') + (this._hostOpts ? ' hosted' : ''); sh.appendChild(root);
      root.innerHTML = `
        <div class="pins"></div>
        <div class="pinpop"></div>
        <div class="modes">
          <button class="mode active" data-mode="element" title="Comment on one element">${icon('element')}Element</button>
          <button class="mode" data-mode="text" title="Select text and comment on it">${icon('text')}Text</button>
          <button class="mode" data-mode="multi" title="Pick several elements for one comment">${icon('multi')}Multi</button>
          <button class="mode" data-mode="area" title="Drag a region to comment on">${icon('area')}Area</button>
          <button class="mode mstop" title="Stop commenting">${icon('x', 15)}Done</button>
          <button class="mode mfreeze" title="Freeze the page — keep dropdowns, modals and tooltips open while you comment">${icon('freeze', 15)}Freeze</button>
          <button class="sheetpeek" title="Open comments" aria-label="Open comments">${icon('comment', 15)}<span class="speektxt">Show comments</span></button>
        </div>
        <div class="mcompose">
          <div class="mchead">${icon('multi', 14)}Comment on <b class="mccount">0</b> element(s)</div>
          <textarea class="mcta" placeholder="Leave a change request…"></textarea>
          <div class="mcaud"></div>
          <div class="row"><button class="mccancel">Clear</button><button class="primary mcsave">${icon('check')}Comment</button></div>
        </div>
        <button class="handle" title="Comment — open the panel">
          <span class="hicon">${icon('comment', 18)}</span>
          <span class="hlabel lbl">Comment</span>
          <span class="cbadge" hidden></span>
        </button>
        <div class="sheetscrim"></div>
        <div class="panel">
          <div class="sheetgrab" aria-hidden="true"></div>
          <div class="head">
            <span class="ttl">Comments</span><span class="count">0</span>
            ${audiencesHTML(this.opts.audiences, icon)}
            <button class="eye iconbtn" data-tip="Hide pins" aria-label="Hide pins">${icon('eyeOff')}</button>
            <button class="x iconbtn" data-tip="Close panel" aria-label="Close panel">${icon('x')}</button>
          </div>
          <div class="toolbar">
            <div class="searchwrap"><span class="si">${icon('search')}</span><input class="search" type="text" placeholder="Search — text, author, #5, date…"><button class="searchx" hidden title="Clear">${icon('x', 15)}</button></div>
            <button class="sort" title="Sort by date">↓ Newest</button>
          </div>
          <div class="tabs"><button class="tab tabOpen active" data-tab="open">Open</button><button class="tab tabClosed" data-tab="resolved">Closed</button></div>
          <div class="list"></div>
          <div class="pfoot"><kbd>C</kbd> to comment</div>
        </div>`;
      this._sh = root;
      this._pins = root.querySelector('.pins');
      this._pinpop = root.querySelector('.pinpop');
      this._panel = root.querySelector('.panel');
      this._list = root.querySelector('.list');
      this._fab = root.querySelector('.handle');       // right-edge pull tab (opens panel + arms commenting)
      this._toggleBtn = this._fab;
      this._cbadge = root.querySelector('.cbadge');
      // `.hlabel`, не `.lbl`: обидва класи висять на тому самому елементі
      // ручки, але `.lbl` — назва загальна, і будь-який новий підпис у
      // панелі міг би її позичити. Тоді цей пошук вертав би ЧУЖИЙ вузол
      // залежно від порядку розмітки, і «Comment»/«Stop» писалось би не
      // туди. `.hlabel` належить ручці одній.
      this._lbl = root.querySelector('.hlabel');
      this._total = root.querySelector('.count');
      this._tab = 'open';
      this._tabOpen = root.querySelector('.tabOpen');
      this._tabClosed = root.querySelector('.tabClosed');
      root.querySelectorAll('.tab[data-tab]').forEach((t) => {
        t.onclick = () => { this._tab = t.getAttribute('data-tab'); this._render(); };
      });
      /* Audience row — optional, see src/audiences.js. Wired by `data-aud`, and
         the Open/Closed sweep above is narrowed to `[data-tab]`: the two rows
         share a look, they must not share a handler. A plain `.tab` sweep would
         have made every audience click also set `this._tab` to `null` and reset
         the open/closed filter.
         The click only REPORTS — no re-render, no state kept here. Whatever the
         host does with the choice (Design Canvas reloads the frame in the other
         channel) rebuilds this panel from scratch, so `active` comes back from
         the host's own truth instead of a copy we would have to keep in step. */
      root.querySelectorAll('.auds [data-aud]').forEach((b) => {
        b.onclick = () => notifyAudience(this.opts.onAudience, b.getAttribute('data-aud'));
      });
      // Search + sort toolbar.
      this._query = '';
      this._sort = 'new'; // 'new' = newest first (by seq), 'old' = oldest first
      const search = root.querySelector('.search');
      const searchx = root.querySelector('.searchx');
      search.oninput = () => { this._query = search.value.trim().toLowerCase(); searchx.hidden = !search.value; this._render(); };
      searchx.onclick = () => { search.value = ''; this._query = ''; searchx.hidden = true; this._render(); search.focus(); };
      this._sortBtn = root.querySelector('.sort');
      this._sortBtn.onclick = () => {
        // cycle: newest → oldest → recently closed
        const was = this._sort;
        this._sort = this._sort === 'new' ? 'old' : this._sort === 'old' ? 'closed' : 'new';
        this._sortBtn.textContent = this._sort === 'new' ? '↓ Newest' : this._sort === 'old' ? '↑ Oldest' : '↺ Recent';
        // "recently closed" applies to the Closed list — show it, then put the tab
        // back where it was once the cycle moves off 'closed'.
        if (this._sort === 'closed') { this._tabWas = this._tab; this._tab = 'resolved'; }
        else if (was === 'closed') { this._tab = this._tabWas || 'open'; this._tabWas = null; }
        this._render();
      };
      this._pinsHidden = false;
      this._eye = root.querySelector('.eye');
      this._eye.onclick = () => this._togglePins();

      // Annotation modes: element (default) | text | multi | area, + animation pause.
      this._mode = 'element';
      this._multiSel = [];
      this._modesBar = root.querySelector('.modes');
      this._mcompose = root.querySelector('.mcompose');
      this._mcta = root.querySelector('.mcta');
      this._mccount = root.querySelector('.mccount');
      this._applyTheme();
      root.querySelectorAll('.mode:not(.mstop):not(.mfreeze)').forEach((b) => {
        b.onclick = () => this._pickMode(b.getAttribute('data-mode'));
      });
      // Mobile mode bar carries a "Done" button (the pull-tab is hidden while commenting).
      root.querySelector('.mstop').onclick = () => this._armComment(false);
      // Freeze toggle — shields the host page from the events that dismiss its own
      // overlays (see _shield). On by default; turn it off to operate the host UI.
      this._freezeBtn = root.querySelector('.mfreeze');
      this._freezeBtn.onclick = () => this._setFreeze(!this.freeze);
      this._setFreeze(this.freeze);   // reflect the initial state on the toggle
      root.querySelector('.mcsave').onclick = () => this._finishMulti();
      root.querySelector('.mccancel').onclick = () => this._clearMulti();
      this._mcta.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this._finishMulti(); } };
      // The pull tab toggles comment mode. Turning it ON also opens the panel (for
      // context); comment mode and the panel are otherwise independent — closing the
      // panel does NOT stop commenting.
      this._toggleBtn.onclick = () => this._toggleComment();
      // Mobile bottom-sheet controls: the drawer tab opens the panel; the scrim and
      // the grabber close it. (No-ops on desktop, where these are display:none.)
      this._speektxt = root.querySelector('.speektxt');
      root.querySelector('.sheetpeek').onclick = () => this._openPanel();
      root.querySelector('.sheetscrim').onclick = () => this._closePanel();
      root.querySelector('.sheetgrab').onclick = () => this._closePanel();
      root.querySelector('.x').onclick = () => this._closePanel();

      // Delegated actions on comment cards (resolve / reopen / delete),
      // and clicking the card body focuses + flashes its element on the page.
      this._editingId = null;
      this._list.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cl-act]');
        if (btn) {
          const id = btn.getAttribute('data-cl-id');
          const act = btn.getAttribute('data-cl-act');
          if (act === 'resolve') this.resolveComment(id);
          else if (act === 'reopen') this.reopenComment(id);
          else if (act === 'delete') this.removeComment(id);
          else if (act === 'carry') this._carryToCurrent(id);
          else if (act === 'edit') { this._editingId = id; this._render(); }
          else if (act === 'edit-cancel') { this._editingId = null; this._render(); }
          else if (act === 'edit-save') {
            const ta = btn.closest('.c').querySelector('.editta');
            const v = ta && ta.value.trim();
            const c = this.comments.find((x) => x.id === id);
            if (c && v) { c.text = v; c._pending = true; }
            this._editingId = null; this._persist(); this._render();
          }
          return;
        }
        // Click a card's screenshot → open it full-screen (lightbox), not navigate.
        const img = e.target.closest('img.shot');
        if (img) {
          e.stopPropagation();
          const cardEl = img.closest('.c'), cm = cardEl && cardEl.id ? this.comments.find((x) => x.id === cardEl.id.slice(1)) : null;
          this._openLightbox((cm && cm.meta && (cm.meta.shotUrl || cm.meta.shot)) || img.getAttribute('src'), (cm && cm.meta && cm.meta.shot) || img.getAttribute('src'));   // повний знімок, якщо є; не відкрився — мініатюра
          return;
        }
        // Don't navigate while typing in an editor; ignore clicks inside edit forms.
        if (this._editingId || e.target.closest('.editform')) return;
        const card = e.target.closest('.c');
        if (card && card.id) {
          const cid = card.id.slice(1);   // 'c<id>' → <id>
          if (this._focusElement(cid) === false) this.openShot(cid);   // пін не тут (інша сторінка в хості): лишається знімок, як було
        }
      });

      // capture clicks on the host page while in comment mode (stays armed so
      // you can drop several comments in a row until you click Stop / close)
      this._clickHandler = (e) => {
        /* ⌥-клік (живий хост, `_altAim`): коментар без прицілу — на сторінці завжди «Елемент», на полотні — кадр під курсором; клік далі не йде. */
        const alt = this._altAim(e);
        if (!this.commentMode && !alt) return;
        if (this._host.contains(e.target)) return; // ignore widget chrome
        if (alt) this._aimAud = this._resolveAim();   // ⌥-жест: адресат за правилом хоста (скине `_aimDone`)
        if (this.anchors) { this._canvasClick(e); return; }
        const el = e.target;
        if (!this.target.contains(el)) return;
        e.preventDefault(); e.stopPropagation();
        const mode = alt ? 'element' : this._mode;
        if (mode === 'multi') { this._toggleMulti(el); return; }
        if (mode === 'area' || mode === 'text') return; // handled by drag / mouseup
        const sel = (this._lastSel && el.textContent && el.textContent.includes(this._lastSel)) ? this._lastSel : '';
        /* Живий хост: пін стоїть у точці кліку — `pt` (екранна точка) іде у форму, а з неї — частка всередині елемента (`meta.anchor`). */
        const pt = this._live() && !sel ? { pt: { x: e.clientX, y: e.clientY } } : null;
        this._openCompose(el, sel, sel ? { mode: 'text' } : pt);
        this._lastSel = '';
      };
      document.addEventListener('click', this._clickHandler, true);

      // Text mode: a selection finishes on mouseup.
      this._upHandler = (e) => {
        if (!this.commentMode || this._mode !== 'text' || this._host.contains(e.target)) return;
        const s = window.getSelection && window.getSelection();
        const txt = s && s.toString().trim();
        if (!txt) return;
        const anchor = (s.anchorNode && s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode) || e.target;
        if (!this.target.contains(anchor)) return;
        this._openCompose(anchor, txt, { mode: 'text' });
      };
      document.addEventListener('mouseup', this._upHandler, true);

      // Area mode: drag a rectangle → comment on the region.
      this._area = null; this._areaBox = null;
      this._areaDown = (e) => {
        if (!this.commentMode || this._mode !== 'area' || this._host.contains(e.target) || !this.target.contains(e.target)) return;
        e.preventDefault();
        this._area = { x0: e.clientX, y0: e.clientY };
        this._areaBox = document.createElement('div'); this._areaBox.className = 'clarea';
        this._pins.appendChild(this._areaBox);
      };
      this._areaMove = (e) => {
        if (!this._area || !this._areaBox) return;
        const x = Math.min(e.clientX, this._area.x0), y = Math.min(e.clientY, this._area.y0);
        const w = Math.abs(e.clientX - this._area.x0), h = Math.abs(e.clientY - this._area.y0);
        Object.assign(this._areaBox.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      };
      this._areaUp = (e) => {
        if (!this._area) return;
        const x = Math.min(e.clientX, this._area.x0), y = Math.min(e.clientY, this._area.y0);
        const w = Math.abs(e.clientX - this._area.x0), h = Math.abs(e.clientY - this._area.y0);
        this._clearArea();
        if (w < 8 || h < 8) return; // ignore stray clicks
        const el = this._elementAt(x + w / 2, y + h / 2);
        if (el) this._openCompose(el, '', { mode: 'area', rect: { x, y, w, h } });
      };
      document.addEventListener('mousedown', this._areaDown, true);
      document.addEventListener('mousemove', this._areaMove, true);
      document.addEventListener('mouseup', this._areaUp, true);

      // lightweight hover highlight in comment mode
      this._hoverEl = null;
      this._moveHandler = (e) => {
        const alt = this._altAim(e);
        if (alt && !this.commentMode) this._setAimCursor(this._resolveAim() || this._liveAud());
        if (!this.commentMode && !alt) { if (this._altHl) this._setHover(false); return; }   // ⌥ відпустили — рамка жесту зникає
        if (this.anchors) { this._altHl = alt; this._canvasHover(e); return; }
        if (this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; }
        // Only outline elements when you're actually picking elements. In text /
        // area modes the outline is confusing (you're selecting text / a region).
        if (!alt && this._mode !== 'element' && this._mode !== 'multi') return;
        const el = e.target;
        if (el && this.target.contains(el) && !this._host.contains(el)) { el.classList.add('cl-hl'); this._hoverEl = el; this._altHl = alt; }
      };
      document.addEventListener('mousemove', this._moveHandler, true);
      /* ⌥-жест (живий хост): натискання й відпускання з утриманим ⌥ над сторінкою чи кадром полотна не доходять ні до прототипу
         (меню, що відкривається на mousedown, теж не спрацює), ні до полотна (ні вибору, ні панорами); `click` іде далі, його бере
         `_clickHandler`. Полотно: точку натискання пишемо тут — `_downHandler` (document) уже не почує, а `_canvasClick` за нею відрізняє
         клік від панорами. Відпустили ⌥ чи вікно втратило фокус — рамки нема. */
      if (this._hostOpts) {
        this._altGuard = (e) => {
          if (!this._altAim(e)) return;
          if (e.type === 'pointerdown') this._downAt = { x: e.clientX, y: e.clientY };
          e.preventDefault(); e.stopPropagation();
        };
        this._altOff = (e) => { if ((!e || e.type === 'blur' || e.key === 'Alt') && this._altHl && !this.commentMode) this._setHover(false); };
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => window.addEventListener(t, this._altGuard, true));
        window.addEventListener('keyup', this._altOff, true);
        window.addEventListener('blur', this._altOff);
      }
      /* Полотно: після панорами браузер однаково шле `click` (натиснули й
         відпустили над тим самим полотном). Без цієї мітки кожне перетягування
         в режимі коментування відкривало б композер у точці, де відпустили. */
      this._downHandler = (e) => { this._downAt = { x: e.clientX, y: e.clientY }; };
      if (this.anchors) document.addEventListener('pointerdown', this._downHandler, true);

      // Remember the last non-empty text selection so a click can turn it into a
      // text-range comment (the click itself usually collapses the selection).
      this._lastSel = '';
      this._selHandler = () => {
        const s = window.getSelection && window.getSelection();
        const t = s && s.toString().trim();
        if (t) this._lastSel = t;
      };
      document.addEventListener('selectionchange', this._selHandler);

      // Keyboard shortcuts: C = comment mode, P = panel, H = hide pins, Esc = cancel/close.
      this._keyHandler = (e) => {
        /* Режим «полотно»: клавіші — лише коли полотно на екрані. DOM-режим:
           рамка, у якій ми живемо, прихована (оболонка показує «Огляд») —
           клавіші не наші. Без цього прихований живий iframe ловив C/P/H на
           вікні оболонки (ми вішаємось на всі same-origin предки нижче) і
           відкривав свою невидиму панель поверх полотна. */
        if (this.anchors ? !this.anchors.active() : hiddenFrame()) return;
        /* Хост: клавіші з будь-якого поля набору поза нашим shadow root (пошук і редагування в панелі хоста, а також поля самої сторінки-макета) — не наші:
           інакше Esc у такому полі виходив би з режиму коментування. Своя форма/редагування лишаються за шарованим Escape. */
        if (this._hostOpts) { const o = keyOrigin(e); if (isTypingField(o) && !(this._sh && this._sh.contains(o))) return; }
        const eaten = () => { e.preventDefault(); e.stopImmediatePropagation(); }; // ours — the host must not also act on it
        if (e.key === 'Escape') {
          const lb = this._sh.querySelector('.cllb');
          if (lb) { lb.remove(); eaten(); return; }
          const compose = this._sh.querySelector('.compose');
          if (compose) { this._closeCompose(compose); eaten(); return; }
          if (this._editingId) { this._editingId = null; this._render(); eaten(); return; }
          // Peel back one layer at a time: leave comment mode first (also clears any
          // multi/area selection — _armComment(false) does that), THEN close the panel.
          // Works with the panel closed too, since comment mode is panel-independent.
          // While frozen we swallow Escape either way, so the host's own modal survives.
          // Живий хост (0.42): Esc, що зняв приціл, зʼїдений — інакше оболонка, побачивши подію вже без прицілу
          // (шар у документі оболонки шле `mode` синхронно), закрила б і панель тим самим натисканням.
          if (this.commentMode) { const f = this._frozen(); this._armComment(false); if (f || this._live()) eaten(); return; }
          if (this._panel.classList.contains('show')) { this._closePanel(); eaten(); }
          return;
        }
        if (this._hostOpts) return;   // C/P/H — клавіші хоста
        if (this._isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === 'c') { this._toggleComment(); eaten(); }
        else if (k === 'p') { this._panel.classList.contains('show') ? this._closePanel() : this._openPanel(); eaten(); }
        else if (k === 'h') { this._togglePins(); eaten(); }
      };
      // Bind on `window` (not `document`) in the capture phase: window capture runs
      // before any document- or target-level handler, so a host page that intercepts
      // keydown on document (or in the bubble phase) can't swallow the shortcut. This
      // is why `C` failed on some host apps.
      // Also bind on every same-origin ancestor window: review tools preview the page
      // inside an iframe, and keys go to whichever document holds focus — without this
      // the shortcut only works after clicking inside the frame.
      const keyTargets = [window];
      /* Хост сам тримає C/H на своєму вікні й на вікні рамки: предків коментатор не чіпає. */
      if (!this._hostOpts) {
        try {
          let w = window;
          while (w !== w.parent) { w = w.parent; void w.document.documentElement; keyTargets.push(w); }
        } catch (err) { /* cross-origin ancestor — can't listen there, ignore */ }
      }
      keyTargets.forEach((w) => w.addEventListener('keydown', this._keyHandler, true));
      this._keyTargets = keyTargets;   // для destroy()
      if (!this.anchors) this._installShield();   // щит — про сторінку-хоста, на полотні його нема від чого ставити

      // host-page styles (light DOM): hover highlight + page shift when panel open
      const hl = document.createElement('style');
      hl.textContent = '.cl-hl{outline:2px solid #FBBC55 !important;outline-offset:2px;cursor:crosshair !important}'
        + '.cl-msel{outline:2px solid #FBBC55 !important;outline-offset:2px;box-shadow:0 0 0 4px rgba(251,188,85,.22) !important}'
        + 'body.cl-shift{margin-right:372px !important;transition:margin-right .2s ease}'
        // Frozen: hold the host page still so carousels / auto-dismissing toasts don't
        // run away mid-comment. Light-DOM selector only — our own UI lives in a shadow
        // root and keeps animating.
        + 'html.cl-freeze *,html.cl-freeze *::before,html.cl-freeze *::after{animation-play-state:paused !important}';
      document.head.appendChild(hl);
      this._hlStyle = hl;   // destroy() прибирає: інакше кожен інстанс полотна лишав свій <style>
    },

    // Panel open/close also shifts the host page (margin) so the panel sits
    // beside content instead of covering it, and moves the FAB clear of the panel.
    _openPanel() {
      if (this._hostOpts) return;   // панель — оболонки
      this._panel.classList.add('show');
      this._sh.classList.add('panelopen'); // mobile: full-screen overlay → hide the floating controls behind it
      // On mobile the panel is a full-screen overlay, so the page must NOT be pushed
      // aside (that would shove content off a phone screen). Only shift on desktop.
      if (!this._isMobile()) {
        if (!this.anchors) document.body.classList.add('cl-shift');   // полотно: панель ПОВЕРХ, зсув body зсунув би всю оболонку
        this._fab.classList.add('shift');
        if (this._mcompose) this._mcompose.classList.add('shift');
        if (this._modesBar) this._modesBar.classList.add('shift'); // center the bottom mode bar in the area left of the panel
      }
      setTimeout(() => this._placePins(), 220); // reflow finished → reposition pins
    },
    _closePanel() {
      this._panel.classList.remove('show');
      this._sh.classList.remove('panelopen');
      if (!this.anchors) document.body.classList.remove('cl-shift');
      this._fab.classList.remove('shift');
      if (this._mcompose) this._mcompose.classList.remove('shift'); // keep 'show': an armed multi-selection must stay saveable with the panel closed
      if (this._modesBar) this._modesBar.classList.remove('shift'); // mode bar re-centers on the full viewport
      // NOTE: closing the panel does NOT disarm — you can keep commenting with it closed.
      setTimeout(() => this._placePins(), 220);
    },
    // Narrow / touch layout: matches the CSS breakpoint so JS behavior stays in sync.
    _isMobile() { return typeof matchMedia === 'function' && matchMedia('(max-width:640px)').matches; },

    /* ---- freeze --------------------------------------------------------------
     * Host apps dismiss their own dropdowns / modals / tooltips on an outside
     * click, on focus loss and on pointer-out. Reaching for our Comment button
     * fires exactly those, so the overlay you wanted to comment on disappears
     * before you can. While frozen we keep those signals away from the host.
     * Note: an outside-click handler the host registered in the CAPTURE phase on
     * document still sees the click (it runs before the event reaches us), so the
     * reliable way to arm comment mode over an open overlay is the `C` key — it
     * produces no pointer event at all. Freeze covers everything else. */
    _frozen() { return !!(this.commentMode && this.freeze); },
    _setFreeze(on) {
      this.freeze = !!on;
      if (this._freezeBtn) {
        this._freezeBtn.classList.toggle('on', this.freeze);
        this._freezeBtn.setAttribute('aria-pressed', String(this.freeze));
      }
      this._syncFreeze();
    },
    _syncFreeze() { document.documentElement.classList.toggle('cl-freeze', this._frozen()); },
    _installShield() {
      const H = this._host;
      const inWidget = (e) => {
        const p = e.composedPath ? e.composedPath() : null;
        if (p && p.length) return p.indexOf(H) !== -1;
        const t = e.target;
        return t === H || !!(t && t.nodeType === 1 && H.contains(t));
      };
      // 1. Our own pointer events stop at the widget boundary, so the host's
      //    bubble-phase "clicked outside" handlers never learn about them.
      //    Gated on `freeze` alone, NOT on comment mode: the click that ARMS
      //    comment mode is the one that used to dismiss the overlay, and at that
      //    moment comment mode is still off. A click on our chrome is never a
      //    click "outside" from the host's point of view either way.
      const stopAtBoundary = (e) => { if (this.freeze) e.stopPropagation(); };
      ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend']
        .forEach((t) => H.addEventListener(t, stopAtBoundary));
      // 2. Don't take focus off the host page: a control that never focuses can't
      //    trigger blur/focusout dismissal — and it keeps the shortcuts alive,
      //    since the typing guard looks at the focused element. Text fields inside
      //    the widget (compose, search) must still focus, so they're exempt.
      H.addEventListener('mousedown', (e) => {
        if (!this.freeze) return;              // same reason as (1): mousedown precedes arming
        const t = e.composedPath ? e.composedPath()[0] : e.target;
        const editable = t && t.nodeType === 1
          && (/^(input|textarea|select)$/i.test(t.tagName || '') || t.isContentEditable);
        if (!editable) e.preventDefault();     // suppress focus, keep the click
      }, true);
      // 3. Drop the dismiss-direction events coming from the host page before its
      //    handlers run. The "enter" counterparts pass through, so hovering still
      //    OPENS a tooltip — it just no longer closes while you comment on it.
      this._shield = (e) => {
        if (!this._frozen() || inWidget(e)) return;   // our own pin popovers must keep working
        e.stopImmediatePropagation();
      };
      ['mouseout', 'mouseleave', 'pointerout', 'pointerleave', 'focusout', 'blur']
        .forEach((t) => window.addEventListener(t, this._shield, true));
    },
    // `e` — the keydown event, when there is one. The focused element of OUR document is
    // not enough: the key handler is also bound on every same-origin ancestor window, and
    // when the user types into a field of that outer shell (task search, command palette)
    // our activeElement is just <body>. So the event's own origin counts too.
    _isTyping(e) {
      // The genuinely focused element, piercing shadow roots: clicking our chrome
      // makes document.activeElement the shadow HOST, which used to look like
      // "typing" and killed every shortcut until you clicked the page again.
      let a = document.activeElement;
      while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
      return typingIn(e, a);
    },
    _armComment(on, aud) {
      this.commentMode = on;
      this._aimAud = on ? this._resolveAim(aud) : null;
      if (this.anchors) {
        if (typeof this.anchors.armed === 'function') this.anchors.armed(!!on);
        if (!on) this._canvasHoverOff();
      }
      this._toggleBtn.classList.toggle('active', on);
      this._sh.classList.toggle('arming', on); // mobile: swap the pull-tab for the bottom mode bar
      if (this._lbl) this._lbl.textContent = on ? 'Stop' : 'Comment'; // vertical tab label; icon + badge stay
      if (this._modesBar && !this._hostOpts) this._modesBar.classList.toggle('show', on); // bar shows only while actively commenting
      if (!on) { this._clearMulti(); this._clearArea(); if (this._mcompose) this._mcompose.classList.remove('show'); }
      // Повторне ввімкнення в режимі «Кілька»: форма мусить повернутись (її ховає disarm), бо острівець показує Multi натиснутим.
      if (on && this._mode === 'multi' && this._mcompose) {
        this._mcompose.classList.add('show');
        this._prepMulti();
        this._refreshMultiAuds();
        if (this._hostOpts) this._placeHostMulti();
      }
      this._syncFreeze();   // the shield is only active while commenting
      this._setHover(on);
      this._setAimCursor(on ? (this._aimAud || this._liveAud()) : null);
      this._emit('onMode', !!on);
    },
    // Публічна ручка режиму коментування. Потрібна сусіднім оверлеям (інспектор
    // канваса), щоб не тягнутись у приватне й не лишати панель режимів висіти.
    setCommentMode(on, aud) {
      if (this._inited) this._armComment(!!on, aud);
      return this;
    },

    // Toggle comment mode independently of the panel. On desktop, turning it on also
    // opens the side panel for context; on mobile the panel is a full-screen overlay,
    // so we leave it closed (you need to see the page to tap elements — the list
    // button opens the panel to review). Turning it off never touches the panel.
    _toggleComment() {
      if (this.commentMode) { this._armComment(false); }
      else {
        if (!this._isMobile() && !this._panel.classList.contains('show')) this._openPanel();
        this._armComment(true);
      }
    },

    // ---- annotation modes ----
    _toggleMulti(el) {
      const i = this._multiSel.indexOf(el);
      const first = this._multiSel[0];
      if (i >= 0) { this._multiSel.splice(i, 1); el.classList.remove('cl-msel'); }
      else { this._multiSel.push(el); el.classList.add('cl-msel'); }
      // Контекст multi-піна — від ПЕРШОГО вибраного елемента, у мить його вибору (і перезйомка, коли перший змінився).
      if (this._multiSel[0] !== first) { try { this._multiAt = this._multiSel[0] ? this._captureAt(this._multiSel[0]) : null; } catch (e) { this._multiAt = null; } }
      if (this._mccount) this._mccount.textContent = this._multiSel.length;
    },
    _clearMulti() {
      (this._multiSel || []).forEach((el) => el.classList.remove('cl-msel'));
      this._multiSel = []; this._multiAt = null;
      if (this._mccount) this._mccount.textContent = '0';
      if (this._mcta) this._mcta.value = '';
    },
    // Multi: comment from the bottom-right modal on all picked elements.
    _finishMulti() {
      const text = this._mcta ? this._mcta.value.trim() : '';
      if (!this._multiSel.length || !text) { if (this._mcta) this._mcta.focus(); return; }
      const els = this._multiSel.slice();
      let at = this._multiAt;   // ДО _clearMulti
      if (!at) { try { at = this._captureAt(els[0]); } catch (e) { at = null; } }
      const fps = els.map((el) => this._withoutOwnClasses(el, () => fingerprint(el, this.target)));
      const rect = unionRect(els);   // kept in meta so the selection region is on record
      // Screenshot the closest common ancestor: it shows every picked element in
      // context, and the element render path is the only reliable one.
      let anc = els[0];
      while (anc && anc !== this.target && !els.every((e) => anc.contains(e))) anc = anc.parentElement;
      const aud = this._pickedAud(this._mcompose);
      if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
      this._clearMulti();
      this._addComment(els[0], text, '', { mode: 'multi', fps, count: els.length, rect, shotEl: anc || els[0], at }, aud);
      this._aimDone();   // живий хост: «Кілька» — теж один коментар на приціл
    },
    /** Чипи адресата у формі «Кілька» (як у `_openCompose`): перемальовуємо при кожному показі — типовий вибір міг змінитись. */
    _refreshMultiAuds() {
      const h = this._mcompose && this._mcompose.querySelector('.mcaud');
      if (!h) return;
      h.innerHTML = this._audChipsHTML();
      // Живий хост: перемикач — угорі форми (шаблон лишається як був — золоті еталони без хоста).
      if (this._live() && this._mcompose.firstChild !== h) this._mcompose.insertBefore(h, this._mcompose.firstChild);
      this._wireAudChips(this._mcompose, () => this._onMultiPick());
      this._syncMultiSubmit();
    },
    /** Підпис кнопки й плейсхолдер «Кілька» за адресатом (лише живий хост; без нього — як було). */
    _syncMultiSubmit() {
      const mc = this._mcompose; if (!mc || !this._live()) return;
      const L = this._labels(), aud = this._pickedAud(mc) || this._liveAud();
      const sv = mc.querySelector('.mcsave');
      if (sv) sv.innerHTML = icon('check') + esc(this._submitLabel(L, aud));
      const ta = mc.querySelector('.mcta'); if (ta) ta.setAttribute('placeholder', this._ph(L, 'Leave a change request…', aud));
    },
    /** Перемикач у формі «Кілька» змінився: плейсхолдер і підпис кнопки — за новим адресатом. */
    _onMultiPick() {
      const mc = this._mcompose; if (!mc || !this._live()) return;
      this._syncMultiSubmit();
      const ta = mc.querySelector('.mcta'); if (ta) ta.focus();
    },
    _clearArea() { if (this._areaBox) { this._areaBox.remove(); this._areaBox = null; } this._area = null; },
    _elementAt(x, y) {
      const el = document.elementFromPoint(x, y);
      return (el && this.target.contains(el) && !this._host.contains(el)) ? el : null;
    },

    _setHover(on) {
      if (!on && this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; }
      if (!on && this.anchors) this._canvasHoverOff();
      if (!on) { this._altHl = false; this._setAimCursor(null); }
    },
    _togglePins() {
      this._pinsHidden = !this._pinsHidden;
      this._pins.classList.toggle('hide', this._pinsHidden);
      if (this._eye) {
        this._eye.innerHTML = this._pinsHidden ? icon('eye') : icon('eyeOff');
        const t = this._pinsHidden ? 'Show pins' : 'Hide pins';
        this._eye.setAttribute('data-tip', t); this._eye.setAttribute('aria-label', t);
      }
    },

    /* ---- полотно (етап 2 T-45): ціль — із геометрії кадру, не з DOM ---- */
    _canvasHoverOff() { if (this._hovBox) this._hovBox.style.display = 'none'; this._hovTarget = null; },
    _canvasHover(e) {
      if (this._host.contains(e.target) || this._sh.querySelector('.compose')) { this._canvasHoverOff(); return; }
      const t = typeof this.anchors.hit === 'function' ? this.anchors.hit(e.clientX, e.clientY) : null;
      this._lastPt = { x: e.clientX, y: e.clientY };
      if (!t) { this._canvasHoverOff(); return; }
      if (!this._hovBox) { this._hovBox = document.createElement('div'); this._hovBox.className = 'clhov'; this._sh.appendChild(this._hovBox); }
      const r = t.rect, b = this._hovBox;
      b.style.display = 'block';
      b.style.transform = `translate(${r.left}px,${r.top}px)`;
      b.style.width = r.width + 'px'; b.style.height = r.height + 'px';
      this._hovTarget = t;
    },
    _canvasClick(e) {
      const d = this._downAt;
      if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) return;   // це була панорама
      const t = typeof this.anchors.hit === 'function' ? this.anchors.hit(e.clientX, e.clientY) : null;
      if (!t) return;   // не кадр (голова, зазор, «Відкрити») — клік хоста
      e.preventDefault(); e.stopPropagation();
      this._canvasHoverOff();
      this._openCanvasCompose(t);
    },
    // Верх панелі режимів (Element/Text/…) — нижче нього композер не опускається.
    _composeFloor() {
      if (this._hostOpts) { const hb = this._hostBottomInset(); return hb > 0 ? window.innerHeight - hb - 8 : Infinity; }
      const b = this._modesBar;
      if (!b || !b.classList.contains('show')) return Infinity;
      return b.getBoundingClientRect().top - 8;
    },
    /** Enter надсилає (Shift+Enter — новий рядок) лише коли хост просить (`host.enterSends`): «Огляд», превʼю й DOM-форми — як були. */
    _enterSends() { const h = this._hostOpts; return !!(h && (typeof h.enterSends === 'function' ? h.enterSends() : h.enterSends)); },
    /** Хост відкриває форму полотна для ВЛАСНОЇ цілі (кнопка «Коментар» у панелі дій вузла флоу): те саме, що клік по кадру в режимі коментування. */
    openCompose(t) { if (!this._inited || !this.anchors || !t || !t.rect) return false; this._openCanvasCompose(t); return true; },
    _openCanvasCompose(t) {
      const existing = this._sh.querySelector('.compose'); if (existing) this._closeCompose(existing);
      // Повний відбиток і HTML — у фоні, поки людина друкує (прихована рамка).
      t._enrich = typeof this.anchors.enrich === 'function' ? Promise.resolve(this.anchors.enrich(t)).catch(() => null) : null;
      const r = t.rect;
      const box = document.createElement('div');
      box.className = 'compose';
      this._applyTheme(); this._themeForm(box); const L = this._labels();
      const tgt = this._targetHTML(L, t.fp && t.fp.tag || '?', t.fp && t.fp.text || '');
      box.innerHTML = `${this._audChipsHTML()}${cselHTML(L.target ? tgt : 'on ' + tgt, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…', this._liveAud()))}"></textarea>
        <div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(this._submitLabel(L, this._liveAud()))}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box, () => this._onAudPick(box, L, 'Leave a change request…'));
      /* Живий хост: чернетка піна — у точці кліку (частка `anchor` у прямокутнику цілі, як ставить пін постачальник полотна). */
      const a = t.anchor;
      this._draftAt = a && Number.isFinite(a.fx) && Number.isFinite(a.fy) ? { x: r.left + a.fx * r.width, y: r.top + a.fy * r.height } : { x: r.left + 10, y: r.top + 10 };
      this._paintDraft(this._pickedAud(box));
      this._aimDone();
      /* Права межа — за СПРАВЖНІМИ ширинами композера й панелі. Числа 260/340
         DOM-режиму менші за 290/372, і біля панелі кнопка «Comment» ховалась під
         нею — знайдено живим тестом K (клік по «Comment» не доходив). */
      const pw = this._hostOpts ? this._hostInset() : (this._panel.classList.contains('show') ? this._panel.getBoundingClientRect().width : 0);
      const bw = box.offsetWidth || 290;
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pw - bw - 12)) + 'px';
      const top = composeTop({ top: r.top, bottom: r.top + r.height }, box.offsetHeight || 170,
        window.innerHeight, this._composeFloor());
      box.style.top = top + 'px';
      const ta = box.querySelector('textarea'); ta.focus();
      ta.addEventListener('keydown', (e) => {
        if (isCmdEnter(e)) { e.preventDefault(); box.querySelector('.save').click(); return; }
        if (this._tabFlip(e, box)) return;
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._enterSends()) return;
        e.preventDefault(); box.querySelector('.save').click();
      });
      box.querySelector('.cancel').onclick = () => this._closeCompose(box);
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        this._addCanvasComment(t, text, aud); this._closeCompose(box);
      };
    },
    _addCanvasComment(t, text, aud) {
      const user = getUser(this.user, this.opts && this.opts.defaultUser, this._hostOpts);
      const m = t.meta || {};
      // Та сама форма, що в DOM-режимі (`buildContextBundle`) — щоб `inbox.py` і
      // живий вид не розрізняли, звідки пін. HTML дописує `enrich`.
      const ctx = buildContextBundle({ outerHTML: '', text: t.fp && t.fp.text, url: m.url, route: m.route,
        version: m.version, viewport: m.viewport, ts: nowStamp() });
      Object.assign(ctx.meta, { seq: this._nextSeq(), iteration: iterationOf(m.version), mode: 'element',
        anchor: m.anchor || t.anchor, via: m.via || 'overview' });
      const id = genId();
      this.comments.push({
        id, author: user.name, text, status: 'open', fp: t.fp,
        htmlSnapshot: ctx.htmlSnapshot, meta: ctx.meta,
        bornV: this._version(), ts: nowStamp(), _pending: true, _awaitShot: true,
        ...(aud ? { _aud: aud } : {}),
      });
      this._emit('onAdd', id);
      this._backupNow(); this._render();
      this._finishCanvasComment(id, t);
    },
    // Як `_finishComment`: збагачення → скриншот → (заливка) → ПЕРШИЙ persist.
    // Fail-soft: не встигло — пін зберігається з тим, що є.
    async _finishCanvasComment(id, t) {
      const c = () => this.comments.find((x) => x.id === id);
      try {
        const en = await this._withTimeout(t._enrich, 8000);
        if (c() && en) { if (en.fp) c().fp = en.fp; if (en.htmlSnapshot) c().htmlSnapshot = en.htmlSnapshot; }
      } catch (e) { /* fail-soft */ }
      let miss = null;
      try {
        if (typeof this.anchors.shot === 'function') {
          const shot = await raceTimeout(this.anchors.shot(t), 8000);
          if (shot === SHOT_TIMEOUT) miss = 'timeout';
          else if (!shot) miss = 'render';
          else if (c()) {
            c().meta.shot = shot;
            // Третій аргумент — пін: комбіноване сховище за `_aud` вирішує, чи слати знімок у командний кошик (поправка 5 плану Б2).
            const up = await this._uploadShot(id, shot, c());
            if (up.failed) miss = 'upload'; else if (up.url) c().meta.shotUrl = up.url;
          }
        }
      } catch (e) { miss = miss || 'render'; }
      finally { if (c()) delete c()._awaitShot; }   // усі await вище обмежені за часом: пін не лишається в затримці назавжди
      if (miss && c()) { c().meta = c().meta || {}; c().meta.shotMiss = miss; }   // ДО першого persist
      this._persist(); this._render(); this._placePins();
    },

    _openCompose(el, sel, extra) {
      let at = null;
      try { at = this._captureAt(el); } catch (e) { at = null; }   // збій захоплення — старий шлях (контекст у мить збереження), форма відкривається
      // контекст — у мить вибору цілі, не в мить збереження (SPA може змінити маршрут)
      const existing = this._sh.querySelector('.compose'); if (existing) this._closeCompose(existing);
      const r = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'compose';
      const rightBound = window.innerWidth - 260 - (this._hostOpts ? this._hostInset() : (this._panel.classList.contains('show') ? 340 : 0));
      box.style.left = Math.max(8, Math.min(r.left, rightBound)) + 'px';
      const m = extra && extra.mode;
      // What is being commented on — shown in every mode (like the text quote), so the target is always clear.
      this._applyTheme(); this._themeForm(box); const L = this._labels();
      const desc = (e) => this._targetHTML(L, e.tagName.toLowerCase(), (e.textContent || '').replace(/\s+/g, ' ').trim());
      const note = m === 'multi' ? `${icon('multi', 13)} ${extra.count} elements`
        : m === 'area' ? `${icon('area', 13)} ` + (L.area ? fillLabel(L.area, { target: desc(el) }) : `area · ${desc(el)}`)
        : sel ? (L.quote ? fillLabel(L.quote, { text: esc(sel.slice(0, 120)) }) : `on: “${esc(sel.slice(0, 120))}”`)
        : (L.target ? desc(el) : `on ${desc(el)}`);
      box.innerHTML = `${this._audChipsHTML()}${cselHTML(note, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…', this._liveAud()))}"></textarea>
        <div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(this._submitLabel(L, this._liveAud()))}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box, () => this._onAudPick(box, L, 'Leave a change request…'));
      /* Хост: праву межу рахуємо за СПРАВЖНЬОЮ шириною композера (260 — менше за неї) і за місцем, яке тримає хост. */
      if (this._hostOpts) box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - this._hostInset() - (box.offsetWidth || 290) - 12)) + 'px';
      // Vertical placement: below the element, but flip above / clamp so it never runs off-screen.
      const top = composeTop(r, box.offsetHeight || 170, window.innerHeight, this._composeFloor());
      box.style.top = top + 'px';
      /* Живий хост: точка кліку → частка всередині елемента (`meta.anchor`, як на полотні); чернетка піна стоїть там, де стане пін. */
      const pt = extra && extra.pt;
      const anchor = this._live() && pt && r.width > 0 && r.height > 0
        ? { fx: Math.min(1, Math.max(0, (pt.x - r.left) / r.width)), fy: Math.min(1, Math.max(0, (pt.y - r.top) / r.height)) } : null;
      this._draftAt = anchor ? { x: pt.x, y: pt.y } : { x: r.left + 10, y: r.top + 10 };
      this._paintDraft(this._pickedAud(box));
      this._aimDone();
      const ta = box.querySelector('textarea'); ta.focus();
      ta.addEventListener('keydown', (e) => {
        if (isCmdEnter(e)) { e.preventDefault(); box.querySelector('.save').click(); return; }
        if (this._tabFlip(e, box)) return;
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._enterSends()) return;
        e.preventDefault(); box.querySelector('.save').click();
      });
      box.querySelector('.cancel').onclick = () => this._closeCompose(box);
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        const { pt: _pt, ...rest } = extra || {};
        this._addComment(el, text, sel, Object.assign({}, rest, { at }, anchor ? { anchor } : null), aud); this._closeCompose(box);
      };
    },

    /** Виконує `fn` без службових класів коментатора (`cl-hl`, `cl-msel`) на `el` і його нащадках; класи повертає в `finally`. */
    _withoutOwnClasses(el, fn) {
      const held = [];
      const own = ['cl-hl', 'cl-msel'];
      try {
        const nodes = [el].concat(Array.from(el.querySelectorAll('.cl-hl,.cl-msel')));
        for (const n of nodes) {
          const had = own.filter((k) => n.classList.contains(k));
          if (had.length) { held.push([n, had]); n.classList.remove(...had); }
        }
        return fn();
      } finally {
        for (const [n, had] of held) n.classList.add(...had);
      }
    },

    /** Знімок контексту цілі в мить її вибору. `where` — з заголовком, `whereNoHead` — без (TD-36: заголовок лише для приватних). */
    _captureAt(el) {
      // Службові класи коментатора не мають потрапити ні у відбиток, ні в html піна (інакше `styleHash` розійдеться з живим елементом).
      return this._withoutOwnClasses(el, () => {
        let where = null, whereNoHead = null;
        try { where = captureContext(el, this.target, { heading: true }); } catch (e) { where = null; }
        try { whereNoHead = captureContext(el, this.target, { heading: false }); } catch (e) { whereNoHead = null; }
        return {
          url: location.href, route: location.pathname + location.hash, version: this.appVersion,
          viewport: { w: window.innerWidth, h: window.innerHeight },
          fp: fingerprint(el, this.target), outerHTML: el.outerHTML, text: el.textContent,
          where, whereNoHead,
        };
      });
    },

    _addComment(el, text, sel, extra, aud) {
      const user = getUser(this.user, this.opts && this.opts.defaultUser, this._hostOpts);
      const at = extra && extra.at;   // зафіксовано при виборі цілі; без нього (інші виклики) — як і раніше, у мить збереження
      const ctx = buildContextBundle({
        outerHTML: at ? at.outerHTML : el.outerHTML,
        text: at ? at.text : el.textContent,
        url: at ? at.url : location.href,
        route: at ? at.route : location.pathname + location.hash,
        version: at ? at.version : this.appVersion,
        viewport: at ? at.viewport : { w: window.innerWidth, h: window.innerHeight },
        ts: nowStamp(),
      });
      ctx.meta.seq = this._nextSeq();   // stable display number, assigned once
      ctx.meta.iteration = iterationOf(this.appVersion);  // канонічна ітерація пина (не born_v — той сесійний)
      if (sel) ctx.meta.sel = sel;               // the exact text the reviewer selected
      if (extra && extra.mode) ctx.meta.mode = extra.mode;      // element|text|multi|area
      if (extra && extra.fps) ctx.meta.fps = extra.fps;         // multi: fingerprints of all picked elements
      if (extra && extra.rect) ctx.meta.rect = extra.rect;      // area: drawn region
      if (extra && extra.count) ctx.meta.count = extra.count;
      if (extra && extra.anchor) ctx.meta.anchor = extra.anchor;   // живий хост: точка кліку — частка всередині елемента (як на полотні)
      // TD-36: заголовок (там може бути ПІБ) пишемо лише в локальний пін; командний їде в спільне сховище без нього.
      try {
        // TD-36: заголовок лише для локального/приватного піна — і для знімка з вибору (`at`), і для старого шляху без нього.
        const where = at ? ((this.appLocal || this._audPrivate(aud)) ? at.where : at.whereNoHead)
          : captureContext(el, this.target, { heading: this.appLocal || this._audPrivate(aud) });
        if (where) ctx.meta.ctx = where;
      } catch (e) { /* контекст — підказка, не умова */ }
      this.comments.push({
        id: genId(), author: user.name, text, status: 'open',
        fp: at ? at.fp : fingerprint(el, this.target),
        htmlSnapshot: ctx.htmlSnapshot, meta: ctx.meta,
        bornV: this._version(), ts: nowStamp(),
        _pending: true,   // unsynced until _persist confirms — protects it from live-merge drop
        _awaitShot: true, // знімок ще триває: `_persist` цей пін не пише, поки `_finishComment` не зніме позначку (перший запис — одразу з shot/shotUrl)
        ...(aud ? { _aud: aud } : {}),
      });
      // Пин показуємо одразу (оптимістично) + негайний бекап; РЕАЛЬНИЙ persist
      // (=INSERT=тригер Teams) — у _finishComment, ПІСЛЯ захвату+заливки скриншота,
      // щоб картка несла meta.shotUrl. Панель не форсуємо (можна коментувати закрито).
      const newId = this.comments[this.comments.length - 1].id;
      this._emit('onAdd', newId);   // ДО першого `onChange`: хост запише авторство раніше, ніж побачить картку
      this._backupNow(); this._relocate(); this._render();
      // Захват — завжди ELEMENT-render (faithful across pages): для element/text це
      // елемент, для area — якір під областю, для multi — спільний предок (extra.shotEl).
      let shotTarget = (extra && extra.shotEl && extra.shotEl.nodeType === 1) ? extra.shotEl : el;
      // Ціль перемальовано між вибором і збереженням (SPA): шукаємо її наново за відбитком — лише на тому ж маршруті й не для multi.
      if (at && shotTarget === el && !el.isConnected && !(extra && extra.mode === 'multi') && at.route === location.pathname + location.hash) {
        try { const m = findMatch(at.fp, this.target); if (m.el && m.score >= MATCH_THRESHOLD) shotTarget = m.el; } catch (e) { /* без знімка */ }
      }
      this._finishComment(newId, shotTarget);
    },

    // Захват скриншота → (за наявності) заливка в Storage → перший persist. Fail-soft:
    // таймаут/помилка захвату або заливки → зберігаємо коментар без скриншота.
    async _finishComment(id, shotTarget) {
      let miss = null;
      try {
        const r = await this._captureShot(shotTarget);
        const c = this.comments.find((x) => x.id === id);
        if (r && r.shot) {
          if (c) {
            c.meta = c.meta || {}; c.meta.shot = r.shot;
            const up = await this._uploadShot(id, r.full || r.shot, c);   // повний знімок (мініатюра — лише inline); `c` — для комбінованого сховища (поправка 5 плану Б2)
            if (up.failed) miss = 'upload'; else if (up.url) c.meta.shotUrl = up.url;
          }
        } else miss = (r && r.miss) || 'render';
      } catch (e) { miss = miss || 'render'; }
      finally { const cf = this.comments.find((x) => x.id === id); if (cf) delete cf._awaitShot; }   // усі await вище обмежені за часом: пін не лишається в затримці назавжди
      const c2 = this.comments.find((x) => x.id === id);
      if (miss && c2) { c2.meta = c2.meta || {}; c2.meta.shotMiss = miss; }   // ДО першого persist (він — INSERT із тригером Teams)
      this._persist(); this._render(); this._placePins();
    },

    // Заливка знімка: одна повторна спроба через 500 мс — лише після ШВИДКОЇ відмови (null/виняток), не після таймауту. `failed` — сховище є, а URL так і нема (null/таймаут/виняток).
    // Відповідь сховища `{ skipped: true }` — «для цього піна тут нічого заливати»: одразу без повтору й без `upload`.
    async _uploadShot(id, shot, c) {
      if (!this.store || typeof this.store.uploadShot !== 'function') return { url: null, failed: false };
      for (let i = 0; i < 2; i++) {
        if (i) await new Promise((res) => setTimeout(res, 500));
        try {
          const url = await raceTimeout(this.store.uploadShot(id, shot, c), 8000);
          if (url && typeof url === 'object' && url.skipped === true) return { url: null, failed: false };
          if (url === SHOT_TIMEOUT) break;   // після таймауту не повторюємо: найгірший час першого persist і гонка з зависшою спробою
          if (url) return { url, failed: false };
        } catch (e) { /* швидка відмова — повтор */ }
      }
      return { url: null, failed: true };
    },

    // Бібліотека знімка: джерела по черзі (`libSources`), 8 с на весь пошук; жодне не відповіло — `null`.
    async _shotLib() {
      const until = Date.now() + 8000;
      for (const url of libSources(shotLibSrc(this.opts && this.opts.shotLib), SHOT_LIB, SHOT_CDN)) {
        const left = until - Date.now();
        if (left <= 0) break;
        const libP = loadShotLib(url);
        try {
          const lib = await raceTimeout(libP, left);
          if (lib === SHOT_TIMEOUT) dropShotLib(url, libP); else if (typeof lib === 'function') return lib;
        } catch (e) { /* наступне джерело */ }
      }
      return null;
    },

    // Порядок, спільний для обох знімків (піна й ділянки): тло з `under`, заморозка живої сторінки, у клоні спершу `clonedRoot` (рамка цілі),
    // тоді значення анімацій, кольори й ремонт того, чого бібліотека не малює; мітки з живої сторінки знімаються одразу після клону. `clonedRoot(doc, el)` повертає вузол, чиї
    // кольори переписати, або `null`, коли в клоні нема чого готувати. Кидає те саме, що й бібліотека.
    async _rasterize(h2c, node, under, options, skip, clonedRoot) {
      const toRgba = canvasColorConverter(document);
      let ground = '#ffffff';
      try {
        const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        ground = realBackground(under, (n) => getComputedStyle(n), toRgba, prefersDark);
      } catch (e) { /* білий, як було */ }
      let still = { apply() {}, undo() {} };
      const onclone = (doc, el) => {
        const root = clonedRoot(doc, el);
        if (!root) return;
        // Спершу значення анімацій, яких клон не доведе сам, бо серед них теж бувають сучасні кольори; потім переходи в клоні вимкнути, а
        // color-mix/oklab/oklch… переписати в rgba — html2canvas їх не розбирає.
        try { still.apply(doc); } catch (e) { /* збій заморозки не губить знімок, що вдався б і так */ }
        try { normalizeClone(doc, root, toRgba); } catch (e) { /* те саме для нормалізації */ }
        // Ділянка знімка в координатах вікна клона: ремонт не витрачає строк на те, чого в кадрі нема. Знімок елемента її не має: там це сама ціль.
        const view = doc.defaultView;
        const area = options.width ? { left: options.x - (view.scrollX || 0), top: options.y - (view.scrollY || 0), width: options.width, height: options.height } : undefined;
        return repairClone(doc, root, { scale: options.scale, area }).catch(() => { /* без ремонту знімок такий, як був */ });
      };
      try {
        try { still = freezeEndless(document, (n) => getComputedStyle(n)); } catch (e) { /* без заморозки, як було */ }
        let walked = false;
        const run = h2c(node, { ...options, backgroundColor: ground, ignoreElements: (n) => { walked = true; return skip(n); }, onclone });
        /* 1.4.1 обходить і клонує документ синхронно, ще в цьому виклику: мітки з живої сторінки знімаються одразу. Інша збірка, що обхід
           відклала (`walked` ще хибний), отримає їх цілими, а зніме `finally`. */
        if (walked) still.undo();
        return await raceTimeout(run, 8000);
      } finally { still.undo(); }
    },

    // Картинка ділянки сторінки для картки «Що змінилось» (C2), лише в прихованому кадрі: `box` — у координатах документа. `{ full }` або `{ miss }`.
    async _captureRegion(box) {
      try {
        const h2c = await this._shotLib();
        if (!h2c) return { miss: 'no-lib' };
        try { holdEndless(document); } catch (e) { /* без спільної миті два погляди не зійдуться, і картки не буде */ }
        const canvas = await this._rasterize(h2c, document.documentElement, document.body,
          { x: box.x, y: box.y, width: box.w, height: box.h, scale: shotScale(box.w, box.h, window.devicePixelRatio), useCORS: true, logging: false },
          (n) => !!n.hasAttribute && (n.hasAttribute('data-comment-layer') || n.hasAttribute('data-canvas-inspector')),
          (doc) => doc.body);
        if (canvas === SHOT_TIMEOUT) return { miss: 'timeout' };
        if (!canvas) return { miss: 'render' };
        return { full: await canvasToJpegDataUrl(fitCanvas(canvas, SHOT_FULL_MAX), 0.85) };
      } catch (e) { return { miss: 'render' }; }
    },

    // target = an element. Element renders are the only html2canvas path that
    // stays faithful across pages; coordinate-cropped document renders drift.
    // Повертає `{ shot }` або `{ miss: код }` (too-big | no-lib | timeout | render | detached).
    async _captureShot(target) {
      try {
        const picked = target;
        target = liftSvgTarget(target);   // іконка-SVG → її HTML-предок (html2canvas не знаходить клон SVG-цілі); лише для знімка
        if (!target || target.nodeType !== 1 || !target.isConnected) return { miss: 'detached' };
        const trim = svgTrim(target);
        const inside = [...target.getElementsByTagName('*')];
        if (inside.length + shadowNodes([target, ...inside]) - trim.dropped > SHOT_MAX_NODES) return { miss: 'too-big' };
        const h2c = await this._shotLib();
        if (!h2c) return { miss: 'no-lib' };
        if (!target.isConnected) return { miss: 'detached' };   // поки вантажилась бібліотека, ціль могли прибрати
        const r = target.getBoundingClientRect();
        const base = { scale: shotScale(r.width, r.height, window.devicePixelRatio), useCORS: true, logging: false };
        if (picked.classList) picked.classList.remove('cl-hl');
        target.classList.remove('cl-hl');            // don't bake the hover outline into the shot
        // Без сусідів розкладка цілі в клоні може попливти (flex:1, grid, space-between) — фіксуємо її бокс.
        const clonedRoot = (doc, el) => {
          if (!el || !el.style) return null;
          const set = (n, v) => el.style.setProperty(n, v, 'important');
          set('width', r.width + 'px'); set('height', r.height + 'px'); set('box-sizing', 'border-box');
          set('flex', '0 0 auto'); set('max-width', 'none'); set('min-width', '0'); set('max-height', 'none');
          return el;
        };
        let canvas;
        try {
          canvas = await this._rasterize(h2c, target, target.parentElement || target, base, shotScope(target, trim.roots), clonedRoot);
        } catch (e) { return { miss: 'render' }; }
        if (canvas === SHOT_TIMEOUT) return { miss: 'timeout' };
        if (!canvas) return { miss: 'render' };
        const thumb = fitCanvas(canvas, SHOT_THUMB_MAX).toDataURL('image/jpeg', 0.7);   // мініатюра: inline у `meta.shot`
        let full = null;
        try { full = await canvasToJpegDataUrl(fitCanvas(canvas, SHOT_FULL_MAX), 0.85); } catch (e) { full = null; }   // повний: у сховище → `meta.shotUrl`
        return { shot: thumb, full: full || thumb };
      } catch (e) { return { miss: 'render' }; }
    },

    // The core loop: call after the UI is regenerated.
    regenerated() {
      this._bumpVersion();                       // the new version is now current
      let resolved = 0, carried = 0;
      for (const c of this.comments) {
        if (c.status !== 'open') continue;
        if (this._otherPage(c)) continue;   // хост: пін іншої сторінки не належить цьому DOM — не вирішуємо й не переякорюємо
        const res = classify(c.fp, this.target);
        if (res.decision === 'RESOLVE') {
          c.status = 'resolved'; c.resolveReason = res.reason; c.resolvedV = this._version(); c.meta = c.meta || {}; c.meta.resolvedAt = Date.now(); resolved++;
        } else {
          c._el = res.el; c.fp = fingerprint(res.el, this.target); carried++; // re-baseline to displayed version
        }
      }
      this._persist(); this._render(); this._placePins();
      return { resolved, carried };
    },

    _watch() {
      let t; const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => this.regenerated(), 400); });
      obs.observe(this.target, { childList: true, subtree: true, characterData: true });
      this._obs = obs;
    },

    /** Пін без видимого елемента в цьому документі (не знайдено або схований). */
    _offscreen(c) {
      return !c._el || !c._el.isConnected || c._el.getClientRects().length === 0;
    },

    /** Режим хоста: пін іншої СТОРІНКИ за тегом версії (`"<ітерація>/<сторінка>"`). Маршрут тут не показник: у превʼю це адреса Deai. */
    _otherPage(c) {
      return !!(this._hostOpts && !this.anchors && this.appVersion != null && c && c.meta && c.meta.version != null
        && pageOf(c.meta.version) !== pageOf(this.appVersion));
    },

    _relocate() { // find each open comment's current element in the live DOM
      // Полотно: елемента в цьому документі немає — точку дає постачальник.
      if (this.anchors) { for (const c of this.comments) c._el = null; return; }
      for (const c of this.comments) {
        // Поза-скоупний пін (чужа ітерація) не якоримо → _placePins його не ставить.
        if (!this._pinLive(c) || !this._inScope(c) || this._otherPage(c)) { c._el = null; continue; }
        try { const m = findMatch(c.fp, this.target); c._el = (m.el && m.score >= MATCH_THRESHOLD) ? m.el : null; }
        catch (e) { c._el = null; } // one malformed comment must never break the panel
      }
    },

    /* Піни ключовані за id коментаря, як і на полотні: скрол і ресайз не перебудовують DOM. Раніше кожна подія скролу
       робила `innerHTML = ''`, і якщо перебудова потрапляла між mousedown і mouseup, клік по піну губився
       (mouseup приходив на новий елемент). Тепер елемент живе, поки пін кваліфікується, а оновлюються лише позиція,
       підпис, колір і адресат; обробники читають коментар за id, тож завжди ведуть до свого. */
    _placePins() {
      if (this._dead) return;
      if (this.anchors) return this._placeCanvasPins();
      const els = this._domPins || (this._domPins = new Map());
      const seen = new Set();
      for (const c of this.comments) {
        if (!this._pinLive(c) || !c._el) continue;
        const r = c._el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        seen.add(c.id);
        let p = els.get(c.id);
        if (!p) {
          p = document.createElement('div'); p.className = 'pin';
          const id = c.id;
          p.onclick = () => this._focusCard(id);
          p.onmouseenter = () => { const x = this.comments.find((y) => y.id === id); if (x) this._showPinPop(p, x); };   // hover → preview the comment beside the pin
          p.onmouseleave = () => this._hidePinPop();
          els.set(c.id, p); this._pins.appendChild(p);
        }
        this._paintPin(p, { label: String(this._seqOf(c)), mark: this._markOf(c), ids: [c.id] });
        if (c._aud) p.dataset.aud = c._aud; else delete p.dataset.aud;
        /* Живий хост: пін із точкою кліку (`meta.anchor`, частки) — у ній; без неї — як було, кут елемента + 10. */
        const a = this._live() && c.meta && c.meta.anchor;
        const ax = a && Number.isFinite(a.fx) && Number.isFinite(a.fy);
        p.style.left = (ax ? r.left + a.fx * r.width : r.left + 10) + 'px'; p.style.top = (ax ? r.top + a.fy * r.height : r.top + 10) + 'px';
      }
      for (const [k, p] of els) if (!seen.has(k)) { p.remove(); els.delete(k); }
      this._hidePinPop();
    },

    /* Піни полотна ключовані: на кожен кадр камери міняється лише transform, DOM
       не перебудовується (DOM-режим робить innerHTML='' — на скролі це дешево,
       на 60 кадрах панорами ні). Позаекранні — за край трансформом, а не
       display:none: перемикання display — це layout. Позицію несе обгортка
       `.cp`, ховер — сам `.pin`: `transition` на трансформі-позиції змусив би
       піни відставати від полотна на кожному кадрі. */
    _placeCanvasPins() {
      this._hidePinPop();
      /* Панель прибита до верху ВІКНА (`top:0`). У сторінці це верх рамки, а в
         оболонці — верх її смуги: шапка панелі (вкладки «Клод/Команда», ✕)
         ховалась під смугою — знайдено живим оглядом. Верх полотна дає
         постачальник; пишемо змінну лише на зміні. */
      const top = this.anchors.top ? Math.max(0, Math.round(this.anchors.top() || 0)) : 0;
      if (top !== this._clTop) { this._clTop = top; this._sh.style.setProperty('--cl-top', top + 'px'); }
      const pins = this._pinsHidden ? []
        : this.comments.filter((c) => this._pinLive(c) && this._inScope(c));
      const want = pins.length ? (this.anchors.place(pins) || []) : [];
      const byId = new Map(pins.map((c) => [c.id, c]));
      const els = this._pinEls || (this._pinEls = new Map());
      const seen = new Set();
      for (const it of want) {
        seen.add(it.key);
        let w = els.get(it.key);
        if (!w) {
          w = document.createElement('div'); w.className = 'cp';
          const p = document.createElement('div'); p.className = 'pin'; w.appendChild(p);
          p.onclick = () => {
            const x = w._item;
            if (x.off) this._focusCards(x.ids);
            else if (x.cluster) this.anchors.revealKey(x.key);
            else this._focusCard(x.ids[0]);
          };
          p.onmouseenter = () => {
            const x = w._item; if (x.cluster || x.off) return;
            const c = this.comments.find((y) => y.id === x.ids[0]); if (c) this._showPinPop(p, c);
          };
          p.onmouseleave = () => this._hidePinPop();
          els.set(it.key, w); this._pins.appendChild(w);
        }
        w._item = it;
        const c = it.cluster || it.off ? null : byId.get(it.ids[0]);
        // Підпис лічильника «поза кадром» — від хоста (мова його інтерфейсу).
        const label = it.off ? String(it.label || it.ids.length)
          : it.cluster ? String(it.ids.length) : (c ? String(this._seqOf(c)) : '');
        /* Кластер — гліф коментаря й кількість; тон — найгучніший серед учасників (агентські — як «нові»). */
        const agents = it.cluster ? it.ids.filter((id) => this._markOf(byId.get(id))) : [];
        this._paintPin(w.firstChild, { label, mark: c ? this._markOf(c) : null, glyph: !!it.cluster, ids: it.ids, off: !!it.off, inkIds: agents });
        if (c && c._aud) w.firstChild.dataset.aud = c._aud; else delete w.firstChild.dataset.aud;
        w.firstChild.classList.toggle('cluster', !!it.cluster);
        w.firstChild.classList.toggle('off', !!it.off);
        w.style.transform = it.vis ? `translate3d(${it.x}px,${it.y}px,0)` : 'translate3d(-9999px,-9999px,0)';
      }
      for (const [k, w] of els) if (!seen.has(k)) { w.remove(); els.delete(k); }
      // Колесо рухає камеру без руху миші — рамка наведення мусить їхати разом.
      if (this.commentMode && this._lastPt) this._canvasHover({ clientX: this._lastPt.x, clientY: this._lastPt.y, target: null });
    },

    /* Підказка піна (спека пінів 2.7): картка коментаря ДС поруч із піном — номер бульбашкою того ж тону й форми, що пін
       (силует логотипа в агента, кругла в команди), автор, текст. Піни є лише у відкритих коментарів — стану на картці нема. */
    _showPinPop(pin, c) {
      const pop = this._pinpop; if (!pop) return;
      const n = String(this._seqOf(c));
      const tone = pin.classList.contains('ask') ? ' ask' : pin.classList.contains('fresh') || pin.classList.contains('agent') || pin.classList.contains('work') ? ' ink' : '';
      const bub = pin.classList.contains('lg') ? `<span class="bub lg${tone}">${bubbleSVG(n)}<span>${n}</span></span>` : `<span class="bub${tone}">${n}</span>`;
      pop.innerHTML = `<div class="pptop">${bub}<span class="who">${esc(c.author)}</span></div><div class="ppbody">${esc(c.text)}</div>`;
      pop.classList.add('show');
      const r = pin.getBoundingClientRect(), gap = 10, pad = 10;
      const pw = pop.offsetWidth, ph = pop.offsetHeight;
      let left = r.right + gap;
      if (left + pw > window.innerWidth - this._hostInset() - pad) left = r.left - pw - gap;   // flip to the left near the edge
      left = Math.max(pad, left);
      let top = r.top + r.height / 2 - ph / 2;
      top = Math.max(pad, Math.min(top, window.innerHeight - ph - pad));
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
    },
    _hidePinPop() { if (this._pinpop) this._pinpop.classList.remove('show'); },

    // Кілька карток разом (лічильник «поза кадром» на полотні): до першої, блимають усі.
    _focusCards(ids) {
      if (this._hostOpts) { if (ids && ids.length) this._emit('onSelect', ids[0]); return; }
      if (!ids || !ids.length) return;
      this._focusCard(ids[0]);
      for (const id of ids.slice(1)) {
        const el = this._sh.querySelector('#c' + id);
        if (!el) continue;
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1400);
      }
    },

    // Clicking a pin opens the panel, scrolls to its card and flashes it.
    _focusCard(id) {
      if (this._hostOpts) { this._emit('onSelect', id); return; }
      this._openPanel();
      const el = this._sh.querySelector('#c' + id);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); // restart anim
      setTimeout(() => el.classList.remove('flash'), 1400);
    },

    // Reverse of _focusCard: clicking a card scrolls the page to its element and
    // flashes that element (host DOM). Only works for a comment matched to a live element.
    /** Повертає `true`, коли щось показано (елемент у кадрі, камера, знімок), і `false`, коли пін не якорений у цьому документі. */
    _focusElement(id) {
      if (this.anchors) {   // полотно: не скрол до елемента, а переліт камери до піна
        const c = this.comments.find((x) => x.id === id);
        if (c) this.anchors.reveal(c);
        return !!c;
      }
      const c = this.comments.find((x) => x.id === id); if (!c) return false;
      // Comment made on another page → navigate there (multi-page apps). The widget
      // re-inits on that page and its pin/element will be present.
      const route = location.pathname + location.hash;
      const hosted = !!this._hostOpts;   // у хості `meta.url` — адреса Deai: переходити нікуди, сторінку визначає тег версії
      if (hosted && this._otherPage(c)) return false;   // іншу сторінку відкриває оболонка (`focus` → false), а не знімок
      if (!hosted && c.meta && c.meta.route && c.meta.route !== route && c.meta.url) { location.href = c.meta.url; return true; }
      let el = c._el;
      if (!el) { const m = findMatch(c.fp, this.target); el = (m.el && m.score >= MATCH_THRESHOLD) ? m.el : null; c._el = el; }
      /* Елемента немає або він схований (інший крок `@switch`, закритий оверлей):
         раніше тут був мовчазний `return` — дизайнер клікав і не розумів, що
         сталось (fb-06102026-c38f46). Тепер — знімок елемента, якщо є. */
      if (!el || el.getClientRects().length === 0) {
        const src = c.meta && (c.meta.shotUrl || c.meta.shot);
        if (src) { this._openLightbox(src, c.meta.shot); return true; }
        return false;
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      this._flash(el);
      return true;
    },

    /** Спалах елемента сторінки. Не клас з `animation`: той замінив би власну анімацію елемента (вхід з `opacity:0` — і блок зникав на
     *  1,5 с, а потім входив знову). Тінь ДОДАЄТЬСЯ до сторінкової (`composite: 'add'`), контур на час спалаху замінюється. */
    _flash(el) {
      for (const a of this._flashes || []) a.cancel();
      this._flashes = [];
      const timing = { duration: 1500, easing: 'ease', id: FLASH_ID };
      try {
        this._flashes.push(el.animate([{ outline: '3px solid #FBBC55', outlineOffset: '2px' }, { outline: '3px solid transparent' }], timing));
        this._flashes.push(el.animate([{ boxShadow: '0 0 0 4px rgba(251,188,85,.4)' }, { boxShadow: 'none' }], { ...timing, composite: 'add' }));
      } catch (e) { /* старий рушій без неявних кадрів чи `composite` — без спалаху */ }
    },

    // Full-screen preview of a comment's screenshot; click anywhere (or Esc) to close.
    // `fallback` — вбудована мініатюра: повна адреса могла вмерти (інший порт, інша задача) — один перехід, без циклу.
    _openLightbox(src, fallback) {
      if (!src) return;
      const lb = document.createElement('div'); lb.className = 'cllb';
      const img = document.createElement('img'); img.alt = 'comment snapshot';
      img.onerror = () => { img.onerror = null; if (fallback && fallback !== src) img.src = fallback; };
      img.src = src;
      lb.appendChild(img); lb.onclick = () => lb.remove();
      this._sh.appendChild(lb);
    },

    _render() {
      // Sort: creation order (new/old), or by close-recency (closed = most recently resolved first).
      // Close time lives in meta.resolvedAt (jsonb → persists through Supabase); tolerate the
      // old top-level field and comments with no recorded close time (fall back to newest-created).
      const closedAt = (c) => (c.meta && c.meta.resolvedAt) || c.resolvedAt || 0;
      const bySort = this._sort === 'closed'
        ? (a, b) => (closedAt(b) - closedAt(a)) || (this._seqOf(b) - this._seqOf(a))
        : (a, b) => (this._seqOf(a) - this._seqOf(b)) * (this._sort === 'old' ? 1 : -1);
      const open = this.comments.filter((c) => c.status === 'open' && this._inScope(c)).sort(bySort);
      const hist = this.comments.filter((c) => c.status === 'resolved' && this._inScope(c)).sort(bySort);
      // Відкриті пини ВІДОМИХ інших ітерацій (не поточна, не legacy) — не на макеті,
      // а окремою секцією з ручним переносом. Legacy сюди не потрапляє (воно в scope).
      const prevIter = this.comments
        .filter((c) => c.status === 'open' && !this._inScope(c) && this._pinIter(c) != null)
        .sort(bySort);
      // Badge on the FAB: open comments on THIS page (by route; legacy w/o route count as here).
      // Полотно: «ця сторінка» — усе полотно, тобто всі сторінки ітерації на екрані.
      const route = location.pathname + location.hash;
      const hereOpen = this.anchors ? open.length
        : open.filter((c) => !c.meta || !c.meta.route || c.meta.route === route).length;
      if (this._cbadge) { this._cbadge.textContent = hereOpen; this._cbadge.hidden = hereOpen === 0; }
      if (this._speektxt) this._speektxt.textContent = hereOpen ? `Show comments · ${hereOpen}` : 'Show comments';
      if (this._total) this._total.textContent = this.comments.length;
      // Tabs: show only the active set (Open | Closed), not both stacked. Counts are totals.
      const tab = this._tab || 'open';
      if (this._tabOpen) { this._tabOpen.textContent = `Open (${open.length})`; this._tabOpen.classList.toggle('active', tab === 'open'); }
      if (this._tabClosed) { this._tabClosed.textContent = `Closed (${hist.length})`; this._tabClosed.classList.toggle('active', tab === 'resolved'); }
      let list = tab === 'resolved' ? hist : open;
      // Search filter (text / author / #number / date / selected phrase), within
      // the active tab. "#12" is an exact comment-number lookup; anything else is
      // a substring match over everything shown on the card.
      const q = this._query;
      if (q) {
        const mNum = q.match(/^#(\d+)$/);
        list = mNum
          ? list.filter((c) => this._seqOf(c) === +mNum[1])
          : list.filter((c) => (`#${this._seqOf(c)} ${c.text} ${c.author} ${c.ts || ''} ${(c.meta && c.meta.sel) || ''}`).toLowerCase().includes(q));
      }
      const empty = q ? 'No comments match your search.'
        : (tab === 'resolved' ? 'No closed comments yet.'
          : 'No open comments yet. Pull the “Comment” tab, then click any element on the page.');
      const mainHtml = list.length ? list.map((c) => this._card(c, tab === 'resolved')).join('') : `<div class="empty">${empty}</div>`;
      // Пини інших ітерацій — окремою згортаною секцією (тільки на вкладці Open),
      // не на макеті. Кожен можна свідомо перенести копією на поточну ітерацію.
      const prevSection = (tab === 'open' && prevIter.length)
        ? `<details class="cl-prev"><summary>${icon('sort', 13)} З попередніх ітерацій (${prevIter.length})</summary>`
          + prevIter.map((c) => `<div class="cl-prev-item"><div class="cl-prev-meta">Іт.${this._pinIter(c)} · ${esc(c.author)}</div><div class="cl-prev-text">${esc(c.text)}</div><button class="ghost cl-carry" data-cl-act="carry" data-cl-id="${c.id}">${icon('arrow', 13)} Перенести сюди</button></div>`).join('')
          + `</details>`
        : '';
      this._list.innerHTML = mainHtml + prevSection;
      this._placePins();
      this._emitChange();
    },
    _card(c, isHist) {
      // Inline edit mode for this card.
      if (c.id === this._editingId) {
        return `<div class="c editing" id="c${c.id}">
          <div class="top"><span class="seq">${this._seqOf(c)}</span><span class="who">${esc(c.author)}</span></div>
          <div class="editform">
            <textarea class="editta">${esc(c.text)}</textarea>
            <div class="acts"><button class="primary" data-cl-act="edit-save" data-cl-id="${c.id}" data-tip="Save" aria-label="Save">${icon('check')}</button><button class="ghost" data-cl-act="edit-cancel" data-cl-id="${c.id}" data-tip="Cancel" aria-label="Cancel">${icon('x')}</button></div>
          </div></div>`;
      }
      const badge = c.status === 'open'
        ? '<span class="badge open"><span class="d"></span>open</span>'
        : '<span class="badge resolved"><span class="d"></span>resolved</span>';
      const mm = c.meta && c.meta.mode;
      const mtag = mm && mm !== 'element'
        ? `<span class="mtag">${mm === 'multi' ? icon('multi', 12) + (c.meta.count || '') : mm === 'area' ? icon('area', 12) + 'area' : icon('text', 12) + 'text'}</span>` : '';
      // Technical anchor info (pinned tag / version / fp / html snapshot) stays in the stored
      // comment for AI export & debugging, but is intentionally NOT shown to the reviewer.
      const when = `<div class="when">${icon('clock', 12)}${c.ts ? markMatch(c.ts, this._query) : 'time unknown'}</div>`
        + (Array.isArray(c.replies) && c.replies.length ? `<div class="when">${c.replies.length} ${c.replies.length === 1 ? 'reply' : 'replies'}</div>` : '');
      /* Ширина — поруч із часом, не в технічному блоці: вона міняє СМИСЛ
         коментаря, а не пояснює його походження. */
      const vp = (c.meta && c.meta.viewport) || null;
      const vptag = vp && vp.w
        ? `<span class="vptag">${vpBand(vp.w)} · ${vp.w}×${vp.h || '?'}</span>` : '';
      const acts = c.status === 'open'
        ? `<button class="ghost" data-cl-act="resolve" data-cl-id="${c.id}" data-tip="Resolve" aria-label="Resolve comment">${icon('check')}</button>`
        : `<button class="ghost" data-cl-act="reopen" data-cl-id="${c.id}" data-tip="Reopen" aria-label="Reopen comment">${icon('reopen')}</button>`;
      const route = location.pathname + location.hash;
      // Полотно: «на іншій сторінці» не буває — клік по картці летить до піна камерою.
      const elsewhere = !this.anchors && !!(c.meta && c.meta.route && c.meta.route !== route);
      const sel = c.meta && c.meta.sel ? `<div class="csel">on: “${markMatch(String(c.meta.sel).slice(0, 120), this._query)}”</div>` : '';
      const shot = c.meta && c.meta.shot ? `<img class="shot" src="${c.meta.shot}" alt="snapshot at comment time">` : '';
      const other = elsewhere ? `<div class="otherpage">${icon('arrow', 13)}on another page — open</div>` : '';
      /* Пін є, а його елемента зараз немає на екрані (інший крок/стан SPA) —
         кажемо це вголос, а не мовчимо на кліку (fb-06102026-c38f46). */
      const offscreen = !this.anchors && !elsewhere && c.status === 'open' && this._offscreen(c);
      const where = offscreen ? ctxLine(c.meta && c.meta.ctx) : '';
      const off = offscreen ? `<div class="offscreen">${icon('area', 13)}<span>Елемента зараз немає на екрані — інший крок чи стан сторінки${where ? `. Був: ${esc(where)}` : ''}</span></div>` : '';
      // Jump-to-element affordance, moved into the card header as an icon-only arrow.
      const jumpTip = elsewhere ? 'Open page' : offscreen ? 'Show snapshot' : 'Go to element';
      const jump = c.status === 'open' ? `<span class="jump" data-tip="${jumpTip}" aria-label="${jumpTip}">${icon('arrow', 15)}</span>` : '';
      return `<div class="c ${isHist ? 'hist' : ''}" id="c${c.id}">
        <div class="top"><span class="seq">${this._seqOf(c)}</span><span class="who">${markMatch(c.author, this._query)}</span>${mtag}${badge}${jump}</div>
        <div class="body">${markMatch(c.text, this._query)}</div>${sel}${when}${vptag ? `<div class="when">${icon('area', 12)}${vptag}</div>` : ''}${other}${off}${shot}
        <div class="acts"><button data-cl-act="edit" data-cl-id="${c.id}" data-tip="Edit" aria-label="Edit">${icon('edit')}</button>${acts}<button class="danger" data-cl-act="delete" data-cl-id="${c.id}" data-tip="Delete" aria-label="Delete">${icon('trash')}</button></div></div>`;
    },

    // Durability: nothing a reviewer typed should ever be lost. We mirror to
    // localStorage synchronously (survives a crash or a failed network write),
    // then write the primary store; only after the primary confirms do we clear
    // the "pending" marks. _recoverBackup() re-pushes anything still pending.
    // Синхронний бекап у localStorage (переживає крах чи невдалу мережу). Кличемо
    // і з _persist, і одразу на створення пина — бо реальний persist тепер чекає
    // на захват+заливку скриншота, і без цього було б вікно втрати.
    //
    // ⛔ У бекап ідуть ЛИШЕ неконфірмовані піни (`_pending`) — відновлення й так
    // бере тільки їх. Раніше тут лежав увесь список зі знімком HTML і скріном у
    // base64, ключі не витіснялись, і за кілька задач localStorage (~5 млн
    // символів на origin) забивався: будь-який наступний запис падав мовчки
    // в `catch {}`, і пін жив лише в памʼяті вікна (fb 05.11.2026).
    _backupNow() {
      const pending = this.comments.filter((c) => c._pending)
        .map(stripRuntime).map((c) => ({ ...c, _pending: true }));
      let store = null;
      try { store = localStorage; } catch (e) {}
      this._backupOk = writeBackup(store, this._backupKey, pending);
      if (!this._backupOk) console.warn('[comment-layer] local backup failed (storage full?) — unsynced comments live only in this window');
    },
    _withTimeout(p, ms) {
      return Promise.race([Promise.resolve(p),
        new Promise((res) => setTimeout(() => res(null), ms))]);
    },
    async _persist() {
      // Лічильник поколінь: лише НАЙНОВІШИЙ запис знімає «в польоті» (старіший, що встиг раніше, не знімає позначки новіших змін).
      const gen = this._saveGen = (this._saveGen || 0) + 1;
      const plain = this.comments.filter((c) => !c._awaitShot).map(stripRuntime);   // пін, чий знімок ще триває, у сховище не йде (бекап і панель його мають)
      this._backupNow();
      try {
        const res = this.store.save(plain);
        if (res && typeof res.then === 'function') await res;   // Supabase adapter throws on failure
        if (gen === this._saveGen) {
          this.comments.forEach((c) => {                        // confirmed synced
            if (c._awaitShot) return;                           // його в цьому записі не було
            c._pending = false;
            delete c._goneReplies;
            if (Array.isArray(c.replies)) c.replies.forEach((r) => { if (r) r._pending = false; });
          });
          this._backupNow();                                    // нічого не висить → ключ прибрано
        }
      } catch (e) {
        console.warn('[comment-layer] primary store save failed; comments kept in local backup for retry', e && e.message);
      }
    },
    _recoverBackup() {
      let backup = [];
      try { backup = JSON.parse(localStorage.getItem(this._backupKey) || '[]'); } catch (e) { return; }
      if (!Array.isArray(backup)) return;
      const have = new Set(this.comments.map((c) => c.id));
      // Only truly-unsynced comments (still _pending) that the primary store is
      // missing — a comment that synced then got deleted by someone else is NOT
      // pending, so it is correctly left deleted rather than resurrected.
      const missing = backup.filter((c) => c && c.id && c._pending && !have.has(c.id))
        .map(({ _pending, ...c }) => ({ ...c, _pending: true })); // stay pending until re-sync confirms
      if (!missing.length && !backup.some((c) => c && c._pending)) {
        // Старий формат: синхронізований список цілком. Відновлювати нічого — звільняємо місце.
        try { localStorage.removeItem(this._backupKey); } catch (e) {}
      }
      if (missing.length) {
        this.comments = this.comments.concat(missing);
        this._persist();
        console.warn('[comment-layer] recovered ' + missing.length + ' unsynced comment(s) from local backup');
      }
    },
    _version() { return this._ver || (this._ver = 1); },

    // --- Скоуп пінів за ітерацією. Пін живе на СВОЇЙ ітерації; legacy (нечитана
    // ітерація) видно скрізь; якщо поточна ітерація не визначена — скоуп вимкнено.
    _pinIter(c) { const m = c && c.meta; return iterationOf(m && (m.iteration != null ? m.iteration : m.version)); },
    _curIter() { return iterationOf(this.appVersion); },
    _inScope(c) {
      const cur = this._curIter();
      if (cur == null) return true;               // немає поточної → показуємо все (безпечно)
      const pi = this._pinIter(c);
      return pi == null || pi === cur;            // legacy → скрізь; інакше — тільки своя
    },
    // Ручний перенос-КОПІЯ пина з іншої ітерації на поточну. Новий id + новий seq,
    // той самий fp (спробує заякоритись на поточному DOM; не вийде — лишиться в
    // списку без крапки). Оригінал не чіпаємо — історія на своїй ітерації.
    _carryToCurrent(id) {
      const src = this.comments.find((x) => x.id === id);
      if (!src) return;
      const copy = {
        id: genId(), author: getUser(this.user, this.opts && this.opts.defaultUser, this._hostOpts).name, text: src.text, status: 'open',
        fp: src.fp, htmlSnapshot: src.htmlSnapshot,
        meta: Object.assign({}, src.meta, {
          iteration: this._curIter(), version: this.appVersion,
          route: location.pathname + location.hash, seq: this._nextSeq(),
          carriedFrom: { id: src.id, iteration: this._pinIter(src) },
        }, this.anchors ? carryCanvasMeta(src.meta, this._curIter()) : null),
        bornV: this._version(), ts: nowStamp(), _pending: true,
        ...(src._aud ? { _aud: src._aud } : {}),
      };
      this.comments.push(copy);
      this._emit('onAdd', copy.id);
      this._persist(); this._relocate(); this._render(); this._placePins();
    },
    // Stable display number, assigned once at creation and persisted in meta.seq
    // so deleting one comment never renumbers the others. Legacy comments without
    // a stored seq fall back to their position.
    _seqOf(c) { return (c.meta && c.meta.seq) || (this.comments.indexOf(c) + 1); },
    _nextSeq() {
      const maxExisting = this.comments.reduce((m, c) => Math.max(m, (c.meta && c.meta.seq) || 0), 0);
      const next = Math.max(this._seqHigh || 0, maxExisting) + 1;   // never reuse a deleted number
      this._seqHigh = next;
      try { localStorage.setItem(this._seqHighKey, String(next)); } catch (e) {}
      return next;
    },
    // Assign a stable number to any comment that predates meta.seq, so numbers
    // are unique and never shift. Persisted once, then a no-op on later loads.
    _backfillSeq() {
      let max = this.comments.reduce((m, c) => Math.max(m, (c.meta && c.meta.seq) || 0), 0);
      let changed = false;
      for (const c of this.comments) {
        if (!(c.meta && c.meta.seq)) { c.meta = c.meta || {}; c.meta.seq = ++max; changed = true; }
      }
      if (changed) this._persist();
    },
    _bumpVersion() { this._ver = this._version() + 1; },

    // Manual status controls (complement the automatic version-aware resolve).
    resolveComment(id) {
      const c = this.comments.find((x) => x.id === id); if (!c || c.status === 'resolved') return;
      c.status = 'resolved'; c.resolvedV = this._version(); c.resolveReason = 'resolved manually'; c.meta = c.meta || {}; c.meta.resolvedAt = Date.now(); c._el = null;
      this._persist(); this._render(); this._placePins();
    },
    reopenComment(id) {
      const c = this.comments.find((x) => x.id === id); if (!c || c.status === 'open') return;
      c.status = 'open'; c.resolvedV = null; c.resolveReason = null;
      if (c.meta) delete c.meta.resolvedAt;   // close-time no longer applies (it drives the "recently closed" sort)
      delete c.resolvedAt;                    // legacy top-level field, same reason
      const m = findMatch(c.fp, this.target);
      c._el = (m.el && m.score >= MATCH_THRESHOLD) ? m.el : null;
      this._persist(); this._render(); this._placePins();
    },
    removeComment(id, opts) {
      const c = this.comments.find((x) => x.id === id); if (!c) return;
      // Оболонка Deai (етап В) питає сама — у картці своєї панелі — і передає `{ confirmed: true }`.
      // Власна панель коментатора (сторінка без host, превʼю) — як було, з confirm().
      if (!(opts && opts.confirmed === true) && typeof confirm === 'function' && !confirm('Delete this comment permanently?')) return;
      if (this.store.remove) this.store.remove([id]);          // hard-delete in backing store
      this.comments = this.comments.filter((x) => x.id !== id);
      this._persist(); this._render(); this._placePins();
    },

    // public helpers
    open() { this._openPanel(); },
    toggle() { this._panel.classList.contains('show') ? this._closePanel() : this._openPanel(); },
    getComments() { return this.comments.map(stripRuntime); },

    /* ---- Вигляд і мова форм від хоста (`host.theme`, `host.labels`) ---- */
    /** Токени теми хоста → `.root` (`--<ключ>`, клас `themed`, один `<style data-cl-theme>`). Без `host.theme`, при винятку чи коли
     *  жодне значення не пройшло фільтр, нічого не ставиться (а раніше поставлене знімається). Кличеться при побудові й при
     *  кожному відкритті форми, тож зміна теми оболонки діє з наступної форми. */
    _applyTheme() {
      const root = this._sh; if (!root) return;
      const h = this._hostOpts;
      let raw = null;
      if (h && typeof h.theme === 'function') { try { raw = h.theme(); } catch (e) { raw = null; } }
      const ok = themeFilter(raw);
      const keys = Object.keys(ok);
      this._themeOk = ok;
      /* Токени — лише на самих формах (`.mcompose` постійна, `.compose` — кожна при відкритті, `_themeForm`): піни, `.pinpop`,
         лайтбокс і решта шару лишаються з власною палітрою. Клас `themed` на `.root` — лише для селекторів. */
      root.querySelectorAll('.mcompose,.compose').forEach((f) => this._themeForm(f));
      const sr = root.getRootNode();
      const have = sr && sr.querySelector ? sr.querySelector('style[data-cl-theme]') : null;
      if (!keys.length) {
        if (have) have.remove();
        root.classList.remove('themed'); this._themeKeys = [];
        return;
      }
      root.classList.add('themed');
      if (!have && sr && sr.appendChild) {
        const st = document.createElement('style'); st.setAttribute('data-cl-theme', ''); st.textContent = THEME_STYLE; sr.appendChild(st);
      }
      this._themeKeys = keys;
    },
    /** Токени поточної теми — на форму `f` (і зняття тих, яких у темі вже нема). */
    _themeForm(f) {
      const ok = this._themeOk || {};
      (this._themeKeys || []).forEach((k) => { if (!(k in ok)) f.style.removeProperty('--' + k); });
      Object.keys(ok).forEach((k) => f.style.setProperty('--' + k, ok[k]));
    },
    /** Підписи форм від хоста: лише непорожні рядки відомих ключів; решта — англійський текст як був. */
    _labels() {
      const h = this._hostOpts; const r = {};
      if (!h || typeof h.labels !== 'function') return r;
      let o = null; try { o = h.labels(); } catch (e) { o = null; }
      if (o && typeof o === 'object') LABEL_KEYS.forEach((k) => { if (typeof o[k] === 'string' && o[k]) r[k] = o[k]; });
      if (o && o.tagNames && typeof o.tagNames === 'object') r.tagNames = Object.fromEntries(Object.entries(o.tagNames).filter(([k, v]) => typeof v === 'string' && v));
      return r;
    },
    /** Рядок цілі для форми: тег (у темі — чипом `<code>`) і, коли є текст, шаблон `target`; без тексту — самий тег. */
    _targetHTML(L, tag, text) {
      const themed = this._sh.classList.contains('themed');
      const raw = themed ? '<code>' + esc(tag) + '</code>' : '&lt;' + esc(tag) + '&gt;';
      const tx = (text || '').slice(0, 50);
      const names = themed && L && L.tagNames ? L.tagNames : null;            // лише з хоста; без нього — рівно як було
      if (L.target) {
        if (!names) return tx ? fillLabel(L.target, { tag: raw, text: esc(tx) }) : raw;
        const nm = Object.prototype.hasOwnProperty.call(names, tag) ? names[tag] : '';
        const tg = nm ? esc(nm) : (tx ? '' : raw);                              // невідомий тег: з текстом — лише текст; без тексту — сам тег, ціль не порожня
        return (tx ? fillLabel(L.target, { tag: tg, text: esc(tx) }) : tg).trim();
      }
      return raw + (tx ? ' · “' + esc(tx) + '”' : '');
    },
    /** Підписи форми «Кілька» (вона одна на весь час життя): переписуємо лише коли набір підписів змінився. Без підписів — розмітка
     *  не чіпається взагалі. `.mccount` після переписування знаходимо знову й наповнюємо поточним лічильником. */
    _applyMultiLabels() {
      const mc = this._mcompose; if (!mc) return;
      const L = this._labels(); const key = JSON.stringify(L);
      if (key === (this._mlabKey || '{}')) return;
      this._mlabKey = key;
      const head = mc.querySelector('.mchead');
      if (head) {
        const n = '<b class="mccount">' + (this._multiSel ? this._multiSel.length : 0) + '</b>';
        head.innerHTML = icon('multi', 14) + (L.multiTitle ? fillLabel(L.multiTitle, { n }) : 'Comment on ' + n + ' element(s)');
        this._mccount = head.querySelector('.mccount');
      }
      const ta = mc.querySelector('.mcta'); if (ta) ta.setAttribute('placeholder', this._ph(L, 'Leave a change request…'));
      const cl = mc.querySelector('.mccancel'); if (cl) cl.textContent = L.clear || 'Clear';
      const sv = mc.querySelector('.mcsave'); if (sv) sv.innerHTML = icon('check') + esc(L.submit || 'Comment');
    },
    /** Показ форми «Кілька»: тема й підписи оболонки на цю мить. */
    _prepMulti() { this._applyTheme(); this._applyMultiLabels(); },

    /* ---- API хоста (Deai 0.26.0) ---- */
    /** Скільки px справа у вікні коментатора займає ХОСТ (його панель): композер і підказки не лягають під неї. Без хоста,
     *  без колбека, нечисло чи виняток — 0. */
    _hostInset() {
      const h = this._hostOpts;
      if (!h || typeof h.rightInset !== 'function') return 0;
      try { const n = +h.rightInset(); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
    },
    /** Скільки px знизу вікна коментатора займає ХОСТ (острівець): форми не лягають під нього. Без колбека, нечисло, виняток — 0. */
    _hostBottomInset() {
      const h = this._hostOpts;
      if (!h || typeof h.bottomInset !== 'function') return 0;
      try { const n = +h.bottomInset(); return Number.isFinite(n) && n > 0 ? n : 0; } catch (e) { return 0; }
    },
    /** Форма «Кілька» в режимі хоста: правий край — від панелі хоста, низ — над острівцем. */
    _placeHostMulti() {
      this._mcompose.style.right = (this._hostInset() + 20) + 'px';
      this._mcompose.style.bottom = (this._hostBottomInset() + 12) + 'px';
    },
    /** Вибір режиму — і кнопкою смужки (без хоста), і хостом (`setMode`). */
    _pickMode(m) {
      this._clearMulti(); this._clearArea(); this._setHover(false); // drop any element outline
      this._mode = m;
      this._sh.querySelectorAll('.mode:not(.mstop):not(.mfreeze)').forEach((x) => x.classList.toggle('active', x.getAttribute('data-mode') === m));
      this._mcompose.classList.toggle('show', m === 'multi'); // multi uses a modal
      if (m === 'multi') { this._prepMulti(); this._refreshMultiAuds(); if (this._hostOpts) this._placeHostMulti(); }
      this._armComment(true); // picking a mode readies commenting
    },
    /** Інструмент коментування для хоста (Deai 0.27.0, поправка 19): режим, заморозка, увімкнено, доступні режими
     *  (полотно — лише `element`, заморозки там нема: це не сторінка). */
    tool() {
      return { mode: this._mode, freeze: !!this.freeze, armed: !!this.commentMode,
        modes: this.anchors ? ['element'] : ['element', 'text', 'multi', 'area'], canFreeze: !this.anchors };
    },
    /** Вибрати режим (= кнопка смужки): вмикає коментування. Недоступний чи невідомий — `false`. */
    setMode(m) {
      if (!this._inited || this.tool().modes.indexOf(m) < 0) return false;
      this._pickMode(m);
      return true;
    },
    setFreeze(on) {
      if (!this._inited || this.anchors) return false;
      this._setFreeze(!!on);
      return true;
    },
    /** Аудиторії для чипів адресата у формі: лише з хостом і ≥ 2 аудиторіями (Deai 0.27.0). Без хоста — `[]`: форма як була. */
    _formAuds() {
      const a = this.opts && this.opts.audiences;
      if (!this._hostOpts || !Array.isArray(a)) return [];
      const ok = a.filter((x) => x && typeof x.id === 'string' && x.id);
      return ok.length >= 2 ? ok : [];
    },
    /** Адресат за замовчуванням: `host.defaultAudience` (функція чи рядок), якщо він серед аудиторій, інакше перша. */
    _defaultAud(auds) {
      if (this._aimAud && auds.some((x) => x.id === this._aimAud)) return this._aimAud;
      const d = this._hostOpts && this._hostOpts.defaultAudience;
      let v = null;
      try { v = typeof d === 'function' ? d() : d; } catch (e) { v = null; }
      return auds.some((x) => x.id === v) ? v : auds[0].id;
    },
    /** Адресат, якого зараз задає ІНСТРУМЕНТ хоста («Коментар»/«Запитати агента»), або `null`. Перевіряється щоразу: командний канал міг упасти — тоді аудиторія лишилась одна, і інструмент нічого не вирішує. */
    _pinAudNow() { const a = this._pinAud; return a && this._formAuds().some((x) => x.id === a) ? a : null; },
    /** Значок-марка аудиторії, яку зараз задає ІНСТРУМЕНТ хоста (`audiences[i].mark`, лише імʼя з ICONS), інакше `null`. */
    _pinMark() {
      const id = this._pinAudNow(), list = this.opts && this.opts.audiences;
      const a = id && Array.isArray(list) ? list.find((x) => x && x.id === id) : null;
      return a && typeof a.mark === 'string' && Object.prototype.hasOwnProperty.call(ICONS, a.mark) ? a.mark : null;
    },
    /** Хост озброює інструмент: адресат задано — форма без чипів. `null` — знову чипи (як без виклику). */
    setAudience(id) {
      if (!this._inited) return false;
      if (id == null) { this._pinAud = null; this._syncMultiAud(); return true; }
      if (!this._hostOpts || !this._formAuds().some((x) => x.id === id)) return false;
      this._pinAud = id; this._syncMultiAud(); return true;
    },
    /** Форма «Кілька» могла вже стояти відкритою: чипи й плейсхолдер перемальовуємо одразу, а не при наступному показі. */
    _syncMultiAud() {
      const mc = this._mcompose;
      if (!mc || !mc.classList.contains('show')) return;
      this._refreshMultiAuds();
      const ta = mc.querySelector('.mcta'); if (ta) ta.setAttribute('placeholder', this._ph(this._labels(), 'Leave a change request…'));
      this._syncMultiSubmit();
    },
    /** Підпис головної кнопки за адресатом (живий хост): `submitLocal`/`submitProject`, інакше `submit`, інакше англійський запасний.
     *  Без живого хоста — рівно `L.submit || 'Comment'`, як було. */
    _submitLabel(L, a) {
      if (!this._live()) return L.submit || 'Comment';
      const k = a === 'local' ? 'submitLocal' : a === 'project' ? 'submitProject' : '';
      return (k && L[k]) || L.submit || 'Comment';
    },
    /** Плейсхолдер форми за адресатом інструмента; запасний рядок — власний у кожної форми. */
    _ph(L, fallback, aud) {
      const a = aud !== undefined ? aud : this._pinAudNow(), k = a === 'local' ? 'placeholderLocal' : a === 'project' ? 'placeholderProject' : '';
      return (k && L[k]) || L.placeholder || fallback;
    },
    /* ---- Живий прототип (Deai 0.42, `host.live`): коментар — жест, а не режим ----
       Без `host.live` (сторінка без хоста, превʼю) нічого з цього не діє: режим коментування — як був, до вимкнення. */
    _live() { return !!(this._hostOpts && this._hostOpts.live); },
    /** ⌥-приціл дозволено зараз: лише живий хост, полотно — лише на екрані, і лише коли хост каже «так» (`host.gesture`: функція чи булеве). */
    _gestureOk() {
      const h = this._hostOpts;
      if (!this._live()) return false;
      if (this.anchors && typeof this.anchors.active === 'function' && !this.anchors.active()) return false;
      try { return !!(typeof h.gesture === 'function' ? h.gesture() : h.gesture); } catch (e) { return false; }
    },
    /** Подія миші з утриманим ⌥, що цілиться в сторінку чи кадр полотна, поки прицілу нема: ціль — не наш шар (відкрита форма не заважає — вона переходить на нову ціль, як і в `_openCompose`);
     *  на полотні — кадр під курсором (`anchors.hit`: сам кадр, а не UI оболонки над ним), на сторінці — елемент цілі. */
    _altAim(e) {
      if (!(e && e.altKey && !this.commentMode && this._gestureOk()
        && e.target && e.target.nodeType === 1 && !this._host.contains(e.target))) return false;
      if (this.anchors) return !!(typeof this.anchors.hit === 'function' && this.anchors.hit(e.clientX, e.clientY));
      return this.target.contains(e.target);
    },
    /** Живий хост: приціл діє на ОДИН коментар — форма відкрилась (чи «Кілька» надіслано), приціл знято, режим знову «Елемент». */
    _aimDone() {
      if (!this._live()) return;
      this._aimAud = null;   // форму вже побудовано з нього (приціл чи ⌥-жест)
      if (this.commentMode) this._armComment(false);
      if (this._mode !== 'element') {
        this._mode = 'element';
        this._sh.querySelectorAll('.mode:not(.mstop):not(.mfreeze)').forEach((x) => x.classList.toggle('active', x.getAttribute('data-mode') === 'element'));
      }
    },
    /** Стартовий адресат прицілу (живий хост, ≥ 2 аудиторії): явний (`setCommentMode(on, aud)`) → `host.startAudience()` → `null`
     *  (далі `_defaultAud`). Лише id з `_formAuds()`; виняток у колбеку — `null`. */
    _resolveAim(explicit) {
      if (!this._live()) return null;
      const auds = this._formAuds();
      if (!auds.length) return null;
      const ok = (v) => (typeof v === 'string' && auds.some((x) => x.id === v) ? v : null);
      let h = null;
      try { const f = this._hostOpts.startAudience; h = typeof f === 'function' ? f() : f; } catch (e) { h = null; }
      return ok(explicit) || ok(h);
    },
    /** Курсор прицілу (живий хост): форма піна адресата. Полотно — гачок `anchors.aim(css)`; сторінка — ледачий `<style data-cl-aim>`
     *  (усі елементи, крім самого шару). `null` — зняти. Без живого хоста нічого не робить. */
    _setAimCursor(aud) {
      if (!this._live()) return;
      const css = aud ? aimCursorCss(aud) : '';
      if (css === this._aimCssNow) return;
      this._aimCssNow = css;
      if (this.anchors) { if (typeof this.anchors.aim === 'function') this.anchors.aim(css); return; }
      if (!this._aimStyle) {
        if (!css) return;
        this._aimStyle = document.createElement('style'); this._aimStyle.setAttribute('data-cl-aim', '');
        document.head.appendChild(this._aimStyle);
      }
      this._aimStyle.textContent = css ? `html,html *:not([data-comment-layer]){cursor:${css} !important}` : '';
    },
    /** Адресат нової форми до вибору: перемикач (≥ 2 аудиторії) — типовий; канал без команди (`local`) — агент; одна аудиторія — вона. */
    _liveAud() {
      if (!this._live()) return undefined;
      const auds = this._formAuds();
      if (auds.length && !this._pinAudNow()) return this._defaultAud(auds);
      if (this.appLocal) return 'local';
      const raw = this.opts && Array.isArray(this.opts.audiences) ? this.opts.audiences.filter((x) => x && typeof x.id === 'string' && x.id) : [];
      return raw.length === 1 ? raw[0].id : undefined;
    },
    /** Перемикач адресата змінився: плейсхолдер і чернетка піна — за новим адресатом, фокус — назад у поле. */
    _onAudPick(box, L, fallback) {
      if (!this._live()) return;
      const aud = this._pickedAud(box);
      const ta = box.querySelector('textarea');
      if (ta) { ta.setAttribute('placeholder', this._ph(L, fallback, aud)); ta.focus(); }
      const sv = box.querySelector('.save'); if (sv) sv.textContent = this._submitLabel(L, aud);
      this._paintDraft(aud);
    },
    /** Tab у полі (живий хост, є перемикач) — наступний адресат; без перемикача Tab лишається звичайним. */
    _tabFlip(e, box) {
      if (e.key !== 'Tab' || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._live()) return false;
      const bs = Array.from(box.querySelectorAll('.caud-b'));
      if (bs.length < 2) return false;
      e.preventDefault();
      const i = bs.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
      bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].click();
      return true;
    },
    /** Чернетка піна (живий хост): адресата видно формою ще до надсилання — агент із маркою, команда — паперова бульбашка; без номера. */
    _paintDraft(aud) {
      if (!this._live() || !this._draftAt) return;
      let p = this._draft;
      if (!p) { p = this._draft = document.createElement('div'); p.className = 'pin draft'; p.setAttribute('aria-hidden', 'true');
        // Інлайн, а не правилом у STYLE: без живого хоста тіньовий DOM і стилі лишаються байт у байт як були.
        p.style.pointerEvents = 'none'; this._pins.appendChild(p); }
      this._paintPin(p, { label: '', mark: this._markOf({ _aud: aud || this._liveAud() }), ids: [] });
      p.style.left = this._draftAt.x + 'px'; p.style.top = this._draftAt.y + 'px';
    },
    _dropDraft() { if (this._draft) { this._draft.remove(); this._draft = null; } this._draftAt = null; },
    /** Закрити форму піна (надіслано, «Скасувати», Esc, нова форма): разом із нею зникає чернетка піна. */
    _closeCompose(box) { if (box) box.remove(); this._dropDraft(); },
    _audChipsHTML() {
      if (this._pinAudNow()) return '';
      const auds = this._formAuds();
      if (!auds.length) return '';
      const cur = this._defaultAud(auds);
      return '<div class="caud" role="group">' + auds.map((x) => `<button type="button" class="caud-b" data-pick="${esc(x.id)}"`
        + ` aria-pressed="${x.id === cur}">${icon(x.icon, 13)}<span>${esc(x.label)}</span></button>`).join('')
        + '</div><div class="caud-note"></div>';
    },
    /** Чипи: один натиснутий; рядок під ними — `note` вибраної аудиторії (напр. «команда бачить це в превʼю»). `onPick` — після кліку. */
    _wireAudChips(box, onPick) {
      const auds = this._formAuds();
      const note = box.querySelector('.caud-note');
      const sync = () => {
        const on = box.querySelector('.caud-b[aria-pressed="true"]');
        const a = on && auds.find((x) => x.id === on.getAttribute('data-pick'));
        if (note) note.textContent = a && typeof a.note === 'string' ? a.note : '';
      };
      box.querySelectorAll('.caud-b').forEach((b) => {
        b.onclick = () => {
          box.querySelectorAll('.caud-b').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          sync();
          if (typeof onPick === 'function') onPick();
        };
      });
      sync();
    },
    _pickedAud(box) {
      const pin = this._pinAudNow();
      if (pin) return pin;
      const on = box && box.querySelector('.caud-b[aria-pressed="true"]');
      return on ? on.getAttribute('data-pick') : null;
    },
    /** Марка піна (спека пінів 2.4): канал без команди (`local`) — `agent`; інакше — поле `mark` аудиторії адресата (імʼя значка
     *  з ICONS), або `null`. Колір адресата (`audiences[i].color`) пін більше не бере: тон дає стан, агента видно з марки. */
    _markOf(c) {
      if (!c) return null;
      if (this.appLocal) return 'agent';
      const list = c._aud && this.opts && Array.isArray(this.opts.audiences) ? this.opts.audiences : null;
      const a = list && list.find((x) => x && x.id === c._aud);
      return a && typeof a.mark === 'string' && Object.prototype.hasOwnProperty.call(ICONS, a.mark) ? a.mark : null;
    },
    /** Вміст піна (марка або гліф кластера, номер) — перемальовується лише коли змінився; далі тон за станом хоста. */
    _paintPin(p, { label, mark = null, glyph = false, ids, off = false, inkIds = [] }) {
      const key = (glyph ? '#' : '') + (mark || '') + '|' + label;
      if (p._key !== key) {
        p._key = key;
        p.textContent = '';
        const logo = !glyph && mark === 'agent';   // пін агента — силует логотипа з номером усередині (спека пінів 2.1)
        if (p.classList.contains('lg') !== logo) {
          /* Форма змінилась на піні, що вже стоїть (адресат прийшов пізніше, елемент узято з пулу): точка прив'язки інша —
             пін стає на неї одразу, без ковзання transform і без згасання фону бульбашки. */
          p.style.transition = 'none'; p.classList.toggle('lg', logo); void p.offsetWidth; p.style.transition = '';
        }
        if (logo) p.insertAdjacentHTML('beforeend', logoPinSVG(label));
        else if (glyph || mark) p.insertAdjacentHTML('beforeend', icon(glyph ? 'comment' : mark, glyph ? 12 : 14));
        if (label) { const s = document.createElement('span'); s.textContent = label; p.appendChild(s); }
      }
      p._ids = ids; p._off = off; p._agent = !!mark; p._ink = inkIds;
      this._tonePin(p);
    },
    /** Тон піна за станом хоста: бурштин (агент чекає) > чорнило (нове для тебе; агентський) > папір. Плашка «поза кадром» — завжди папір. */
    _tonePin(p) {
      const st = this._pinState, ids = p._ids || [];
      const has = (set) => !!st && !!set && ids.some((id) => set.has(id));
      const ask = !p._off && has(st ? st.ask : null);
      /* Тони «Тут» (B2b): бурштин > у роботі > пачка > зроблено; кожен витісняє чорнило «нового» й «агентського» (двох чорнил на одному піні не буває). */
      const work = !p._off && !ask && has(st ? st.work : null);
      const batch = !p._off && !ask && !work && has(st ? st.batch : null);
      const done = !p._off && !ask && !work && !batch && has(st ? st.done : null);
      const loud = ask || work || batch || done;
      const fresh = !p._off && !loud && (has(st ? st.fresh : null) || p._ink.length > 0);
      p.classList.toggle('agent', !p._off && !loud && p._agent);
      p.classList.toggle('fresh', fresh);
      p.classList.toggle('ask', ask);
      p.classList.toggle('work', work);
      p.classList.toggle('batch', batch);
      p.classList.toggle('done', done);
      p.classList.toggle('sel', !p._off && !!st && st.selected != null && ids.includes(st.selected));
    },
    /**
     * Стан пінів від хоста (спека пінів 2.4): ПОВНИЙ, не різниця — id коментарів, нових для тебе (`fresh`), id тих, де агент
     * чекає відповіді (`ask`), id вибраного або `null`. Невідомі id ігноруються; без виклику всі піни прочитані й нічого не
     * вибрано. Міняє лише класи наявних пінів — не перебудовує їх і не ховає підказку під курсором.
     */
    setPinState({ fresh = [], ask = [], selected = null, batch, work, done } = {}) {
      if (!this._inited) return false;
      const ids = (a) => new Set(Array.isArray(a) ? a : []);
      const tones = batch !== undefined || work !== undefined || done !== undefined;   // списки «Тут» (B2b) приходять лише від хоста з агентом; старі виклики їх не мають — нічого не міняється
      const was = this._pinState ? [...this._pinState.done].sort().join('|') : '';
      this._pinState = { fresh: ids(fresh), ask: ids(ask), selected: selected == null ? null : selected, batch: ids(batch), work: ids(work), done: ids(done) };
      if (tones) this._ensureToneStyle();
      /* Зроблені піни — закриті коментарі: поки вони в `done`, їх треба знайти в DOM і намалювати, а коли вийшли з `done` — прибрати. */
      if ([...this._pinState.done].sort().join('|') !== was) { this._relocate(); this._placePins(); }   // `_placePins` на полотні сам іде в `_placeCanvasPins`
      for (const p of (this._domPins || new Map()).values()) this._tonePin(p);
      for (const w of (this._pinEls || new Map()).values()) this._tonePin(w.firstChild);
      return true;
    },
    /** Правила тонів «Тут» — окремий <style> у шарі, один раз (див. TONE_CSS). */
    _ensureToneStyle() {
      if (this._toneStyle || !this._sh) return;
      const st = document.createElement('style'); st.setAttribute('data-cl-tones', ''); st.textContent = TONE_CSS;
      this._sh.appendChild(st); this._toneStyle = st;
    },
    /** Пін малюється, коли коментар відкритий, АБО закритий, але хост тримає його в `done` (зроблено в останньому ході). Без хоста — лише відкриті, як було. */
    _pinLive(c) { return c.status === 'open' || (c.status === 'resolved' && !!this._pinState && this._pinState.done.has(c.id)); },
    /** `private` аудиторії = фідбек лишається на цій машині, тож заголовок розділу можна писати в контекст піна.
     *  Лише строге `true`; без прапора заголовка нема (безпечне типове, TD-36). Коментатор не знає id каналів хоста. */
    _audPrivate(aud) {
      if (aud == null) {
        /* Чипів нема (`_formAuds` порожній), але хост міг передати ОДНУ аудиторію: так буває, коли командний канал впав і лишився
           лише приватний локальний. Тоді пін іде саме туди — заголовок можна. Дві й більше аудиторій без вибору — невідомо: без заголовка. */
        const raw = this.opts && this._hostOpts && Array.isArray(this.opts.audiences) ? this.opts.audiences.filter((x) => x && typeof x.id === 'string' && x.id) : [];
        return raw.length === 1 && raw[0].private === true;
      }
      const a = this._formAuds().find((x) => x.id === aud);
      return !!a && a.private === true;
    },
    /** Змінити поля `meta` піна (Deai 0.27.0: доручення `assignee`): `null`/`undefined` прибирає ключ. Звичайний `_persist`. */
    setMeta(id, patch) {
      const c = this._inited && this.comments.find((x) => x.id === id);
      if (!c || !patch || typeof patch !== 'object') return false;
      c.meta = Object.assign({}, c.meta || {});
      for (const k of Object.keys(patch)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (patch[k] == null) delete c.meta[k]; else c.meta[k] = patch[k];
      }
      c._pending = true;
      this._persist(); this._render();
      return true;
    },
    _emit(name, arg) {
      const h = this._hostOpts;
      if (!h || typeof h[name] !== 'function') return;
      try { h[name](arg); } catch (e) { /* хост не сміє зламати коментатор */ }
    },
    /** `onChange` зі знімком — лише з хостом і після `init`; збій знімка не ламає ні `init`, ні `_render`. */
    _emitChange() {
      if (!this._hostOpts || !this._inited) return;
      let s;
      try { s = this.snapshot(); } catch (e) { return; }
      this._emit('onChange', s);
    },
    /** Знімок для панелі хоста: копії без `_el`/`_pending`/`fp`/`htmlSnapshot` + `n` (номер піна), `scope`
     *  (`current` — ця ітерація чи legacy, `earlier` — інша відома ітерація, `other` — решта), `where` (`here` /
     *  `elsewhere` — інша сторінка / `offscreen` — елемента нема на екрані), `iter` (ітерація піна), `pending`. */
    snapshot() {
      const route = location.pathname + location.hash;
      const where = (c) => {
        if (!this._inScope(c)) return 'here';   // не якоримо поза скоупом (_relocate) — «поза кадром» тут не про них
        if (this._hostOpts && !this.anchors) {
          // Хост: сторінку дає тег версії; пін без тегу — за старим порівнянням маршруту.
          if (this._otherPage(c)) return 'elsewhere';
          if (c.meta && c.meta.version == null && c.meta.route && c.meta.route !== route) return 'elsewhere';
        } else if (!this.anchors && c.meta && c.meta.route && c.meta.route !== route) return 'elsewhere';
        if (!this.anchors && c.status === 'open' && this._offscreen(c)) return 'offscreen';
        return 'here';
      };
      const scope = (c) => (this._inScope(c) ? 'current' : (this._pinIter(c) != null ? 'earlier' : 'other'));
      return {
        version: this.appVersion, iteration: this._curIter(), pinsHidden: !!this._pinsHidden,
        comments: this.comments.map((c) => {
          const { _el, _pending, _goneReplies, _awaitShot, fp, htmlSnapshot, ...rest } = c;
          if (Array.isArray(rest.replies)) rest.replies = rest.replies.filter((r) => r && typeof r === 'object').map(({ _pending: _rp, ...r }) => r);
          return Object.assign({}, rest, rest.meta && typeof rest.meta === 'object' ? { meta: Object.assign({}, rest.meta) } : {},
            { n: this._seqOf(c), scope: scope(c), where: where(c), iter: this._pinIter(c), pending: !!_pending });
        }),
      };
    },
    /** Те саме, що клік по картці в панелі коментатора: скрол і спалах елемента (полотно — камера до піна). */
    focus(id) {
      const c = this._inited && this.comments.find((x) => x.id === id);
      /* Поза скоупом елемент не якорений: нечіткий збіг блимнув би чужим. `true` — показано, `false` — пін не тут
         (невідомий, чужа ітерація чи сторінка): оболонка тоді веде туди, де він живе. */
      return !!(c && this._inScope(c) && this._focusElement(id) !== false);
    },
    carry(id) { if (this._inited) this._carryToCurrent(id); },
    editComment(id, text) {
      const v = String(text == null ? '' : text).trim();
      const c = this.comments.find((x) => x.id === id);
      if (!c || !v) return false;
      c.text = v; c._pending = true;
      this._persist(); this._render();
      return true;
    },
    /** Відповідь у гілці піна (лише з хостом; лише під відкритим): повертає id відповіді чи `null`. `agent` коментатор не ставить. */
    reply(id, text) {
      const v = String(text == null ? '' : text).trim();
      if (!this._hostOpts || !v) return null;
      const c = this.comments.find((x) => x.id === id);
      if (!c || c.status !== 'open') return null;
      const r = { id: genId(), author: getUser(this.user, this.opts && this.opts.defaultUser, this._hostOpts).name, text: v, ts: nowStamp(), _pending: true };
      c.replies = (c.replies || []).concat(r); c._pending = true;
      this._emit('onReply', { comment: id, reply: r.id });   // ДО першого onChange, де є ця відповідь
      this._persist(); this._render();
      return r.id;
    },
    editReply(id, rid, text) {
      const v = String(text == null ? '' : text).trim();
      if (!this._hostOpts || !v) return false;
      const c = this.comments.find((x) => x.id === id);
      const r = c && Array.isArray(c.replies) && c.replies.find((x) => x && x.id === rid);
      if (!r) return false;
      r.text = v; r.editedTs = nowStamp(); r._pending = true; c._pending = true;
      this._persist(); this._render();
      return true;
    },
    removeReply(id, rid) {
      if (!this._hostOpts) return false;
      const c = this.comments.find((x) => x.id === id);
      if (!c || !Array.isArray(c.replies) || !c.replies.some((x) => x && x.id === rid)) return false;
      c.replies = c.replies.filter((x) => !(x && x.id === rid)); c._pending = true;
      c._goneReplies = (c._goneReplies || []).concat(rid);
      this._persist(); this._render();
      return true;
    },
    openShot(id) {
      const c = this.comments.find((x) => x.id === id);
      const src = c && c.meta && (c.meta.shotUrl || c.meta.shot);
      if (src) this._openLightbox(src, c.meta.shot);
    },
    togglePins() { if (!this._inited) return false; this._togglePins(); this._render(); return !!this._pinsHidden; },
    reset() { this.comments = []; this._ver = 1; this._persist(); this._render(); this._placePins(); },
  };

  function stripRuntime(c) {
    const { _el, _pending, _goneReplies, _awaitShot, ...rest } = c;
    if (Array.isArray(rest.replies)) rest.replies = rest.replies.filter((r) => r && typeof r === 'object').map(({ _pending: _rp, ...r }) => r);
    return rest;
  }
  // `ДД.ММ.РРРР ГГ:ХХ` → `РРРРММДДГГХХ` для порівняння; не за форматом — порожньо (йде першим).
  function stampKey(ts) {
    const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(String(ts || ''));
    return m ? m[3] + m[2] + m[1] + m[4] + m[5] : '';
  }
  // Злиття відповідей: локальні «у польоті» перекривають зовнішні з тим самим id, нові додаються;
  // порядок — за `ts`, за рівних — початковий (зовнішні першими).
  function mergeReplies(external, mine) {
    const ok = (r) => r && typeof r === 'object';
    const base = Array.isArray(external) ? external.filter(ok) : [];
    for (const r of mine.filter(ok)) {
      const i = base.findIndex((x) => x.id === r.id);
      if (i >= 0) base[i] = r; else base.push(r);
    }
    // Сортуємо за ts лише коли ВСІ ts читаються; інакше — порядок зовнішніх, нові локальні в кінці.
    if (!base.every((r) => stampKey(r.ts))) return base;
    return base.map((r, i) => [r, i])
      .sort((a, b) => stampKey(a[0].ts).localeCompare(stampKey(b[0].ts)) || a[1] - b[1])
      .map((x) => x[0]);
  }
  // Верх композера: під елементом, інакше над ним, інакше — притиснутий донизу,
  // але НЕ нижче `floor` (верх панелі режимів чи острівця хоста; елемент, що сам нижче межі, теж не опускає форму). Панель лежить вище за z-index, і
  // на великому <section> кнопки форми опинялись під нею: клік по «Comment»
  // вмикав режим Text, коментар не йшов (fb 05.11.2026, рамка 978px).
  function composeTop(r, boxH, viewH, floor) {
    const vpad = 12, limit = Math.min(viewH - vpad, floor);
    let top = r.bottom + 8;
    if (top + boxH > limit) {
      const above = r.top - boxH - 8;
      top = (above >= vpad && above + boxH <= limit) ? above : Math.max(vpad, limit - boxH);
    }
    return top;
  }
  // ── Локальний бекап (fb 05.11.2026). Чисті функції, сховище — параметром:
  // тест годує їх підробленим localStorage з квотою.
  const BACKUP_PREFIX = 'comment-layer:backup:';
  // Пін без важкого: скрін у base64 і повний outerHTML. Текст, якір і решта
  // знімка лишаються — відновлений пін без картинки кращий за втрачений.
  function lightPin(c) {
    const out = { ...c };
    if (out.meta && out.meta.shot) { out.meta = { ...out.meta }; delete out.meta.shot; }
    if (out.htmlSnapshot && out.htmlSnapshot.outerHTML) {
      out.htmlSnapshot = { ...out.htmlSnapshot }; delete out.htmlSnapshot.outerHTML;
    }
    return out;
  }
  // Звільнити місце за рахунок ЧУЖИХ ключів бекапу: без жодного `_pending`
  // ключ відновленню не потрібен (старий формат, синхронізований список) —
  // геть; з `_pending` — лишаємо, але без важкого. Повертає, чи щось звільнилось.
  function evictStaleBackups(store, keepKey) {
    const keys = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.indexOf(BACKUP_PREFIX) === 0 && k !== keepKey) keys.push(k);
    }
    let freed = false;
    for (const k of keys) {
      let list = null;
      try { list = JSON.parse(store.getItem(k) || 'null'); } catch (e) {}
      const pending = Array.isArray(list) ? list.filter((c) => c && c._pending) : [];
      if (!pending.length) { store.removeItem(k); freed = true; continue; }
      const before = store.getItem(k).length;
      const light = JSON.stringify(pending.map(lightPin));
      if (light.length < before) { try { store.setItem(k, light); freed = true; } catch (e) {} }
    }
    return freed;
  }
  // Записати бекап проєкту. Порожній список — прибрати ключ. Далі: повний →
  // (звільнити чужі мертві ключі) → повний → легкий. Скрін втрачаємо лише
  // тоді, коли місця нема й після чистки. `false` — не вдалось нічого: тоді хоч
  // не мовчимо.
  function writeBackup(store, key, list) {
    if (!store) return false;
    if (!list.length) { try { store.removeItem(key); } catch (e) {} return true; }
    const attempt = (l) => { try { store.setItem(key, JSON.stringify(l)); return true; } catch (e) { return false; } };
    if (attempt(list)) return true;
    let freed = false;
    try { freed = evictStaleBackups(store, key); } catch (e) {}
    if (freed && attempt(list)) return true;
    return attempt(list.map(lightPin));
  }
  // Union bounding box (viewport coords) of several elements — used to screenshot a multi-selection.
  function unionRect(els) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      x1 = Math.min(x1, r.left); y1 = Math.min(y1, r.top);
      x2 = Math.max(x2, r.right); y2 = Math.max(y2, r.bottom);
    }
    return isFinite(x1) ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
  }
  /* Перенос піна з минулої ітерації, зроблений на ПОЛОТНІ (T-45). У DOM-режимі
     копія бере версію й маршрут сторінки, де стоїть віджет, — там це і є
     сторінка піна. На полотні віджет стоїть в оболонці: `appVersion` — лише
     ітерація, маршрут — `/app/`, тож копія загубила б сторінку й поїхала б на
     неявну `main`. Тут сторінку беремо з самого піна: суфікс версії, маршрут і
     адреса живого виду — з новою ітерацією. */
  function carryCanvasMeta(m, iter) {
    m = m || {};
    const v = String(m.version == null ? '' : m.version).split('/');
    const out = { route: m.route || null, version: v.length > 1 ? [iter].concat(v.slice(1)).join('/') : String(iter) };
    if (m.url) {
      try { const u = new URL(m.url); if (u.searchParams.has('it')) u.searchParams.set('it', 'it' + iter); out.url = u.href; }
      catch (e) { /* битий url лишаємо як був */ }
    }
    return out;
  }
  // DOM-режим: чи прихована рамка, у якій живе віджет (оболонка показує
  // «Огляд» замість сторінки). Крос-origin батько — не знаємо, вважаємо видимою.
  function hiddenFrame() {
    try { const f = window.frameElement; return !!f && f.getClientRects().length === 0; } catch (e) { return false; }
  }
  /** Токени теми хоста: лише ключі білого списку; значення — рядок до 200 знаків без `;{}<>` (інакше вирвалось би з декларації). */
  function themeFilter(o) {
    const r = {};
    if (!o || typeof o !== 'object') return r;
    THEME_KEYS.forEach((k) => {
      const v = Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null;
      if (typeof v === 'string' && v.trim() && v.length <= 200 && !/[;{}<>]/.test(v) && !/[\\]|\/\*|url\s*\(|image-set|@import/i.test(v)) r[k] = v.trim();
    });
    return r;
  }
  /** Підпис-шаблон у розмітку: сам шаблон екранується, а `{токен}` заміняється ОДНИМ проходом готовим (уже екранованим) значенням. */
  function fillLabel(tpl, vals) {
    return esc(tpl).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vals, k) ? vals[k] : m));
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])); }
  // Escape for HTML, then wrap case-insensitive matches of the search query in <mark> (amber highlighter).
  function markMatch(text, q) {
    const s = esc(text == null ? '' : text);
    if (!q) return s;
    const eq = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try { return s.replace(new RegExp('(' + eq + ')', 'ig'), '<mark class="clmark">$1</mark>'); } catch (e) { return s; }
  }
  // Local time in the reviewer's own timezone. Format: DD.MM.YYYY HH:MM.
  function nowStamp() {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date());
      const g = (t) => (parts.find((x) => x.type === t) || {}).value || '';
      return `${g('day')}.${g('month')}.${g('year')} ${g('hour')}:${g('minute')}`;
    } catch { return ''; }
  }
  // Globally-unique comment id. Client-assigned sequential ids collide across
  // reviewers (two clients both start at 1) → upsert(onConflict:id) overwrites.
  // A UUID is unique without server coordination, so multi-reviewer save is safe.
  // Lazy-load html2canvas from CDN only when a screenshot is first captured, so the
  // core bundle stays dependency-free. Fails soft: no lib → no screenshot, comment still works.
  // Забагато вузлів — знімок заморозить оболонку: зберігаємо коментар без нього.
  const SHOT_MAX_NODES = 1500;
  // SVG-вузли найдорожчі для клонування html2canvas (~10 мс кожен) — окремий ліміт.
  const SHOT_MAX_SVG = 300;
  const SHOT_CDN = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';   // останній запас
  const SHOT_LIB = shippedLib(typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '');   // читається лише під час виконання самого тега
  const SHOT_TIMEOUT = {};   // відрізняє таймаут від порожнього результату
  // Розміри знімка: рендер min(DPR, 2) у межах стелі пікселів полотна; мініатюра (inline) і повний (у сховище) — вписані в квадрат.
  const SHOT_MAX_PX = 6000000;
  const SHOT_THUMB_MAX = 720;
  const SHOT_FULL_MAX = 2400;
  const SHOT_BLOB_MS = 4000;
  function shotScale(w, h, dpr) {
    let s = Math.max(1, Math.min(Number(dpr) || 1, 2));   // зум браузера < 100 % не опускає нижче масштабу 1 (як було до 0.35.1)
    if (!(s > 0)) s = 1;
    const area = (w > 0 && h > 0) ? w * h : 0;
    if (area && area * s * s > SHOT_MAX_PX) s = Math.max(0.1, Math.sqrt(SHOT_MAX_PX / area));
    return s;
  }
  // Вписати в max×max зі збереженням пропорцій, без збільшення.
  function fitCanvas(canvas, max) {
    const w = canvas.width || max, h = canvas.height || max;
    const k = Math.min(1, max / w, max / h) || 1;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(w * k));
    out.height = Math.max(1, Math.round(h * k));
    out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  }
  // JPEG-дані через `toBlob` (кодування поза головним потоком); нема `toBlob` або null — `toDataURL`.
  function canvasToJpegDataUrl(canvas, q) {
    const sync = () => canvas.toDataURL('image/jpeg', q);
    if (typeof canvas.toBlob !== 'function') return Promise.resolve(sync());
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; clearTimeout(tm); resolve(v); } };
      const tm = setTimeout(() => { try { fin(sync()); } catch (e) { fin(null); } }, SHOT_BLOB_MS);   // toBlob завис (сторінка завантажена) — синхронне кодування
      try {
        canvas.toBlob((blob) => {
          if (!blob) return fin(sync());
          const fr = new FileReader();
          fr.onload = () => fin(typeof fr.result === 'string' ? fr.result : sync());
          fr.onerror = () => fin(sync());
          fr.readAsDataURL(blob);
        }, 'image/jpeg', q);
      } catch (e) { fin(sync()); }
    });
  }
  function raceTimeout(p, ms) {
    let t;
    return Promise.race([Promise.resolve(p), new Promise((res) => { t = setTimeout(() => res(SHOT_TIMEOUT), ms); })])
      .finally(() => clearTimeout(t));
  }
  // Опція `shotLib`: лише http(s):, протокол-відносна чи відносна адреса; javascript:/data: тощо ігноруються (→ CDN).
  function shotLibSrc(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (!s || /[\u0000-\u0020\u007f]/.test(s)) return null;
    const m = /^([a-z][a-z0-9+.\-]*):/i.exec(s);
    if (m) return /^https?$/i.test(m[1]) ? s : null;
    return s;
  }
  // Кеш за адресою; відхилений (чи не встиглий) проміс не залишається — наступний пін пробує знову.
  const _shotLibs = new Map();
  // `expected` — проміс, якого чекав викликач: скидаємо лише власний запис (чужий, новіший, не чіпаємо).
  function dropShotLib(src, expected) {
    const e = _shotLibs.get(src || SHOT_CDN);
    if (!e || (expected && e.p !== expected)) return;
    _shotLibs.delete(src || SHOT_CDN);
    if (e.s && e.s.parentNode) e.s.parentNode.removeChild(e.s);
  }
  function loadShotLib(src) {
    if (typeof window !== 'undefined' && window.html2canvas) return Promise.resolve(window.html2canvas);
    const url = src || SHOT_CDN;
    const hit = _shotLibs.get(url);
    if (hit) return hit.p;
    const e = { s: null, p: null };
    e.p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      e.s = s;
      s.src = url;
      s.onload = () => (typeof window.html2canvas === 'function' ? resolve(window.html2canvas) : reject(new Error('html2canvas missing after load')));
      s.onerror = () => reject(new Error('html2canvas load failed'));
      document.head.appendChild(s);
    });
    e.p.catch(() => { dropShotLib(src, e.p); });
    _shotLibs.set(url, e);
    return e.p;
  }
  // Скільки вузлів у відкритих тіньових деревах цих елементів (і глибше): бібліотека клонує й їх.
  function shadowNodes(elements) {
    let n = 0;
    for (const el of elements) {
      if (!el.shadowRoot) continue;
      const inside = [...el.shadowRoot.querySelectorAll('*')];
      n += inside.length + shadowNodes(inside);
    }
    return n;
  }
  // Обрізка SVG: найзовнішні `svg` у цілі в порядку документа лишаються, поки сума SVG-елементів ≤ SHOT_MAX_SVG;
  // решта — «порожні» корені (нащадки не йдуть у знімок, сам корінь тримає бокс).
  function svgTrim(target) {
    const NS = 'http://www.w3.org/2000/svg';
    let all;
    if (target.namespaceURI === NS) all = [target];   // ціль сама в SVG (svg чи його частина) — один корінь
    else all = [...target.getElementsByTagNameNS(NS, 'svg')].filter((el) => {
      const up = el.parentElement && el.parentElement.closest('svg');
      return !up || !target.contains(up);
    });
    const roots = []; let sum = 0, over = false, dropped = 0;
    for (const el of all) {
      const n = el.getElementsByTagNameNS(NS, '*').length + 1;   // SVG-елементи кореня разом із ним
      if (!over && sum + n <= SHOT_MAX_SVG) { sum += n; continue; }
      over = true; roots.push(el); dropped += el.getElementsByTagName('*').length;   // у ліміт вузлів не йдуть усі нащадки кореня
    }
    return { roots, dropped };
  }
  function genId() {
    try { if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID(); } catch (e) {}
    return 'c-' + nowStamp().replace(/\D/g, '') + '-' + Math.random().toString(36).slice(2, 10);
  }

  /* Окремий інстанс (T-45). Потрібен оболонці канваса: канал «Клод/Команда»
     там перемикається без перезавантаження документа, а `init` — одноразовий
     (`_inited`). Глобальний `CommentLayer` лишається інстансом за замовчуванням,
     і чужі хости (INTEGRATION.md) цього не помічають. */
  CommentLayer.create = function () { const o = Object.create(CommentLayer); o._inited = false; o._dead = false; return o; };
  CommentLayer.destroy = function () {
    if (!this._inited) return;
    /* Режим коментування — ПЕРШИМ: `_armComment(false)` каже хосту `armed(false)`.
       Без цього прапорець оболонки лишався піднятим, і клік по кадру після
       перемикання каналу вже не відкривав кадр (ревʼю T-45, D3). */
    /* Хост сам почав знищення (зміна каналу, вихід з «Огляду») і про нього знає: колбеків із destroy нема — інакше
       `onMode(false)` закривав би панель оболонки при кожному перемиканні каналу. */
    this._hostOpts = null;
    this._pinAud = null;
    if (this.commentMode) this._armComment(false);
    this._dead = true;   // підписки сховища без відписки гасить _onExternalChange
    if (this.store && typeof this.store.close === 'function') { try { this.store.close(); } catch (e) {} }
    if (this._hlStyle) this._hlStyle.remove();
    if (this._aimStyle) { this._aimStyle.remove(); this._aimStyle = null; }
    (this._keyTargets || []).forEach((w) => { try { w.removeEventListener('keydown', this._keyHandler, true); } catch (e) {} });
    document.removeEventListener('click', this._clickHandler, true);
    document.removeEventListener('mouseup', this._upHandler, true);
    document.removeEventListener('mousedown', this._areaDown, true);
    document.removeEventListener('mousemove', this._areaMove, true);
    document.removeEventListener('mouseup', this._areaUp, true);
    document.removeEventListener('mousemove', this._moveHandler, true);
    document.removeEventListener('selectionchange', this._selHandler);
    document.removeEventListener('pointerdown', this._downHandler, true);
    if (this._altGuard) ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => window.removeEventListener(t, this._altGuard, true));
    if (this._altOff) { window.removeEventListener('keyup', this._altOff, true); window.removeEventListener('blur', this._altOff); }
    if (this._host) this._host.remove();
    this._draft = null; this._draftAt = null;
    this._pinEls = null;
    this._domPins = null;
    this._pinState = null;
    this._toneStyle = null;
    this._inited = false;
  };

  // expose the algorithm too, for adapters / tests
  CommentLayer._algo = { fingerprint, classify, findMatch, captureContext, ctxLine };
  global.CommentLayer = CommentLayer;
})(window);
