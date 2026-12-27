// Design Canvas v2 — менеджер итераций макета.
// Открыл → текущий макет. «＋» фиксирует итерацию, зелёная точка = на превью.

import { initErrRing, push as pushErrRing } from './err-ring.js';  // ПЕРШИЙ імпорт: кільце помилок ловить і збої завантаження наступних модулів
import { rowsLayout, worldBox } from './layout.js';
import { fitBox, focusBox, panBy, quantScale, step, wheelIntent, zoomAt } from './camera.js';
import { GAP, HEAD, ROW_TITLE_TOP } from './canvas-geom.js';
import { buildRows } from './rows-model.js';
import { flatten as flattenTree, pathOf, topIds, visibleIds, visibleRows, statsOf, stepRow, firstChildRow, rowRange, errKey } from './tree-model.js';
import { canMove } from './page-order.js';
import { assetsPageOf, followDecision, hashFor, isCommentedBase } from './frame-nav.js';
import { readFlows, framesOf, shotKey, shotVersion, stateQuery, stateToHash, stateFromHash, draftFlow, looseFlow, flowStateOf, LOOSE_ID, DRAFT_ID } from './flow-model.js';
import { checkFlows } from './flow-check.js';
import { flowTree, flowCrumbs, flowChecks, crumbsHTML, renderFlowPanel, setPanelHighlight, foldKey, foldLayersKey } from './flow-tree.js';
import { createFlowView, flowKeyOf } from './flow-view.js';
import { walkable, walkInit, walkNext, walkPrev, walkPick, walkRebase, walkView, walkBarModel, walkAt } from './flow-walk.js';   // flow-2c: П Т-В11
import { createWalkBar, walkAxisLeft } from './flow-walk-view.js';
import { createFlowExport } from './flow-export.js';   // flow-2c: П Т-В12
import { createFlowEdit } from './flow-edit.js';
import { isTaken } from './flow-edits-model.js';
import { confirmHTML } from './inline-confirm.js';
import { ask, askChoice, askForm, askYesNo, formValues, makeFormCtl, tell, tellError } from './ask.js';
import { composeDeleteNote, deleteDialogModel, resolveDrop, shouldCommitDrop, shouldRefreshPanel, vanishedFolders, zoneOfHit, groupTargetIds, pageMenuItems, runSequential, treeBusyGate, treeTarget as pickTreeTarget } from './tree-actions.js';
import {
  CANVAS_W, FRAMES_KEY, MAX_H, MAX_W, MIN_H, MIN_W, NEW_ID, VP_H_KEY, VP_W_KEY,
  activeCanvasId, activeTemplateId, canvasFollow, canvasTemplates, canvasWidthOf, emptyStore, frameDevice, frameGeometry, frameKey, innerInset, labelText,
  parseTemplates, readActiveSize, readStored, removeOwn, resetBuiltin, resolveTemplates, saveTemplate, serializeTemplates,
  splitFrameKey, storeHeight, storeValue, validateDraft,
} from './viewport.js';
import { LANG_KEY, getLang, readStoredLang, setLang, t } from './i18n.js';
import { reloadStep, shouldPollStamp } from './live-reload.js';
import { applyClean, syncFrame } from './clean-view.js';
import { ICONS, SPRITE, ico } from './icons.js';
import { overviewComments } from './overview-comments.js';
import { esc } from './esc.js';
import { apiProblem } from './api-guard.js';
import { barModel } from './bar-model.js';
import { applyBadge, badgeFor } from './claude-status.js';
import { CAPTURE_DELAY_MS, captureToFigma, loadCapture } from './figma-capture.js';
import { barHTML, barFocusSelector } from './shell-bar.js';
import { histHTML } from './iter-history-view.js';
import { inScope, matchesQuery, newUiState, panelModel, summaryOfSources, renderAgentPanel, bindAgentPanel, disposeAgentPanel, routePanelEvent, showTarget, toastKeyFor, OWNER_AUTHOR } from './flow-edits-view.js';
import { cardsModel, cardChanges, waitingCount, waitingRows } from './agent-cards.js';
import { idOfKey, isTeamKey, setTeamComments, setTeamRefresh, teamShown } from './agent-team-cards.js';
import { createPoller } from './agent-poll.js';
import { createEditController } from './flow-commit.js';
import { createObjBadges } from './flow-badges.js';
import { agentMarkSlot, disposeAgentMarks, mountMarks } from './agent-mark.js';
import { createClient as createAgentClient } from './agent-client.js';
import { createAgentMode, isStale } from './agent-mode.js';
import { readAnswers, snapshotCard, fillCard } from './agent-answers.js';
import { LOGIN_CMD, composerLabels, errorLineHTML, errorText, ownCardHTML, slashMenuHTML, workingHTML, cardNotesHTML, alwaysHTML, alwaysCount, waitRowHTML } from './agent-views.js';
import { attachPrompt } from './ds-prompt.js';
import { slashMatches, slashStep, slashInsert, slashDescribed } from './slash-menu.js';
import { hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill } from './agent-behaviour-view.js';
import { BACK_KEY, asksByTask, askToastPlan, askToasts, openAsks, stashBack, takeBack } from './agent-chat-model.js';
import { GUARD_MS, answerGate, cardFocusKey, cardRefocus, cardsHTML, changedIds, clickGuard, holdAfter, idOf, islandCards, printsOf, scopeOf, stampShown, young } from './island-cards.js';
import { pinTones } from './pin-tones.js';
import { createTurnShot } from './turn-shot.js';
import { createShotFrames } from './turn-shot-frames.js';
import { attachPictures, findAndFlash, flashElement, markPictures, pictureThumbHTML, pictureUrl, watchThumbs } from './turn-card.js';
import { attachMenu, patchMenu } from './ds-menu.js';
import { attachSegment } from './ds-segment.js';
import { replyKey } from './ds-reply.js';   // окремий рядок: охоронець `comment-pins-wiring` чекає точний імпорт `attachReplyField, growReply, replyFieldHTML`
import { bubbleHTML } from './ds-bubble.js';
import { showToast, toastHostHTML } from './ds-toast.js';
import { attachReplyField, growReply, replyFieldHTML } from './ds-reply.js';
import { clearReply } from './ds-reply.js';
import { cleanTitle, readHomeUi, relTime, retitle, taskKey } from './tasks-model.js';
import { VIEW_TICK_MS, createViewReporter, makeTabId } from './view-report.js';
import { SEC_KEY, readSec } from './settings-model.js';
import { spaceReadOnly } from './space-view.js';
import { taskMenuHTML } from './task-menu.js';
import { effectiveTab, homeGridHTML, homeHTML, pruneFilters, thumbBrokenHTML } from './tasks-home.js';
import {
  FORM_POST_TIMEOUT_MS, TASK_VCS_POST_TIMEOUT_MS, checkPostTimeoutMs, VCS_BUSY_MAX_TRIES, VCS_BUSY_RETRY_MS, copyUrl, currentSpace, hasNotify, hasTeamComments, healTarget,
  cleanupWarning, commentsUnavailableCode, copyLinkRefused, hasVcs, isLegacyVcs, isPublished, isReadErrKey, needsWelcome, previewTarget, publishErr, publishReaction, publishRingEvent, pwUnreadable, pwView, readErrKey,
  remoteNoticeLines, remoteOpenUrl, remoteShareUrl, requestErrText, rovingIndex, safeLocalUrl, shouldRefreshHome, spaceChanged,
  canvasHex, colorStep, spaceColorToken, spaceErrField, spaceErrKey, taskCreateClones, taskErrField, taskErrKey, taskErrShowsReason, taskFormError, vcsBrand, vcsFailKey, vcsLabel, vcsWebUrl,
} from './spaces-model.js';
import {
  parseTags, spaceDialogHTML, tagsFormHTML, taskFormHTML, taskNameFormHTML, welcomeHTML, wireSpaceDialog, wireTaskForm,
} from './space-dialogs.js';
import { createWizard } from './wizard.js';
import { panelHTML } from './shell-panel.js';
import { inspectHTML } from './shell-inspect.js';
import { alignWrites, buildModel } from './insp-model.js';
import {
  clearEdit, editCount, elementKey, emptyTune, fromPackage, markReady, packageJSON, resetPackage,
  setDs, setEdit, setNote,
} from './tuner-model.js';
import {
  filterActions, keysHTML, paletteActions, paletteHTML, paletteListHTML,
} from './shell-palette.js';
import { initPwa } from './pwa.js';
import { createPageAgent } from './page-agent.js';
import { createContextStore } from './context-store.js';
import { createComposerPick, pickBlocked } from './composer-pick.js';
import { contextItem } from './pick-snapshot.js';
import { CORE_KEYS, actionItems, createBridgeHost, islandModTools, modKeyMap, modToolKey, paletteModTools } from './module-host.js';
import { KIT_VARS } from './module-kit/kit-vars.js';
import { connMenuHTML, connPageHTML, drawerHTML, modName, roleTitle, toolMenuHTML } from './connections-view.js';
import { createContext } from './context-settings.js';
import { placeEl } from './ds-place.js';
import { createChipView } from './context-chip.js';
import { toolCards } from './modules-grid.js';
import { cardModel } from './modules-grid.js';
import { catalogGroups, ownPrompt } from './catalog-model.js';
import { catFormHTML, catListHTML, catOwnHTML } from './catalog-view.js';
import { TRUST_POST_TIMEOUT_MS, trustDialogHTML } from './trust-view.js';
import {
  IDLE_WAIT_MS, RESTART_DEADLINE_MS, RESTART_POLL_MS, UPDATE_POLL_MS, agentTasks, agentsBusy, blockedHelp, bootBefore, codeOfBody, effectiveBlocked, idleBlocksActions, idleFailHelp, idlePhase, idleStep, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
import { TABS_KEY, claudeOf, closeTab, pruneTabs, readTabs, tabsModel, upsertTab, writeTabs } from './tabs-model.js';
import { tabsHTML } from './tabs-view.js';
import { applyRecentTitles, pruneRenamed } from './recent-titles.js';
import { addPressed, startAudience } from './aim-model.js';
import { AIM_WAIT_MS, alive, createAimScheduler, pendingView, press, pressKind, requestKey, shownAim, take, takeBlocked } from './aim-request.js';
import { islandMenuModel, islandToolsHTML } from './island.js';
import { createCmtMenu } from './island-cmt-menu.js';
import { CMT_ENTRY, clickPlan } from './cmt-entry.js';
import { browserEnv } from './motion.js';
import { INTRO_MS, capOf, changedChips, doneSnapshot, freshRecent, islandAgentModel, islandCardsCap, islandStateOf } from './island-agent.js';
import { mountIsland, updateIsland, watchIsland } from './island-host.js';
import { setIslandTop } from './ds-island.js';
import { PLACES, isPlaceEvent, placeOf, readPlace, writePlace } from './agent-place.js';
import { outsideModel, ownCardModel } from './outside-model.js';
import { createPressWait, placeKnown } from './press-wait.js';
import { composerVisibleOf, isShellAct, moveInto } from './composer-host.js';
import { paintComposerParts, relabelComposer, syncComposerValue, syncSendButton } from './ds-composer.js';
import { createDrafts } from './agent-drafts.js';
import { createClickLock } from './click-lock.js';
import { flowCtxItems } from './flow-ctx.js';
import { cmtLabelsPins, cmtTheme } from './cmt-form.js';
import { commentsPanelHTML } from './comments-view.js';
import { attachCommentRows } from './comments-rows.js';
import { audOf, repliesOf, teamOpenCount } from './comments-model.js';
import { commentTarget } from './comment-target.js';
import { commentItems, panelForPin, panelForPins, tunerItems } from './agent-sources.js';
import { teamItemOf } from './agent-sources.js';
import { flowsShowing } from './flow-pins.js';
import { cardsOfPin, pinTarget } from './overview-pins.js';
import { arrived, baseline, countNew, isNew, markSeen, newsByPage, newsItems, readSeen, replySeenKey, seenKey, writeSeen } from './comment-news.js';
import { updateDialogHTML, updateNotesHTML } from './update-view.js';
import { createSession, errArg, errField, outcome, previewFromConflict, previewText, sentView, serverErrKey, shotState, validate } from './feedback-model.js';
import { feedbackDialogHTML } from './feedback-view.js';
import { introCardHTML } from './first-run.js';
import { mountTooltip } from './tooltip.js';
import { mountTooltips } from './ds-tooltip.js';
import { mountAgentResize, mountPanelResize, relabelResizeHandles } from './panel-resize.js';
import { bootFollowsServer, createNav, findKeyOf, isMacPlatform, keyHint, navKeyDir, undoKeyOf } from './nav.js';
import { createFindBar } from './find-bar.js';
import { EMPTY_LOC, classifyTask, hasPlace, parseLocation } from './location-model.js';
import { agentRows, agentToastKey, otherAgentConfig, runCommand } from './setup-model.js';
import { SEEN_VER_KEY, SEEN_WN_KEY, agentsOfferKey, agentsOfferWanted, entryFor, localizeEntry, parseVer, pickOffer, whatsNewPlan } from './offers-model.js';
import { agentsOfferHTML, whatsNewCardHTML } from './offers-view.js';
import {
  formFields, formPatch, initialForm, isDirty, missingRequired, refusalView, roleCardId, roleHolders,
  verdictText, writePayload,
} from './connections-model.js';

/* Спрайт мусить лежати в DOM ДО першого `<use>`: Safari не домальовує
   символи, які зʼявились у документі після посилання на них. Тому це
   найперша дія модуля, ще до читання мови й першого рендера. */
document.getElementById('sprite').innerHTML = SPRITE;

/* Мова читається тут, а не в `i18n.js`: модуль лишається чистим (ні DOM, ні
   сховище) за патерном `viewport.js` («сховище читає той, у кого воно є»).
   Найперша дія модуля, ДО першого рендера — інакше перший рендер уже пішов би
   типовою українською, а перемикання на збережену мову сталось би видимим
   миготінням підписів. `try/catch` — бо приватний режим і вимкнене сховище
   кидають на самому `getItem`. */
try { setLang(readStoredLang(localStorage.getItem(LANG_KEY))); } catch (e) {}

/* Застосунок «Deai Canvas» (PWA): реєстрація service worker і захоплення події
   встановлення для пункту ⌘K. ЛИШЕ локальний інструмент — оболонка превʼю цього
   модуля не імпортує. Тост `appinstalled` кличе `t()` у момент події, тож мова
   вже прочитана вище. */
const pwa = initPwa({ onInstalled: () => { toast(t('pwaInstalled')); repaintSettingsSec('app'); } });
/* `initPwa` слухає ту саму подію першим і вже запамʼятав її: тут лише перемальовка розділу, якщо він відкритий. */
window.addEventListener('beforeinstallprompt', () => repaintSettingsSec('app'));

/* Розмір кадру мусить бути ЧИСЛОМ, і перевіряємо це ми: `manifest.json` лежить
   у теці ітерації, а тека приїжджає з GitLab із чужої машини — «там справді
   число» не наш інваріант. Непридатне значення ВИКИДАЄМО, а не екрануємо: воно
   однаково зіпсувало б і атрибут, і розкладку, а `esc()` лишив би у бейджі
   видимий сміттєвий рядок замість чесної відсутності числа.

   Живе НАГОРІ, спільним, бо шляхів до тих самих величин два: `cardEl` (запис із
   манифеста) і живий кадр автозʼємки `applyFrame` (подія прогресу). Другий
   зʼявився пізніше й писав `w`/`h` в innerHTML сирими — тобто мовчки скасував
   інваріант, записаний за сто рядків від нього. Дві копії перевірки розійшлися
   б так само тихо. */
const num = (v) => (Number.isFinite(v) && v > 0 ? v : null);

const bar = document.getElementById('bar');
const stage = document.getElementById('stage');
/* frames: клас-ворота для CSS шаблонів кадру (превʼю `ext-shell.js` його не ставить — його кадр лишається як був) і тихий підпис над кадром. */
document.body.classList.add('dc-tpl');
const frameLabelEl = document.createElement('div');
frameLabelEl.className = 'cv-flabel';
frameLabelEl.setAttribute('aria-hidden', 'true');
stage.insertBefore(frameLabelEl, document.getElementById('frame'));
const frame = document.getElementById('frame');
const canvasEl = document.getElementById('canvas');
/* «Флоу» (T13c-1): `#flow-root` — сусід `#canvas` (обробники колеса/указівника старої сітки висять на `#canvas` і сюди не доходять). */
const flowRootEl = document.getElementById('flow-root');
const flowHeadEl = document.getElementById('flow-head');
const world = document.getElementById('world');
/* Індикатор масштабу. У КАНВАСІ, а не у світі: він мусить стояти на місці й
   читатись на будь-якому зумі, а світ і їздить, і масштабується. */
const zoomEl = document.getElementById('cv-zoom');
/* Права панель інспектора (Task 5 Плану B) — контейнер уже в `index.html`
   (`hidden`), не створюється тут динамічно: на відміну від `#pages-panel`
   (Task 4) в неї немає стану «рейка», лише «є» чи «немає в розмітці зовсім»
   (`inspectHTML` віддає `''`), тож заводити гілку «створити при першому
   виклику» нема для чого — готовий вузол чекає в `index.html` заздалегідь. */
const inspEl = document.getElementById('insp-panel');
/* Панель «Коментарі» (0.26.0). Відкрита панель = увімкнений режим коментування (як у Figma). Знімок — від
   коментатора поточного виду (рамка в «Макеті», полотно в «Огляді»); сховища панель не читає (спека Б-Р4). */
const cmtEl = document.getElementById('cmt-panel');
/* Інструменти модулів (api 2): права панель-пісочниця `#mod-panel` (одна з трьох правих панелей — інспектор, коментарі, ця).
   `modExt` — `GET /api/module-ext` для простору `spaceId`; `modOpen` — відкритий зараз інструмент (`{key, module, label,
   icon, spaceId, url, host}`), `modFrame` — його iframe. `modSel` — останній вибір інспектора ({key сторінки, значення}).
   Оголошено ТУТ, нагорі: `paintIsland`/`paintBar` читають їх із першого ж рендера (TDZ). */
const modEl = document.getElementById('mod-panel');
const histEl = document.getElementById('hist-panel');
histEl.setAttribute('aria-label', t('iterHistoryPal'));
/* Панель «Агент» (flow-2b: Т-Б16) — п'ята права панель. Стан оголошено ТУТ, нагорі: `paintIsland`/`paintBar` читають його з першого ж рендера (TDZ).
   `editsRaw`/`editsRev`/`editsError` — журнал правок `flow-edits.json` обраної ітерації (читає `loadPages`, оновлюють контролер запису й опитування);
   «побитий ≠ порожній»: помилка читання лишається в `editsError`, а не стає порожнім списком. */
const agentEl = document.getElementById('agent-panel');
let agentOpen = false;
const agentUi = newUiState();
/* Панель «Агент» — колонка з двох ПОСТІЙНИХ дітей (створені в `index.html`, їх ніхто не перебудовує): `.ag-cards` — єдина ціль `renderAgentPanel`,
   `bindAgentPanel` і `disposeAgentPanel` (вони переписують `innerHTML`); `.agc-host` — чат і композер режиму «Тут». */
const agentCards = agentEl.querySelector('.ag-cards');
/* Область оголошень стоїть від початку: створену разом із першим словом читач екрана це слово губить. */
const agLive = document.createElement('div');
agLive.className = 'ag-live'; agLive.setAttribute('aria-live', 'polite'); agentEl.append(agLive);
const agentHost = agentEl.querySelector('.agc-host');
/** ОДИН вузол композера на весь час життя сторінки (B2a): стоїть у панелі під чатом або в секції над острівцем і переїжджає між ними (`moveInto`), а не копіюється —
 *  чернетка, виділення, IME, відкриті меню й фокус живуть у ньому самому. Усередині — те, що малює `agm.composerHTML()`. */
const composerEl = document.createElement('div');
composerEl.className = 'agc-cmp';
composerEl.dataset.agm = 'composer-slot';
/* Чип «Контекст» (D2): свій рядок одразу під шапкою панелі; поповер — поза панеллю, щоб перемальовка шапки його не стирала. Тут, а не нижче: скидання контролера його закриває. */
const ctxView = createChipView({
  get: (task, path) => agmClient.taskGet(task, path), agm: () => agm, task: () => currentTaskId, open: () => agentOpen,
  doc: document, pop: document.getElementById('ag-ctxpop'), panel: agentEl, cards: agentCards, place: placeEl, repaint: () => paintAgent(),
  onSetup: () => { setConnSec('ctx'); navigating(() => enterConnections()); },
});
let islandCmpOpen = false;   // композер над острівцем відкрито (стан цієї вкладки; запамʼятовується лише МІСЦЕ, не відкритість)
const agmPress = createPressWait({ known: () => agmPlaceKnown(), open: () => agmOpenNow(), repaint: () => agmPressPaint() });   // натискання «Агента», поки місце ще невідоме
const agmMenuBound = new WeakSet();
/** Композер стоїть там, де його видно (чи може бути видно): над острівцем або під чатом у панелі. */
const composerPlaced = () => islandCmpOpen || composerEl.parentNode === agentHost;
/** Одна відповідь на «агента видно і де» (N1): `'island'` | `'panel'` | `null`. */
/** Після дії торця капсули і торець, і пілюля 500 мс не чують кліків (I1): другий клік подвійного натискання не мусить потрапити в те, що виросло з першого. */
const capLock = createClickLock();
const agentAt = () => (islandCmpOpen ? 'island' : agentOpen ? 'panel' : null);
/** Композер видно на екрані (над острівцем або в відкритій панелі, не схований). */
const composerVisible = () => composerVisibleOf({ hidden: composerEl.hidden, islandOpen: islandCmpOpen, panelOpen: agentOpen, inPanel: composerEl.parentNode === agentHost, tab: agm?.tab() });   // у панелі композер під вкладкою «Чат»: на вкладках карток (правки, відкриті, готово) хост сховано
/* Режим «Тут» (A3): клієнт із токеном UI й контролер поточної задачі. Контролер живе, поки відкрита ця задача; створює й знімає його `agmEnsure`/`agmDrop`.
   Токен міняється з кожним стартом канваса, а новий дає лише НАВІГАЦІЯ: `fetch('/app/')` з скрипта токена не бачить. Тому застарілий токен (`403 ui-token`) — це один тост
   «Оновити сторінку» (`onStale`), а не повтор запиту. */
const AGM_STALE_TOAST_MS = 20000;
const agmClient = createAgentClient({
  fetchFn: (u, o) => fetch(u, o),
  EventSourceCtor: EventSource,
  readToken: () => document.querySelector('meta[name="deai-ui"]')?.content || null,
  onStale: () => agmStale(),
});
let agm = null, agmHeadSig = '', agmFrame = 0, agmComposing = false;
let composerPick = null;   // B3b: вибір елемента кнопкою композера (створюється нижче; до того перемальовки його просто не бачать)
let composerPickCan = null;   // чи кнопка вибору намальована живою
const agmParts = new Set();
/* «↑» за тим, що в полі й у пачці зараз. */
function agmSyncSend() { if (agm) syncSendButton(composerEl.querySelector('[data-agm-act="send"]'), agm.canSendNow()); }
const agmSegs = [];            // живі сегменти шапки (способи, статуси): знімаються перед кожною перемальовкою карток (`ResizeObserver` на кожну перемальовку не копиться)
/** Чернетки композера (S5): ОДИН власник — цей модуль, який кличе контролер (не малювальник): памʼять сторінки + `sessionStorage` вкладки (запис відкладено на 300 мс, `pagehide` дописує). Збій сховища мовчки. */
const agmContextStore = createContextStore({ storage: (() => { try { return sessionStorage; } catch (e) { return null; } })() });   // B3b: вибрані елементи — на задачу, як чернетка
const agmDraftStore = createDrafts({ storage: (() => { try { return sessionStorage; } catch (e) { return null; } })() });
const agmOpened = new Set();   // чати, які ЦЯ сторінка вже відкривала наново (`chat open`, повтор журналу): один раз на чат, поки сторінку не перезавантажили
let agentUiKey = '';
let editsRaw = [], editsRev = '', editsError = null;
let editsGen = 0;                 // росте на кожному `accept` контролера: відповідь читання, що летіла поверх операції, не затирає свіжіший знімок
let editsPollTimer = null;
let editCtlBox = null;            // {key: 'задача|ітерація', ctl}: контролер на пару — операція, що летить зі старої ітерації, пише у СВОЮ
let agentMemo = null, agentSumMemo = null, agentPainted = null, agentBadgesModel = null, agentSrcMemo = null;
let objBadges = null;
let flowEdit = null;              // `createFlowEdit` над полотном «Флоу» (порти, поля, інструменти V S D A); одне на життя полотна
let flowTreeEdit = false;         // дерево флоу правиться (v3 і обидва файли читаються); див. `buildFlow`
let flowEditNow = false;          // правка в «Флоу» дозволена (v3, обидва файли читаються, флоу не readonly): за цим живуть острівець, ⌘Z і дерево
let flowParsedNow = null;         // розбір `flow.json` останнього `buildFlow` (див. коментар біля `flowShown`)
let flowChecksNow = [];           // перевірки відкритого флоу
let lastToastKey = null;
const FE_POLL_MS = 15000;
let modExt = { spaceId: null, tools: [], actions: [] };
let modExtKey = '';
let modExtSeq = 0;
let modOpen = null, modFrame = null, modSel = null;
let pageAgent = null;   // помічник макета (М2): живе лише поки відкритий інструмент із дозволами `page`
let modCtxSent = '', modThemeSent = '';
let lastFrameSrc = null;   // адреса рамки на момент попереднього `applyMode`: змінилась — вибір/редагування панелі коментарів старого документа скидаються
let lastStageKey = null;   // адреса рамки БЕЗ хвоста `#…` на момент попереднього `applyMode`: змінилась — сцена скидає прокрутку
let cmtTool = null;   // `CommentLayer.tool()` поточного виду для острівця (режими коментування, поправка 19)
let cmtDelAsk = null;   // id картки, де показано питання «Видалити назавжди?» (етап В)
/* 0.42 (коментар без режиму): приціл коментатора поточного виду — C, G і пігулка «Агент» вмикають його на ОДИН коментар, адресата обирають у полі.
   Дзеркало `commentMode` шару на екрані (істина — шар; подія `mode` оновлює). Панелі «Коментарі» й «Агент» від прицілу не залежать. */
let cmtAimAud = null;   // адресат прицілу, який ввімкнула оболонка (`local`/`project`); `null` — приціл вимкнено чи його ввімкнув не ми
let cmtAim = false;
/* M-1: запит на приціл, що прийшов раніше за шар (`aim-request.js`): `null` | `{ aud, want, key, at, taken }`. Кнопки малюють його натиснутим одразу, шар виду бере його в `ready`;
   належить виду + задачі + простору, живе `AIM_WAIT_MS` (таймер повертає кнопку); усе, що знімає приціл (`aimOff`), знімає й запит. */
let aimReq = null;
const aimWaitMs = () => (Number.isFinite(window.__dcAimWaitMs) ? window.__dcAimWaitMs : AIM_WAIT_MS);   // гачок живих тестів (короткий строк)
/* Таймер (кінець строку) й опитування (зміна задачі/виду/простору) очікування — у чистому планувальнику `aim-request.js` (AR-1), тут лише годинники й «що робити, коли запит помер». */
const aimSched = createAimScheduler({ setTimeout: (f, ms) => window.setTimeout(f, ms), clearTimeout: (i) => window.clearTimeout(i), setInterval: (f, ms) => window.setInterval(f, ms), clearInterval: (i) => window.clearInterval(i), ctx: () => aimReqCtx(), expire: () => aimReqExpire() });
/* flow-2c: П Т-В11 — прохід «▶ Пройти»: `{ s (стан `flow-walk.js`), bar (`createWalkBar`), flowId, it }` | `null`. Лише в «Флоу»; замок полотна `walk` ⇔ `walk !== null`. Оголошено тут, а не поруч із кодом: `paintIsland` кличеться раніше. */
let walk = null;
let cmtOpen = false, cmtSnap = null, cmtSel = null, cmtQuery = '', cmtEditing = null, cmtDraft = null, frameCmtReady = false;
/* flow-2c: Т-В20b — поле пошуку рядкової панелі відкрите (лупа); непорожній запит тримає його відкритим сам. `cmtPainting` — час запису `innerHTML`: втрата фокусу від заміни вузла не «закриває» поле. */
let cmtSearching = false, cmtPainting = false;
const cmtExpanded = { earlier: false, closed: false };
/** Відповіді (0.35): розгорнуті гілки (id коментарів), коментар із відкритим полем, чернетки полів (id → текст), правка відповіді
 *  `"cid|rid"` із чернеткою, питання «Видалити відповідь?» `"cid|rid"`. Скидаються там, де `cmtEditing`/`cmtDelAsk`. */
const cmtThreads = new Set();
const cmtReplyDraft = new Map();
let cmtReplying = null, cmtReplyEdit = null, cmtReplyEditDraft = null, cmtReplyDelAsk = null;
function cmtReplyReset() { cmtThreads.clear(); cmtReplyDraft.clear(); cmtReplying = null; cmtReplyEdit = null; cmtReplyEditDraft = null; cmtReplyDelAsk = null; }
/** Причина, з якої командні недоступні (`L.store.teamDown`), або `null`. */
let cmtTeamDown = null;
/** «Нові від команди» цього відкриття панелі (поправка 13), id попереднього знімка (поправка 14), число нових для острівця. */
const cmtFresh = new Set();
let cmtPrevIds = null;
let cmtNewsN = 0;
let cmtNewsPages = {};
/** колір піна коментатора (не CSS оболонки): пара з `DUAL_AUDIENCES_JS` у `serve.py` — приколює `test_comments_role`. */
const LOCAL_PIN_COLOR = '#7C6CF0';
const CMT_EVENTS = new Set(['ready', 'change', 'select', 'mode']);
let picked = null; // обрана ітерація (id); нормалізується в render() до останньої
let mode = 'single'; // 'single' — одна ітерація в iframe; 'canvas' — bird-view холст
// Вид холста «Огляд»: 'grid' — сітка кадрів, 'flow' — граф юзер-флоу з flow.json.
// Свідомо НЕ скидається при виході з «Огляду» в одну ітерацію й поверненні назад:
// `mode` теж не скидається (single↔canvas), і дизайнер, що дивився граф, чекає
// побачити граф і після короткого стрибка в макет, а не сітку заново.
let canvasView = 'grid';
/* Flow 2а (T13c-1): режим — три значення (`mode3()`): «Макет» = `mode === 'single'`, «Огляд» = `canvas` + `grid`, «Флоу» = `canvas` + `flow`.
   `canvasView === 'flow'` тепер означає саме режим «Флоу» (старого виду «Сітка/Флоу» нема), а `lastCanvas` — останній режим полотна:
   на нього веде ⌥M із «Макета». `flowId` — відкритий флоу (з адреси `fl=`; перевіряє `buildFlow`, T13c-2 — ЗВІДСИ йому не вірити);
   `flowIdIt` — ітерація, якій він належить (інша ітерація — флоу скидається в `render()`). */
let lastCanvas = 'overview';
let flowId = null, flowIdIt = null, flowIdTask = null;
/** Власник `flowId` — ПАРА задача+ітерація (id ітерацій — `it1`… — повторюються в різних задачах). `flowIdTask === null` = «задачу ще не знаємо
 *  (старт чи `goTo`): `render()` прийме флоу як є й запише її». */
/** flow-2c: П Т-В15-fix2 — власник ключів `dc-flow-*`: «<простір>:<задача>» (id задач повторюються між просторами, як у `seenKey`). */
const flowScopeNow = () => `${spaceNow()?.id || '-'}:${curTask?.id ?? ''}`;
const flowLastKey = () => `dc-flow-last:${flowScopeNow()}:${picked}`;
const mode3 = () => (mode === 'single' ? 'layout' : (canvasView === 'flow' ? 'flow' : 'overview'));
/** `dc-mode` — останній режим (`flow|layout|overview`); ЧИТАЄТЬСЯ лише у `bootPlace()` при порожній адресі (і для `lastCanvas`). */
const DC_MODE = 'dc-mode';
function rememberMode(val) { try { localStorage.setItem(DC_MODE, val); } catch (e) { /* без сховища режим не памʼятається */ } }
function storedMode() {
  try { const v = localStorage.getItem(DC_MODE); return v === 'flow' || v === 'layout' || v === 'overview' ? v : null; } catch (e) { return null; }
}
{ const m = storedMode(); if (m === 'flow' || m === 'overview') lastCanvas = m; }
let flowRaw = null;      // сирий flow.json обраної ітерації; null — нема файла/ще не завантажили
let flowRev = '';        // ревізія flow.json на диску (`GET /api/flow` → `rev`); без неї `flow-save` відмовить (T3)
/* Чому графа немає, коли `flowRaw === null`. Саме ОКРЕМЕ поле, а не тост: без
   нього «файла немає» і «файл нечитний» виглядають однаково — а лікуються
   по-різному, і тост гасне за 3.2 секунди. */
let flowError = null;
/* Ітерація, чию зʼємку ми ведемо ЗАРАЗ, або `null`. Саме id, а не прапорець
   «йде/не йде»: прогрес у модулі один, а кнопка малюється для ОБРАНОЇ ітерації —
   тож булеве «йде» писало «Стоп 3/22» і на сусідній, яку дизайнер щойно вибрав у
   дропдауні. Натискання тоді клало в `autoShootStopped` НЕ ту ітерацію (вічна
   заборона автозʼємки тій, яку ніхто не зупиняв), а `POST /api/shoot-stop` не
   знаходив нічого — справжній прогін лишався без жодної кнопки, здатної його
   спинити.
   У МОДУЛІ, а не в DOM: `disabled` на кнопці — не замок, будь-який ре-рендер
   малює кнопку заново й воскрешає її (доведено ревʼю: другий Chromium на ту
   саму ітерацію). */
let shootingIt = null;
/* Ітерації, для яких автостарт вимкнено до наступної зміни штампів. Зупинена
   ВРУЧНУ зʼємка не сміє стартувати знову на першому ж поверненні в «Огляд» —
   інакше кнопку «Зупинити» не перемогти. Ключ — id ітерації, скидається у
   `freshen()`, коли перелік застарілих змінився. */
const autoShootOff = new Set();
/* Ітерації, де дизайнер зупинив зʼємку РУКАМИ. Окремо від `autoShootOff`, бо
   `freshen()` цей набір НЕ чистить: часткова зʼємка завжди міняє перелік
   застарілого, тож спільна позначка стиралась би тим самим `freshen()`, який
   біжить одразу після зупинки. Знімає лише явна воля — кнопка або зміна задачі. */
const autoShootStopped = new Set();
/** Підпис переліку застарілих на момент останньої відмови від автозʼємки. */
const autoShootSig = new Map();
/* Ітерація, чий автостарт ми ВІДКЛАЛИ через чужу зʼємку, що якраз ішла.
   `maybeAutoShoot` кличеться рівно у двох місцях — вхід у «Огляд» і зміна
   ітерації, — тож проста відмова означала «ніколи»: перемкнувся під час прогону
   й лишився з ітерацією без кадрів, яку вже ніхто не зніме. Одне значення, а не
   набір: відкласти можна тільки те, що дизайнер бачить зараз. */
let autoShootDeferred = null;
/* Кадри, уже підмінені з прогресу. Подія приходить у ПЕРЕЛІКУ (сервер віддає всі
   з початку прогону), тож без цього ми переставляли б `src` на кожному такті. */
let appliedFrames = new Set();
let progressTimer = null;
/** Останній знімок прогресу зʼємки або null. З нього живе підпис кнопки. */
let shootProgress = null;

/* ===== Смуга (Task 3 Плану B): стан, якого нема більш ніде ===== */
/** Який дропдаун смуги розкритий: `'task'|'iter'|'gl'|'pub'|'more'|'space'|null`. */
let openDd = null;
/* Перелік ітерацій (фаза И): відкрите меню рядка, рядок-поле назви, рядок-питання про видалення — id ітерації або null.
   Живе лише у відкритому дропдауні ітерації: його закриття скидає все (`paintBar`). Замінює колишній `iterDelAsk`. */
let iterUi = { menu: null, ren: null, del: null };
/* Розділ «Видалені» дропдауна ітерації розгорнутий? Окремо від `iterUi`: меню «⋯», поле назви й питання про видалення його не
   згортають. Живе лише поки дропдаун ітерації відкритий — скидає `paintBar`. */
let iterGone = false;
/** Розгорнутий розділ «Видалені» — у видиму частину дропдауна (`.dd` прокручується; довгий перелік ховав би його під краєм). */
function revealGone() {
  if (!iterGone) return;
  (bar.querySelector('.it-gone-list .it-gone:last-child') || bar.querySelector('.it-gone-h'))?.scrollIntoView({ block: 'nearest' });
}
const IT_NONE = { menu: null, ren: null, del: null };
/* Відкритий екран «Задачі» (вхід — логотип у смузі). Прапорець ділять смуга
   (`barState().homeOpen` міняє її склад) і сам екран (`enterHome`/`leaveHome`
   нижче ставлять ще й клас `home-open` на `body`). */
let homeOpen = false;
/* Сторінка оверлею `#tasks-home`: `tasks` — «Задачі» (список задач / привітання), `conn` — «Підключення» (етап 3a),
   `wiz` — майстер нового простору (етап 3b). Один оверлей на всі екрани поза задачею: вхід, вихід, чистий перегляд і
   палітра в стані `homeOpen` — спільні. */
let homePage = 'tasks';
/* Стан сторінки «Підключення»: простір, чий список показано (знімок на момент запиту — кожен запис іде САМЕ туди),
   записи `GET /api/modules` (`null` — вантажиться), `notes` — примітки своїх модулів простору (3c, `[{folder, code}]`),
   збій читання і дії в польоті (id → 'check'|'disable'|'save'). `seq` відкидає відповіді, що прийшли після виходу
   зі сторінки чи після новішого запиту. */
const connState = { spaceId: null, list: null, tools: null, notes: [], authoring: '', failed: null, busy: new Map(), seq: 0 };
/* Свіжий вхід на сторінку: після першого списку фокус — на першу кнопку першої картки. */
let connFocusPending = false;
/* Питання «Вимкнути?» в картці модуля (етап Е): `{id}` або `null`. Не зберігається; скидається зміною розділу, виходом зі сторінки й зміною простору. */
let connAsk = null;
/* Розділ «AGENTS.md» (етап Е): `data` — відповідь `GET /api/agents-md` | `{failed:{code}}` | `null` (ще не читали); `busy` — запис у польоті.
   Оголошено ТУТ (серед стану сторінки), бо `connView` читає його з першого `paintHome`. Скидається свіжим входом і зміною простору. */
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
/* Середовище агента на рівні МАШИНИ: «Режим агента» в налаштуваннях відкривається на «Домі», де контролера задачі (`agm`) нема. `data` — `GET /api/agent/runtime` (`null` — ще не читали),
   `failed` — перше читання не вдалось, `seq` упорядковує відповіді (спізніла не затирає свіжу). Оголошено ТУТ, бо `connView` читає його з першого `paintHome`. `agmUiStale` — токен UI застарів
   (канвас перезапущено): тост «Оновити сторінку» один, його показує `onStale` клієнта, а опити машини далі мовчать. */
const agmRt = { data: null, failed: false, seq: 0 };
/* «Хуки» і «Скіли» простору в «Режимі агента» (A5): відповідь `GET /api/agent/behaviour`, пошук, прапорець запису й ручки сегмента. Оголошено ТУТ: `paintHome` читає його з першого виклику. */
const agb = { space: null, data: null, failed: false, seq: 0, epoch: 0, q: '', busy: false, want: null, segs: [] };
/* «Контекст» простору (D1): стан і запити — у `context-settings.js`; сховище недоступне — незбережене живе лише в полі. */
const ctxSt = createContext({
  api: (url) => api(url), post: (url, body) => post(url, body),
  root: () => homeNode(), spaceId: () => connState.spaceId, shown: () => connOpen() && connSec === 'ctx',
  paint: () => { if (connOpen()) paintHome(); }, keep: (redo) => keepFocus(homeNode(), redo),
  focus: (selector) => homeNode()?.querySelector(selector)?.focus({ preventScroll: true }),
  place: (menu, anchor) => placeEl(menu, anchor, { side: 'above' }),
  selection: () => getSelection(),
  openSec: (sec) => { setConnSec(sec); paintHome(); if (sec === 'agents') loadAgents(); },
  storage: { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) },
});
let agmUiStale = false;
const agmUiDead = (e) => { if (e?.code === 'ui-token') { agmUiStale = true; if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); } return true; } return false; };
/* Запити агентів, що чекають дизайнера (всі задачі всіх просторів): `agmAsksTotal` — число для бейджа Dock (його єдиний письменник — `paintBadge`), `agmAskSeen` — запити, про які вже був тост,
   `agmAsksSeq` — номер останнього опиту (відповідь, що спізнилась, відкидається), `agmAsksFirst` — перший опит уже пішов (`agmAsksFirstPoll`). */
let agmAskSeen = new Set(), agmAsksSeq = 0, agmAsksTotal = 0, agmAsksFirst = false;
let agmAskToast = null, agmAsksOpen = new Set();   // тост про запит на екрані й усі відкриті запити з останнього опиту
/* «Перший запуск» (0.33.0): відповідь `GET /api/setup` — шлях SETUP.md для промпта привітання й стан знімків «Огляду».
   `data: null` — ще не питали чи сервер не відповів: тоді нічого не блокуємо. `asked` — питали в цій сесії (повтор лише `fresh`).
   Оголошено ТУТ з тієї ж причини, що й `agentsSt`: `paintHome` читає його з першого виклику. */
const setupSt = { data: null, busy: null, asked: false, at: 0 };
function ensureSetup(fresh = false) {
  if (setupSt.busy) return setupSt.busy;
  if (setupSt.asked && !fresh) return Promise.resolve(setupSt.data);
  setupSt.asked = true;
  setupSt.at = Date.now();
  setupSt.busy = (async () => {
    try { setupSt.data = await api(`/api/setup${fresh ? '?fresh=1' : ''}`); } catch (e) { /* лишаємо що було */ }
    setupSt.busy = null;
    /* Перемальовуємо лише те, що показує ці дані: панель задачі («Огляд») чи привітання. Майстер і «Налаштування» — ні:
       фонова відповідь (повернення до вікна, `fresh`) не має чіпати набране (T7b у `tests/live/spaces-flows.test.mjs`). */
    if (!homeOpen) renderPanel();
    else if (homePage !== 'wiz' && needsWelcome(spacesResp)) paintHome();
    return setupSt.data;
  })();
  return setupSt.busy;
}
const setupShots = () => (setupSt.data?.shots ? { setup: setupSt.data.shots } : {});
const welcomeView = () => ({ setup: setupSt.data, origin: location.origin });
/* Копіювання з кліку: `writeText` — ПЕРШИМ викликом, поки жест людини ще живий (як `agentsCopy`). */
async function frCopy(text, doneKey) {
  if (!text) return;
  try { await navigator.clipboard.writeText(text); toast(t(doneKey)); }
  catch (e) { toast(t('frCopyFailed')); }
}
/* Розділ сторінки «Налаштування» (`settings-model.js`): памʼятається в localStorage, як `homeUi`; типово `mods`. Шестерня веде в останній,
   ⌘K, фішка простору й кнопка «Задач» (`BAR_ACTIONS.conn`) і вхід із роллю — у `mods`. */
let connSec = (() => { try { return readSec(localStorage.getItem(SEC_KEY)); } catch (e) { return 'mods'; } })();
function setConnSec(sec) {
  connAsk = null;
  connSec = readSec(sec);
  try { localStorage.setItem(SEC_KEY, connSec); } catch (e) {}
}
/* Роль, до картки якої веде вхід («Налаштувати…» синку → `vcs`): після першого списку фокус іде на картку її модуля, а не першу.
   Порожньо — як завжди. Знімається разом із `connFocusPending` (`loadConn`) і чиститься кожним входом без ролі (`enterConnections`). */
let connFocusRole = '';
/* «Пароль превʼю» з меню публікації (0.33.0): після першого списку модулів — шухляда постачальника публікації з фокусом на паролі. */
let connPwPending = false;
function openPublishPassword() {
  setConnSec('mods');
  enterConnections('publish', { pw: true });
}
/* Лічильник входів на «Підключення»: `enterConnections` чекає перелік просторів, і за цей час людина могла піти (`enterHome` із явною
   сторінкою — логотип, майстер; `leaveHome` — відкрила задачу) або клікнути вдруге. Оголошено ТУТ з тієї самої причини, що `cnDrawer`:
   `enterHome` читає його з першого `render()`. Зміну задачі чи простору рахує `taskSwitchGen`. */
let connEntrySeq = 0;
/* Бічна панель «Підключення» (Task 7): `null` — закрита. Оголошено ТУТ, серед стану модуля, а не біля функцій панелі:
   `enterHome` (його кличе вже перший `render()`) читає її через `closeCnDrawer`, і `let` нижче за місцем виклику дав би
   TDZ-помилку на старті. */
let cnDrawer = null;   // {id, entry, mode: 'enable'|'edit', fields, init, form, busy: 'save'|'check'|false, result, errors, spaceId, opener}
/* «В Figma» (T-41): захоплення вже йде. Живе ТУТ, а не в документі макета, бо
   саме смуга показує «Копіюю…» і не пускає другий клік. Оголошено біля решти
   стану модуля, а не біля `copyToFigma`: `barState()` читає його на першому ж
   рендері, і `let` нижче за текстом дав би ReferenceError (TDZ). */
let figmaBusy = false;
/* «В Figma» на сирій сторінці (рішення власника 04.12): у рамці зараз НЕ живий макет Deai (сирий файл поза деревом, чужий документ).
   Ставить обробник `load` рамки; `applyMode` скидає, коли веде рамку на `/commented` («невідомо до завантаження» = живий, як раніше).
   Поруч із `figmaBusy` з тієї ж причини: `barState()` читає його на першому рендері. */
let frameRaw = false;
function setFrameRaw(v) { if (frameRaw === v) return; frameRaw = v; paintBar(); }
/* Тиша Teams на канал задачі (батч 1.52): `null` — ще не питали, `{error}` —
   база недосяжна, інакше `{muted, muted_by, …}`. Питаємо при відкритті
   дропдауна публікації, а не на кожен render: це мережа до Supabase. */
let teamsMute = null;
/* Останній УСПІШНО завантажений `/api/task`/`/api/tasks`. `render()` пише сюди
   після кожного вдалого фетчу; `barState()` читає ЦІ змінні, а не локальні
   `task`/`taskList` `render()`, бо `paintBar()` (відкрити/закрити дропдаун)
   мусить перемалювати смугу БЕЗ мережевого запиту й БЕЗ перезавантаження
   iframe — а саме це зробив би повний `render()` (`applyMode` ставить
   `frame.src` на кожному виклику, і навіть той самий рядок перезавантажує
   документ, як пояснено в `setViewport` вище). */
let curTask = null;
let curTaskList = null;
/* ЄДИНЕ джерело «яка задача поточна зараз» для екрана «Задачі». `curTaskList`
   оновлює лише `render()`, а `homeData.current` — лише відповідь екрана, і
   екран при відкритті малює СТАРІ дані, поки нова відповідь у дорозі (запит
   команди може висіти ~3 с). Порівняння з будь-яким одним із них даватиме
   «уже поточна» на задачі, яку щойно покинули. Тому: пишемо тут на кожну
   відповідь `/api/tasks`, на відповідь екрана й на кожне успішне переключення. */
let currentTaskId = null;
/** id → {title, at}: свіжі перейменування для `render()` (див. `recent-titles.js`). */
const renamedAt = new Map();
/* Лічильник успішних переключень: відповідь екрана, що вилетіла ДО переключення,
   не сміє перезаписати `currentTaskId` старим значенням. */
let taskSwitchGen = 0;
/** Прапорець, який ставить `catch` у `render()` — стереже `errbar` під зонами. */
let tasksErr = false;
/* Причина помилки смуги, коли вона точніша за типову (`tasksErrPort`).
   Окремо від `tasksErr`: факт помилки і її причина — різні величини. */
let tasksErrKey = null;

/* ===== Простори (Deai 1.0, етап 1): стан, якого нема більш ніде ===== */
/* Остання відповідь `/api/spaces`: `{current, spaces:[{id,name,color,path,legacy,
   tasks,available}]}`; `{off:true,…}` — шар просторів вимкнено; `null` —
   ще не питали або реєстр не читається. Живе ТУТ, а не в `curTask.space`, бо потрібна
   й тоді, коли задачі нема зовсім (порожній простір, привітання, недоступний файл): без
   неї смузі не було б з чого намалювати фішку, а «просторів нема» не відрізнялось би
   від «ще не питали». Оновлюється при відкритті дропдауна й палітри, на екрані «Задачі»
   та після кожної дії над просторами — не на кожен `render()`. */
let spacesResp = null;
/* Лічильник запитів: відповідь, що вилетіла ДО новішого запиту, не перезаписує його. */
let spacesSeq = 0;
/* Дропдаун просторів був відкритий на ПОПЕРЕДНЬОМУ малюванні: відрізняє «щойно
   відкрили» (фокус на поточний рядок) від «перемалювали відкритий» (фокус лишається
   на тому рядку, де був). */
let spaceDdWasOpen = false;

/** Поточний простір (`{id, name, color, capabilities, …}`) або `null`: шар вимкнено,
 *  просторів нема. Джерело — задача, що відкрита (`curTask.space`), інакше реєстр. */
const spaceNow = () => curTask?.space ?? currentSpace(spacesResp);
/** Сповіщень Teams нема: роль `notify` (`hasNotify`: ключ `capabilities.notify`, без нього — не знаємо → не крадемо:
 *  невідомість красти в людини Teams не має, так само, як `bar-model.js`). Тиша там не опитується взагалі
 *  (публікація йде на `hasPublish`, командний канал коментарів — на `noTeamComments`, синк із git — на `noVcs`, нижче:
 *  їх дають ролі модулів). Просторів на машині немає зовсім (привітання) — теж без сповіщень: задач нема, і опитувати
 *  нікого (`loadTeamsMute` без цього питав би порожнечу). Простір із модулем `notify` Teams має,
 *  а з вимкненою роллю — ні (сервер там 409 `notify-off`). */
const noNotify = () => needsWelcome(spacesResp) || !hasNotify(spaceNow());
/** Синку з git нема: роль `vcs` (`hasVcs`: ключ `capabilities.vcs`, без нього — не знаємо → не крадемо). Це НЕ `noNotify`:
 *  Teams — на ролі `notify`, а простір із модулем `git-sync` має синк. Просторів нема зовсім
 *  (привітання) — теж без синку: `refreshGitlab` питав би порожнечу. */
const noVcs = () => needsWelcome(spacesResp) || !hasVcs(spaceNow());
/** Командного каналу коментарів нема: вкладки «Команда» й аудиторії `project` — теж. Це НЕ `noNotify`: канал дає
 *  роль `comments` (зашитий ЛІГА або модуль, `capabilities.comments`), і простір без інтеграцій, але з модулем
 *  коментарів його має. Просторів нема зовсім (привітання) — теж без каналу: задач і сторінок нема. */
const noTeamComments = () => needsWelcome(spacesResp) || !hasTeamComments(spaceNow());

/* Ширина рамки макета в робочому вигляді: число пікселів або `null` — вільна
   ширина вікна («Десктоп»). ОДНА величина на весь стан: який сегмент підсвічений,
   виводиться з неї (`activeTemplateId`), а не тримається другим прапорцем — інакше
   «вибрав планшет» і «набрав 768 руками» стали б двома станами, які колись
   розійдуться. Персист у браузері: вибрав мобайл — вертаєшся
   в мобайл, бо адаптив дивляться серіями, а не по одному разу. */
/* Шаблони розміру кадру (`dc-frames`, на цій машині, на користувача) і активний розмір (`dc-viewport` = W, `dc-viewport-h` = H).
   Активний шаблон не зберігається: він виводиться зі збігу розміру (`activeTemplateId`) — одна величина, а не два стани. */
let tplStore = (() => { try { return parseTemplates(localStorage.getItem(FRAMES_KEY)); } catch (e) { return emptyStore(); } })();
const templates = () => resolveTemplates(tplStore);
const persistTemplates = () => { try { localStorage.setItem(FRAMES_KEY, serializeTemplates(tplStore)); } catch (e) { /* без сховища шаблони живуть до перезавантаження */ } };
/** Редаговане: `{id, name, w, h, err}` — чернетка (сирі рядки) рядка меню або нового шаблону (`NEW_ID`); `null` — не редагуємо. */
let tplEdit = null;
/** Дії меню, що лишають його ВІДКРИТИМ (редагування на місці): обробляються до загального «закрити дропдаун». */
const TPL_KEEP = new Set(['tpledit', 'tplnew', 'tpldel', 'tplreset']);
const sizeStr = (v) => (v === null || v === undefined ? '' : String(v));
const focusTplField = (f) => {
  const el = bar.querySelector(`.tpl-ed [data-f="${f}"]`);
  if (!el) return;
  el.focus({ preventScroll: true });
  try { el.select(); } catch (e) { /* без виділення */ }
};
const focusTplRow = (id) => bar.querySelector(`.tpl-row[data-tpl="${CSS.escape(id)}"] .dd-item`)?.focus({ preventScroll: true });
function tplCancel() {
  const id = tplEdit?.id;
  tplEdit = null;
  paintBar();
  if (!id) return;
  /* У нового шаблону рядка ще нема — фокус на пункті «＋», з якого його відкрили. */
  const to = id === NEW_ID ? '[data-act="tplnew"]' : `.tpl-row[data-tpl="${CSS.escape(id)}"] [data-act="tpledit"]`;
  bar.querySelector(to)?.focus({ preventScroll: true });
}
/** Правка/скидання шаблону, на чиїй ширині зараз «Огляд», веде «Огляд» за ним (той самий перелік, а не друге джерело): інакше
    збережена ширина полотна осиротіла б і після перезавантаження тихо стала б 1280. Знімки нової ширини забере автозйомка при вході в «Огляд». */
function followCanvasWidth(prev, next) {
  if (!prev) return;
  const to = canvasFollow(canvasWidthOf(prev), next ? canvasWidthOf(next) : null, canvasW, canvasTemplates(templates()));
  if (to === null) return;
  canvasW = to;
  try { localStorage.setItem('dc-canvas-viewport', storeValue(canvasW)); } catch (e) { /* без сховища — до перезавантаження */ }
  camWorld = null;
}
/** Enter у редакторі: перевірка → збереження → застосування (лише якщо редагували активний чи створили новий). */
function tplSave() {
  const e = tplEdit;
  if (!e) return;
  const list = templates();
  const cur = list.find((x) => x.id === e.id);
  const r = validateDraft(e, { builtin: !!cur?.builtin });
  if (!r.ok) {
    e.err = r.errors;
    paintBar();
    focusTplField(['name', 'w', 'h'].find((k) => r.errors[k]));
    return;
  }
  const wasActive = e.id !== NEW_ID && activeTemplateId(list, vpWidth, vpHeight) === e.id;
  const { store, id } = saveTemplate(tplStore, e.id, r.value);
  tplStore = store;
  persistTemplates();
  followCanvasWidth(cur, templates().find((x) => x.id === id));
  tplEdit = null;
  openDd = 'vp';
  if (r.clamped) toast(t('toastTplClamped', MIN_W, MAX_W, MIN_H, MAX_H));
  if (wasActive || e.id === NEW_ID) setViewport(r.value.w, r.value.h);
  else { paintBar(); applyViewport(); }   // підпис кадру міг змінити назву, якщо правка збіглась з поточним розміром
  if (id) focusTplRow(id);
}
let { w: vpWidth, h: vpHeight } = (() => {
  try {
    const rawW = localStorage.getItem(VP_W_KEY);
    const rawH = localStorage.getItem(VP_H_KEY);
    const size = readActiveSize(rawW, rawH, templates());
    /* Міграція разова: записуємо пару одразу, щоб пізніша правка вбудованого не змінила кадр після перезавантаження. */
    if (rawH === null && rawW !== null) { localStorage.setItem(VP_W_KEY, storeValue(size.w)); localStorage.setItem(VP_H_KEY, storeHeight(size.h)); }
    return size;
  } catch (e) { return { w: null, h: null }; }
})();
const activeTemplate = () => templates().find((f) => f.id === activeTemplateId(templates(), vpWidth, vpHeight)) || null;

/* Ширина, у якій зараз дивимось «Огляд». Окремий ключ від робочого виду
   (`dc-viewport`) свідомо: там «Десктоп» = вільна ширина вікна, тут = 1280, і
   мовчазне перенесення означало б, що вибір в одному місці запускає браузерний
   прогін в іншому. */
let canvasW = (() => {
  try {
    const stored = readStored(localStorage.getItem('dc-canvas-viewport'));
    return canvasTemplates(templates()).some((f) => f.w === stored) ? stored : CANVAS_W;
  } catch (e) { return CANVAS_W; }
})();

/** Ширина картки на полотні. Дев'ять місць читають саме її, а не константу. */
const cardW = () => canvasW;

let pickedPage = null;   // обрана сторінка в обраній ітерації
/* Стан ЦІЄЇ сторінки: `{ключ: значення}` з вузла флоу або `null` — звичайний
   вигляд. Живе окремо від `pickedPage`, бо це не інша сторінка, а той самий
   екран з іншим параметром URL. Мусить скидатись усюди, де змінюється
   `pickedPage`: інакше «нічого не знайдено» прилипає до наступної відкритої
   сторінки, і дизайнер править не той екран, який бачить. */
let pickedState = null;
let panelPages = [];     // дерево сторінок обраної ітерації
let panelRev = '';       // відбиток pages.json, який бачить панель (409 → перечитати)
/* Для якої ітерації завантажено `panelPages`: порівнювати теки з деревом ІНШОЇ
   ітерації означало б тривогу на кожному перемиканні (fb-01102026-71980b). */
let panelPagesIt = null;
/* Дерево до чужого перезапису: `{ it, prev, folders }` або null. Живе, поки
   людина не відновила / не закрила плашку / не перейшла в іншу ітерацію.
   ⛔ Повторний перезапис НЕ підміняє `prev`: відновлювати треба організацію
   дизайнера, а не проміжний стан скрипта. */
let treeLost = null;
/* Оголошено ТУТ, біля решти стану модуля, а не біля опитувань нижче: `barState()`
   і адаптер панелі читають їх на першому ж рендері, і `let` нижче за текстом дав
   би ReferenceError (TDZ) — та сама пастка, що описана біля `figmaBusy`. */
/** Сторінки, змінені щойно (з `/api/it-stamp`). */
let recentPages = new Set();
let recentAt = 0;      // коли набір `recentPages` отримано з сервера (мс); 0 — опиту ще не було
let recentCtx = '';    // задача/ітерація, якій належить набір
/** Статус Клода з `/api/claude-status` або null (серцебиття згасло). */
let claudeView = null;
/** Чистий перегляд макета: оболонка й піни сховані (fb-01102026-7f7b6d). */
let cleanView = false;
let pagesError = null;
let shotManifest = { shots: {}, checkedAt: null };  // знімки обраної ітерації
/* Відповідь ОСТАННЬОЇ серверної перевірки свіжості (`freshen`): `{it, stale,
   problems}`, де `stale` — перелік застарілих КЛЮЧІВ КАДРІВ. Разом з ітерацією, а
   не окремим прапорцем: інакше цей стан довелось би скидати руками в кожному
   місці, де міняється `picked`, а `freshen()` кличуть ДО `render()` — скидання в
   `loadPages` зʼїло б щойно отриману відповідь. `null` — перевірка ще не бігала. */
let lastCheck = null;
// Згорнута панель = рейка 36px, а не «немає панелі», тому ключ новий: старий
// dc-panel-hidden значив інше, і тягнути його значення означало б показати
// рейку тому, хто колись просто сховав панель.
let panelCollapsed = (() => { try { return localStorage.getItem('dc-panel-collapsed') === '1'; } catch (e) { return false; } })();
/* Чи розгорнута секція «Кадри». Типове значення — ЗГОРНУТО: коли все свіже,
   блок каже це одним рядком, а керування зʼємкою з'являється кліком по
   ньому. Зберігаємо саме «розгорнуто», а не «згорнуто», з тієї ж причини,
   що й `expandedPages` нижче: тоді типовий стан («тихо») виходить сам собою
   і для тих, хто інструмент ще не відкривав.
   Прапорець дає право лише РОЗГОРНУТИ тиху секцію — сховати застаріле,
   прогін чи побитий манифест він не може (`shotsHTML` у `shell-panel.js`). */
let shotsOpen = (() => { try { return localStorage.getItem('dc-shots-open') === '1'; } catch (e) { return false; } })();

/* Які батьківські сторінки РОЗГОРНУТІ. Зберігаємо саме розгорнуті, а не
   згорнуті: тоді «за замовчуванням усе згорнуте» виходить само собою — і для
   задач, яких ще ніхто не відкривав, і для сторінок, доданих у розкладку
   пізніше. Зі списком «згорнутих» кожна нова сторінка приїжджала б розкритою,
   тобто дефолт ламався б від самого лише додавання екрана. */
let expandedPages = (() => {
  try { return new Set(JSON.parse(localStorage.getItem('dc-pages-expanded') || '[]')); }
  catch (e) { return new Set(); }
})();

/* Множинний вибір панелі (⌘/Ctrl+клік, Shift+клік). ОКРЕМО від `pickedPage`:
   той — сторінка, відкрита в рамці (мусить бути відкриваною), а вибір —
   те, над чим діятимуть «у теку», перетягування й меню (теки теж). */
let panelSel = new Set();
let panelAnchor = null;        // опора Shift-діапазону й roving-фокуса клавіатури
let panelFocus = null;         // «Показати лише цю гілку»; не зберігається між перезавантаженнями
let panelFilter = '';
/* Рядок, на якому стоїть КЛАВІАТУРНИЙ фокус: перемальовка дерева знищує вузол
   рядка разом із фокусом, і після неї його треба повернути. Скидається, щойно
   фокус пішов з дерева (мишею, у фільтр) — інакше перемальовка крала б його. */
let panelKbFocus = null;
/* Триває IME-композиція у фільтрі: до `compositionend` значення не застосовуємо. */
let panelComposing = false;

/* Шеврони каретки дерева (Task 4 Плану B) тепер зі спрайта — `ico('chevdown'
   | 'chevright')`, той самий набір, що вже малює каретку крошки в шапці
   (`shell-bar.js`). Хардкод SVG тут більше не потрібен: два літерали нижче
   були єдиним місцем, що його вживало. */

/**
 * Покласти обрану ширину у стиль. `--cv-vpw` на `body`, звідки її бере
 * `body.vp-fixed .cv-frame`.
 *
 * На десктопі змінну ВИДАЛЯЄМО, а не лишаємо старе значення під знятим класом:
 * значення, що лежить без діла, — це друге джерело правди, яке одного дня
 * розійдеться з класом, і рамка поїде в ширину, якої ніхто не вибирав.
 */
const FRAME_VARS = ['--cv-vpw', '--cv-vph', '--cv-vps', '--cv-vpl', '--cv-vpmb'];
function applyViewport() {
  const b = document.body;
  const g = frameGeometry({ w: vpWidth, h: vpHeight, stageW: stage.clientWidth, stageH: stage.clientHeight });
  b.classList.toggle('vp-fixed', g.fixed);
  if (!g.fixed) {
    FRAME_VARS.forEach((k) => b.style.removeProperty(k));
    frameLabelEl.textContent = '';
    return;
  }
  b.style.setProperty('--cv-vpw', g.width === null ? '100%' : `${g.width}px`);
  b.style.setProperty('--cv-vph', `${g.height}px`);
  b.style.setProperty('--cv-vps', String(g.scale));
  b.style.setProperty('--cv-vpl', g.left === null ? 'auto' : `${g.left}px`);
  b.style.setProperty('--cv-vpmb', `${g.marginBottom}px`);
  const f = activeTemplate();
  frameLabelEl.textContent = labelText({ name: f ? f.name : '', w: vpWidth, h: vpHeight, auto: t('vpAuto'), pct: g.pct });
}
/* Сцена міняє розмір (вікно, панелі) — масштаб і заповнення перераховуємо; а прихована сцена («Огляд», «Флоу») дає 0×0 —
   на ній `applyViewport()` писав би `--cv-vph:0px` і `--cv-vps:1`, тож її пропускаємо (і не запамʼятовуємо розмір). */
let stageSeen = '';
new ResizeObserver(() => {
  if (stage.clientWidth === 0) return;
  const k = `${stage.clientWidth}x${stage.clientHeight}`;
  if (k === stageSeen) return;
  stageSeen = k;
  if (vpWidth !== null || vpHeight !== null) applyViewport();
}).observe(stage);

/**
 * Обрати ширину. `w === null` — десктоп.
 *
 * ⛔ Свідомо БЕЗ `render()`. `applyMode` на кожному рендері присвоює `frame.src`,
 * а присвоєння iframe навіть того самого рядка перезавантажує документ — тобто
 * повний рендер тут скидав би прокрутку макета, відкриті меню, набраний у формі
 * текст і піни, які комментатор щойно розставив. Ширину міняють саме щоб
 * подивитись на ТОЙ САМИЙ екран іншим пристроєм, отже перезавантаження знищує
 * рівно те, за чим прийшли. Тому стан кладеться у стиль, а смуга правиться на місці.
 */
function setViewport(w, h) {
  vpWidth = w;
  vpHeight = h;
  try { localStorage.setItem(VP_W_KEY, storeValue(w)); localStorage.setItem(VP_H_KEY, storeHeight(h)); } catch (e) {}
  applyViewport();
  paintBar();   // кнопка шаблонів: іконка, підказка й відмітка активного рядка. НЕ `render()`: iframe не чіпаємо
}

/**
 * Перемкнути ширину полотна. Кадри цієї ширини можуть бути ще не зняті — тоді
 * вони застарілі за побудовою, і автозʼємка (T-34) забере їх сама, з тим самим
 * лічильником і зупинкою. Окремої кнопки «зняти в цьому розмірі» не треба.
 *
 * ⛔ Тут, на відміну від `setViewport`, повний `render()` ОБОВʼЯЗКОВИЙ, і ціна
 * протилежна: у робочому виді він перезавантажив би iframe і зніс би те, за чим
 * прийшли, а в «Огляді» iframe немає взагалі — там від ширини залежать і
 * розкладка, і КЛЮЧІ КАДРІВ (`frameKey`), тобто `src` кожного знімка. Правка
 * «на місці», як у смузі робочого виду, лишила б на полотні кадри старої ширини.
 */
async function setCanvasViewport(w) {
  if (w === canvasW) return;
  canvasW = w;
  try { localStorage.setItem('dc-canvas-viewport', storeValue(w)); } catch (e) {}
  camWorld = null;              // інша ширина — інший світ, камеру вписуємо заново
  await freshen();
  render();
  maybeAutoShoot();
}

function saveExpanded() {
  try { localStorage.setItem('dc-pages-expanded', JSON.stringify([...expandedPages])); } catch (e) {}
}

/** Розгорнути гілку, у якій лежить сторінка, — інакше вибір був би невидимий. */
function revealPage(id) {
  // увесь ланцюжок предків: вибір на глибині інакше невидимий
  const line = pathOf(panelPages, id).slice(0, -1);
  if (!line.length) return;
  for (const a of line) expandedPages.add(a.id);
  saveExpanded();
}

/** Плаский обхід УСІХ рівнів: [{page, parent, depth, kind}] — `tree-model.flatten`. */
function flattenPages(pages) {
  return flattenTree(pages);
}

/** Плашка «дерево перезаписали ззовні» з кнопкою «Відновити» (fb-01102026-71980b). */
function showTreeLost() {
  notice('tree-lost', t('treeLost', treeLost.folders.map((f) => `«${f.name}»`).join(', ')),
    [{ act: 'restore', label: t('treeRestore'), run: restoreTree }],
    () => { treeLost = null; });
}
/* Через `treePost`: той самий замок, rev і 409 → «Дерево змінилось», що й у
   решти дій. Плашка лишається, поки сервер не підтвердив відновлення. */
async function restoreTree() {
  const lost = treeLost;
  if (!lost || picked !== lost.it) return;
  const r = await treePost('/api/page-restore', { prev: lost.prev }, { it: lost.it });
  if (!r || picked !== lost.it) return;
  treeLost = null;
  dropNotice('tree-lost');
  await loadPages(); render();
  toast(t('treeRestored', (r.restored || []).length));
}

async function loadPages() {
  if (!picked) { panelPages = []; panelRev = ''; panelPagesIt = null; pagesError = null; return; }
  const it = picked;                  // фіксуємо ДО await: два завантаження можуть дійти не в порядку
  try {
    const r = await api(`/api/iteration-pages?it=${encodeURIComponent(it)}`);
    if (picked !== it) return;        // відповідь про іншу ітерацію — не пишемо її сторінки й rev
    const lost = vanishedFolders({ prev: panelPages, next: r.pages || [], prevRev: panelRev, nextRev: r.rev || '',
      prevIt: panelPagesIt, it });
    if (treeLost && treeLost.it !== it) { treeLost = null; dropNotice('tree-lost'); }
    if (lost.length && !treeLost) treeLost = { it, prev: structuredClone(panelPages), folders: lost };
    panelPages = r.pages || [];
    panelRev = r.rev || '';
    panelPagesIt = it;
    pagesError = null;
    if (treeLost) showTreeLost();
    /* Вибір і фокус гілки не переживають зникнення вузлів (Claude міг
       прибрати/перенести їх, поки панель була відкрита). */
    const alive = new Set(flattenPages(panelPages).map((f) => f.page.id));
    panelSel = new Set([...panelSel].filter((id) => alive.has(id)));
    if (panelAnchor && !alive.has(panelAnchor)) panelAnchor = null;
    if (panelFocus && !alive.has(panelFocus)) panelFocus = null;
  } catch (e) {
    if (picked !== it) return;
    /* Причину зберігаємо, як це вже роблять манифест кадрів і граф нижче.
       Порожній `panelPages` виглядає ТОЧНО як «сторінок ще немає», хоч насправді
       сервер упав чи рестартує, — і дизайнер іде шукати пропажу в макеті.
       `pickedPage` НЕ чіпаємо: його скидання — реакція на «сторінки змінились»,
       а не на «сервер мовчить», інакше збій ще й перекидав би на іншу сторінку. */
    panelPages = [];
    panelRev = '';
    pagesError = e.message;
  }
  /* Нормалізацію `pickedPage` пропускаємо ЛИШЕ при `pagesError` — а не ВЕСЬ
     `loadPages()` раннім `return`, як було до ревʼю. Той ранній `return`
     виглядав безпечним («старі дані чесніші за вигадані порожні»), але
     тягнув за собою РЕГРЕСІЮ: він же пропускав запити `/api/shots` і
     `/api/flow` нижче, які від `panelPages` НЕ залежать і мусять лишатись
     синхронними з `picked`. Наслідок — транзиентний збій ЦЬОГО ендпойнта (сервер
     рестартує, файли на диску цілі) лишав `flowRaw` СТАРИМ; `buildCanvas`
     викликається безумовно, `readFlows` порівнює його вузли з ПОРОЖНІМ
     `panelPages` і позначає КОЖЕН як «немає сторінки», а `paintFlowProblems`
     малює цей вигаданий перелом на полотні — хоча `flow.json` цілий, просто не
     довантажився сусідній запит. Панель (нижче, `pp-err`) казала правду, а
     полотно поруч брехало. Від цього рятує гейт `!pagesError` у `flowNodesForGrid`,
     а тут лишається звужений скіп — саме ТОЙ шматок, що без дерева сторінок
     справді безглуздий.

     ⚠️ Сам факт, що `/api/shots` і `/api/flow` тут виконуються БЕЗУМОВНО, живим
     тестом окремо НЕ доведений: мутація «повернути ранній `return`» лишає
     живий прогін зеленим — поки `pagesError` стоїть, `flowNodesForGrid`
     однаково ховає різницю (скарги не малюються в обох версіях), а щойно збій минає,
     `pagesError` уже `null`, і стара, і нова гілка виконують один і той самий
     код. Спостережного вікна для мутації просто нема. Цінність рядка — не в
     тому, що ЦЕЙ живий тест його ловить, а в тому, що `shotManifest`/`flowRaw`
     лишаються синхронними з `picked`, а не з тим, чи впав СУСІДНІЙ запит.
     Сказано вголос, щоб не рахувати доведеним те, що не перевірено. */
  if (!pagesError) {
    const flatAll = flattenPages(panelPages);
    const open = flatAll.filter((f) => f.kind !== 'folder');
    /* Розкриваємо гілку обраної сторінки ТУТ, а не в renderPanel: у рендері це
       означало б «розкривати на кожному перемальовуванні», і каретка переставала
       працювати, поки стоїш на дочірній сторінці — згорнув, а наступний рендер
       негайно розгорнув назад. Каретка виглядала зламаною. */
    if (pickedPage) revealPage(pickedPage);
    if (!open.some((f) => f.page.id === pickedPage)) {
      pickedPage = open.length ? open[0].page.id : null;
      /* Сторінку підмінили — стан старої до нової не липне. Це ДРУГИЙ замок, і він
         не декоративний: `#task-sel` і видалення ітерації скидають `picked`, а
         `pickedPage` лишають — тобто стан із чужої задачі доїхав би сюди, і рядок
         вище був би єдиним, хто це помітив. Живим тестом НЕ покритий (мутація
         лишає весь живий прогін зеленим): фікстура має одну задачу, а другий шлях
         вимагає видалити ітерацію, тобто зруйнувати спільну фікстуру для всіх
         наступних перевірок. Сказано вголос, щоб не рахувати його доведеним.

         `pagesError` вище — ТОЙ САМИЙ клас ризику з ІНШИМ тригером: поки він
         триває, цей блок узагалі не виконується, і `pickedPage`/`pickedState`
         лишаються тими, що були ДО збою. Відкриттю сторінки це не шкодить —
         серверний `_pick_page` (у `/commented`) сам шукає `pickedPage` в межах
         поточних `task+it` і падає на першу відкривану, якщо такої нема. Вузький
         залишковий ризик той самий: якщо сервер підставить ІНШУ сторінку, ніж
         та, на яку вказував застарілий `pickedPage`, `pickedState` (стан вузла
         флоу в URL кадру) може лишитись від старої сторінки поверх нової. Не
         лікуємо тут так само — лише називаємо вголос. */
      pickedState = null;
    }
  }
  // Манифест знімків — джерело розмірів кадру, тому канвасу не треба міряти iframe
  try {
    shotManifest = await api(`/api/shots?it=${encodeURIComponent(picked)}`);
  } catch (e) {
    /* Ковтати не можна: порожній манифест виглядає ТОЧНО як «кадрів ще немає», і
       кнопка бадьоро каже «Зняти кадри» там, де насправді не читається файл.
       serve.py спеціально НЕ ковтає PermissionError, щоб биті права були гучними —
       не гасимо цю гучність тут. */
    shotManifest = { shots: {}, checkedAt: null, error: e.message };
  }
  /* Той самий рядок думки, що й з манифестом кадрів вище: `GET /api/flow` ніколи
     не 404-ить — немає файла означає `{flow: null}`, а побитий файл лишається
     ЧУТНИМ через `error`, не мовчазним `null`.

     Причина йде в ПОЛЕ, а не в тост (`paintFlowProblems` показує її на полотні):
     тост живе 3.2 секунди, а після нього «файла немає», «файл є, але вузли не
     вцілили» і «файл нечитний» виглядають однаково — при тому, що перший стан
     нормальний, другий править автор графа, а третій — диск. */
  try {
    const r = await api(`/api/flow?it=${encodeURIComponent(picked)}`);
    flowRaw = r.flow;
    flowRev = typeof r.rev === 'string' ? r.rev : '';
    flowError = r.error || null;
  } catch (e) {
    // Сюди доходить лише збій самого запиту (сервер упав, 500): тіло з `error`
    // приходить статусом 200 і лежить у гілці вище.
    flowRaw = null;
    flowRev = '';
    flowError = t('errFlowLoadFailed', e.message);
  }
  /* flow-2b: Т-Б16 — журнал правок. Читання, що збіглось із операцією контролера (`editsGen` зрушив), нічого не затирає:
     контролер уже віддав свіжіший знімок. Помилка (нечитний файл, збій запиту) — у `editsError`, а не порожній список. */
  const gen0 = editsGen;
  let er = { edits: [], rev: '', error: null };
  if (picked) {
    try {
      const r = await api(`/api/flow-edits?it=${encodeURIComponent(picked)}`);
      er = { edits: Array.isArray(r.edits) ? r.edits : [], rev: typeof r.rev === 'string' ? r.rev : '', error: r.error ? String(r.error) : (Array.isArray(r.edits) ? null : 'unreadable') };
    } catch (e) { er = { edits: [], rev: '', error: e.message || 'error' }; }
  }
  if (gen0 === editsGen) { editsRaw = er.edits; editsRev = er.rev; editsError = er.error; }
}

/**
 * Перезважити штампи кадрів обраної ітерації перед показом «Огляду».
 *
 * `stale` у манифесті — слепок ОСТАННЬОГО прогону зʼємки, а не стан «зараз»:
 * `GET /api/shots` лише читає файл, а рахувати штампи в serve.py заборонено
 * (єдина реалізація хешу — `bin/shots-stamp.mjs`). Без цього виклику канвас
 * показує застарілий кадр БЕЗ бейджа, а лічильник «Перезняти» бреше нулем.
 * Виміряно: 0.11с на 8 сторінках — чекати дешево. Саме ЧЕКАТИ, а не малювати
 * наперед: пізній ре-рендер скинув би `userMoved` і відібрав з рук почату панораму.
 *
 * Функція окрема, бо шляхів у «Огляд» ДВА: кнопка смуги і зміна ітерації в
 * дропдауні панелі (вона в «Огляді» видима). Ревʼю показало: коли перевірка
 * висіла тільки на кнопці, перемикання ітерації на холсті обходило її цілком —
 * застарілий кадр без бейджа й лічильник у нулі.
 */
async function freshen(it = picked) {   // 0.40: `goTo` передає ЦІЛЬОВУ ітерацію, не чіпаючи `picked` до останнього await
  if (!it) return;   // без ітерації serve.py дає NAME_RE.match(None) → 500 у лог
  // Ітерацію фіксуємо ДО await: дизайнер може перемкнутись, поки триває перевірка,
  // і тоді відповідь стосувалася б не тієї ітерації, під якою ми її запишемо.
  /* `vp` — ширина, СВІЖІСТЬ якої рахуємо, і фіксуємо її тут, поруч з ітерацією й
     з тієї ж причини: перемикання ширини під час перевірки інакше дало б перелік
     застарілого про один набір кадрів під ключем іншого. На штампи в манифесті
     вона не впливає (їх сервер рахує по ВСІХ ширинах — інакше зʼємка мобайла
     стерла б метадані десктопних кадрів); звужується лише `stale`, тобто число
     на кнопці й цілі зʼємки. */
  const res = await post('/api/shoot', { it, check: true, vp: canvasW })
    .catch((e) => ({ ok: false, error: e.message }));
  if (!res || res.ok === false) {
    // stderr теж: коли дитина падає ДО звіту (класика — не встановлений chromium),
    // причина приходить саме там, а `error` порожній.
    toast(res?.error || res?.stderr || t('toastFreshnessCheckFailed'));
    /* Стару відповідь тримати не можна: вона про стан ДО правок, і кнопка
       показувала б число, якого ніхто не перевіряв. Краще без числа. */
    if (lastCheck && lastCheck.it === it) lastCheck = null;
    return;
  }
  /* Запамʼятовуємо ПЕРЕЛІК КЛЮЧІВ, а не рахуємо своєю формулою: серверний `wanted`
     бере і кадри стану (`сторінка~хеш`), яких у переліку сторінок панелі немає
     ніколи. Тоді число на кнопці дорівнює тому, що зробить натискання, ЗА
     ВИЗНАЧЕННЯМ, а не за формулою-двійником, яка розійшлася з серверною, щойно
     зʼявився другий вид цілі зʼємки. `problems` звідси теж не викидаємо — вони
     єдиний слід описки в `flow.json` для того, хто дивиться на сітку. */
  const report = res.report || {};
  lastCheck = { it,
                stale: Array.isArray(report.stale) ? report.stale : [],
                problems: Array.isArray(report.problems) ? report.problems : [],
                /* `report.nodes` — рахунок ВСІХ кадрів цієї ширини (`runCheck`,
                   `bin/shoot.mjs`), не лише застарілих. Панель шарів (Task 4)
                   бере звідси «M» у «N з M застаріли»/«N кадрів, усі свіжі» —
                   те саме джерело правди, що й `stale` рядком вище, а не друга
                   формула по сторінках, яка вже раз розійшлася (див. коментар
                   над цим блоком). `num()` — той самий захист від сирого
                   значення з чужого процесу, що вгорі файла. */
                total: num(report.nodes) };
  /* Перелік застарілих змінився — значить макет правили, і попередня відмова
     від автозʼємки стосувалась іншої роботи. Блок знімаємо. */
  const sig = lastCheck.stale.slice().sort().join('|');
  if (autoShootSig.get(it) !== sig) { autoShootOff.delete(it); autoShootSig.set(it, sig); }
}

/** Відповідь перевірки свіжості, якщо вона про ОБРАНУ зараз ітерацію. */
const checkOf = () => (lastCheck && lastCheck.it === picked ? lastCheck : null);

async function api(path, opts) {
  const res = await fetch(path, opts);
  if (!res.ok) {
    /* Відмови дерева приходять JSON-ом `{ok:false, error, code}` (serve
       `_tree_error`): код — щоб показати причину мовою глядача, статус — щоб
       відрізнити «дерево змінилось» (409) від «так не можна» (400). */
    const txt = await res.text();
    let msg = txt;
    let code;
    try { const j = JSON.parse(txt); if (j && typeof j.error === 'string') { msg = j.error; code = j.code; } }
    catch (e) { /* не JSON — лишаємо сирий текст, як було */ }
    /* `statusText` і початок тіла — для відмов, у яких причина НЕ в `code`: `send_error(400, …)` кладе
       текст у рядок статусу й у розмітку, а `message` ріже розмітку по 200 знаків ДО причини
       (`publishErr`, `spaces-model.js`, розрізняє так «жодної ітерації не позначено» і `bad payload`). */
    throw Object.assign(new Error(msg.slice(0, 200) || String(res.status)),
      { status: res.status, code, statusText: res.statusText, body: txt.slice(0, 1000) });
  }
  /* ТИП ВІДПОВІДІ — ДО розбору. Без цього рядка чужий процес на нашому порту
     (у власника двічі: `python -m http.server`, IPv6-сокет виграє в
     `localhost`) віддає 404-HTML із кодом 200, `res.json()` падає на розборі,
     і причина складається так, ніби не читаються НАШІ файли. Ключ їде на
     помилці властивістю: смуга помилки називає причину точно, а не типовим
     «tasks.json не читається». */
  const key = apiProblem({ ok: res.ok, status: res.status,
                           contentType: res.headers.get('content-type') });
  if (key) throw Object.assign(new Error(t(key)), { key });
  return res.json();
}
const post = (path, body) => api(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

/**
 * Запит діалогу просторів і «Нової задачі» — зі СТЕЛЕЮ часу (`FORM_POST_TIMEOUT_MS`). Поки форма
 * чекає відповіді, вона «зайнята»: Esc і «Скасувати» не діють, а підкладка накриває весь канвас.
 * Без стелі завислий сервер лишив би людину під нею назавжди. Минув строк — запит обривається
 * (`AbortController`: і очікування відповіді, і читання тіла) й падає з `code: 'timeout'`;
 * `spaceErrKey`/`taskErrKey` дають йому текст `formTimeout`, форма знову вільна й закривається.
 * Сервер за цей час міг устигнути виконати запит — текст про це й каже.
 */
function formApi(path, opts = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FORM_POST_TIMEOUT_MS);
  return api(path, { ...opts, signal: ctl.signal })
    .catch((e) => { throw e?.name === 'AbortError' ? Object.assign(new Error('timeout'), { code: 'timeout' }) : e; })
    .finally(() => clearTimeout(timer));
}
const postForm = (path, body) => formApi(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

/**
 * `POST` запиту, що ВИКОНУЄ `check` модуля `entry` (`module-check`, `module-enable|settings`), зі стелею `checkPostTimeoutMs(entry)`:
 * модуль із довгою перевіркою (`check_timeout_s` у записі `/api/modules`; `vercel-publish` у режимі `cli` — 130 с) інакше
 * отримав би обрив за `FORM_POST_TIMEOUT_MS` (20 с) раніше за вердикт. Модуль без `check_timeout_s` — та сама стеля, що в
 * `postForm`. Окрема функція, як `trustPost`/`taskPost`: тіло `formApi` дослівно стережуть тести. Обрив — `code: 'timeout'`.
 */
function checkPost(path, body, entry) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), checkPostTimeoutMs(entry));
  return api(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctl.signal,
  })
    .catch((e) => { throw e?.name === 'AbortError' ? Object.assign(new Error('timeout'), { code: 'timeout' }) : e; })
    .finally(() => clearTimeout(timer));
}

/**
 * `POST /api/task-new` зі стелею `TASK_VCS_POST_TIMEOUT_MS` (400 с) — для запиту, що справді клонує (`taskCreateClones`: `vcs` у тілі
 * чи простір з інтеграціями й роллю `vcs`):
 * перший клон репозиторію триває хвилини (модуль чекає до 180 с), а `formApi` (20 с) обірвав би запит посеред клону. Решті запитів
 * (порожнє поле, простір без синку, майстер) така стеля не потрібна: завислий сервер тримав би форму 400 с. Окрема функція, як
 * `trustPost`: тіло `formApi` дослівно стережуть тести. Обрив — `code: 'timeout'`, як у `formApi` (`taskErrKey` → `formTimeout`: сервер міг устигнути).
 */
function taskPost(body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TASK_VCS_POST_TIMEOUT_MS);
  return api('/api/task-new', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctl.signal,
  })
    .catch((e) => { throw e?.name === 'AbortError' ? Object.assign(new Error('timeout'), { code: 'timeout' }) : e; })
    .finally(() => clearTimeout(timer));
}

/**
 * Довгий запит створення задачі (запит, що справді клонує: перший клон триває хвилини, а Esc і «Скасувати» на час запиту не діють):
 * підпис головної кнопки «Створюю…» і рядок-статус під полями — інакше форма стоїть нерухомо, без жодної ознаки життя. Рядок —
 * `role="status"`, додається в форму лише тут (розмітка форми не змінюється — ні ЛІГА, ні простору без клону); текст ставиться з
 * затримкою, бо щойно вставлену живу область читач не озвучує, а зміну тексту в ній — так. Запит НЕ обривається: сервер
 * однаково докловне й створить задачу, обрив дав би «помилку» при наявній задачі. Повертає `stop(restoreLabel)`: після відмови
 * підпис кнопки вертається (форма знову вільна), після успіху лишається — діалог закриється, а до того форма ще вимкнена.
 */
function showCreateWait(form) {
  const ok = form?.querySelector('button[data-a="ok"]');
  const label = ok?.textContent;
  if (ok) ok.textContent = t('wzCreating');
  const note = document.createElement('p');
  note.className = 'cv-form-note';
  note.setAttribute('role', 'status');
  const slot = form?.querySelector('[data-form-error]');
  if (slot) slot.before(note); else form?.append(note);
  const timer = setTimeout(() => { note.textContent = t('taskCreateWait'); }, 150);
  return (restoreLabel) => {
    clearTimeout(timer);
    note.remove();
    if (restoreLabel && ok && label != null) ok.textContent = label;
  };
}

// ненав'язливе повідомлення (нема змін / надіслано тощо). `action` ({label, run}) — кнопка «Повернути» й подібні: тост тоді
// клікабельний, живе довше (`ms`, типово 8 с) і має кнопку `[data-act="undo"]` у порядку табуляції (фокус сам НЕ переходить).
function toast(msg, { action = null, ms } = {}) {
  let t = document.getElementById('cv-toast');
  if (!t) {
    t = document.createElement('div'); t.id = 'cv-toast'; t.className = 'cv-toast';
    /* Читачі екрана озвучують зміну тексту, а не саму появу вузла: тост — «статус», не alert. */
    t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
    document.body.appendChild(t);
  }
  clearTimeout(toast._t);
  const hide = () => t.classList.remove('show');
  if (action) {
    const span = document.createElement('span');
    span.className = 'msg'; span.textContent = msg;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.act = 'undo'; b.textContent = action.label;
    let done = false;
    b.addEventListener('click', () => {
      if (done) return;
      done = true; clearTimeout(toast._t); hide();
      action.run();
    });
    t.replaceChildren(span, b);
    t.classList.add('has-act');
  } else {
    t.classList.remove('has-act');
    t.textContent = msg;
  }
  t.classList.add('show');
  toast._t = setTimeout(hide, ms ?? (action ? 8000 : 3200));
}

/**
 * Стійка плашка з дією (батч 1.47). Одна на `id`: повторний виклик замінює текст.
 * `actions` — [{act, label, run}]; кнопка «Закрити» додається завжди, `onDismiss` —
 * що ще зробити при закритті. `data-h2d-ignore` — щоб «В Figma» не забрав плашку.
 * `lines` — додаткові рядки під основним (попередження модуля публікації): це ДАНІ, тож лише
 * `textContent`, ніколи розмітка. Без них розмітка плашки та сама, що була (один `span`).
 */
function notice(id, text, actions = [], onDismiss = null, lines = []) {
  let el = document.querySelector(`.cv-notice[data-notice="${id}"]`);
  if (!el) {
    el = document.createElement('div');
    el.className = 'cv-notice';
    el.dataset.notice = id;
    el.setAttribute('data-h2d-ignore', 'true');
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.replaceChildren();
  const span = document.createElement('span');
  span.textContent = text;
  if (lines.length) {
    const body = document.createElement('div');
    body.className = 'cv-notice-body';
    body.appendChild(span);
    for (const line of lines) {
      const sub = document.createElement('span');
      sub.className = 'cv-notice-sub';
      sub.textContent = line;
      body.appendChild(sub);
    }
    el.appendChild(body);
  } else {
    el.appendChild(span);
  }
  const dismiss = { act: 'dismiss', label: t('noticeDismiss'), run: () => { dropNotice(id); onDismiss?.(); } };
  for (const a of [...actions, dismiss]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.act = a.act;
    b.textContent = a.label;
    b.addEventListener('click', a.run);
    el.appendChild(b);
  }
}
function dropNotice(id) {
  document.querySelector(`.cv-notice[data-notice="${id}"]`)?.remove();
}

/* ===== Смуга (Task 3 Плану B): адаптер стану й легка перемальовка ===== */

/** Номер ітерації з id (`it4` → `4`) — той самий рядок думки, що раніше жив
 *  локальним `itNum` у `render()`, тепер потрібен ще й `barState()`. */
const itNum = (id) => String(id).replace(/^it/, '');
/** Примітка ітерації без префікса «Іт.N · » з `label_text` сервера (номер малює клієнт мовою глядача). */
const itNoteOf = (x) => (x.label_text || '').replace(new RegExp(`^Іт\\.${itNum(x.id)}\\s*(?:·\\s*)?`), '');

/**
 * Адаптер стану модуля в те, що чекає `barModel()`. Чиста функція: жодного
 * DOM, жодного fetch — лише читає змінні модуля й останній УСПІШНО
 * завантажений `curTask`/`curTaskList` (не локальні `task`/`taskList`
 * `render()`, бо цю функцію кличе і легкий `paintBar()` — відкриття
 * дропдауна не сміє чекати на мережу чи перезавантажувати iframe, як
 * пояснено над `setViewport` вище). Null-безпечна на `curTask === null`:
 * саме такий стан у `render()` до першого вдалого фетчу і при фатальному
 * `tasksErr` (жодного попереднього успіху не було).
 */
/** Відносний час локальної публікації для підпису («5 хв тому»); час невідомий (`null`) — порожньо. */
function pubWhenText(at) {
  if (typeof at !== 'number') return '';
  const r = relTime(at, Date.now());
  return t(r.key, r.n);
}

/* Стан оновлення інструмента (0.23.0): останній `GET /api/update` (`null` — ще не питали або сервер не відповів; тоді пігулки нема).
   Оголошено ДО `barState()`, що його читає: перше перемалювання смуги йде раніше за перший опит. */
let updateInfo = null;
/* Смугу вже намалював хтось, крім опиту оновлень (`render()`, «Задачі», дропдаун). До того опит лише запамʼятовує `updateInfo` —
   перший `paintBar()` іде від старту й підхопить його сам. ⛔ Інакше опит, що відповів раніше за задачу, малював смугу з НЕДОЗАВАНТАЖЕНИМ
   станом (дропдаун «Опублікувати» без пароля превʼю), і людина встигала його відкрити. */
let barSeeded = false;

function barState() {
  const its = (curTask && curTask.iterations) || [];
  /* Куди веде превʼю цієї задачі (ЛІГА-URL чи локальна адреса канваса) — одне рішення для смуги
     (`pubLocal`/`pubWhen`) і для дій «Відкрити»/«Скопіювати» (`BAR_ACTIONS`). */
  const pubTarget = previewTarget(curTask, spaceNow());
  const pickedIt = its.find((it) => it.id === picked) || null;
  const canvas = mode === 'canvas';
  /* Шаблони: у «Макеті» — повний список і активний за збігом W × H, у «Огляді»/«Флоу» — ті самі шаблони лише шириною
     (`canvasTemplates`, ширина полотна `canvasW`, а не рамки `vpWidth`): плутати їх — та сама помилка, що вже була на ключі світу. */
  const tplList = canvas ? canvasTemplates(templates()) : templates();
  const sizeW = canvas ? canvasW : vpWidth;
  const tplOn = (canvas ? activeCanvasId(tplList, canvasW) : activeTemplateId(tplList, vpWidth, vpHeight)) || '';
  const tplCur = tplList.find((f) => f.id === tplOn) || null;
  const pickedPg = pickedPage
    ? (flattenPages(panelPages).find((f) => f.page.id === pickedPage)?.page ?? null)
    : null;
  /* GitLab: модель називає лише чотири стани (`sync`/`ahead`/`behind`/`off`),
     а `glCache.error` — пʼятий, рідкісний (git-команда впала, а не «не
     налаштовано»). Мапити його на «off» було б брехнею — репозиторій Є
     підключений, просто зараз не відповідає. Нетипове значення `'error'`
     `GL_DOT`/`glItems` у `shell-bar.js` читають як звичайний «підключений»
     стан (дропдаун з push/pull/історією; крапка сіріє через захисний
     `|| "off"` у `zoneGl`), а `glpush` у `BAR_ACTIONS` нижче першим ділом
     дивиться в кеш і каже РЕАЛЬНУ причину замість повторювати мережевий
     виклик, приречений на ту саму помилку. */
  const gl = !glCache || !glCache.configured ? 'off'
    : glCache.busy ? 'busy'
      : glCache.error ? 'error'
        : glCache.behind > 0 ? 'behind'
          : (glCache.unpushed > 0 || glCache.dirty) ? 'ahead'
            : 'sync';
  return {
    mode: mode3(),
    nav: { back: nav.canBack(), fwd: nav.canFwd() },
    tpls: tplList, tplOn, tplEdit: canvas ? null : tplEdit,
    tplIcon: frameDevice(sizeW),
    tplTip: labelText({ name: tplCur ? tplCur.name : '', w: sizeW, h: canvas ? null : vpHeight, auto: t('vpAuto'), widthOnly: canvas }),
    // Крошка — ІДЕНТИФІКАТОР, не довгий заголовок (спека прототипу): jira,
    // коли є, інакше id задачі.
    taskId: curTask ? (curTask.jira || curTask.id || '') : '',
    taskTitle: curTask ? cleanTitle(curTask) : '',
    hasIteration: !!pickedIt,
    iterLabel: pickedIt ? t('iterTag', itNum(pickedIt.id)) : '',
    /* `label_text` із сервера вже несе повний підпис («Іт.3 · Категорія») —
       рахувати його ще раз тут значило б тримати ОДНЕ правило (яке з note
       лишити, який префікс зрізати) у двох мовах одразу, а докстрінг
       `iteration_label()` у `serve.py` прямо попереджає: це гарантовано
       розійдеться. Тому просто знімаємо вже відомий префікс `Іт.N`.
       ⛔ Обидва регеспи нижче лишаються КИРИЛИЦЕЮ і НЕ їдуть у словник:
       вони розбирають те, що написав `iteration_label()` у `serve.py`,
       а він пише українською незалежно від мови інтерфейсу. Замінити тут
       `Іт\.` на `t('iterTag', …)` значить у English-режимі шукати «It.3»
       у рядку «Іт.3 · Правки» — і лишити примітку з префіксом усередині. */
    iterNote: pickedIt
      ? (pickedIt.label_text || '').replace(
        new RegExp(`^Іт\\.${itNum(pickedIt.id)}\\s*(?:·\\s*)?`), '')
      : '',
    iterPub: !!(pickedIt && pickedIt.published),
    /* Автор і «своя/чужа». Ключ машини їде з сервера (`my_key` у `/api/task`):
       git-конфіг браузеру невідомий. Запис БЕЗ `author_key` — свій: уся
       історія до появи підписів не сміє раптом стати чужою. */
    iterAuthor: pickedIt?.author || '',
    iterMine: iterMine(pickedIt),
    iterOrigin: pickedIt?.origin || null,
    iterOnGl: !!(glCache && glCache.gitlab_it === picked),
    /* Підпис репозиторію з відповіді статусу ('GitLab' у ЛІГА, 'GitHub'/'Git'/'GitLab' від модуля) — СИРИЙ: нормалізує його
       `vcsBrand(label, space)` у смузі й палітрі (білий список; статус без `label` — «GitLab» у ЛІГІ, «Git» деінде). */
    glLabel: glCache?.label || '',
    /* Статус без помилки й без придатного `web` (file://, Gitea, Bitbucket → `web: null`; не `http(s)`): пункт «Історія» не
       показується. У помилці й поки статус «зайнято» (web ще невідомий) — лишається, як було: клік у «зайнято» каже про
       зайнятість (`glhistory`). `glCache` без `configured` — «Налаштувати», історії там нема. */
    glNoWeb: !!(glCache?.configured && !glCache.error && !glCache.busy && !vcsWebUrl(glCache.web)),
    /* Перелік ітерацій — щоб дропдаун крошки МІГ перемкнути, а не лише
       створити й видалити. Доти єдиним місцем вибору був `<select>` панелі;
       коли панель переписали, вибір зник із інструмента зовсім, бо `picked`
       більше нізвідки не встановлювався на не-останню ітерацію. */
    iterId: picked,
    iterList: (curTask?.iterations || []).map((x) => ({
      id: x.id,
      label: t('iterTag', itNum(x.id)),
      note: itNoteOf(x),
      pub: !!x.published,
      onGl: !!(glCache && glCache.gitlab_it === x.id),
      author: x.author || '', mine: iterMine(x), origin: x.origin || null,
    })),
    /* Кошик (розділ «Видалені»): ті самі поля, що й рядок переліку, плюс слот і час. */
    iterTrash: (curTask?.iteration_trash || []).map((x) => ({
      trash: x.trash, label: t('iterTag', itNum(x.id)), note: itNoteOf(x),
      deletedAt: x.deleted_at || '', expiresAt: x.expires_at || '',
    })),
    iterGone,
    pagesError, flowRaw, flowError,
    right: inspectorApi()?.on ? 'inspector' : null,
    gl,
    /* Опублікована: у ЛІГА (`publish_url`) АБО локально модулем (`publish_local`) — `isPublished`
       (`spaces-model.js`). Куди веде превʼю й чи воно «локальне» — `previewTarget`. */
    published: isPublished(curTask),
    /* Застереження модуля «за адресою» (Vercel): рівно те, що віддав сервер (`/api/task`: `publish_gate` — чи
       ОПУБЛІКОВАНЕ превʼю з паролем, `publish_gate_stale` — пароль з того часу змінили). Для ЛІГА й модуля «у теку»
       полів нема — `undefined` доходить до моделі як є (нема поля — нема тривоги), а вона сама ЛІГА їх не читає. */
    pubGate: curTask?.publish_gate,
    pubGateStale: curTask?.publish_gate_stale === true,
    pubLocal: pubTarget?.kind === 'local',
    /* Відносний час («5 хв тому»), а не сирий ISO UTC з `publish_local.published_at`: той самий
       `relTime`, що в екрана «Задачі». Невідомий час — порожньо, підпис тоді просто «локально». */
    pubWhen: pubTarget?.kind === 'local' ? pubWhenText(pubTarget.at) : '',
    /* «Превью застаріло відносно ітерацій» — сигнал, якого жодна наявна
       точка API не рахує (треба порівнювати час публікації з часом останньої
       зміни кожної ітерації/сторінки, а такого поля ніде нема). Вигадувати
       наближення небезпечніше за його відсутність: хибне «застаріло» жене
       публікувати те, що публікувати не треба, хибне «свіже» — навпаки.
       Тому `false` завжди, як і в старій смузі (там цього сигналу не було
       взагалі) — іконка публікації просто ніколи не показує ⚠. */
    pubStale: false,
    /* Пароль превʼю, свій/типовий і чи ЗІБРАНЕ превʼю вже з ним на кожній сторінці
       (`preview_gate` рахує сервер — reseal міняв би лише обгортку, а сторінки лишались
       старими) — через `pwView` (`spaces-model.js`): стале/без-гейта лише для ОПУБЛІКОВАНОЇ
       в ЛІГА задачі (`publish/`, зібраний без деплою, нікому не роздано, і «превʼю зі старим
       паролем» там була б тривогою ні про що); а в просторі, де публікує МОДУЛЬ, пароль у
       відповіді сервера — ЛІГА-шний, і ні він, ні попередження про нього не показуються.
       «Сторінки БЕЗ гейта» (зібрані до фікса TD-37) — інша причина, інший підпис; посилання
       при цьому працює, тож його не вимикаємо. */
    ...pwView(curTask, spaceNow()),
    /* Секрети простору не читаються: пароль невідомий — замість пароля показуємо помилку (`pwUnreadable`, `spaces-model.js`). */
    pwError: pwUnreadable(curTask, spaceNow()),
    teams: teamsMute,
    pagePub: !pickedPg || visibleIds(panelPages).has(pickedPg.id),
    figmaBusy,
    frameRaw,
    tasksErr,
    tasksErrKey,
    flowExport: flowExportOk(),   // flow-2c: П Т-В12
    openDd, iterUi,
    /* Дії модулів у дропдауні ітерації (ціль — відкрита задача й ітерація `picked`). */
    modActs: actionItems(modExtNow(), 'iteration'),
    /* Дропдаун крошки задачі (фаза И, Р2): дії модулів над задачею й адреса превʼю (та сама ціль, що в «Опублікувати»). Лише
       ПРОСТА адреса: пароль превʼю в розмітку не йде, «Відкрити превʼю» бере повне посилання в `openpreview` у момент кліку. */
    taskActs: actionItems(modExtNow(), 'task'),
    taskPreview: pubTarget?.url || '',
    homeOpen,
    /* Сторінка оверлею (`tasks`/`conn`/`wiz`) — для крихти смуги й пункту ⌘K; поза оверлеєм — `null`. */
    homePage: homeOpen ? homePage : null,
    /* Простір для фішки й дропдауна (див. «Простори» вгорі файла). Без `space`
       фішки в смузі нема зовсім: шар вимкнено або просторів ще нема. */
    space: spaceNow(),
    spaces: spacesResp && !spacesResp.off ? spacesResp.spaces : [],
    /* Оновлення інструмента: пігулка в рядку вкладок і дії ⌘K (`pillModel`). */
    update: updateInfo,
  };
}

/* Вкладки відкритих задач (0.25.0): клієнтський стан цього вікна (`tabs-model.js`, його шапка). */
let tabs = (() => { try { return readTabs(localStorage.getItem(TABS_KEY)); } catch (e) { return []; } })();
/* Опит нових на вкладках — лише при ЗМІНІ складу вкладок (а не на кожен `render`, що кличе `saveTabs`): інакше 25–60 запитів/хв
   у командну базу (її квоту вже вибирали). Стан опиту оголошено тут, нагорі, щоб жоден шлях `saveTabs` не вскочив у TDZ. */
let newsBusy = false;
let newsAgain = false;
let newsSetKey = null;
let newsLastAt = 0;
let newsCtxKey = null;
/* Примусові опити (зміна складу вкладок / активної задачі) зливаємо в ОДИН: швидке перемикання між вкладками
   не мусить слати по запиту на кожну з них при кожному кроці. Хвостовий debounce; поріг 30 с для не-force лишається. */
const NEWS_SOON_MS = 1500;
let newsSoonTimer = null;
function pollTabNewsSoon() {
  clearTimeout(newsSoonTimer);
  newsSoonTimer = setTimeout(() => { newsSoonTimer = null; pollTabNews(true); }, NEWS_SOON_MS);
}
function saveTabs() {
  try { localStorage.setItem(TABS_KEY, writeTabs(tabs)); } catch (e) {}
  const k = tabs.map((x) => `${x.space ?? ''}/${x.id}`).sort().join('|');
  if (k !== newsSetKey) { newsSetKey = k; pollTabNewsSoon(); }
}
/** `{tasks, spaces}` з `/api/claude-statuses` або `null` (стан агента на вкладках; читати через `claudeOf`). */
let claudeAll = null;
/** Нові командні на ІНШИХ вкладках: `{id задачі: n}` (опит `pollTabNews`, поправка 17 плану Б2). */
let tabNews = {};
const tabsEl = document.getElementById('tabs');
const hudEl = document.getElementById('hud');
const islandEl = hudEl.querySelector('.island');
/* Початок сесії: від нього рахується `intro` марки (спека 8.1). Острівець будуємо РАЗ, у спокої; далі — лише `updateIsland`
   (`paintIslandAgent`). Стан тут не читаємо: змінні нижче ще в TDZ. */
const islandBoot = performance.now();
const islandEnv = browserEnv();
mountIsland(islandEl, islandAgentModel({ state: 'idle', t, intro: true }));
const islTools = document.getElementById('isl-tools');
/* Картки запитів агента над острівцем (B2b, Task 3): вузол стоїть у `.island`, але ПОЗА `.ds-island` (її `clip-path` під час `setIslandTop` обрізав би нащадків); його несе `remountIfLangChanged`. */
const islCards = document.createElement('div');
islCards.id = 'isl-cards'; islCards.className = 'isl-cards';
/* Жива область для читача екрана: створена РАЗ, порожня, лишається в DOM (не `display:none`); промовляє лише НОВІ запити (за ключем), наявними рядками словника. Сама група карток не `aria-live`: її вміст перемальовується. Після острівця в DOM: Tab від пілюлі йде інструментами, потім картками. */
const islCardsLive = document.createElement('div');
islCardsLive.id = 'isl-cards-live'; islCardsLive.className = 'ds-island__live'; islCardsLive.setAttribute('role', 'status');
islandEl.append(islCardsLive);
let islCardsSeenChat = null, islCardsHtml = '', islCardsOn = false, islCardsGuardUntil = 0, islCardsIds = [], islCardsAt = new Map(), islCardsPrints = new Map(), islCardsScope = '', islCardsSaid = new Set();
watchIsland(islandEl, { cards: islCards, onShift: () => { islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS); } });   // B2b, Task 5: `data-narrow`, `--island-lift`, `--island-top-h` — за справжніми розмірами острівця й карток
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
const cmtMenu = createCmtMenu({ doc: document, mount: (el) => islTools.after(el),
  onPick: ({ kind, value }) => { if (kind === 'mode') BAR_ACTIONS.cmtmode(value); else if (kind === 'freeze') BAR_ACTIONS.cmtfreeze(); else if (kind === 'team') { BAR_ACTIONS.comments(); if (aimShown().aim) aimOff(); } } });   // список — для читання: приціл, що був, знімається (C чи клік по «Коментарі» озброює знову)
/** Скільки px знизу перекриває острівець над прямокутником `r` (рамка чи полотно) — для `host.bottomInset` коментатора. */
function islandInsetOver(r) {
  const isl = islandEl.getBoundingClientRect();
  const cards = islCards.childElementCount > 0 ? islCards.getBoundingClientRect() : null;   // B2b: картки запитів над острівцем теж перекривають макет — форма коментаря стоїть над ними
  const top = cards && cards.height > 0 ? Math.min(isl.top, cards.top) : isl.top;
  return isl.height && r ? Math.max(0, Math.round(r.bottom - top + 8)) : 0;
}
/* Рамка питає це через `HOST_ARG.bottomInset` (`serve.py`; пару приколює `test_comments_role`). */
/* Рамка може бути стиснута `transform: scale` (шаблони кадру): відступ міряється в px оболонки, а коментатор рахує його в px
   свого документа — ділимо на масштаб (правило D-6 плану frame-templates). Масштаб читаємо з єдиного джерела — змінної стилю. */
const frameScaleNow = () => { const s = parseFloat(document.body.style.getPropertyValue('--cv-vps')); return s > 0 && s < 1 ? s : 1; };
window.__dcIslandInset = () => innerInset(islandInsetOver(frame.getBoundingClientRect()), frameScaleNow());
/* Вигляд і мова форми коментатора над макетом: рамка питає це через `HOST_ARG.theme` / `HOST_ARG.labels` (`serve.py`; пару
   приколює `test_comments_role`). Токени — з `<body>` оболонки (поточний колір простору), підписи — мовою оболонки. */
window.__dcCmtTheme = () => cmtTheme(getComputedStyle(document.body));
/* 0.42 (власник 04.12: «⌥ всюди»): ⌥-клік ставить пін у кожному виді — «Макет» (рамка питає через `HOST_ARG.gesture`, `serve.py`), «Огляд» і «Флоу»
   (`commentsHost().gesture`). Лише у виді на екрані задачі й лише коли клік по ньому нічий інший: інспектор, інструмент модуля, чистий перегляд,
   діалог і палітра його не віддають; у проході «Флоу» ⌥ не діє (спека). */
const cmtGestureOk = (view) => mode3() === view && !homeOpen && !cleanView && !inspectorApi()?.on && !modOpen && !shellModalOpen() && !walk && !pageAgent?.picking && !composerPick?.active;
window.__dcCmtGesture = () => cmtGestureOk('layout');
/* 0.42 (доводка): стартовий адресат ⌥-жесту й прицілу без явного адресата: панель «Коментарі» відкрита — команда, інакше агент (`aim-model.js`);
   рамка питає це через `HOST_ARG.startAudience` (`serve.py`; пару приколює `test_comments_role`). */
const cmtStartAud = (explicit) => startAudience({ explicit, noTeam: noTeamComments(), panelOpen: cmtOpen && !homeOpen });
window.__dcCmtStartAud = () => cmtStartAud();
/* Підписи форми піна (0.42): плейсхолдер за адресатом у полі (`placeholderLocal` / `placeholderProject`) обирає сам коментатор; кнопка — за адресатом (`submitLocal` / `submitProject`), `submit` — запасний. */
window.__dcCmtLabels = () => cmtLabelsPins(t);
/**
 * Записати розмітку в контейнер, не гублячи фокус клавіатури: `innerHTML` знищує вузол, а з ним і фокус. Той самий рядок,
 * що й минулого разу, — нічого не пишемо взагалі (опит стану Claude та `paintBar` кличуть перемальовку часто); інакше
 * запамʼятовуємо `data-act`+`data-val` сфокусованої кнопки й вертаємо фокус на таку саму в новій розмітці.
 * Віддає `true`, коли DOM справді переписано.
 */
function writeKeepFocus(el, html, prev) {
  if (html === prev) return false;
  const a = document.activeElement;
  const had = a && a !== document.body && el.contains(a) && a.dataset && a.dataset.act
    ? { act: a.dataset.act, val: a.dataset.val } : null;
  el.innerHTML = html;
  if (had) {
    const same = [...el.querySelectorAll('[data-act]')].find((x) => x.dataset.act === had.act && x.dataset.val === had.val);
    if (same) same.focus({ preventScroll: true });
  }
  return true;
}
/** Ціль зміни задачі, що зараз летить (`BAR_ACTIONS.tab`), і остання ціль, яку клікнули за цей час. */
let tabSwitch = null;
let tabQueued = null;
let tabsHtmlLast = null;
let islHtmlLast = null;
let islandReady = false;
let islandAgentKey = '';
let islandPrevState = 'idle';
let islandSnap = null;   // знімок змінених сторінок на весь `done` (`doneSnapshot`)
let tabsActiveSeen = null;
/** Рядок вкладок: логотип, вкладки, «+», пігулка оновлення, шестерня. */
function paintTabs() {
  /* Активна вкладка числа не має (його показує острівець): перехід НА вкладку гасить число одразу. */
  if (currentTaskId && tabNews[currentTaskId]) { tabNews = { ...tabNews }; delete tabNews[currentTaskId]; }
  /* Зміна активної задачі чи простору міняє, які вкладки «інші»: один примусовий опит (не на кожен paintTabs). */
  const spNow = spaceNow()?.id ?? null;
  const ctx = `${spNow ?? ''}/${currentTaskId ?? ''}`;
  if (newsCtxKey !== null && ctx !== newsCtxKey) pollTabNewsSoon();
  newsCtxKey = ctx;
  /* Числа лише вкладок поточного простору: після перемикання простору числа старого не мусять висіти. */
  const newsHere = {};
  for (const x of tabs) if (tabNews[x.id] && (x.space ?? null) === spNow) newsHere[x.id] = tabNews[x.id];
  tabsEl.setAttribute('aria-label', t('tabsNav'));
  const html = tabsHTML(tabsModel({ tabs, activeId: currentTaskId, homeOpen, homePage, claude: claudeAll,
    update: pillModel(updateInfo), news: newsHere }));
  const list = tabsEl.querySelector('.tabs-list');
  const scrolled = list ? list.scrollLeft : 0;
  if (!writeKeepFocus(tabsEl, html, tabsHtmlLast)) return;
  tabsHtmlLast = html;
  const nl = tabsEl.querySelector('.tabs-list');
  /* Переписаний список скидає прокрутку: вертаємо, а до активної вкладки докручуємо лише коли вона щойно стала активною
     й опинилась поза видимою зоною (інакше ручна прокрутка людини вернулась би назад на кожен опит стану Claude). */
  if (nl) nl.scrollLeft = scrolled;
  const on = tabsEl.querySelector('[data-act="tab"][aria-current="page"]');
  const onId = on ? on.dataset.val : null;
  if (on && nl && onId !== tabsActiveSeen) {
    const r = on.getBoundingClientRect();
    const lr = nl.getBoundingClientRect();
    if (r.left < lr.left || r.right > lr.right) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  tabsActiveSeen = onId;
}
/** Інструменти острівця (інспектор лише в «Макеті», баг/ідея скрізь); сегмент Claude веде `paintIslandAgent`. */
function paintIsland() {
  if (cmtOpen && noTeamComments()) { setCommentsOpen(false); return; }   // flow-2c: Т-В21-fix (M-1) — простір без команди: C сховано, а відкрита панель лишилась би без натиснутої кнопки; `setCommentsOpen` сам перемальовує острівець
  islandEl.setAttribute('aria-label', t('islandNav'));
  const screen = homeOpen ? 'home' : 'task';
  const vmode = mode === 'canvas' ? 'overview' : 'layout';
  cmtTool = cmtToolWanted() ? readTool(cmtLayer()) : null;   // C4: режими й заморозка — поки коментарі відкриті АБО приціл ввімкнено
  const toolOpts = { screen, mode: vmode, flow: mode3() === 'flow', flowEdit: flowEditIsland(),
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: aimShown().aim, entry: CMT_ENTRY,
    commentTool: cmtTool,
    modTools: islandModTools(modExtNow(), { screen, mode: vmode }).map((x) => ({ ...x, on: modOpen?.key === x.key })) };
  const html = islandToolsHTML(toolOpts);
  const menuFocus = document.activeElement?.dataset?.act === 'cmtmenu' || !!cmtMenu.node()?.contains(document.activeElement);   // F-1: тригер меню існує лише поки приціл чи панель; фокус на ньому не мусить впасти на body
  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;
  if (menuFocus && !islTools.querySelector('[data-act="cmtmenu"]')) islTools.querySelector('[data-act="cmtaim"]')?.focus({ preventScroll: true });
  cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }));   // число відкритих командних — біля пункту «Коментарі команди» (модель меню зве його `teamCount`); постійний вузол меню: пункти на місці, тригер — той, що щойно записано
  cmtMenu.bind(islTools.querySelector('[data-act="cmtmenu"]'));
  islandReady = true;
  paintIslandAgent();
  if (walk) walkPaintBar();   // flow-2c: П Т-В11 — острівець міг змінити висоту без `resize`: панелька проходу стоїть над ним
}
/* ===== Капсула «Агент» в острівці (спека 8.1) ===== */
/* Хук Claude Code цього простору не підключено І свіжого серцебиття нема. Острівець такого стану більше не показує: без хука він
   показує те, що відбувається (спокій «Агент», «Чекає», «Редагує»), а не «Вимкнено»; справжній стан хука — у «Підключенні».
   Читання лишається до окремого прибирання. Читаємо раз на простір з `GET /api/agents-md` (той самий, що в розділі «AGENTS.md»),
   але не через `agentsSt`: той перемальовує сторінку «Підключення». */
const hookSt = { sid: null, state: null, agents: null, retrySid: null, retryAt: 0, ask: null };   // `ask` — перше читання, яке ще ніхто не випередив
/* Стан картки «Зовні» оголошено тут, поруч із `hookSt`: `paintIslandAgent` може спрацювати раніше за блок картки нижче, а `let` до свого рядка недоступний (TDZ). Сам блок — нижче, «Зовні»: картка. */
const outEl = document.createElement('div');
outEl.className = 'agc-own-slot';
let outHtml = '', outPrompt = null, outBusy = false, outShown = false, outFocusSel = null, outFocusWait = null, outMove = false, hookReread = 0;
const HOOK_RETRY_MS = 30000;   // збій читання хука — повтор не частіше, ніж раз на 30 с для того самого простору
const agentSetupMissing = () => hookSt.state === 'missing' && !claudeView?.state;
function ensureHookState() {
  const sid = spaceNow()?.id ?? null;
  if (!sid || hookSt.sid === sid) return;
  if (hookSt.retrySid === sid && Date.now() < hookSt.retryAt) return;
  hookSt.sid = sid; hookSt.state = null; hookSt.agents = null;
  const ask = hookSt.ask = {};
  api(`/api/agents-md?space=${encodeURIComponent(sid)}`).then((r) => {
    if (hookSt.sid !== sid) return;
    if (hookSt.ask === ask) {           // свіжіша відповідь (картку вже відкрили, натиснули «Підключити») лишається: пізня перша її не затирає
      hookSt.state = typeof r?.hook?.state === 'string' ? r.hook.state : null;
      hookSt.agents = Array.isArray(r?.agents) ? r.agents : null;   // 0.42: для пропозиції «Підключити агента до простору»
    }
    paintIslandAgent();
    offersTick();
  }, () => { if (hookSt.ask === ask) { hookSt.sid = null; hookSt.retrySid = sid; hookSt.retryAt = Date.now() + HOOK_RETRY_MS; } });   // збій — повтор після паузи
}
/** Свіжий стан хука з відповіді дії розділу «Підключення» (Підключити / Відключити): острівець не чекає наступного читання. */
function adoptHookState(sid, data) {
  hookSt.sid = sid;
  hookSt.state = data?.hook?.state ?? null;
  hookSt.agents = Array.isArray(data?.agents) ? data.agents : hookSt.agents;
  hookSt.ask = null;
  hookReread += 1;                    // відповідь дії (Підключити/Відключити) свіжіша за будь-яке читання, що ще летить: пізня відповідь його не перепише
  paintIslandAgent();
}
/** Стан острівця за таблицею 8.1 і перемальовка НА МІСЦІ (`setIslandAgent`); без змін моделі — нічого не чіпаємо. */
/** Картки запитів над острівцем: модель — чиста `islandCards`; вузол переписується лише коли розмітка змінилась (кнопка під курсором не перестворюється даремно). Повертає модель. */
function paintIslandCards() {
  const inside = !!agm && !homeOpen && agmAllowed() && agm.way() === 'inside';
  const scope = inside ? scopeOf({ task: currentTaskId, chat: agm.state.chatId }) : '';
  const scopeChanged = scope !== islCardsScope;   // F-5: форма й фокус старих карток в нові не переходять (id `r1` є в кожному чаті)
  if (scopeChanged) { islCardsScope = scope; islCardsIds = []; islCardsAt = new Map(); islCardsPrints = new Map(); islCardsSaid = new Set(); }   // інша задача чи чат: попередні картки зникають ОДРАЗУ (ключ області змінився), нові — як новачки
  const chatVisible = agentOpen && agm?.tab() === 'chat' && !agm.historyOpen();
  islCardsSeenChat = chatVisible;   // картки в чаті, коли чат на екрані (як `composerVisibleOf`): на інших вкладках панелі їх над острівцем видно
  const model = islandCards({ rows: inside ? openAsks(agm.state.chat) : [], chatVisible, allowed: inside, scope, prev: islCardsIds });
  const now = Date.now();
  const changed = changedIds(islCardsPrints, model.rows);   // F-4: той самий ключ, інший зміст (id знову `r1` після `reset`) — це нова картка
  islCardsGuardUntil = holdAfter({ prev: islCardsIds, ids: model.ids, at: now, until: islCardsGuardUntil, changed });   // будь-яка зміна набору — утримання для всіх карток
  islCardsAt = stampShown(islCardsAt, model.ids, now, changed);
  islCardsIds = model.ids;
  islCardsPrints = printsOf(model.rows);
  const html = cardsHTML(model, t('islCardsLabel'), agm?.state.chatId);
  if (html !== islCardsHtml) {
    islCardsHtml = html;
    const fk = scopeChanged ? null : cardFocusKey(document.activeElement, islCards);      // фокус на кнопці, полі чи радіо картки не має впасти на body; зі старої області — на пілюлю
    const focusLeft = scopeChanged && islCards.contains(document.activeElement);
    islCards.innerHTML = html;
    if (html && islCards.parentNode !== islandEl) islandEl.append(islCards);
    agmFillAnswers();
    if (fk) {
      const same = cardRefocus(islCards, fk);
      (same ?? islandEl.querySelector('[data-island="agent"][data-act="agent"]'))?.focus({ preventScroll: true });   // той самий елемент, інакше пілюля: ніколи не кнопка дії іншої картки (випадковий Enter відповів би на запит, якого людина не бачила)
      if (same && fk.custom && fk.start !== null) same.setSelectionRange?.(fk.start, fk.end);
    } else if (focusLeft) islandEl.querySelector('[data-island="agent"][data-act="agent"]')?.focus({ preventScroll: true });
  }
  islCardsOn = model.show;
  agmIslandSync();
  islCardsAnnounce(model);
  return model;
}
/** Розмова, чий запит стоїть карткою над острівцем і справді видимий; `null` — такої картки нема (чи вона схована). */
function agmIslandChat() {
  const chat = agm?.state.chatId;
  return chat && islCardsOn && islCardsScope === scopeOf({ task: currentTaskId, chat }) && islCards.getClientRects().length ? chat : null;
}
/** Картка над острівцем зʼявилась чи зникла — рядок про запит у панелі йде слідом. */
let agmIslandShown = null;
function agmIslandSync() {
  const chat = agmIslandChat();
  if (chat === agmIslandShown) return;
  agmIslandShown = chat;
  agmSchedule(['head', 'composer']);
}
new ResizeObserver(() => agmIslandSync()).observe(islCards);
/** Сказати читачу екрана: спершу область порожніє, текст стає через мить, тож ТОЙ САМИЙ рядок двічі поспіль теж промовляється (нова картка з тим самим словом після відповіді); застарілий таймер не пише. */
let islCardsLiveSeq = 0;
function islCardsSay(text) {
  const k = ++islCardsLiveSeq;
  if (islCardsLive.textContent) islCardsLive.textContent = '';
  if (text) setTimeout(() => { if (k === islCardsLiveSeq) islCardsLive.textContent = text; }, 60);
}
/** Нові запити — одним реченням наявними рядками словника (як тост про запит); старі не повторюються; без карток область очищається. */
function islCardsAnnounce(model) {
  const fresh = model.rows.filter((r) => !islCardsSaid.has(`${r.kind}:${r.request}`));
  islCardsSaid = new Set(model.ids);
  if (!model.show) { islCardsSay(''); return; }
  if (!fresh.length) return;
  if (fresh.length > 1) { islCardsSay(t('islCardsMany', fresh.length)); return; }   // F-6: картки однієї задачі; `agmAskMany` говорить про N задач
  const sp = spaceNow()?.id ?? '';
  const plan = askToastPlan(fresh.map((r) => ({ space: sp, task: currentTaskId, request: r.request, type: r.kind })), { titleOf: agmAskTitle, here: sp });
  islCardsSay(plan ? (plan.key === 'agmAskAway' ? t('islWordWaiting') : t(plan.key, plan.arg)) : '');
}
/* Клік по картці над острівцем: той самий `agmDispatch`, що й у чаті, але лише через `clickGuard` (та сама задача й чат, запит ще відкритий, дія — карткова, не «охорона» після попередньої відповіді). */
/* Рядок «Дайте відповідь на кожне питання» всередині картки зникає, щойно людина щось змінила в цій картці. */
for (const type of ['change', 'input']) islCards.addEventListener(type, (e) => { const err = e.target.closest?.('.agc-card')?.querySelector('.agc-turn--err'); if (err) { err.remove(); islandEl.__fit?.rebase?.(); } });
islCards.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-agm-act]');
  if (!el || !agm || !islCards.contains(el)) return;
  const list = el.closest('.isl-cards__list');
  const card = el.closest('.agc-card');
  const request = el.dataset.request;
  const kind = el.dataset.agmAct === 'perm' ? 'permission' : 'ask';
  const row = agm.state.chat.byId.get(`${kind}:${request}`);
  const g = clickGuard({ act: el.dataset.agmAct, request, onCard: list?.dataset.scope, now: scopeOf({ task: currentTaskId, chat: agm.state.chatId }),
    row, at: Date.now(), since: Number(el.dataset.since), shownAt: islCardsAt.get(`${kind}:${request}`), until: islCardsGuardUntil, shown: islCardsPrints.get(`${kind}:${request}`) ?? '' });
  if (!g.ok) return;
  const gate = answerGate({ act: el.dataset.agmAct, row, answers: readAnswers(card) });
  if (!gate.ok) {   // «Відповісти» без вибору: нічого не йде й утримання не починається; ті самі слова, що в панелі, всередині картки
    card.querySelector('.agc-turn--err')?.remove();
    card.insertAdjacentHTML('beforeend', errorLineHTML('answer-incomplete'));
    islandEl.__fit?.rebase?.();   // висота картки змінилась: нова база зсуву без утримання
    return;
  }
  islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS);   // утримання лише тут, коли запит справді йде
  agmDispatch(el);
});
function paintIslandAgent() {
  if (!islandReady) return;
  capSeenVisible = composerVisible();   // торець малюється з цією видимістю: далі `agmSyncCap` кличе повторне малювання лише коли вона змінилась без нього
  ensureHookState();
  const sum = agentSummary();
  const cards = paintIslandCards();
  const state0 = islandStateOf({ view: claudeView, flowAwaiting: sum.awaiting > 0, flowWorking: sum.markState === 'work', setupMissing: agentSetupMissing() });
  const waits = cards.show || !!agm?.asking?.();        // чекає будь-яка розмова задачі на екрані, не лише та, чиї картки над острівцем
  const islCards = agmIslandCards();
  /* Хід картки іншої ітерації не видно в переліку, але агент усе одно працює. */
  const asked = new Set((islCards?.groups.find((g) => g.id === 'waiting')?.rows ?? []).map((r) => r.key));
  const atWork = !!islCards && (agm.batch().turns.some((x) => x.state === 'running') || (agm.cards()?.cards ?? []).some((c) => c.state === 'working' && !c.gone && !asked.has(c.card)));
  const busy = atWork && (state0 === 'idle' || state0 === 'done');
  /* Картка, що чекає на дизайнера (те саме число, що «чекають на вас»), сильніша за «Готово», як запит — за «Працює»: хід скінчено, а відповідь за ним. */
  const owed = state0 === 'done' && waitingRows(islCards).length > 0;
  const state = (waits || owed) && state0 !== 'stopped' ? 'waiting' : busy ? 'working' : state0;   // запит агента чекає відповіді: слово «Чекає», бурштинова крапка (C8), хоч би що казав хук
  /* Чипи живуть увесь `done`, а не вікно «нещодавніх». Порожній знімок не тримаємо: перший опит `it-stamp` може прийти після входу в `done`. */
  const ctx = `${currentTaskId ?? ''}/${picked ?? ''}`;
  if (ctx !== recentCtx) {   // інша задача чи ітерація: набір сторінок попередньої не наш
    recentCtx = ctx;
    if (recentPages.size) { recentPages = new Set(); paintRecentDots(); }
    recentAt = 0;
  }
  /* «Чекає» лише через стару картку: хід однаково скінчено — чипи зміненого ним лишаються. */
  const finished = owed && !waits && state === 'waiting';
  islandSnap = doneSnapshot(islandSnap ? 'done' : islandPrevState, finished ? 'done' : state, freshRecent(recentPages, recentAt, Date.now()), islandSnap?.size ? islandSnap : null);
  islandPrevState = state;
  const chips = islandSnap ? changedChips(islandSnap, flattenPages(panelPages)) : [];
  /* Число — в одному місці (правило 2): торець «↑ N» — картки, які можна віддати (`agmCapModel`); віддавати нічого — нейтральне число в пілюлі: картки, що чекають на дизайнера, і запити чатів. */
  const cap = capOf(agmCapModel(islCards));
  const out = outsideModel({ sum, inside: agmAllowed() && (!agm || !agm.state.loaded || agm.way() === 'inside'), outside: agmAllowed() && !!agm && agm.state.loaded && agm.way() === 'outside', open: agentOpen || islandCmpOpen });   // B3a: «Зовні», «Флоу», «Огляд», «Дім» — одне правило числа; «Тут» — як було
  if (islCards) {
    /* «Флоу» й «Огляд»: коли ніхто не чекає, число — нові правки флоу, як було там доти (у них нема «↑», тож торець «Віддати всі» про них не скаже). */
    const flowNew = mode3() === 'layout' ? 0 : summaryOfSources([agentSources()[0]], [], flowId, agentLookup, t).fresh;
    out.count = agentOpen || islandCmpOpen ? 0 : waitingCount(islCards, agm.askingChats()) || flowNew;
    out.key = 'islCountWaiting';
  }
  const agent = islandAgentModel({ state, t, intro: performance.now() - islandBoot < INTRO_MS, open: agentOpen || islandCmpOpen || agmPress.waiting(), place: agmListWaits(islCards) ? 'panel' : agentPlaceNow(),
    send: cap, count: out.count, countKey: out.key, alert: sum.redDot, wait: waits || owed, chips, finished });
  const key = JSON.stringify(agent);
  if (key !== islandAgentKey) {
    islandAgentKey = key;
    updateIsland(islandEl, agent, islandEnv);
  }
  paintOutCard();                                         // вміст картки «Зовні» — до секції, що її несе
  paintIslandTop();                                       // ПІСЛЯ `setIslandAgent` (договір B1); без змін моделі секція лише звіряється
  outFocusNow();                                          // картка над острівцем уже в секції: фокус, якого просили
  if (composerPick && composerPickCan === composerPickBlocked()) agmPaintComposer();   // кнопка живе в композері, а той сам про режим не чує: перемалювати
  composerPick?.sync();                                   // B3b: інший приціл, інструмент модуля, «Огляд»/«Флоу», «Задачі», чистий перегляд, зниклий композер — вибір знімається
}
setTimeout(paintIslandAgent, INTRO_MS + 50);   // intro скінчився: марка переходить у позу стану
/* Тест-гачок: кнопок ↶ ↷ в острівці більше нема (Г1/P1; вони — у контекстному меню полотна й на ⌘Z), тож їхній стан читають звідси.
   `null` — правка вимкнена. */
window.__dcFlowUndo = () => { const fe = flowEditIsland(); return fe ? { canUndo: !!fe.canUndo, canRedo: !!fe.canRedo } : null; };
/* flow-2g Г1 (P1): ПКМ на полотні «Флоу» — «Скасувати / Повторити» (↶ ↷ з острівця прибрано; ⌘Z лишається). Лише в режимі правки й не над власними поверхнями
   полотна (панель дій, поле, легенда, мінікарта, шар коментатора) — там рідне меню. Меню те саме `#cv-ctx`, що й меню сторінки: палітра команд його теж прибирає. */
flowRootEl.addEventListener('contextmenu', (ev) => {
  const fe = flowEditIsland();
  if (!fe || fe.locked || ev.target.closest?.('.fv-act, .fv-ied, .fv-pick, .fv-legend, .fv-walk, .fv-mini, .fv-zoom, .fv-show-btn, [data-comment-layer], input, textarea')) return;
  ev.preventDefault();
  flowCtxMenu({ x: ev.clientX, y: ev.clientY }, fe);
});
let flowCtxClose = null;   // закривач відкритого меню полотна: друге ПКМ замінює меню, не лишаючи старих слухачів
function flowCtxMenu(anchor, fe) {
  flowCtxClose?.();
  document.getElementById('cv-ctx')?.remove();           // меню сторінки (теж `#cv-ctx`) — інший власник; його знімаємо напряму
  const m = document.createElement('div');
  m.id = 'cv-ctx'; m.className = 'cv-ctx fg-flow';
  m.setAttribute('role', 'menu'); m.setAttribute('aria-label', t('viewFlow'));
  for (const it of flowCtxItems({ canUndo: fe.canUndo, canRedo: fe.canRedo, removable: fe.removable, locked: fe.locked, mac: NAV_MAC, t })) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.ctx = it.id; b.disabled = it.disabled;
    const l = document.createElement('span'); l.textContent = it.label;
    const k = document.createElement('kbd'); k.textContent = it.kbd;
    b.append(l, k);
    b.onclick = () => { close(); if (it.id === 'remove-sel') flowEdit?.removeSelection(); else flowUndoRedo(it.id); };
    m.append(b);
  }
  document.body.appendChild(m);
  positionCtxMenu(m, anchor);
  const close = () => {
    m.remove(); document.removeEventListener('click', close); document.removeEventListener('keydown', onKey, true);
    if (flowCtxClose === close) flowCtxClose = null;
  };
  /* Capture + stopPropagation: Esc закриває ЛИШЕ меню і не доходить до полотна (інакше заодно скинув би виділення). ↑/↓ ходять по увімкнених пунктах;
     Enter на сфокусованій кнопці спрацьовує рідним кліком. */
  const onKey = (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const items = [...m.querySelectorAll('button:not(:disabled)')];
    if (!items.length) return;
    ev.preventDefault(); ev.stopPropagation();
    const i = items.indexOf(document.activeElement);
    items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  };
  flowCtxClose = close;
  document.addEventListener('keydown', onKey, true);        // синхронно: Esc одразу після відкриття не дійде до полотна
  setTimeout(() => { if (flowCtxClose === close) document.addEventListener('click', close); }, 0);   // клік, що відкрив меню, не закриває його тієї ж миті
  m.querySelector('button:not(:disabled)')?.focus();
}
/** Відкрита задача — вкладка; задачі поточного простору, яких вже нема, — геть (чистка лише в межах простору, що його
 *  віддав `/api/tasks`: чужий простір чи задачу без теки не викидаємо — збій мережі не мусить закривати вкладки). */
function rememberTab(task, taskList) {
  const sp = task.space || null;
  const spId = sp?.id || null;
  const ids = (taskList.tasks || []).map((x) => x.id);
  tabs = pruneTabs(tabs, spId, ids);
  const id = taskList.current ?? currentTaskId;
  const entry = (taskList.tasks || []).find((x) => x.id === id);
  if (id) {
    tabs = upsertTab(tabs, { id, title: entry ? cleanTitle(entry) : cleanTitle(task), space: spId, color: sp?.color ?? null,
      jira: entry?.jira ?? task.jira ?? null });
  }
  saveTabs();
  paintTabs();
}

/**
 * Легка перемальовка ЛИШЕ смуги: без мережі, без iframe, без панелі. Для
 * відкриття/закриття дропдауна, підсвітки інспектора після клавіші `I`
 * всередині iframe — усього, що НЕ мусить чіпати `frame.src` (`applyMode`
 * робить це на кожному повному `render()`, і навіть той самий рядок
 * перезавантажує документ — див. коментар над `setViewport`). `barState()`
 * null-безпечна на `curTask === null`, тому окремого раннього виходу тут не
 * треба: до першого рендера клікнути смугу нема чим — у ній ще немає
 * жодного `[data-act]`/`[data-dd]`.
 *
 * Кличе й `paintInsp()` (Task 5 Плану B, означена нижче — `function`
 * піднімається, порядок у файлі значення не має): права панель інспектора
 * залежить від ТОГО САМОГО `inspectorApi()`, що й крапка кнопки в смузі
 * (`barState().right`), тож усюди, де могла змінитись одна, могла змінитись
 * і друга. Один виклик тут — і жодному з наявних місць `paintBar()`
 * (відкриття дропдауна, `BAR_ACTIONS.inspector`, завантаження iframe) не
 * треба окремо памʼятати про панель: забути другий виклик поруч із першим —
 * рівно та вада, від якої застерігає задача («два шляхи до одного стану»).
 */
let barRepainting = false;
function paintBar() {
  barSeeded = true;
  if (openDd !== 'iter') iterUi = IT_NONE;   // меню рядка, поле назви й питання живуть лише у відкритому дропдауні ітерації
  if (openDd !== 'iter') iterGone = false;   // розділ «Видалені» — так само
  if (openDd !== 'vp') tplEdit = null;   // редактор шаблону живе лише у відкритому меню
  /* Поле назви ітерації в фокусі: `innerHTML` знищує вузол, а з ним набраний текст і виділення. Фоновий `render()`
     (опит, подія агента) не повинен його стирати — запамʼятовуємо значення й виділення, після малювання вертаємо. */
  const renIn = bar.querySelector('#it-ren-in');
  const renKeep = renIn && document.activeElement === renIn && iterUi.ren === renIn.dataset.val
    ? { id: renIn.dataset.val, v: renIn.value, a: renIn.selectionStart, b: renIn.selectionEnd } : null;
  /* Фокус дропдауна просторів: `innerHTML` знищує вузол, а з ним і фокус.
     Запамʼятовуємо ІНДЕКС рядка (ідентичність вузла після перемальовки інша) і те,
     що фокус стояв на фішці. */
  const spDd = bar.querySelector('.dd--spaces');
  const spRow = spDd && spDd.contains(document.activeElement)
    ? [...spDd.querySelectorAll('.dd-item')].indexOf(document.activeElement) : -1;
  const chipHadFocus = !!document.activeElement
    && document.activeElement === bar.querySelector('.space-chip');
  const spFresh = openDd === 'space' && !spaceDdWasOpen;
  spaceDdWasOpen = openDd === 'space';
  const a0 = document.activeElement;
  const barFocus = a0 && a0 !== document.body && bar.contains(a0) ? barFocusSelector(a0) : null;   // фокус СТОЯВ у смузі: після перемальовки (опит, `load` рамки) повертаємо його на такий самий новий вузол
  const tplFoc = a0 && a0.dataset && a0.dataset.f && bar.contains(a0) && a0.closest('.tpl-ed')
    ? { f: a0.dataset.f, a: a0.selectionStart, b: a0.selectionEnd } : null;
  const st = barState();
  paintSpaceColor();
  barRepainting = true;   // знищення вузла з фокусом може кинути `focusout` — поле назви його НЕ має сприймати як «зберегти»
  try { bar.innerHTML = barHTML(barModel(st), st); } finally { barRepainting = false; }
  if (tplFoc) {
    const i = bar.querySelector(`.tpl-ed [data-f="${tplFoc.f}"]`);
    if (i) { i.focus({ preventScroll: true }); try { i.setSelectionRange(tplFoc.a, tplFoc.b); } catch { /* поле без виділення */ } }
  }
  if (renKeep) {
    const inp = bar.querySelector('#it-ren-in');
    if (inp && inp.dataset.val === renKeep.id) {
      inp.value = renKeep.v;
      inp.focus({ preventScroll: true });
      try { inp.setSelectionRange(renKeep.a, renKeep.b); } catch { /* поле без виділення */ }
    }
  }
  if (barFocus && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) bar.querySelector(barFocus)?.focus({ preventScroll: true });   // фокус пропав разом зі старим вузлом; чужий фокус (поза смугою) не забираємо
  /* Меню рядка ітерації — праворуч від переліку на висоті рядка (`position:fixed`, не обрізається прокруткою `.dd`). */
  const itm = bar.querySelector('.dd--itmenu');
  if (itm) {
    const row = bar.querySelector(`.it-row[data-it="${CSS.escape(itm.dataset.for)}"]`);
    const list = bar.querySelector('.dd--iters');
    if (row && list) {
      positionCtxMenu(itm, { x: list.getBoundingClientRect().right + 6, y: row.getBoundingClientRect().top - 5 });
      /* `.bar` — `container-type:inline-size`: залежно від рушія це може зробити її вмістом для `position:fixed` нащадків, і
         тоді координати вікна зсунуті. Міряємо, де меню справді опинилось, і вносимо різницю. */
      const want = { x: parseFloat(itm.style.left), y: parseFloat(itm.style.top) };
      const got = itm.getBoundingClientRect();
      if (Math.abs(got.left - want.x) > 0.5) itm.style.left = `${want.x - (got.left - want.x)}px`;
      if (Math.abs(got.top - want.y) > 0.5) itm.style.top = `${want.y - (got.top - want.y)}px`;
    }
  }
  paintTabs();
  paintIsland();
  paintInsp();
  modSync();
  histSync();
  agentSync();
  if (openDd === 'space') {
    /* Щойно відкрили — фокус на ПОТОЧНИЙ рядок (там людина й так хоче почати); інакше —
       на той самий рядок, де стояв. Клавіатура далі йде по `.dd--spaces .dd-item`. */
    const rows = [...bar.querySelectorAll('.dd--spaces .dd-item')];
    const cur = rows.findIndex((r) => r.getAttribute('aria-current') === 'true');
    const at = spRow >= 0 ? spRow : (spFresh ? Math.max(cur, 0) : -1);
    if (rows[at]) rows[at].focus({ preventScroll: true });
    else if (chipHadFocus) bar.querySelector('.space-chip')?.focus({ preventScroll: true });
  } else if (chipHadFocus) {
    /* Дропдаун закрили (Esc, повторне натискання), коли фокус був на фішці, — вузол
       новий, фокус вертаємо. */
    bar.querySelector('.space-chip')?.focus({ preventScroll: true });
  }
}

/** `keepFrame: true` — не переприсвоювати `frame.src` (див. `applyMode`): лише `afterModulesChange` і лише поки оверлей
 *  відкритий (`keepFrame: homeOpen`) — рамка там схована, а документ однаково перезавантажить `render()` при виході
 *  (`leaveHome`). Без оверлея `afterModulesChange` рамку перезавантажує, бо виходу вже не буде. */
async function render({ keepFrame = false } = {}) {
  const gl0 = glForgetN;   // ДО першого await: render, що почався до останнього `forgetGl`, не забирає прапорець нового (`takeGlAfterRender`)
  let task, taskList;
  const startedAt = performance.now();
  try {
    task = await api('/api/task');
    taskList = await api('/api/tasks');
    /* Перейменування, що влучило між початком запитів і відповіддю, — сервер у відповіді міг віддати стару назву. */
    ({ task, list: taskList } = applyRecentTitles(task, taskList, renamedAt, startedAt));
    /* Простір відповіді інший, ніж у задачі, яку ми показували: його змінив агент чи сусідня
       вкладка (клацання тут проходить через `afterSpaceChange`/`switchTask`, які скидають
       самі, і тоді `curTask` вже `null`). Усе, що належало тому простору, — пакет тюнера з
       ревізією, позначки зʼємки, кеш GitLab, фільтри екрана — належить не цій задачі:
       забуваємо ДО того, як хоч щось із нього буде прочитано. `loadTune()` усередині
       `resetPerTaskState` бере пакет НОВОЇ задачі (сервер уже в новому просторі) і ставить
       `tuneRev`; без цього перший поворот ручки пішов би без `base_rev` і затер би
       її `.dc-tuner.json`. Екран «Задачі», якщо відкритий, лишається екраном — як в
       `afterSpaceChange`. */
    if (curTask && spaceChanged(curTask.space?.id, task.space?.id)) {
      await resetSpaceState();
      if (homeOpen) enterHome({ spaces: false });
    }
    curTask = task; curTaskList = taskList; tasksErr = false; tasksErrKey = null;
    currentTaskId = taskList.current ?? currentTaskId;
    rememberTab(task, taskList);
    /* Пакет тюнера не читався для цієї задачі ні разу (`tuneRev` невизначена): задачі не
       було, коли стартував канвас або коли її «забув» `showNoTask`, і вона зʼявилась сама
       (агент). Запис без ревізії затер би чужий `.dc-tuner.json`, тож перечитуємо тут. */
    if (tuneRev === undefined) await loadTune();
  } catch (e) {
    /* У поточному просторі нема жодної задачі (щойно створений, порожній) або просторів
       нема зовсім — це не поломка, а місце для «Нової задачі» чи привітання. Тому не
       `tasksErr`: червона смуга «не читається» там брехала б. */
    /* Ранні виходи (`no-task`, збій першого завантаження): адреса НАВМИСНО лишається як є — місця, яке можна було б записати, нема. */
    if (e?.code === 'no-task') { await showNoTask(); return; }
    tasksErr = true;
    /* Причина: чужий процес на порту (`e.key`), файл задач простору не читається чи
       реєстр просторів битий (`e.code` — сервер шле його завжди разом з `error`).
       Невідомий код лишає типову причину смуги. */
    tasksErrKey = e?.key || readErrKey(e?.code) || null;
    /* Перше завантаження впало ЦІЛКОМ: `curTask` іще `null`, крихтам нема з
       чого малюватись, а `applyMode`/`renderPanel` нижче читають
       `task.iterations` і впали б на `null`. Малюємо саму смугу помилки й
       зупиняємось — той самий короткий вихід, що стояв тут до Task 3.
       Транзиентний збій ПІСЛЯ вдалого першого разу деградує інакше: крихти
       лишаються зі СТАРИМИ даними (`curTask` не чіпаємо), смуга помилки
       з'являється ПІД ними (`bar-model.js`, поле `error`), а не замість.
       Простори питаємо ТУТ: без задачі фішку нема з чого малювати, а саме з неї
       можна піти з недоступного простору в інший. Сцену чистимо — після переходу
       з іншого простору під смугою помилки стояв би ЧУЖИЙ макет. */
    if (!curTask) { await loadSpaces(); blankStage(); paintBar(); return; }
    task = curTask; taskList = curTaskList;
  }
  // picked = обрана ітерація (у ній працюєш). За замовч. — остання; нормалізуємо.
  if (!task.iterations.some((it) => it.id === picked)) {
    picked = task.iterations.length ? task.iterations[task.iterations.length - 1].id : null;
  }
  if ((flowIdIt && flowIdIt !== picked) || (flowIdTask && flowIdTask !== curTask?.id)) flowId = null;   // флоу належить задачі+ітерації (id ітерацій повторюються між задачами)
  flowIdIt = picked; flowIdTask = curTask?.id ?? null;
  await loadPages();
  paintBar();
  applyMode(task, { keepFrame });
  renderPanel();
  nav.sync();   // 0.40: адреса — з одного місця, після того як стан усталився
  findGuard();
  /* Інструменти модулів — на вході в простір чи задачу (після змін модулів — `afterModulesChange`). Не чекаємо: збій тут нічого не ламає. */
  if ((spaceNow()?.id ?? '') !== modExtKey) loadModExt();
  /* Задачу чи ітерацію змінено (`forgetGl`): статус синку питаємо ТУТ, коли смуга вже намальована, `picked` нормалізовано, а
     `curTask.space` свіжий, — і не чекаємо відповіді. Ранні виходи й збій вище прапорця не торкаються: наступний вдалий `render()` його забере. */
  if (takeGlAfterRender(gl0)) refreshGitlabSoon();
}

/* ===== Смуга (Task 3 Плану B): дії й одна делегація замість десятка
   `querySelector` ===== */

/** Обрана ітерація як обʼєкт із останнього УСПІШНО завантаженого `curTask`. */
const curIter = () => (curTask?.iterations || []).find((it) => it.id === picked) || null;

/**
 * Чи ітерація МОЯ — порт `iteration_is_mine` із `serve.py`, з тими ж межами.
 *
 * Порівняння по КЛЮЧУ (email), не по імені: тезки й перейменування не сміють
 * робити мою ітерацію чужою. Дві межі на користь «своя», бо «чужа» показує
 * мітку й забороняє пуш: запис без `author_key` (уся історія до підписів) і
 * машина без особи (`my_key` порожній).
 */
const iterMine = (it) => {
  const key = it?.author_key || '';
  const my = curTask?.my_key || '';
  return !key || !my || key === my;
};

/** Примітка/назва рядка переліку без префікса «Іт.N · » — те, що стоїть у полі перейменування. */
const iterNoteOf = (it) => (it?.label_text || '').replace(new RegExp(`^Іт\\.${itNum(it?.id ?? '')}\\s*(?:·\\s*)?`), '');

/**
 * «Нова ітерація» / «Дублювати» в переліку (фаза И, Р3): копія `from` на сервері (`POST /api/iteration {from, note}`), нова
 * стає обраною, а її рядок одразу відкритий для перейменування — окремого питання про примітку нема. Тіло спільне для
 * кнопки внизу переліку, пункту «Дублювати» меню рядка й ⌘K.
 */
let creatingIt = false;   // подвійний клік не створює двох ітерацій
async function createIteration(from) {
  if (!from || creatingIt) return;
  creatingIt = true;
  const note = iterNoteOf((curTask?.iterations || []).find((x) => x.id === from));
  try {
    const r = await post('/api/iteration', { from, note });
    await navigating(async () => {
      picked = r.iteration.id;
      openDd = 'iter';
      iterUi = { ...IT_NONE, ren: r.iteration.id };
      forgetGl();   // статус старої ітерації не показуємо для нової; новий питає `render()` після малювання
      await render();
    });
    focusItRen();
  } catch (e) { tellError(t('errTDupIter'), e.message); }
  finally { creatingIt = false; }
}

/** Відкрити поле назви на рядку ітерації `id` (дропдаун — відкритий) і поставити в нього фокус. */
function startItRen(id) {
  openDd = 'iter';
  iterUi = { ...IT_NONE, ren: id };
  paintBar();
  focusItRen();
}

/** Після Enter у полі фокус вертається на рядок (вузол поля зник) — клавіатурна людина не губиться. */
function focusItRow(id) {
  if (openDd === 'iter') bar.querySelector(`.it-row[data-it="${CSS.escape(id)}"] .dd-item`)?.focus({ preventScroll: true });
}

function focusItRen() {
  const inp = bar.querySelector('#it-ren-in');
  if (inp) { inp.focus({ preventScroll: true }); inp.select(); }
}

/* Тиснуть мишею: перемальовка смуги між `mousedown` і `mouseup` знищила б цільову кнопку, і її `click` не дійшов би. Поле
   назви зберігається на `focusout` (він і є `mousedown` по сусідній кнопці) — оновлення DOM чекає відпускання. */
let ptrDown = false;
window.addEventListener('pointerdown', () => { ptrDown = true; }, true);
for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, () => { ptrDown = false; }, true);
const afterPointer = () => (ptrDown
  ? new Promise((ok) => {
    window.addEventListener('pointerup', () => setTimeout(ok, 0), { once: true, capture: true });
    setTimeout(ok, 1500);                 // страховка: втрачене `pointerup` не повинне заморозити оновлення смуги
  })
  : Promise.resolve());

let itRenSaving = false;
/**
 * Зберегти поле назви (Enter / втрата фокуса): пише `label` ітерації (≤40; порожнє — прибирає, і рядок знову показує
 * примітку). Незмінене значення запиту не робить. Другий виклик (blur після Enter) ігнорується: після першого `iterUi.ren`
 * вже скинуто, а `itRenSaving` тримає запит.
 */
async function saveItRen(inp, { refocus = false } = {}) {
  if (itRenSaving || !inp) return;
  const id = inp.dataset.val;
  if (iterUi.ren !== id) return;               // Esc, повторний blur після Enter або інше перемкнуло рядок
  const it = (curTask?.iterations || []).find((x) => x.id === id);
  const next = inp.value.trim();
  iterUi = IT_NONE;
  if (!it || next === iterNoteOf(it)) { await afterPointer(); paintBar(); if (refocus) focusItRow(id); return; }
  itRenSaving = true;
  try {
    await post('/api/iteration-rename', { id, label: next });
    await afterPointer();
    await render();
    if (refocus) focusItRow(id);
  } catch (e) { await afterPointer(); paintBar(); tellError(t('errTRenameIter'), e.message); }
  finally { itRenSaving = false; }
}

/**
 * Видалити ітерацію з переліку (фаза И, Р6): сервер переносить теку в кошик, тост 8 с тримає «Повернути».
 * Усі шляхи видалення (питання в рядку, ⌘K) ідуть сюди.
 */
async function deleteIteration(id) {
  const it = (curTask?.iterations || []).find((x) => x.id === id);
  const label = it?.label_text || id;
  const taskId = currentTaskId;      // «Повернути» мусить піти в ТУ задачу, де видалили, навіть якщо за 8 с перемкнули задачу
  iterUi = IT_NONE;
  try {
    const r = await post('/api/iteration-delete', { id });
    if (picked === id) picked = null;
    closeHistory(id);
    await render();
    toast(t('iterDeleted', label), { ms: 8000, action: { label: t('iterRestore'), run: () => restoreIteration(r.trash, label, taskId) } });
  } catch (e) { paintBar(); tellError(t('errTDeleteIter'), e.message); }
}

/** «Повернути» з тосту: теку й запис назад із кошика; номер зайнятий — сервер дає наступний вільний, тост про це каже. */
async function restoreIteration(slot, label, taskId) {
  try {
    const r = await api('/api/iteration-restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(taskId ? { 'X-Canvas-Task': taskId } : {}) },
      body: JSON.stringify({ trash: slot }),
    });
    if (!taskId || taskId === currentTaskId) await navigating(async () => { picked = r.id; await render(); });
    if (r.renamed) toast(t('iterRestoredAs', r.iteration?.label_text || t('iterTag', itNum(r.id))));
  } catch (e) {
    toast(t('iterRestoreFailed', label));
    if (!taskId || taskId === currentTaskId) await render();   // слот, прибраний чи повернутий деінде, зникає з переліку
  }
}

/**
 * Забути ВСЕ, що належить ОДНІЙ задачі. Кличе це перемикач задачі — і мусить
 * кликати будь-який майбутній другий вхід до зміни поточної задачі.
 *
 * ⛔ Чому окрема названа функція, а не три рядки в тілі перемикача (де вони й
 * жили). Ключі тут ПЕР-ЗАДАЧНІ й однакові на вигляд: `it1` є в кожній задачі,
 * `it1/holovna` — теж. Тому кожен стан, підписаний таким ключем, при
 * перемиканні мовчки переїжджає в чужу задачу: не падає, не свариться, просто
 * показує роботу з іншої задачі як свою. Забути тут один рядок — і інструмент
 * починає брехати. Список того, що є пер-задачним, мусить жити в ОДНОМУ
 * місці, щоб другий вхід не мав шансу забути його наполовину.
 *
 * Що саме забуваємо і чому:
 *   · позначки автозʼємки — пер-ітераційні, тобто «зупинив у задачі A» глушило
 *     б автостарт `it1` у задачі B (той самий клас помилки, що вже ловили на
 *     ключі світу камери, AB2);
 *   · пакет тюнера — ключ сторінки (`tunePage`) теж пер-задачний, тож без
 *     перечитування `reapplyTune` намалював би правки задачі A на макеті
 *     задачі B, а `saveTune` записав би їх у `.dc-tuner.json` задачі B, тобто
 *     ПРИПИСАВ би чужу роботу. Канал ще й пише повний пакет, тож без
 *     `loadTune()` перший же поворот ручки в новій задачі знищив би її власний
 *     файл — рівно та діра, від якої застерігає докстрінг `loadTune`;
 *   · відповідь перевірки свіжості (`lastCheck`) — вона про ітерацію ПОПЕРЕДНЬОЇ задачі: `it1`
 *     є в кожній, тож `checkOf()` (звіряє лише id ітерації) віддав би її новій задачі, і
 *     кнопка зʼємки показала б чуже число застарілих кадрів;
 *   · rev дерева панелі (`panelRev`, `panelPagesIt`) і плашка «дерево перезаписали ззовні» (`treeLost`): `it1` теж є в
 *     кожній задачі, тож `vanishedFolders` порівняв би перше дерево нової задачі з деревом попередньої, її теки «зникли» б,
 *     а «Відновити» записала б їх у нову задачу. Саме дерево (`panelPages`) лишається на екрані до нового, щоб панель не
 *     мигала порожньою. Скидаємо до `await`: сервер уже на новій задачі, і читання дерева посеред `loadTune` — про неї;
 *   · рядки останнього звіту — вони описують документ, якого вже немає.
 *     Це ГІГІЄНА, і сказати це чесно важливіше, ніж записати рядок у заслуги:
 *     `paintInsp` перебирає мапу наново на КОЖНІЙ перемальовці, а дістати з
 *     неї декларацію може лише ручка, яку та сама перемальовка й намалювала,
 *     тож живої вади прибирання не закриває (мутація «прибрати цей рядок»
 *     лишає охоронця зеленим — перевірено). Тримаємо його рівно за тим, що
 *     мапа тримає посилання на опис вузла з попереднього макета.
 *
 * `await` на `loadTune()` несучий: рамка макета вантажиться в `render()`, а
 * `reapplyTune` накладає правки на її `load`. Почни рендер раніше за читання —
 * і на макет ляже пакет ПОПЕРЕДНЬОЇ задачі.
 */
async function resetPerTaskState() {
  exportEpoch += 1;   // flow-2c: В15 — експорт, що триває, належить попередній задачі (`taskSwitchGen` зростає лише в кінці перемикання, після мережі)
  walkStop();   // flow-2c: П Т-В11 — прохід належить флоу попередньої задачі
  /* Плашка «Опубліковано локально» — про ТУ задачу, яку щойно опублікували (стійка, без таймера): на
     іншій задачі чи в іншому просторі вона бреше про те, що опубліковано. */
  dropNotice('publish-local');
  /* Те саме для плашки «Опубліковано на Vercel» (2b-1): вона про щойно опубліковану задачу, а не про наступну. */
  dropNotice('publish-remote');
  autoShootStopped.clear(); autoShootOff.clear(); autoShootSig.clear();
  closeHistory();   // історія — про ітерацію ПОПЕРЕДНЬОЇ задачі: `it1` є в кожній
  agentResetState();   // журнал правок і стан панелі «Агент» — теж про попередню задачу
  tuneState = emptyTune();
  /* Ревізія — теж пер-задачна: з ревізією задачі A перший запис у задачі B
     дістав би 409 і «пакет змінено поза вкладкою» на рівному місці. */
  tuneRev = undefined;
  inspDecls = new Map();
  lastCheck = null;
  /* Дерево панелі: rev і плашка tree-lost — пер-задачні, саме дерево лишається до нового (докстрінг). */
  panelRev = ''; panelPagesIt = null;
  treeLost = null; dropNotice('tree-lost');
  await loadTune();
  picked = null;
}

/**
 * Забути ВСЕ, що належить ОДНОМУ ПРОСТОРУ, — і дізнатись, у якому ми тепер. Кличуть
 * перемикач простору, створення простору й `switchTask`, коли `task-switch` перевів у
 * простір іншої задачі. Надмножина `resetPerTaskState`: задача простору — теж чужа.
 *
 * ⛔ Той самий клас пастки, що в `resetPerTaskState`: перелік того, що належить
 * простору, живе В ОДНОМУ місці, інакше другий вхід перепише половину. Що забуваємо:
 *   · задачу, список задач, дані екрана «Задачі» й `currentTaskId` — усе чуже;
 *   · лічильники `taskSwitchGen`/`homeSeq`: відповіді, що вилетіли ДО зміни простору
 *     (їх запити йшли до ІНШОГО файла задач), не сміють перемалювати екран;
 *   · кеш GitLab і стан тиші Teams — вони про репозиторій і канал ТІЄЇ задачі;
 *   · помилку смуги: «файл не читається» була про попередній простір;
 *   · фільтри екрана «Задачі» за напрямком і дизайнером та пошук — значення з даних
 *     ТОГО простору (`pruneFilters` лишив би їх, бо в порожньому новому просторі
 *     прибирати нема за чим), і список мовчки виглядав би порожнім.
 * Вкладку, сортування й статус не чіпаємо: це смак людини, а не дані простору.
 *
 * Наприкінці — `loadSpaces()` (крім `reload: false`: викликач щойно сам його перечитав,
 * `showNoTask` після лікування): фішка й дропдаун мусять бачити НОВИЙ поточний простір ще
 * до `render()`.
 */
async function resetSpaceState({ reload = true } = {}) {
  homeQueued = null;                     // вибір на «Задачах» іншого простору
  await resetPerTaskState();
  cmtKept = null;                        // збережений знімок коментарів — попереднього простору
  closeModTool();   // інструмент модуля належить простору, якого вже нема
  curTask = null; curTaskList = null; homeData = null; currentTaskId = null;
  taskSwitchGen += 1; homeSeq += 1;
  glCache = null; teamsMute = null;
  dropGlState();
  tasksErr = false; tasksErrKey = null;
  homeUi.q = ''; homeUi.tags.clear(); homeUi.designers.clear(); saveHomeUi();
  resetHomeEdit();
  closeTaskMenu(false);
  if (reload) await loadSpaces();
}

/**
 * Перелік просторів машини (`/api/spaces`) у `spacesResp`. Не кидає: реєстр, що не
 * читається, — це `spacesResp = null` (фішки нема), а САМУ причину людині показує
 * `render()` (503 `spaces-unreadable` на `/api/task`).
 *
 * `heal` — лікувати ВИСЯЧИЙ `current` (його вилучили руками чи агентом — `healTarget`): сервер
 * у запиті бачить таке як «простору нема», тож `/api/task` дає `no-task`, екран «Задачі»
 * порожній, а фішки нема, щоб піти. Перемикаємо на перший доступний (так само робить
 * `active_space()` поза запитом) і перечитуємо. Лікують лише ті, хто й так вирішує, що
 * показати, — `render()` і `loadHome()`; відкриття дропдауна чи палітри лише ПОКАЗУЄ
 * перелік і сервер за людину не перемикає. Одна спроба: збій перемикання лишає реєстр як є,
 * а не крутить цикл.
 *
 * Повертає `true`, коли ЛІКУВАЛО і реєстр тепер не висить: відповідь викликача про «задачі
 * нема» застаріла, пер-задачний стан належав іншому простору. Явне значення, а не прапорець
 * модуля, який хтось мусив би скинути перед викликом і прочитати одразу після.
 */
async function loadSpaces({ heal = false } = {}) {
  const seq = ++spacesSeq;
  let r = null;
  try { r = await api('/api/spaces'); } catch (e) { r = null; }
  let healed = false;
  const to = heal ? healTarget(r) : null;
  if (to) {
    try {
      await post('/api/space-switch', { id: to });
      r = await api('/api/spaces');
      healed = healTarget(r) === null;
    } catch (e) { /* лишаємо як є: людина перемкне сама, фішка тепер без поточного */ }
  }
  if (seq === spacesSeq) spacesResp = r;
  return healed;
}

/**
 * Простір змінився (перемкнули, створили): забути старий, показати новий. Екран «Задачі»
 * (якщо відкритий) лишається екраном — людина перемикала простір ЗВІДТИ, і чекає список
 * задач нового, а не стрибок у макет. Без нього — `render()` сам вирішує: є задача —
 * малює її, нема — піднімає екран «Задачі» (`showNoTask`). Коли екран відкритий, `render()`
 * іде ще й ПІД ним: він тягне задачу нового простору, і кнопка «назад» (крошка задачі)
 * знову має куди вести.
 */
async function afterSpaceChange() {
  await resetSpaceState();
  /* Перелік просторів `resetSpaceState` щойно перечитав — екран його вдруге не питає. */
  if (homeOpen) enterHome({ spaces: false });
  await render();
  /* Статус GitLab нового простору — ПІСЛЯ рендера: його питають по обраній ітерації
     (`picked`), а вона нормалізується саме в `render()`. Без цього крапка GitLab у
     просторі з інтеграціями лишалась би «нема», доки щось інше не освіжить кеш
     (`resetSpaceState` його обнулив). Простір без ролі `vcs` `refreshGitlab` не питає. */
  await refreshGitlab();
  paintBar();
}

/**
 * У поточному просторі задачі нема (`404 no-task`): спершу полікувати висячий `current`
 * (`loadSpaces({heal})`), далі — екран «Задачі» (там і привітання, коли просторів нема
 * зовсім: `paintHome` його вибирає за `spacesResp`).
 *
 * Лікування — це зміна простору, якої ми не робили: пер-задачний стан (пакет тюнера, його
 * ревізія, позначки зʼємки) належав задачі, якої вже нема, а на старті не був прочитаний
 * зовсім (`loadTune` до першого рендера теж отримав `no-task`) — без `resetSpaceState`
 * перший поворот ручки в нової задачі пішов би БЕЗ `base_rev` і затер би її `.dc-tuner.json`.
 * Не вилікувано, а задача була — забуваємо й її пер-задачний стан: інакше він переїхав би в
 * наступну задачу, яка зʼявиться тут сама (агент створив).
 */
async function showNoTask() {
  const healed = await loadSpaces({ heal: true });
  if (healed) {
    await resetSpaceState({ reload: false });
    if (homeOpen) enterHome({ spaces: false });
    return render();
  }
  if (curTask) await resetPerTaskState();
  curTask = null; curTaskList = null; currentTaskId = null;
  tasksErr = false; tasksErrKey = null;
  blankStage();
  enterHome({ spaces: false });
  return undefined;
}

/**
 * Прибрати зі сцени й панелі все, що належало ЗАДАЧІ, якої більше нема на екрані (нема
 * задачі, простір недоступний). Без цього під смугою помилки стояв би макет з
 * ПОПЕРЕДНЬОГО простору — той, що вже не відповідає жодній відкритій задачі.
 */
function blankStage() {
  ovc.leave();
  flc?.leave();
  canvasEl.hidden = true; stage.hidden = false;
  if (frame.getAttribute('src') !== 'about:blank') frame.src = 'about:blank';
  picked = null; pickedPage = null; pickedState = null;
  panelPages = []; panelRev = ''; panelPagesIt = null; pagesError = null;
  renderPanel();
}

/* ── діалоги просторів і нової задачі ────────────────────────────────────────
   Оболонку (одиночність, Esc, фокус-пастка, відправка, помилка на місці) дає
   `askForm`; розмітку й проводку полів — `space-dialogs.js`; правила (id з назви,
   коди відмов → ключі) — `spaces-model.js`. Тут лише мережа й стан модуля.
   ⛔ Запит іде ВСЕРЕДИНІ `onSubmit`, а не після закриття діалогу: відмова сервера
   («тека надто широка», «такий id уже є») мусить лишитись там, де людина щойно
   набрала значення, а не тостом поверх закритого вікна, з якого вона вже вийшла. */

/** Фішка простору в смузі (свіжий вузол: смуга міняє `innerHTML` цілком). */
const chipEl = () => bar.querySelector('.space-chip');
/** Фокус на фішку: після дропдауна, чий рядок щойно зник разом із ним, клавіатура лишилась би на `body`. */
const focusChip = () => chipEl()?.focus({ preventScroll: true });

/**
 * Куди повернути фокус після діалогу просторів, коли вузол, що його мав, перемальовано
 * (`askForm` сам запамʼятовує відкривача, це — запасний): фішка в смузі, а на привітанні, де
 * її ще нема, — кнопка «Створити простір».
 */
const spaceDialogFocusBack = () => chipEl() ?? homeNode()?.querySelector('[data-th="spacenew"]');

/* ── майстер нового простору (етап 3b) ─────────────────────────────────────────────────────────────────────
   Третя сторінка оверлею `#tasks-home` (`homePage === 'wiz'`). Стан і проводку тримає `wizard.js`; тут — лише входи
   й залежності. «Новий простір…» (дропдаун, ⌘K) і привітання ведуть сюди; діалог простору лишився для «Назва й колір…». */
const wiz = createWizard({
  node: () => ensureHome(),
  api: (p) => api(p),
  post: (p, body, entry) => (entry ? checkPost(p, body, entry) : postForm(p, body)),
  askYesNo,
  toast,
  spaces: () => spacesResp,
  peek: (p) => api(`/api/space-peek?path=${encodeURIComponent(p)}`),
  takenPaths: () => (spacesResp?.spaces ?? []).map((x) => x.path),
  takenTaskIds: () => formApi('/api/tasks?all=1').then((r) => (r.tasks || []).map((x) => x.id)).catch(() => []),
  afterSpaceCreated: () => afterSpaceChange(),
  afterSpaceEdited: (id, saved) => applySpaceMeta(id, saved),
  afterModulesChange: () => afterModulesChange(),
  openTrust: (entry, spaceId) => openTrust(entry, spaceId),
  openTask: (made) => wizOpenTask(made),
  exit: ({ back = false } = {}) => (back ? wizBack() : enterHome({ page: 'tasks' })),
  copy: (s) => navigator.clipboard.writeText(s),
});

/* Звідки майстер відкрили: `null` — полотно задачі (оверлей був закритий), інакше сторінка оверлею. Потрібно лише
   «Скасувати» до створення: простору нема, і людина вертається туди, де була. */
let wizFrom = null;
/* Звідки відкрили «Налаштування»: `'tasks'` — із «Задач», `'task'` — із полотна задачі (пише `enterConnections`, читає шестерня). */
let settingsFrom = 'task';
/* Кнопка привітання, якою відкрили майстер (`spacenew` чи `spaceopen`): «Скасувати» вертає фокус саме на неї. */
let wizOpener = 'spacenew';

/** Відкрити майстер на кроці 1. Шар просторів вимкнено — входу нема (як і «Новий простір…» у дропдауні). Бічна панель
 *  «Підключення» з незбереженим (там можуть бути секрети) спершу питає — як логотип: `enterHome` закрив би її мовчки. Без
 *  панелі `await` не виконується, і вхід лишається синхронним. */
async function openWizard({ folderFirst = false } = {}) {
  if (spacesResp?.off) return;
  if (cnDrawer && !(await dismissCnDrawer())) return;
  wizFrom = homeOpen ? homePage : null;
  wizOpener = folderFirst ? 'spaceopen' : 'spacenew';
  wiz.open({ folderFirst });
  enterHome({ page: 'wiz' });
  /* Майстер — нова сторінка: з верху, а не зі скролом списку задач (`wiz.paint` повертає скрол, що був у вузлі). */
  const home = homeNode();
  if (home) home.scrollTop = 0;
  wiz.focusStep();
}

/**
 * «Скасувати» до створення — туди, звідки прийшли: на полотно задачі (коли вона є) чи на сторінку оверлею; фокус — на
 * фішку простору, як після колишнього діалогу. На першому запуску фішки нема — на кнопку привітання, якою майстер відкрили.
 * `enterHome` на «Підключення» ставить `connFocusPending` (фокус на першу картку після завантаження списку) — тут це
 * крадіжка: людина щойно скасувала дію з фішки простору.
 */
async function wizBack() {
  if (wizFrom === null && currentTaskId) await leaveHome();
  else enterHome({ page: wizFrom === 'conn' ? 'conn' : 'tasks' });
  if (wizFrom === 'conn') connFocusPending = false;
  (chipEl() ?? homeNode()?.querySelector(`[data-th="${wizOpener}"]`))?.focus({ preventScroll: true });
}

/**
 * Задачу створено (`task-new` / `demo-task` уже зробили її поточною) — відкрити, як «Нова задача» на «Задачах»: простір відповіді
 * порівнюємо з відомим (`spaceChanged`), пер-задачний стан попередньої — чужий. Сам запис у стек тут НЕ робиться (replace-only):
 * з майстра її кличе `wiz.openTask` (там усе — частина «Створити простір»), а демо-задачу в наявному просторі `openDemo` огортає
 * в `navigating()` — це окремий перехід, і «Назад» має вернути на «Задачі».
 */
async function wizOpenTask(made) {
  if (spaceChanged(spaceNow()?.id, made.space)) await resetSpaceState();
  else await resetPerTaskState();
  homeData = null;
  currentTaskId = made.id; taskSwitchGen += 1;
  forgetGl();            // кеш попередньої задачі не показуємо; статус питає `render()` усередині `leaveHome` після малювання
  await leaveHome();
}

/** «Назва й колір…»: лише імʼя й колір поточного простору (`POST /api/space-update`); теку міняти не можна. */
async function openSpaceEdit() {
  const cur = spaceNow();
  if (!cur) return;
  await askForm(
    () => spaceDialogHTML({ name: cur.name, color: cur.color }),
    {
      onMount: (form) => wireSpaceDialog(form, { mode: 'edit' }),
      focusBack: spaceDialogFocusBack,
      onSubmit: async (vals, ctl) => {
        const name = vals.name.trim();
        if (!name) { ctl.focus('name'); return t('spaceErrName'); }
        let saved;
        try { saved = await postForm('/api/space-update', { id: cur.id, name, color: vals.color }); }
        catch (e) {
          const field = spaceErrField(e.code);
          if (field) ctl.focus(field);
          return t(spaceErrKey(e.code));
        }
        applySpaceMeta(cur.id, saved);
        return undefined;
      },
    });
}

/** Нова назва й колір — у всі місця, що їх показують, БЕЗ перезавантаження макета (`render()` перезавантажив би рамку). */
function applySpaceMeta(id, { name, color }) {
  const patch = (x) => (x && x.id === id ? { ...x, name, color } : x);
  if (spacesResp?.spaces) spacesResp = { ...spacesResp, spaces: spacesResp.spaces.map(patch) };
  if (curTask?.space) curTask = { ...curTask, space: patch(curTask.space) };
  if (homeData?.space) homeData = { ...homeData, space: patch(homeData.space) };
  paintBar();
  if (homeOpen) paintHome();
}

/**
 * Колір поточного простору фарбує вікно: `data-space-color` на `<html>` (правила в `styles.css`), а `<meta name="theme-color">`
 * бере обчислений `--s0` (смуга вкладок). Невідомий колір — `space-1`. Кличе `paintBar`, тож усі шляхи зміни простору
 * (перемикання, діалог, розділ «Простір», перечитування реєстру) проходять тут; метa пишемо лише коли колір справді змінився.
 */
let spaceTint = null;
function paintSpaceColor() {
  const color = spaceColorToken(spaceNow()?.color);
  if (color === spaceTint) return;
  spaceTint = color;
  const root = document.documentElement;
  root.dataset.spaceColor = color;
  try {
    const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const hex = canvasHex(px, getComputedStyle(root).getPropertyValue('--s0').trim());
    if (hex) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', hex);
  } catch (e) { /* без canvas — лишається попередній колір смуги заголовка */ }
}

/** Нові вимикачі інструментів — у всі місця, що їх читають (смуга, ⌘K), без перезавантаження макета. */
function applySpaceTools(id, tools) {
  const patch = (x) => (x && x.id === id ? { ...x, tools } : x);
  if (spacesResp?.spaces) spacesResp = { ...spacesResp, spaces: spacesResp.spaces.map(patch) };
  if (curTask?.space) curTask = { ...curTask, space: patch(curTask.space) };
  if (homeData?.space) homeData = { ...homeData, space: patch(homeData.space) };
  paintBar();
}

/**
 * «Нова задача» на екрані «Задачі»: назва + id (з назви, поки його не правили руками) →
 * `POST /api/task-new {id, title, space}` → задача стає поточною, виходимо з екрана.
 * `space` називаємо ЯВНО (поточний): без нього сервер пішов би в простір з інтеграціями
 * (потік dev-pipeline ЛІГА) і завів би «особисту» задачу в реєстр компанії.
 * Перелік зайнятих id — з усіх просторів (`?all=1`): id унікальний на машині. Він може
 * приїхати вже після відкриття форми — вона перерахує id, а відправка його дочекається.
 * Етап Д: форма стоїть у клітинці сітки (`openNewTaskCard`), а не діалогом; тіло відправки — тут, щоб його читали обидві
 * частини однаково. `ctx` — `{sp, withRepo, taken, trashIds}`; повертає текст помилки чи `undefined`.
 * Перехід до створеної задачі — ВСЕРЕДИНІ відправки: картку могли закрити, не дочекавшись кінця (Esc до клону не діє, але
 * екран може піти геть), а задачу вже створено, і екран лишився б без переходу.
 */
async function createTask(vals, ctl, { sp, withRepo, taken, trashIds }, isLive = () => true) {
  const key = taskFormError(vals, await taken, trashIds);
  if (key) { ctl.focus(taskErrField(key)); return t(key); }
  /* `vcs` — лише зі значенням: порожнє поле (чи самі пробіли) ключа в тілі не лишає, і задача бере типовий `repo` модуля. */
  const repo = withRepo ? String(vals.repo ?? '').trim() : '';
  /* `tags` — лише коли поле непорожнє (клієнт ріже по комах, решту правил перевіряє сервер: `bad-tags`). */
  const tags = parseTags(vals.tags);
  const body = { id: vals.id, title: vals.title.trim(), space: sp.id, ...(repo ? { vcs: { repo } } : {}), ...(tags.length ? { tags } : {}) };
  /* Сервер клонує, лише коли в тілі є `vcs` (форма шле його тільки зі значенням поля; без `from`) або коли простір з
     інтеграціями має роль `vcs` — профільний `gitlab` (`_task_new_write`: `if gitlab or (vcs and adopt_src is None)`), і то
     ТАКОЖ у ЛІГА з явним `git-sync` та порожнім полем; без ролі клону нема (`taskCreateClones`, spaces-model.js). Лише такий
     запит триває хвилини — довга стеля (`taskPost`) і рядок про клон мають сенс тільки йому. Порожнє поле у звичайному
     просторі, простір без синку — миттєвий запит (`postForm`, 20 с) без жодних ознак. Довгому Esc і «Скасувати» не діють
     (запит однаково долетить і задача зʼявиться), тож форма мусить сказати, що вона жива. */
  const clones = taskCreateClones(sp, body);
  let made;
  const stopWait = clones ? showCreateWait(ctl.form) : null;
  try { made = await (clones ? taskPost(body) : postForm('/api/task-new', body)); }
  catch (e) {
    stopWait?.(true);
    const key2 = taskErrKey(e.code);
    const field = taskErrField(key2);
    if (field) ctl.focus(field);
    const why = requestErrText(e);
    /* Адресу, гілку й теку відхиляє `validate` модуля: загальний текст про адресу + причина сервера другим рядком (дані — як
       текст у слоті помилки, не розмітка). Решта відмов без свого ключа (коди каркаса й постачальника, коли тіло несло `vcs`;
       завжди — `check-timeout`/`module-error`/`vcs-error`): «Не вдалося: <причина>» без підсвітки. */
    if (key2 === 'taskErrVcsTarget') return why ? `${t(key2)}\n${t('taskErrWhy', why)}` : t(key2);
    return taskErrShowsReason(e.code, 'vcs' in body) ? t('errFailed', why) : t(key2);
  }
  stopWait?.(false);
  /* Клон міг тривати хвилини, а людина — піти: відкрила іншу задачу, змінила простір, зайшла в «Команду». Форма вже не жива —
     задачу створено, але НЕ перехоплюємо навігацію: ні скидання поточної задачі чи простору, ні `leaveHome`; лише тост. */
  if (!isLive()) {
    homeData = null;
    toast(t('taskCreatedBg', body.title));
    return undefined;
  }
  /* Нова задача — поточна: усе пер-задачне попереднього чуже. Простір відповіді
     порівнюємо з відомим, як у `switchTask`. `homeData` — застарілий (задачі в
     ньому ще нема), тож не показуємо його при наступному вході. */
  try {
    if (spaceChanged(sp.id, made.space)) await resetSpaceState();
    else await resetPerTaskState();
    homeData = null;
    currentTaskId = made.id; taskSwitchGen += 1;
    forgetGl();                            // кеш попередньої задачі не показуємо; статус питає `render()` після малювання
    await navigating(() => leaveHome());   // «задачу відкрито» — один запис ПІСЛЯ запису «Задачі» (інакше `sync()` у `leaveHome` переписав би його)
  } catch (e) { toast(t('errFailed', e.message)); }
  return undefined;
}

/** Підказка репозиторію: типовий `repo` з налаштувань увімкненого модуля ролі `vcs` (`GET /api/modules`); приїздить ПІСЛЯ
 *  відкриття (форма не чекає мережі), збій запиту — без підказки. Лише там, де є поле «Репозиторій». */
function mountRepoHint(form, sp, withRepo) {
  if (!withRepo) return;
  api(`/api/modules?space=${encodeURIComponent(sp.id)}`).then((r) => {
    const m = (r?.modules || []).find((e) => e.enabled === true && (e.roles || []).includes('vcs'));
    return m?.settings?.find((x) => x.key === 'repo')?.value || '';
  }).catch(() => '').then((hint) => {
    const field = form.querySelector('#tf-repo');
    /* Жива, а не «підключена»: на «Команді» чи в кошику форма законно відчеплена від DOM, але ще потрібна. */
    if (hint && field && newFormEl === form) field.setAttribute('placeholder', hint);
  });
}

/** Етап Д: картка «+» стає формою на місці. Жива `<form>` (`newFormEl`) тримається ПОЗА сіткою й вставляється в слот після
 *  кожної перемальовки (`mountNewForm`): сітка перемальовується через `innerHTML`, і набране інакше зникло б. */
async function openNewTaskCard() {
  const sp = spaceNow();
  if (!sp || homeEdit.newForm) return;
  /* Необовʼязкове поле «Репозиторій» (4a): лише у звичайному просторі з роллю `vcs`. У ЛІГА ціль синку живе в `tasks.json`
     (профіль задачі), тож форма там без поля. */
  const withRepo = hasVcs(sp) && !isLegacyVcs(sp);
  const taken = formApi('/api/tasks?all=1').then((r) => (r.tasks || []).map((x) => x.id)).catch(() => []);
  /* Ідентифікатори з кошика: їх займає запис кошика (повернення вимагає вільного id) — автопідстановка їх обходить. */
  const trashIds0 = (homeData?.trash || []).map((x) => x.id);
  const tpl = document.createElement('template');
  tpl.innerHTML = taskFormHTML({ inline: true, tags: true, ...(withRepo ? { repo: {} } : {}) }).trim();
  const form = tpl.content.firstChild;
  newFormEl = form;
  newFormCtx = { sp, withRepo, taken };
  wireTaskForm(form, { taken: taken.then((ids) => [...ids, ...trashIds0]) });
  /* Форма жива, поки вона — поточна форма відкритого екрана «Задачі». */
  const isLive = () => newFormEl === form && homeOpen && homePage === 'tasks';
  const ctl = makeFormCtl(form);
  let busy = false;
  form.addEventListener('input', () => ctl.error(''));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    busy = true; ctl.busy(true); ctl.error('');
    try {
      /* Кошик — на момент відправки, не відкриття: за цей час задачу могли видалити чи повернути. */
      const trashIds = (homeData?.trash || []).map((x) => x.id);
      const msg = await createTask(formValues(form.elements), ctl, { ...(newFormCtx ?? { sp, withRepo, taken }), trashIds }, isLive);
      if (msg) ctl.error(msg);
      else {
        // задачу створено: форма не лишається в схованому DOM
        if (newFormEl === form) resetHomeEdit();
        form.remove();
      }
    } catch (e) {
      ctl.error(t('errFailed', requestErrText(e)));
    } finally { busy = false; ctl.busy(false); }
  });
  form.addEventListener('click', (ev) => { if (ev.target.closest('[data-a="cancel"]') && !busy) closeNewTaskCard(); });
  homeEdit = { ...homeEdit, newForm: true, ask: null, ren: null };
  paintHomeLower();
  form.querySelector('#tf-title')?.focus({ preventScroll: false });
  mountRepoHint(form, sp, withRepo);
}

/** Закрити форму: картка «+» вертається, фокус — на неї. */
function closeNewTaskCard() {
  homeEdit = { ...homeEdit, newForm: false };
  newFormEl = null; newFormCtx = null;
  paintHomeLower();
  homeNode()?.querySelector('[data-th="newtask"]')?.focus({ preventScroll: true });
}

/**
 * «Мітки…» з меню картки «Моїх» (`data-th="tags"`, 4b-3): діалог з одним полем, заповненим поточними мітками задачі →
 * `POST /api/task-tags {id, tags}` (сервер сам знаходить простір, де лежить задача) → мітки в рядку екрана оновлюються на місці.
 * Мітки беремо з рядка `homeData.mine` (це те, що людина бачить на картці, включно з похідною міткою ЛІГИ): збереження
 * замінює їх власними. Помилка `bad-tags` — текст під полем, діалог лишається; будь-яка інша (задачу вилучено — 404, id у двох
 * просторах — 409, мережа) — тост, діалог закривається.
 * ⛔ Після збереження чистимо `pruneFilters`: прибрали останню задачу з вибраною міткою — фільтр без чипа лишив би екран
 * порожнім і невидимо для людини.
 */
async function editTaskTags(id) {
  /* Фаза И (Р2): «Мітки…» є й у дропдауні крошки задачі, поза екраном «Задачі» — тоді рядок із переліку поточного простору. */
  const row = (homeData?.mine || []).find((y) => y.id === id) || (curTaskList?.tasks || []).find((y) => y.id === id);
  if (!row) return;
  await askForm(() => tagsFormHTML({ value: (row.tags || []).join(', ') }), {
    /* Кнопки «Мітки» на картці вже нема: «Мітки…» відкривається з меню, тож фокус вертається на «⋯» картки. */
    focusBack: () => (homeOpen ? homeNode()?.querySelector(`.th-more[data-id="${CSS.escape(id)}"]`) : bar.querySelector('[data-dd="task"]')),
    onSubmit: async (vals, ctl) => {
      let saved;
      try { saved = await postForm('/api/task-tags', { id, tags: parseTags(vals.tags) }); }
      catch (e) {
        if (e.code === 'bad-tags') { ctl.focus('tags'); return t(taskErrKey(e.code)); }
        toast(t('errFailed', requestErrText(e)));
        return undefined;
      }
      /* Екран міг змінитись, поки запит летів (інший простір, перечитані дані): правимо ті дані, що є зараз, і лише рядок цієї задачі. */
      if (Array.isArray(saved?.tags) && curTaskList?.tasks) {
        curTaskList = { ...curTaskList, tasks: curTaskList.tasks.map((y) => (y.id === id ? { ...y, tags: saved.tags } : y)) };
      }
      if (homeReady() && Array.isArray(saved?.tags)) {
        homeData = { ...homeData, mine: homeData.mine.map((y) => (y.id === id ? { ...y, tags: saved.tags } : y)) };
        if (pruneFilters(homeUi, homeData)) saveHomeUi();
        if (homeOpen) paintHome();
      }
      return undefined;
    },
  });
}

/**
 * Ім'я дії (`data-act`) → функція. Делегація нижче кличе `BAR_ACTIONS[act]`
 * з `(val, el, ev)` — значенням контролу (`data-val`, де є), самим
 * DOM-елементом і подією. Тіла, перенесені зі старої смуги (`mode`, `view`,
 * `vp`, `publish`), лишають ЛОГІКУ й коментарі про вже виправлені баги без
 * змін — переписати їх заново означало б повернути ці баги.
 * Нові тіла (перемикання задачі, дії над ітерацією в її дропдауні, GitLab-
 * дропдаун, публікація-дропдаун) написані для Task 3, бо в старій смузі цих
 * контролів не було зовсім — їхня логіка складена з того, що вже робили
 * колишнє меню пілюлі (прибране у фазі И)/`#pp-newit`/`paintGitlab`/`#pp-copy` (перенесене СЮДИ, а не
 * звідти: `renderPanel()` — межа Task 4, її тіло не чіпаємо).
 */
/* ===== Панель «Коментарі» (0.26.0) ===== */

/** Де зараз живе коментатор: `'frame'` — рамка «Макета», `'overview'` — полотно «Огляду», `'flow'` — полотно «Флоу» (`flc`, Т-В10b).
 *  Єдиний вузол відповіді на це питання для коду коментарів (раніше скрізь стояв `mode === 'canvas'`). */
const cmtSurface = () => (mode !== 'canvas' ? 'frame' : canvasView === 'flow' ? 'flow' : 'overview');
/** Поверхня за ярликом джерела події коментатора: `src` ∈ 'frame' | 'canvas' (полотно «Огляду») | 'flow' (полотно «Флоу»). */
const surfaceOfSrc = (src) => (src === 'canvas' ? 'overview' : src);
/** Живий коментатор поточного виду або `null` (ще вантажиться / виду нема). */
function cmtLayer() {
  const s = cmtSurface();
  if (s === 'overview') return ovc.layer || null;
  if (s === 'flow') return flc?.layer || null;
  if (!frameCmtReady) return null;
  try { return frame.contentWindow?.CommentLayer || null; } catch (e) { return null; }
}
function cmtToolWanted() { return (cmtAim || cmtOpen) && !homeOpen; }   // C4
/** Інструмент коментатора поточного виду (`CommentLayer.tool()`, поправка 19) або `null`. Читаємо в `paintComments`, куди
 *  сходяться `ready`/`mode`/`change`, перемикання виду, відкриття панелі й втрата шару, — тож він ніколи не застаріває. */
function readTool(L) {
  try {
    const v = L && typeof L.tool === 'function' ? L.tool() : null;
    return v && Array.isArray(v.modes) ? { mode: String(v.mode), freeze: !!v.freeze, modes: v.modes.slice(), canFreeze: !!v.canFreeze } : null;
  } catch (e) { return null; }
}
/** Текст банера `__clDown` у рамці (коментатор не піднявся) — у панель, щоб людина бачила причину. */
function cmtDown() {
  if (cmtSurface() !== 'frame') return null;
  try { return frame.contentDocument?.getElementById('cl-down')?.textContent || null; } catch (e) { return null; }
}
/* Клік повз питання в картці — «ні» (етап В). Capture: спрацює раніше за будь-який інший клік, що перемалює панель, а клік по
   іншій кнопці картки після цього відпрацює як звичайно. Клік у макеті (iframe) сюди не долітає — питання лишається,
   нічого не видаляючи. */
document.addEventListener('click', (ev) => {
  if (cmtDelAsk && !ev.target.closest?.('.cmt-acts--cfm')) { cmtDelAsk = null; paintComments(); }
  if (cmtReplyDelAsk && !ev.target.closest?.('.cmt-reply .cfm')) { cmtReplyDelAsk = null; paintComments(); }
}, true);
/* Клік у макет — це клік в iframe: до `document` він не долітає, зате вікно оболонки втрачає фокус. Фокус пішов у рамку —
   питання знімається, нічого не видаляючи (та сама ідея, що в поповері `ask.js`). */
window.addEventListener('blur', () => setTimeout(() => {
  if (cmtDelAsk && document.activeElement?.tagName === 'IFRAME') { cmtDelAsk = null; paintComments(); }
  if (cmtReplyDelAsk && document.activeElement?.tagName === 'IFRAME') { cmtReplyDelAsk = null; paintComments(); }
}, 0));
/** Зняти питання «Видалити назавжди?»; `refocus` — повернути фокус на кошик тієї картки (Esc, «Скасувати»), а не лишати на `body`. */
function closeDelAsk(refocus) {
  const id = cmtDelAsk;
  cmtDelAsk = null;
  paintComments();
  if (refocus && id) {
    /* Т-В20b: у рядку дії видно лише над ним чи при `:focus-within` — спершу сам рядок, тоді кошик (інакше `focus()` на схованій кнопці мовчить). */
    cmtEl.querySelector(`.cmt-row[data-cid="${CSS.escape(id)}"]`)?.focus();
    cmtEl.querySelector(`[data-act="cmtdel"][data-val="${CSS.escape(id)}"]`)?.focus();
  }
}
/** Зняти питання «Видалити відповідь?»; `refocus` — фокус назад на кошик тієї відповіді. */
function closeReplyDelAsk(refocus) {
  const key = cmtReplyDelAsk;
  cmtReplyDelAsk = null;
  paintComments();
  if (refocus && key) cmtEl.querySelector(`[data-act="cmtrdel"][data-val="${CSS.escape(key)}"]`)?.focus();
}
let cmtRestoringFocus = false;
function paintComments() {
  const L = cmtLayer();
  const html = cmtOpen && !homeOpen ? commentsPanelHTML({ snapshot: cmtSnap, query: cmtQuery, selectedId: cmtSel,
    editingId: cmtEditing, delAsk: cmtDelAsk, expanded: cmtExpanded, teamDown: cmtTeamDown,
    rows: true, searching: cmtSearching || cmtQuery !== '', markHTML: agentMarkSlot, pageTitle: (c) => { const tg = pinTarget(c); return tg ? agentLookup.pageTitle(tg.page) : ''; },
    agentState: (c) => (repliesOf(c).at(-1)?.agent === true ? 'ask' : 'idle'),   // flow-2c: Т-В20b — рядковий вигляд v6 (DВ10)
    fresh: cmtFresh, down: cmtSnap ? null : cmtDown(),
    adding: noTeamComments() ? undefined : addPressed(aimShown()),   // 0.42: «+» (без командного каналу кнопки нема)
    pinHTML: cmtRowPin,   // спека пінів 4: номер рядка — бульбашка ДС (модуль виду їде в превʼю й ДС не імпортує)
    replyFieldHTML: cmtReplyField,
    threads: cmtThreads, replying: cmtReplying, replyEdit: cmtReplyEdit, replyDelAsk: cmtReplyDelAsk,
    isOwnReply, canDeleteReply, repliesOff: (c) => repliesOff(c, L), repliesDown: cmtSnap ? repliesBanner(L) : null }) : '';
  cmtTool = cmtToolWanted() ? readTool(cmtLayer()) : null;   // C4: режими коментатора — поки панель відкрита або приціл ввімкнено
  /* Фокус і каретку поля пошуку / редагування — назад після перезапису (той самий прийом, що в `paintInsp`). */
  const act = document.activeElement;
  const cfmSel = act && cmtEl.contains(act) && act.closest('.cmt-acts--cfm')
    ? `.cmt-acts--cfm .${act.classList.contains('cfm-yes') ? 'cfm-yes' : 'cfm-no'}`
    : (act && cmtEl.contains(act) && act.closest('.cmt-reply .cfm') ? `.cmt-reply .cfm .${act.classList.contains('cfm-yes') ? 'cfm-yes' : 'cfm-no'}` : null);   // фокус на кнопці питання «Видалити назавжди?» / «Видалити відповідь?»
  /* Поле відповіді (ДС, за `data-reply-for`) / правки відповіді (за `data-val` = `cid|rid`): їх кілька на панелі. */
  const rSel = !act || !cmtEl.contains(act) ? null
    : act.classList.contains('ds-reply__ta') ? `.ds-reply[data-reply-for="${CSS.escape(act.closest('.ds-reply')?.dataset.replyFor || '')}"] .ds-reply__ta`
      : act.classList.contains('cmt-redit') ? `.cmt-redit[data-val="${CSS.escape(act.dataset.val || '')}"]` : null;
  const keep = act && cmtEl.contains(act) && (act.id === 'cmt-q' || act.classList.contains('cmt-edit') || rSel)
    ? { sel: rSel || (act.id === 'cmt-q' ? '#cmt-q' : '.cmt-edit'), range: [act.selectionStart, act.selectionEnd] }
    : (cfmSel ? { sel: cfmSel, range: [0, 0] }
      : (act && cmtEl.contains(act) && act.classList.contains('cmt-row') ? { sel: `.cmt-row[data-cid="${CSS.escape(act.dataset.cid || '')}"]`, range: [0, 0] } : null));   // Т-В20b: фокус на самому рядку (Enter/↑/↓) переживає перемальовку
  const top = cmtEl.querySelector('.cmt-body')?.scrollTop || 0;
  cmtEl.hidden = !html;
  const wasWith = document.body.classList.contains('with-cmt');
  document.body.classList.toggle('with-cmt', !!html);
  /* Панель стискає полотно БЕЗ події `resize` вікна, а коментатор «Огляду» міряє габарит лише на ній: стара ширина
     збивала б переліт до піна (центр — не центр видимого полотна). */
  if (wasWith !== !!html && cmtSurface() === 'overview') ovc.remeasure();
  else if (wasWith !== !!html && cmtSurface() === 'flow') flc?.remeasure();   // `#flow-root` теж стиснуто панеллю без `resize` вікна
  cmtPainting = true;
  try { cmtEl.innerHTML = html; } finally { cmtPainting = false; }
  if (html) mountMarks(cmtEl); else disposeAgentMarks(cmtEl);   // Т-В20b: марка агента в рядках — слот, оживає після кожного запису
  for (const ta of cmtEl.querySelectorAll('.ds-reply[data-open] .ds-reply__ta')) growReply(ta);   // довга чернетка в нефокусованому полі: після перемальовки висота скидається — підганяємо знову
  const body = cmtEl.querySelector('.cmt-body');
  if (body && top) body.scrollTop = top;
  /* Чернетка редагування: шаблон малює textarea зі ЗБЕРЕЖЕНИМ текстом, а знімок коментатора приходить і сам (збереження
     піна, збагачення) — без цього набране мовчки поверталось би до старого. Тримаємо в `cmtDraft` (оновлює `input`). */
  if (cmtEditing && cmtDraft != null) { const ed = cmtEl.querySelector('.cmt-edit'); if (ed) ed.value = cmtDraft; }
  /* Те саме для правки відповіді (чернетку поля відповіді малює сам `cmtReplyField`). */
  if (cmtReplyEdit && cmtReplyEditDraft != null) { const ed = cmtEl.querySelector('.cmt-redit'); if (ed) ed.value = cmtReplyEditDraft; }
  if (keep) {
    const el = cmtEl.querySelector(keep.sel);
    cmtRestoringFocus = true;   // повернутий перемальовкою фокус — не «вхід у поле» (`focusin` панелі його ігнорує: Esc не мусить знову розгортати поле)
    try { el?.focus(); } finally { cmtRestoringFocus = false; }
    try { el?.setSelectionRange(...keep.range); } catch (e) {}
  }
  if (cmtSel) cmtEl.querySelector(`[data-cid="${CSS.escape(cmtSel)}"]`)?.scrollIntoView({ block: 'nearest' });
  paintPinStates();   // піни сторінки — той самий стан, що панель: нові, «агент чекає», вибраний
  agentRefresh();   // Т-В20 (правило 5): знімок коментарів змінився — пігулка, панель «Агент» і бейджі беруть свіже (мемоїзація за `cmtSnap`)
}
/**
 * Іконка рядка «Коментарів» — номер піна бульбашкою ДС (спека пінів 4), тон як у піна на сторінці: вирішений — `done`, агент чекає
 * відповіді — `ask`, новий (розділ «Нове») чи «AI» — `ink`, інакше `paper`; «AI» — силует логотипа, як його пін. Номера нема — плитка з літерою, як було.
 */
function cmtRowPin(c, fresh) {
  if (!c || !Number.isInteger(c.n) || c.n < 1) return '';
  const agent = audOf(c) === 'local';
  const tone = c.status === 'resolved' ? 'done' : c.status === 'open' && repliesOf(c).at(-1)?.agent === true ? 'ask' : fresh || agent ? 'ink' : 'paper';
  return bubbleHTML({ n: c.n, tone, agent });
}
/** Поле відповіді «Коментарів» — поле ДС (спека пінів 4): чернетка з `cmtReplyDraft`, відкрите, поки `cmtReplying`; клавіші й кнопки —
 *  `attachReplyField` на `cmtEl` (⌘↵ / Ctrl+↵, як було). Підказки під полем нема (рішення власника 04.12.2026). */
function cmtReplyField(c, open) {
  return replyFieldHTML({ id: c.id, value: cmtReplyDraft.get(c.id) || '', open, placeholder: t('cmtReplyPh'), sendLabel: t('cmtReplySend'),
    cancelLabel: t('cmtCancel') });
}
/** Імʼя автора цього вікна — те, що пише коментатор (той самий origin); нема — «мого» нема (поправка 15). */
const myName = () => { try { return localStorage.getItem('comment-layer:user') || ''; } catch (e) { return ''; } };
const cmtSeenKey = () => seenKey(spaceNow()?.id, currentTaskId);
function loadSeen(key) { try { return readSeen(localStorage.getItem(key)); } catch (e) { return null; } }
function saveSeen(key, set) { try { localStorage.setItem(key, writeSeen(set)); } catch (e) {} }
/** Причина падіння командного з комбінованого сховища шару (`DeaiDualStore.teamDown`), або `null`. */
function readTeamDown(L) { try { const v = L && L.store && L.store.teamDown; return typeof v === 'string' && v ? v : null; } catch (e) { return null; } }
/** Причина, з якої відповіді командного каналу недоступні (`DeaiDualStore.repliesDown`; `'no-replies-schema'` — у базі нема таблиці), або `null`. */
function readRepliesDown(L) { try { const v = L && L.store && L.store.repliesDown; return typeof v === 'string' && v ? v : null; } catch (e) { return null; } }
/** Чи командний канал уміє відповіді: `true`/`false`; сховище без `supportsReplies` (не комбіноване) — `null` (невідомо — не блокуємо). */
function readSupportsReplies(L) {
  try {
    const st = L && L.store, f = st && st.supportsReplies;
    /* Поки командна частина не прочиталась (`store.ready`), «не підтримує» — ще невідомо: адаптер виставляє це по готовності. */
    return typeof f === 'function' && storeIsReady(st) ? !!f.call(st, 'project') : null;
  } catch (e) { return null; }
}
/** Чи сховище вже готове (`store.ready` виконано); перше звернення чекає на нього й перемальовує панель. */
const cmtStoreReady = new WeakMap();
function storeIsReady(st) {
  const v = cmtStoreReady.get(st);
  if (v !== undefined) return v;
  cmtStoreReady.set(st, false);
  const done = () => { cmtStoreReady.set(st, true); paintComments(); };
  try { Promise.resolve(st.ready).then(done, done); } catch (e) { cmtStoreReady.set(st, true); }
  return false;
}
/** Чому під цим коментарем не можна відповісти: рядок-причина чи `null`. Локальний — завжди можна. Командний при недоступних відповідях
 *  ховає поле й кнопку: адаптер без таблиці/підтримки мовчки ВІДКИДАЄ відповіді, тож це єдиний запобіжник від «відповів у порожнечу». */
function repliesOff(c, L = cmtLayer()) {
  if (!c || audOf(c) !== 'project') return null;
  if (readRepliesDown(L) || readSupportsReplies(L) === false) return t('cmtRepliesOff');
  return null;
}
/** Смуга «відповіді команди недоступні» — текст причини або `null` (команди нема / вона впала, і так є смуга `teamDown`). */
function repliesBanner(L) {
  if (noTeamComments() || cmtTeamDown) return null;
  const down = readRepliesDown(L);
  if (down) return down === 'no-replies-schema' ? t('cmtRepliesNoSchema') : down;
  return readSupportsReplies(L) === false ? t('cmtRepliesNoModule') : null;
}
/** Права на відповіді в Deai: змінити — лише свою (не агента), видалити — будь-яку. Коментар-батько відповіді — за її id у знімку. Поки `repliesOff(батько)` — відповіді лише читаємо: адаптер не пише (правка зависла б, видалення не дійшло б
 *  до сервера, і відповідь зʼявилась би знову), тож кнопок немає. */
const parentOfReply = (r) => (r && cmtSnap?.comments?.find((c) => c && Array.isArray(c.replies) && c.replies.some((x) => x && x.id === r.id))) || null;
const repliesWritable = (r) => { const c = parentOfReply(r); return !!c && repliesOff(c) == null; };
const isOwnReply = (r) => !!r && !r.agent && !!myName() && r.author === myName() && repliesWritable(r);
const canDeleteReply = (r) => !!r && repliesWritable(r);
/** Ключ `"cid|rid"` → `[cid, rid]`. */
const splitReplyKey = (k) => { const i = String(k).indexOf('|'); return i < 0 ? [String(k), ''] : [String(k).slice(0, i), String(k).slice(i + 1)]; };
const replyOf = (cid, rid) => { const c = cmtSnap?.comments?.find((x) => x && x.id === cid); return c && Array.isArray(c.replies) ? c.replies.find((r) => r && r.id === rid) || null : null; };
/** Усі id знімка — коментарів І їхніх відповідей: «зʼявилось» (`arrived`) рахується й для відповідей. */
function snapIds(all) {
  const s = new Set();
  for (const c of all) { if (!c) continue; s.add(c.id); if (Array.isArray(c.replies)) for (const r of c.replies) if (r && typeof r.id === 'string') s.add(r.id); }
  return s;
}
/** Маркер «бачив» відповідей без команди: окремий від головного (`dc-seen:`), бо головний не пишемо, поки команди нема чи вона впала
 *  (інакше колеги, що зʼявляться пізніше, залили б «Нове»), а відповідь агента на ЛОКАЛЬНИЙ пін мусить бути новиною й тоді. */
const cmtReplySeenKey = () => replySeenKey(spaceNow()?.id, currentTaskId);
/** Усе «бачене» для `isNew`: головний маркер (з базою, коли команда жива) ∪ маркер відповідей (база — лише відповіді). */
function cmtSeenSet(news) {
  const key = cmtSeenKey(), rkey = cmtReplySeenKey();
  let main = loadSeen(key);
  let rep = loadSeen(rkey);
  /* Командного нема (впав чи не заведений) — знімок без команди порожній: базова лінія з нього зробила б «новими» усіх колег,
     коли команда повернеться. Головний маркер лишаємо незаданим: першим базовим стане перший справжній знімок команди. */
  if (!main) {
    if (!cmtTeamDown && !noTeamComments()) { main = baseline(news); saveSeen(key, main); }
    else {
      main = baseline(news.filter((c) => !c.parent));
      if (!rep) { rep = baseline(news.filter((c) => c.parent)); saveSeen(rkey, rep); }
    }
  }
  return rep ? new Set([...main, ...rep]) : main;
}
/** Посунути маркер(и) «бачив»: головний, коли він є; маркер відповідей — коли він у ходу чи головного ще нема. */
function cmtMarkSeen(ids) {
  const key = cmtSeenKey(), rkey = cmtReplySeenKey();
  const main = loadSeen(key), rep = loadSeen(rkey);
  if (main) saveSeen(key, markSeen(main, ids));
  if (rep || !main) saveSeen(rkey, markSeen(rep || new Set(), ids));
}
/** Свіжість локальних (Б2.1): комбіноване сховище перечитує локальні піни з диска (їх міг дописати Claude).
 *  Під екраном «Задачі» — тиша: макет схований, а вихід (`leaveHome` → `render()`) однаково перезавантажує рамку. */
const cmtRefreshLocal = () => { if (homeOpen) return; try { const st = cmtLayer()?.store; (st?.refreshLocal || st?.refresh)?.call(st)?.catch?.(() => {}); } catch (e) {} };   // читання не вдалось — вкладка лишає своє, наступний focus прочитає знову
/** Знімок коментатора поточного виду змінився: маркер, свіжі, число острівця, дерево, тост. */
let cmtNewsTask = null;
let cmtNewsPagesKey = '{}';
/** Піни (спека пінів 2.5): «нові» для тону піна з останнього `cmtNewsUpdate` — коментарі, які самі чи відповідь на які нові для тебе.
 *  Позначене «баченим» при відкритій панелі сюди не йде — воно лишається новим через `cmtFresh`, поки панель відкрита (рядки «Нове»). */
let pinNews = new Set();
/** flow-2c: Т-В21-fix (I-2) — «нове» для бейджа C і маркера «Коментарів»: командні коментарі й відповіді на КОМАНДНІ. Відповіді на піни агента — справа пігулки «Агент» (гасить їх розгортання картки). */
const cmtTeamNews = (list, all) => {
  const aud = new Map(all.map((c) => [c && c.id, audOf(c)]));
  return list.filter((c) => !c.parent || aud.get(c.parent) === 'project');
};
/** `pinNews` зі списку нових: без позначених «баченими» при відкритій панелі (їх тримає `cmtFresh`), відповідь — за піном-батьком. */
function cmtPinNewsOf(fresh, all) {
  const marked = new Set(cmtOpen ? cmtTeamNews(fresh, all).map((c) => c.id) : []);
  return new Set(fresh.filter((c) => !marked.has(c.id)).map((c) => c.parent || c.id));
}
/** Той самий `pinNews` зі знімка «зараз»: після відкриття/закриття панелі (маркер «бачив» посунувся, `cmtOpen` змінився). */
function cmtPinNewsRefresh() {
  const all = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtSnap.comments : null;
  if (!all || !currentTaskId) return new Set();
  const news = newsItems(all);
  const seen = cmtSeenSet(news);
  return cmtPinNewsOf(news.filter((c) => isNew(c, seen, myName())), all);
}
function cmtNewsUpdate() {
  agmPinsMoved();   // «Тут»: новий пін агента після перемикання лягає в пачку
  if (cmtNewsTask !== currentTaskId) { cmtNewsTask = currentTaskId; cmtFresh.clear(); cmtPrevIds = null; dropNotice('cmt-news'); cmtReplyReset(); }
  const all = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtSnap.comments : null;
  if (!all || !currentTaskId) { pinNews = new Set(); cmtNewsN = 0; cmtNewsPages = {}; cmtNewsTree(); return; }
  const news = newsItems(all);   // командні коментарі + відповіді на відкриті коментарі будь-якого каналу
  const seen = cmtSeenSet(news);
  const fresh = news.filter((c) => isNew(c, seen, myName()));
  const came = arrived(cmtPrevIds, fresh);
  cmtPrevIds = snapIds(all);
  const freshTeam = cmtTeamNews(fresh, all);
  pinNews = cmtPinNewsOf(fresh, all);
  if (cmtOpen) {
    for (const c of freshTeam) cmtFresh.add(c.id);
    if (freshTeam.length) cmtMarkSeen(freshTeam.map((c) => c.id));   // відповіді на піни агента «Коментарі» не бачили — їх гасить картка в «Агенті»
    cmtNewsN = 0; cmtNewsPages = {};
    cmtNewsTree();
    return;
  }
  cmtNewsN = freshTeam.length;
  cmtNewsPages = newsByPage(fresh);
  cmtNewsTree();
  if (came.length) newsToast(came);
}
/**
 * Стан пінів шару поточного виду (спека пінів 2.5): нові — `pinNews` і `cmtFresh` (рядки «Нове» відкритої панелі; відповідь — за
 * її піном), агент чекає — відкриті, остання відповідь яких від агента, вибраний — `cmtSel`. Щоразу ПОВНИЙ стан: шар сам міняє лише
 * класи наявних пінів. Шар без `setPinState` (старий бандл) — тиша.
 */
function paintPinStates() {
  const L = cmtLayer();
  if (!L || typeof L.setPinState !== 'function') return;
  const all = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtSnap.comments.filter(Boolean) : [];
  const pinOf = new Map();
  for (const c of all) { pinOf.set(c.id, c.id); for (const r of repliesOf(c)) if (typeof r.id === 'string') pinOf.set(r.id, c.id); }
  const fresh = new Set([...pinNews].filter((id) => pinOf.has(id)));   // як `cmtFresh`: id чужого виду чи видаленого коментаря не світить нічого
  for (const id of cmtFresh) if (pinOf.has(id)) fresh.add(pinOf.get(id));
  const ask = all.filter((c) => c.status === 'open' && repliesOf(c).at(-1)?.agent === true).map((c) => c.id);
  const tones = agm && agm.way() === 'inside' ? pinTones({ pending: agm.state.batch.pending, turns: agm.state.batch.turns, last: agm.state.batch.last, local: all.filter((c) => audOf(c) === 'local').map((c) => c.id) }) : { batch: [], work: [], done: [] };   // B2b: тони «Тут»; без агента списки порожні — піни такі, як були
  try { L.setPinState({ fresh: [...fresh], ask, selected: cmtSel, ...tones }); } catch (e) { /* шар рамки зник між перевіркою й викликом */ }
}
/** Число «нових» у дереві сторінок — перемальовуємо дерево лише коли воно справді змінилось. */
function cmtNewsTree() {
  const k = JSON.stringify(cmtNewsPages);
  if (k === cmtNewsPagesKey) return;
  cmtNewsPagesKey = k;
  if (curTask) renderPanel();
}
/** Тост про нову відповідь (0.35): автор і номер піна-батька; «Показати» відкриває панель, вибирає батька й розгортає його гілку. */
function replyNewsToast(r) {
  const par = cmtSnap?.comments?.find((c) => c && c.id === r.parent);
  notice('cmt-news', t('cmtReplyToast', r.author || '—', par ? par.n : '—'), [{
    act: 'cmtshownew', label: t('cmtShowNew'),
    run: () => {
      dropNotice('cmt-news');
      /* Т-В20b (DВ9): відповідь на пін агента поточної ітерації — картка в «Агенті»; решта — рядок у «Коментарях». */
      if (par && par.scope === 'current' && panelForPin(par) === 'agent') {
        cmtMarkSeen(repliesOf(par).map((r) => r.id)); cmtNewsUpdate();   // «Коментарі» не відкриваємо — їхнє «бачив» тут ставимо самі (лише відповіді цього піна)
        openPinInAgent(`pin:${par.id}`);
        return;
      }
      cmtQuery = ''; cmtSearching = false;   // пошук міг сховати батька; поле очищає перемальовка
      if (par && par.scope === 'earlier') cmtExpanded.earlier = true;   // батько в згорнутому «З попередніх ітерацій»
      setCommentsOpen(true); cmtSel = r.parent; cmtThreads.add(r.parent); paintComments(); showComment(r.parent);
    },
  }]);
}
function newsToast(came) {
  const comments = came.filter((c) => !c.parent);
  if (!comments.length) { replyNewsToast(came[came.length - 1]); return; }   // самі відповіді — тост про відповідь; коментарі — як було
  const last = comments[comments.length - 1];
  notice('cmt-news', comments.length === 1 ? t('cmtNewToast', last.author || '—') : t('cmtNewToastN', comments.length), [{
    act: 'cmtshownew', label: t('cmtShowNew'),
    /* Новини — завжди командні: «Коментарі» і рядок цього коментаря (Т-В20b: вкладок фільтра нема). */
    run: () => { dropNotice('cmt-news'); cmtQuery = ''; cmtSearching = false; setCommentsOpen(true); cmtSel = last.id; showComment(last.id); },
  }]);
}
/** «Показати» (0.39.1): коментатор показує пін у ЦЬОМУ документі; `false` — пін живе в іншій ітерації чи на іншій сторінці
 *  (`focus` лише скролить до елемента, якого тут нема). Тоді йдемо туди тими самими кроками, що й клік користувача
 *  (дропдаун ітерації, рядок дерева сторінок), а показ доводить новий коментатор на своєму `ready`. */
function showComment(id) {
  cmtSel = id;
  if (cmtSurface() === 'flow') { showCommentInFlow(id); return; }
  const L = cmtLayer();
  const shown = L ? L.focus(id) : undefined;
  paintComments();
  if (cmtSurface() !== 'frame') return;
  /* Рамка ще вантажиться (`L` нема), а показ уже чекає: клік може бути по новій цілі — розбираємо її й нижче. */
  if (shown !== false && !(cmtPending && !L)) return;
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  const tg = c ? commentTarget(c) : null;
  if (!tg) return;   // нерозбірлива ціль чи нема знімка: як і раніше — мовчки
  if (cmtPending && tg.it === cmtPending.it && tg.page === cmtPending.page) {   // другий клік до тієї ж цілі: новий id, свіжий відлік
    cmtPending.id = id;
    if (cmtPending.armed) cmtPendingTimer();
    return;
  }
  if (tg.it === picked && tg.page === pickedPage) return;   // та сама сторінка: пін не знайдено, більше нічого зробити
  goToComment(id, tg);
}
/** «Показати» на полотні «Флоу» (Т-В10c): (а) ПОТОЧНИЙ флоу (`flowId`, живий — навіть коли полотно ще перемальовується) — рішення за кадрами при t = 1 (`cardsOfPin`): шар летить
 *  до піна; кадра ще чи вже нема (рядок стану не міряється, `openFlow` щойно призначив `flowId`) — показ чекає `flowCmtApply` після `render`, вузол попередньо розгортається;
 *  (б) лише ІНШИЙ флоу, що показує сторінку піна (`flowsShowing`): відкриваємо його, показ доводить `flowCmtApply` на `render`;
 *  (в) сторінки нема в жодному флоу (чи кадр так і не зʼявився) — «Макет» (`goToComment`, 0.39.1). Віртуальні `__draft`/`__loose` у `parsed.flows` нема: відкрите полотно вирішують кадри. */
function showCommentInFlow(id) {
  flowCmtDrop();
  paintComments();
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  if (!c || !flowView) return;
  if (flowRendered() && cardsOfPin(c, flowView.kit().framesAt(1)).length) { cmtLayer()?.focus(id); return; }
  const flat = flattenPages(panelPages).filter((f) => f.kind !== 'folder');
  const parsed = readFlows(flowRaw, flat.map((f) => ({ id: f.page.id, name: f.page.name })));
  const hits = flowsShowing(parsed, pinTarget(c), flowId);
  const mine = hits.find((h) => h.flowId === flowId);
  const other = mine ? null : hits[0];
  const hit = mine || other;
  if (hit) {
    flowCmtPending = { id, flowId: hit.flowId, ref: hit.ref, unfolded: false, gen: taskSwitchGen, timer: setTimeout(flowCmtDrop, 6000) };
    if (other) openFlow(other.flowId); else flowCmtApply();   // свій флоу: уже намальований — довести одразу, ще вантажиться — доведе `render`
    return;
  }
  const tg = commentTarget(c);
  if (tg) goToComment(id, tg);
}
/** Полотно показує саме той флоу, який оболонка має відкритим (`flowId`): `openFlow` призначає `flowId` синхронно, а полотно перемальовується пізніше. */
function flowRendered() { return !!flowView && flowView.kit().flow()?.id === flowId; }
/** Відкладений показ у «Флоу»: `{ id, flowId, ref, unfolded, gen, timer }` — живе до `render` потрібного флоу, 6 с, зміни задачі чи переходу деінде. */
let flowCmtPending = null;
function flowCmtDrop() { if (flowCmtPending) { clearTimeout(flowCmtPending.timer); flowCmtPending = null; } }
/** Полотно «Флоу» перемальовано (після `flc.rebuild()`), шар готовий чи розгорнуто вузол: довести відкладений показ, якщо відкрито той флоу.
 *  Кадра піна нема навіть на намальованому флоу: раз розгортаємо вузол (`unfold`), і якщо кадра так і нема — «Макет». */
function flowCmtApply() {
  const p = flowCmtPending;
  if (!p) return;
  if (p.gen !== taskSwitchGen || cmtSurface() !== 'flow') { flowCmtDrop(); return; }
  if (flowId !== p.flowId || !flowRendered()) return;   // проміжна перемальовка попереднього флоу, потрібний ще вантажиться
  const L = cmtLayer();
  if (!L) return;                                       // шар ще не готовий: `ready` повторить
  const c = cmtSnap?.comments?.find((x) => x && x.id === p.id);
  if (!c) { flowCmtDrop(); return; }
  if (!cardsOfPin(c, flowView.kit().framesAt(1)).length) {
    if (!p.unfolded) { p.unfolded = true; flowView.unfold(p.ref, true).then(() => { if (flowCmtPending === p) flowCmtApply(); }).catch(() => {}); return; }
    flowCmtDrop();
    const tg = commentTarget(c);
    if (tg) goToComment(p.id, tg);
    return;
  }
  if (L.focus(p.id) === false) return;                  // шар створено, але ще не готовий (чи піна в ньому нема): `ready`/`change` повторить, 6 с — межа
  flowCmtDrop();
  cmtSel = p.id;
  paintComments();
}
/** Пін, який шар справді малює на полотні: відкритий і з поточного скоупу ітерації (`_placeCanvasPins`: `status === 'open' && _inScope`; у знімку `scope === 'current'`).
 *  Вирішені й піни ранніх/чужих ітерацій на полотні не стоять — у кластер вони не входять (DВ9: «хоч один командний пін У КЛАСТЕРІ»). */
const pinOnLayer = (x) => !!x && x.status === 'open' && x.scope === 'current';
/** Лічильник-кластер на кадрі (DВ9; «Огляд» і «Флоу» — одне правило): рахуємо лише піни, які шар справді малює (`pinOnLayer`), на цьому кадрі;
 *  хоч один командний — «Коментарі», інакше «Агент». Відкриті «Коментарі» не перемикаємо. */
function clusterPanel(card) {
  if (cmtOpen) return;
  const pins = (cmtSnap?.comments || []).filter((x) => pinOnLayer(x) && cardsOfPin(x, [card]).length);
  if (panelForPins(pins) === 'comments') setCommentsOpen(true); else openPinInAgent(null);
}
/** DВ9: відкрити панель «Агент» і розгорнути картку `key` (`pin:<id>`; `null` — просто відкрити). Картки пінів дають джерела `pin`/`team` (`agentSources`, Т-В20). */
function openPinInAgent(key) {
  openAgent(key ? { focus: key } : {});
}
/** Відкладений показ `{ id, it, page, gen, armed, timer }`: живе до `ready` НОВОГО кадру, 6 с від початку його завантаження,
 *  перехід деінде чи зміну задачі. `armed` — кадр уже призначено (`applyMode`): старий документ його не зʼїсть. */
let cmtPending = null, cmtGoSeq = 0;
function cmtPendingDrop() { if (cmtPending) { clearTimeout(cmtPending.timer); cmtPending = null; } }
function cmtPendingTimer() {
  if (!cmtPending) return;
  clearTimeout(cmtPending.timer);
  const p = cmtPending;
  p.timer = setTimeout(() => { if (cmtPending === p) cmtPending = null; }, 6000);
}
/** `applyMode` щойно призначив адресу рамки: якщо це кадр того, до чого йдемо, — озброюємо показ і заводимо відлік. */
function cmtPendingArm() {
  const p = cmtPending;
  if (!p || p.gen !== taskSwitchGen || picked !== p.it || pickedPage !== p.page) return;
  p.armed = true;
  cmtPendingTimer();
}
async function goToComment(id, tg) {
  const gen = taskSwitchGen, seq = ++cmtGoSeq;
  /* Сторінка мусить існувати в цілі ДО того, як чіпаємо вибір: дерево тієї ж ітерації теж свіже (сторінка могла зʼявитись). */
  let pages = null;
  try { pages = (await api(`/api/iteration-pages?it=${encodeURIComponent(tg.it)}`)).pages || []; } catch (e) { return; }
  if (gen !== taskSwitchGen || seq !== cmtGoSeq) return;   // новіший клік чи інша задача
  if (!(curTask?.iterations || []).some((x) => x.id === tg.it)
      || !flattenPages(pages).some((f) => f.kind !== 'folder' && f.page.id === tg.page)) { toast(t('cmtGoGone')); return; }
  cmtPendingDrop();
  cmtPending = { id, it: tg.it, page: tg.page, gen, armed: false, timer: null };
  /* Той самий перехід, що й Назад/Вперед: `goTo` ставить ітерацію/сторінку й робить один `render()`; «ще актуально» — як було. Запис
     стека — жетоном (це клік людини). */
  await navigating(() => goTo({ ...curLoc(), it: tg.it, p: tg.page, st: null, h: null, m: null, v: null },
    { stillWanted: () => gen === taskSwitchGen && seq === cmtGoSeq }));
}
/** Кадр коментатора (знову) готовий чи змінив знімок: довести відкладений показ або відкинути, якщо кадр не той. */
function cmtPendingApply() {
  const p = cmtPending;
  if (!p) return;
  if (p.gen !== taskSwitchGen || picked !== p.it || pickedPage !== p.page) { cmtPendingDrop(); return; }
  if (!p.armed) return;   // посилка ще старого документа
  const L = cmtLayer();
  if (!L || L.focus(p.id) === false) return;   // пін ще не приїхав (командний канал) — наступний `change` спробує знову
  cmtPendingDrop();
  cmtSel = p.id; paintComments();
}
function setCommentsOpen(on) {
  on = !!on;
  if (on && noTeamComments()) return;   // flow-2c: Т-В21-fix2 — без командного каналу панелі «Коментарі» нема (вкладений `setCommentsOpen(false)` з `paintIsland`)
  if (on) closeModTool();   // права панель одна: коментарі витісняють інструмент модуля
  if (on) closeHistory();   // …і історію ітерації
  if (on) closeAgent();     // …і панель «Агент»
  /* Інспектор і коментарі — взаємно виключні: обидва ділять праву панель. Приціл панель не вмикає й не знімає (0.42). */
  if (on) { const api = inspectorApi(); if (api?.on) { api.set(false); paintBar(); } }
  if (on) walkStop();   // flow-2c: П Т-В11 — панель під час проходу: спершу зупинка
  cmtOpen = on;
  paintIsland();
  if (!on) { cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset(); cmtFresh.clear(); cmtSearching = false; }
  else {
    /* Маркер «бачив» посуваємо ОДРАЗУ на відкритті: нові стають розділом «Нові від команди» цього відкриття (поправка 13). */
    const news = newsItems(cmtSnap?.comments);
    const seen = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtSeenSet(news) : new Set();   // та сама база, що в `cmtNewsUpdate`: старі відповіді не заливають «Нове»
    const fresh = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtTeamNews(news.filter((c) => isNew(c, seen, myName())), cmtSnap.comments) : [];   // I-2: лише командне
    fresh.forEach((c) => cmtFresh.add(c.id));
    if (fresh.length) cmtMarkSeen(fresh.map((c) => c.id));
    cmtNewsN = 0; cmtNewsPages = {}; cmtNewsTree();
    dropNotice('cmt-news');
    cmtRefreshLocal();
  }
  pinNews = cmtPinNewsRefresh();   // маркер «бачив» і `cmtOpen` змінились — старий `pinNews` світив би пін тим, що вже прочитано; `paintComments` нижче малює стан пінів
  paintComments();
}
/** C, G, пігулка «Агент», ⌘K (0.42): приціл на ОДИН коментар у шарі поточного виду; повторне натискання знімає. Панелей не відкриває —
 *  адресата обирають у полі (за замовчуванням агент). Прохід «Флоу» зупиняється, інспектор вимикається: обидва беруть клік по макету. */
function toggleAim(aud, { fromReady = false } = {}) {
  if (homeOpen || cleanView) return;
  const L = cmtLayer();
  if (!L || typeof L.setCommentMode !== 'function') {
    /* M-1: шар ще не готовий — натискання не губиться: запит чекає на `ready` цього виду; те саме натискання вдруге скасовує, інший адресат замінює.
       Кнопки малюються одразу (без цього людина тисне вдруге й сама скасовує); курсор на макеті — лише з шаром. */
    const want = cmtStartAud(aud);
    const kind = pressKind({ aim: cmtAim, aud: cmtAimAud, residual: aimReq?.taken ? aimReq : null, want, explicit: !!aud });   // AR-3: натискання діє на те, що показує кнопка
    if (kind === 'off') { cmtAim = false; cmtAimAud = null; cmtTool = null; aimReqSet(null); paintCmtAdd(); paintIsland(); return; }
    cmtAim = false; cmtAimAud = null; cmtTool = null;   // дзеркало прицілу без шару застаріле: запит його замінює
    walkStop();
    const api0 = inspectorApi();
    if (api0?.on) { api0.set(false); paintBar(); }
    aimReqSet(press(aimReq, { aud, want, key: aimReqCtx().key, now: Date.now() }));
    paintCmtAdd();
    paintIsland();
    return;
  }
  if (!fromReady) aimReqSet(null);   // явне натискання при готовому шарі — запит більше не потрібен
  const want = cmtStartAud(aud);
  /* Явний адресат («+», пігулка) при ввімкненому прицілі ІНШОГО адресата — перемикаємо, а не знімаємо. */
  const on = L.commentMode && aud && cmtAimAud && cmtAimAud !== want ? true : !L.commentMode;
  if (on) {
    walkStop();   // flow-2c: П Т-В11 — C/G під час проходу: спершу зупинка, потім приціл
    const api = inspectorApi();
    if (api?.on) { api.set(false); paintBar(); }
  }
  L.setCommentMode(on, on ? want : undefined);
  cmtAim = !!L.commentMode;
  cmtAimAud = cmtAim ? want : null;
  cmtTool = cmtAim ? readTool(L) : null;
  paintCmtAdd();
  paintIsland();
}
/** «+» у шапці панелі «Коментарі»: лише `aria-pressed` на місці (перемальовка панелі в події `mode` заборонена охоронцем). */
function paintCmtAdd() {
  cmtEl.querySelector('[data-act="cmtadd"]')?.setAttribute('aria-pressed', String(addPressed(aimShown())));
}
/* ── Запит на приціл (M-1): стан — чисті `aim-request.js`, тут лише проводка ── */
/** Де й коли: ключ = вид + задача + простір, час, строк очікування. */
function aimReqCtx() {
  return { key: requestKey({ surface: cmtSurface(), task: currentTaskId, space: spaceNow()?.id ?? null }), now: Date.now(), wait: aimWaitMs() };
}
const aimReqLive = () => alive(aimReq, aimReqCtx());
/** Запит, що ЧЕКАЄ шар (кнопки його показують натиснутим), або `null`. */
const aimReqShown = () => (aimReq ? pendingView(aimReq, aimReqCtx()) : null);
/** Приціл для кнопок: справжній (шар) або очікуваний. Запит чужого ключа (інша задача, вид, простір) чи прострочений скидається тут же. */
function aimShown() {
  if (aimReq && !aimReqLive()) aimReqSet(null);
  return shownAim({ aim: cmtAim, aud: cmtAimAud }, aimReqShown());
}
function aimReqSet(next) {
  aimReq = next;
  aimSched.sync(aimReq);   // шар не прийшов чи змінилась задача/вид: кнопка повертається САМА, а не при наступній перемальовці
}
function aimReqExpire() {
  if (!aimReq) return;
  aimReqSet(null);
  paintCmtAdd();
  paintIsland();
}
/** Скинути запит (хто б не знімав приціл); `true`, коли було що скидати. */
function aimReqDrop() {
  const had = !!aimReq;
  aimReqSet(null);
  return had;
}
/** `ready` шару поточного виду: запит свого ключа вмикає приціл. Інспектор, інструмент модуля, чистий перегляд, прохід «Флоу» й екран «Задачі» його скасовують. */
function aimReqOnReady() {
  if (!aimReq) return;
  const r = take(aimReq, aimReqCtx());
  const blocked = takeBlocked({ inspector: !!inspectorApi()?.on, tool: !!modOpen, clean: cleanView, walk: !!walk, home: homeOpen });
  aimReqSet(blocked ? null : r.state);
  if (r.arm && !blocked && !cmtAim) { toggleAim(r.aud, { fromReady: true }); return; }
  paintCmtAdd();
  paintIsland();
}
/** Зняти приціл шару поточного виду: Esc в оболонці, екран «Задачі», чистий перегляд, інструмент модуля, інспектор, старт проходу. */
function aimOff() {
  const had = aimReqDrop();   // M-1: запит, що чекає шар, — теж приціл
  const L = cmtLayer();
  if (L && L.commentMode) L.setCommentMode(false);
  if (!cmtAim) { if (had) { paintCmtAdd(); paintIsland(); } return; }
  cmtAim = false; cmtAimAud = null; cmtTool = null;
  paintCmtAdd();
  paintIsland();
}
/* ===== Інструменти модулів (api 2): права панель-пісочниця й міст =====
   Панель — iframe `sandbox="allow-scripts allow-forms"` без `allow-same-origin`: непрозоре походження, жодного доступу до
   оболонки, сховищ і мережі. Говорить лише через `postMessage` (`module-kit/bridge.js` у панелі ↔ `createBridgeHost` тут).
   Модуль виклику хост бере з ВІДКРИТОГО інструмента (`modOpen.module`), а не з повідомлення панелі. */

/** Інструменти поточного простору (а не чужого, що лишився після його зміни). */
function modExtNow() {
  return modExt.spaceId === (spaceNow()?.id ?? null) ? modExt : { tools: [], actions: [] };
}

/** `GET /api/module-ext` — список залежить лише від простору. Збій НЕ стирає список того ж простору й не закриває панель
 *  (ключ скидається — наступний `render()` спробує знову); закриває лише УСПІШНА відповідь, у якій інструмента вже нема.
 *  Відповідь, що спізнилась, відкидається. */
async function loadModExt() {
  const spaceId = spaceNow()?.id ?? null;
  modExtKey = spaceId ?? '';
  const seq = ++modExtSeq;
  let r = null, failed = false;
  if (spaceId) { try { r = await api(`/api/module-ext?space=${encodeURIComponent(spaceId)}`); } catch (e) { failed = true; } }
  if (seq !== modExtSeq) return;
  if (failed) {
    modExtKey = '';
    if (modExt.spaceId !== spaceId) modExt = { spaceId, tools: [], actions: [] };
    paintIsland();
    return;
  }
  const prev = JSON.stringify(modExtNow());
  modExt = { spaceId, tools: Array.isArray(r?.tools) ? r.tools : [], actions: Array.isArray(r?.actions) ? r.actions : [] };
  if (modOpen && !modExt.tools.some((x) => modToolKey(x) === modOpen.key)) closeModTool();
  /* Список змінився — перемальовуємо смугу, а не лише острівець: у дропдауні ітерації з'являються дії модулів. Циклу нема:
     `paintBar` → `paintIsland`/`modSync` не кличуть `loadModExt` (ключ `modExtKey` виставлено вище, до запиту). */
  if (JSON.stringify(modExtNow()) !== prev) paintBar(); else paintIsland();
}

/** Дії модулів, що зараз виконуються (за ключем «модуль/дія»): повторний виклик, поки перший летить, ігноруємо. */
const modActBusy = new Set();

/** Виконати дію модуля (`POST /api/module-action`) і показати результат тостом. `from` — звідки викликано
 *  (`palette`/`task`/`iteration`), `iterationId` — `null` для картки задачі. Сервер перевіряє все ще раз. */
async function runModuleAction(key, from, taskId, iterationId) {
  const i = String(key).indexOf('/');
  if (i < 1 || !taskId || modActBusy.has(key)) return;
  const module = key.slice(0, i), action = key.slice(i + 1);
  const label = String(modExtNow().actions.find((x) => x.module === module && x.id === action)?.label ?? action);
  modActBusy.add(key);
  try {
    const r = await post('/api/module-action', { module, action, from, task: taskId, iteration: iterationId ?? null, space: spaceNow()?.id });
    if (r?.ok === true) {
      const url = typeof r.url === 'string' && /^https?:\/\/[^\s\\]+$/i.test(r.url) ? r.url : null;
      toast(typeof r.text === 'string' && r.text ? r.text : t('modActDone'),
        url ? { action: { label: t('modActOpen'), run: () => window.open(url, '_blank', 'noopener,noreferrer') } } : {});
    } else {
      toast(t('modActFail', label, (typeof r?.text === 'string' && r.text) || '—'));
    }
  } catch (e) {
    toast(t('modActFail', label, e?.message || String(e?.code ?? '') || '—'));
  } finally {
    modActBusy.delete(key);
  }
}

/** Літера інструмента модуля з події клавіші (за `code`, щоб працювала й українська розкладка) або `null`. */
function modKeyOf(ev) {
  if (homeOpen || cleanView || mode === 'canvas') return null;
  const m = /^Key([A-Z])$/.exec(ev.code || '');
  const L = m ? m[1] : (/^[a-z]$/i.test(ev.key || '') ? ev.key.toUpperCase() : null);
  if (!L) return null;
  const map = modKeyMap(modExtNow(), CORE_KEYS);
  return Object.hasOwn(map, L) ? map[L] : null;
}

const modPageKey = () => `${currentTaskId}|${picked}|${tunePage()}`;
const MOD_SEL_PROPS = ['color', 'background-color', 'font-size', 'font-family', 'font-weight', 'line-height'];
/** Вибір інспектора для панелі: ланцюжок крихт, тег і шість стилів (обчислені значення зі звіту). */
function modSelectionOf(rep) {
  const crumbs = Array.isArray(rep.crumbs) ? rep.crumbs : [];
  const styles = {};
  for (const p of MOD_SEL_PROPS) { const d = inspDecls.get(p); if (d && typeof d.computed === 'string') styles[p] = d.computed; }
  const tag = /^[a-z][a-z0-9-]*/i.exec(crumbs[crumbs.length - 1] || '');
  return { selector: crumbs.join(' > '), tag: tag ? tag[0].toLowerCase() : '', styles };
}

/** Світла/темна тема оболонки для панелі: оболонка лише темна, тож `dark`, якщо документ не каже іншого. */
const modTheme = () => {
  const v = document.documentElement.dataset.theme;
  return typeof v === 'string' && /^[a-z-]{1,20}$/.test(v) ? v : 'dark';
};
function modVars() {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const name of KIT_VARS) out[name] = cs.getPropertyValue(name).trim();
  return out;
}
function modContext() {
  const sp = spaceNow();
  const it = curIter();
  const pg = pickedPage ? (flattenPages(panelPages).find((f) => f.page.id === pickedPage)?.page ?? null) : null;
  return {
    space: { id: sp?.id ?? '', name: sp?.name ?? '' },
    task: { id: currentTaskId ?? '', name: curTask ? cleanTitle(curTask) : '' },
    iteration: it ? { id: it.id, name: it.label_text || it.id } : null,
    page: pg ? { id: pg.id, title: pg.name ?? '' } : null,
    lang: getLang(), theme: modTheme(),
  };
}

function modPost(msg) {
  try { modFrame?.contentWindow?.postMessage(msg, '*'); } catch (e) { /* рамка вже пішла */ }
}

/** Хост мосту для ОДНОГО відкритого інструмента: `bound` — його модуль і простір, панель обрати інший не може. */
function modHostFor(bound) {
  return createBridgeHost({
    getContext: modContext,
    getSelection: () => (modSel && modSel.key === modPageKey() ? modSel.value : null),
    getVars: modVars,
    getTheme: modTheme,
    callTool: async (fn, args) => (await post('/api/module-tool', { module: bound.module, fn, args, space: bound.spaceId }))?.value,
    toast: (text) => toast(`${bound.label}: ${text}`),
    close: () => { if (modOpen === bound) closeModTool(); },
    perms: bound.page,
    getPage: () => (modOpen === bound ? pageAgent : null),
  });
}

function openModTool(key) {
  if (homeOpen || cleanView || mode === 'canvas') return;
  const x = modExtNow().tools.find((y) => modToolKey(y) === key);
  const url = typeof x?.panel === 'string' && x.panel.startsWith('/api/module-ui/') ? x.panel : null;
  if (!x || !url) return;
  closeModTool();
  closeHistory();
  closeAgent();
  if (cmtOpen) setCommentsOpen(false);                       // права панель одна
  aimOff();                                                  // і приціл: інструмент модуля теж бере клік по макету
  const api = inspectorApi();
  if (api?.on) api.set(false);
  const bound = { key, module: x.module, label: String(x.label ?? ''), icon: x.icon, spaceId: spaceNow()?.id ?? null, url };
  bound.page = Array.isArray(x.page) ? x.page.filter((p) => typeof p === 'string') : [];
  bound.host = modHostFor(bound);
  modOpen = bound;
  const label = esc(bound.label);
  const icon = typeof x.icon === 'string' && Object.hasOwn(ICONS, x.icon) ? x.icon : 'puzzle';
  /* Шапка — та сама розмітка й класи, що в панелі коментарів (`comments-view.js`): назва, хрестик. */
  modEl.innerHTML = `<div class="insp-top cmt-top">${ico(icon, 16)}<span class="panel-title">${label}</span>`
    + `<button type="button" class="icob" data-act="modclose" aria-label="${esc(t('modClose'))}" title="${esc(t('modClose'))}">${ico('x')}</button></div>`
    + `<div class="mod-body"><iframe class="mod-frame" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"`
    + ` title="${label}" src="${esc(url)}"></iframe></div>`;
  modFrame = modEl.querySelector('iframe');
  /* Перший `load` — сама панель; будь-який наступний (скрипт панелі перейшов кудись) закриває інструмент: `ev.source` лишився б
     тим самим вікном, і чужа сторінка далі отримувала б контекст. Власний `about:blank` при закритті сюди не потрапляє (`modOpen` уже `null`). */
  let loads = 0;
  modFrame.addEventListener('load', () => { loads += 1; if (loads > 1 && modOpen === bound) closeModTool(); });
  modEl.hidden = false;
  document.body.classList.add('with-mod');
  modCtxSent = JSON.stringify(modContext());
  modThemeSent = `${modTheme()}|${document.documentElement.dataset.spaceColor ?? ''}`;
  paintBar();
}

/** Помічник макета (М2) — лише для відкритого інструмента з дозволами `page` і лише над живою сторінкою макета
 *  того ж походження. Старий завжди знищуємо: його документ або пішов, або інструмент закрито. */
function pageDetach() {
  if (!pageAgent) return;
  try { pageAgent.destroy(); } catch (e) { /* документ рамки вже вивантажено */ }
  pageAgent = null;
}
function pageAttach() {
  const had = !!pageAgent;
  pageDetach();
  const bound = modOpen;
  /* Пропущений attach після попереднього помічника: панель має почути, що живої сторінки нема (а не лишитись із застарілою). */
  const none = () => { if (had && bound && bound.inited && modOpen === bound) modPost(bound.host.event('page', { page: null })); };
  if (!bound || !bound.page.length || mode === 'canvas' || cleanView) return none();
  let doc = null;
  try { doc = frame.contentDocument; } catch (e) { doc = null; }
  if (!doc || !doc.body || doc.readyState === 'loading') return none();
  pageAgent = createPageAgent({ doc, pageInfo: () => modContext().page,
    onEvent: (name, data) => { if (modOpen === bound) modPost(bound.host.event(name, data)); } });
  if (bound.inited) modPost(bound.host.event('page', { page: modContext().page }));
}

/** Закрити інструмент: подія `close` у панель, тоді `src="about:blank"` (скрипт панелі гине), сховати, перемалювати острівець. */
function closeModTool() {
  if (!modOpen) return;
  pageDetach();                                  // тимчасові зміни відкочуємо на ще живому документі, до події `close`
  const bound = modOpen;
  modPost(bound.host.event('close', null));
  const fr = modFrame;
  modOpen = null; modFrame = null;
  if (fr) fr.src = 'about:blank';
  modEl.hidden = true;
  modEl.innerHTML = '';
  document.body.classList.remove('with-mod');
  modCtxSent = ''; modThemeSent = '';
  paintIsland();
}

/** Узгодження з оболонкою: панель не живе поза «Макетом» і поза своїм простором; зміна задачі/ітерації/сторінки й теми — подія. */
/* ===== Історія ітерації (фаза И, Р7): четверта права панель =====
   `histOpen` — `{id, seq}` відкритої або null. Права панель одна — історія поступається іншим (`histSync`). */
let histOpen = null;
let histSeq = 0;

async function openHistory(id) {
  if (!id || homeOpen || cleanView || mode3() === 'overview') return;   // «Флоу» — ТАК (повернення флоу до точки, Т-Б15b), «Огляд» — ні
  if (cmtOpen) setCommentsOpen(false);
  closeModTool();
  closeAgent();
  const insp = inspectorApi();
  if (insp?.on) insp.set(false);
  const seq = ++histSeq;
  histOpen = { id, seq };
  const label = (curTask?.iterations || []).find((x) => x.id === id)?.label_text || id;
  histEl.innerHTML = histHTML({ label, entries: [], pending: null });
  histEl.hidden = false;
  document.body.classList.add('with-hist');
  paintBar();
  try {
    const r = await api(`/api/iteration-history?id=${encodeURIComponent(id)}`);
    if (histOpen?.seq !== seq) return;                    // за час запиту відкрили іншу чи закрили
    histEl.innerHTML = histHTML({ label, entries: r.entries || [], pending: r.pending || null, degraded: !!r.degraded });
    histOpen.entries = Array.isArray(r.entries) ? r.entries : [];
  } catch (e) {
    if (histOpen?.seq !== seq) return;
    histEl.innerHTML = histHTML({ label, entries: [], pending: null, degraded: true });
  }
}

/** Закрити історію; з `id` — лише якщо відкрита саме вона (видалення ітерації не чіпає історію іншої). */
function closeHistory(id) {
  if (!histOpen || (id && histOpen.id !== id)) return;
  histOpen = null;
  histEl.hidden = true;
  histEl.innerHTML = '';
  document.body.classList.remove('with-hist');
}

/** Права панель одна: історія закривається, коли відкрилась інша панель, «Задачі», «Огляд» чи ітерація зникла. */
function histSync() {
  if (!histOpen) return;
  const gone = !(curTask?.iterations || []).some((x) => x.id === histOpen.id);
  if (homeOpen || mode3() === 'overview' || cmtOpen || modOpen || inspectorApi()?.on || gone) closeHistory();
}

/** Двокрокове «Повернути флоу до цієї точки» (Т-Б15b): кнопка ↔ питання «Повернути? Так / Ні» у межах одного запису. */
function histAsk(fr, on) {
  const btn = fr?.querySelector('[data-act="flow-restore"]'), ask = fr?.querySelector('.hist-fr-ask');
  if (btn) btn.hidden = on;
  if (ask) ask.hidden = !on;
}
/** Перечитати історію відкритої ітерації без миготіння порожнім станом; ідемпотентно щодо закриття й перемикання на іншу ітерацію. */
async function histRefresh(id) {
  if (histOpen?.id !== id) return;
  const seq = histOpen.seq, label = (curTask?.iterations || []).find((x) => x.id === id)?.label_text || id;
  try {
    const r = await api(`/api/iteration-history?id=${encodeURIComponent(id)}`);
    if (histOpen?.seq !== seq) return;
    histEl.innerHTML = histHTML({ label, entries: r.entries || [], pending: r.pending || null, degraded: !!r.degraded });
    histOpen.entries = Array.isArray(r.entries) ? r.entries : [];
  } catch (e) { /* стара картина чесніша за порожню: питання вже знято, кнопка на місці */ }
}
let histRestoring = false;
/** «Так»: флоу ітерації → до точки `sha` через контролер запису (той самий `finishWrite`: тост за `toastKeyFor`, перемальовка при відмові). Питання не висить за жодного результату:
 *  `settle` і перечитання історії стоять у `finally` (навіть коли `finishWrite` кине), а охоронець `histRestoring` тримається ДО кінця перечитання — свіжу відповідь
 *  не затре запізніла перемальовка (клік у цьому вікні обробник ігнорує). */
async function histRestore(sha, fr) {
  if (histRestoring || !histOpen) return;
  const id = histOpen.id;
  const settle = () => { if (!fr?.isConnected) return; for (const b of fr.querySelectorAll('button')) b.disabled = false; histAsk(fr, false); };
  if (id !== picked) { settle(); agentToast('agErrScope'); return; }       // контролер — на ітерацію, що на екрані; чужу не повертаємо
  histRestoring = true;
  try {
    for (const b of fr?.querySelectorAll('button') ?? []) b.disabled = true;
    const at = histOpen.entries?.find((e) => e.sha === sha)?.at;
    let r;
    try { r = await editCtlNow().restore(sha, typeof at === 'string' && at !== '' ? { at } : undefined); } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
    await finishWrite(r, 'flow-restore');
  } finally {
    try {
      settle();
      await histRefresh(id);
      histFocusRestore(id, sha);
    } finally { histRestoring = false; }
  }
}
/** Після перечитання історії старий вузол фокуса зник: фокус — на нову кнопку «Повернути» цього запису, а нема її — на саму панель. */
function histFocusRestore(id, sha) {
  if (histOpen?.id !== id) return;
  const b = [...histEl.querySelectorAll('[data-act="flow-restore"]')].find((x) => x.dataset.sha === sha && !x.hidden);
  if (b) { b.focus({ preventScroll: true }); return; }
  if (!histEl.hasAttribute('tabindex')) histEl.setAttribute('tabindex', '-1');
  histEl.focus({ preventScroll: true });
}
histEl.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-act="histclose"]')) { closeHistory(); paintBar(); return; }
  const b = ev.target.closest('[data-act^="flow-restore"]');
  if (!b || !histEl.contains(b) || histRestoring) return;
  const fr = b.closest('.hist-fr');
  if (b.dataset.act === 'flow-restore') { histAsk(fr, true); fr?.querySelector('[data-act="flow-restore-cancel"]')?.focus({ preventScroll: true }); }
  else if (b.dataset.act === 'flow-restore-cancel') { histAsk(fr, false); fr?.querySelector('[data-act="flow-restore"]')?.focus({ preventScroll: true }); }
  else if (b.dataset.act === 'flow-restore-confirm') histRestore(b.dataset.sha ?? '', fr).catch(() => { /* `settle` у `finally` уже зняв питання; тост і перемальовка — у `finishWrite` */ });
});

function modSync() {
  if (!modOpen) return;
  if (homeOpen || mode === 'canvas' || modOpen.spaceId !== (spaceNow()?.id ?? null)) { closeModTool(); return; }
  const c = modContext();
  const ctx = JSON.stringify(c);
  if (ctx !== modCtxSent) { modCtxSent = ctx; modPost(modOpen.host.event('context', c)); }
  /* `vars` (getComputedStyle) — лише коли змінилась тема чи колір простору, а не на кожну перемальовку смуги. */
  const th = `${modTheme()}|${document.documentElement.dataset.spaceColor ?? ''}`;
  if (th !== modThemeSent) { modThemeSent = th; modPost(modOpen.host.event('theme', { theme: modTheme(), vars: modVars() })); }
}

/* ===== Панель «Агент» (flow-2b: Т-Б16): п'ята права панель, пігулка острівця, бейджі об'єктів, опитування журналу =====
   Лише підключення: модель, розмітка й події панелі живуть у `flow-edits-view.js`, запис — у `flow-commit.js`, бейджі — у `flow-badges.js`.
   Панель доступна в усіх видах (D3); `flow-edits.json` опитується ЛИШЕ у «Флоу» (`feTick`), поза ним панель показує останнє прочитане (`loadPages`). */
const NO_CHECKS = Object.freeze([]);
const agentChecks = () => (mode3() === 'flow' ? flowChecksNow : NO_CHECKS);   // «Полотно помітило» — лише у «Флоу» (D9)
const isOpenEdit = (e) => !!e && (e.status === 'new' || e.status === 'working');

/** Чому правка на полотні вимкнена: `''` — причини нема (вона дозволена, або вимкнена без причини — «Макет», віртуальний флоу). Нечитний файл — завжди причина. */
function flowEditWhy(state, parsed) {
  if (flowError || editsError) return 'fxUnreadableWhy';
  if ((state === 'flows' || state === 'draft') && parsed.version !== 3) return 'fxV1Why';   // порожній v1 (`{flows: []}`) — теж v1: «+» його не підніме мовчки
  return '';
}

/** Назви для моделі панелі: з розібраного `flow.json` останнього `buildFlow`, а доки «Флоу» не відкривали — із сирого файла (панель та сама в усіх видах);
 *  чого нема — сам id (картка не лишається порожньою). */
const agentLookup = {
  flowTitle: (id) => (typeof id === 'string' ? ((flowParsedNow?.flows.find((f) => f.id === id) ?? (Array.isArray(flowRaw?.flows) ? flowRaw.flows.find((f) => f?.id === id) : null))?.title || id) : ''),
  nodeLabel: (fid, nid) => {
    const n = flowParsedNow?.flows.find((f) => f.id === fid)?.nodes.find((x) => x.id === nid);
    return n?.label || (typeof nid === 'string' ? nid : '');
  },
  edgeText: (fid, e) => {
    const base = (x) => String(x ?? '').split('#')[0];
    return `${agentLookup.nodeLabel(fid, base(e?.from))} → ${agentLookup.nodeLabel(fid, base(e?.to))}`;
  },
  /* Т-В20: назва сторінки відкритої ітерації (дерево `panelPages`); ключ пакета тюнера — `<ітерація>/<сторінка>`; чого нема — сам id. */
  pageTitle: (id) => {
    const raw = typeof id === 'string' ? id : '';
    const pid = raw.includes('/') && raw.startsWith(`${picked}/`) ? raw.slice(picked.length + 1) : raw;
    try { return flattenPages(panelPages).find((f) => f.kind !== 'folder' && f.page.id === pid)?.page.name || pid; } catch (e) { return pid; }
  },
  /* Т-В20: вузли ВІДКРИТОГО флоу, чий кадр показує сторінку піна (`{flow, nodes}`). Полотно не відкрите — порожньо: бейджі лише на полотні. */
  pinNodes: (c) => {
    const none = { flow: '', nodes: [] };
    if (mode3() !== 'flow' || !flowId || !flowParsedNow) return none;
    const tg = pinTarget(c);
    if (!tg) return none;
    const refs = flowsShowing(flowParsedNow, tg, flowId).filter((h) => h.flowId === flowId).map((h) => String(h.ref).split('#')[0]);
    return refs.length ? { flow: flowId, nodes: [...new Set(refs)] } : none;
  },
};

/** Стан інтерфейсу панелі — на пару «задача | ітерація»: відкрита картка, скоуп, пошук і чернетки чужої ітерації не переходять. */
function agentEnsureUi() {
  const key = `${curTask?.id ?? ''}|${picked ?? ''}`;
  if (key === agentUiKey) return;
  agentUiKey = key;
  Object.assign(agentUi, newUiState());
  agentMemo = null; agentSumMemo = null; agentPainted = null; agentBadgesModel = null; agentSrcMemo = null;
}
/** Задача/простір змінились: журнал і стан панелі — про попередню (`resetPerTaskState`). */
function agentResetState() {
  agmDrop();   // «Тут»: контролер, потік і піни пачки — про попередню задачу
  cmtWaitDrop();
  editsRaw = []; editsRev = ''; editsError = null; editsGen += 1;
  editCtlBox = null; agentUiKey = '';
  agentMemo = null; agentSumMemo = null; agentPainted = null; agentBadgesModel = null; agentSrcMemo = null;
}
const sameKey = (a, b) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);

/** Стан тюнера для панелі «Агент»: `tuneState` оголошений нижче за цей блок — читання до його ініціалізації (ранній `paintBar`) дає `null`, а не ReferenceError. */
const tuneNow = () => { try { return tuneState; } catch (e) { return null; } };
/** Джерела панелі «Агент» (Т-В20): `[flow, pin, team, tuner]`. Запам'ятовується за посиланнями на вхідні дані (знімок коментарів, стан тюнера, журнал і розбір флоу, дерево сторінок,
 *  вид, імʼя, мова); `pin`/`team` — `commentItems` (DВ6), `tuner` — `tunerItems` (DВ8). Одна й та сама вибірка живить і пігулку, і панель, і бейджі. */
function agentSources() {
  const me = myName();
  const tn = tuneNow();
  const k = [editsRaw, flowRaw, flowParsedNow, flowId, mode3(), cmtSnap, tn, panelPages, picked, me, t('agTitle'), agm ? agm.batchSig() : ''];
  k.push(cmtHeld());
  if (agentSrcMemo && sameKey(agentSrcMemo.k, k)) return agentSrcMemo.v;
  const ci = commentItems(cmtHeld(), { t, lookup: agentLookup, me, inBatch: agm ? (id) => agm.inBatch(id) : null });
  const ti = tn ? tunerItems(packageJSON(tn), { t, lookup: agentLookup }) : [];
  const v = [{ source: 'flow', edits: editsRaw, raw: flowRaw }, { source: 'pin', items: ci.pin }, { source: 'team', items: ci.team }, { source: 'tuner', items: ti }];
  agentSrcMemo = { k, v };
  return v;
}
/** Зведення для пігулки (`summaryOfSources`): ті самі правила й ті самі джерела, що в панелі. Запам'ятовується за посиланнями на вхідні дані — `paintBar` кличе часто. */
function agentSummary() {
  agentEnsureUi();
  const src = agentSources();
  const k = [src, agentChecks(), t('agTitle')];
  if (agentSumMemo && sameKey(agentSumMemo.k, k)) return agentSumMemo.v;
  const v = summaryOfSources(src, agentChecks(), flowId, agentLookup, t);
  agentSumMemo = { k, v };
  return v;
}
/** Модель панелі й бейджів (`panelModel`) по ВСІХ джерелах (`agentSources`). */
function agentModel() {
  agentEnsureUi();
  const me = myName();
  const src = agentSources();
  const k = [src, editsError, agentChecks(), me, t('agTitle'), agentUi.query, agentUi.scope];
  if (agentMemo && sameKey(agentMemo.k, k)) return agentMemo.model;
  const model = panelModel({ sources: src, checks: agentChecks(), query: agentUi.query, scope: agentUi.scope, flowId, lookup: agentLookup, me, t });
  agentMemo = { k, model };
  return model;
}

function paintAgent(force = false) {
  agmEnsure();   // ДО раннього виходу: після перемикання задачі контролер мусить бути від НОВОЇ, навіть коли панель закрита (лічильники острівця)
  if (agm) agm.setShown(agentOpen || islandCmpOpen);
  if (!agentOpen) return;
  agmAskToastDrop();                                  // панель на екрані: тост про запит цієї задачі вже зайвий
  agentEl.setAttribute('aria-label', t('agTitle'));
  const model = agentModel();
  agmHead(model);
  if (agm) agmAdoptDrafts();
  const sig = `${agentUi.lead}|${agentUi.statusHTML}|${agentUi.tab}|${agentUi.tail}|${agentUi.ctxHTML}|${agentUi.elsewhereHTML}|${agmCardSig()}|${JSON.stringify(agmScreen())}`;
  if (!force && agentPainted === model && agmHeadSig === sig) return;
  agentPainted = model;
  agmHeadSig = sig;
  const fk = agmFocusKey();
  agmDestroySegs();
  agmRedrawList(model);
  if (agm) agmSyncFields();
  agmAttachHead();
  agmAnnounce();
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); }
  agmRefocus(fk);
  agentSeenOpen();
}

/* ═══ Режим агента «Тут» (A3) ═══ */
/** «Тут» пропонуємо на задачі в просторі з текою, однаково в «Макеті», «Флоу» й «Огляді» (крок 6: одна панель, ті самі картки й чат): не в неявному просторі
 *  (шар просторів вимкнено → `spaceNow()` дає `null`; запис без `path` теж не годиться). Публічні превʼю цей `app.js` не вантажать. Поза цими умовами вкладок способу
 *  нема, а панель працює як працювала. Відкритої сторінки потребують лише вибір елемента й пара «було/стало» — вони питають `mode3()` самі. */
function agmAllowed() {
  const sp = spaceNow();
  return !!currentTaskId && !!sp && !!sp.path;
}
/** Що дизайнер має на екрані (`screen` повідомлення й чип у полі): у «Макеті» — відкрита сторінка з назвою, в інших видах — сам вид. Нема чого назвати — `null`. */
function agmScreen() {
  const view = mode3();
  if (view !== 'layout') return { view };
  const pg = picked && pickedPage ? flattenPages(panelPages).find((f) => f.page.id === pickedPage)?.page : null;
  return pg ? { view, it: picked, id: pg.id, page: pg.name || pg.id } : null;
}
/** Піни пачки для чипів композера: номер і текст беремо з джерела панелі (`agentSources`). */
function agmPinInfo(ids, team = false) {
  const pins = agentSources()[1].items;
  /* Коментар іншої ітерації в панелі не стоїть — його слова є в знімку коментарів. */
  return ids.map((id) => {
    if (team) { const c = agmTeamComment(id); return { id, n: c?.n ?? null, text: c?.text || '' }; }   // картка команди: місцевий пін із тим самим id — не вона
    const p = pins.find((x) => x.id === id), c = p ? null : cmtHeld()?.comments?.find((x) => x?.id === id); return { id, n: p ? p.n : null, text: p ? p.title : c?.text || '' }; });
}
/** Контролер поточної задачі й простору. Інша задача чи інший простір — `resetPerTaskState` → `agentResetState` → `agmDrop`. Але `resetPerTaskState` міняє `currentTaskId` ЛИШЕ після своїх
 *  читань (`await loadTune()`), а `agmDrop` стоїть ДО них: перемальовка в цій щілині бачить `agm === null` і СТАРУ задачу, створила б контролер старої задачі — і без ключа тримала б його
 *  вічно (відправка йшла б у попередню задачу). Ключ `простір|задача` розрізняє: контролер, чий ключ уже не збігається, знімається тут. */
/** Розмова, яку просили відкрити з тоста, поки контролера її задачі ще нема: `{key, chat}`. */
let agmWant = null;
/** Вкладка «Картки»/«Чат» кожної задачі, поки жива сторінка: контролер знімають з іншою задачею, а дизайнер повертається туди, де був. */
const agmTabs = new Map();
function agmEnsure() {
  if (!agmAllowed()) { if (agm) agmDrop(); return null; }
  const key = `${spaceNow().id}|${currentTaskId}`;
  if (isStale(agm, key)) agmDrop();
  if (agm) return agm;
  let own = null;
  agm = createAgentMode({ client: agmClient, task: currentTaskId, space: spaceNow().id, key, pinInfo: agmPinInfo, pinIds: agmPinIds, pinThread: (id) => agmPinThread(id), onIsland: () => agmIslandChat(), onReopen: (id) => agmPinReopen(id), settled: () => cmtLayer()?.store?.settled?.(), author: () => myName(), onSaid: () => cmtRefreshLocal(), takeRowDraft: (k) => agmTakeRowDraft(k), teamComment: (id) => agmTeamComment(id), onTeamReply: (id) => agmTeamReply(id), onTeamResolve: (id) => onAgentEvent({ type: 'fe-resolve', source: 'team', id }), snapMark: () => cmtSnap, screen: agmScreen,
    openedChats: agmOpened, tab: agmTabs.get(key), onChange: (parts) => agmSchedule(parts),
    onSendError: (code, always) => agmSendFailed(own, code, always),
    onAnswered: () => pollAgentAsks(),                        // відповіли на картку: бейдж, тост і пілюля — одразу
    turnShot,
    contexts: agmContextStore,
    drafts: agmDraftStore,
    onLostText: (text) => agmLostText(key, text) });                                    // задачу змінили, поки відправка йшла, і вона не вдалась
  own = agm;
  agm.init();
  if (agmWant && agmWant.key === key) { agm.openChat(agmWant.chat); agmWant = null; }
  agmApplyBack(agm);
  return agm;
}
/** Збій відправки видно в примітці композера, а коли композера на екрані нема — тим самим реченням у тості. Контролер, якого вже змінив інший (задачу чи простір перемкнули під відправкою),
 *  своєї примітки не намалює, а композер на екрані — чужий: тоді тост завжди. */
function agmSendFailed(ctl, code, always = false) {
  if (always || agm !== ctl || !composerVisible()) toast(errorText(code));
}
/* Тексти черги, що не пішли («Зупинити й оновити»), чекають у сховищі (`BACK_KEY`, ключ — як у контролера, `простір|задача`) до відкриття СВОЄЇ задачі. */
const agmBackRead = () => { try { return localStorage.getItem(BACK_KEY); } catch (e) { return null; } };
const agmBackWrite = (rest) => { try { if (rest) localStorage.setItem(BACK_KEY, rest); else localStorage.removeItem(BACK_KEY); } catch (e) { /* без сховища текст лишиться в полі */ } };
/** Текст цього контролера — у його поле. `keep` — сторінка ось-ось перезавантажиться: у сховищі текст лишається, його забере новий контролер; без `keep` він зі сховища зникає. */
function agmApplyBack(ctl, keep = false) {
  if (!ctl) return;
  const got = takeBack(agmBackRead(), ctl.key);
  if (!got.text) return;
  ctl.prefill(got.text);
  if (!keep) agmBackWrite(got.rest);
}
/** Сторінка лишається (оновлення не вдалось): текст цього контролера вже в полі, зі сховища він зникає (інакше повернувся б удруге при наступному відкритті задачі). */
function agmDropBack(ctl) { if (ctl) agmBackWrite(takeBack(agmBackRead(), ctl.key).rest); }
/** Відправка не вдалась, а контролера, що її почав, уже нема: втрачений текст зливається З ПОЧАТКУ — у ЖИВИЙ контролер тієї ж задачі, коли він є, інакше в збережену чернетку; ніколи не пишеться поверх. */
function agmLostText(key, text) {
  if (agm && agm.key === key) { agm.prefill(text); return; }   // `prefill` кладе втрачений текст ПЕРЕД набраним і пише чернетку
  agmDraftStore.sendFailed(key, text);
}
function agmDrop() {
  if (agm) agmPress.cancel();   // інша задача, простір чи вид: натискання, що чекало цього контролера, більше нічого не відкриває
  /* Чернетку ведуть правки й відправка (контролер), тож тут нічого не зберігаємо: `dispose` лише дописує відкладені записи. Текст, що відправляється, давно зник із чернетки (`sendStart`). */
  agmComposing = false;
  if (agm) { agmTabs.set(agm.key, agm.keptTab()); agm.dispose(); }
  agm = null; agmHeadSig = '';
  ctxView.leave();   // поповер — про простір і задачу, яких уже нема на екрані
  agmParts.clear();
  if (agmFrame) { cancelAnimationFrame(agmFrame); agmFrame = 0; }
  agmDestroySegs();
  agentUi.lead = ''; agentUi.statusHTML = ''; agentUi.ctxHTML = ''; agentUi.tab = undefined; agentUi.cards = null; agentUi.seenDone = null; agmSaid = null;
  delete agentEl.dataset.agcTab; delete agentEl.dataset.agcFail; delete agentEl.dataset.agcRt;
  agentHost.replaceChildren();
  composerEl.replaceChildren(); composerEl.remove();   // інша задача чи простір: композер над острівцем закривається (чернетка вже збережена контролером), вузол чистий
  if (islandCmpOpen) { islandCmpOpen = false; paintIslandTop(); }
}
/** Токен UI застарів (канвас перезапущено): новий токен дає лише навігація. Один тост із дією «Оновити сторінку»; сам сторінку не перезавантажуємо: у полі композера може бути текст. */
function agmStale() {
  showToast(dsToastHost(), { text: t('agmErrToken'), action: t('agmReload'), closeLabel: t('agShowClose'), onAction: () => location.reload(), ms: AGM_STALE_TOAST_MS });
}
/** «Тут»: фокус з піна чи скоуп з бейджа мусять бути видимі — перемикаємо на «Картки». */
function agmFocusTab(focus, scope) {
  if (agm && (scope || (typeof focus === 'string' && focus !== ''))) agm.act('tab', { value: 'cards' });
}
/** Пошук із «Чату» переносить на «Картки»: у чаті він нічого не фільтрує. Очищення запиту назад не повертає. */
function agmSearchTab(query) {
  if (!agm || agm.way() !== 'inside' || agm.tab() !== 'chat' || String(query ?? '').trim() === '') return;
  agm.act('tab', { value: 'cards' });
}
/** Перемальовки зливаються в один кадр: SSE шле десятки подій за секунду. */
function agmSchedule(parts) {
  for (const p of parts) agmParts.add(p);
  if (agmFrame) return;
  agmFrame = requestAnimationFrame(() => {
    agmFrame = 0;
    const ps = new Set(agmParts);
    agmParts.clear();
    agmPaintParts(ps);
    agmSyncCap();
  });
}
/** Сервер бачить інший файл пінів (агент закрив пін чи відповів у нитці): коментатор перечитує локальні піни зараз, а не коли вікно знову візьме фокус. */
let agmPinsSeen = '';
function agmSyncPins() {
  const sig = agm?.cards()?.pins;
  if (!sig || sig === agmPinsSeen) return;
  agmPinsSeen = sig;
  cmtRefreshLocal();
}
function agmPaintParts(ps) {
  agmSyncPins();
  if (!agm) return;
  agmPress.settle();   // читання (чати, середовище чи його збій) могло щойно сказати, де відкривати агента
  ctxView.sync();
  if ((ps.has('chat') || ps.has('composer')) && !ps.has('head')) paintAgent();   // відкритий запит у чаті міняє групу картки; без змін `paintAgent` нічого не малює
  if (ps.has('chat')) paintIslandAgent();   // картки запитів над острівцем (B2b) живуть із подій чату, навіть коли панель закрита й чат ніде не малюється
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); paintPinStates(); }   // пачка й ходи змінились — тони пінів (B2b) разом з лічильником   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
  if (!agm) return;
  if (!agm.hostWanted()) composerPick?.cancel();
  if (!agm.hostWanted()) { agentHost.replaceChildren(); composerEl.replaceChildren(); composerEl.remove(); agmComposing = false; if (islandCmpOpen && !outWay()) { islandCmpOpen = false; paintIslandTop(); } return; }   // «Зовні»: картка над острівцем лишається
  if (islandCmpOpen && !agm.canCompose() && !outWay()) { agmFallToPanel(); return; }   // середовище перестало бути готовим, поки композер був над острівцем: перевести в панель, де видно причину (текст у контролері лишається)
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); agmTakeFocus(); return; }
  if (ps.has('chat')) agmPaintChat();
  if (ps.has('composer')) agmPaintComposer();
  agmTakeFocus();
}
/** Репліки піна з панелі — для відкритої картки. */
const agmPinThread = (id) => (agentModel().sections && [...agentModel().sections.awaiting, ...agentModel().sections.queue, ...agentModel().sections.done].find((i) => i.key === `pin:${id}`)?.thread) || [];
/** Закрита картка, якій дизайнер щось дописав: пін відкривається знову тим самим шляхом, що й кнопка «Відкрити знову». */
const agmPinReopen = async (id) => (await agentCtx.handlers?.pin?.reopen?.(id))?.ok !== false;
/** Дані моделі карток: секції панелі, картки сервера, чипи чату й слухач. */
/** Коментар команди за id — зі знімка, який вікно вже має (місцевий пін із тим самим id — не він). */
const agmTeamComment = (id) => cmtHeld()?.comments?.find((c) => c && c.id === id && audOf(c) !== 'local') ?? null;
setTeamComments(() => { const s = cmtHeld(), all = s?.comments ?? []; return { local: all.filter((c) => c && audOf(c) === 'local'), team: all.filter((c) => c && audOf(c) !== 'local'), read: !!s || cmtSearchedOut(!!s) }; });
/* Сторінка без коментатора не прочитає ніколи, а пошук без кінця — неправда: за `CMT_SEARCH_MS` (стільки ж чекають перше читання команди) кажемо
   «Коментаря нема в цьому вікні». Пізнє читання все одно замінює. */
const CMT_SEARCH_MS = 8000;
let cmtSearch = null;
function cmtSearchedOut(read) {
  const own = cmtKeyNow();
  if (read || cmtSearch?.own !== own) { clearTimeout(cmtSearch?.timer); cmtSearch = null; }
  if (read) return false;
  if (!cmtSearch) {
    const mine = cmtSearch = { own, over: false };
    mine.timer = setTimeout(() => { mine.over = true; agmSearchRepaint(); }, CMT_SEARCH_MS);
  }
  return cmtSearch.over;
}
function agmSearchRepaint() {
  agmSchedule(['head', 'chat']);
  paintIslandAgent();
  if (agentOpen) paintAgent(true);
}
/** Ціль запиту, якої у вікні нема: одне читання сховищем шару, що на екрані, повз знімок вкладки; `null` — шару нема. Межа часу — щоб «Шукаю» не лишилось назавжди. */
const agmTeamFresh = () => {
  try {
    const st = cmtLayer()?.store; if (typeof st?.refresh !== 'function') return null;
    return Promise.race([Promise.resolve(st.refresh(true)), new Promise((r) => setTimeout(r, 10000))]);
  } catch (e) { return null; }
};
setTeamRefresh(agmTeamFresh, () => agmPinsMoved());
/** «Відповісти» картки команди: наявна панель «Коментарі», рядок цього коментаря й відкрите поле відповіді. */
function agmTeamReply(id) {
  cmtQuery = ''; cmtSearching = false;
  if (agmTeamComment(id)?.scope === 'earlier') cmtExpanded.earlier = true;
  setCommentsOpen(true); cmtSel = id; cmtThreads.add(id); paintComments(); showComment(id);
  BAR_ACTIONS.cmtreply(id);
}
function agmCardsData(model, every = false) {   // `every` — острівець: картки команди без пошуку й скоупу панелі, як і місцеві
  const me = myName();
  const teamItem = (id) => { const c = agmTeamComment(id); return c ? teamItemOf(c, { t, lookup: agentLookup, me }) : null; };
  const q = agentUi.query.trim().toLowerCase();
  /* Пошук і скоуп панелі діють і на картки команди: їх немає серед секцій, тож фільтр тут. Рядок «не прочитались» фільтри не ховають. */
  const shown = (c) => every || !isTeamKey(c?.card) || teamShown(teamItem(idOfKey(c.card)), { query: q, scope: agentUi.scope, inScope, matches: matchesQuery });
  return { sections: model.sections, cards: agm.cards()?.cards?.filter(shown), pending: agm.batch().pending, listener: agm.cards()?.listener ?? agm.batch().listener,
    team: agm.cards()?.team, way: agm.way(), teamItem, footer: agm.footerMode() };
}
/** Перелік карток для панелі (`ui.cards`); `null` — режиму агента на цій сторінці нема чи чати ще не прочитані: тоді панель, якою була. */
function agmCardList(model) {
  if (!agm || !agm.loaded()) return null;
  const done = model.sections.done.map((i) => i.key);
  for (const i of [...model.sections.awaiting, ...model.sections.queue]) agentUi.seenDone?.delete(i.key);   // відкрили знову — наступне закриття свіже
  if (!agentUi.seenDone || agentUi.doneOpen) agentUi.seenDone = new Set(done);   // «щойно закрита» — та, що закрилась, відколи складку бачили розгорнутою
  return cardsModel({ ...agmCardsData(model), recent: new Set(done.filter((k) => !agentUi.seenDone.has(k))) });
}
const agmCardSig = () => (agentUi.cards ? JSON.stringify([agm ? agmAnswerRows().map((r) => agm.cardDraft(r.key)) : [], agentUi.cards.groups.map((g) => [g.id, g.down ? [g.down.at, !!g.down.reading] : null, g.rows.map((r) => [r.item.key, r.item.title, r.item.where, r.state, r.send, r.cancel, r.inChat, r.askChat, r.who, r.since, r.step, r.reason, r.resetsAt, r.unread, r.unsent, r.next, r.words, r.mode, r.ask && agm.askCardFor(r.ask)])]), agentUi.cards.done.map((r) => [r.item.key, r.recent, r.picture?.turn]), agentUi.alwaysHTML, agentUi.jobsHTML]) : '');
/** Читач екрана чує зміни стану карток; вузол один на сторінку й не перемальовується. */
let agmSaid = null;
function agmAnnounce() {
  if (!agentUi.cards) { agmSaid = null; return; }
  const { states, lines } = cardChanges(agmSaid, agentUi.cards, t);
  agmSaid = states;
  if (!lines.length) return;
  agLive.textContent = lines.join('. ');
}
/** «Картки»: запит, якого нема під жодним показаним рядком (розмова «Чату», картка під пошуком), називає рядок над низом панелі. */
function agmAskLine() {
  const rows = (agentUi.cards?.groups ?? []).flatMap((g) => g.rows).filter((r) => r.state === 'ask' && r.ask && agm.askCardFor(r.ask));
  return agm.askLine(rows.map((r) => r.askChat));
}
/** Шапка: вкладки способу — у шапку панелі (`ui.lead`), смуга статусів — під нею (`ui.statusHTML`), вкладка фільтрує картки (`ui.tab`). */
function agmHead(model) {
  const inside = !!agm && agm.way() === 'inside';
  agentUi.cards = agmCardList(model);
  const listed = !!agm && agm.tab() !== 'chat';   // на «Чаті» й у відкритій картці перелік схований: другої копії тих самих кнопок у сторінці нема
  agentUi.askHTML = listed ? (ask) => agm.askCardFor(ask) : null;
  agentUi.stepHTML = (step) => workingHTML(step).replace(' role="status"', '');   // рядків у переліку кілька: кожен не озвучується, стани читає `agAnnounce`
  agentUi.notesHTML = !listed ? null : (r) => cardNotesHTML(r, { drop: `data-card-drop="${esc(r.key)}"` });
  agentUi.alwaysHTML = listed && agm.way() === 'inside' ? alwaysHTML(alwaysCount(agm.cards()?.always), 'data-ag="forget-always"') : '';
  agentUi.jobsHTML = listed && agm.way() === 'inside' ? agm.chatJobs().map((j) => waitRowHTML(j.state === 'running' ? 'comment' : 'clock', t(j.state === 'running' ? 'agkNowChat' : 'agkQueuedChat', j.text))).join('') : '';
  agentUi.elsewhereHTML = listed ? agmAskLine() : '';
  agentUi.thumbHTML = (r) => pictureThumbHTML(r.picture, currentTaskId, r.item.n, t);
  agentUi.cardsWay = agm ? agm.way() : undefined;
  if (agm) agm.setCounts({ count: agentUi.cards?.count ?? 0 });
  agentUi.lead = agm ? agm.leadHTML() : '';
  agentUi.tail = agm ? agm.headHTML() : '';
  agentUi.statusHTML = inside ? agm.statusBarHTML() : '';
  agentUi.ctxHTML = ctxView.html();
  agentUi.tab = inside ? agm.tab() : undefined;
  if (agm && agm.loaded() && inside && !agm.ready()) agentEl.dataset.agcRt = '1'; else delete agentEl.dataset.agcRt;   // середовище не готове: його картка видна й на «Картках»
  if (inside) agentEl.dataset.agcTab = agm.tab(); else delete agentEl.dataset.agcTab;
  if (agm && !agm.loaded() && agm.hostWanted()) agentEl.dataset.agcFail = '1'; else delete agentEl.dataset.agcFail;   // перше читання не вдалось: хост з рядком помилки видно навіть у «Зовні»
}
/** Сегменти шапки оживають після кожної перемальовки карток (вони живуть у `.ag-cards`); їхні ручки лежать у `agmSegs` і знімаються перед наступною. */
function agmAttachHead() {
  const ways = agentCards.querySelector('[data-agm="ways"]');
  if (ways && agm) agmSegs.push(attachSegment(ways, { onChange: (value) => agm.act('way', { value }) }));
  const tabs = agentCards.querySelector('[data-agm="tabs"]');
  if (tabs && agm) agmSegs.push(attachSegment(tabs, { onChange: (value) => agm.act('tab', { value }) }));
}
function agmDestroySegs() { while (agmSegs.length) agmSegs.pop().destroy(); }
/** Каркас хоста — один раз, поки він потрібен («Тут» чи рядок помилки першого читання); `true`, якщо щойно створено. */
function agmMountHost() {
  if (!agm || !agm.hostWanted()) return false;
  if (agentHost.firstElementChild) { agmPlaceComposer(); return false; }
  agentHost.innerHTML = '<div class="agc-chat" data-agm="chat"></div>';
  const chat = agentHost.firstElementChild;
  chat.addEventListener('scroll', () => agmChatRead(chat), { passive: true });
  let was = 0;
  new ResizeObserver(() => { agmChatShown(chat, was); was = chat.clientHeight; }).observe(chat);
  agmPlaceComposer();
  return true;
}
/* Перелік розмов стоїть у тому самому `[data-agm="chat"]`, але місце читача — лише про ЧАТ: поки стоїть перелік, прокрутка й ріст поля нічого не рухають і нічого не запамʼятовують. */
/** Чи стоїть читач у кінці чату. Схований чат (інша вкладка, закрита панель) міри не має — усе нулі, — тож за нього відповідає остання видима прокрутка (`data-up`: читає вище). */
function agmAtEnd(el) { return el.clientHeight ? el.scrollHeight - el.scrollTop - el.clientHeight < 48 : !el.dataset.up; }
function agmChatRead(el) {
  if (!el.clientHeight || el.querySelector('.agc-hist')) return;
  el.dataset.top = String(el.scrollTop);
  if (agmAtEnd(el)) delete el.dataset.up; else el.dataset.up = '1';
}
/** Чат, намальований схованим (перезавантаження: потік малює історію раніше, ніж панель зʼявляється), отримавши висоту, стає в кінець — там і відкрита картка.
 *  Чат, що стояв у кінці за попередньої висоти `was`, там і лишається: поле під ним росте (рядок, чипи, черга) чи переїжджає з острівця. */
function agmChatShown(el, was) {
  if (!el.clientHeight || el.querySelector('.agc-hist')) return;
  if (el.dataset.unseen || el.scrollHeight - el.scrollTop - was < 48) el.scrollTop = el.scrollHeight;
  delete el.dataset.unseen;
}
/* Картки запитів у чаті: клік проходить той самий `clickGuard`, що й над острівцем. Відповідь чи зміна набору пересуває картки під нерухомим курсором, і другий клік подвійного
   дозволив би команду, якої дизайнер не читав: після кліку й після зміни набору жодна картка `GUARD_MS` не відповідає. */
let agmCards = { scope: '', open: 0, order: [], prints: new Map(), until: 0 };
const agmScope = () => scopeOf({ task: currentTaskId, chat: agm.state.chatId });
function agmStampCards(at) {
  const rows = openAsks(agm.state.chat), scope = agmScope(), was = agmCards, same = scope === was.scope;
  const order = agm.state.chat.rows.filter((r) => r.kind === 'permission' || r.kind === 'ask' || r.kind === 'picture').map(idOf);      // з відповідженими: пізній підсумок теж міняє місця; картинка ходу, що прийшла пізно, зсуває відкриті картки
  const until = same && !was.open ? was.until      // перша картка на чистому місці нікого не зсунула
    : holdAfter({ prev: same ? was.order : [], ids: order, at, until: was.until, changed: changedIds(was.prints, rows) });
  agmCards = { scope, open: rows.length, order, prints: printsOf(rows), until };
}
function agmCardOk(el, at) {
  const { agmAct: act, request } = el.dataset, key = `${act === 'perm' ? 'permission' : 'ask'}:${request}`, row = agm.state.chat.byId.get(key);
  const g = clickGuard({ act, request, onCard: agmCards.scope, now: agmScope(), row, at, since: Number(el.dataset.since), shownAt: 0, until: agmCards.until, shown: agmCards.prints.get(key) ?? '' });
  if (g.ok && answerGate({ act, row, answers: readAnswers(el.closest('.agc-card')) }).ok) agmCards.until = at + GUARD_MS;   // утримання лише тут, коли запит справді йде
  return g.ok;
}
/** Набране в картках питань — одне на запит, у контролері: кожна картка сторінки (рядок переліку, чат, відкрита картка, над острівцем) показує саме його. */
const agmAskedIn = (card) => card.dataset.conversation || agm.state.chatId;
function agmFillAnswers() {
  if (!agm) return;
  for (const card of document.querySelectorAll('.agc-card--ask')) fillCard(card, agm.answersOf(agmAskedIn(card), card.dataset.request));
}
for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
  const card = e.target.closest?.('.agc-card--ask');
  if (!card || !agm) return;
  agm.keepAnswers(agmAskedIn(card), card.dataset.request, snapshotCard(card));
  agmFillAnswers();
});
/** Чат: прокрутка вниз лише коли читач і так унизу; розгорнуті «Деталі» й розгортання повної команди (за порядковим номером) переживають перемальовку.
 *  Одне правило місця: інша розмова відкривається з кінця; та сама (перемальовка, інша вкладка, перелік і назад) — там, де читали: унизу лишається внизу, вище — на тому ж місці. */
const agmSides = new Map();   // яку сторону картки «Що змінилось» вибрано (переживає перемальовку)
let agmPainted = null;       // розмова, намальована останньою (перелік — не розмова)
let agmLeft = null;          // місце читача в чаті, поки замість нього стоїть перелік
function agmPaintChat(force = false) {
  const el = agentHost.querySelector('[data-agm="chat"]');
  if (!el || !agm) return;
  if (agm.state.chat === agmPainted && agm.state.chat.gap && !agm.state.chat.rows.length && !agm.bodyHTML() && !el.querySelector('.agc-hist')) return;   // `reset`: аркуш чистий, повтор іде слідом; старе лишається, і місце читача теж
  const html = agm.bodyHTML(), mark = `${agm.state.chatId}\n${html}`;
  /* Та сама розмова тими самими словами (опит після зміни іншої картки): вузли не чіпаємо — фокус, виділене й набране в запиті агента лишаються. */
  if (!force && el.agmMark === mark && el.firstChild) { agmFillAnswers(); markPictures(el, agmShotView()); if (!el.querySelector('.agc-hist')) agmPainted = agm.state.chat; return; }
  el.agmMark = mark;
  const opened = [...el.querySelectorAll('details')].map((d) => d.open);
  const wasHist = !!el.querySelector('.agc-hist');
  const place = wasHist ? agmLeft : { end: agmAtEnd(el), top: el.clientHeight ? el.scrollTop : Number(el.dataset.top || 0) };
  const fk = agmFocusKey();
  const caret = String(fk).endsWith('.agc-custom') ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  el.innerHTML = html;
  attachPictures(el, agmSides, agmShotView());
  const isHist = !!el.querySelector('.agc-hist');
  if (isHist && !wasHist) agmLeft = place;
  el.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
  agmFillAnswers();
  if (isHist) {                                          // перелік відкривається згори й не тікає вниз на перемальовці
    if (!wasHist) el.scrollTop = 0;
    delete el.dataset.unseen;
    agmCards = { ...agmCards, scope: '' };                // картка, що стане на місце рядка переліку, другого кліку подвійного не приймає
  } else {
    const end = agm.state.chat !== agmPainted || !place || place.end;
    agmPainted = agm.state.chat;
    if (end) { el.scrollTop = el.scrollHeight; delete el.dataset.up; }
    else if (wasHist) el.scrollTop = place.top;
    if (end && !el.clientHeight) el.dataset.unseen = '1';   // панель чи вкладку сховано: прокручувати нікуди, це зробить поява (`agmChatShown`)
    agmStampCards(Date.now());
  }
  agmRefocus(fk);
  if (caret) document.activeElement?.setSelectionRange?.(...caret);
}
/** Куди контролер просить поставити фокус (перелік розмов відкрився, рядок видалено, перелік закрито): знімається, щойно елемент намальовано. */
function agmTakeFocus() {
  const sel = agm?.state.focus;
  if (!sel) return;
  const el = composerEl.querySelector(sel) || agentEl.querySelector(sel);
  if (!el) return;
  agm.state.focus = null;
  el.focus();
}
/** Композер: ПОЛЕ не перемальовується ніколи (B2a). Перша побудова на розмову пише розмітку цілком; далі кожен шматок — кнопки місця, чипи, примітка, смуга, черга — малюється окремо й лише коли змінився, а значення поля пишеться,
 *  тільки коли воно відрізняється від стану й не йде IME. Тож текстове поле — той самий вузол від першого малювання до зміни задачі: виділення, історія скасування, IME, фокус не губляться ні на переїзді між місцями, ні на подіях потоку.
 *  Відкрите меню (його вузол знищила б перемальовка смуги) відкладає лише смугу, решта шматків малюється. Середовище перестало бути готовим: композер ховається (`hidden`) і повертається з тим самим полем. */
function agmPaintComposer() {
  const slot = composerEl;
  if (!agm || !composerPlaced()) return;   // композер ніде не стоїть (панель закрита, острівцевого нема): малювати нікуди
  if (!agm.hostWanted()) return;
  const opts = { place: islandCmpOpen ? 'island' : 'panel', canIsland: agmOffersIsland(), pick: mode3() === 'layout' && !agm.openedCard() ? { on: !!composerPick?.active, can: !composerPickBlocked() } : null };   // вибирати елемент є на чому лише у «Макеті»; поле картки — слова лише їй
  composerPickCan = opts.pick ? opts.pick.can : null;
  if (!opts.pick) composerPick?.cancel();
  const parts = agm.composerParts(opts);
  if (!parts) composerPick?.cancel();          // композер ховається: вибирати нема куди
  if (!parts) { if (slot.firstElementChild) slot.hidden = true; return; }
  slot.hidden = false;
  const fk = agmFocusKey();
  if (!slot.querySelector('.ds-composer')) {
    slot.innerHTML = agm.composerHTML(opts);
    paintComposerParts(slot, parts, { prime: true });   // перша побудова вже поклала шматки: лише запамʼятати їх, щоб наступне малювання не переписало те саме
  } else {
    const open = slot.querySelector('.ds-menu:popover-open');
    if (open) {                                        // відкрите меню: смугу домалюємо, коли воно закриється
      if (open.id === 'agc-menu-model') patchMenu(open, parts.left);   // а перелік моделей міг прийти саме зараз — його пункти міняємо на місці
      delete parts.left; delete parts.right; agmParts.add('composer');
    }
    paintComposerParts(slot, parts);
  }
  const ta = slot.querySelector('.ds-reply__ta');
  if (ta && ta.placeholder !== parts.placeholder) ta.placeholder = parts.placeholder;
  const wrote = !!ta && syncComposerValue(slot, agm.state.text, { composing: agmComposing });
  agmSyncSend();
  if (wrote) growReply(ta);
  else if (ta && agmComposing && ta.value !== agm.state.text) agmParts.add('composer');   // запис пропущено через IME: після `compositionend` шматок мусить бути в черзі (F-1)
  if (wrote || slashOpen()) slashSync();   // меню йде за полем і переліком: відправка, чернетка, текст із черги, інша розмова — `input` тут не стається
  /* Меню: дію пункту шле `onSelect` самого `attachMenu` — і для миші, і для Enter/Space (клавіатурний шлях `attachMenu` гасить клік). Делегований клік композера кнопку меню не обробляє. Кожен тригер підключаємо один раз. */
  for (const trg of slot.querySelectorAll('[data-agm-menu]')) {
    if (agmMenuBound.has(trg)) continue;
    agmMenuBound.add(trg);
    const menu = slot.querySelector('#' + CSS.escape(trg.getAttribute('popovertarget') || ''));
    if (menu) attachMenu(trg, menu, { onSelect: ({ item }) => { if (item.dataset.agmAct) agmDispatch(item); } });
    trg.addEventListener('click', () => { if (agm) agm.act('menu-open'); });   // перше відкриття меню створює чат задачі, якого ще нема (значення меню — з типових)
  }
  agmRefocus(fk);
}
/* ── Вибір елемента кнопкою композера (B3b) ───────────────────────────────────────────────────────────────────────── */
const composerPickDoc = () => { try { const d = frame.contentDocument; return d && d.body && d.readyState !== 'loading' ? d : null; } catch (e) { return null; } };
const composerPickBlocked = () => pickBlocked({ layout: mode3() === 'layout', home: homeOpen, presenting: cleanView, module: !!modOpen, visible: composerVisible(), doc: !!composerPickDoc() });
composerPick = createComposerPick({
  getDoc: composerPickDoc, blocked: composerPickBlocked,
  scope: () => `${agm?.key} ${picked} ${pickedPage}`,
  onCancelled: () => composerEl.querySelector('[data-agm-act="pick"]')?.focus({ preventScroll: true }),
  rival: () => cmtAim || !!aimReqShown() || !!inspectorApi()?.on,
  makeAgent: (doc) => createPageAgent({ doc, onEvent: () => {}, pageInfo: () => null }),
  before: () => {
    pageAgent?.cancelPick();
    aimOff();
    const api = inspectorApi();
    if (api?.on) { api.set(false); paintBar(); }
    try { frame.contentWindow.focus(); } catch (e) { /* чужий документ */ }    // Esc бачить сам макет
  },
  onPicked: (el) => {
    agm?.addContext(contextItem(el, { page: [picked, pickedPage].filter(Boolean).join(' / ') }));
    composerEl.querySelector('.ds-reply__ta')?.focus({ preventScroll: true });
  },
  onChange: () => agmPaintComposer(),
});
/** Клавіатурний фокус переживає перемальовку (C-I4): перед нею запамʼятовуємо, ЩО саме було у фокусі (сегмент, меню, кнопка картки), після неї — повертаємо його на такий самий новий вузол. Поле композера має власне збереження виділення. */
let agmFocusIn = null;      // контейнер, що мав фокус перед перемальовкою
/** Що картці «Що змінилось» треба знати про екран. */
function agmShotView() { return { open: picked && !homeOpen ? { it: picked, page: pickedPage || '' } : null, zoom: !!cmtLayer() }; }
function agmShotMarks() { markPictures(agentHost, agmShotView()); }
function agmFocusKey() {
  const a = document.activeElement;
  if (!a || !(agentEl.contains(a) || composerEl.contains(a)) || a.matches?.('.ds-reply__ta')) return null;
  const q = (v) => String(v).replace(/["\\]/g, '\\$&');
  const seg = a.closest?.('[data-agm="ways"], [data-agm="tabs"]');
  if (seg && a.dataset.value !== undefined) return `[data-agm="${seg.dataset.agm}"] [data-value="${q(a.dataset.value)}"]`;
  const shot = a.closest?.('.agc-shot');
  if (shot) {                                                     // картка ходу: ключ несе хід, бо однакових кнопок у розмові багато
    agmFocusIn = agentEl;
    return `.agc-shot[data-turn="${q(shot.dataset.turn)}"] ${a.dataset.value !== undefined ? `[data-value="${q(a.dataset.value)}"]` : `[data-agm-act="${q(a.dataset.agmAct || '')}"]`}`;
  }
  const menu = a.closest?.('.ds-menu');
  const trg = a.closest?.('[data-agm-menu]') || (menu && menu.id ? (composerEl.querySelector(`[popovertarget="${q(menu.id)}"]`) || agentHost.querySelector(`[popovertarget="${q(menu.id)}"]`)) : null);
  if (trg?.dataset.agmMenu) return `[data-agm-menu="${q(trg.dataset.agmMenu)}"]`;
  if (a.matches?.('.agc-custom')) {                                // своя відповідь на питання агента: у тому самому запиті й питанні
    agmFocusIn = agentEl;
    return `.agc-card[data-request="${q(a.closest('.agc-card')?.dataset.request || '')}"] .agc-q[data-key="${q(a.closest('.agc-q')?.dataset.key || '')}"] .agc-custom`;
  }
  const act = a.closest?.('[data-agm-act]');
  if (!act) return null;
  const req = act.dataset.request ?? act.closest('[data-request]')?.dataset.request;
  agmFocusIn = composerEl.contains(a) ? composerEl : agentEl;
  const chat = act.dataset.chat;
  const one = `[data-agm-act="${q(act.dataset.agmAct)}"]${act.dataset.option ? `[data-option="${q(act.dataset.option)}"]` : ''}${req ? `[data-request="${q(req)}"]` : ''}${chat ? `[data-chat="${q(chat)}"]` : ''}`;
  if (!chat) return one;
  /* Рядок переліку розмов: коли він зник, фокус бере наступний, а далі — «Нова розмова». */
  const rows = [...new Set([...agmFocusIn.querySelectorAll('[data-chat]')].map((b) => b.dataset.chat))];
  const next = rows[rows.indexOf(chat) + 1];
  return [one, ...(next ? [`[data-agm-act="chat-open"][data-chat="${q(next)}"]`] : []), '[data-agm-act="chat-new"]'];
}
function agmRefocus(key) {
  if (!key) return;
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected && (agentEl.contains(a) || composerEl.contains(a))) return;
  const boxes = composerEl.contains(a) || agmFocusIn !== agentEl ? [composerEl, agentEl] : [agentEl, composerEl];      // спершу там, де фокус був
  for (const sel of [].concat(key)) {
    const el = boxes[0].querySelector(sel) || boxes[1].querySelector(sel);
    if (el) { el.focus({ preventScroll: true }); return; }
  }
  /* У відкритій картці натиснута кнопка могла зникнути: фокус — у її поле, а без поля — на «Назад»; з body Esc картку не закриває. */
  if (agm?.openedCard()) ((!composerEl.hidden && composerEl.querySelector('.ds-reply__ta')) || agentEl.querySelector('[data-agm-act="card-close"]'))?.focus({ preventScroll: true });
}

/** Id УСІХ пінів зі знімка коментарів — для контролера (видалений коментар із карткою в черзі); `null`, коли знімок не живий: рамка ще вантажиться чи знімок чужий. */
function agmPinIds() {
  if (!cmtSnap || !frameCmtReady || cmtSurface() !== 'frame' || !Array.isArray(cmtSnap.comments)) return null;
  return cmtSnap.comments.map((c) => c?.id).filter((id) => typeof id === 'string');
}
/** Знімок коментарів змінився: номери на торці й у чипах чату — з нього. Видалений коментар зникає з переліку одразу (піна нема), а його хід спиняє сервер. */
function agmPinsMoved() {
  if (!agm) return;
  paintIslandAgent();   // номер на торці — з цього знімка
  if (agm.way() === 'inside') agmSchedule(['composer', 'chat', 'head']);   // з цього знімка — чипи, відкрита картка й запит «команді» (кому піде); після перезавантаження він приходить пізніше за пачку
}
/** Чип контексту читає сам: смуга статусу Claude мінялась — панель могла постаріти. Пачку читає `agmPoller`. */
function agmExternalSync() {
  if (agm && agentOpen) ctxView.sync();
}
/** Пачка задачі за таймером (§1 дизайну карток): події є не для всього («Зовні», чужий агент, друге вікно), тому перелік читається й із закритою панеллю. */
const agmPoller = createPoller({
  active: () => document.visibilityState === 'visible' && !!agm && !homeOpen,
  run: () => agm.poll(),
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') agmPoller.kick(); });
window.__dcAgm = () => (agm ? { key: agm.key, task: currentTaskId, way: agm.way() } : null);   // живі тести: контролер якої задачі тримає панель
window.__dcAgmPaint = () => paintAgent();
window.__dcAgmChat = () => agmPaintChat(true);   // живі тести: перемальовка чату без події (недообрана відповідь мусить пережити її)
/** Т-В21 (6б): розгорнута в «Агенті» картка піна (`pin:<id>`) — його відповіді людина бачила: гасимо «нове» (число в дереві, плашка «Агента») тим самим маркером, що й плашка та «Коментарі».
 *  Бейдж C рахує лише новини ПРО командні коментарі; відповіді на піни агента гаснуть тут, з картки «Агент».
 *  Кличе `paintAgent`, куди сходяться клік по картці, ↑/↓, `openAgent({focus})` і нова відповідь, що прийшла при вже розгорнутій картці. */
function agentSeenOpen() {
  const key = agentUi.open;
  if (typeof key !== 'string' || !key.startsWith('pin:') || !cmtSnap || !Array.isArray(cmtSnap.comments)) return;
  const id = key.slice(4);
  if (![...agentCards.querySelectorAll('.ag-it')].some((n) => n.dataset.key === key)) return;   // картки нема в переліку (пошук, скоуп) — її відповіді не бачили
  const news = newsItems(cmtSnap.comments).filter((c) => c.parent === id);
  if (!news.length) return;
  const seen = cmtSeenSet(news);
  const fresh = news.filter((c) => isNew(c, seen, myName()));
  if (!fresh.length) return;
  cmtMarkSeen(fresh.map((c) => c.id));
  cmtNewsUpdate();
  paintIsland();   // бейдж «нове» на C — у острівці
}
/** Бейджі об'єктів на полотні: показуються при відкритій панелі й завжди — де щось чекає відповіді. */
function agentBadges(force = false) {
  if (!objBadges) return;
  const model = agentModel();
  if (!force && agentBadgesModel === model) return;
  agentBadgesModel = model;
  objBadges.update({ byNode: model.byNode, open: agentOpen });
}
/** Полотно «Флоу» перемальовано (нова розкладка, геометрія, перевірки): панель, пігулка й бейджі беруть свіже. */
function agentAfterFlowPaint() {
  paintIsland();
  paintAgent();
  agentBadges();
}
/** Журнал змінився (опитування, операція контролера): усе, що його показує. Чи дозволена правка на полотні — окреме питання `buildFlow`. */
function agentRefresh() {
  paintIsland(); paintAgent(); agentBadges(); feSyncPoll();
}

function openAgent({ scope, focus } = {}) {
  if (homeOpen || cleanView) return;
  agmPress.cancel();   // агента відкривають просто зараз: те, що чекало, вже не потрібне
  const wasOpen = agentOpen;                              // фокус просить лише той виклик, що картку справді відкрив (повторний виклик на відкритій панелі фокус не краде)
  closeModTool();
  closeHistory();
  closeAgentRivals();
  if (islandCmpOpen) { islandCmpOpen = false; paintIslandAgent(); }   // одне місце за раз (N1): композер над острівцем закривається, вузол одразу їде під чат панелі (`agmPlaceComposer`)
  agentEnsureUi();
  if (scope !== undefined) agentUi.scope = scope;
  if (typeof focus === 'string' && focus !== '') {   // Т-В20 (DВ9): картка `focus` (`pin:<id>` …) розгорнута; закрита — у складеній секції «Готово», тож розкриваємо її
    agentUi.open = focus;
    if (agentModel().sections.done.some((i) => i.key === focus)) agentUi.doneOpen = true;
  }
  agmFocusTab(focus, scope);   // «Тут»: картка фокусу чи скоупу лежить під вкладкою смуги статусів — перемикаємо на неї, щоб її було видно
  agentOpen = true;
  if (!wasOpen && outWay()) outFocusSel = outMove ? '[data-agm-act="place"]' : 'button';   // картку «Зовні» відкрив дизайнер: фокус — на її першу кнопку (з першого малювання чи зміни способу фокус не беремо)
  agentEl.hidden = false;
  document.body.classList.add('with-agent');
  paintAgent(true);
  paintIslandAgent();                                     // картки запитів: панель відкрита — вони в чаті (одне місце за раз)
  agentBadges(true);
  paintBar();
  ctxView.sync();   // панель щойно відкрили (зокрема повернулись із «Налаштувань»): чип читає одразу
  if (typeof focus === 'string' && focus !== '') [...agentEl.querySelectorAll('.ag-it.on')].find((c) => c.dataset.key === focus)?.scrollIntoView({ block: 'nearest' });
}
/** Права панель одна: коментарі й інспектор відступають перед «Агентом». */
function closeAgentRivals() {
  if (cmtOpen) setCommentsOpen(false);
  const api = inspectorApi();
  if (api?.on) api.set(false);
}
function closeAgent() {
  if (!agentOpen) return;
  agentOpen = false;
  ctxView.leave();
  disposeAgentPanel(agentCards);
  agmDestroySegs();
  if (agm) agm.setShown(islandCmpOpen);
  agentEl.hidden = true;
  agentPainted = null;
  document.body.classList.remove('with-agent');
  agentBadges(true);
  paintIsland();
  paintIslandAgent();                                     // панель закрита — запити знову над острівцем
}
/** Пілюля «Агент»: відкрито де завгодно — закрити (друге натискання), фокус — на пілюлю; закрито — відкрити там, де агент відкривався востаннє. */
function toggleAgent() {
  if (agmPress.cancel()) return;                                   // друге натискання знімає те, що чекало
  const at = agentAt();
  if (at === 'panel') { closeAgent(); focusPill(); }
  else if (at === 'island') closeIslandComposer({ focus: true });
  else openAgentAtPlace();
}
/** Відкрити агента там, де він відкривається зараз (збережене місце; панель, де «Тут» не пропонується). Поки це невідомо (дані задачі, чати чи середовище ще не прочитані),
 *  натискання чекає (`agmPress`); збережене «панель» чекати не має чого. */
function openAgentAtPlace() {
  if (homeOpen || cleanView) return;
  agmEnsure();
  if (agmSavedPlace() !== 'panel' && !agmPlaceKnown()) { agmPress.hold(); return; }
  agmOpenNow();
}
function agmOpenNow() { if (agentPlaceNow() === 'island') openIslandComposer(); else openAgent(); }
/** Пілюля показує, що натискання зараховане. До першого малювання острівця (дані задачі ще в дорозі) пігулка стоїть зі стартової розмітки, і `paintIslandAgent` нічого не робить: ставимо атрибут самі. */
function agmPressPaint() {
  if (islandReady) paintIslandAgent();
  else islandEl.querySelector('[data-island="agent"]')?.setAttribute('aria-pressed', String(agmPress.waiting()));
}
/** Обране місце агента. Доки дизайнер його не обирав, «Флоу» й «Огляд» відкривають панель (там правки флоу, а над полотном — його інструменти), «Макет» — над острівцем (C11). */
function agmSavedPlace() {
  let stored = null;
  try { stored = readPlace(localStorage); } catch (e) { /* без сховища — типове місце */ }
  return stored ?? (mode3() === 'layout' ? null : 'panel');
}
function agmPlaceKnown() {
  return placeKnown({ booting: curTask === null && !tasksErr, controller: !!agm, loaded: !!agm && agm.loaded(), failed: !!agm && agm.loadFailed(),
    way: agm ? agm.way() : undefined, runtimeSeen: !!agm && agm.state.runtime !== null });
}
const focusPill = () => islandEl.querySelector('[data-island="agent"]')?.focus({ preventScroll: true });

/* ═══ «Зовні»: картка «агент у вашому вікні» (B3a, O5) ═══ */
/** «Зовні» на задачі, читання чатів уже було: замість композера — картка, у всіх трьох видах. «Дім», простір без теки й спосіб «Тут» її не мають (C9). */
const outWay = () => !!agm && agmAllowed() && agm.state.loaded && agm.way() === 'outside';
/** ОДИН вузол картки: над острівцем його несе `setIslandTop`, у панелі він останній у `#agent-panel`; вміст — з чистих `ownCardModel` / `ownCardHTML`, і переписується лише коли розмітка змінилась. */
/** Стан хука читається ще раз щоразу, коли картка відкривається (він міг змінитись поза канвасом); поки відповіді нема, лишається останній відомий — картка не блимає «не підключено». Збій читання нічого не міняє. */
function refreshHookState() {
  const sid = spaceNow()?.id ?? null;
  if (!sid) return;
  const seq = ++hookReread;
  api(`/api/agents-md?space=${encodeURIComponent(sid)}`).then((r) => { if (seq === hookReread && spaceNow()?.id === sid && r) adoptHookState(sid, r); }, () => {});
}
/** Клавіатура: фокус картки живе через перемальовку (за ключем `data-`, як у обробнику підключення) і переходить на кнопку, яку просили (`outFocusSel`): першу при відкритті, кнопку місця після переїзду. */
const outFocusKey = () => {
  const a = document.activeElement;
  if (!a || !outEl.contains(a)) return null;
  if (a.matches('[data-prompt-copy]')) return '[data-prompt-copy]';
  if (a.dataset.agmAct) return `[data-agm-act="${a.dataset.agmAct}"]${a.dataset.place ? `[data-place="${a.dataset.place}"]` : ''}`;
  if (a.dataset.agent) return `[data-v="agent"][data-agent="${CSS.escape(a.dataset.agent)}"]`;
  return null;
};
/** Прохання про фокус закрите: взяв, картку закрили, людина пішла деінде чи кадри вичерпано. */
function outFocusDrop() {
  outFocusSel = null;
  const w = outFocusWait;
  outFocusWait = null;
  if (w) { cancelAnimationFrame(w.raf); w.off(); }
}
function outFocusNow() {
  if (!outFocusSel) return;
  const seen = outEl.isConnected && !(outEl.offsetParent === null && !outEl.getClientRects().length);
  const b = seen ? outEl.querySelector(outFocusSel) || outEl.querySelector('button') : null;
  if (b) { b.focus({ preventScroll: true }); if (document.activeElement === b) { outFocusDrop(); return; } }
  outFocusRetry();                                       // `focus()` не взяв (чи брати ще нема що): прохання лишається
}
/** Ще раз на наступному кадрі, щонайбільше десять; фокус узяли деінде чи натиснули деінде — одразу досить. */
function outFocusRetry() {
  if (!outFocusWait) {
    const away = () => outFocusDrop();
    document.addEventListener('focusin', away, true); document.addEventListener('pointerdown', away, true);
    outFocusWait = { tries: 0, raf: 0, off: () => { document.removeEventListener('focusin', away, true); document.removeEventListener('pointerdown', away, true); } };
  }
  const w = outFocusWait;
  if (w.raf) return;
  if (w.tries >= 10) { outFocusDrop(); return; }
  w.tries += 1;
  w.raf = requestAnimationFrame(() => { w.raf = 0; outFocusNow(); });
}
function paintOutCard() {
  if (!outWay()) {                                       // інший спосіб чи сторінка: картки нема, вузол порожній і не в панелі
    if (outHtml) { outHtml = ''; outPrompt?.destroy(); outPrompt = null; outEl.replaceChildren(); }
    if (outEl.parentNode === agentEl) outEl.remove();
    outShown = false; outFocusDrop();
    return;
  }
  const at = agentAt();
  if (!at) { outShown = false; outFocusDrop(); return; }   // закрито: вузол лишається як є (секція ще може згасати); невиконане прохання про фокус зникає разом із карткою
  if (!outShown) { outShown = true; refreshHookState(); }      // відкрито: хук перечитати. Фокус тут НЕ беремо: його просить лише той, хто відкрив картку (`openIslandComposer`, `openAgent`)
  const html = ownCardHTML(ownCardModel({ hook: hookSt.state, agents: hookSt.agents, queue: agentModel().sections.queue, cards: agmIslandCards(), listener: agm.cards()?.listener ?? agm.batch().listener, place: at, canIsland: true, busy: outBusy }));
  if (html !== outHtml) {
    outHtml = html;
    outPrompt?.destroy(); outPrompt = null;
    const keep = outFocusKey();
    outEl.innerHTML = html;
    const block = outEl.querySelector('.ds-prompt');
    if (block) outPrompt = attachPrompt(block);            // «Скопіювати»: `writeText` із самого кліку, а коли буфера нема — текст виділяється, без діалогів
    if (keep && !outFocusSel) outEl.querySelector(keep)?.focus({ preventScroll: true });   // фокус лишається на тій самій кнопці
  }
  if (at === 'panel' && outEl.parentNode !== agentEl) agentEl.append(outEl);
  outFocusNow();                                         // у панелі вузол уже на місці; над острівцем його ставить `setIslandTop` (виклик ще раз — після нього)
}
/* Клік по картці: кнопки місця (ті самі дії, що в композера) і «Підключити» / «Оновити» / «Відключити» (той самий запис, що в діалозі «Підключити агента до простору»). Нічого не відправляється. */
outEl.addEventListener('click', async (ev) => {
  const pl = ev.target.closest?.('[data-agm-act="place"], [data-agm-act="collapse"]');
  if (pl && outEl.contains(pl)) { outMove = true; try { agmShellAct(pl.dataset.agmAct, { place: pl.dataset.place }); } finally { outMove = false; } return; }   // після переїзду фокус — на кнопку місця в новому місці
  const b = ev.target.closest?.('[data-th="ag"][data-v="agent"]');
  const sid = spaceNow()?.id;
  if (!b || !outEl.contains(b) || outBusy || !sid) return;
  const id = b.dataset.agent, button = b.dataset.button;
  const name = (hookSt.agents ?? []).find((x) => x?.id === id)?.name ?? id;
  /* Фокус: поки летить запит, кнопка вимкнена й фокус падає в `body` — це не «пішов із картки». Пішов, коли взяв щось поза нею. */
  const wasIn = outEl.contains(document.activeElement);
  let left = false;
  const away = (e) => { if (!outEl.contains(e.target)) left = true; };
  document.addEventListener('focusin', away, true); document.addEventListener('pointerdown', away, true);
  outBusy = true; paintOutCard();
  let data = null;
  try { data = await post('/api/agents-md', { space: sid, agent: id, connect: b.dataset.connect === '1' }); } catch (e) { data = null; }
  outBusy = false;
  if (data && Array.isArray(data.agents)) { if (spaceNow()?.id === sid) adoptHookState(sid, data); toast(t(agentToastKey(data, button), name)); }   // простір міг змінитись, поки летів запит
  else toast(t('frAgentFailed', name));
  paintOutCard();
  document.removeEventListener('focusin', away, true); document.removeEventListener('pointerdown', away, true);
  if (!wasIn || left) return;
  /* Та сама кнопка агента, а коли її вже нема (підключено — рядків нема): «Скопіювати», далі кнопка місця. */
  (outEl.querySelector(`[data-v="agent"][data-agent="${CSS.escape(id)}"]`) || outEl.querySelector('[data-prompt-copy]') || outEl.querySelector('[data-agm-act]'))?.focus({ preventScroll: true });
});

/* ═══ Композер над острівцем (B2a, задачі 4–6) ═══ */
/** Де агент відкриється зараз: збережене місце (на машині), але панель — де «Тут» не пропонується (Флоу, Огляд, Дім, простір без теки, спосіб не «Тут») чи середовище не готове. Сховище не чіпає. */
function agentPlaceNow() {
  const inside = !!agm && agmAllowed() && agm.way() === 'inside';
  return placeOf({ stored: agmSavedPlace(), offered: inside || outWay(), usable: (inside && agm.canCompose()) || outWay() });   // B3a: «Зовні» теж пам'ятає місце — картка над острівцем чи внизу панелі
}
/** «В острівець» у шапці панелі: лише там, де острівцева секція можлива — композер «Тут» чи картка «Зовні». */
const agmOffersIsland = () => (!!agm && agmAllowed() && agm.canCompose()) || outWay();
/** Куди ставити вузол композера: під чат у панелі (панель-місце) — або нікуди, поки його несе секція острівця (`setIslandTop` тримає вузол сам). */
/** Видимість композера змінилась (середовище повернулось, місце чи вкладка панелі змінились) — торець капсули перемальовується в ТОМУ Ж кадрі, інакше на екрані дві відправки чи жодної. */
let capSeenVisible = null;
function agmSyncCap() { if (composerVisible() !== capSeenVisible || (agentOpen && agm?.tab() === 'chat') !== islCardsSeenChat) paintIslandAgent(); }   // вкладка панелі міняє й те, де картки запитів: у чаті чи над острівцем
function agmPlaceComposer() {
  if (!agm || !agm.hostWanted() || islandCmpOpen || !agentOpen) return;   // панель закрита: вузол лишається там, де стоїть (зокрема в секції, що ще згасає): не вириваємо його з неї (S2)
  if (composerEl.parentNode !== agentHost) { agmComposing = false; moveInto(agentHost, composerEl); agmPaintComposer(); agmSyncCap(); }   // переїзд міняє лише батька й кнопки місця (шматок `top`); поле — той самий вузол
}
/** Секція над острівцем: показ слідує за `islandCmpOpen`. Кличеться ЗАВЖДИ після `setIslandAgent` (порядок договору B1); вузол — вузлом, не рядком. */
function paintIslandTop() {
  if (!islandReady) return;
  const isl = islandEl.querySelector('.ds-island');
  if (!isl) return;
  const want = islandCmpOpen && agmAllowed() && !homeOpen && !cleanView && !!agm && agm.canCompose();   // нема «Тут» на цій сторінці (Флоу, Огляд, Дім): секції нема, хоч би прапорець ще стояв
  const wantOut = islandCmpOpen && !homeOpen && !cleanView && outWay();                                // «Зовні»: у секції картка, а не композер
  setIslandTop(isl, want ? composerEl : wantOut ? outEl : null, islandEnv);
}
/** Картки ітерації для острівця: ті самі, що в панелі, але без пошуку й скоупу; `null` — режиму агента тут нема. */
function agmIslandCards() {
  if (!agm || !agmAllowed() || !agm.loaded()) return null;
  const model = !agentUi.query && !agentUi.scope ? agentModel() : panelModel({ sources: agentSources(), checks: [], flowId, lookup: agentLookup, me: myName(), t });
  return cardsModel(agmCardsData(model, true));
}
/** Картка чекає на дизайнера, а пошук чи скоуп панелі її ховає: знімаємо їх і відкриваємо «Картки» — клік по «Чекає» не сміє привести в перелік без неї. `true` — зроблено. */
function agmRevealWaiting() {
  if (!agentUi.scope && !agentUi.query) return false;
  const q = agentUi.query.trim().toLowerCase();
  const waiting = waitingRows(agmIslandCards());
  if (!waiting.some((r) => !(matchesQuery(r.item, q) && inScope(r.item, agentUi.scope)))) return false;
  agentUi.scope = null; agentUi.query = ''; agentUi.searching = false;
  agm.act('tab', { value: 'cards' });
  if (agentOpen) { paintAgent(true); agentBadges(true); paintIslandAgent(); } else openAgent();
  agmFocusWaiting(agmWaitingRow());
  return true;
}
/* «Чекає» в пігулці, а відповідь чекає в переліку (питання в піні, правка флоу) — хоч у «Зовні», хоч у «Флоу»: один клік веде просто до неї. Запит розмови
   в «Тут» веде свій шлях (`BAR_ACTIONS.agent`). Відкритий агент клік, як і був, закриває. */
const agmWaitingRow = (cards = agmIslandCards()) => waitingRows(cards)[0] ?? null;
function agmListWaits(cards) {
  if (agentAt() || islandPrevState !== 'waiting' || !agm || (agm.way() === 'inside' && agm.asking())) return null;
  return agmWaitingRow(cards);
}
/** Картку, що чекає, — розгорнути, на екран, фокус — у її поле відповіді (нема поля — на заголовок). «Побачено» — лише намальоване. */
function agmFocusWaiting(row) {
  if (!row) return;
  const was = agentUi.open;
  agentUi.open = row.item.key;
  paintAgent(true);
  const el = [...agentCards.querySelectorAll('.ag-it')].find((n) => n.dataset.key === row.item.key);
  if (!el) { agentUi.open = was; return; }
  el.scrollIntoView({ block: 'nearest' });
  (el.querySelector('.ds-reply__ta') ?? el.querySelector('button.ag-t'))?.focus({ preventScroll: true });
  agentSeenOpen();
}
function agmGoWaiting() {
  const row = agmListWaits();
  if (!row) return false;
  agm.act('tab', { value: 'cards' });
  openAgent();
  agmFocusWaiting(row);
  return true;
}
/** Торець капсули: «Віддати всі» з острівця. Відкрита панель має свою кнопку під переліком, відкритий композер — свою «↑»: тоді торця нема. */
function agmCapModel(cards = agmIslandCards()) {
  if (!cards || agentOpen || composerVisible()) return null;
  return islandCardsCap({ n: cards.sendKeys.length, ready: agm.way() !== 'inside' || agm.canCompose(), external: agm.way() === 'inside' && agm.state.batch.external === true, t });
}
function openIslandComposer() {
  if (homeOpen || cleanView || islandCmpOpen) return;
  agmPress.cancel();
  agmEnsure();
  if (!agm || !(agm.canCompose() || outWay())) { openAgent(); return; }   // острівцевої секції нема (ні композера «Тут», ні картки «Зовні»): панель
  closeModTool(); closeHistory(); closeAgentRivals();         // ті самі сусіди, що й в `openAgent` (N1)
  islandCmpOpen = true;
  if (outWay()) outFocusSel = outMove ? '[data-agm-act="place"]' : 'button';   // див. `openAgent`: фокус просить лише той, хто відкрив картку
  if (agentOpen) closeAgent();                                // агент видно в одному місці: панель закривається, вузол їде в секцію
  agm.setShown(true);
  agmPaintComposer();
  paintIslandAgent();                                          // `setIslandAgent` — перший (пілюля натиснута, торець зник), `setIslandTop` — другий
  if (!outWay()) composerEl.querySelector('.ds-reply__ta')?.focus({ preventScroll: true });   // картка «Зовні» фокус не забирає: поля в ній нема, Esc працює з пілюлі
}
/** Закрити композер над острівцем. `focus` — повернути фокус на пілюлю (закрив сам дизайнер); текст лишається в контролері. */
function closeIslandComposer({ focus = false } = {}) {
  if (!islandCmpOpen) return;
  islandCmpOpen = false;
  agmComposing = false;
  if (agm && !agentOpen) agm.setShown(false);
  paintIslandAgent();
  if (focus) focusPill();
}
/** Кінець шляху: композер над острівцем більше не доступний — він переходить у панель (вузол той самий, текст лишається), і відкривається панель. */
function agmFallToPanel() {
  islandCmpOpen = false;
  paintIslandTop();
  openAgent();
}
/** «У панель» / «В острівець» / «Згорнути» — дії шапки композера (`data-agm-act`, веде оболонка). Місце запамʼятовується; вузол композера переїжджає, а не копіюється. */
function agmShellAct(name, data) {
  if (name === 'collapse') { closeIslandComposer({ focus: true }); return; }
  const place = data.place;
  if (name !== 'place' || !PLACES.includes(place)) return;
  try { writePlace(localStorage, place); } catch (e) { /* без сховища місце просто не запамʼятається */ }
  if (place === 'panel') {
    agm?.act('tab', { value: 'chat' });                                   // переносять поле: у панелі воно живе на вкладці «Чат»
    openAgent();                                                          // закриває секцію й ставить вузол під чат у панелі одразу
    composerEl.querySelector('.ds-reply__ta')?.focus({ preventScroll: true });
  } else if (agmOffersIsland()) {
    openIslandComposer();                                                 // панель закриває сама (N1)
  }
}
/** Клік по бейджу вузла: панель відкривається зі скоупом на нього (чіп «назва ×»). */
function agentScope(fid, nid) {
  const scope = { flow: fid, node: nid };
  if (agentOpen) { agentUi.scope = scope; agmFocusTab(undefined, scope); paintAgent(true); agentBadges(true); } else openAgent({ scope });
}
/** Узгодження з оболонкою (`paintBar`): панель не живе над «Задачами», в чистому перегляді й поряд з іншою правою панеллю; далі — перемалювати й узгодити опитування. */
function agentSync() {
  if (homeOpen || cleanView || mode3() !== 'layout' || cmtOpen || modOpen || histOpen || inspectorApi()?.on) agmPress.cancel();   // пішов з «Макета» чи відкрив іншу праву панель
  if (islandCmpOpen && (homeOpen || cleanView || !agmAllowed())) closeIslandComposer();   // «Дім», чистий перегляд, Флоу й Огляд: композера над острівцем там нема (C9)
  if (agentOpen && (homeOpen || cleanView || cmtOpen || modOpen || histOpen || inspectorApi()?.on)) closeAgent();
  paintAgent();
  agentBadges();
  feSyncPoll();
}

/* «Показати»: відкрити флоу картки, довести камеру до вузла, виділити вузол чи ребро. Поза «Флоу» — спершу перейти в нього. */
async function agentShow(item) {
  const tg = showTarget(item);
  if (!tg.flow) return;
  const openable = flattenPages(panelPages).filter((f) => f.kind !== 'folder').map((f) => ({ id: f.page.id, name: f.page.name }));
  if (!readFlows(flowRaw, openable).flows.some((f) => f.id === tg.flow)) { agentToast('agErrGone'); return; }   // флоу вже нема (видалили/повернули)
  if (mode3() !== 'flow') await BAR_ACTIONS.mode('flow');
  if (mode3() !== 'flow') return;
  if (flowId !== tg.flow) await openFlow(tg.flow);
  const fl = flowShown?.flows.find((f) => f.id === tg.flow);
  if (!fl) { agentToast('agErrGone'); return; }   // флоу відкрили, а його вже нема у показаному знімку
  const top = typeof tg.node === 'string' ? tg.node.split('#')[0] : null;
  const hasNode = top !== null && fl.nodes.some((n) => n.id === top);
  const ei = tg.edge ? fl.edges.findIndex((e) => e.rawFrom === tg.edge.from && e.rawTo === tg.edge.to) : -1;
  if (ei < 0 && !hasNode && (tg.edge || typeof tg.node === 'string')) { agentToast('agErrGone'); return; }   // ціль зникла: не мовчимо
  if (!flowView) return;
  if (ei >= 0) { flowSelRef = null; flowView.select({ type: 'edge', id: ei }); flowPanelHighlight({ sel: null }); }
  else if (hasNode) { flowSelRef = top; flowView.select({ type: 'node', id: top }); flowPanelHighlight({ sel: top }); }
  if (hasNode) flowView.focus(top, { pulse: true });
}

const agentToast = (key, ...args) => { lastToastKey = key; toast(keyHint(t(key, ...args), isMacPlatform())); };   // тексти пишуть ⌘; на Windows — Ctrl (agUndoDepth)
/** Результат дії шару коментарів → `{ok, code?}` панелі: виняток чи відмова шару — `unavailable`, коментаря в знімку нема — `gone`. */
const cmtAct = (id, fn) => {
  const L = cmtLayer();
  if (!L) return { ok: false, code: 'unavailable' };
  if (!cmtSnap?.comments?.some((x) => x && x.id === id)) return { ok: false, code: 'gone' };
  try { return fn(L) ? { ok: true } : { ok: false, code: 'unavailable' }; } catch (e) { return { ok: false, code: 'unavailable' }; }
};
/* ✓, «Відкрити знову», «Забрати», поки є лише збережена копія (`cmtHeld`): з копії з коментарем нічого не роблять. Клік чекає свіжого
   читання й виконується на ньому; нема в ньому коментаря — «вже нема», читання так і не скінчилось за `CMT_SEARCH_MS` — «не прочитались».
   Знятий клік мовчить. */
const CMT_DROPPED = { ok: false, reason: 'no-change' };
function cmtWaitEnd(id, dropped = false) {
  const w = cmtWaits.get(id); if (!w) return;
  cmtWaits.delete(id); clearTimeout(w.timer); w.done(!dropped && w.own === cmtKeyNow() ? w.run() : CMT_DROPPED);
}
function cmtWaitDrop() { for (const id of [...cmtWaits.keys()]) cmtWaitEnd(id, true); }
function cmtWaited() { for (const id of [...cmtWaits.keys()]) cmtWaitEnd(id); }
function cmtActFresh(id, fn) {
  if (cmtSnap || !cmtHeld()?.comments?.some((x) => x && x.id === id)) return cmtAct(id, fn);
  cmtWaitEnd(id, true);   // на коментар — одна відкладена дія, остання; чужих не чіпає
  return new Promise((done) => {
    cmtWaits.set(id, { own: cmtKeyNow(), done, run: () => (cmtSnap ? cmtAct(id, fn) : { ok: false, code: 'unread' }), timer: setTimeout(() => cmtWaitEnd(id), CMT_SEARCH_MS) });
  });
}
/** ✎ піна агента: закритий пін уже «взятий» (`taken`, чернетка лишається в полі); інакше той самий `editComment`, що й ✎ у «Коментарях». */
function pinEdit(id, text) {
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  if (c && c.status === 'resolved') return { ok: false, code: 'taken' };
  return cmtAct(id, (L) => L.editComment(id, text));
}
/** Дії карток `pin`/`team` (Т-В20, правило 3): методи коментатора — `reply`, `resolveComment`/`reopenComment`, `setMeta`. Нитка одна: командний коментар, доручений агенту,
 *  відповідає в ТОМУ САМОМУ коментарі, що й у «Коментарях». «Забрати» = очистити `meta.assignee` (DВ7); ✎ піна — `pinEdit`. */
const cmtHandlers = (take) => ({
  reply: (id, text) => cmtAct(id, (L) => L.reply(id, text)),
  resolve: (id) => cmtActFresh(id, (L) => { L.resolveComment(id); return true; }),
  reopen: (id) => cmtActFresh(id, (L) => { L.reopenComment(id); return true; }),
  ...(take ? { takeback: (id) => cmtActFresh(id, (L) => L.setMeta(id, { assignee: null })) } : { edit: pinEdit }),
});
/** «Показати» картки тюнера: «Макет» на сторінці першої правки (`<ітерація>/<сторінка>`); інспектор НЕ відкривається — він взаємовиключний з «Агентом» (DВ8). */
async function tunerShow(item) {
  const key = typeof item?.page === 'string' ? item.page : '';
  const cut = key.indexOf('/');
  const it = cut < 0 ? key : key.slice(0, cut), pg = cut < 0 ? null : key.slice(cut + 1);
  if (!it) return;
  if (!(curTask?.iterations || []).some((x) => x.id === it)) { agentToast('agErrGone'); return; }
  const gen = taskSwitchGen;
  await navigating(() => goTo({ ...curLoc(), it, p: pg, st: null, h: null, m: null, v: null }, { stillWanted: () => gen === taskSwitchGen }));
}
/** «Скинути правки тюнера» (Т-В20, правило 4): СВІДОМО — пакет уже «надіслано Клоду», тож питаємо тим самим вікном підтвердження, що й «скинути все» в інспекторі; без «так» нічого не чіпаємо.
 *  Далі: живі стилі зі сторінки макета, порожній пакет у памʼяті (`resetPackage`) і `POST /api/tuner {action:"clear"}` (сервер видаляє файл; повтор безпечний). */
async function tuneResetPackage() {
  const pkg = packageJSON(tuneState);
  if (pkg.status !== 'ready' || !(pkg.editCount > 0)) return { ok: false, code: 'gone' };
  if (!await askYesNo(t('agxTunerResetAsk', pkg.editCount), { danger: true })) return { ok: false, reason: 'no-change' };
  const page = tunePage();
  const here = page ? tuneState.pages[page] : null;
  for (const el of Object.values(here || {})) {
    for (const prop of Object.keys(el.edits || {})) { forgetMissing(el.selector, prop); try { inspectorApi()?.clearBySelector(el.selector, prop); } catch (e) {} }
  }
  tuneState = resetPackage(tuneState);
  inspDecls = new Map();
  agentRefresh();
  for (let i = 0; tuneSaving && i < 100; i++) await new Promise((r) => setTimeout(r, 20));   // запис, що летить, не мусить перегнати очищення
  let ok = false;
  try {
    const res = await fetch('/api/tuner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clear' }) });
    if (res.ok) { tuneRev = (await res.json()).rev ?? null; ok = true; }
  } catch (e) {}
  paintInsp();
  agentRefresh();
  return ok ? { ok: true } : { ok: false, code: 'unavailable' };
}
const agentCtx = {
  show: (item) => {
    if (item?.source === 'pin' || item?.source === 'team') { showComment(item.id); return; }   // Т-В20, правило 6: «Показати» піна — наявним шляхом (сторінка, скрол, підсвітка)
    if (item?.source === 'tuner') { tunerShow(item); return; }
    agentShow(item);
  },
  handlers: { pin: cmtHandlers(false), team: cmtHandlers(true), tuner: { reset: () => tuneResetPackage() } },
  openHistory: () => { openHistory(picked || (curTask?.iterations || []).at(-1)?.id); },   // історія — про ІТЕРАЦІЮ, не про правку
  toast: agentToast,
  ui: agentUi,
  rerender: () => paintAgent(true),
};
/* Рядок, чиє поле відповіді — відповідь КАРТЦІ: агент питає чи сказав, картка щойно готова, або в ній уже є набране. Набране таких полів — чернетка
   картки в контролері: її ж показує відкрита картка. */
const agmAnswerRows = () => [...(agentUi.cards?.groups ?? []).flatMap((g) => g.rows), ...(agentUi.cards?.done ?? [])]
  .filter((r) => r.key && (['waiting', 'gone', 'said'].includes(r.state) || (r.send && r.item.source === 'pin' && r.item.state === 'awaiting')   // урваний хід, а в нитці репліка агента: відповідь на неї — теж віддача
    || (r.state === 'done' && r.recent) || !!agm?.cardDraft?.(r.key)));
const agmAnswerRow = (itemKey) => agmAnswerRows().find((r) => r.item.key === itemKey);
agentUi.cardDraft = (itemKey) => { const r = agmAnswerRow(itemKey); return r && agm ? agm.cardDraft(r.key) : undefined; };
agentUi.onDraft = (itemKey, text) => { const r = agm && agmAnswerRow(itemKey); if (r) agm.act('card-draft', { key: r.key, text }); return !!r; };
/** Набране в рядку картки, яка ще не відповідь (контролер забирає його, відкриваючи картку). */
function agmTakeRowDraft(cardKey) {
  const r = [...(agentUi.cards?.groups ?? []).flatMap((g) => g.rows), ...(agentUi.cards?.done ?? [])].find((x) => x.key === cardKey);
  const typed = (r && agentUi.drafts[r.item.key]) || '';
  if (typed) delete agentUi.drafts[r.item.key];
  return typed;
}
/** Набране в нитці до того, як рядок став відповіддю картці (агент саме спитав), переходить у її чернетку. */
function agmAdoptDrafts() {
  for (const r of agmAnswerRows()) {
    const typed = agentUi.drafts[r.item.key];
    if (!typed) continue;
    delete agentUi.drafts[r.item.key];
    if (!agm.cardDraft(r.key)) agm.act('card-draft', { key: r.key, text: typed });
  }
}
/** Поле під фокусом латка переліку не переписує, а чернетка картки змінюється й не в ньому (пішла, набрана у відкритій картці). Рядок, чиї слова пішли,
 *  уже може й не бути відповіддю картці, тому звіряємо поле КОЖНОГО рядка картки; відправлене поле спорожніє й закривається. */
function agmSyncFields() {
  for (const r of [...(agentUi.cards?.groups ?? []).flatMap((g) => g.rows), ...(agentUi.cards?.done ?? [])]) {
    if (!r.key) continue;
    const ta = [...agentCards.querySelectorAll('.ag-it')].find((n) => n.dataset.key === r.item.key)?.querySelector('.ds-reply__ta');
    const draft = agm.cardDraft(r.key) || agentUi.drafts[r.item.key] || '';
    if (!ta || ta.value === draft) continue;
    const field = ta.closest('.ds-reply');
    if (!draft) { clearReply(field); continue; }
    ta.value = draft;
    const send = field.querySelector('[data-reply-act="send"]');
    if (send) send.disabled = !draft.trim();
    growReply(ta);
  }
}
/** Подія панелі: `fe-close` і `fe-search`/`fe-unscope` — справа оболонки, решта — у контролер запису. */
async function onAgentEvent(ev) {
  if (ev?.type === 'fe-close') {
    closeAgent();
    islandEl.querySelector('[data-act="agent"]')?.focus({ preventScroll: true });
    return null;
  }
  if (ev?.type === 'fe-search') { agmSearchTab(ev.query); return null; }   // `ui` і перемальовку вже зробила сама панель
  if (ev?.type === 'fe-unscope') return null;
  if (ev?.type === 'fe-card') { agmCardAct(ev); return null; }
  if (ev?.type === 'fe-undo') return cardUndo(ev);
  /* Відповідь на картці, де агент чекає, — це й віддача: спершу репліка в нитку, потім картка йде агенту. Репліка не лягла — нічого не віддаємо. */
  const answer = ev?.type === 'fe-reply' && (ev.source === 'pin' || ev.source === 'team') && agm ? agmAnswerRow(ev.key) : null;
  if (answer) { await agm.act('card-say', { key: answer.key, text: ev.text }); return null; }   // репліка це чи `note`, вирішує сервер
  if (ev?.type === 'fe-reply' && ev.source === 'team' && agentUi.cards) return null;   // картки: поле коментаря команди — лише слова КАРТЦІ, у нитку команди з нього не пишемо
  return routePanelEvent(ev, editCtlNow(), { ...agentCtx, me: myName() || OWNER_AUTHOR });   // без імені в шарі коментарів автор усе одно мусить бути непорожнім — інакше відповідь відхиляється; нейтральний `owner`, а не слово з `t()`
}
/** Кнопки карток: «↑», × чи «зупинити», «Відкрити чат», «Додати в чат», «Віддати всі». */
function agmCardAct({ act, value }) {
  if (!agm) return;
  if (act === 'send') agm.act('card-send', { keys: [value] });
  else if (act === 'all') agm.act('card-send', { keys: agentUi.cards?.sendKeys ?? [] });
  else if (act === 'cancel') agm.act('card-cancel', { key: value });
  else if (act === 'chat') agm.act('card-chat', { chat: value });
  else if (act === 'tochat') agm.act('batch-add', { ids: [value] });
  else if (act === 'open') agm.act('card-open', { key: value });
  else if (act === 'drop') agm.act('drop-note', { key: value });
  else if (act === 'reply') agmTeamReply(value);
  else if (act === 'team-retry') agm.act('cards-reload').then(() => agmTeamFresh())?.then(() => agmPinsMoved());   // сервер прочитав; вікно теж мусить побачити слова коментарів, а не чекати свого знімка
  else if (act === 'forget') agm.act('forget-always');
}
bindAgentPanel(agentCards, { ui: agentUi, onEvent: (ev) => { onAgentEvent(ev); }, rerender: () => paintAgent(true) });
agentEl.setAttribute('aria-label', t('agTitle'));
/* «Тут»: делеговані події хоста (чат і композер). Клік — лише по елементах із `data-agm-act`; відповіді форми питання читає чиста `readAnswers`. */
/** Дія елемента `data-agm-act` хоста: один шлях і для делегованого кліку, і для вибору пункту меню (мишею чи клавіатурою). */
function agmDispatch(el) {
  if (!el || !agm || el.disabled) return;
  if (el.dataset.agmAct.startsWith('shot-')) { agmShot(el); return; }
  if (el.dataset.agmAct === 'pick') { composerPick?.toggle(); return; }
  if (isShellAct(el.dataset.agmAct)) { agmShellAct(el.dataset.agmAct, el.dataset); return; }   // місце композера — справа оболонки, не контролера
  const data = { ...el.dataset };
  if (el.dataset.agmAct === 'ask-accept') data.answers = readAnswers(el.closest('.agc-card'));
  if (el.dataset.agmAct === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }   // фіксована команда входу: буфер, а при відмові — людський тост
  if (el.dataset.agmAct === 'chat-delete-ask') {   // видалення розмови необоротне (Claude Code стирає її запис): спершу питаємо
    const ctl = agm, id = ctl.state.chatId;   // підтвердження стосується ЦЬОГО контролера й ЦІЄЇ розмови: інша задача чи чат за час діалогу — не видаляємо
    askYesNo(t('agmDeleteAsk'), { danger: true }).then((ok) => { if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete'); });
    return;
  }
  agm.act(el.dataset.agmAct, data);
}
/* Картка «Що змінилось»: клік по картинці робить те саме, що клік по картинці піна (перегляд коментатора в рамці); «Показати на макеті» обводить
   перший знайдений елемент, а коли його нема — прокручує до ділянки. Пара живе лише для своєї сторінки: відкрито іншу — спершу перехід на неї. */
async function agmShot(el) {
  const row = agm.state.chat.rows.find((r) => r.kind === 'picture' && r.turn === el.dataset.turn);
  if (!row) return;
  if (el.dataset.agmAct === 'shot-zoom') {
    const side = el.closest('.agc-shot')?.dataset.v === 'before' ? row.before : row.after;
    cmtLayer()?._openLightbox(pictureUrl(row.task, side));                       // та поверхня, що показує знімок піна: «Макет», «Огляд», «Флоу»
    return;
  }
  const state = stateFromHash(row.state);                                        // стан флоу, який на картинці, а не типовий
  if (mode === 'canvas' || picked !== row.it || pickedPage !== row.page || stateToHash(pickedState) !== stateToHash(state)) {   // спершу туди, як стрибок до піна
    let pages = null;
    try { pages = (await api(`/api/iteration-pages?it=${encodeURIComponent(row.it)}`)).pages || []; } catch (e) { return; }
    if (!(curTask?.iterations || []).some((x) => x.id === row.it)
        || !flattenPages(pages).some((f) => f.kind !== 'folder' && f.page.id === row.page)) { toast(t('cmtGoGone')); return; }
    frameHash = row.hash ? { it: row.it, page: row.page, hash: row.hash } : null;
    await navigating(() => goTo({ ...curLoc(), it: row.it, p: row.page, st: stateToHash(state), h: null, m: null, v: null }));
  }
  const region = () => { try { frame.contentWindow.scrollTo({ top: Math.max(0, row.box.y - 24), behavior: 'smooth' }); } catch (e) { /* рамки нема */ } };
  if (row.selector) flashSelector(row.selector, row.it, row.page, region);
  else region();
}
/* Клік по `[data-agm-act]`: чат веде `agentHost`, композер — свій вузол (де б він не стояв: у панелі всередині `agentHost` чи над острівцем). Подвійного кроку нема: хост пропускає все, що в композері. */
const CARD_ACTS = new Set(['perm', 'ask-accept', 'ask-decline']);
const agmOnClick = (host) => (e) => {
  const el = e.target.closest?.('[data-agm-act]');
  if (!el || !agm || !host.contains(el)) return;
  if (host === agentHost && composerEl.contains(el)) return;
  if (el.closest('.ds-menu')) return;   // пункти меню веде `attachMenu` (`onSelect`): клік мишею й Enter/Space йдуть одним шляхом, делегований клік їх не дублює
  if (CARD_ACTS.has(el.dataset.agmAct) && (e.detail > 1 || !agmCardOk(el, Date.now()))) return;      // `detail` 2+ — подвійний клік: у системі він буває й довшим за утримання
  agmDispatch(el);
};
agentHost.addEventListener('click', agmOnClick(agentHost));
/* Кнопка історії живе в шапці панелі (`ui.tail`), поза хостом чату. Escape з переліку вертає в чат, з питання про видалення — лише знімає питання. */
agentCards.addEventListener('click', (e) => { if (agm && e.target.closest?.('[data-agm-act="history"]')) agm.act('history'); });
/** Перелік карток наново: недообрана відповідь картки запиту переживає перемальовку. */
function agmRedrawList(model) {
  renderAgentPanel(agentCards, model, t, agentUi);
  agmFillAnswers();
  agmStampList(Date.now());
}
/* Запит агента в картці переліку. Картки переїжджають самі (стан, нова картка), тож другий клік подвійного чи клік у щойно підставлену картку запиту не відповідає:
   кожна зміна порядку карток чи набору запитів і кожна відповідь тримають усі запити переліку `GUARD_MS`. */
let agmListAsks = { sig: '', until: 0 };
function agmStampList(at) {
  const sig = [...agentCards.querySelectorAll('.ag-it')].map((n) => `${n.dataset.key}:${n.querySelector('.agc-card')?.dataset.request ?? ''}`).join('|');
  if (sig !== agmListAsks.sig) agmListAsks = { sig, until: at + GUARD_MS };
}
agentCards.addEventListener('click', (e) => {
  const el = e.target.closest?.('.ag-it .agc-card [data-agm-act]');
  if (!el || !agm || el.disabled || !CARD_ACTS.has(el.dataset.agmAct)) return;
  const at = Date.now();
  if (e.detail > 1 || at < agmListAsks.until || young(Number(el.dataset.since), at)) return;
  agmListAsks.until = at + GUARD_MS;
  const { agmAct: act, request, conversation, option } = el.dataset;
  agm.act('card-answer', { act, request, conversation, option, ...(act === 'ask-accept' ? { answers: readAnswers(el.closest('.agc-card')) } : {}) });
});
/* Enter, утриманий з моменту, коли «Дозволити» команди ще було не тут чи не живе, нічого не дозволяє: повтор клавіші — не натиск. */
document.addEventListener('keydown', (e) => {
  if (e.repeat && e.key === 'Enter' && e.target.closest?.('.agc-card--team [data-option="allow_once"]')) e.preventDefault();
}, true);
/* «Відкрити» з рядка про запит під переліком карток (такий самий рядок композера веде `agmOnClick`). */
agentCards.addEventListener('click', (e) => {
  const b = e.target.closest?.('.agc-elsewhere [data-agm-act="chat-open"]');
  if (b && agm && !agentHost.contains(b) && !composerEl.contains(b)) agm.openAsk(b.dataset.chat);
});
/* «Назад» з відкритої картки: фокус вертається на її заголовок у переліку. */
function agmCloseCard() {
  const k = agm?.openedCard();
  if (!k) return;
  agentUi.wantFocus = `card:${k.replace(/^local:/, 'pin:')}`;   // рядок переліку: `pin:<id>` чи `team:<id>`
  agm.act('card-close');
}
agentCards.addEventListener('click', (e) => { if (e.target.closest?.('[data-agm-act="card-close"]')) agmCloseCard(); });
watchThumbs(agentCards);
agentEl.addEventListener('keydown', (e) => {
  /* Своя відповідь із набраним — як інші поля відповіді: Esc лише знімає фокус. */
  if (e.key === 'Escape' && !e.defaultPrevented && e.target.matches?.('.agc-custom') && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.blur(); return; }
  if (e.key !== 'Escape' || e.defaultPrevented || !agm?.openedCard() || document.querySelector('.ds-menu:popover-open') || (e.target.matches?.('.ds-reply__ta') && e.target.value)) return;
  e.preventDefault();
  e.stopPropagation();
  agmCloseCard();
}, true);
agentEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !agm?.historyOpen() || composerEl.contains(e.target)) return;
  e.preventDefault();
  e.stopPropagation();
  const asked = agm.state.histConfirm;
  agm.act(asked ? 'hist-del-no' : 'history-back', asked ? { chat: asked } : {});
});
composerEl.addEventListener('click', agmOnClick(composerEl));
/* Поле композера — DS-поле відповіді: `attachReplyField` дає відкриття на фокус, ріст, Enter (без Shift), ⌘/Ctrl+Enter й Esc; чернетка йде в контролер, відправка — його `send`. */
attachReplyField(composerEl, {
  enterSends: true,
  onDraft: (_id, text) => { agm?.setText(text); agmSyncSend(); },
  onSend: () => { agm?.act('send'); },
});
/* Enter у ПОРОЖНЬОМУ полі з пачкою пінів: `attachReplyField` без тексту не відправляє, а пачка без тексту відправляється — тож це робить перехоплювач (фаза занурення). */
/* ═══ Меню «/» у полі композера (B3a): команди з події `commands`; вибір кладе `/назва ` у поле й нічого не відправляє ═══ */
const slashEl = document.createElement('div');
slashEl.className = 'agc-slash-slot';
let slashItems = [], slashAt = 0, slashHtml = '';
const slashField = () => composerEl.querySelector('.ds-reply__ta');
const slashOpen = () => slashItems.length > 0;
function slashClose() {
  slashItems = []; slashAt = 0; slashHtml = '';
  slashEl.replaceChildren(); slashEl.remove();
  const ta = slashField();
  if (ta) for (const a of ['aria-controls', 'aria-activedescendant', 'aria-autocomplete']) ta.removeAttribute(a);
}
/** Звіряє меню з полем: рахує збіги, малює список ПЕРЕД полем (у потоці, не поверх: секція над острівцем обрізала б накладене) й веде ARIA комбобокса на самому полі. */
function slashSync() {
  const ta = slashField();
  const items = ta && agm && !agm.openedCard() && agm.state?.chat && document.activeElement === ta ? slashMatches({ text: ta.value, caret: ta.selectionStart, commands: slashDescribed(agm.state.chat.commands, t) }) : [];
  if (!items.length) { if (slashOpen() || slashEl.isConnected) slashClose(); return; }
  if (!slashItems.length || items.map((i) => i.name).join() !== slashItems.map((i) => i.name).join()) slashAt = 0;
  slashItems = items;
  const html = slashMenuHTML({ items, active: slashAt, id: 'agc-slash', label: t('agmSlashLabel') });
  if (html !== slashHtml) { slashHtml = html; slashEl.innerHTML = html; }
  const reply = ta.closest('.ds-reply');
  if (reply && slashEl.nextSibling !== reply) reply.before(slashEl);
  ta.setAttribute('aria-controls', 'agc-slash'); ta.setAttribute('aria-autocomplete', 'list');   // ролі на `<textarea>` не ставимо: для багаторядкового поля вона читачам екрана не підходить
  ta.setAttribute('aria-activedescendant', `agc-slash-${slashAt}`);
  slashEl.querySelector(`#agc-slash-${slashAt}`)?.scrollIntoView?.({ block: 'nearest' });
}
/** Вибір: у поле лягає `/назва `, поле отримує `input` (чернетка йде в контролер тим самим шляхом, що від руки), меню закривається. НІЧОГО не відправляється. */
function slashPick(name) {
  const ta = slashField();
  if (!ta) return;
  ta.value = slashInsert(name);
  ta.setSelectionRange(ta.value.length, ta.value.length);
  slashClose();
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.focus({ preventScroll: true });
}
composerEl.addEventListener('input', (e) => { if (e.target.matches?.('.ds-reply__ta')) slashSync(); });
composerEl.addEventListener('focusin', (e) => { if (e.target.matches?.('.ds-reply__ta')) slashSync(); });
composerEl.addEventListener('focusout', (e) => { if (e.target.matches?.('.ds-reply__ta')) setTimeout(() => { if (slashOpen() && document.activeElement !== slashField()) slashClose(); }, 0); });   // фокус пішов із ПОЛЯ (на кнопку композера теж): меню нема
slashEl.addEventListener('mousedown', (e) => {                // `mousedown`, не `click`: поле не втрачає фокус, і меню не закривається до вибору
  const o = e.target.closest?.('[data-slash]');
  if (!o) return;
  e.preventDefault();
  slashPick(o.dataset.slash);
});
/* Клавіші меню — ПЕРШИМИ (фаза занурення на композері, до Esc нижче й до власних клавіш поля): Esc закриває СПЕРШУ меню і далі не йде (композер над острівцем лишається); ↑ ↓ ходять; Enter й Tab вибирають. */
composerEl.addEventListener('keydown', (e) => {
  if (!slashOpen() || e.isComposing || !e.target.matches?.('.ds-reply__ta')) return;
  if (!composerEl.contains(slashEl)) { slashClose(); return; }   // композер перебудовано (інша задача, простір): меню старого поля не перехоплює клавіші нового
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };   // не просто stopPropagation: другий слухач на тому самому вузлі (Esc секції, B2a) теж у фазі занурення й інакше спрацював би
  if (e.key === 'Escape') { stop(); slashClose(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { stop(); slashAt = slashStep(slashAt, e.key === 'ArrowDown' ? 1 : -1, slashItems.length); slashHtml = ''; slashSync(); }
  else if ((e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) || (e.key === 'Tab' && !e.shiftKey)) { stop(); slashPick(slashItems[slashAt].name); }
}, true);
composerEl.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;   // B3a: меню «/» уже обробило цю клавішу (воно гасить подію `preventDefault`): секція над острівцем тим Esc не закривається Увага: це стосується ВСІХ раніших слухачів у фазі занурення, що гасять Esc: вони разом із меню зупиняють і зняття прицілу, і закриття секції (таких зараз нема)
  if (e.key === 'Escape' && !e.isComposing && !composerEl.querySelector('.ds-menu:popover-open')) {   // Esc: спершу приціл, потім композер над острівцем; відкрите меню закривається своїм Esc
    if (cmtAim || aimReqShown()) { e.preventDefault(); e.stopPropagation(); aimOff(); return; }
    if (islandCmpOpen) { e.preventDefault(); e.stopPropagation(); closeIslandComposer({ focus: true }); return; }
  }
  if (!agm || !e.target.matches?.('.ds-reply__ta') || e.target.value.trim() !== '') return;
  if (replyKey(e, { enterSends: true }) === 'send') { e.preventDefault(); agm.act('send'); }
}, true);
composerEl.addEventListener('compositionstart', () => { agmComposing = true; });
composerEl.addEventListener('compositionend', () => { agmComposing = false; agmSchedule(['composer']); });
composerEl.addEventListener('toggle', (e) => { if (e.newState === 'closed' && e.target.matches?.('.ds-menu') && agmParts.size) agmSchedule([]); }, true);   // `toggle` не спливає — ловимо в фазі занурення: меню закрилось, відкладена перемальовка композера виконується

/** ↶ картки: глибина 1 → `ctl.undo()`, 0 → `dropEdit`, глибше — лише тост. Результат іде в ТОЙ САМИЙ `finishWrite`, що й ⌘Z і жести полотна (тост за `toastKeyFor`, перемальовка при відмові). */
async function cardUndo(ev) {
  const ctl = editCtlNow();
  let r;
  try {
    const d = ctl.undoDepthOf(ev.id);
    if (d > 1) { agentToast('agUndoDepth', d); return null; }
    r = d === 1 ? await ctl.undo() : await ctl.dropEdit(ev.id);
  } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
  return finishWrite(r, 'undo');
}

/* ── Контролер запису (одна черга над `flow.json` і `flow-edits.json`) ──
   По одному на пару «задача | ітерація»: операція, що летить зі старої ітерації, пише у СВОЮ й не чіпає знімок нової (`accept` ігнорує чужі). Усі запити
   самі переривають себе за стелею (`postForm`/`formApi`): контролер таймаутів не має, а завислий запит тримав би всю чергу й опитування. */
const sendBody = async (path, payload) => {
  try { return { status: 200, body: await postForm(path, payload) }; }
  catch (e) {
    let b = null;
    try { b = JSON.parse(e.body); } catch (x) { b = null; }
    return { status: e.status ?? 0, body: b && typeof b === 'object' && !Array.isArray(b) ? b : { ok: false, code: e.code, error: e.message } };
  }
};
function editCtlNow() {
  const tid = curTask?.id ?? null, it = picked;
  const key = `${tid ?? ''}|${it ?? ''}`;
  if (editCtlBox?.key === key) return editCtlBox.ctl;
  const current = () => editCtlBox?.key === key;
  const q = encodeURIComponent(it ?? '');
  const ctl = createEditController({
    flowSend: (flow, rev, extra) => sendBody('/api/flow-save', { it, flow, rev, ...(typeof extra?.history === 'string' && extra.history !== '' ? { history: extra.history } : {}) }),
    flowRead: () => api(`/api/flow?it=${q}`),
    editsSend: (list, rev) => sendBody('/api/flow-edits', { it, edits: list, rev }),
    editsRead: () => api(`/api/flow-edits?it=${q}`),
    flowRestore: ({ sha, rev }) => sendBody('/api/flow-restore', { it, sha, rev }),
    pages: () => flattenPages(panelPages).filter((f) => f.kind !== 'folder').map((f) => ({ id: f.page.id, name: f.page.name })),
    now: () => new Date().toISOString(),
    rnd: Math.random,
    t,
    state: () => ({ raw: flowRaw, rev: flowRev, flowAbsent: flowRaw === null && flowRev === '' && !flowError, flowError, edits: editsRaw, editsRev, editsError }),
    accept: (st) => {
      if (!current()) return;                                   // операція зі старої пари: її знімок не про цей екран
      editsGen += 1;
      const before = `${flowRev}|${flowError ?? ''}|${editsError ?? ''}`;
      flowRaw = st.raw ?? null; flowRev = st.rev ?? '';
      flowError = st.flowError ? (st.flowError === 'unreadable' ? t('toastFlowUnreadable') : String(st.flowError)) : null;
      editsRaw = Array.isArray(st.edits) ? st.edits : []; editsRev = st.editsRev ?? ''; editsError = st.editsError ? String(st.editsError) : null;
      /* Полотно перебудовуємо, лише коли змінився сам флоу чи те, чи його можна правити: відповідь у гілці правки flow.json не чіпає. */
      if (mode3() === 'flow' && before !== `${flowRev}|${flowError ?? ''}|${editsError ?? ''}`) { try { buildFlow(curTask); } catch (e) { render(); } }
      agentRefresh();
    },
  });
  editCtlBox = { key, ctl };
  return ctl;
}

/** Що острівець показує в «Флоу» з дозволеною правкою: активний інструмент і чи є що скасовувати/повторювати (за `ctl.stackSize()`); `null` — інструментів і ↶ ↷ нема. Контролер
 *  не створюємо заради малювання: без нього стек порожній. */
function flowEditIsland() {
  if (mode3() !== 'flow' || !flowEditNow) return null;
  const sz = editCtlBox?.key === `${curTask?.id ?? ''}|${picked ?? ''}` ? editCtlBox.ctl.stackSize() : { undo: 0, redo: 0 };
  return { tool: flowEdit?.tool() ?? 'select', canUndo: sz.undo > 0, canRedo: sz.redo > 0, locked: flowView?.kit().locked() === 'walk', removable: flowEdit?.removable?.() ?? 0 };   // під проходом інструменти створення й ↶/↷ вимкнені (Т-В22)
}

/* ── Опитування журналу: кожні 15 с, лише у «Флоу», лише поки вкладка видима, лише коли є правка new/working і черга контролера порожня ── */
function feSyncPoll() {
  const want = mode3() === 'flow' && !homeOpen && document.visibilityState === 'visible' && editsRaw.some(isOpenEdit);
  if (want && editsPollTimer === null) editsPollTimer = setInterval(() => { feTick(); }, FE_POLL_MS);
  else if (!want && editsPollTimer !== null) { clearInterval(editsPollTimer); editsPollTimer = null; }
}
/** Один крок опитування (`window.__dcPollNow` викликає той самий). Умови перевіряються ТУТ, а не лише при постановці таймера. Повертає, чи було прочитано. */
async function feTick() {
  if (mode3() !== 'flow' || homeOpen || document.visibilityState !== 'visible' || !picked || !editsRaw.some(isOpenEdit)) return false;
  const box = editCtlBox, key = `${curTask?.id ?? ''}|${picked}`;
  if (box?.key === key && box.ctl.busy()) return false;         // операція летить: її `accept` і так віддасть свіжий знімок
  const gen0 = editsGen, it = picked;
  let r;
  try { r = await api(`/api/flow-edits?it=${encodeURIComponent(it)}`); } catch (e) { return false; }   // збій опитування нічого не змінює: стара картина чесніша за порожню
  const nowBox = editCtlBox;
  if (gen0 !== editsGen || picked !== it || `${curTask?.id ?? ''}|${picked}` !== key || (nowBox?.key === key && nowBox.ctl.busy())) return false;   // за час запиту стартувала операція
  const rev = typeof r.rev === 'string' ? r.rev : '';
  const err = r.error ? String(r.error) : (Array.isArray(r.edits) ? null : 'unreadable');
  if (rev === editsRev && err === editsError) return true;       // без змін — нічого не перемальовуємо
  const wasWhy = !!editsError;
  editsRaw = err ? [] : r.edits; editsRev = rev; editsError = err;
  if (!!err !== wasWhy && mode3() === 'flow') { try { buildFlow(curTask); } catch (e) { render(); } }   // чи дозволена правка на полотні змінилось
  agentRefresh();
  return true;
}
document.addEventListener('visibilitychange', () => { feSyncPoll(); });
window.addEventListener('beforeunload', () => { if (editsPollTimer !== null) { clearInterval(editsPollTimer); editsPollTimer = null; } });

/* Тестові входи (I-3): пласкі безумовні глобали, як `__dcIslandInset`/`__dcCmtTheme`; без `?dctest=1` й без перевірки на існування — тест мусить падати, коли входу нема. */
window.__dcT = (key, ...args) => t(key, ...args);
window.__dcPollNow = () => feTick();
/* Т-В20 (правило 8): що в панелі «Агент» — ключі елементів (`pin:<id>`, `team:<id>`, `tuner:pkg`, `flow:<id>`) і кількість по джерелах (без пошуку й скоупа). */
window.__dcAgentItems = () => { const s = agentModel().sections; return [...s.awaiting, ...s.queue, ...s.done].map((i) => i.key); };
window.__dcAgentSources = () => {
  const m = panelModel({ sources: agentSources(), checks: NO_CHECKS, flowId, lookup: agentLookup, me: myName(), t });
  const n = { flow: 0, pin: 0, team: 0, tuner: 0 };
  for (const i of [...m.sections.awaiting, ...m.sections.queue, ...m.sections.done]) n[i.source] = (n[i.source] ?? 0) + 1;
  return n;
};
window.__dcFePanel = (ev) => onAgentEvent(ev);
window.__dcLastToast = () => lastToastKey;
/* flow-2c: П Т-В21 — адресат озброєного інструмента піна (`null` | 'project' | 'local') і знімок коментарів виду на екрані (панель їх малює з нього). */
window.__dcCmtAim = () => cmtAim;
window.__dcAimPending = () => aimReqShown();   // живі тести: запит на приціл, що чекає шар
window.__dcAimTimers = () => aimSched.timers();   // живі тести: таймер і опитування очікування (0 — не стоїть)
window.__dcCmtSnap = () => cmtSnap;
window.__dcOpenHistory = (id) => openHistory(id);
window.__dcFvSelect = (sel) => flowView.select(sel);
window.__dcFvSelection = () => flowView.kit().selection();
window.__dcFvSelectionAll = () => flowView.kit().selectionAll();   // flow-2g Г3: увесь вибір (група) для живих тестів
window.__dcFvEditable = () => !!flowView && flowView.kit().editable();
window.__dcFvIntent = (intent) => onFlowIntent(intent);
/* flow-2c: П Т-В11 — для живих тестів: шар коментатора «Флоу» й замок полотна (проводка `onArmed`). */
window.__dcFlcLayer = () => flc?.layer ?? null;
window.__dcFvLock = () => flowView?.kit().locked() ?? null;
window.__dcFvScope = () => flowView?.kit().deps().scope?.() ?? null;   // П Т-В15-fix2: «<простір>:<задача>», що полотно кладе в `dc-flow-full`
window.__dcRerender = () => render();   // файл `flow.json` перечитано (повний `render()`, режим той самий)

/* Міст: приймаємо ЛИШЕ від вікна рамки відкритого інструмента (`ev.source`): походження непрозоре (`'null'`), на нього
   покладатись не можна. Відповідь не доставляємо, якщо інструмент тим часом закрили чи замінили. */
window.addEventListener('message', (ev) => {
  const bound = modOpen;
  if (!bound || !modFrame || !ev.source || ev.source !== modFrame.contentWindow) return;
  const msg = ev.data;
  const pending = bound.host.handle(msg);
  /* Панель — ізольована рамка: поки фокус у ній, Esc не бачить ні оболонка, ні макет. На час вибору віддаємо фокус макету. */
  if (msg && msg.method === 'page.pick' && pageAgent?.picking) { try { frame.contentWindow.focus(); } catch (e) { /* чужий документ */ } }
  pending.then((rep) => {
    if (modOpen !== bound) return;
    if (rep) modPost(rep);
    else if (msg && msg.method === 'hello' && bound.host.check(msg) === null) {
      modPost(bound.host.event('init', bound.host.initData()));
      if (!bound.inited) { bound.inited = true; pageAttach(); }   // повторний hello — свіжий `init`, але не новий помічник
    }
  });
});
/* Esc під час вибору елемента скасовує лише його: capture на `document` спрацьовує раніше за решту обробників Esc. */
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && pageAgent?.picking) { ev.preventDefault(); ev.stopImmediatePropagation(); pageAgent.cancelPick(); }
  if (ev.key === 'Escape' && composerPick?.active) { ev.preventDefault(); ev.stopImmediatePropagation(); composerPick.cancel({ refocus: true }); }
}, true);
modEl.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  BAR_ACTIONS[el.dataset.act]?.(el.dataset.val, el, ev);
});

/* Шар нового виду спершу читає, і на цей час знімка нема. Агент (перелік карток, картки команди, острівець) бере останній відомий — ЦІЄЇ задачі
   й ітерації, ніколи чужий; кнопки коментатора беруть лише живий `cmtSnap`. Шар памʼятає, чий він: пізня подія старого не стане знімком нової ітерації. */
function cmtKeyNow() {   // простір теж: id задач і ітерацій у різних просторах повторюються
  return `${spaceNow()?.id ?? ''}|${currentTaskId}|${picked}`;
}
const cmtOwner = new WeakMap();
let cmtKept = null;
const cmtWaits = new Map();   // дії з коментарями, що чекають свіжого читання (`cmtActFresh`): id → одна
function cmtKeep(L) {
  if (!L || !cmtSnap) return;
  let own = cmtOwner.get(L);
  if (!own) cmtOwner.set(L, own = cmtKeyNow());
  cmtKept = { own, snap: cmtSnap };
  if (cmtWaits.size) queueMicrotask(() => { if (cmtSnap) cmtWaited(); });
}
function cmtHeld() {
  return cmtSnap ?? (cmtKept?.own === cmtKeyNow() ? cmtKept.snap : null);
}
/** Вид (Макет ↔ Огляд) змінився: панель показує коментатора НОВОГО виду — знімок, вибране, редагування й чернетка старого
 *  не про нього (дії йшли б у чужий шар із чужими id). Коментатор рамки на «Огляді» мовчить (режим вимкнено), а на
 *  поверненні перезвімкнеться, якщо панель відкрита. Той самий вид (повторний `render`) — нічого не скидає. */
let cmtView = null;
function cmtViewSwitch() {
  const surface = cmtSurface();
  if (cmtView === surface) return;
  const was = cmtView;
  cmtView = surface;
  aimReqDrop();   // M-1: запит належить виду
  cmtAim = false; cmtAimAud = null; cmtTool = null;   // 0.42: приціл не переходить між видами — старий шар нижче його знімає
  cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset();
  cmtFresh.clear(); cmtPrevIds = null; pinNews = new Set(); dropNotice('cmt-news');
  if (surface === 'overview') {
    if (was) try { const FL = frame.contentWindow?.CommentLayer; if (FL?.commentMode) FL.setCommentMode(false); } catch (e) {}
    cmtSnap = ovc.layer ? ovc.layer.snapshot() : null;
    cmtKeep(ovc.layer);
    cmtTeamDown = readTeamDown(ovc.layer);
  } else if (surface === 'flow') {
    if (was) try { const FL = frame.contentWindow?.CommentLayer; if (FL?.commentMode) FL.setCommentMode(false); } catch (e) {}
    const L = cmtLayer();   // `flc.layer` (знімок лише ЇЇ шару: `ovc` у «Флоу» мовчить); шару ще нема — його `onReady` дасть знімок
    cmtSnap = L ? L.snapshot() : null;
    cmtKeep(L);
    cmtTeamDown = readTeamDown(L);
  } else {
    const L = cmtLayer();
    cmtSnap = L ? L.snapshot() : null;
    cmtKeep(L);
    cmtTeamDown = readTeamDown(L);
  }
  cmtNewsUpdate();
  paintComments();
  paintIsland();
}
/** Рамка втратила свого коментатора (нова адреса, чужий документ, сторінка без нього): старі картки з мертвими діями
 *  не лишаємо — панель показує «завантажується/недоступно». `sel`: ще й скинути вибір/редагування/чернетку (id належать
 *  старому документу чи каналу). У «Огляді» `cmtSnap` — полотна, його не чіпаємо. */
function dropFrameCmt({ sel = false } = {}) {
  frameAimOff();
  frameCmtReady = false;
  if (cmtSurface() === 'frame') { cmtSnap = null; cmtTeamDown = null; }
  if (sel) { cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset(); cmtFresh.clear(); cmtPrevIds = null; pinNews = new Set(); dropNotice('cmt-news'); }
  paintComments();
}
/** Документ рамки йде (нова адреса, «Оновити», посилання в макеті): приціл жив у його шарі, новий його не успадковує. Знімаємо ОДРАЗУ, а не на `ready` нового
 *  шару — інакше кнопка показує приціл над новою сторінкою, клік по якій нічого не відкриває. Запит, що чекає шар, лишається. */
function frameAimOff() {
  if (!cmtAim || cmtSurface() !== 'frame') return;
  try { const L = frame.contentWindow?.CommentLayer; if (L?.commentMode) L.setCommentMode(false); } catch (e) { /* чужий документ */ }
  cmtAim = false; cmtAimAud = null; cmtTool = null;
  if (aimReq?.taken) aimReqSet(null);
  paintCmtAdd();
  paintIsland();
}
/** `pagehide` документа з коментатором: єдиний знак для переходів, що йдуть повз `render()`. */
function frameCmtGone() { if (cmtSurface() === 'frame') dropFrameCmt(); }
/** Відкритий модальний шар оболонки (палітра/довідка, будь-який діалог `askForm`): клавіші C/H тоді не наші. */
/* Питання чи форма канваса відкриті: модальна картка (`.cv-ask-scrim`) АБО поповер біля кнопки (`.cv-ask-pop`, етап В).
   Поповер не затемнює макет, але клавіатура йому належить так само: нічого глобального під ним не реагує. */
const askUp = () => !!document.querySelector('.cv-ask-scrim, .cv-ask-pop');
const shellModalOpen = () => !!paletteOverlay || askUp() || !!document.querySelector('[aria-modal="true"]');
/** Подія коментатора: `src` — 'frame' чи 'canvas'; подія чужої поверхні — ігнор (поправка 11): шари живі й слухають одне сховище,
 *  а знімок панелі мусить бути знімком ТОГО шару, що на екрані. */
function onCommentsEvent(src, m) {
  if (surfaceOfSrc(src) !== cmtSurface()) return;
  /* `ev.source` не відрізняє документів (WindowProxy переживає навігацію): запізніла посилка СТАРОЇ сторінки після
     скидання рамки не мусить повернути старих карток. Коментатор завжди шле `ready` до першого `change`. */
  if (src === 'frame' && !frameCmtReady && m.ev !== 'ready') return;
  if (m.ev === 'ready') {
    if (src === 'frame') { frameCmtReady = true; try { frame.contentWindow.addEventListener('pagehide', frameCmtGone); } catch (e) { /* чужий документ */ } }
    const L = cmtLayer();
    if (L) { cmtSnap = L.snapshot(); cmtKeep(L); cmtTeamDown = readTeamDown(L); cmtAim = !!L.commentMode; cmtTool = cmtAim ? readTool(L) : null; paintIsland(); }   // 0.42: новий шар (інший документ рамки) прицілу не успадковує
    aimReqOnReady();   // M-1: запит, що прийшов раніше за шар, виконується тепер (після того, як стан прицілу прочитано з шару)
    cmtNewsUpdate();
    paintComments();
    if (src === 'frame') cmtPendingApply(); else flowCmtApply();   // шар «Флоу» запізнився за `render`: відкладений показ чекав саме його
  } else if (m.ev === 'change') {
    if (m.snapshot && Array.isArray(m.snapshot.comments)) { cmtSnap = m.snapshot; cmtKeep(cmtLayer()); cmtNewsUpdate(); paintComments(); if (src === 'frame') cmtPendingApply(); else flowCmtApply(); }
  } else if (m.ev === 'select') {
    cmtSel = typeof m.id === 'string' ? m.id : null;
    paintPinStates();   // пін агента відкриває «Агента», не панель — вибір на піні ставимо тут
    /* DВ9 (усі поверхні — «Макет», «Огляд», «Флоу», і при відкритих «Коментарях»): пін агента відкриває панель «Агент» з розгорнутою карткою
       `pin:<id>` (відкриття «Агента» саме закриває «Коментарі», DВ5); командний — «Коментарі» з виділеним рядком. */
    const selPin = cmtSel ? cmtSnap?.comments?.find((x) => x && x.id === cmtSel) : null;
    if (selPin && panelForPin(selPin) === 'agent') openPinInAgent(`pin:${cmtSel}`);
    else if (!cmtOpen) setCommentsOpen(true); else paintComments();
  } else if (m.ev === 'mode') {
    /* 0.42: режим коментатора — лише приціл (знімається сам після коментаря, Esc чи повторним C/G). Панелей подія не чіпає.
       Подія з рамки летить `postMessage` (асинхронно): істина — живий стан шару, а не повідомлення. */
    const L0 = cmtLayer();
    cmtAim = L0 && typeof L0.commentMode === 'boolean' ? L0.commentMode : !!m.on;
    cmtTool = cmtAim && !homeOpen ? readTool(L0) : null;
    if (!cmtAim) { cmtAimAud = null; if (aimReq?.taken) aimReqSet(null); }   // M-1: коментар поставлено чи Esc — залишок не повертає приціл (запит, що ЧЕКАЄ шар, чужа «mode» не скасовує)
    paintCmtAdd();
    paintIsland();
  }
}
/* Посилки коментатора з рамки (режим хоста, `host=1`). Правило джерела:
   ⛔ `ev.source === frame.contentWindow` — інакше чужа сторінка підсунула б панелі фальшиві картки. Плюс
   `ev.origin === location.origin`: рамка, що пішла на чужий сайт, лишається тим самим вікном (`source` збігається),
   але її посилки — не наші. */
window.addEventListener('message', (ev) => {
  if (ev.source !== frame.contentWindow || ev.origin !== location.origin) return;
  const m = ev.data;
  if (!m || m.type !== 'dc-comments' || !CMT_EVENTS.has(m.ev)) return;
  onCommentsEvent('frame', m);
});
/* C і H — клавіші оболонки (поправка 4): коментатор у режимі хоста їх не слухає, тож ловимо й тоді, коли фокус у макеті. */
/** Поле вводу чи contenteditable — за СПРАВЖНІМ походженням події й за глибоким активним елементом: форма й редагування
 *  коментатора живуть у його shadow DOM, де `ev.target` на вікні рамки ретаргетиться на хост (DIV). Те саме робить
 *  інспектор (`deepTarget`/`activeDeep`/`isEditable` у `vendor/inspector.js`). */
function typingIn(ev, doc) {
  const isEd = (n) => !!n && n.nodeType === 1 && (/^(input|textarea|select)$/i.test(n.localName || '') || !!n.isContentEditable);
  const o = (typeof ev.composedPath === 'function' && ev.composedPath()[0]) || ev.target;
  let a = null;
  try {
    a = doc?.activeElement || null;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  } catch (e) { a = null; }
  return isEd(o) || isEd(a);
}
const frameTyping = (ev) => typingIn(ev, frame.contentDocument);
function frameCmtKey(ev) {
  if (pageAgent?.picking) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.repeat || ev.isComposing) return;
  if (frameTyping(ev) || shellModalOpen()) return;
  if (ev.key === 'F2' && !homeOpen) { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.rentask(); return; }
  const k = (ev.key || '').toLowerCase();
  if (k === 'c' || ev.code === 'KeyC' || k === 'g' || ev.code === 'KeyG') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.askagent(); }   // 0.42: C і G — той самий приціл, з фокусом у макеті теж
  else if ((k === 'h' || ev.code === 'KeyH') && cmtOpen) { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.cmtpins(); }
  else {
    const mk = modKeyOf(ev);
    if (mk) { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.modtool(mk); }
  }
}
const NAV_MAC = isMacPlatform();
const find = createFindBar({ getFrame: () => frame });
/** ⌘F: де саме шукати. «Макет» — плашка; «Огляд» — фільтр сторінок (розгорнувши панель); «Задачі» — пошук задач; інакше не наше
 *  (`false` → рідний пошук браузера лишається). */
function findHere() {
  if (homeOpen) {
    if (homePage !== 'tasks') return false;
    const q = document.getElementById('th-q');
    if (!q) return false;
    q.focus(); q.select();
    return true;
  }
  if (mode === 'canvas') {
    if (canvasView === 'flow') return false;   // «Флоу»: рідний пошук браузера, нічого не розгортаємо
    if (panelCollapsed) setPanelCollapsed(false);
    const f = document.getElementById('pp-filter');
    if (!f) return false;
    f.focus(); f.select();
    return true;
  }
  if (!curTask) return false;
  find.open();
  return true;
}
/** Плашка живе лише над «Макетом»: «Огляд» і «Задачі» її документа не мають. Кличуть `render()` і `enterHome` (після `nav.sync()`). */
function findGuard() { if (find.isOpen() && (mode === 'canvas' || homeOpen)) find.close(); }
/** Клавіші навігації (⌘[ ⌘]) і пошуку (⌘F ⌘G ⇧⌘G), спільні для оболонки й вікна рамки; модифікатор платформний (`navKeyDir`,
 *  `findKeyOf`). `true` — перехоплено (`preventDefault`: інакше рамка пішла б по власній історії, а браузер відкрив би свій пошук).
 *  ⌘G працює лише коли плашка відкрита — інакше лишається «згрупувати» у глобальному keydown нижче. Під модальним ⌘[ ⌘] перехоплюємо,
 *  але не веземо (рідна «Назад» не мусить спрацювати); ⌘F/⌘G не чіпаємо взагалі — рідний пошук у діалозі нікому не шкодить. */
function navKeys(ev) {
  const d = navKeyDir(ev, NAV_MAC);
  if (d) {
    if (!shellModalOpen() && !ev.repeat) (d < 0 ? nav.back() : nav.forward()).catch(() => {});
    return true;
  }
  const fk = findKeyOf(ev, NAV_MAC);
  if (!fk || shellModalOpen()) return false;
  if (fk === 'find') return findHere();
  if (!find.isOpen()) return false;
  if (!ev.repeat) (fk === 'prev' ? find.prev() : find.next());
  return true;
}
/** Те саме у вікні рамки: `frameCmtKey` виходить на будь-якому модифікаторі, тож окремий захоплювач. */
function frameNavKey(ev) {
  /* Esc із фокусом у макеті закриває відкриту плашку; без плашки Esc не чіпаємо (ним користуються коментатор та інспектор). */
  if (ev.key === 'Escape' && !ev.isComposing && find.isOpen()) { ev.preventDefault(); ev.stopPropagation(); find.close(); return; }
  if (navKeys(ev)) { ev.preventDefault(); ev.stopPropagation(); } }
/* ЄДИНА точка, де захоплювач ставиться на документ рамки (новий документ — нове вікно, дублів не буває). Відкрита плашка шукає
   той самий запит у новому документі. */
frame.addEventListener('load', () => {
  try { frame.contentWindow.addEventListener('keydown', frameNavKey, true); } catch (e) { find.rerun(); return; }   // чужий документ: плашка скидає старий «3 / 5»
  if (find.isOpen()) find.rerun();
});
let frameHash = null;   // одноразовий `{it, page, hash}` для наступного `frame.src` (посилання всередині макета)
/* Запобіжник спрацював — ключ «задача|ітерація», де саме: інша задача чи ітерація ходить за посиланнями як звичайно. */
let followLatchKey = null;
let followStamps = [];  // мітки часу переходів за посиланнями — лічильник запобіжника від циклу редиректів
frame.addEventListener('load', () => {
  let w = null;
  try { w = frame.contentWindow; w.addEventListener('keydown', frameCmtKey, true); } catch (e) {
    setFrameRaw(true);   // чужий документ — живого макета нема: «В Figma» вимкнена з причиною
    dropFrameCmt(); // чужий документ: коментатора там нема, старі картки з мертвими діями не лишаємо
    return;
  }
  /* Запобіжник від циклу редиректів рахує АВТОМАТИЧНІ переходи. Справжній (довірений) клік чи клавіша людини в макеті —
     свідомий крок: ходи, що за ним ідуть, не цикл, тож лічильник і замок скидаються. Без цього четвертий клік за 3 с по
     вкладках прототипу вмикав замок, що тримався до кліку по рядку панелі, і коментатор, G та обвідка під курсором
     мовчали на сирому файлі. Слухач — на КОЖНОМУ документі рамки (сирому теж: саме в ньому людина клікає). */
  const userStep = (ev) => { if (ev.isTrusted) { followStamps = []; followLatchKey = null; } };
  w.addEventListener('pointerdown', userStep, true);
  w.addEventListener('keydown', userStep, true);
  /* Чи це коментований документ Deai — один раз, і для маршруту нижче, і для скидання карток. Чужий документ кидає — тоді «ні».
     Запізніле завантаження ІНШОЇ ітерації (поки рамка вантажилась, `picked` змінився) має іншу базу: теж «ні» — навмисно:
     картки скидаються, а наступний `render()` підніме потрібну сторінку. */
  let commented = false;
  try { commented = isDeaiCommented(w); } catch (e) { /* чужий документ */ }
  /* Посилання всередині макета повело рамку на сирий файл сторінки (без коментатора): проводимо її
     через оболонку, як клік по рядку панелі — вона підніме `/commented` із коментатором. */
  if (!commented && mode === 'single' && picked && panelPagesIt === picked) {
    let id = null;
    try { id = assetsPageOf(w.location.pathname, picked, panelPages); } catch (e) { /* чужий документ */ }
    const latchKey = `${currentTaskId}|${picked}`;
    const fd = id && followLatchKey !== latchKey ? followDecision(followStamps, Date.now()) : null;
    /* Зупинка тримається до свідомого кроку користувача. `fd` рахується лише поки замок для цього ключа не ввімкнений, тож `!fd.follow` —
       межа «вимкнено → ввімкнено»: слід у кільці помилок (без жодних імен, у відгук піде як `client_errors`) лягає рівно один раз. */
    if (fd) { followStamps = fd.stamps; if (!fd.follow) { followLatchKey = latchKey; pushErrRing({ message: 'frame-nav: redirect-loop guard on' }); } }
    if (fd && fd.follow) {   // понад 3 переходи за 3 с — цикл редиректів: лишаємо стару поведінку
      let h = '';
      try { h = w.location.hash || ''; } catch (e) { /* чужий документ */ }
      frameHash = { it: picked, page: id, hash: h };
      selFollowsPage(id); pickedPage = id; pickedState = null;
      navigating(() => render());
      return;
    }
  }
  // Той самий origin, але сторінка без коментатора (перейшли на статичний файл): те саме.
  /* Після гілки повернення на `/commented`: сирий файл сторінки дерева от-от стане живим, тож кнопка не блимає вимкненою. */
  setFrameRaw(!commented);
  if (!commented) dropFrameCmt();
  /* Поправка 15: коментатор у `_focusElement` переходить на `meta.url` піна, а в пінів до 0.26.0 там нема `host=1` —
     рамка піднялась би без колбеків і з власною ручкою. Дописуємо `host=1` без запису в історію. */
  try {
    const loc = w.location;
    const q = new URLSearchParams(loc.search);
    if (loc.pathname === '/commented' && q.get('host') !== '1') {
      frameCmtReady = false; cmtSnap = null;
      /* `set`, а не дописування: при `host=0` чи `host=&…` другий `host=1` не перебив би першого (його й читає сервер) —
         рамка йшла б у нескінченне перезавантаження. */
      q.set('host', '1');
      loc.replace(`${loc.pathname}?${q}${loc.hash}`);
    }
  } catch (e) { /* чужий документ */ }
});

/** Увімкнути/вимкнути чистий перегляд (⇧⌘\\, палітра, кнопка повернення).
 *  Інспектор при вході вимикаємо: його оверлей у рамці — теж інтерфейс. */
function toggleClean(on = !cleanView) {
  cleanView = on;
  if (on) composerPick?.cancel();              // композер зникає без перемальовки острівця
  if (on) { const api = inspectorApi(); if (api?.on) api.set(false); }
  if (on && flowChecksOpen) setFlowChecksOpen(false);   // перелік ⚠ — теж інтерфейс: схований, він би ковтнув перший Escape
  if (on && cmtOpen) setCommentsOpen(false);   // панель коментарів — теж інтерфейс, як і інспектор
  if (on) aimOff();                            // і приціл
  if (on) closeModTool();                      // і панель інструмента модуля
  if (on) closeHistory();                      // і історія ітерації
  if (on) closeAgent();                        // і панель «Агент»
  if (on) agmPress.cancel();                   // і натискання, що чекало читання
  applyClean(document, frame, on, { label: t('cleanExit'), title: t('cleanExitTitle'),
    onExit: () => toggleClean(false), onChord: () => toggleClean() });
}
frame.addEventListener('load', () => syncFrame(frame, cleanView, () => toggleClean()));
frame.addEventListener('load', () => { if (modOpen) pageAttach(); else pageDetach(); });
frame.addEventListener('load', () => { composerPick?.cancel(); if (agm) agmPaintComposer(); });   // документ замінили: вибирати нема на чому; кнопка — за новим

/* ── Місце в адресі й власний стек Назад/Вперед (0.40) ─────────────────────────────────────────────────────────────────
   `curLoc()` — стан → місце (`location-model.js`); `nav` пише його в адресу з ОДНОГО місця (`nav.sync()` наприкінці `render()` та
   в `enterHome`) лише через `replaceState` і веде СВІЙ стек Назад/Вперед (історію браузера не чіпає: рамка заповнює її власними
   записами). Дії-переходи огортає `navigating()`: жетон відкривається, `sync()` від `render()` записує один запис, жетон
   закривається в `finally`. */
const curLoc = () => ({
  sp: spaceNow()?.id || null,
  t: currentTaskId || null,
  it: picked,
  p: pickedPage,
  st: stateToHash(pickedState),
  m: mode === 'canvas' ? (canvasView === 'flow' ? 'f' : 'o') : null,
  /* `fl` — лише справжній id флоу відкритого «Флоу» (не віртуальні `__draft`/`__loose`). */
  fl: mode === 'canvas' && canvasView === 'flow' && flowId && flowId !== DRAFT_ID && flowId !== LOOSE_ID ? flowId : null,
  h: homeOpen ? (homePage === 'conn' ? 'settings' : 'tasks') : null,
});
const nav = createNav({
  win: window,
  store: {
    get: () => { try { return sessionStorage.getItem('dc-nav'); } catch (e) { return null; } },
    set: (v) => { try { sessionStorage.setItem('dc-nav', v); } catch (e) { /* без сховища стек живе до перезавантаження */ } },
  },
  getLoc: curLoc,
  goTo: (loc) => goTo(loc),
  onChange: () => paintBar(),
});
/** Дія-перехід (0.40): усе, що вона робить (стан + `render()`), лягає ОДНИМ записом стека; жетон не живе довше дії. */
async function navigating(fn) {
  const tk = nav.open();
  try { return await fn(); } finally { nav.close(tk); }
}
let goGen = 0;
/**
 * «Веди в місце» (0.40): Назад/Вперед, `hashchange`, «Показати» коментар, у майбутньому — «агент відкриває сторінку». Одна функція,
 * що повторює СТАН дій-переходів і робить РІВНО ОДИН `render()` (в «Огляді» — `freshen()`, потім один `render()`, як кнопка режиму).
 * Охоронці ті самі, що в кнопок: майстер (`wiz.requestExit`), незбережена панель «Підключень» (`dismissCnDrawer`), зайняті
 * переходи (`homeOpening`, `tabSwitch`, `creatingIt`). Результат: `true`; `false` — відмовили (стек лишає індекс); `'gone'` — задачі в
 * записі більше нема (стек викидає запис). `stillWanted` — зовнішня умова «ще актуально» (перед `render()`); новіша `goTo`
 * перебиває старішу. Запис у стек тут НЕ робиться: це робить той, хто викликав (`nav.back()` осідає сам; `goToComment` — жетоном).
 * Це явна навігація: задачу з адреси перемикаємо ЗАВЖДИ (правило «перезавантаження йде за сервером» — лише старт, `bootFollowsServer`).
 */
async function goTo(loc, { stillWanted = () => true } = {}) {
  if (homeOpening || tabSwitch || creatingIt) return false;
  if (homeOpen && homePage === 'wiz') {
    await wiz.requestExit();
    if (homeOpen && homePage === 'wiz') return false;   // не вийшов — відмова
  }
  if (cnDrawer && !(await dismissCnDrawer())) return false;
  const gen = ++goGen;
  /* Новіша дія людини перемагає: чужа зміна задачі/простору (`taskSwitchGen`) після НАШОГО перемикання скасовує перехід. `goTo` сам
     `tabSwitch` не ставить. */
  let tgen = taskSwitchGen;
  const live = () => gen === goGen && tgen === taskSwitchGen && stillWanted();
  if (loc.h === 'tasks') { enterHome({ page: 'tasks' }); return true; }
  if (loc.h === 'settings') { await enterConnections(); return homeOpen && homePage === 'conn'; }   // ранній вихід (простір не прочитано, людина пішла) — відмова
  /* Задача (а з нею й простір — `task-switch` перемикає й простір). Невідома — 'gone': запис стека мертвий. */
  const st = await resolveTaskLoc(loc, currentTaskId, async (id) => { if (!(await switchTask(id))) throw new Error('refused'); });
  if (st === 'unknown') return 'gone';   // запит удався, а задачі нема (чи id двозначний): запис стека мертвий
  if (st === 'error') return false;      // збій мережі, непрочитаний простір чи відмова перемикання — відмова, запис ЛИШАЄТЬСЯ
  if (!loc.t && loc.sp && loc.sp !== spaceNow()?.id) {
    try { await post('/api/space-switch', { id: loc.sp }); } catch (e) { return false; }
    await resetSpaceState();
  }
  tgen = taskSwitchGen;   // наше власне перемикання вже відбулось; далі будь-яка інша зміна задачі — чужа й новіша
  if (!live()) return false;
  /* Єдиний await після перемикання — перевірка свіжості «Огляду». Вона йде ДО змін стану (цільова ітерація передається явно), тож
     програна гонка не лишає напівзастосованого місця. */
  const wantCanvas = loc.m === 'o' || loc.m === 'f';
  let canvasIt = null;
  if (wantCanvas) {
    try {
      const its = (await api('/api/task')).iterations || [];
      const want = loc.it || picked;
      canvasIt = its.some((x) => x.id === want) ? want : (its.length ? its[its.length - 1].id : null);
    } catch (e) { canvasIt = null; }
    if (live() && canvasIt) await freshen(canvasIt);
  }
  if (!live()) return false;
  /* Далі — лише синхронно: стан, потім єдиний `render()`. */
  followStamps = []; followLatchKey = null;   // свідомий перехід скидає запобіжник від циклу редиректів
  if (wantCanvas !== (mode === 'canvas')) setModeState(wantCanvas);
  if (wantCanvas) { canvasView = loc.m === 'f' ? 'flow' : 'grid'; lastCanvas = loc.m === 'f' ? 'flow' : 'overview'; }
  if (loc.it && loc.it !== picked) { picked = loc.it; pickedPage = null; pickedState = null; }   // видалена ітерація: `render()` нормалізує до останньої
  if (wantCanvas && canvasIt && canvasIt !== picked) { picked = canvasIt; pickedPage = null; pickedState = null; }
  if (loc.p) { selFollowsPage(loc.p); pickedPage = loc.p; pickedState = stateFromHash(loc.st); }
  if (loc.m === 'f') { flowId = loc.fl || null; flowIdIt = picked; flowIdTask = null; }   // перевірка існування — у `buildFlow` (T13c-2)
  openDd = null;
  if (wantCanvas) maybeAutoShoot();   // як кнопка режиму: `freshen` → автозйомка → ОДИН `render`
  if (homeOpen) await leaveHome(); else await render();
  return true;
}

/**
 * Переключення поточної задачі: `POST /api/task-switch` і скидання пер-задачного
 * стану. Віддає `true`, коли переключило, `false` — коли ні (причину вже показав
 * `tell`). Перемальовку НЕ кличе: кличе викликач — `BAR_ACTIONS.tab` робить
 * `render()`, а вихід з екрана «Задачі» (`homeOpenTask`) — `leaveHome()`, який
 * теж робить один `render()`; два рендери поспіль перезавантажили б рамку двічі.
 */
async function switchTask(val) {
  agmPress.cancel();
  try {
    const sw = await post('/api/task-switch', { id: val });
    /* Увесь пер-задачний стан — ОДНИМ викликом (`resetPerTaskState`, його
       докстрінг): перелік того, що належить задачі, не сміє лежати в тілі
       кнопки, інакше другий вхід перепише половину. Це ЄДИНИЙ вхід до зміни
       задачі в браузері: і вкладки рядка вкладок, і картки екрана «Задачі» ідуть
       через цю функцію (⌘K «Задачі» веде на екран, а не міняє задачу сам), а
       `POST /api/task-new` (бутстрап Liga Design Office) канвас не кличе
       взагалі — його зміну поточної задачі вкладка бачить лише після
       перезавантаження, де `loadTune()` і так читає файл нової задачі.

       Задача може бути з ІНШОГО простору (сервер перемикає й простір: `task-switch`
       шукає по всіх): тоді відповідь називає інший `space`, і забути треба не лише
       задачу, а й усе, що належить простору (`resetSpaceState`, його докстрінг).
       Порівнюємо з тим, що ми знали (`spaceNow`), а не просто скидаємо завжди:
       перемикання в межах простору не має чистити кеш GitLab і мигати смугою. */
    if (spaceChanged(spaceNow()?.id, sw?.space)) await resetSpaceState();
    else await resetPerTaskState();
    /* Статус синку НЕ чекаємо: це мережа (`git fetch`), без VPN вона висіла 75 с, і нова задача не малювалась. Кеш попередньої
       задачі не показуємо (та сама сіра крапка, що на холодному старті), запізнілі відповіді про неї відкидає `glSeq`; новий
       статус питає сам `render()` після малювання (`forgetGl` піднімає `glAfterRender`) — для кожного входу, і для `goTo`. */
    forgetGl();
    currentTaskId = val; taskSwitchGen += 1;
    if (homeReady()) homeData = { ...homeData, current: val };
    return true;
  } catch (e) { tellError(t('errTOpenTask'), e.message); return false; }
}

/** Синхронна частина перемикача «Макет/Огляд» (0.40: спільна для кнопки смуги й `goTo`): стан без `render()`. Тут — і скидання світу
 *  камери (`camWorld`): перемикач — не побічна перебудова, людина чекає побачити «Огляд» спочатку, а не кадр, у якому колись зумнулась. */
function setModeState(wantCanvas) {
  mode = wantCanvas ? 'canvas' : 'single';
  if (wantCanvas) ensureSetup();
  camWorld = null;
  if (wantCanvas) closeModTool();   // «Огляд» — знімки, не живий макет: інструмент модуля там не живе
}

const BAR_ACTIONS = {
  /* ⌘K «Перейменувати задачу» (Task 10): поповер під вкладкою поточної задачі. */
  rentask: () => renameTaskFromTab(currentTaskId),
  /* Дропдаун крошки задачі (фаза И, Р2): ті самі дії, що «⋯» картки, крім «Видалити». */
  tren: () => renameTaskFromTab(currentTaskId),
  ttags: () => editTaskTags(currentTaskId),
  tprev: () => BAR_ACTIONS.openpreview(),
  tmodact: (key) => runModuleAction(key, 'task', currentTaskId, null),
  /* Логотип → екран «Задачі» (`enterHome` нижче: смуга, клас на `body`, запит
     `/api/tasks-overview`). Логотип з «Підключення» теж веде на «Задачі» — тому сторінка названа явно: без
     неї `enterHome` лишив би відкриту. Відкрита панель «Підключення» з незбереженими змінами спершу питає
     «Відкинути зміни?» (`dismissCnDrawer`; під запитом панелі — ігнор), без панелі — як було, синхронно. На сторінці
     майстра (3b) логотип — те саме, що «Закрити майстер» (до створення — «Скасувати»): питає про незбережене кроку 3. */
  home: async () => { if (homeOpen && homePage === 'wiz') { await wiz.requestExit(); return; } if (cnDrawer && !(await dismissCnDrawer())) return; await navigating(() => enterHome({ page: 'tasks' })); },
  /* Вкладка (0.25.0): та сама зміна задачі, що й скрізь (`switchTask`); з «Задач» — через `homeOpenTask`, який і виходить
     з оверлею. Відмова (нема теки, збій) — причину вже показано тостом, вкладка лишається. */
  tab: async (val) => {
    if (!val) return;
    if (homeOpen) { if (cnDrawer && !(await dismissCnDrawer())) return; await homeOpenTask(val); return; }
    /* Зміна задачі вже летить: ще один `task-switch` не запускаємо. Клік по цілі, що вже летить, скасовує чергу (людина
       передумала), клік по іншій — заміщає чергу; перемикаємо на ОСТАННЮ вибрану, коли поточне завершиться. */
    if (tabSwitch) { tabQueued = val === tabSwitch ? null : val; return; }
    if (val === currentTaskId) return;
    if (refuseMissingTask(val)) return;
    tabSwitch = val;
    try { if (await switchTask(val)) await navigating(() => render()); }
    finally { tabSwitch = null; }
    const q = tabQueued; tabQueued = null;
    if (q && q !== currentTaskId) await BAR_ACTIONS.tab(q);
  },
  tabclose: async (val) => {
    const hadFocus = tabsEl.contains(document.activeElement);
    const at = tabs.findIndex((x) => x.id === val);
    const r = closeTab(tabs, val, homeOpen ? null : currentTaskId);
    tabs = r.tabs; saveTabs(); paintTabs();
    if (r.next === 'home') enterHome({ page: 'tasks' });
    else if (r.next) {
      await BAR_ACTIONS.tab(r.next);
      /* Перемикання на сусіда не відбулось (нема теки, збій): людина лишилась на цій задачі, тож її вкладку вертаємо
         одразу, а не чекаємо наступної перемальовки. */
      if (!tabSwitch && !homeOpen && val === currentTaskId && !tabs.some((x) => x.id === val) && curTask && curTaskList) {
        rememberTab(curTask, curTaskList);
      }
    }
    if (!hadFocus) return;
    /* Кнопка, що мала фокус, зникла разом із вкладкою: без цього фокус падає на `body`. Нова активна вкладка, інакше
       сусід на тому самому місці (чи остання), інакше логотип. */
    const btns = [...tabsEl.querySelectorAll('[data-act="tab"]')];
    const target = (r.next && r.next !== 'home' ? tabsEl.querySelector('[data-act="tab"][aria-current="page"]') : null)
      || btns[Math.min(at, btns.length - 1)] || tabsEl.querySelector('[data-act="home"]');
    target?.focus({ preventScroll: true });
  },
  tabnew: () => BAR_ACTIONS.home(),
  /* Назад / Вперед / Оновити (0.40). Назад і Вперед — власний стек (`nav`), не історія браузера. «Оновити»: у «Макеті» лише макет
     (`reloadFrame`), в «Огляді» — перебудувати полотно (`render`). */
  navback: () => nav.back(),
  navfwd: () => nav.forward(),
  navreload: () => { if (homeOpen) return; if (mode === 'canvas') render(); else reloadFrame(); },
  /* Шестерня → «Налаштування» (сторінка `conn`; вхід — `enterConnections`, як у ⌘K) з тим самим захистом незбереженого, що в `home`. */
  settings: async () => {
    if (homeOpen && homePage === 'wiz') { await wiz.requestExit(); return; }
    if (cnDrawer && !(await dismissCnDrawer())) return;
    /* Шестерня на сторінці «Налаштування» вже «натиснута» — повторний клік закриває її: назад у задачу чи в «Задачі», звідки відкрили. */
    if (connOpen()) {
      if (settingsFrom === 'tasks' || !currentTaskId) await navigating(() => enterHome({ page: 'tasks' }));
      else await navigating(() => leaveHome());
      return;
    }
    await navigating(() => enterConnections());
  },
  clean: () => toggleClean(),
  /* Інструмент модуля (api 2): кнопка острівця, пункт ⌘K, літера — перемикач; `modclose` — хрестик панелі. */
  modtool: (key) => { if (modOpen?.key === key) closeModTool(); else openModTool(key); },
  /* Дія модуля з дропдауна ітерації: ціль — відкрита задача й поточна (`picked`) ітерація. */
  modact: (key) => runModuleAction(key, 'iteration', currentTaskId, picked),
  modclose: () => {
    const key = modOpen?.key;
    closeModTool();
    /* Кнопка × зникла разом із панеллю: фокус — на кнопку інструмента в острівці, інакше на першу кнопку острівця. */
    (islTools.querySelector(`[data-act="modtool"][data-val="${CSS.escape(key ?? '')}"]`) || islTools.querySelector('button'))?.focus({ preventScroll: true });
  },

  /* Простори (Deai 1.0, етап 1). `space` — рядок дропдауна фішки (`data-val` = id) і
     пункт ⌘K; `spacenew`/`spaceedit` — його ж футер і привітання. Розкриває дропдаун
     `data-dd="space"` (делегація нижче), а не ці дії: `data-act` закривав би його й
     одразу відкривав. Недоступний простір ПЕРЕМИКАЄМО теж: сервер перемикає реєстр, а
     причину («файл не читається») людина бачить смугою помилки після `render()` —
     єдиний спосіб її дізнатись, тому рядок такого простору лише приглушений. */
  space: async (val) => {
    if (!val || val === spaceNow()?.id) return;
    try { await post('/api/space-switch', { id: val }); }
    catch (e) { tellError(t('errTSpaceSwitch'), e.message); return; }
    await navigating(() => afterSpaceChange());
  },
  spacenew: () => openWizard(),
  spaceedit: () => openSpaceEdit(),
  /* «Підключення» поточного простору (етап 3a): пункт дропдауна фішки, ⌘K і кнопка в голові «Задач». */
  conn: () => { setConnSec('mods'); navigating(() => enterConnections()); },

  mode: async (val) => {
    /* `val` ∈ `flow|layout|overview`. Раннього «`wantCanvas === (mode === 'canvas')` → return» тут НЕМА свідомо: він ковтав би «Флоу» ↔ «Огляд». */
    if (val === mode3()) return;
    const wantCanvas = val !== 'layout';
    await navigating(async () => {
    if (wantCanvas !== (mode === 'canvas')) setModeState(wantCanvas);   // скидає камеру світу лише при вході/виході
    if (wantCanvas) { canvasView = val === 'flow' ? 'flow' : 'grid'; lastCanvas = val; }
    rememberMode(val);
    /* Перемикач — НЕ побічна перебудова: людина свідомо вийшла з полотна (або
       вернулась на нього) і чекає побачити все спочатку, а не кадр, у якому
       колись зумнулась. Забути світ треба саме при перемиканні режиму (`setModeState`): `buildCanvas` переносить
       камеру, поки задача, ітерація й вид ті самі, а вихід і вхід їх не міняють,
       тож без цього рядка «зумнувся → вийшов → вернувся» віддавало б старий кадр
       (перевірка D).

       І саме тут, а НЕ в гілці виходу `applyMode`. Причина СТРУКТУРНА: обробник
       обнуляє світ на КОЖНОМУ кліку незалежно від напрямку, тож на момент
       `buildCanvas` `camWorld` вже `null` за будь-якого переплетення — і коли
       обидва кліки випереджають рендери, і коли повільний сценарій дає
       `render()` побачити `mode === 'single'`. Гілка ж виходу `applyMode`
       спрацьовує лише в другому. Ілюстрація виміром: два кліки поспіль (вийшов і
       одразу назад) не дають жодному `render()` побачити `single` — перший
       долітає до `applyMode` уже після другого кліку, тобто обидва йдуть гілкою
       канваса, і обнулення в `applyMode` лишало D червоною на scale 0.4138
       замість fit 0.3841.

       Скидання світу тепер у `setModeState` (нижче): її кличуть і цей
       обробник, і `goTo` (Назад/Вперед, адреса), тож вихід і вхід в «Огляд» з
       будь-якого шляху забувають камеру в ОДНОМУ місці (`goTo` без цього
       повернув би старий кадр). Вихід кліком по кадру світ не чіпає — як і раніше. */
    if (mode === 'canvas') { await freshen(); maybeAutoShoot(); }
    await render();
    });
  },

  /* Шаблон — це розмір. Гілка ПО ВИДУ несуща: у робочому виді розмір лягає у стиль рамки й коштує нуль (без `render()`, iframe
     не перезавантажується), у «Огляді»/«Флоу» ширина міняє ключі кадрів (`frameKey`) і може запустити зйомку. */
  tpl: (val) => {
    if (mode === 'canvas') {
      const f = canvasTemplates(templates()).find((x) => x.id === val);
      if (f) setCanvasViewport(f.w);
      return;
    }
    const f = templates().find((x) => x.id === val);
    if (f) setViewport(f.w, f.h);
  },
  tpledit: (val) => {
    const f = templates().find((x) => x.id === val);
    if (!f) return;
    tplEdit = { id: f.id, name: f.name, w: sizeStr(f.w), h: sizeStr(f.h), err: {} };
    openDd = 'vp'; paintBar(); focusTplField('name');
  },
  tplnew: () => {
    tplEdit = { id: NEW_ID, name: '', w: sizeStr(vpWidth), h: sizeStr(vpHeight), err: {} };   // розмір — з поточного
    openDd = 'vp'; paintBar(); focusTplField('name');
  },
  tpldel: (val) => {
    const before = templates().find((x) => x.id === val);
    tplStore = removeOwn(tplStore, val);
    persistTemplates();
    followCanvasWidth(before, null);
    tplEdit = null; openDd = 'vp';
    paintBar(); applyViewport();   // розмір кадру лишається; підпис більше не має назви
    bar.querySelector('.dd--tpl .dd-item')?.focus({ preventScroll: true });
  },
  tplreset: (val) => {
    const was = activeTemplateId(templates(), vpWidth, vpHeight) === val;
    const before = templates().find((x) => x.id === val);
    tplStore = resetBuiltin(tplStore, val);
    persistTemplates();
    followCanvasWidth(before, templates().find((x) => x.id === val));
    tplEdit = null; openDd = 'vp';
    const f = templates().find((x) => x.id === val);
    if (was && f) setViewport(f.w, f.h); else { paintBar(); applyViewport(); }
    focusTplRow(val);
  },

  // Інспектор живе ВСЕРЕДИНІ iframe (він оверлей на макеті), а кнопка — тут, у
  // смузі: у макеті вона заважала й губилась серед його ж інтерфейсу. Керуємо
  // ним напряму — iframe тієї самої origin. На bird-view кнопки немає взагалі:
  // там макети вантажаться bare=1 з pointer-events:none, інспектора там нема.
  /* Панель «Коментарі» (0.26.0): дії над живим коментатором поточного виду (`cmtLayer()`); знімок вертає `change`. */
  comments: () => {
    if (homeOpen || cleanView || noTeamComments()) return;   // 0.42: кнопка «Коментарі» — лише панель, приціл не вмикає
    setCommentsOpen(!cmtOpen);
  },
  /* 0.42: C, G, пігулка «Агент» острівця, ⌘K — приціл на один коментар (адресат — у полі). */
  /* B2b: кнопка групи «Коментарі» острівця = клавіша C (приціл), на кожній задачі, також без команди; список команди — пункт меню (`kind === 'team'`, 5a) або побічний ефект кліку (5b, `clickPlan`). */
  cmtaim: () => {
    if (homeOpen || cleanView) return;
    const plan = clickPlan({ variant: CMT_ENTRY, aimOn: aimShown().aim, panelOpen: cmtOpen, team: !noTeamComments() });
    toggleAim();
    if (plan.panel === 'open') setCommentsOpen(true); else if (plan.panel === 'close') setCommentsOpen(false);
  },
  askagent: (v) => { toggleAim(v === 'local' ? 'local' : undefined); },   // B2a: пілюля «Агент» прицілу не несе (`data-act="agent"`); C/G/⌘K — без аргументу, `local` лишився для сумісності
  cmtadd: () => { toggleAim('project'); },                                   // «+» у шапці панелі «Коментарі»: приціл на один коментар для команди
  /* flow-2c: П Т-В11 — «▶ Пройти» (кнопка заголовка й ⌘K). */
  walk: () => { walkStart(); },
  /* flow-2c: П Т-В12 — експорт флоу. З `val` (пункт меню, ⌘K) — запуск виду; без нього — відкрити меню. `exportmore` — пункт «Експорт…» у «⋯» (кнопка на вузькому вікні схована): те саме меню, але на «⋯». */
  export: (kind) => { if (kind) flowExportRun(kind); else flowExportMenu(); },
  exportmore: () => { openDd = 'exportx'; paintBar(); bar.querySelector('.dd--export .dd-item')?.focus({ preventScroll: true }); },
  /* flow-2b: Т-Б16 — пігулка острівця й ⌘K «Панель агента»: перемикач правої панелі (у всіх видах). */
  /* Чекає запит повідомлення з чату — пілюля відкриває «Чат», де він стоїть (`openChat` сам туди веде); запит ходу картки видно й на «Картках». */
  agent: () => { if (capLock.held() || agmRevealWaiting()) return; if (agmGoWaiting()) return; const ask = agentAt() ? null : agm?.asking?.(); if (ask && !ask.here) agm.openChat(ask.chat); else if (ask && !agm.batch().turns.some((x) => x.card && x.chat === ask.chat)) agm.act('tab', { value: 'chat' }); toggleAgent(); },
  /* Торець капсули «↑ N»: віддає всі картки з «↑», не відкриваючи панелі; чернетку й чипи не чіпає. Агент не готовий чи віддача не пішла — відкрити агента, де видно причину.
     Стан читається на кліку, не береться з розмітки: торець міг змінитись між кадром і натисканням. Повторний клік, поки запит у дорозі, гасить контролер. */
  agentcap: async () => {
    if (capLock.held()) return;
    const cards = agmIslandCards(), m = agmCapModel(cards);
    if (!m) return;
    capLock.hold();
    if (m.action === 'send') { await agm.act('card-send', { keys: cards.sendKeys }); if (!agm?.state.sendError) return; }
    openAgentAtPlace();
  },
  /* Хвиля 4: чип «Змінені сторінки» в острівці (`data-act="page"`) — та сама дія, що в рядка панелі (`PANEL_ACTIONS.page`; делегація `#hud` знає лише `BAR_ACTIONS`). */
  page: (val, el, ev) => { PANEL_ACTIONS.page(val, el, ev); },
  /* flow-2b: Т-Б17a — острівець «Флоу»: інструменти V S D A (↶ ↷ з острівця прибрано в Г1 — вони в меню полотна й на ⌘Z) (`setTool`; `aria-pressed` повертає подія `tool` полотна). */
  fxtool: (val) => { if (mode3() === 'flow') flowEdit?.setTool(val); },
  cmtres: (id) => { cmtLayer()?.resolveComment(id); },
  cmtreopen: (id) => { cmtLayer()?.reopenComment(id); },
  /* Кошик (етап В): спершу питання в картці, видаляє лише явне «Видалити». `{ confirmed: true }` — оболонка спитала сама,
     коментатор не показує браузерний `confirm()`. */
  cmtdel: (id) => { cmtDelAsk = id; paintComments(); cmtEl.querySelector('.cmt-acts--cfm .cfm-no')?.focus(); },
  cmtdelyes: (id) => { if (cmtDelAsk !== id) return; cmtDelAsk = null; cmtLayer()?.removeComment(id, { confirmed: true }); paintComments(); },
  cmtdelno: () => closeDelAsk(true),
  cmtedit: (id) => { cmtEditing = id; cmtDraft = null; paintComments(); cmtEl.querySelector('.cmt-edit')?.focus(); },
  cmteditsave: (id) => {
    const ta = cmtEl.querySelector('.cmt-edit');
    if (cmtLayer()?.editComment(id, ta?.value)) { cmtEditing = null; cmtDraft = null; }
    paintComments();
  },
  cmteditcancel: () => { cmtEditing = null; cmtDraft = null; paintComments(); },
  /* Відповіді (0.35): права й `repliesOff` перевіряємо ще раз тут, а не лише в розмітці; виклики шару — у try, як і решта. */
  cmtthread: (id) => { if (cmtThreads.has(id)) cmtThreads.delete(id); else cmtThreads.add(id); paintComments(); },
  cmtreply: (id) => {
    const c = cmtSnap?.comments?.find((x) => x && x.id === id);
    if (!c || c.status !== 'open' || repliesOff(c) != null) return;
    cmtReplying = id; paintComments(); cmtEl.querySelector(`.ds-reply[data-reply-for="${CSS.escape(id)}"] .ds-reply__ta`)?.focus();
  },
  cmtreplysend: (id) => {
    const c = cmtSnap?.comments?.find((x) => x && x.id === id);
    const text = String(cmtReplyDraft.get(id) ?? '').trim();   // чернетку веде onDraft поля на кожен набір
    if (!c || c.status !== 'open' || !text || repliesOff(c) != null) return;
    try { if (cmtLayer()?.reply(id, text)) { cmtReplyDraft.delete(id); if (cmtReplying === id) cmtReplying = null; cmtThreads.add(id); } } catch (e) {}
    paintComments();
  },
  cmtreplycancel: (id) => { cmtReplyDraft.delete(id); if (cmtReplying === id) cmtReplying = null; paintComments(); },
  cmtredit: (key) => { if (!isOwnReply(replyOf(...splitReplyKey(key)))) return; cmtReplyEdit = key; cmtReplyEditDraft = null; cmtReplyDelAsk = null; paintComments(); cmtEl.querySelector('.cmt-redit')?.focus(); },
  cmtreditsave: (key) => {
    const [cid, rid] = splitReplyKey(key);
    if (!isOwnReply(replyOf(cid, rid))) return;
    try { if (cmtLayer()?.editReply(cid, rid, cmtEl.querySelector('.cmt-redit')?.value)) { cmtReplyEdit = null; cmtReplyEditDraft = null; } } catch (e) {}
    paintComments();
  },
  cmtreditcancel: () => { cmtReplyEdit = null; cmtReplyEditDraft = null; paintComments(); },
  cmtrdel: (key) => { if (!canDeleteReply(replyOf(...splitReplyKey(key)))) return; cmtReplyDelAsk = key; paintComments(); cmtEl.querySelector('.cmt-reply .cfm .cfm-no')?.focus(); },
  cmtrdelyes: (key) => {
    if (cmtReplyDelAsk !== key) return;
    cmtReplyDelAsk = null;
    const [cid, rid] = splitReplyKey(key);
    if (!canDeleteReply(replyOf(cid, rid))) { paintComments(); return; }
    try { if (cmtLayer()?.removeReply(cid, rid) && cmtReplyEdit === key) { cmtReplyEdit = null; cmtReplyEditDraft = null; } } catch (e) {}
    paintComments();
  },
  cmtrdelno: () => closeReplyDelAsk(true),
  cmtcarry: (id) => { cmtLayer()?.carry(id); },
  cmtshot: (id) => { cmtLayer()?.openShot(id); },
  cmtsec: (k) => { if (k in cmtExpanded) { cmtExpanded[k] = !cmtExpanded[k]; paintComments(); } },
  /* flow-2c: Т-В20b — рядковий вигляд (DВ10). `cmtrow` — клік/Enter по рядку: вибрати й показати пін (як давній `cmtshow`); повторний — згорнути.
     `cmtkeep` (вміст рядка, де людина пише чи клацає) обробника НЕ має: найближчий `[data-act]` лишає рядок як є. */
  cmtrow: (id) => {
    if (cmtSel === id) { cmtSel = null; paintComments(); return; }
    /* flow-2c: Т-В21-fix (M-5) — рядок ранньої ітерації лише виділяємо й розгортаємо на місці: політ до піна перекинув би «Макет» на стару ітерацію (його «Перенести», кошик і знімок лишаються в рядку). */
    if (cmtSnap?.comments?.find((x) => x && x.id === id)?.scope === 'earlier') { cmtSel = id; paintComments(); return; }
    showComment(id);
  },
  cmtsearch: () => {
    if (cmtSearching || cmtQuery !== '') { cmtSearching = false; cmtQuery = ''; paintComments(); return; }
    cmtSearching = true; paintComments(); cmtEl.querySelector('#cmt-q')?.focus();
  },
  cmtassign: (id) => { cmtLayer()?.setMeta?.(id, { assignee: 'claude' }); },
  cmtunassign: (id) => { cmtLayer()?.setMeta?.(id, { assignee: null }); },
  cmtpins: () => { cmtLayer()?.togglePins(); },
  /* Режими й заморозка коментатора — в острівці (поправка 19); `data-val` — режим. */
  cmtmode: (m) => {
    const L = cmtLayer();
    if (!L || typeof L.setMode !== 'function') return;
    if (!(L.commentMode ?? cmtAim)) toggleAim();   // F-16: рішення за правдою шару (як у `toggleAim`), не за дзеркалом, що відстає від події `mode`; F-3 (C4: меню є й при відкритій панелі без прицілу): вибір режиму озброює шар сам, повз оболонку; ввімкнути приціл — рівно як C (проход і інспектор зупинено, адресат за правилом C)
    if (L.setMode(m)) cmtTool = readTool(L);
    paintIsland();   // і коли шар відмовив: меню лишається зі станом шару, а не з тим, що людина вибрала
  },
  cmtfreeze: () => { const L = cmtLayer(); if (cmtTool && L && typeof L.setFreeze === 'function') { if (L.setFreeze(!cmtTool.freeze)) cmtTool = readTool(L); paintIsland(); } },

  inspector: () => {
    const api = inspectorApi();
    if (!api) return;                    // макет ще вантажиться
    if (!api.on && cmtOpen) setCommentsOpen(false);   // коментарі й інспектор — взаємно виключні
    if (!api.on) aimOff();                            // і приціл: обидва беруть клік по макету
    if (!api.on) closeHistory();                      // і історія ітерації
    if (!api.on) closeAgent();                        // і панель «Агент»
    api.set(!api.on);
    // Легка перемальовка замість `syncInspectorBtn`: та сама причина, що й
    // нижче в `frame`-обробнику завантаження — контрол іноді живе ще й
    // дублікатом у «⋯», і саме перемальовка ту другу копію теж підсвічує.
    // Той самий рядок гасить і панель (Task 5 Плану B): `paintBar()` кличе
    // `paintInsp()` усередині себе, тож ОДНА кнопка — «інспектор увімкнено» —
    // і в смузі, і в панелі лишається одним рішенням, а не двома.
    paintBar();
  },

  /* Крихта предка. Індекс резолвить САМ оверлей (`pinAt`): масив предків
     живий лише там, і передавати сюди елементи означало б дати панелі
     другий шлях до DOM макета. */
  inspcrumb: (val) => {
    inspectorApi()?.pinAt(val);
    paintInsp();
  },

  /* Поле панелі властивостей. Застосування — на Enter і на `change` (див. слухачі панелі нижче), не на кожну
     літеру: «Enter застосовує, Esc скасовує» (спека, розділ «Поле»). Усі шляхи ведуть в ОДИН `tuneSet` через
     `tuneWrite`: «накрутити» — одна дія, чим би її не зробили, і різні шляхи до інлайн-стилю розійшлися б у тому,
     що записано в пакет. `paintInsp()` тут не кличемо: панель перемальовує сам оверлей (`_tuned` → `_emit` →
     `onChange`), і другий виклик означав би дві перемальовки на одну правку. */
  insptune: (val, el) => inspCommit(el),
  insptunecolor: (val, el) => inspCommit(el),
  /* Кнопка «до ДС»: пише правку зі `snap` у КОЖНУ властивість поля (пара — дві). Повернення до токена мусить лягти
     в пакет тим самим шляхом, що будь-яка правка; відрізняє його лише `snap` — він каже читачеві, що вибрано ТОКЕН. */
  inspsnap: (val, el) => tuneWrite(String(el.dataset.props || el.dataset.prop).split(' ')
    .map((p) => [p, el.dataset.val, { token: el.dataset.token, value: el.dataset.val }])),
  /* «N поза ДС»: фокус на наступне бурштинове поле по колу. Курсор — модульна змінна, а не `activeElement`: клік по
     самій кнопці забирає фокус, і «наступне від активного» щоразу давало б перше. */
  inspnextoff: () => {
    const list = [...inspEl.querySelectorAll('.insp-f[data-off]')];
    if (!list.length) return;
    inspOffAt = (inspOffAt + 1) % list.length;
    const f = list[inspOffAt].querySelector('.insp-fi');
    f?.focus();
    f?.scrollIntoView?.({ block: 'nearest' });
  },
  inspalign: (val, el) => {
    const [c, r] = String(val).split(',').map(Number);
    tuneWrite(alignWrites(el.dataset.dir, c, r));
  },
  inspdir: (val) => tuneWrite([['flex-direction', val === 'column' ? 'column' : 'row']]),
  /* «+»: заливка пише `background-color`; обведення — три довгі властивості (рядка `border` у звіті немає). Токен, якщо
     колір узято з ДС, їде як `snap` (читач пакета бачить, що вибрано ТОКЕН). */
  inspadd: (val, el) => {
    const color = el.dataset.color || '';
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    const snap = el.dataset.token ? { token: el.dataset.token, value: color } : null;
    if (val === 'fill') tuneWrite([['background-color', color, snap]]);
    else if (val === 'stroke') tuneWrite([['border-style', 'solid'], ['border-width', '1px'], ['border-color', color, snap]]);
  },
  inspsides: () => { inspSides = !inspSides; paintInsp(); },

  /* Ручки ПІДВАЛУ (Task 15, переїхав у T-39). Тіла — у `tuneDrop`/
     `tuneDropAll`/`tuneNote`/`tuneReady` поруч із `tuneSet`: усе, що міняє
     модель тюнера, лежить в одному місці, інакше «скинути» з двох різних
     поверхонь розійшлося б у тому, що саме лишається на макеті.
     `data-sel` — ключ ЕЛЕМЕНТА, `data-prop` — властивість: у списку змін
     нічого не запінено, тож адресувати правку більше нічим.

     ⛔ `insptuneoff` (скидання ОДНІЄЇ правки з рядка звіту) тут більше немає:
     разом із перекресленим «було» пішла й кнопка, якою те «було» й було.
     Скидання однієї правки лишилось РІВНО одне — хрестик у списку змін
     (`insptunedrop`), і це не втрата дії, а зникнення другого входу в неї. */
  insptunedrop: (val, el) => tuneDrop(el.dataset.sel, el.dataset.prop),
  insptuneall: () => tuneDropAll(),
  insptunenote: (val, el) => tuneNote(el.value),
  insptuneready: () => tuneReady(),

  publish: async (val, el) => {
    const lbl = el.querySelector('.lbl-pub');
    const prevText = lbl ? lbl.textContent : null;
    el.disabled = true;
    if (lbl) lbl.textContent = t('publishBusy');
    /* Публікація Vercel триває хвилини, і людина встигає перейти на іншу задачу чи в інший простір. Тому «хто, де й чия» захоплюється
       ДО запиту: рішення «ЛІГА чи модуль» — за простором ВИКЛИКУ (`sp0`), а не поточним (інакше модульна відповідь у ЛІГА-просторі нової
       задачі не давала б жодного підтвердження, а ЛІГА-відповідь у модульному — чужу плашку), і плашка з `render()` належать лише
       задачі, з якої публікували (`sameTask`); на іншій — короткий тост із назвою (`publishReaction`). */
    const t0 = currentTaskId;
    const sp0 = spaceNow();
    const label0 = curTask ? (curTask.jira || curTask.id || '') : '';
    const sameTask = () => currentTaskId === t0 && !spaceChanged(sp0?.id, spaceNow()?.id);
    const sentIt = !!picked;
    /* Сервер міг позначити відкриту ітерацію ще ДО відмови (`it`), а відмова `render()` не кличе: без цього крапка лишалась би
       знятою до ручного оновлення. Не чекаємо й не показуємо другого діалогу, якщо перемальовка впала. */
    const refreshAfterFail = () => {
      if (!sentIt || !sameTask()) return;
      try { Promise.resolve(render()).catch(() => {}); } catch (_) { /* перемальовка — допоміжна */ }
    };
    try {
      /* Свіжа задача має єдину ітерацію НЕпозначеною: сервер позначає відкриту (`it`), лише коли нічого не позначено. */
      const r = await post('/api/publish', picked ? { it: picked } : {});
      // Обгортку превʼю збирає САМ сервер у момент публікації, тому правка в
      // app/*.py доїжджає на зовнішній URL лише після перезапуску канваса й
      // ПОВТОРНОЇ публікації. Сервер порівнює mtime свого коду з часом старту —
      // показуємо ГОЛОСНО і ДО решти реакції: на успішному деплої далі йде лише
      // render() з раннім return, і попередження не було б видно ніде
      // (фідбек 25.08.2026). Текст приходить з сервера — тому без t().
      /* Превʼю спільної задачі — у ВЛАСНИКА (рішення 29.09.2026): з чужої машини
         публікація йде у СВОЄ превʼю, і це треба сказати вголос, інакше
         дизайнер роздає менеджеру посилання, яке задачею не є. Домен із
         суфіксом — той самий клас з боку Vercel (fb-29092026-210ec1). Усе
         одним вікном: кілька `tell` підряд лягли б одне на одне. */
      /* Коментарі до превʼю не додано (модуль коментарів недоступний, 2b-2): публікація вдалась, але в превʼю їх нема —
         без цього рядка людина роздала б посилання й шукала б причину в консолі глядача. Код — з моделі (лише безпечні
         символи), текст — зі словника. */
      const cmtCode = commentsUnavailableCode(r);
      const warn = [r.code_stale,
        r.not_task_link && r.url ? t('publishNotTaskLink', r.not_task_link, r.url) : null,
        r.domain_warning,
        cleanupWarning(r),
        cmtCode ? t('publishCommentsUnavailable', cmtCode) : null].filter(Boolean);
      if (warn.length) tell(warn.join('\n\n'));
      const view = publishReaction(r, sp0, sameTask());
      /* Людина вже на іншій задачі: тост із назвою — і ВСЕ. Ні `render()`, ні плашки: вони належали б новій задачі. */
      if (view.show === 'toast') { toast(t(view.key, label0)); return; }
      /* ЛІГА (зашитий код) — рівно як було: лише `render()`. */
      if (view.kind === 'legacy') { render(); return; }
      if (view.kind === 'remote') {
        /* Модуль «за адресою» (Vercel, 2b-1): відповідь має `url` і не має `local`. Спершу оновлюємо задачу —
           сервер у ній уже склав `publish_share_url` (з фрагментом-паролем, коли превʼю з паролем), і обидві кнопки
           беруть посилання звідти: UI його не складає. Збій перемальовки — не збій публікації (вона вдалась): без
           `try` він потрапив би в `catch` нижче й показав «Не вдалося» без плашки. Плашка стійка (`notice`), бо тост за
           3 с зникав би раніше, ніж людина встигне натиснути; її гасить `resetPerTaskState`. «Відкрити» веде на посилання з
           паролем (власник не впирається в гейт), але лише коли воно безпечне (`remoteOpenUrl`: https, без облікових даних,
           ASCII), `noopener` — щоб відкрита сторінка не мала `window.opener`. Попередження модуля (`warnings`) чи
           нейтральна підказка (`verified: false`) — другим рядком, як текст. */
        try { await render(); } catch (e) { /* публікація вдалась; плашка нижче все одно потрібна */ }
        /* Перемальовка — це `await`: людина могла встигнути перейти, поки вона йшла. */
        const late = publishReaction(r, sp0, sameTask());
        if (late.show === 'toast') { toast(t(late.key, label0)); return; }
        const share = remoteShareUrl(curTask, r.url);
        const openUrl = remoteOpenUrl(share, r.url);
        const lines = remoteNoticeLines(r).map((l) => (l.key ? t(l.key) : l.text));
        notice('publish-remote', t(view.key), [
          ...(openUrl ? [{ act: 'open', label: t('publishOpen'), run: () => window.open(openUrl, '_blank', 'noopener') }] : []),
          { act: 'copy', label: t('copyLink'), run: () => copyLinkText(share) },
        ], null, lines);
        return;
      }
      /* Публікація МОДУЛЕМ (простір без інтеграцій, `static-publish`): відповідь без `url` і без `dir`,
         зате з `local` — адресою на оригіні канваса. Без цієї гілки вона падала б нижче в «Деплой не
         вдався: —», хоч публікація вдалась. Адресу з відповіді відкриваємо лише відносною
         (`safeLocalUrl`), а плашка з «Відкрити» — стійка (`notice`), бо тост за 3 с зникав би раніше,
         ніж людина встигне натиснути. */
      if (view.kind === 'local') {
        const local = safeLocalUrl(r.local?.url, location.origin);
        render();
        /* Плашка стійка, а значить може пережити свою задачу: її гасить `resetPerTaskState` (перемикання
           задачі й простору). `noopener` — відкрита сторінка (чужий код макета під пісочницею) не має
           доступу до `window.opener`, тобто до канваса. */
        notice('publish-local', t(view.key),
          local ? [{ act: 'open', label: t('publishOpen'), run: () => window.open(local, '_blank', 'noopener') }] : []);
        return;
      }
      pushErrRing(publishRingEvent('publishDeployFailed'));
      tell(t('publishDeployFailed', r.iterations, r.dir, r.deploy_error || '—'));
      refreshAfterFail();
    } catch (e) {
      /* Коди відмов модульної публікації — людським текстом (`publishErr`), решта — як було. */
      const m = publishErr(e);
      tell(t(m.key, ...(m.reasonKey ? [t(m.reasonKey)] : m.args)));
      pushErrRing(publishRingEvent(m.key, e?.code));   // слід для відгуку: ключ і код, без тексту сервера
      refreshAfterFail();
    } finally {
      /* Кнопка оживає на ВСІХ шляхах — і після раннього `return` (тост, ЛІГА, плашка), і коли `render()` чи `notice()` кинули:
         інакше стара кнопка (її не замінила перемальовка, бо та не відбулась) лишалась би вимкненою з «Публікую…» назавжди.
         Перемальована смуга дає нову кнопку, а цей `el` уже відчеплений, тож і там нічого не псується. */
      el.disabled = false;
      if (lbl) lbl.textContent = prevText;
    }
  },

  retry: () => { render(); },

  /* Оновлення інструмента (0.23.0): пігулка в смузі (`update`) і пункт ⌘K «Що нового» (`updatenotes`) відкривають той самий діалог;
     «Перевірити оновлення» (`updatecheck`) питає remote зараз. Логіка — `openUpdateDialog`/`checkUpdateNow` нижче. */
  /* З пігулки в рядку вкладок — поповер під нею (етап В); з ⌘K чи «Налаштувань» якоря нема — модальна картка. */
  update: (val, el) => openUpdateDialog(el?.classList?.contains('upd-pill') ? el : null),
  /* «Відгук» (смуга) і «Баг / ідея» (⌘K): той самий діалог, на будь-якому екрані й без задачі (`openFeedback`). */
  /* З кнопки острівця — поповер над нею (етап В); з ⌘K якоря нема — модальна картка. */
  feedback: (val, el) => openFeedback(el?.closest?.('#hud') ? el : null),
  intro: () => openIntro(),
  updatenotes: () => openUpdateDialog(),
  whatsnew: () => { const e = whatsNewFor(updateInfo?.current); if (e) openWhatsNew([{ version: updateInfo.current, ...e }], false); },   // ⌘K: запис поточної версії завжди, `*-seen` не пише
  updatecheck: () => checkUpdateNow(),

  // ── крошка ітерації: дії, яких у старій смузі не було зовсім (лише в
  // панелі) — логіка та сама, що в колишнє меню пілюлі (прибране у фазі И)/`#pp-newit`, написана тут
  // наново, бо `renderPanel()` — межа Task 4. ──────────────────────────────
  /* Перемкнути ітерацію. Гілка `freshen()`+`maybeAutoShoot()` — та сама, що
     була в обробнику `#pp-itsel` старої панелі: без неї перемикання в
     «Огляді» показувало б застарілі кадри без бейджів. Перенесена без змін. */
  iter: async (val) => {
    if (!val || val === picked) return;
    await navigating(async () => {
      picked = val;
      pickedPage = null; pickedState = null;
      openDd = null;
      await loadPages();
      if (mode === 'canvas') { await freshen(); maybeAutoShoot(); }
      await render();
    });
  },
  /* ⌘K і смуга — ті самі дії, що й меню рядка переліку: без діалогів `prompt`. «Перейменувати» й «Видалити» відкривають
     дропдаун ітерації з полем/питанням на поточній; «Нова»/«Дублювати» — копія поточної з відкритим полем назви. */
  newit: () => createIteration(picked),
  dupit: () => createIteration(picked),
  renit: () => { if (picked) { openDd = 'iter'; startItRen(picked); } },
  delit: () => {
    if (!picked || (curTask?.iterations || []).length <= 1) return;
    openDd = 'iter';
    iterUi = { ...IT_NONE, del: picked };
    paintBar();
    bar.querySelector('.it-cfm .cfm-no')?.focus({ preventScroll: true });
  },

  /* Меню рядка ітерації (фаза И, Р4): історія та дії модулів над ЦІЄЮ ітерацією (`id::ключ`). Видалення, перейменування,
     «Дублювати» й «Нова» — у делегації кліку смуги (лишають дропдаун відкритим). */
  ithist: (id) => openHistory(id),
  /* ⌘K «Історія ітерації» — для поточної (`picked`, інакше найновішої). */
  histcur: () => openHistory(picked || (curTask?.iterations || []).at(-1)?.id),
  /* «Видалені» (патч після 0.36.0): «Повернути» з переліку — той самий шлях, що й з тосту (ітерація стає обраною; новий номер —
     тост). Дропдаун уже закрила загальна делегація кліку. */
  itback: (slot) => {
    const x = (curTask?.iteration_trash || []).find((y) => y.trash === slot);
    restoreIteration(slot, x?.label_text || slot, currentTaskId);
  },
  /* ⌘K «Видалені ітерації»: дропдаун ітерації з розгорнутим розділом. */
  ittrash: () => {
    if (!(curTask?.iteration_trash || []).length) return;
    openDd = 'iter';
    iterGone = true;
    paintBar();
    revealGone();
    bar.querySelector('.it-gone-h')?.focus({ preventScroll: true });
  },
  itmodact: (v) => {
    const i = String(v).indexOf('::');
    if (i > 0) runModuleAction(v.slice(i + 2), 'iteration', currentTaskId, v.slice(0, i));
  },

  // ── дропдаун синку з git: адреси `vcs-*` (старі, з префіксом gitlab, лишились псевдонімами для хука) ──────
  glpush: async () => {
    if (!glCache) return;
    /* Підпис репозиторію в текстах — той самий нормалізований, що в смузі й палітрі: у ЛІГА «GitLab» (тексти 0.7.0
       дослівно), у звичайному просторі — з відповіді статусу, а без нього нейтральний «Git». */
    const lbl = glLabelNow();
    /* Статус ще не відомий: перший опит натрапив на лок дзеркала (іде клон, відправка чи отримання). Далі нема чого
       питати в git — кажемо це й перепитуємо статус, щоб стан не лишився «зайнято» назавжди. */
    if (glCache.busy) { tell(t('vcsErrBusy')); await refreshGitlab(); render(); return; }
    /* Кеш уже каже, що останній запит статусу впав, — другий запит до git
       приречений на ту саму помилку. Кажемо ЇЇ, а не повторюємо виклик: код із власним текстом (немає мережі, ключ)
       — ним, решта — причиною як є. */
    if (glCache.error) { tell(glFailText(glCache, lbl, t('errFailed', glCache.error))); return; }
    try {
      const r = await post('/api/vcs-push', { it: picked });
      if (r.blocked === 'behind') tell(t('glBehindMsg', r.behind, lbl));
      /* Відмова «це чужа ітерація» мусить сказати ЧИЯ і що робити. Без цієї
         гілки вона падала в загальну «Синк не вдався: —»: у відповіді
         `foreign` немає поля `error`, тобто людина бачила прочерк замість
         причини. */
      else if (r.blocked === 'foreign') tell(t('glForeignMsg', r.author || '—'));
      /* Відмова git чи модуля — 200 `{ok: false, error, code}`: код із власним текстом (немає мережі, ключ, «іде
         синхронізація», погана ціль) каже людині, ЩО робити; решта кодів — загальне повідомлення з причиною сервера. */
      else if (!r.ok) tell(glFailText(r, lbl, t('glSyncFailedMsg', r.error || '—', lbl)));
      else if (r.catchup) toast(t('glCatchupToast', lbl));
      else if (r.changed === false) toast(t('glNothingToSendToast', lbl));
      else if (r.pushed) toast(t('glPushedToast', r.sha || '—', lbl));
    /* `requestErrText`: 400 від `send_error` (немає ролі чи цілі, погана ітерація) приходить HTML-ом, причина — в рядку статусу. */
    } catch (e) { tellError(t('errTVcsPush'), requestErrText(e)); }
    await refreshGitlab(); render();
  },

  glpull: async () => {
    const lbl = glLabelNow();
    const go = await askYesNo(t('glPullConfirmMsg', lbl), { yes: t('glPullConfirmYes') });
    if (!go) return;
    try {
      const r = await post('/api/vcs-pull', {});
      /* Pull, який упізнав власний вміст, ітерації не заводить — і мусить
         сказати це вголос. Без тоста кнопка виглядає зламаною: дизайнер
         натиснув, і НІЧОГО не сталось. */
      if (r.unchanged) toast(t('glPullUnchangedToast', r.same_as || '—', lbl));
      /* Своє, але старше за мою роботу: привезене — історія, робота йде з форка
         моєї найсвіжішої (рішення власника 29.09.2026, fb-29092026-d64d35). */
      else if (r.continue_from && r.fork) toast(t('glPullOlderToast',
        t('iterTag', itNum(r.iteration.id)), t('iterTag', itNum(r.continue_from)),
        t('iterTag', itNum(r.fork.id)), lbl));
      /* Відмова git приходить 200-ю `{ok: false, error, code}` (а «шлях не знайдено в репо» — без `code`), тож `catch`
         її не бачить: без цієї гілки pull, що не вдався, мовчав би — а мовчазна кнопка виглядає зламаною. */
      else if (r.ok === false) tell(glFailText(r, lbl, t('glSyncFailedMsg', r.error || '—', lbl)));
      await refreshGitlab(); render();
    } catch (e) { tellError(t('errTVcsPull'), requestErrText(e)); }
  },

  /* Синк із git у ЛІГА налаштовується правкою `tasks.json` (`gitlab_cfg()` у `serve.py`), а не на «Підключенні»: відкриття
     екрана підбивало б людину ввімкнути явний `git-sync`, що перекрив би зашитий шлях ЛІГА без `gitlab_ssh_key` (спека 4a,
     «Простір ЛІГА»). Кажемо РЕАЛЬНЕ місце правки, а не вигадуємо кнопку, якої нема. Деінде — звичайний простір: репозиторій
     задається на «Підключенні», на картці модуля ролі `vcs` (`enterConnections('vcs')` — фокус і прокрутка до неї). */
  glsetup: () => { if (isLegacyVcs(spaceNow())) tell(t('glSetupMsg')); else enterConnections('vcs'); },

  /* `web` віддає свій модуль: відкриваємо лише `http(s)` (`vcsWebUrl`) — `javascript:`/`file:` не історія, а смуга такого пункту не малює. */
  glhistory: () => {
    const web = vcsWebUrl(glCache?.web);
    if (web) { window.open(web, '_blank', 'noopener'); return; }
    /* Статус ще «зайнято»: куди вести — невідомо, і мовчати не можна (пункт показано саме тому, що web ще не знаємо). */
    if (glCache?.busy) tell(t('vcsErrBusy'));
  },

  // ── дропдаун публікації: `togglepub` — заміна старого `[data-toggle]`,
  // `openpreview`/`copylink` — нові контроли моделі (те, що робив `#pp-copy`
  // в панелі для сторінки, тут — для задачі/ітерації в смузі). ────────────
  togglepub: async () => {
    const it = curIter();
    if (!it) return;
    try { await post('/api/publish-toggle', { id: it.id }); render(); }
    catch (e) { tellError(t('errTPublish'), e.message); }
  },

  openpreview: () => {
    /* Ціль — з моделі: ЛІГА-URL, локальна адреса `/published/<простір>/<задача>/` канваса або адреса,
       яку опублікував модуль «за адресою» (Vercel): її відкриваємо лише після `safeRemoteUrl`, і саме за посиланням з паролем
       (`remoteOpenUrl`), щоб власник не впирався у власний гейт. */
    const target = previewTarget(curTask, spaceNow());
    if (!target) return;
    const url = target.remote ? remoteOpenUrl(target.share, target.url) : target.url;
    if (url) window.open(url, '_blank', 'noopener');
  },

  /* Тиша Teams на канал задачі. Вимкнути — спільна дія (тиша для ВСІХ, хто
     коментує цей проєкт), тому з підтвердженням; увімкнути — без. */
  teamsnotify: async () => {
    if (!teamsMute || teamsMute.error) return;
    const mute = !teamsMute.muted;
    if (mute && !(await askYesNo(t('askTeamsMute', teamsMute.channel), { yes: t('teamsMuteYes') }))) return;
    try {
      teamsMute = await post('/api/teams-mute', { muted: mute });
      /* Тост — зі СТАНУ, а не з наміру: тиша могла лишитись через батьківський
         канал (`via`), і «увімкнено» тоді було б неправдою (ревʼю 1.52). */
      if (teamsMute.muted === mute) toast(t(mute ? 'toastTeamsMuted' : 'toastTeamsOn'));
      else tell(t('teamsStillMuted', teamsMute.via || teamsMute.channel));
      paintBar();
    } catch (e) {
      tellError(t('errTTeamsMute'), e.message);
      teamsMute = null;
      paintBar();
      loadTeamsMute();
    }
  },

  /* Пароль превʼю модуля (0.33.0): веде в «Налаштування → Модулі» з шухлядою на полі пароля. */
  modpw: () => { openDd = null; openPublishPassword(); },

  /* Пароль превʼю (ідея 02.09.2026). Пишемо лише в tasks.json: гейт у зібраному
     превʼю міняє ПОВНА публікація (вона ж ставить його в кожну сторінку). Тому
     відповідь чесно ділиться на три: ще не публікувалось / той самий / превʼю
     зі старим — і в останньому випадку пропонуємо оновити публікацію одразу. */
  pubpw: async () => {
    openDd = null;
    const next = await ask(t('askPreviewPw'), curTask?.preview_password_custom ? curTask.preview_password : '');
    if (next === null) { render(); return; }
    let r;
    try { r = await post('/api/preview-password', { password: next }); }
    catch (e) { tellError(t('errTPreviewPw'), e.message); render(); return; }
    await render();
    const state = curTask?.publish_url ? r.preview_gate?.state : 'none';
    if (state === 'stale') {
      const go = await askYesNo(`${t('pwSavedRepublish')}\n\n${t('pwMachineNote')}`, { yes: t('update') });
      if (go) document.querySelector('#bar [data-act="publish"]')?.click();
      return;
    }
    tell(`${t(state === 'current' ? 'pwSavedSame' : 'pwSavedNotPublished')}\n\n${t('pwMachineNote')}`);
  },

  figma: () => copyToFigma(),

  copylink: async () => {
    const target = previewTarget(curTask, spaceNow());
    if (!target) return;
    /* Пароль невідомий (секрети не читаються) — посилання з порожнім ключем менеджеру б не відкрило превʼю: показуємо помилку, не копіюємо. */
    if (copyLinkRefused(curTask, spaceNow(), target)) { tell(t('pwUnreadable')); return; }
    const pageId = pickedPage && pickedPage !== 'main' ? `${picked}/${pickedPage}` : picked;
    /* Локальне посилання — адреса канваса БЕЗ фрагмента з паролем: пароль модуля — секрет, якого UI не
       знає (посилання збирає `copyUrl`, `spaces-model.js`); ЛІГА-посилання — як було, з паролем і сторінкою. */
    /* Публікація модулем «за адресою» (Vercel): `copyUrl` кладе `publish_share_url` ДОСЛІВНО — фрагмент із паролем
       склав сервер, і ЛІГА-шний `preview_password` тут не бере участі. */
    const url = copyUrl(target, { origin: location.origin, pageId, password: curTask.preview_password || '' });
    await copyLinkText(url);
  },
};

/**
 * Кладе посилання в буфер й каже про це тостом; спільний для «Скопіювати посилання» в дропдауні і в плашці
 * «Опубліковано на Vercel». `url` порожній — нічого не робимо (нема що копіювати).
 */
async function copyLinkText(url) {
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    toast(t('toastCopied'));
  } catch (e) {
    /* Фолбек, коли clipboard недоступний (не-https, відмовлені права):
       показуємо, а не питаємо. Поле лишається виділюваним для копіювання
       руками; на результат ніщо не спирається, тому без `await`. */
    ask(t('askCopyLinkPrompt'), url, { readOnly: true });
  }
}

// ===== Оновлення інструмента (0.23.0): пігулка, діалог «Що нового», опит після рестарту =====

/* Стеля запиту `POST /api/update-apply`: `fetch` тега (60 с) + merge (60 с) + самоперевірка (30 с) + дрібні виклики git. Обрив раніше
   сказав би «не відповів» про оновлення, яке ще тривало. */
const UPDATE_APPLY_TIMEOUT_MS = 240000;
/* Стеля `GET /api/update-notes` (там один `fetch` тега, 60 с) і окремого кроку опиту після рестарту (сервер може саме підніматись). */
const UPDATE_NOTES_TIMEOUT_MS = 90000;
const UPDATE_STEP_TIMEOUT_MS = 3000;
const UP_RF_KEY = 'dc-up-restart-told';

/** `GET /api/update` → стан або `null` (сервер мовчить / чужа відповідь). Без шуму: оновлення — не головна справа екрана. */
async function fetchUpdate() {
  try {
    const r = await api('/api/update');
    return r && typeof r === 'object' && typeof r.boot === 'string' ? r : null;
  } catch (e) { return null; }
}

/* Після невдалого рестарту — ОДИН тост на процес сервера (`boot`): без памʼяті він повторювався б кожні 30 хв. Памʼять — у
   `sessionStorage` (переживає перезавантаження вкладки), а коли сховища нема — у змінній. */
let upToldBoot = null;
let updateMisses = 0;
function tellRestartOnce(info) {
  if (!info || info.restart_failed !== true) return;
  let seen = upToldBoot;
  try { seen = sessionStorage.getItem(UP_RF_KEY) ?? seen; } catch (e) { /* без сховища — лише змінна */ }
  if (seen === info.boot) return;
  upToldBoot = info.boot;
  try { sessionStorage.setItem(UP_RF_KEY, info.boot); } catch (e) { /* див. вище */ }
  toast(t('upRestartManual'));
}

/** Знімає стан оновлення й перемальовує смугу, коли він змінився. */
async function pollUpdate() {
  const next = await fetchUpdate();
  /* Одна крапка мережі не прибирає пігулку: останній добрий стан тримається, доки не набралось кілька промахів поспіль. */
  const st = nextUpdateInfo(updateInfo, next, updateMisses);
  updateMisses = st.misses;
  const changed = JSON.stringify(st.info) !== JSON.stringify(updateInfo);
  updateInfo = st.info;
  offersCheckWhatsNew();
  tellRestartOnce(next);
  if (changed && barSeeded) paintBar();
  if (changed) repaintSettingsSec('upd');
  return next;
}

let updateChecking = false;
/** «Перевірити оновлення» (⌘K): `POST /api/update-check` → тост. Сервер віддає ту саму форму, що `GET /api/update`, плюс `ok`. */
async function checkUpdateNow() {
  if (updateChecking) return;
  updateChecking = true;
  repaintSettingsSec('upd');
  toast(t('upChecking'));
  try {
    const r = await api('/api/update-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (r && typeof r.boot === 'string') { updateInfo = r; paintBar(); tellRestartOnce(r); }
    const good = r && r.state === 'ok';
    toast(!good ? t('upCheckFailed') : (r.available ? t('upFound', r.latest) : t('upUpToDate', r.current)));
  } catch (e) {
    toast(t('upCheckFailed'));
  } finally {
    updateChecking = false;
    /* Кнопка «Перевірити зараз» на час запиту була вимкнена, тож фокус ішов з неї: повертаємо, якщо людина лишилась у розділі. */
    if (connOpen() && connSec === 'upd') {
      paintHome();
      homeNode()?.querySelector('[data-th="up"][data-v="check"]')?.focus({ preventScroll: true });
    }
  }
}

/** `fetch` зі стелею часу; `null` — мережа/обрив. JSON розбирається тут (тіло відмов оновлення — `{ok:false, code}` без `error`,
 *  тож `api()` з його `error`-логікою для відмов не годиться: код загубився б). */
async function updateFetch(path, opts, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(path, { ...opts, signal: ctl.signal, cache: 'no-store' });
    let body = null;
    try { body = await res.json(); } catch (e) { /* не JSON — лишається null */ }
    return { status: res.status, body };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Текст відмови відкладеного оновлення: відомий код — своє речення, решта — одне загальне БЕЗ коду (`idleFailHelp`). Команду, на яку посилається речення (`git stash`, `git merge v…`), сюди НЕ вклеюємо: вона йде окремо (`idleErrCmd`). */
function idleErrText(code, latest) {
  const h = idleFailHelp(code, latest);
  return t(h.key, h.code);
}
/** Команда відмови або порожній рядок. */
const idleErrCmd = (code, latest) => idleFailHelp(code, latest).command || '';
/** Команда відмови — окремим елементом `.up-cmd` під рядком помилки діалогу (код і «Копіювати», як у блоці причини), а не в реченні; порожня команда знімає попередню. */
function idleCmdShow(ctl, command) {
  const form = ctl?.form;
  if (!form) return;
  form.querySelector('[data-up-fail-cmd]')?.remove();
  if (!command) return;
  form.querySelector('[data-form-error]')?.insertAdjacentHTML('afterend', `<div class="up-cmd" data-up-fail-cmd><code>${esc(command)}</code><button type="button" data-copy="${esc(command)}">${esc(t('upCopyCmd'))}</button></div>`);
}
/**
 * «Зупинити й оновити» (`stop`) / «Оновити, коли агенти закінчать» (`idle`). Спершу СВІЖИЙ boot (без нього запит не йде). Сервер перевіряє, чи оновлення взагалі можливе, ДО того як щось зупиняти: відмова — `409 {code}`,
 * агенти не зачеплені, діалог лишається з текстом коду. Далі ЄДИНИЙ наглядач (`idleLoop`) слухає сервер (`idleUpdate`) і boot. `stop` ще й повертає тексти черги, що не пішли (`back`): вони йдуть у сховище й одразу в поле
 * живого контролера. Агенти ще працюють (`waiting`) → діалог закривається, наглядач живе в тлі, сторінку сам не перезавантажує. Ні → діалог чекає (1 с, до хвилини): новий процес — перезавантаження (там забере текст новий
 * контролер, тож у сховищі він лишається), відмова чи ручний перезапуск — текст у діалозі (після ручного перезапуску дії оновлення ховаються). Повертає текст помилки (діалог лишається) або `undefined`.
 */
async function agentsUpdate(kind, info, status, ctl) {
  idleCmdShow(ctl, '');
  const prevBoot = bootBefore(await fetchUpdate());
  if (!prevBoot) return t('upErrNoAnswer');
  let r;
  try { r = await agmClient.machinePost(kind === 'stop' ? 'update-stop' : 'update-when-idle', {}); } catch (e) {
    if (agmUiDead(e)) return undefined;                                  // тост «Оновити сторінку» вже показано
    const code = e?.status === 409 ? codeOfBody(e.body) : null;
    if (code) idleCmdShow(ctl, idleErrCmd(code, info.latest));
    return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');
  }
  if (kind === 'stop') for (const b of Array.isArray(r?.back) ? r.back : []) if (b?.context) agmContextStore.restore(`${b.space}|${b.task}`, b.context);   // B3b: вибрані елементи знятої черги — назад у чипи своєї задачі
  if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(localStorage.getItem(BACK_KEY), r?.back)); } catch (e) { const b = (Array.isArray(r?.back) ? r.back : []).find((x) => `${x.space}|${x.task}` === agm?.key); if (b?.text) agm.prefill(b.text); /* без сховища зберегти можна лише текст відкритої задачі: він іде просто в її поле, чужі не збережуть */ } }
  if (r?.waiting) { agmApplyBack(agm); watchIdleUpdate(prevBoot, info.latest); agmNote(t('upAgents_waiting')); return undefined; }
  agmApplyBack(agm, true);
  status(t('upApplying'));
  const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS, (p) => status(t(p === 'restarting' ? 'upIdleRestarting' : 'upApplying')));
  status('');
  if (out.step === 'reload') { agmStale(); return undefined; }   // сторінку сам НЕ перезавантажуємо (чернетки й набране в полях живуть у памʼяті): той самий тост «Оновити сторінку», що в наглядача; текст лишається в сховищі
  agmDropBack(agm);
  if (out.step === 'refused') { pollUpdate(); idleCmdShow(ctl, idleErrCmd(out.code, info.latest)); return idleErrText(out.code, info.latest); }
  if (out.step === 'manual') { ctl?.form?.querySelectorAll('[data-up-act], button[data-a="ok"]').forEach((el) => el.setAttribute('hidden', '')); return t('upRestartManual'); }
  return t('upRestartLost');
}
/** Один крок наглядача: свіжий стан оновлення (boot) і, поки процес той самий, слово сервера про застосування (`idleUpdate`) з ЛЕГКОГО читання (без проби `claude`). `phase` — що робить застосування просто зараз. */
async function idleProbe(ctx) {
  const u = await fetchUpdate();
  let idle = null;
  if (!(u && u.boot !== ctx.prevBoot) && !agmUiStale) {
    try { idle = (await agmClient.machineGet('runtime?busy=1'))?.idleUpdate ?? null; } catch (e) { agmUiDead(e); }
  }
  const out = idleStep({ ...ctx, now: Date.now() }, u ? { ok: true, boot: u.boot, restart_failed: u.restart_failed } : { ok: false }, idle);
  return out.step === 'wait' ? { ...out, phase: idlePhase(idle) } : out;
}
/** Опитує, доки не буде результату (новий процес, відмова, ручний перезапуск, стеля `limit`); кроки послідовні. `onPhase(фаза)` — при зміні фази застосування (`waiting`, `applying`, `restarting`). */
async function idleLoop(prevBoot, everyMs, limit, onPhase = () => {}) {
  const startedAt = Date.now();
  let phase = '';
  for (;;) {
    await new Promise((res) => setTimeout(res, everyMs));
    const out = await idleProbe({ prevBoot, startedAt, limit });
    if (out.step !== 'wait') return out;
    if (out.phase !== phase) { phase = out.phase; onPhase(phase); }
  }
}
let idleWatching = false;
/** Наглядач після «Оновити, коли агенти закінчать» (діалог закрито): кожні 3 с, до 30 хв (`IDLE_WAIT_MS`), один на сторінку. Сторінку сам НЕ перезавантажує (у полі може бути текст): новий процес — той самий тост «Оновити сторінку», що й у
 *  застарілого токена. Фаза `restarting` — один тост, відмова й ручний перезапуск — текстом свого речення; стеля — окремим текстом (оновлення ще чекає, скасувати `update-when-idle` не можна: перезапуск може прийти й за години). */
async function watchIdleUpdate(prevBoot, latest) {
  if (idleWatching) return;
  idleWatching = true;
  try {
    const out = await idleLoop(prevBoot, 3000, IDLE_WAIT_MS, (p) => { if (p === 'restarting') agmNote(t('upIdleRestarting')); });
    if (out.step === 'reload') agmStale();
    else if (out.step === 'refused') agmNote(idleErrText(out.code, latest));
    else if (out.step === 'manual') agmNote(t('upRestartManual'));
    else agmNote(t('upIdleLate'));
  } finally { idleWatching = false; }
}

/** Чекає, поки піднімається НОВИЙ процес сервера (`restartStep`): крок щосекунди, поки не `done`/`manual`/`fail`. Мережева помилка —
 *  це «сервер ще лежить», а не відмова. Цикл послідовний (наступний крок після попереднього), тож накладок нема. */
function waitForRestart(prevBoot, target) {
  return waitRestart({
    prevBoot, target, startedAt: Date.now(), now: Date.now,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    fetchOnce: async () => {
      const r = await updateFetch('/api/update', {}, UPDATE_STEP_TIMEOUT_MS);
      const b = r && r.status === 200 && r.body && typeof r.body === 'object' ? r.body : null;
      return b ? { ok: true, boot: b.boot, current: b.current, restart_failed: b.restart_failed } : { ok: false };
    },
  });
}

/** Людський текст відмови `apply` (код → словник). Для `dirty`/`diverged` команду дописано в сам текст: діалог лишається відкритим, а
 *  кнопки «Копіювати» в рядку помилки нема. */
function updateErrText(code, latest) {
  const h = blockedHelp(code, latest);
  return h.command ? `${t(h.key, h.code)} ${h.command}` : t(h.key, h.code);
}

/**
 * Діалог «Оновлення»: малюється одразу (з `sections: null`), опис змін дотягується окремо й перемальовує ЛИШЕ свій блок
 * (`[data-up-notes]`) — опис не умова оновлення, його затримка чи відмова кнопку не блокує. «Оновити» → `POST /api/update-apply`:
 * `202` → «Оновлюю…» і опит нового процесу; `done` → перезавантаження сторінки. Форма на час запиту «зайнята» (`askForm`): Esc і
 * «Скасувати» не діють, тож опит не лишається без діалогу.
 */
let updateDialogOpen = false;
async function openUpdateDialog(anchor = null) {
  if (updateDialogOpen) return;
  updateDialogOpen = true;
  try {
    const info = (await pollUpdate()) || updateInfo;
    if (!info) { toast(t('upCheckFailed')); return; }
    let formEl = null;
    const loadNotes = async () => {
      const r = await updateFetch('/api/update-notes', {}, UPDATE_NOTES_TIMEOUT_MS);
      const b = r && r.status === 200 && r.body && typeof r.body === 'object' ? r.body : null;
      const view = !b || b.ok !== true ? { sections: [], reason: 'error' }
        : { sections: Array.isArray(b.sections) ? b.sections : [], reason: typeof b.reason === 'string' ? b.reason : null };
      const slot = formEl?.isConnected ? formEl.querySelector('[data-up-notes]') : null;
      if (slot) slot.innerHTML = updateNotesHTML(view);
    };
    const status = (text) => {
      const el = formEl?.querySelector('[data-up-status]');
      if (!el) return;
      el.textContent = text || '';
      el.hidden = !text;
    };
    /* Оновлення стоїть на голому `busy`: коли це агенти режиму «Тут», діалог пропонує «Оновити, коли закінчать» і «Зупинити й оновити» замість глухої відмови. Читання легке (`busy=1`: без проби `claude`
       і входу), тож діалог не чекає холодної перевірки. */
    let light = null;
    if (info.blocked === 'busy' || agmAllowed()) { try { light = await agmClient.machineGet('runtime?busy=1'); } catch (e) { agmUiDead(e); light = null; } }
    /* Слово сервера при відкритті: оновлення вже пішло далі за «чекає» (застосовується, перезапуск, ручний перезапуск) — діалог не пропонує жодної дії, повторне «Зупинити й оновити» нічого б не дало. */
    const idleBlocked = idleBlocksActions(light?.idleUpdate);
    const idleManual = idleBlocked && (light.idleUpdate.state === 'manual-restart' || light.idleUpdate.state === 'failed');
    const idleBusy = idleBlocked && !idleManual;
    const agentsDialog = effectiveBlocked(info.blocked, agentsBusy(light)) === 'agents';
    const agentsMode = agentsDialog && !idleBlocked;
    let agentsAct = '';
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: effectiveBlocked(info.blocked, agentsBusy(light)), agentTasks: agentTasks(light), state: info.state, reason: info.reason,
      sections: null, restartFailed: info.restart_failed === true || idleManual, applying: idleBusy,
    }), {
      /* Пігулку перемальовує смуга, а після оновлення вона може зникнути: фокус — на пігулку, а коли її нема, на двері в палітру. */
      anchor, place: 'below',
      focusBack: () => document.querySelector('#tabs .upd-pill') ?? document.querySelector('#tabs [data-act="home"]'),
      onMount(form) {
        formEl = form;
        /* «Копіювати» біля команди: буфер, а коли його нема (не-https, відмовлені права) — виділяємо команду, щоб скопіювати руками. */
        form.addEventListener('click', (ev) => { const u = ev.target.closest?.('[data-up-act]'); if (u) agentsAct = u.dataset.upAct; });
        form.addEventListener('click', async (ev) => {
          const b = ev.target.closest?.('[data-copy]');
          if (!b) return;
          try {
            await navigator.clipboard.writeText(b.dataset.copy);
            b.textContent = t('upCopied');
          } catch (e) {
            const code = b.previousElementSibling;
            if (code) getSelection()?.selectAllChildren(code);
          }
        });
        loadNotes();
      },
      async onSubmit(_values, ctl) {
        const clicked = agentsAct;
        agentsAct = '';   // скидається одразу, до будь-якого `await`: пізніший програмний submit не підхопить застаріле «Зупинити»
        /* Дві дії — submit-кнопки, а `askForm` не каже, яка саме: її запамʼятав клік (`agentsAct`). Відправка без кліку (`requestSubmit()`) ніколи не стає «Зупинити»: це «Оновити, коли закінчать»; діалог агентів без дій у старий шлях `update-apply` не йде. */
        if (clicked || agentsMode) { return agentsUpdate(clicked || 'idle', info, status, ctl); }
        if (agentsDialog) return idleManual ? t('upRestartManual') : t('upApplying');
        status(t('upApplying'));
        /* Свіжий `boot` ПЕРЕД запитом: стан із моменту відкриття діалогу міг застаріти (сервер перезапускали вручну), і тоді опит
           прийняв би старий процес за новий. */
        const prevBoot = bootBefore(await fetchUpdate());
        if (!prevBoot) { status(''); return t('upErrNoAnswer'); }     // без свіжого boot запит НЕ шлемо (хибне `done` по застарілому)
        const r = await updateFetch('/api/update-apply', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
        }, UPDATE_APPLY_TIMEOUT_MS);
        if (!r) { status(''); return t('upErrNoAnswer'); }
        if (r.status !== 202 || !r.body || r.body.ok !== true) {
          status('');
          pollUpdate();
          return updateErrText(codeOfBody(r.body), info.latest);
        }
        if (r.body.restart === 'manual') {
          /* Windows: сервер сам не перезапускається. Нове оновлення вже на диску, тож «Оновити» вдруге нічого б не дало — ховаємо її. */
          status('');
          ctl.form.querySelector('button[data-a="ok"]')?.setAttribute('hidden', '');
          return t('upRestartManual');
        }
        const step = await waitForRestart(prevBoot, typeof r.body.to === 'string' ? r.body.to : info.latest);
        status('');
        if (step === 'done') { status(t('upDone')); location.reload(); return undefined; }
        if (step === 'manual') return t('upRestartManual');
        return t('upRestartLost');
      },
    });
  } finally {
    updateDialogOpen = false;
  }
}

/* ── Відгук (0.23.0) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
   Діалог показує ТОЧНО те, що піде: `POST /api/feedback-preview` повертає діагностику й стан знімка, а `POST /api/feedback` збирає її
   тією ж функцією сервера. Кільце помилок браузера (`err-ring.js`) знімається ОДИН раз при відкритті (`createSession`): і перегляд, і
   відправка читають той самий масив. Усі рядки сервера потрапляють у DOM лише як `textContent`/через `esc` у розмітці. */
const FEEDBACK_TIMEOUT_MS = 30000;
const clientErrorList = initErrRing();   // `list()` кільця (слухачі вже стоять з імпорту; виклик ідемпотентний)
const jsonPost = (path, body) => updateFetch(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}, FEEDBACK_TIMEOUT_MS);

/** Контекст екрана для відгуку: задача, екран і (коли є знімок поточної сторінки) пара `it`/`node`. Нічого не обовʼязкове. */
function feedbackContext() {
  const ctx = { task: curTask?.id || currentTaskId || '', screen: homeOpen ? (homePage || 'tasks') : mode };
  if (!homeOpen && picked && pickedPage) {
    const key = frameKey(pickedPage, canvasW);
    if (shotManifest.shots?.[key]) { ctx.it = picked; ctx.node = key; }
  }
  return ctx;
}

/** `POST /api/feedback-preview` → тіло відповіді або `null` (мережа/відмова: діалог працює без «Що буде надіслано»). Без `diag_hash`
 *  відповідь не годиться: відправка з діагностикою без відбитка однаково дістала б 409. */
async function fetchFeedbackPreview(sess) {
  const r = await jsonPost('/api/feedback-preview', sess.previewBody());
  return r && r.status === 200 && r.body && r.body.ok === true && r.body.diag && typeof r.body.diag === 'object'
    && typeof r.body.diag_hash === 'string' && Number.isInteger(r.body.ring_seq) ? r.body : null;
}

/* ⌘K «Знайомство з канвасом» (0.33.0): картка `askForm` без якоря (модальна, як решта діалогів оболонки). Esc і «Закрити»
   закриває оболонка; клік по підкладці — тут (у загальних діалогах він навмисно НЕ закриває: там бувають руйнівні питання,
   а тут питання нема). «Відкрити демо» — лише коли є поточний простір. */
/* ===== Діалоги після оновлення (0.42, доводка): «Що нового» і «Підключити агента до простору» =====
   Спека 2026-12-07, розд. 5–6; правила — `offers-model.js`, розмітка — `offers-view.js`. Черга: спершу «Що нового», потім «Підключити»;
   ніколи поверх іншого діалогу чи палітри (`shellModalOpen`) — тоді чекаємо (`offersTick` перевіряє раз на 1,5 с, лише поки є що показувати).
   «Що нового» — раз на версію в цьому браузері (`dc-whatsnew-seen`), «Підключити» — раз на простір на версію (`dc-agents-offer:<id>`). */
let whatsNewData = null;        // `app/whats-new.json`; `null` — не завантажено / нема
const offerSt = { wnLoaded: false, wnChecked: false, wnPlan: null, open: false, timer: null };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* без сховища — лише цей сеанс */ } };
const whatsNewFor = (v) => (whatsNewData && v ? entryFor(whatsNewData, v) : null);
async function loadWhatsNew() {
  try { const r = await fetch('/app/whats-new.json', { cache: 'no-cache' }); whatsNewData = r.ok ? await r.json() : null; }
  catch (e) { whatsNewData = null; }
  offerSt.wnLoaded = true;
  offersCheckWhatsNew();
}
/** Один раз після того, як відомі і дані, і поточна версія: що показати з «Що нового». Ключ `dc-version-seen` — завжди поточна версія. */
function offersCheckWhatsNew() {
  const cur = updateInfo?.current;
  if (offerSt.wnChecked || !offerSt.wnLoaded || typeof cur !== 'string' || !cur) return;
  offerSt.wnChecked = true;
  const plan = whatsNewPlan({ data: whatsNewData, current: cur, lastUpdate: updateInfo.last_update, seenVer: lsGet(SEEN_VER_KEY), seenWn: lsGet(SEEN_WN_KEY) });
  /* Діалог ще не бачили — `dc-version-seen` пишемо при його закритті (разом із `dc-whatsnew-seen`): закрита вкладка не губить «Що нового». */
  if (plan.nextSeenVer && !plan.show) lsSet(SEEN_VER_KEY, plan.nextSeenVer);
  if (plan.show) offerSt.wnPlan = plan;
  offersTick();
}
/** Агенти поточного простору, яких варто запропонувати підключити (правило — `agentsOfferWanted`); `null` — не зараз. */
function agentsOfferNow() {
  const sid = spaceNow()?.id ?? null;
  const cur = updateInfo?.current;
  if (!sid || hookSt.sid !== sid || !cur || !offerSt.wnChecked) return null;
  return agentsOfferWanted(hookSt.agents, { stored: lsGet(agentsOfferKey(sid)), current: cur }) ? { sid, current: cur } : null;
}
function offersTick() {
  if (offerSt.timer) { clearTimeout(offerSt.timer); offerSt.timer = null; }
  const ao = offerSt.wnPlan ? null : agentsOfferNow();
  const pick = pickOffer({ hasWhatsNew: !!offerSt.wnPlan, hasAgents: !!ao, blocked: offerSt.open || shellModalOpen() });
  if (pick === 'wait') offerSt.timer = setTimeout(offersTick, 1500);
  else if (pick === 'whatsnew') { const p = offerSt.wnPlan; offerSt.wnPlan = null; openWhatsNew(p.entries, true); }
  else if (pick === 'agents') openAgentsOffer(ao.sid, ao.current);
}
/** Закрити картку кліком по підкладці (у загальних діалогах це навмисно не діє; тут питання нема, лише повідомлення чи нешкідлива пропозиція). */
const closeOnScrim = (form, sel) => {
  const scrim = form.closest('.cv-ask-scrim');
  scrim?.addEventListener('click', (e) => { if (e.target === scrim) form.querySelector(sel)?.click(); });
};
/** «Що нового»: `entries` — записи з версіями (новіші вище). `mark` — закриття пишемо в `dc-whatsnew-seen` (⌘K — ні). */
async function openWhatsNew(entries, mark) {
  const cur = updateInfo?.current;
  if (offerSt.open || !entries?.length || typeof cur !== 'string') return;
  offerSt.open = true;
  const lang = getLang();
  const loc = entries.map((e) => { const l = localizeEntry(e, lang); return l && { ...l, version: e.version }; }).filter(Boolean);
  const mm = parseVer(cur)?.slice(0, 2).join('.') ?? cur;
  try {
    await askForm(() => whatsNewCardHTML({ title: t('wnTitle', mm), entries: loc, okLabel: t('wnOk'), groupLabel: (k) => t(`wnGroup_${k}`) }),
      { onMount: (form) => closeOnScrim(form, '[data-a="ok"]') });
  } finally {
    offerSt.open = false;
    if (mark) { lsSet(SEEN_WN_KEY, cur); lsSet(SEEN_VER_KEY, cur); }
    offersTick();
  }
}
/** «Підключити агента до простору»: рядки агентів із відповіді `GET /api/agents-md` (раз на простір, `hookSt`); дії — як у Налаштуваннях
 *  (`POST /api/agents-md {space, agent, connect}`), але над локальним станом діалогу, а не `agentsSt` (той перемальовує «Підключення»). */
async function openAgentsOffer(sid, cur) {
  if (offerSt.open) return;
  offerSt.open = true;
  const space = spaceNow();
  const st = { agents: hookSt.agents ?? [], busy: false };
  const html = () => {
    const rows = agentRows(st.agents);
    return agentsOfferHTML({ title: t('aoTitle', space?.name ?? sid), rows, busy: st.busy, any: rows.some((r) => r.state === 'ok'),
      laterLabel: t('aoLater'), doneLabel: t('aoDone') });
  };
  try {
    await askForm(html, {
      onMount(form) {
        closeOnScrim(form, '[data-a="cancel"], [data-a="ok"]');
        /* `askForm` вішає «Не зараз» один раз на ПЕРВИННУ кнопку; `replaceChildren` її знищив би — тож пересаджуємо первинну на місце
           нової (мітка та сама), а поки іде запит, клік по ній гасимо ще в захопленні. */
        const cancel0 = form.querySelector('[data-a="cancel"]');
        form.addEventListener('click', (ev) => { if (st.busy && ev.target.closest('[data-a="cancel"]')) { ev.stopPropagation(); ev.preventDefault(); } }, true);
        const repaint = () => {
          if (!form.isConnected) return;
          const tpl = document.createElement('template');
          tpl.innerHTML = html();
          const next = tpl.content.firstElementChild;
          const fresh = next.querySelector('[data-a="cancel"]');
          if (fresh && cancel0) { cancel0.className = fresh.className; cancel0.textContent = fresh.textContent; cancel0.toggleAttribute('data-autofocus', fresh.hasAttribute('data-autofocus')); fresh.replaceWith(cancel0); }
          form.replaceChildren(...next.childNodes);
          form.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
        };
        form.addEventListener('click', async (ev) => {
          const b = ev.target.closest('[data-th="ag"][data-v="agent"]');
          if (!b || st.busy) return;
          const id = b.dataset.agent, button = b.dataset.button;
          const name = st.agents.find((x) => x?.id === id)?.name ?? id;
          st.busy = true; repaint();
          let data = null;
          try { data = await post('/api/agents-md', { space: sid, agent: id, connect: b.dataset.connect === '1' }); } catch (e) { data = null; }
          st.busy = false;
          if (data && Array.isArray(data.agents)) { st.agents = data.agents; if (spaceNow()?.id === sid) adoptHookState(sid, data);   // простір міг змінитись, поки летів запит
            toast(t(agentToastKey(data, button), name)); }
          else toast(t('frAgentFailed', name));
          repaint();
        });
      },
    });
  } finally {
    offerSt.open = false;
    lsSet(agentsOfferKey(sid), cur);   // закриття будь-яким способом — до наступного оновлення
    offersTick();
  }
}
/* Для живих тестів: примусове повторне питання про оновлення й нова перевірка «Що нового». */
window.__dcWhatsNewCheck = async () => { offerSt.wnChecked = false; await pollUpdate(); offersCheckWhatsNew(); };

let introOpen = false;
async function openIntro() {
  if (introOpen) return;
  introOpen = true;
  const space = spaceNow();
  try {
    await askForm(() => introCardHTML({ demo: !!space }), {
      onMount(form) {
        const scrim = form.closest('.cv-ask-scrim');
        scrim?.addEventListener('click', (e) => { if (e.target === scrim) form.querySelector('[data-a="cancel"]')?.click(); });
        form.querySelector('[data-fr="demo"]')?.addEventListener('click', () => {
          form.querySelector('[data-a="cancel"]')?.click();
          openDemo(space.id);
        });
      },
    });
  } finally {
    introOpen = false;
  }
}

/* Демо-задача «Tally» (0.33.0): у просторі вже є `tally-demo` — сервер віддає її (`existed`), і ми лише перемикаємось;
   інакше вона щойно створена й поточна — відкриваємо, як задачу з майстра. `switchTask` сам екран не міняє (його докстрінг):
   з екрана «Задачі» виходимо тим самим `leaveHome()`, що й клік по картці (`homeOpenTask`), інакше — `render()`, як вкладка. */
async function openDemo(spaceId) {
  let r;
  try { r = await post('/api/demo-task', { space: spaceId, title: t('frDemoTaskTitle'), reuse: true }); }
  catch (e) { tellError(t('frDemoFailed'), e.message); return; }
  const ok = await (r.existed ? switchTask(r.id) : navigating(() => wizOpenTask(r)));
  if (r.existed && ok) await navigating(() => (homeOpen ? leaveHome() : render()));
}

let feedbackDialogOpen = false;
/* Чернетка відгуку (етап В): живе в памʼяті вкладки до успішної відправки — поповер закривається кліком повз,
   і набране не мусить пропадати. */
let fbDraft = null;
const fbDraftOf = (form) => {
  const v = formValues(form.elements);
  return { kind: v.kind, text: v.text, contact: v.contact, includeDiag: v.diag, includeShot: v.shot };
};
async function openFeedback(anchor = null) {
  if (feedbackDialogOpen) return;
  feedbackDialogOpen = true;
  try {
    const sess = createSession({ ctx: feedbackContext(), clientErrors: clientErrorList(), lang: getLang() });
    let preview = await fetchFeedbackPreview(sess);
    let previewSeq = 0;
    let formEl = null;
    const shownText = (p, includeDiag, includeShot) => (p
      ? previewText(sentView(p, { includeDiag, includeShot })) : t('fbPreviewFail'));
    const checked = (id) => !!formEl?.querySelector(id)?.checked;
    /* Стан знімка за свіжим переглядом: чекбокс (знову вмикається, коли знімок зʼявився), причина, мініатюра (лише коли прикладено). */
    const syncShot = () => {
      if (!formEl) return;
      const shot = shotState(preview);
      const cb = formEl.querySelector('#fb-shot');
      if (cb) { cb.disabled = !shot.available; if (!shot.available) cb.checked = false; }
      const why = formEl.querySelector('[data-fb-shot-why]');
      if (why) { why.textContent = t(shot.reasonKey || 'fbShotNone'); why.hidden = shot.available; }
      const thumb = formEl.querySelector('[data-fb-thumb]');
      if (thumb) thumb.hidden = !(shot.available && cb?.checked);
    };
    const paintPreview = () => {
      if (!formEl) return;
      syncShot();
      const diagWhy = formEl.querySelector('[data-fb-diag-why]');
      if (diagWhy) diagWhy.hidden = !!preview;
      const pre = formEl.querySelector('[data-fb-pre]');
      if (pre) pre.textContent = shownText(preview, checked('#fb-diag'), checked('#fb-shot'));
    };
    /* Перемалювати лише «Що буде надіслано» за свіжим переглядом; застарілу відповідь відкидаємо. */
    const repaint = async () => {
      const seq = ++previewSeq;
      const p = await fetchFeedbackPreview(sess);
      if (seq !== previewSeq || !formEl?.isConnected) return;
      preview = p;
      paintPreview();
    };
    await askForm(() => feedbackDialogHTML({
      ...(fbDraft || {}),
      shot: shotState(preview), shotUrl: sess.shotUrl(), previewFailed: !preview,
      previewText: preview ? previewText(sentView(preview, { includeDiag: true, includeShot: false })) : t('fbPreviewFail'),
    }), {
      anchor, place: 'above',
      focusBack: () => document.querySelector('#hud [data-act="feedback"]') ?? document.querySelector('#tabs [data-act="home"]'),
      onMount(form) {
        formEl = form;
        /* Чернетка (етап В): кожна правка запамʼятовується, закриття повз її не губить; відправка — очищає. */
        const keep = () => { fbDraft = fbDraftOf(form); };
        form.addEventListener('input', keep);
        form.addEventListener('change', keep);
        /* Перегляд не вдався: діагностика за замовчуванням ВИМКНЕНА (галочку знімає розмітка). Людина може ввімкнути — тоді `change` питає знову. */
        for (const id of ['#fb-diag', '#fb-shot']) form.querySelector(id)?.addEventListener('change', repaint);
        form.querySelector('#fb-shot')?.addEventListener('change', syncShot);
      },
      async onSubmit(vals, ctl) {
        const bad = validate({ kind: vals.kind, text: vals.text, contact: vals.contact });
        if (bad) { ctl.focus(errField(bad)); return t(bad, errArg(bad)); }
        const r = await jsonPost('/api/feedback', sess.sendBody({
          kind: vals.kind, text: vals.text, contact: vals.contact,
          includeDiag: vals.diag, includeShot: vals.shot, shotAvailable: shotState(preview).available, diagHash: preview?.diag_hash, ringSeq: preview?.ring_seq,
        }));
        if (!r) return t('fbErrGeneric', t('fbErrNoAnswer'));
        const b = r.body && typeof r.body === 'object' ? r.body : {};
        if (r.status === 409) {
          /* «Що показано = що піде»: діагностика змінилась (або перегляду не було). Показуємо НОВУ й просимо натиснути ще раз. */
          const fresh = previewFromConflict(preview, b);
          if (fresh) {
            previewSeq += 1;
            preview = fresh;
            paintPreview();
            const det = formEl?.querySelector('[data-fb-preview]');
            if (det) det.open = true;
            return t('fbDiagChanged');
          }
        }
        if (r.status === 400 && b.ok === false) {
          const key = serverErrKey(b.code);
          if (key) { ctl.focus(errField(key)); return t(key, errArg(key)); }
        }
        if (r.status !== 200 || b.ok !== true) return t('fbErrGeneric', String(b.error || r.status));
        const o = outcome(b);
        toast(t(o.key, ...o.args) + (o.suffixKey ? ` ${t(o.suffixKey)}` : ''));
        fbDraft = null;
        return undefined;
      },
    });
  } finally {
    feedbackDialogOpen = false;
  }
}

/* Стан тиші Teams для дропдауна публікації. Помилка — це стан («не знаю»),
   а не виняток: пункт показує причину замість вигаданого «увімкнено». */
async function loadTeamsMute() {
  /* Простір без ролі `notify`: сервер відповів би 409 `notify-off`, а `catch` нижче перетворив би це
     на «помилку» в дропдауні публікації. Тут стану тиші нема взагалі — без запиту. */
  if (noNotify()) { teamsMute = null; return; }
  try { teamsMute = await api('/api/teams-mute'); }
  catch (e) { teamsMute = { error: e.message }; }
  if (openDd === 'pub') paintBar();
}

// ===== «В Figma» (T-41): живий макет → буфер → ⌘V у Figma =====

/* Скільки тримати «Копіюю…». На успіх ми НЕ чекаємо: проміс `captureForDesign`
   при успіху розвʼязується лише коли людина закриє тулбар скрипта (успіх
   скрипт показує сам, своїм тостом). Стеля = затримка скрипта + сам захват
   із запасом; невдача, що прийде пізніше, однаково дійде до `tell()`. */
const FIGMA_BUSY_MAX_MS = CAPTURE_DELAY_MS + 2500;

/** Скільки правок тюнера ЛЕЖИТЬ на цьому документі макета зараз. Не всі
 *  правки пакета: ті, що не лягли (`tuneMissing`), на екрані не видно, тож і
 *  у Figma вони не поїдуть. Рішення власника 28.09.2026: копіюємо «як на
 *  екрані» і кажемо про правки в тості, а не знімаємо їх на час захоплення. */
function liveTuneCount() {
  const page = tunePage();
  if (!page) return 0;
  return Math.max(0, (packageJSON(tuneState, page).editCount || 0) - tuneMissing.length);
}

/** Єдине визначення «це коментована сторінка Deai»: коментатор + `<base>` від `_commented` під `/it-assets/<picked>/`. Адреса
 *  рамки не міродайна: відносний `history.pushState` у макеті виводить її з `/commented`, хоча документ той самий. Один лише
 *  `CommentLayer` не маркер: прототип може везти власний шар коментарів. Чужий документ кидає — викликач ловить. */
const isDeaiCommented = (w) => !!w?.CommentLayer && isCommentedBase(w.document?.querySelector('base')?.href, picked);

/** Вікно рамки, у якому зараз живий макет, або null. */
function mockupWindow() {
  if (mode === 'canvas' || !picked) return null;
  try {
    const w = frame.contentWindow;
    return isDeaiCommented(w) ? w : null;
  } catch (e) { return null; }
}

/**
 * Скопіювати поточний макет у буфер у форматі, який приймає Figma.
 *
 * ⛔ `captureToFigma` кличеться ПЕРШИМ рядком, синхронно з кліку: вона
 * фокусує рамку до будь-якого `await` (без фокуса скрипт висить вічно, а
 * вікно активації кліку живе ~5 с — `figma-capture.js`, факти 1–2).
 * Перемальовка смуги й тост — уже після.
 */
function copyToFigma() {
  if (figmaBusy) return;
  const w = mockupWindow();
  if (!w) return;
  const tuned = liveTuneCount();
  const run = captureToFigma(w);
  figmaBusy = true;
  paintBar();
  toast(tuned ? t('toastFigmaTuned', tuned) : t('toastFigmaStart'));
  const release = () => { if (figmaBusy) { figmaBusy = false; paintBar(); } };
  const cap = setTimeout(release, FIGMA_BUSY_MAX_MS);
  /* `captureToFigma` не відхиляється за контрактом; `.catch` — друга лінія на
     випадок, коли контракт колись порушать: невдача мусить дійти до людини. */
  run.then((res) => {
    clearTimeout(cap);
    release();
    if (!res.ok) tell(t(res.key, res.detail));
  }).catch((e) => {
    clearTimeout(cap);
    release();
    tell(t('figmaErrFailed', String(e?.message ?? e)));
  });
}

/* Підвантажити скрипт ДО кліку — на наведенні чи фокусі кнопки. Мережа тоді
   не з'їдає вікно активації кліку (~5 с). Без hash `#figmacapture` скрипт лише
   реєструє `window.figma` і нічого не захоплює. Помилку тут ковтаємо свідомо:
   це лише підготовка, а клік повторить спробу й скаже про невдачу вголос. */
function preloadFigma(ev) {
  if (!ev.target.closest?.('[data-act="figma"]')) return;
  const w = mockupWindow();
  if (w) loadCapture(w).catch(() => {});
}
bar.addEventListener('pointerover', preloadFigma);
bar.addEventListener('focusin', preloadFigma);

/* Одна делегація на всю смугу замість десятка `querySelector`. Причина не в
   стислості: кожен новий контрол інакше вимагає нового рядка проводки, а
   забутий рядок — це кнопка, що нічого не робить, і жоден юніт цього не
   бачить. Живий тест `tests/live/shell-bar.test.mjs` тисне кожен контрол саме
   тому. */
bar.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act],[data-dd]');
  if (!el || el.disabled) return;
  if (el.dataset.dd) {
    openDd = openDd === el.dataset.dd ? null : el.dataset.dd;
    // Свіжий стан щоразу: канал залежить від задачі, і чужий «вимкнено» з
    // попередньої задачі на мить — теж неправда.
    if (openDd === 'pub') { teamsMute = null; loadTeamsMute(); }
    /* Перелік і лічильники задач у дропдауні просторів — свіжі на момент відкриття:
       простір міг зʼявитись чи зламатись поза вкладкою (агент, інша машина). Малюємо
       зразу з тим, що є, а коли відповідь прийде — перемальовуємо, якщо дропдаун ще
       відкритий. */
    if (openDd === 'space') loadSpaces().then(() => { if (openDd === 'space') paintBar(); });
    paintBar();
    return;
  }
  const act = el.dataset.act;
  /* Фаза И: дії, що лишають дропдаун ітерації ВІДКРИТИМ (меню рядка, поле назви, питання про видалення, «Нова»/«Дублювати»). */
  if (act === 'itmenu') {
    iterUi = { ...IT_NONE, menu: iterUi.menu === el.dataset.val ? null : el.dataset.val };
    paintBar();
    bar.querySelector('.dd--itmenu .dd-item')?.focus({ preventScroll: true });
    return;
  }
  /* Крапка «у превʼю» рядка: лише позначає ЦЮ ітерацію (не поточну), як «Показувати в превью»; перелік лишається відкритим,
     поточна ітерація не змінюється, фокус вертається на ту саму крапку. */
  if (act === 'itpub') { toggleItPub(el.dataset.val); return; }
  if (act === 'itren') { startItRen(el.dataset.val); return; }
  if (act === 'itdel') { iterUi = { ...IT_NONE, del: el.dataset.val }; paintBar(); bar.querySelector('.it-cfm .cfm-no')?.focus({ preventScroll: true }); return; }
  if (act === 'itdelno') { iterUi = IT_NONE; paintBar(); bar.querySelector('.it-row .dd-item--on')?.focus({ preventScroll: true }); return; }
  if (act === 'itdelyes') { deleteIteration(el.dataset.val); return; }
  if (act === 'newit') { createIteration(picked); return; }
  if (act === 'itdup') { createIteration(el.dataset.val); return; }
  /* «Видалені»: розгорнути/згорнути, дропдаун лишається відкритим. */
  if (act === 'itgone') { iterGone = !iterGone; paintBar(); revealGone(); bar.querySelector('.it-gone-h')?.focus({ preventScroll: true }); return; }
  if (TPL_KEEP.has(act)) { BAR_ACTIONS[act](el.dataset.val, el, ev); return; }
  const hadOpenDd = !!openDd;
  /* Рядок дропдауна просторів — фокус після закриття вернемо на фішку (див. нижче). */
  const fromSpaces = openDd === 'space' && !!el.closest('.dd--spaces');
  const fromTpl = act === 'tpl' && openDd === 'vp';
  openDd = null;
  /* `publish` малює власний тимчасовий стан («Публікую…», `disabled`)
     СИНХРОННО до першого `await` — негайна перемальовка тут стерла б його
     раніше, ніж хтось встиг би побачити. Решта дій самі не тримають
     подібного тимчасового DOM, тому їм безпечно закрити дропдаун одразу —
     а закрити ТРЕБА: майже всі ці дії (крошка ітерації, GitLab, публікація)
     самі живуть УСЕРЕДИНІ дропдауна, який щойно був відкритий, щоб до них
     дотягнутись. */
  if (hadOpenDd && act !== 'publish') paintBar();
  /* Enter (чи клік) на рядку дропдауна просторів: рядок зник разом із ним, і фокус лишився б
     на `body` — клавіатурна людина губиться. Повертаємо на фішку, що дропдаун відкрила; діалог
     (`spacenew`/`spaceedit`) далі запамʼятає її як відкривача. */
  if (fromSpaces) focusChip();
  BAR_ACTIONS[act]?.(el.dataset.val, el, ev);
  /* Те саме для рядка шаблону: меню закрилось разом із рядком, фокус вертаємо на кнопку шаблонів (як Esc). */
  if (fromTpl) bar.querySelector('.vp-dd > .ctl')?.focus({ preventScroll: true });
});

/** Крапка «у превʼю» рядка: `/api/publish-toggle` для ЦІЄЇ ітерації; без деплою (зміна їде в превʼю з наступним «Оновити»). */
/* Поки летить ЗАПИТ, другий клік (подвійний клік) не шле ще одне перемикання: два одночасні запити сервер не впорядковує, і крапка
   поверталась би назад. Клік уже після відповіді — нове, законне перемикання, тож замок знімаємо до перемальовки, а не після. */
let itPubBusy = false;
async function toggleItPub(id) {
  if (itPubBusy) return;
  itPubBusy = true;
  iterUi = IT_NONE;
  let ok = true;
  try { await post('/api/publish-toggle', { id }); }
  catch (e) { ok = false; tellError(t('errTPublish'), e.message); }
  finally { itPubBusy = false; }
  if (ok) await render(); else paintBar();
  bar.querySelector(`.it-row[data-it="${CSS.escape(id)}"] .it-pub`)?.focus({ preventScroll: true });
}

/* Перелік ітерацій (фаза И): клавіатура й контекстне меню рядка. Делеговано на `bar`, бо рядки перемальовуються цілком. */
function openItMenu(id) {
  iterUi = { ...IT_NONE, menu: id };
  paintBar();
  bar.querySelector('.dd--itmenu .dd-item')?.focus({ preventScroll: true });
}
bar.addEventListener('keydown', (ev) => {
  if (ev.isComposing) return;
  const inp = ev.target.closest?.('#it-ren-in');
  if (inp) {
    if (ev.key === 'Enter') { ev.preventDefault(); saveItRen(inp, { refocus: true }); }
    else if (ev.key === 'Escape') {
      /* Скасувати правку, лишити дропдаун відкритим (не закривати його разом із полем): `stopPropagation` не пускає Esc до
         загального закриття дропдауна. Скидання стану ДО перемальовки — інакше знищення поля кинуло б `focusout` → «зберегти». */
      ev.preventDefault(); ev.stopPropagation();
      iterUi = IT_NONE; paintBar();
      bar.querySelector('.it-row .dd-item--on')?.focus({ preventScroll: true });
    }
    return;
  }
  if (openDd !== 'iter') return;
  const menu = ev.target.closest?.('.dd--itmenu');
  const row = ev.target.closest?.('.it-row');
  if (ev.key === 'Escape' && (menu || iterUi.del)) {
    /* Esc у меню рядка чи в питанні закриває лише їх: перелік лишається, фокус — на «⋯» цього рядка. */
    ev.preventDefault(); ev.stopPropagation();
    const id = menu ? menu.dataset.for : iterUi.del;
    iterUi = IT_NONE; paintBar();
    bar.querySelector(`.it-row[data-it="${CSS.escape(id)}"] .it-more`)?.focus({ preventScroll: true });
    return;
  }
  if (menu && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
    const items = [...menu.querySelectorAll('.dd-item:not([disabled])')];
    const at = items.indexOf(document.activeElement);
    if (!items.length) return;
    ev.preventDefault();
    items[(at + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus({ preventScroll: true });
    return;
  }
  const id = row?.dataset.it || menu?.dataset.for;
  if (!id) return;
  if (ev.key === 'F2') { ev.preventDefault(); startItRen(id); }
  else if (ev.key === 'F10' && ev.shiftKey) { ev.preventDefault(); openItMenu(id); }
});
/* Втрата фокуса полем назви = «зберегти» (Enter, повторний blur і Esc гасить `saveItRen`). Не під час перемальовки смуги:
   знищення вузла не є рішенням людини. */
bar.addEventListener('focusout', (ev) => {
  if (barRepainting || ev.target.id !== 'it-ren-in') return;
  saveItRen(ev.target);
});
bar.addEventListener('contextmenu', (ev) => {
  const row = openDd === 'iter' ? ev.target.closest?.('.it-row') : null;
  if (!row) return;
  ev.preventDefault();
  openItMenu(row.dataset.it);
});

/* Рядок вкладок і острівець: той самий шлях, що в смуги, — `data-act` → `BAR_ACTIONS`. Відкритий дропдаун смуги закриває
   загальний клік по документу (нижче), тож тут його не чіпаємо. Середня кнопка по вкладці — закрити її. */
function onChromeClick(ev) {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;   // заблокований інструмент «Флоу» — `aria-disabled`: клікається, тож відмова вже тут
  BAR_ACTIONS[el.dataset.act]?.(el.dataset.val, el, ev);
}
tabsEl.addEventListener('click', onChromeClick);
hudEl.addEventListener('click', onChromeClick);
tabsEl.addEventListener('auxclick', (ev) => {
  if (ev.button !== 1) return;
  const el = ev.target.closest('[data-act="tab"]');
  if (!el) return;
  ev.preventDefault();
  BAR_ACTIONS.tabclose(el.dataset.val);
});

/* Дропдаун закривається кліком повз нього. `.closest('.ddhost')` рятує від
   самозакриття: клік по самій кнопці-відкривачу теж долітає сюди (bubbling), і
   без цієї перевірки дропдаун відкривався б і тут-таки закривався. */
document.addEventListener('click', (ev) => {
  if (!openDd) return;
  if (ev.target.closest?.('.ddhost')) return;
  openDd = null;
  paintBar();
});
document.addEventListener('keydown', (ev) => {
  /* Esc під час IME-композиції скасовує ЇЇ, а не дропдаун: інакше людина, що
     передумала набирати, втрачала б ще й відкритий список. */
  if (ev.key === 'Escape' && openDd && !ev.isComposing) {
    const wasSpaces = openDd === 'space';
    const wasVp = openDd === 'vp';
    openDd = null;
    /* Esc закрив дропдаун — він ЗАЙНЯТИЙ: бічна панель «Підключення» (слухач нижче по файлу) за той самий Esc не
       закривається (`defaultPrevented`). */
    ev.preventDefault();
    paintBar();
    /* З дропдауна просторів фокус вертається на фішку, що його відкрила: рядок, на
       якому він стояв, зник разом з дропдауном, і клавіатура лишилась би на `body`. */
    if (wasSpaces) focusChip();
    if (wasVp) bar.querySelector('.vp-dd > .ctl')?.focus({ preventScroll: true });
  }
});

/* ── редактор шаблону: чернетка живе в `tplEdit` (а не в DOM), тож перемальовка смуги нічого не стирає ── */
bar.addEventListener('input', (ev) => {
  const el = ev.target.closest?.('.tpl-ed [data-f]');
  if (!el || !tplEdit) return;
  tplEdit[el.dataset.f] = el.value;
  if (tplEdit.err?.[el.dataset.f]) { delete tplEdit.err[el.dataset.f]; el.removeAttribute('aria-invalid'); }
  if (!Object.keys(tplEdit.err || {}).length) el.closest('.tpl-ed')?.querySelector('.tpl-err')?.remove();
});
bar.addEventListener('keydown', (ev) => {
  if (ev.isComposing || !ev.target.closest?.('.tpl-ed')) return;
  if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); tplSave(); }
  else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); tplCancel(); }   // лише редактор; меню лишається
});

/* Клавіатура дропдауна просторів — справжній roving focus по `.dd--spaces .dd-item`:
   ↑/↓ ходять по рядках, Home/End — крайні, Enter/пробіл — нативний клік кнопки
   (делегація вище). З фішки ↓ відкриває дропдаун (патерн «меню-кнопка»), а в
   відкритому — веде на поточний рядок. Правило «куди йти» — `rovingIndex` (модель);
   чужу клавішу він повертає як `null`, і `preventDefault` її не гасить. */
bar.addEventListener('keydown', (ev) => {
  if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const dd = ev.target.closest?.('.dd--spaces');
  if (dd) {
    const rows = [...dd.querySelectorAll('.dd-item')];
    const to = rovingIndex(rows.indexOf(document.activeElement), rows.length, ev.key);
    if (to === null) return;
    ev.preventDefault();
    rows[to].focus({ preventScroll: true });
    return;
  }
  const chip = ev.target.closest?.('.space-chip');
  if (chip && ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (openDd !== 'space') { chip.click(); return; }
    const rows = [...bar.querySelectorAll('.dd--spaces .dd-item')];
    const cur = rows.findIndex((r) => r.getAttribute('aria-current') === 'true');
    rows[Math.max(cur, 0)]?.focus({ preventScroll: true });
  }
});

/**
 * Задача, чиєї теки нема на цій машині, — не перемикаємо: `/api/task-switch`
 * зробив би її поточною, і всі інші запити (`/api/task`, сторінки, зʼємка)
 * почали б падати на неіснуючій теці. Повертає `true`, якщо відмовили (і
 * сказала причину тостом). Єдине місце перевірки: клік по пункту, Enter у полі
 * пошуку й картка екрана «Задачі» йдуть через неї. Список — необовʼязковий
 * другий аргумент: екран «Задачі» перевіряє по СВОЇХ свіжих даних
 * (`/api/tasks-overview`, поле `missing` те саме), а смуга — по `curTaskList`.
 */
function refuseMissingTask(id, tasks = curTaskList && curTaskList.tasks) {
  const x = (tasks || []).find((y) => y.id === id);
  if (!x || !x.missing) return false;
  toast(t('folderMissingOpen', cleanTitle(x)));
  return true;
}

/* ── екран «Задачі» ──────────────────────────────────────────────────────────
   Розмітку збирає `tasks-home.js` (чисті рядки); тут — усе, що торкається
   сторінки: вузол, запит, фокус, клавіші, перемикання задачі. Екран живе у
   СВОЄМУ вузлі `#tasks-home` поряд зі сценою, а не замість неї: сцену ховає
   лише правило `body.home-open` (styles.css), тож `render()` під екраном
   нічого не відновлює (розбір там само). */
const HOME_KEY = 'dc-tasks-ui';
/** Стан екрана. Вкладка, сортування, статус і чіпи переживають закриття (модуль)
 *  і перезавантаження (localStorage, у try/catch — як інші `dc-*`); запит —
 *  ні: людина, що повернулась на екран, чекає побачити всі задачі, а не вчорашній
 *  пошук. */
const homeUi = (() => {
  /* Розбір — чиста `readHomeUi` (tasks-model.js): стан 0.10.0 зберігав `profiles`, нинішній — `tags`. */
  try { return readHomeUi(JSON.parse(localStorage.getItem(HOME_KEY) || 'null')); } catch (e) { return readHomeUi(null); }
})();
function saveHomeUi() {
  try {
    localStorage.setItem(HOME_KEY, JSON.stringify({
      tab: homeUi.tab, sort: homeUi.sort, status: homeUi.status,
      tags: [...homeUi.tags], designers: [...homeUi.designers],
    }));
  } catch (e) {}
}
/** Остання відповідь `/api/tasks-overview`; до першої — `{loading}`, після збою —
 *  `{failed}` (`homeHTML` розрізняє). */
let homeData = null;
/** Лічильник запитів: відповідь, що прийшла ПІСЛЯ виходу з екрана чи після
 *  новішого запиту, не сміє перемалювати екран. */
let homeSeq = 0;
/* IME-композиція в полі пошуку: перемальовка під час неї знищила б поле і
   обірвала набір (клас пастки `panelComposing`). */
let homeComposing = false;
/* Набір через метод уведення в полі «Контексту»: каретку тоді не чіпаємо. */
let ctxComposing = false;
let homePaintPending = false;
/* Задача відкривається (запит у дорозі): другий Enter/клік не запускає друге. */
let homeOpening = false;
/* Вибір, зроблений, поки попереднє відкриття ще дочитувалось (`leaveHome` → `render()`), а людина тим часом повернулась на
   «Задачі». Відкриваємо його, коли попереднє скінчиться, — лише якщо людина й далі на екрані (інакше це другий клік пари). */
let homeQueued = null;

/* Етап Д: тимчасовий стан екрана «Задачі» — НЕ зберігається (`homeUi` пишеться в localStorage, це — ні). Скидається на вході
   на екран і на зміні простору. `newForm`: відкрита форма «Нова задача» (жива `<form>` — `newFormEl`); `ren`: id задачі, назву
   якої правлять на картці; `ask`: питання в картці `{id, kind, claude}`; `trash`: вигляд кошика. */
let homeEdit = { newForm: false, ren: null, ask: null, trash: false };
let newFormEl = null;
let newFormCtx = null;
const resetHomeEdit = () => { homeEdit = { newForm: false, ren: null, ask: null, trash: false }; newFormEl = null; newFormCtx = null; };

const homeView = () => ({ ...homeUi, now: Date.now(), edit: homeEdit });
const homeReady = () => Array.isArray(homeData && homeData.mine);
const homeNode = () => document.getElementById('tasks-home');
const homeCards = () => [...(homeNode()?.querySelectorAll('.th-card:not(#th-new-slot)') || [])];

let homeRepainting = false;
/** Селектор елемента, який був у фокусі, — щоб повернути фокус на ТОЙ САМИЙ
 *  після перемальовки (вузол новий, фокус на ньому пропав би). */
function focusKey(a) {
  if (!a || a === document.body) return null;
  if (a.id) return `#${CSS.escape(a.id)}`;
  /* Картка «+» теж `.th-card`, але без `data-id`: ключ `[data-id="undefined"]` нічого не знаходив і фокус із неї гинув на кожній перемальовці. */
  if (a.classList.contains('th-card') && a.dataset.id != null) return `.th-card[data-id="${CSS.escape(a.dataset.id)}"]`;
  /* Кнопки карток «Підключення»: дія + модуль (`retry` id не має). */
  if (a.dataset.cn) {
    return `[data-cn="${a.dataset.cn}"]${a.dataset.id != null ? `[data-id="${CSS.escape(a.dataset.id)}"]` : ''}`;
  }
  if (a.dataset.th) {
    return `[data-th="${a.dataset.th}"]${a.dataset.v != null ? `[data-v="${CSS.escape(a.dataset.v)}"]` : ''}`
      + `${a.dataset.id != null ? `[data-id="${CSS.escape(a.dataset.id)}"]` : ''}`;
  }
  return null;
}
/** `redo()` перемальовує `root`; фокус, що був усередині, вертається.
 *  Селектор може збігатись з кількома вузлами: `data-th="newtask"` стоїть двічі в
 *  порожньому просторі (голова й порожній стан). Тому запамʼятовуємо ще й ПОРЯДКОВИЙ
 *  номер серед збігів — інакше фокус з нижньої кнопки перестрибував би на верхню. */
function keepFocus(root, redo) {
  const a = document.activeElement;
  const key = root.contains(a) && a !== root ? focusKey(a) : null;
  const nth = key ? [...root.querySelectorAll(key)].indexOf(a) : -1;
  const caret = key === '#th-q' || key === '#agb-q' ? [a.selectionStart, a.selectionEnd] : null;
  const ctxCaret = key?.startsWith('#ctx-') ? [a.selectionStart, a.selectionEnd] : null;   // поля «Контексту»
  /* Зняття сфокусованого поля назви при `innerHTML` теж дає `focusout` — це перемальовка, а не втрата фокуса людиною. */
  homeRepainting = true;
  try { redo(); } finally { homeRepainting = false; }
  if (!key) return;
  const all = root.querySelectorAll(key);
  const n = all[nth] ?? all[0];
  if (!n) {
    /* Кнопка картки «Підключення» зникла разом зі своєю дією (після запису «Підключити» стало «Налаштувати»): фокус — на
       іншу кнопку тієї ж картки, а не в нікуди (закриття панелі вертає його саме сюди, ще ДО перемальовки списку). */
    if (a.dataset?.cn && a.dataset.id != null) {
      root.querySelector(`[data-cn][data-id="${CSS.escape(a.dataset.id)}"]`)?.focus({ preventScroll: true });
    }
    return;
  }
  n.focus({ preventScroll: true });
  const at = caret ?? ctxCaret;
  if (at && !homeComposing && !ctxComposing && (n.selectionStart !== at[0] || n.selectionEnd !== at[1])) {
    try { n.setSelectionRange(at[0], at[1]); } catch (e) {}
  }
}

/** Жива форма «Нова задача» — у свій слот після перемальовки сітки: поля й набране переживають `innerHTML` сітки.
 *  `held` — елемент форми, що мав фокус ДО перемальовки: вузол вилучено з DOM разом із фокусом, тож вертаємо його сюди. */
function mountNewForm(held = null) {
  const slot = document.getElementById('th-new-slot');
  if (!slot || !newFormEl) return;
  if (newFormEl.parentNode !== slot) slot.appendChild(newFormEl);
  if (held && newFormEl.contains(held)) held.focus({ preventScroll: true });
}
/** Елемент форми «Нова задача», що зараз у фокусі (до перемальовки), або `null`. */
const heldInNewForm = () => (newFormEl && newFormEl.contains(document.activeElement) ? document.activeElement : null);

/** Повна перемальовка (відкриття, вкладка, нові дані). */
function paintHome() {
  const el = homeNode();
  if (!el) return;
  if (homeComposing) { homePaintPending = true; return; }
  homePaintPending = false;
  /* Майстер (етап 3b) — раніше за привітання: на першому запуску просторів ще нема, а майстер уже відкритий. */
  if (homePage === 'wiz') { wiz.paint(); return; }
  const top = el.scrollTop;
  const menuFor = dropTaskMenu();
  const ren = holdRen();
  const spn = holdSpName();
  /* Просторів на машині нема зовсім — замість списку привітання (дорога звідси одна:
     створити перший простір). Рішає `spacesResp`, а не `homeData`: порожній `mine` без
     простору — це «нема де», а не «нічого не знайдено». */
  keepFocus(el, () => {
    const held = heldInNewForm();
    const putCtx = ctxSt.hold();   // поле «Інструкцій» і його стан — ті самі вузли й після перемальовки
    if (needsWelcome(spacesResp)) ensureSetup();
    const markup = needsWelcome(spacesResp) ? welcomeHTML(welcomeView())
      : homePage === 'conn' ? connPageHTML(connView()) : homeHTML(homeView(), homeData);
    if (!putCtx.into(el, markup)) el.innerHTML = markup;
    mountNewForm(held);
    putCtx();
  });
  el.scrollTop = top;
  restoreRen(ren);
  restoreSpName(spn);
  refocusMore(menuFor);
  agbAttach();
  ctxSt.attach();
}
/** Лише чіпи й сітка — поле пошуку лишається тим самим вузлом. */
function paintHomeLower() {
  const lower = document.getElementById('th-lower');
  if (!lower) return;
  const menuFor = dropTaskMenu();
  const ren = holdRen();
  keepFocus(lower, () => {
    const held = heldInNewForm();
    lower.innerHTML = homeGridHTML(homeView(), homeData);
    mountNewForm(held);
  });
  restoreRen(ren);
  refocusMore(menuFor);
}

/* Вікно «ковтання кліку» після `pointerdown`, що вже зробив своє (комміт перейменування, закриття меню), і прапорець «натиснули
   всередині поля назви». Обидва скидаються на КОЖНОМУ наступному `pointerdown`, без залежності від `pointerup`/таймерів. */
let homeEatUntil = 0;
let homeDownInRen = false;
/** Лічильник локальних змін екрана: відповідь `loadHome`, запитана ДО зміни, не має права її затерти (див. `loadHome`). */
let homeMutGen = 0;
const markHomeMutated = () => { homeMutGen += 1; };

/** `pointerdown` на рівні документа (фаза захоплення): комітить перейменування й закриває меню, а наступний клік ковтає. */
function homePointerDown(ev) {
  homeEatUntil = 0;
  homeDownInRen = !!ev.target.closest('#th-ren');
  if (homeEdit.ren && !homeDownInRen) { homeEatUntil = performance.now() + 500; commitRenameCard(true); }
  /* Питання «Видалити?»: клік повз його картку знімає питання (фокус не крадемо — він іде туди, куди клікнули), клік ковтаємо. */
  if (homeEdit.ask && !ev.target.closest('.th-card--ask')) { homeEatUntil = performance.now() + 500; cancelAsk(false); }
  /* Так само питання «Вимкнути?» в картці модуля («Налаштування → Модулі»). */
  if (homePage === 'conn' && connAsk && !ev.target.closest('.mc--ask')) { homeEatUntil = performance.now() + 500; cancelConnAsk(false); }
  if (document.getElementById('th-menu') && !ev.target.closest('#th-menu') && !ev.target.closest('.th-more, .mc-more')) {
    closeTaskMenu(false);
    if (homeNode()?.contains(ev.target)) homeEatUntil = performance.now() + 500;
  }
}

/** Меню картки (етап Д). `at` — `{x, y}` (правий клік) або `null` (під «⋯»). Вузол — у `#tasks-home`: його кліки ловить
 *  `wireHome` (`data-th`). Перемальовка екрана меню прибирає (`dropTaskMenu`): воно не в розмітці стану, а `aria-expanded`
 *  нова кнопка й так малює `false`. */
function openTaskMenu(id, { trash = false, at = null } = {}) {
  closeTaskMenu(false);
  if (renSaving) return;   // назва ще пишеться — нове перейменування з меню не мало б чим закомітитись
  const home = homeNode();
  const x = ((trash ? homeData?.trash : homeData?.mine) || []).find((y) => y.id === id);
  if (!home || !x) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = taskMenuHTML(x, { trash, actions: trash ? [] : actionItems(modExtNow(), 'task') }).trim();
  const m = tpl.content.firstChild;
  m.style.position = 'fixed';
  home.appendChild(m);
  const btn = home.querySelector(`.th-more[data-id="${CSS.escape(id)}"]`);
  const r = btn?.getBoundingClientRect();
  positionCtxMenu(m, at ?? { x: r ? r.right - m.offsetWidth : 0, y: r ? r.bottom + 4 : 0 });
  btn?.setAttribute('aria-expanded', 'true');
  m.dataset.for = id;
  m.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
}

function closeTaskMenu(refocus = true) {
  const m = document.getElementById('th-menu');
  if (!m) return;
  const id = m.dataset.for;
  m.remove();
  const btn = homeNode()?.querySelector(moreSel(id));
  btn?.setAttribute('aria-expanded', 'false');
  if (refocus) btn?.focus({ preventScroll: true });
}

/** Перед перемальовкою: меню геть. Повертає id картки, якщо фокус сидів у меню (його треба повернути на «⋯»). */
function dropTaskMenu() {
  const m = document.getElementById('th-menu');
  if (!m) return null;
  const had = m.contains(document.activeElement);
  const id = m.dataset.for;
  m.remove();
  return had ? id : null;
}
/** Поле назви (`#th-ren`) — частина розмітки: перемальовка (дані дочитались, чип) повернула б у нього стару назву. Запамʼятовуємо
 *  набране з виділенням до перемальовки й вертаємо після. */
function holdRen() {
  const i = document.getElementById('th-ren');
  return i ? { v: i.value, a: i.selectionStart, b: i.selectionEnd } : null;
}
function restoreRen(h) {
  const i = h && document.getElementById('th-ren');
  if (!i) return;
  i.value = h.v;
  try { i.setSelectionRange(h.a, h.b); } catch (e) {}
}
/** Поле назви простору (`#set-sp-name`, розділ «Простір»): так само, як `#th-ren` — набране, але не збережене, переживає
 *  перемальовку (дочитались підключення чи агенти, вимикач інструмента, збереження кольору). Брудне = значення відрізняється
 *  від збереженої назви, з якою поле намальовано (`defaultValue`). Тримається за ключем простору (`data-sp`): перемикання простору
 *  до повернення запису не переносить набране в чуже поле. Не брудне — лишається свіжа назва з розмітки. */
function holdSpName() {
  const i = document.getElementById('set-sp-name');
  return i && i.value !== i.defaultValue ? { sp: i.dataset.sp ?? '', v: i.value, a: i.selectionStart, b: i.selectionEnd } : null;
}
function restoreSpName(h) {
  const i = h && document.getElementById('set-sp-name');
  if (!i || (i.dataset.sp ?? '') !== h.sp) return;   // інший простір: чуже набране не переходить у це поле
  i.value = h.v;
  try { i.setSelectionRange(h.a, h.b); } catch (e) {}
}
const moreSel = (id) => `.th-more[data-id="${CSS.escape(id)}"], .mc-more[data-id="${CSS.escape(id)}"]`;
const refocusMore = (id) => { if (id) homeNode()?.querySelector(moreSel(id))?.focus({ preventScroll: true }); };

/* Перейменування назви задачі на картці (етап Д). */
function startRenameCard(id) {
  if (renSaving || !(homeData?.mine || []).some((y) => y.id === id)) return;
  homeEdit = { ...homeEdit, ren: id, ask: null };
  paintHomeLower();
  const inp = document.getElementById('th-ren');
  inp?.focus({ preventScroll: true }); inp?.select();
}

let renSaving = false;
/** Зберегти (`save`) чи відкинути назву з поля. `ren` скидається першим рядком: другий виклик (Enter + втрата фокуса, клік повз)
 *  нічого не зробить, тож подвійного запису нема. */
async function commitRenameCard(save) {
  const id = homeEdit.ren;
  if (!id || renSaving) return;
  const inp = document.getElementById('th-ren');
  const row = (homeData?.mine || []).find((y) => y.id === id);
  const next = (inp?.value ?? '').trim();
  homeEdit = { ...homeEdit, ren: null };
  /* Фокус вертаємо на картку лише коли він нікуди не пішов (поле зникло → `body`); Tab, пошук чи інше поле назви — не чіпаємо. */
  const focusCard = () => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    homeNode()?.querySelector(`.th-card[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };
  if (!save || !row || !next || next === cleanTitle(row)) { paintHomeLower(); focusCard(); return; }
  renSaving = true;
  try {
    const r = await postForm('/api/task-rename', { id, title: retitle(row, next) });
    applyTaskTitle(id, r.title);
  } catch (e) { toast(t('errFailed', requestErrText(e))); }
  finally { renSaving = false; }
  paintHomeLower(); focusCard();
}

/** Нова назва — всюди, де її показують: рядок екрана, запис вкладки (підказка), поточна задача. */
function applyTaskTitle(id, title) {
  markHomeMutated();
  pruneRenamed(renamedAt, performance.now());
  renamedAt.set(id, { title, at: performance.now() });
  if (homeReady()) homeData = { ...homeData, mine: homeData.mine.map((y) => (y.id === id ? { ...y, title } : y)) };
  /* Вкладка, як і при створенні (`rememberTab`), несе назву БЕЗ ключа Jira: ключ показує окремий значок. */
  if (tabs.some((x) => x.id === id)) { tabs = tabs.map((x) => (x.id === id ? { ...x, title: cleanTitle({ id, jira: x.jira, title }) } : x)); saveTabs(); paintTabs(); }
  /* Лише справжня `curTask`: після видалення поточної вона ще вказує на видалену задачу (до `render()`), а `currentTaskId` уже
     новий — запис назви в неї отруїв би чужий обʼєкт. Смугу малюємо лише тоді, коли обʼєкт справді про цю задачу. */
  if (curTask?.id === id) { curTask = { ...curTask, title }; paintBar(); }
  if (curTaskList?.tasks) curTaskList = { ...curTaskList, tasks: curTaskList.tasks.map((y) => (y.id === id ? { ...y, title } : y)) };
}

/** Запис задачі з ключем Jira й повною назвою: рядок екрана, перелік поточного простору, поточна задача; вкладка — крайній випадок
 *  (її назва вже без ключа, тож ключ у ній не відновити). */
function taskForRename(id) {
  const tab = tabs.find((x) => x.id === id);
  return (homeData?.mine || []).find((y) => y.id === id)
    || (curTaskList?.tasks || []).find((y) => y.id === id)
    || (curTask?.id === id ? curTask : null)
    || { id, jira: tab?.jira ?? null, title: tab?.title ?? '' };
}

/** Етап Д: «Перейменувати задачу» — поповер `askForm` під вкладкою задачі `id`; нема вкладки (чи вона схована) — модальна картка. */
async function renameTaskFromTab(id) {
  if (!id) return;
  const task = taskForRename(id);
  const title = cleanTitle(task);
  const anchor = () => tabsEl.querySelector(`.tab-main[data-val="${CSS.escape(id)}"]`);
  await askForm(() => taskNameFormHTML({ title }), {
    anchor: anchor(), place: 'below',
    focusBack: anchor,
    onSubmit: async (vals, ctl) => {
      const next = String(vals.title ?? '').trim();
      if (!next) { ctl.focus('title'); return t('titleRequired'); }
      if (next === title) return undefined;
      try { const r = await postForm('/api/task-rename', { id, title: retitle(task, next) }); applyTaskTitle(id, r.title); }
      catch (e) { return t('errFailed', requestErrText(e)); }
      if (homeOpen) paintHomeLower();
      return undefined;
    },
  });
}

/* Двічі по вкладці — перейменувати. ⛔ Перший клік по НЕактивній вкладці перемикає задачу, і `paintTabs` переписує рядок:
   ціль `dblclick` або відʼєднана, або (натиск на старому вузлі, відпуск на новому) — спільний предок без `.tab-main`.
   Тому вкладку беремо з точки кліку, коли сама ціль її не дає. */
/* Перший клік пари: подвійний клік по хрестику закриває вкладку, рядок зсувається, другий клік падає на СУСІДНЮ
   `.tab-main` — `dblclick` усе одно спрацює. Тому перейменовуємо лише ту вкладку, по якій влучив ПЕРШИЙ клік. */
let lastTabClickId = null;
tabsEl.addEventListener('click', (ev) => {
  if (ev.detail === 1) lastTabClickId = ev.target.closest?.('.tab-main')?.dataset.val ?? null;
}, true);
tabsEl.addEventListener('dblclick', (ev) => {
  const el = (ev.target.isConnected ? ev.target.closest?.('.tab-main') : null)
    || document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.tab-main');
  if (!el || el.dataset.val !== lastTabClickId) return;
  ev.preventDefault();
  renameTaskFromTab(el.dataset.val);
});

/** Стан Claude «працює» для задачі (id чи Jira-ключ) простору «Задач» з останнього опиту вкладок (`claudeAll`); нема даних — ні. */
const claudeWorkingOn = (row, all = claudeAll) => claudeOf(all, row, homeData?.space?.id ?? null)?.state === 'working';

/** Питання «Видалити?» в картці (`kind: 'del'`; `'purge'` — кошик, Task 9). Фокус — на «Скасувати»: Enter навмання нічого не знищить. */
function askDeleteCard(id, kind = 'del') {
  const row = (kind === 'purge' ? homeData?.trash : homeData?.mine || [])?.find((y) => y.id === id);
  if (!row) return;
  closeTaskMenu(false);
  homeEdit = { ...homeEdit, ask: { id, kind, claude: kind === 'del' && claudeWorkingOn(row) }, ren: null };
  paintHomeLower();
  homeNode()?.querySelector(`.th-card[data-id="${CSS.escape(id)}"] .cfm-no`)?.focus({ preventScroll: true });
  /* Вкладок нема — `pollClaudeAll` не крутиться й `claudeAll` порожній: питання показано одразу зі звичайним текстом, а один
     запит стану дочитується в тлі й, коли агент справді працює, міняє текст на «AI працює». */
  if (kind === 'del' && !claudeAll) {
    api('/api/claude-statuses').then((r) => {
      const all = claudeStatuses(r);
      if (!all || homeEdit.ask?.id !== id || homeEdit.ask.kind !== 'del' || homeEdit.ask.claude) return;
      if (claudeWorkingOn(row, all)) { homeEdit = { ...homeEdit, ask: { ...homeEdit.ask, claude: true } }; paintHomeLower(); }
    }).catch(() => {});
  }
}

/** Зняти питання. `refocus` — вернути фокус на картку (Esc, «Скасувати»); клік повз його не просить. */
function cancelAsk(refocus = true) {
  const id = homeEdit.ask?.id;
  if (!id) return;
  homeEdit = { ...homeEdit, ask: null };
  paintHomeLower();
  if (refocus) homeNode()?.querySelector(`.th-card[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

/** id, видалення яких у дорозі: другий клік по «Видалити» (картка до відповіді не перемальована) запиту не дублює. */
const deletingIds = new Set();

/** Помилки кошика, зрозумілі людині: задачі вже нема (її прибрали деінде) — екран наздоганяє; простору нема — окремий текст.
 *  Повертає `true`, коли помилку показано (виклик далі нічого не каже). */
function trashErrToast(e) {
  if (e?.code === 'not-in-trash' || e?.code === 'unknown-task') {
    toast(t('taskGone')); markHomeMutated(); loadHome(); return true;
  }
  if (e?.code === 'unknown-space') { toast(t('taskErrSpaceGone')); return true; }
  return false;
}

/** Видалити задачу в кошик простору й запропонувати «Повернути» тостом. Вкладка й її місце запамʼятовуються для повернення. */
async function deleteTask(id) {
  const row = (homeData?.mine || []).find((y) => y.id === id);
  if (!row || deletingIds.has(id)) return;
  const spaceId = homeData?.space?.id ?? spaceNow()?.id ?? null;
  const title = cleanTitle(row);
  const order = homeCards().filter((c) => c.dataset.th === 'open').map((c) => c.dataset.id);
  homeEdit = { ...homeEdit, ask: null };
  deletingIds.add(id);
  let r;
  try { r = await postForm('/api/task-delete', { id }); }
  catch (e) { deletingIds.delete(id); paintHomeLower(); if (!trashErrToast(e)) toast(t('errFailed', requestErrText(e))); return; }
  deletingIds.delete(id);
  markHomeMutated();
  const at = tabs.findIndex((x) => x.id === id);
  const tabRec = at >= 0 ? tabs[at] : null;
  if (tabRec) { tabs = tabs.filter((x) => x.id !== id); saveTabs(); }
  /* Відповідь про ІНШИЙ простір (людина перемкнула його, поки летів запит) у чужий список не лягає: екран перечитається. */
  if (homeReady() && homeData?.space?.id === spaceId) {
    homeData = { ...homeData, current: r.current ?? null, mine: homeData.mine.filter((y) => y.id !== id),
      trash: [{ id, title, jira: row.jira ?? null, tags: row.tags || [], at: r.trash?.at ?? null, thumb: null },
        ...(homeData.trash || [])] };
  } else homeData = null;
  /* Перемальовка ДО довгих await: видалена картка не має лишатись клікабельною, поки скидається пер-задачний стан. */
  paintTabs(); paintHome();
  /* Видалена була поточною: пер-задачний стан чужий. Простір не змінився (`resetSpaceState` не потрібен), сервер назвав нову
     поточну — чи жодної (`showNoTask`: сцена порожня, екран лишається відкритим). */
  let noTask = false;
  if (id === currentTaskId) {
    taskSwitchGen += 1;
    if (r.current) { await resetPerTaskState(); currentTaskId = r.current; }
    else { await showNoTask(); noTask = true; }
  }
  if (spaceId) agmDraftStore.drop(`${spaceId}|${id}`); if (spaceId) agmContextStore.drop(`${spaceId}|${id}`);   // чернетка видаленої задачі не оживає, коли її повертають з кошика (після скидання стану: `agmDrop` міг її щойно зберегти)
  /* Фокус: наступна картка (чи попередня, якщо була остання), інакше «+», інакше пошук; лише коли його не забрали. */
  const a = document.activeElement;
  if (!a || a === document.body || !a.isConnected) {
    const left = homeCards().filter((c) => c.dataset.th === 'open');
    const i = order.indexOf(id);
    const next = order.slice(i + 1).concat(order.slice(0, i).reverse()).map((k) => left.find((c) => c.dataset.id === k)).find(Boolean);
    (next ?? homeNode()?.querySelector('[data-th="newtask"]') ?? homeNode()?.querySelector('#th-q'))?.focus({ preventScroll: true });
  }
  /* `showNoTask` кличе `enterHome`, що ставить фокус у пошук; задач нема — осмислена ціль «+» (якщо простір без дашборда). */
  if (noTask) homeNode()?.querySelector('[data-th="newtask"]')?.focus({ preventScroll: true });
  toast(t('taskDeleted', title), { action: { label: t('taskRestore'), run: () => restoreTask(id, { spaceId, tabRec, at, title }) } });
  loadHome();      // свіжі дані (кадр кошика, current)
}

/** Фокус після того, як картка зникла з вигляду кошика: наступна картка кошика (чи попередня, якщо була остання), інакше чип
 *  «Кошик», інакше пошук. Чіпаємо лише коли фокус нікуди не пішов (кнопка зникла разом із карткою). */
function focusAfterTrash(order, id) {
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected) return;
  const left = [...(homeNode()?.querySelectorAll('.th-card--trash') || [])];
  const i = order.indexOf(id);
  const next = order.slice(i + 1).concat(order.slice(0, i).reverse()).map((k) => left.find((c) => c.dataset.id === k)).find(Boolean);
  (next ?? homeNode()?.querySelector('[data-th="trash"]') ?? homeNode()?.querySelector('#th-q'))?.focus({ preventScroll: true });
}
const trashOrder = () => homeCards().filter((c) => c.dataset.trash === '1').map((c) => c.dataset.id);

/** id, повернення яких у дорозі (як `deletingIds`). */
const restoringIds = new Set();
/** id, знищення яких у дорозі. */
const purgingIds = new Set();

/** Повернути задачу з кошика (тост «Повернути» чи картка кошика): вкладка — на те саме місце, екран перечитується.
 *  `fromTrash` — виклик із вигляду кошика: фокус іде на сусідню картку кошика, а не на повернуту. */
async function restoreTask(id, { spaceId, tabRec = null, at = -1, title = id, fromTrash = false } = {}) {
  if (restoringIds.has(id)) return;      // подвійний клік: другий запит дістав би `task-exists` і тост-помилку на вдалому поверненні
  const order = fromTrash ? trashOrder() : [];
  restoringIds.add(id);
  try { await postForm('/api/task-restore', { id, space: spaceId }); }
  catch (e) {
    restoringIds.delete(id);
    if (trashErrToast(e)) return;
    const key = e.code === 'task-dir-exists' ? 'taskRestoreDirExists' : e.code === 'task-exists' ? 'taskRestoreIdTaken' : null;
    toast(key ? t(key) : t('errFailed', requestErrText(e)));
    return;
  }
  restoringIds.delete(id);
  markHomeMutated();
  if (tabRec && !tabs.some((x) => x.id === id)) {
    const k = Math.min(Math.max(0, at), tabs.length);
    tabs = [...tabs.slice(0, k), tabRec, ...tabs.slice(k)];
    saveTabs(); paintTabs();
  }
  /* Екран закрито чи відповідь про інший простір — місцевий список не чіпаємо, а скидаємо: наступний вхід перечитає чисто. */
  if (homeOpen && homeReady() && homeData?.space?.id === spaceId) {
    homeData = { ...homeData, trash: (homeData.trash || []).filter((y) => y.id !== id) };
    if (!homeData.trash.length) homeEdit = { ...homeEdit, trash: false };
    if (fromTrash) { paintHomeLower(); focusAfterTrash(order, id); }
  } else homeData = null;
  const stale = !homeData;
  await loadHome();
  /* Список скинуто (інший простір чи закритий екран) — сітку перемальовано з нуля, фокус сам нікуди не потрапив. */
  if (stale && fromTrash && homeOpen) focusAfterTrash(order, id);
  if (homeOpen && !fromTrash) homeNode()?.querySelector(`.th-card[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  if (!tabRec) toast(t('taskRestored', title));
}

/** Видалити задачу з кошика назавжди (питання в картці вже підтверджено): тека йде з диска, лишається надгробок. */
async function purgeFromTrash(id) {
  if (purgingIds.has(id)) return;
  const spaceId = homeData?.space?.id;
  const row = (homeData?.trash || []).find((y) => y.id === id);
  const order = trashOrder();
  homeEdit = { ...homeEdit, ask: null };
  purgingIds.add(id);
  try { await postForm('/api/task-purge', { id, space: spaceId }); }
  catch (e) { purgingIds.delete(id); paintHomeLower(); if (!trashErrToast(e)) toast(t('errFailed', requestErrText(e))); return; }
  purgingIds.delete(id);
  markHomeMutated();
  if (homeOpen && homeReady() && homeData?.space?.id === spaceId) {
    homeData = { ...homeData, trash: (homeData.trash || []).filter((y) => y.id !== id) };
    if (!homeData.trash.length) homeEdit = { ...homeEdit, trash: false };
    paintHomeLower();
    focusAfterTrash(order, id);
    toast(t('taskPurged', row?.title ?? id));
  } else {
    homeData = null;
    toast(t('taskPurged', row?.title ?? id));
    if (homeOpen) { await loadHome(); if (homeOpen) focusAfterTrash(order, id); }
  }
}

/**
 * `spaces: false` — перелік просторів щойно перечитано (`afterSpaceChange`, `showNoTask`): другий
 * запит поспіль нічого б не додав.
 */
async function loadHome(refresh = false, { spaces = true } = {}) {
  const seq = ++homeSeq;
  const gen = taskSwitchGen;
  try {
    /* Простори — ПЕРШИМИ й послідовно: вони лікують висячий `current`, а відповідь
       екрана про задачі має бути вже про вилікуваний. Тут же вирішується привітання
       (просторів нема — списку нема що тягнути) й оновлюється фішка: екран — головне
       місце, де цей перелік міг змінитись без нашого відома (агент завів простір). */
    if (spaces) {
      const healed = await loadSpaces({ heal: true });
      if (seq !== homeSeq || !homeOpen) return;
      /* Лікування — зміна простору, якої ми не робили: задача й усе пер-просторове в
         памʼяті — з видаленого. Забуваємо й починаємо екран заново (він візьме список уже
         вилікуваного простору). */
      if (healed) { await resetSpaceState({ reload: false }); if (homeOpen) enterHome({ spaces: false }); return; }
    }
    paintBar();
    /* Дії модулів для меню карток: список залежить лише від простору (той самий ключ, що в `render()`). */
    if ((spaceNow()?.id ?? '') !== modExtKey) loadModExt();
    if (needsWelcome(spacesResp)) {
      homeData = { current: null, mine: [], team: null, space: null };
      paintHome();
      return;
    }
    const mut = homeMutGen;
    let r = await api(`/api/tasks-overview${refresh ? '?refresh=1' : ''}`);
    if (seq !== homeSeq || !homeOpen) return;
    /* Поки відповідь летіла, екран локально змінили (нова назва…): вона застаріла й затерла б зміну — питаємо ще раз, ОДИН раз. */
    if (homeMutGen !== mut) {
      r = await api(`/api/tasks-overview${refresh ? '?refresh=1' : ''}`);
      if (seq !== homeSeq || !homeOpen) return;
    }
    /* Переключили задачу, поки відповідь летіла, — її `current` застарів. */
    if (gen === taskSwitchGen) currentTaskId = r.current ?? currentTaskId;
    else r.current = currentTaskId;
    homeData = r;
    /* Картка, на яку вказувало питання чи поле назви, зникла (задачу прибрали деінде): стан без картки — привид, що перемальовка
       намалює порожнім. Питання «назавжди» шукаємо в кошику, решту — серед «моїх». */
    const hasRow = (list, id) => (list || []).some((y) => y.id === id);
    if (homeEdit.ask && !hasRow(homeEdit.ask.kind === 'purge' ? r.trash : r.mine, homeEdit.ask.id)) homeEdit = { ...homeEdit, ask: null };
    if (homeEdit.ren && !hasRow(r.mine, homeEdit.ren)) homeEdit = { ...homeEdit, ren: null };
    /* Кошик спорожнили деінде (інше вікно, агент): вигляд кошика без кошика — пастка, наступне видалення вмить перекинуло б сітку в нього. */
    if (homeEdit.trash && !(r.trash || []).length) homeEdit = { ...homeEdit, trash: false };
  } catch (e) {
    if (seq !== homeSeq || !homeOpen) return;
    const why = (e && e.message) || String(e);
    /* Файл задач простору не читається / реєстр битий: причина мовою глядача — ще й
       смугою помилки (як на екрані задачі), а не лише сирим текстом сервера в банері. */
    const key = readErrKey(e?.code);
    if (key) { tasksErr = true; tasksErrKey = key; paintBar(); }
    /* Дані вже є — лишаємо їх і додаємо банер (`loadError`); `{failed}` лише коли
       показувати нічого. Повторний запит, що не вдався, не стирає екран. */
    homeData = homeReady() ? { ...homeData, loadError: why } : { failed: why };
    paintHome();
    return;
  }
  /* Огляд прочитався — простір читається: червона смуга про файл задач / реєстр, яку виставив
     попередній збій (цей самий `catch` вище або `render()`), більше не про правду. Інші
     причини (чужий процес на порту) від успіху огляду не минають — їх не чіпаємо. */
  if (tasksErr && isReadErrKey(tasksErrKey)) { tasksErr = false; tasksErrKey = null; paintBar(); }
  if (pruneFilters(homeUi, homeData)) saveHomeUi();
  paintHome();
}

/** `spaces: false` — не перепитувати перелік просторів (див. `loadHome`). `page` — `tasks` («Задачі») чи `conn`
 *  («Підключення»); без нього відкрита сторінка лишається, закрита відкривається на «Задачах». */
function enterHome({ spaces = true, page } = {}) {
  homeQueued = null;                     // клік, зроблений ДО повернення на екран (другий клік пари), — не вибір на ньому
  if (cmtOpen) setCommentsOpen(false);   // екран «Задачі» не про макет: панель і приціл закриваємо
  aimOff();
  composerPick?.cancel();                // і вибір елемента композера
  closeModTool();                        // так само й панель інструмента модуля
  closeHistory();                        // і історія ітерації
  closeAgent();                          // і панель «Агент»
  walkStop();                            // і прохід «Флоу»: повернувшись, людина не застає панельку й замок (flow-2c: П Т-В15-fix2)
  /* Явна сторінка — це навігація людини: вхід на «Підключення», що ще чекає перелік просторів, відступає (`enterConnections`). */
  if (page !== undefined) connEntrySeq += 1;
  /* Пішли із задачі на екран «Задачі»: відкладений повтор статусу синку не мусить опитувати й малювати смугу під оверлеєм
     (`leaveHome` поверне його, якщо стан лишився «зайнято»). */
  cancelGlRetry();
  const was = homeOpen;
  /* Сторінка: явна (`home` — «Задачі», `conn` — «Підключення»), інакше відкрита лишається відкритою (перемикання
     простору й запис модулів кличуть `enterHome` через `afterSpaceChange`, і людина лишається там, де була). */
  const next = page ?? (was ? homePage : 'tasks');
  /* Бічна панель належить лише «Підключенню»: вихід на «Задачі» її закриває (фокус не вертаємо — його бере екран). */
  if (next !== 'conn') closeCnDrawer({ focus: false });
  /* Пішли з майстра будь-яким шляхом (⌘K, агент) — його стан більше не потрібен: простір, якщо створено, уже є. */
  if (next !== 'wiz') wiz.reset();
  /* Секрети кроку 3 живуть лише у `.value` полів, а `reset()` DOM не чистить: розмітка майстра зникає разом зі
     сторінкою — ДО перемальовки нижче (і до будь-якого await). */
  if (homePage === 'wiz' && next !== 'wiz') homeNode()?.querySelector('.wz')?.remove();
  /* Меню задачі живе лише на «Задачах»: `paintHome` майстра й «Підключень» його не чіпає, тож закриваємо тут, на єдиному
     шляху зміни сторінки. */
  closeTaskMenu(false);
  /* Свіжий вхід на сторінку (з-поза оверлею чи з іншої сторінки) — зі «вантажу», а не з чужого списку; повторний
     вхід на ту саму (`afterSpaceChange`) лишає показане, поки нове летить. */
  const fresh = !was || next !== homePage;
  homePage = next;
  /* Чистий перегляд ховає смугу, а екран під нею (`html.cv-clean #tasks-home`)
     теж — вхід із нього (⌘K) дав би порожній екран без дороги назад. */
  if (cleanView) toggleClean(false);
  homeComposing = false; homePaintPending = false; ctxComposing = false;
  homeOpen = true;
  openDd = null;
  document.body.classList.add('home-open');
  if (!was) { homeUi.q = ''; resetHomeEdit(); }
  const el = ensureHome();
  el.hidden = false;
  paintBar();
  nav.sync();   // 0.40: «Задачі» / «Налаштування» (h=…) — теж місце в адресі (майстер дає h=tasks, свого запису не має)
  findGuard();
  if (homePage === 'wiz') {
    /* Майстер малює себе сам (`wiz.paint` через `paintHome`); фокус ставить `openWizard`/крок. Запізніле `loadHome` не
       сміє перемалювати сторінку. */
    homeSeq += 1;
    paintHome();
    return;
  }
  if (homePage === 'conn') {
    /* Запізнілий `loadHome` (його відповідь летіла, поки людина йшла на «Підключення») не сміє перемалювати сторінку. */
    homeSeq += 1;
    /* Свіжий вхід забуває й ПРОСТІР попереднього візиту: «вантаження» малює заголовок поточного простору (`connSpace`
       без `spaceId` бере `currentSpace`), а `loadConn` побачить зміну й почистить решту (зайнятість, панель). */
    if (fresh) { connState.spaceId = null; connState.list = null; connState.failed = null; connFocusPending = true; connAsk = null; }
    if (fresh) { agentsSt.spaceId = null; agentsSt.data = null; agentsSt.busy = false; }
    /* Вхід із роллю (`enterConnections('vcs')`) веде до картки модуля — тобто в «Модулі», хоч би який розділ був останнім. */
    if (connFocusRole) setConnSec('mods');
    paintHome();
    loadConn({ spaces });
    return;
  }
  /* Старі дані (з попереднього відкриття) показуємо одразу, нові їх замінять:
     порожнє «вантажу» на кожен вхід — це блимання, яке нікому не потрібне. */
  /* `space` у «вантажу»: заголовок («Задачі · X») і ховання вкладки «Команда»
     вже тепер, без мигання, поки відповідь у дорозі (`homeHTML`, `loading`). */
  if (!homeReady()) homeData = { loading: true, space: spaceNow() };
  else if (currentTaskId) homeData = { ...homeData, current: currentTaskId };
  paintHome();
  (el.querySelector('#th-q') ?? el.querySelector('[data-th="spacenew"]'))?.focus({ preventScroll: true });
  loadHome(false, { spaces });
}

async function leaveHome() {
  closeCnDrawer({ focus: false });
  connAsk = null;
  connEntrySeq += 1;                                         // вхід на «Підключення», що ще чекає перелік, відступає
  /* Майстер (3b): стан скинуто, а розмітку прибрано з DOM — оверлей лише ховається, і поля кроку 3 (секрети живуть у
     їхніх `.value`) лишились би в документі. ДО `await render()` нижче. */
  wiz.reset();
  homeNode()?.querySelector('.wz')?.remove();
  homeSeq += 1;
  closeTaskMenu(false);
  homeComposing = false; homePaintPending = false;
  homeOpen = false;
  openDd = null;
  document.body.classList.remove('home-open');
  const el = homeNode();
  if (el) el.hidden = true;
  /* 0.40: оверлей уже схований, а `render()` нижче довгий — адреса не сміє ще тримати `h=tasks` (⌘R у цьому вікні відкрив би «Задачі»).
     Місце вже без `h`; під жетоном це й є запис переходу, а `render()` лише уточнить його (ітерація/сторінка). Під `goTo` — стримано. */
  nav.sync();
  /* ⛔ Рамку тут НЕ перезавантажуємо окремо: `render()` присвоює `frame.src` обраної сторінки, а присвоєння і є
     перезавантаженням — тож документ із новим адаптером коментарів і токенами інспектора прийде сам (модулі могли
     змінитись, поки оверлей був відкритий: `afterModulesChange` рамку під ним не чіпає). Окремий `reloadFrame()` після
     `render()` перезавантажував СТАРИЙ документ поверх щойно відкритої іншої задачі (404 у рамці), а при простому
     «назад» ще й робив другий запит `/commented`. */
  await render();
  /* Поки `render()` дочитувався, людина знову відкрила «Задачі»: хвіст нижче вже не про неї — фокус на вкладку забрав би
     його з картки екрана, а повтор синку `enterHome` щойно скасував свідомо. */
  if (homeOpen) return;
  /* Вернулись до задачі, а статус синку лишився «зайнято» без відкладеного повтору (його скасував `enterHome`) — повертаємо. */
  if (glCache?.busy && !glBusyTimer) scheduleGlRetry(glKeyNow());
  /* Фокус вертається на активну вкладку (чи логотип) — те, чим екран відкривали: вузол, на якому він
     був (картка, поле), тепер схований, і клавіатура лишилась би «в нікуди». ⛔ Лише коли його справді ВТРАЧЕНО: `render()`
     вище довгий, і за цей час людина могла перевести фокус сама — подвійний клік по вкладці з екрана «Задачі» відкриває
     поповер перейменування, і безумовний `focus()` тут забирав би курсор із його поля. */
  const a = document.activeElement;
  if (!a || a === document.body || homeNode()?.contains(a) || a.closest?.('[hidden]')) {
    (tabsEl.querySelector('[data-act="tab"][aria-current]') ?? tabsEl.querySelector('[data-act="home"]'))?.focus({ preventScroll: true });
  }
}

/* Екран «Задачі» відкритий, а людина була деінде — у терміналі, де агент заводить простори й
   задачі тим самим API. Без перечитування привітання лишалось би «просторів нема», а список —
   старим, доки людина не клікне щось сама. `focus` вікна й `visibilitychange` приходять парою
   за одне повернення — `shouldRefreshHome` пропускає другий; застарілі відповіді відкидає
   сам `loadHome` (`homeSeq`). */
let homeRefreshedAt = 0;
/* «Спробувати ще» (`loadHome(true)`) у польоті: звичайне перечитування з фокуса його б перебило
   (`homeSeq`), і повтор лишився б без примусу. */
let homeForced = false;
async function retryHome() {
  homeForced = true;
  try { await loadHome(true); } finally { homeForced = false; }
}
function refreshHomeOnReturn() {
  const now = Date.now();
  if (!shouldRefreshHome({ open: homeOpen, visible: document.visibilityState === 'visible', last: homeRefreshedAt, now, forced: homeForced })) return;
  /* Майстер (3b) тримає свої дані сам. Штамп не витрачаємо: перечитування потрібне вже на «Задачах», куди людина вийде. */
  if (homePage === 'wiz') return;
  homeRefreshedAt = now;
  /* На «Підключенні» агент міг змінити модулі через API — перечитуємо їх, а не список задач. */
  homePage === 'conn' ? loadConn() : loadHome();
}
window.addEventListener('focus', refreshHomeOnReturn);
document.addEventListener('visibilitychange', refreshHomeOnReturn);

/** Відкрити задачу з картки: нема теки — причина тостом і ми лишаємось; уже
 *  поточна — просто вийти з екрана; інакше переключити й вийти. */
async function homeOpenTask(id) {
  if (!id) return;
  /* ⛔ Не губити: раніше тут був мовчазний `return` — клік по вкладці чи картці одразу після повернення на «Задачі»
     пропадав, доки попередній `render()` не дочитав сторінки (сотні мс, на важкій задачі й довше). */
  if (homeOpening) { homeQueued = id; return; }
  if (refuseMissingTask(id, homeData && homeData.mine)) return;
  homeOpening = true;
  let left = false;
  try {
    /* Порівнюємо з `currentTaskId` (див. його опис): ні `curTaskList`, ні
       `homeData.current` самі по собі не свіжі — перший оновлює лише `render()`,
       другий лише відповідь екрана, яка при відкритті ще в дорозі. */
    if (id !== currentTaskId && !(await switchTask(id))) return;
    await navigating(() => leaveHome());
    left = true;
  } finally {
    homeOpening = false;
    const q = homeQueued; homeQueued = null;
    /* Відкриття не вдалось (людина й не виходила з екрана) — та сама задача в черзі лише повторила б той самий запит
       і ту саму помилку; інша — це новий вибір. */
    if (q && homeOpen && (left || q !== id)) await homeOpenTask(q);
  }
}

function ensureHome() {
  let el = homeNode();
  if (el) return el;
  el = document.createElement('div');
  el.id = 'tasks-home';
  el.hidden = true;
  document.body.appendChild(el);
  wireHome(el);
  document.addEventListener('pointerdown', homePointerDown, true);
  return el;
}

function wireHome(el) {
  /* Menu, що висить, зсувається разом із прокруткою сітки (воно `fixed`) — закриваємо. */
  el.addEventListener('scroll', () => closeTaskMenu(false), true);
  el.addEventListener('click', (ev) => {
    /* Клік, якого `pointerdown` уже обробив (комміт перейменування, закриття меню — `homePointerDown`), — ковтаємо: лише в
       межах короткого вікна часу, тож скасований дотик (`pointercancel`) прапорець не залишає. */
    if (homeEatUntil && performance.now() < homeEatUntil) { homeEatUntil = 0; return; }
    /* Виділення в полі назви, відпущене поза ним, дає клік по предку: не комітимо й нічого не робимо. */
    if (homeDownInRen) { homeDownInRen = false; return; }
    /* ⛔ Перейменування — ПЕРШИМ, до `closest('[data-th]')`: клік повз поле комітить назву й більше нічого не робить. */
    if (homeEdit.ren && !ev.target.closest('#th-ren')) { commitRenameCard(true); return; }
    /* Клік повз картку з питанням «Видалити?» знімає питання без інших дій (синтетичний клік без `pointerdown`; справжній уже ковтнуто). */
    if (homeEdit.ask && !ev.target.closest('.th-card--ask')) { cancelAsk(false); return; }
    if (homePage === 'conn' && connAsk && !ev.target.closest('.mc--ask')) { cancelConnAsk(false); return; }
    /* Клік повз відкрите меню (і повз «⋯») закриває його без наслідків. */
    if (document.getElementById('th-menu') && !ev.target.closest('#th-menu') && !ev.target.closest('.th-more, .mc-more')) { closeTaskMenu(false); return; }
    /* Посилання «Превʼю ↗» — своя навігація в новій вкладці: без цього рядка клік
       по ньому долітав би до картки й ще й відкривав би задачу. */
    if (ev.target.closest('a')) {
      /* Пункт меню «Відкрити превʼю» — теж посилання: меню знімаємо ПІСЛЯ кліку, інакше відчеплений вузол не відкриє вкладку. */
      if (ev.target.closest('#th-menu')) setTimeout(() => closeTaskMenu(false));
      return;
    }
    /* Сторінка майстра (3b) — усі її кліки в контролері; обробники «Задач» і «Підключення» її не бачать. */
    if (homePage === 'wiz') { wiz.click(ev); return; }
    /* Кнопки карток і помилки сторінки «Підключення» (`data-cn` + `data-id`). */
    const c = ev.target.closest('[data-cn]');
    if (c) {
      /* Пункт меню «⋯» модуля: спершу меню геть, потім дія (як у меню картки задачі). */
      if (ev.target.closest('#th-menu')) closeTaskMenu(false);
      connAction(c.dataset.cn, c.dataset.id, c.dataset.role);
      return;
    }
    /* «Режим агента» (A4): кнопки картки середовища, ті самі `data-agm-act`, що в панелі: «Скопіювати команду» й «Перевірити знову». */
    const rt = ev.target.closest('[data-agm-act]');
    if (rt && connOpen()) { agmRtAction(rt.dataset.agmAct); return; }
    const b = ev.target.closest('[data-th]');
    if (!b) return;
    const v = b.dataset.v;
    /* Пункт меню: спершу меню геть, потім дія. «⋯» — тогл (меню тієї ж картки закривається). */
    if (ev.target.closest('#th-menu')) closeTaskMenu(false);
    switch (b.dataset.th) {
      case 'open': homeOpenTask(b.dataset.id); break;
      case 'menu': {
        const m = document.getElementById('th-menu');
        if (m && m.dataset.for === b.dataset.id) closeTaskMenu();
        else openTaskMenu(b.dataset.id, { trash: b.dataset.trash === '1' });
        break;
      }
      case 'rename': startRenameCard(b.dataset.id); break;
      case 'delete': askDeleteCard(b.dataset.id); break;
      case 'askno': cancelAsk(); break;
      case 'askyes':
        if (homeEdit.ask?.id !== b.dataset.id) break;
        if (homeEdit.ask.kind === 'del') deleteTask(b.dataset.id);
        else if (homeEdit.ask.kind === 'purge') purgeFromTrash(b.dataset.id);
        break;
      /* Кошик (етап Д): чип вмикає/вимикає вигляд; форма «+», перейменування й питання в кошику не мають місця. Не зберігається. */
      case 'trash':
        homeEdit = { ...homeEdit, trash: !homeEdit.trash, newForm: false, ask: null, ren: null };
        newFormEl = null; newFormCtx = null;
        paintHomeLower();
        break;
      case 'restore':
        restoreTask(b.dataset.id, { spaceId: homeData?.space?.id, fromTrash: true,
          title: (homeData?.trash || []).find((y) => y.id === b.dataset.id)?.title ?? b.dataset.id });
        break;
      case 'purge': askDeleteCard(b.dataset.id, 'purge'); break;
      case 'tab':
        /* Порівнюємо з вкладкою, що справді малюється (`effectiveTab`): у просторі без
           «Команди» збережена `team` читається як `mine`, і клік по єдиній вкладці
           «Мої» не має переписувати збережений вибір (він живий у ЛІГА). */
        if (effectiveTab(homeUi, homeData) === v) break;
        homeUi.tab = v; saveHomeUi();
        paintHome();
        break;
      case 'newtask': openNewTaskCard(); break;
      /* «Мітки…» — пункт меню картки; фокус після діалогу вертається на «⋯» (`editTaskTags.focusBack`). */
      case 'tags': editTaskTags(b.dataset.id); break;
      /* Дія модуля з меню картки: ціль — ЦЯ задача, ітерації нема. */
      case 'modact': runModuleAction(v, 'task', b.dataset.id, null); break;
      case 'conn': setConnSec('mods'); enterConnections(); break;
      /* Кнопки розділу «Контекст» (`context-view.js`). */
      case 'ctx': ctxSt.act(v, b.dataset.id); break;
      /* Розділ «Налаштувань» (ліва навігація): перемальовка без перезапиту модулів. */
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'agent') { agmRtLoad(true); agbLoad(); } if (connSec === 'upd') pollUpdate(); } break;
      case 'ag': agentsAction(v, b); break;
      case 'agb': agbAction(v, b); break;
      /* «Застосунок»: мова (як ⌘K), «Встановити» (жест кліку → `prompt()`), оновлення (перевірка / діалог). Фокус після перемальовки — на
         тому, що людина щойно натиснула (кнопка «Перевірити зараз» на час запиту вимкнена й фокус повертає `checkUpdateNow`). */
      case 'lang': switchLang(v); homeNode()?.querySelector('.seg [aria-checked="true"]')?.focus({ preventScroll: true }); break;
      case 'pwa': pwa.install().then(() => repaintSettingsSec('app')); break;
      case 'up': if (v === 'check') checkUpdateNow(); else openUpdateDialog(); break;
      case 'spc': pickSpaceColor(v); break;
      case 'spcopy': { const p = connSpace()?.path; if (p) agentsCopy(p, 'spPathCopied', '.sp-path span'); break; }
      case 'spacenew': openWizard(); break;
      case 'frcopy': frCopy(homeNode()?.querySelector('#fr-prompt')?.textContent ?? '', 'frPromptCopied'); break;
      case 'spaceopen': openWizard({ folderFirst: true }); break;
      case 'status': homeEdit = { ...homeEdit, trash: false }; homeUi.status = v; saveHomeUi(); paintHomeLower(); break;
      case 'tag': case 'designer': {
        const set = b.dataset.th === 'tag' ? homeUi.tags : homeUi.designers;
        if (!set.delete(v)) set.add(v);
        saveHomeUi(); paintHomeLower();
        break;
      }
      case 'reset':
        homeUi.q = ''; homeUi.status = 'all'; homeUi.tags.clear(); homeUi.designers.clear();
        saveHomeUi(); paintHome();
        el.querySelector('#th-q')?.focus({ preventScroll: true });
        break;
      case 'retry': retryHome(); break;
    }
  });
  /* Втрата фокуса полем назви (Tab, клік поза вікном) зберігає назву; клік повз збережено вище, на `pointerdown`. */
  el.addEventListener('focusout', (ev) => {
    if (ev.target.id === 'th-ren' && homeEdit.ren && !homeRepainting) setTimeout(() => commitRenameCard(true));
    if (ev.target.id === 'set-sp-name' && !homeRepainting) commitSpaceName(ev.target);
    if (ev.target.id === 'ctx-notes' && !homeRepainting) ctxSt.flush();
  });
  /* «Простір»: Enter у назві зберігає; стрілки в радіогрупі кольору ходять по колу й одразу вибирають (як у діалозі). */
  el.addEventListener('keydown', (ev) => {
    if (homePage !== 'conn') return;
    if (ctxSt.key(ev)) { ev.preventDefault(); ev.stopPropagation(); return; }
    if (ev.target.id === 'set-sp-name' && ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); commitSpaceName(ev.target); return; }
    /* Мова — радіогрупа з двох: будь-яка стрілка переходить на іншу й одразу вибирає (як кольори нижче). */
    if (ev.target.closest?.('.seg[role="radiogroup"]') && ev.key.startsWith('Arrow')) {
      ev.preventDefault();
      switchLang(getLang() === 'uk' ? 'en' : 'uk');
      homeNode()?.querySelector('.seg [aria-checked="true"]')?.focus({ preventScroll: true });
      return;
    }
    const group = ev.target.closest?.('.sw-grid');
    if (!group) return;
    const cur = group.querySelector('.sw[aria-checked="true"]')?.dataset.val;
    const to = colorStep(cur, ev.key);
    if (!to || ev.target.disabled) return;
    ev.preventDefault();
    pickSpaceColor(to);
    group.querySelector(`.sw[data-val="${to}"]`)?.focus({ preventScroll: true });
  });
  /* Правий клік по картці — меню в точці кліку (не по картці «+» і не по питанню «Видалити?»; поле назви лишає рідне меню). */
  el.addEventListener('contextmenu', (ev) => {
    if (homePage !== 'tasks' || ev.target.closest('input, textarea, #th-menu')) return;
    const card = ev.target.closest('.th-card[data-id]');
    if (!card || card.classList.contains('th-card--ask') || card.classList.contains('th-card--new') || !card.querySelector('.th-more')) return;
    ev.preventDefault();
    openTaskMenu(card.dataset.id, { trash: card.dataset.trash === '1', at: { x: ev.clientX, y: ev.clientY } });
  });
  el.addEventListener('input', (ev) => {
    if (homePage === 'wiz') { wiz.input(ev); return; }
    if (ev.target.id === 'agb-q') { agbSearch(ev.target.value, ev.isComposing); return; }
    if (homePage === 'conn' && ctxSt.input(ev.target)) return;
    if (ev.target.id !== 'th-q' || ev.isComposing) return;
    homeUi.q = ev.target.value;
    paintHomeLower();
  });
  el.addEventListener('compositionend', (ev) => { if (ev.target.id === 'agb-q') agbSearch(ev.target.value, false); });
  el.addEventListener('compositionstart', (ev) => { if (ev.target.id === 'th-q') homeComposing = true; });
  el.addEventListener('compositionstart', (ev) => { if (ev.target.id?.startsWith('ctx-')) ctxComposing = true; });
  el.addEventListener('compositionend', (ev) => { if (ev.target.id?.startsWith('ctx-')) ctxComposing = false; });
  el.addEventListener('compositionend', (ev) => {
    if (ev.target.id !== 'th-q') return;
    homeComposing = false;
    homeUi.q = ev.target.value;
    if (homePaintPending) paintHome(); else paintHomeLower();
  });
  /* Радіо кроків 2 і 4 майстра працюють на `change`, а не на `input`. */
  el.addEventListener('change', (ev) => {
    if (homePage === 'wiz') { wiz.input(ev); return; }
    if (ev.target.id !== 'th-sort') return;
    homeUi.sort = ev.target.value; saveHomeUi(); paintHomeLower();
  });
  /* Відправка форм майстра (Enter у полі й клік по головній кнопці — один шлях). */
  el.addEventListener('submit', (ev) => { if (homePage === 'wiz') wiz.submit(ev); });
  /* `error` не спливає — ловимо на захопленні. Кадр, що не завантажився
     (вічний кеш на файлі, якого вже нема), міняємо на заглушку, а не лишаємо
     картку зі значком зламаного зображення. */
  el.addEventListener('error', (ev) => {
    const im = ev.target;
    if (!im || !im.classList || !im.classList.contains('th-img')) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = thumbBrokenHTML();
    im.replaceWith(tpl.content.firstChild);
  }, true);
}

/* ── сторінка «Підключення» (етап 3a) ────────────────────────────────────────────────────────────────────
   Друга сторінка оверлею `#tasks-home` (`homePage === 'conn'`): модулі поточного простору за ролями. Розмітку дають
   `connections-view.js` і `connections-model.js` (чисті, без мережі); тут — стан, запити й дії карток. Кожен запит
   несе ЯВНИЙ `space` (`connState.spaceId`): агент міг перемкнути активний простір паралельно, а запис мусить піти
   туди, що людина бачить. */

const connOpen = () => homeOpen && homePage === 'conn';
/* Простір, чиї картки на сторінці: запис реєстру за `connState.spaceId`. `currentSpace` — лише поки сторінка ще не
   знає свого простору (перший вхід). Не «поточний зараз»: `spacesResp` міг змінитись від дропдауна чи ⌘K без
   перечитування сторінки, і заголовок та «Зараз» чужого простору опинились би над картками цього. */
const connSpace = () => (connState.spaceId == null
  ? currentSpace(spacesResp)
  : (Array.isArray(spacesResp?.spaces) ? spacesResp.spaces : []).find((x) => x.id === connState.spaceId) ?? null);
const connView = () => ({ space: connSpace(), list: connState.list, tools: connState.tools, notes: connState.notes, failed: connState.failed, busy: connState.busy, sec: connSec, ask: connAsk, agents: agentsSt.data, agentsBusy: agentsSt.busy, runtime: agmRt.data, runtimeFailed: agmRt.failed, behaviour: agbView(),
  context: ctxSt.view().space === connState.spaceId ? ctxSt.view() : undefined,
  general: { lang: getLang(), canInstall: pwa.canInstall(), standalone: pwa.isStandalone() }, update: updateInfo, updChecking: updateChecking });

/* Перемальовка «Налаштувань», коли подія прийшла ззовні розділу (стан оновлення, подія встановлення): лише коли відкрито саме він. */
const repaintSettingsSec = (sec) => { if (connOpen() && connSec === sec) paintHome(); };

/**
 * Вхід на «Підключення» поточного простору. Без простору входів нема (шар вимкнено, привітання). `role` — вести до картки модуля
 * цієї ролі («Налаштувати…» синку → `vcs`): після першого списку на неї сяде фокус (`focusConnLanding`), а сторінка прокрутиться;
 * без ролі — як завжди (перша кнопка першої картки). Прапорець ставимо й тоді, коли сторінка вже відкрита: `enterHome` ставить
 * його лише на свіжий вхід.
 *
 * Перелік просторів на свіжозавантаженій сторінці ніхто не читає (старт питає задачу й синк, а `/api/spaces` вантажать дропдаун,
 * палітра й екран «Задачі»): `spacesResp` порожній, а простір смуга знає з `curTask.space`. Вхід, що прийшов із такого стану
 * (`glsetup` зі смуги; кнопка «Підключення» на «Задачах», що ще вантажаться; клік по «Підключення…» в дропдауні, що випередив
 * власну відповідь), мовчав — тож порожній перелік ЧИТАЄМО тут. Готовий (навіть `{off:true}` чи без поточного простору) вирішує
 * сам: зайвого запиту нема, мовчання — як було. Щойно прочитаний перелік `loadConn` вдруге не питає (`spaces: false`, як після
 * `afterSpaceChange`).
 *
 * Поки перелік летить, людина могла піти: логотип чи майстер (`connEntrySeq`), інша задача чи простір (`taskSwitchGen`), другий
 * клік (його вхід — останній, перший відступає: навігація рівно одна). Тоді виходимо мовчки — вона вже вирішила інакше. Перелік,
 * що не прочитався (реєстр не читається, сервер мовчить), — не мовчання: людина клікнула й чекає, тож кажемо причину. Якщо ж
 * `spacesResp` порожній тому, що новіший запит переліку (дропдаун чи палітра) відкинув нашу відповідь через `spacesSeq`, — це не збій,
 * а чужий запит у польоті: теж мовчимо.
 */
async function enterConnections(role = '', { pw = false } = {}) {
  const seq = ++connEntrySeq;
  const cold = spacesResp === null;
  if (cold) {
    const gen = taskSwitchGen;
    const load = loadSpaces();
    const mine = spacesSeq;
    await load;
    if (seq !== connEntrySeq || gen !== taskSwitchGen) return;
    if (spacesResp === null) { if (spacesSeq === mine) tell(t('tasksErrSpaces')); return; }
  }
  if (!currentSpace(spacesResp)) return;
  /* Звідки зайшли — запамʼятовує КОЖЕН вхід (шестерня, ⌘K, фішка, `goTo`), а не лише шестерня: її повторний клік вертає туди. Лише
     коли «Налаштування» ще не відкриті (повторний вхід походження не міняє). Зі сторінки, що не «Задачі» (майстер), шестерня вертає в задачу. */
  if (!connOpen()) settingsFrom = homeOpen ? homePage : 'task';
  connFocusRole = role;
  connPwPending = pw;                       // намір «Пароль превʼю» живе лише для цього входу: кожен інший вхід його скидає
  if (role) connFocusPending = true;
  enterHome(cold ? { page: 'conn', spaces: false } : { page: 'conn' });
}

/**
 * Куди сідає перший фокус розділу «Модулі»: картка модуля ролі `role` (постачальник, інакше перша картка ролі —
 * `roleCardId`; фокус із прокруткою до неї), інакше пунктирна картка цієї ролі (її «Додати»); без ролі — перша картка
 * (чи «Спробувати ще», чи «Додати модуль»; без прокрутки).
 */
function focusConnLanding(role) {
  const home = homeNode();
  const id = role ? roleCardId(role, connSpace()?.capabilities, connState.list) : null;
  const card = id ? home?.querySelector(`.mc[data-id="${CSS.escape(id)}"]`) : null;
  const empty = role && !card ? home?.querySelector(`.mc--empty[data-role="${CSS.escape(role)}"]`) : null;
  /* Картка й пунктирна картка самі не фокусні (a11y): фокус — на кнопці-назві картки (`.mc-open`, а в картки без кліку — на першій її кнопці),
     а в пунктирної — на її «Додати». */
  if (card) { (card.querySelector('.mc-open') ?? card.querySelector('[data-cn]:not([disabled])'))?.focus(); return; }
  if (empty) { empty.querySelector('[data-cn="cat"]')?.focus(); return; }
  (home?.querySelector('.mc-open, [data-cn="retry"], [data-cn="cat"]'))?.focus({ preventScroll: true });
}

/**
 * Список модулів поточного простору. `spaces: false` — перелік просторів щойно перечитано (`afterSpaceChange`).
 * Простору не стало (вилучили руками чи агентом) — на «Задачі»: там і лікування висячого `current`, і привітання.
 * Інший простір, ніж показаний (перемкнули фішкою чи агент), — спершу «вантажу», а не чужі картки під новою назвою.
 */
async function loadConn({ spaces = true } = {}) {
  const seq = ++connState.seq;
  if (spaces) {
    await loadSpaces();
    if (seq !== connState.seq || !connOpen()) return;
    paintBar();
  }
  const sp = currentSpace(spacesResp);
  if (!sp) { enterHome({ page: 'tasks' }); return; }
  if (sp.id !== connState.spaceId) {
    /* Панель, відкрита для іншого простору, не лишається: людина свідомо перейшла (питання не треба), а запис із неї
       пішов би в простір, якого вона вже не бачить. */
    closeCnDrawer({ focus: false });
    connState.spaceId = sp.id; connState.list = null; connState.tools = null; connState.notes = []; connState.authoring = ''; connState.failed = null; connState.busy.clear(); connAsk = null;
    paintHome();
  }
  loadAgents();
  ctxSt.load();   // «Контекст»: читається на кожен вхід і повернення у вікно — крапка в навігації й чужі зміни
  /* «Режим агента»: середовище перечитується свіжо (запуск `claude`) лише коли показано саме цей розділ: вхід із памʼятним розділом тут, перемикання на нього — у `csec`; інші виклики `loadConn` (повтор, перевірка модуля, інший простір) `claude` не запускають. */
  if (connSec === 'agent') agmRtLoad(true);
  agbLoad();   // «Хуки» і «Скіли» цього простору: читає, лише коли показано розділ «Режим агента» (перевірка всередині), і щоразу, коли змінився простір
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
    if (seq !== connState.seq || !connOpen()) return;
    connState.list = Array.isArray(r?.modules) ? r.modules : [];
    connState.tools = r?.tools && typeof r.tools === 'object' ? r.tools : null;
    connState.notes = Array.isArray(r?.notes) ? r.notes : [];
    connState.authoring = typeof r?.deai?.authoring === 'string' ? r.deai.authoring : '';
    connState.failed = null;
  } catch (e) {
    if (seq !== connState.seq || !connOpen()) return;
    connState.failed = { code: e?.code ?? null, message: String(e?.message || e) };
  }
  paintHome();
  if (connFocusPending) {
    connFocusPending = false;
    const role = connFocusRole;
    connFocusRole = '';
    /* Не з-під палітри чи діалогу: їм фокус належить. */
    if (!paletteOverlay && !askUp()) focusConnLanding(role);
  }
  if (connPwPending) {
    connPwPending = false;
    const pid = connSpace()?.capabilities?.publish;
    const pe = pid ? (connState.list || []).find((x) => x.id === pid) : null;
    if (pe && !paletteOverlay && !askUp()) openCnDrawer(pe, 'edit', null, 'password');
  }
}

/**
 * Читає AGENTS.md простору, що на сторінці (`connState.spaceId`), і малює. Без «вантажу» поверх уже прочитаного: оновлення мовчки
 * замінює дані (крапка в навігації й плашка — з тієї самої відповіді). Відповідь, що спізнилась (новіший запит, інший простір,
 * людина пішла), відкидається. Збій не кидає: `{failed:{code}}` малює розділ («Спробувати ще» чи «нема теки»).
 */
async function loadAgents() {
  const sid = connState.spaceId;
  if (!sid) return;
  const seq = ++agentsSt.seq;
  if (agentsSt.spaceId !== sid) { agentsSt.spaceId = sid; agentsSt.data = null; agentsSt.busy = false; }
  let data;
  try { data = await api(`/api/agents-md?space=${encodeURIComponent(sid)}`); }
  catch (e) { data = { failed: { code: e?.code ?? null } }; }
  if (seq !== agentsSt.seq || !connOpen() || connState.spaceId !== sid) return;
  agentsSt.data = data;
  paintHome();
}

/** Фокус розділу «AGENTS.md» після перемальовки: «Скопіювати» (стабільна, завжди активна), інакше що є. */
const focusAgents = () => (homeNode()?.querySelector('[data-th="ag"][data-v="copy"]') ?? homeNode()?.querySelector('.set-in [data-th="ag"]:not([disabled])'))
  ?.focus({ preventScroll: true });

/** Кладе текст у буфер. Виклик `writeText` — синхронно з кліку (жест). Відмова (не-https, права) — виділяємо текст, щоб скопіювати руками. */
function agentsCopy(text, doneKey, selector) {
  const sel = () => { const n = selector ? homeNode()?.querySelector(selector) : null; if (n) getSelection()?.selectAllChildren(n); };
  try {
    navigator.clipboard.writeText(text).then(() => toast(t(doneKey)), sel);
  } catch (e) { sel(); }
}

/** Створити/оновити блок: `POST /api/agents-md`. «Ваше» сервер лишає байт-у-байт; тост каже саме це. */
async function agentsWrite() {
  const sid = agentsSt.spaceId;
  if (agentsSt.busy || !sid || sid !== connState.spaceId) return;
  const created = agentsSt.data?.exists !== true;
  agentsSt.busy = true;
  paintHome();
  let data = null;
  try { data = await post('/api/agents-md', { space: sid }); } catch (e) { data = null; }
  agentsSt.seq += 1; // читання, що летіло до запису, застаріло
  agentsSt.busy = false;
  if (!connOpen() || connState.spaceId !== sid) return;
  if (data) { agentsSt.data = data; toast(t(created ? 'agCreated' : 'agUpdated')); }
  else { toast(t('agErrWrite')); loadAgents(); }
  paintHome();
  if (connSec === 'agents') focusAgents();
}

/** Дія рядка агента (план В): `POST /api/agents-md {space, agent, connect}`. Відповідь — той самий стан розділу (з `agents` і
    `hook` для острівця); тост — за відповіддю й кнопкою (`agentToastKey`: збій агента приходить як 200 з `agentError`), збій мережі —
    `frAgentFailed` і перечитування. Читання, що летіло до запису, застаріло (`seq`). */
async function agentsAgent(id, connect, button) {
  const sid = agentsSt.spaceId;
  if (agentsSt.busy || !sid || sid !== connState.spaceId || typeof id !== 'string' || !id) return;
  const name = (agentsSt.data?.agents ?? []).find((x) => x?.id === id)?.name ?? id;
  agentsSt.busy = true;
  paintHome();
  let data = null;
  try { data = await post('/api/agents-md', { space: sid, agent: id, connect }); } catch (e) { data = null; }
  agentsSt.seq += 1;
  agentsSt.busy = false;
  if (!connOpen() || connState.spaceId !== sid) return;
  if (data) { agentsSt.data = data; adoptHookState(sid, data); toast(t(agentToastKey(data, button), name)); }
  else { toast(t('frAgentFailed', name)); loadAgents(); }
  paintHome();
  if (connSec === 'agents') focusAgents();
}

/** Що в знімку середовища видно в картці: стан, причина, вхід, версія (встановлена й перевірена), попередження про версію, зайнятість і шов (решта — `idleUpdate`, шлях — перемальовки не потребує). */
const rtSig = (d) => JSON.stringify(d ? [d.state, d.reason, d.auth?.state, d.claude?.version, d.claude?.tested, d.warning, d.busy, d.seam] : null);
/**
 * Одне читання середовища (`fresh` — без кешу сервера). Відповіді впорядковує `seq`: спізніла відповідь старішого запиту не затирає свіжішу. Перемальовка — лише коли картка справді змінилась. Збій без жодного
 * знімка — картка «невідомо» з «Перевірити знову»; збій при вже наявному знімку лишає його. `ui-token` — тост уже показано, тут мовчимо, але рядок НЕ лишається на «Перевіряю…»: токен мертвий, читання не повернеться, тож без знімка
 * картка «невідомо» (і порядок відповідей тут не важить: мертвий токен — завжди кінець).
 */
async function agmRtRead(fresh) {
  const seq = ++agmRt.seq;
  let next;
  try { next = await agmClient.machineGet(fresh ? 'runtime?fresh=1' : 'runtime'); } catch (e) {
    if (!agmUiDead(e) && seq !== agmRt.seq) return;
    if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repaintSettingsSec('agent'); }
    return;
  }
  if (seq !== agmRt.seq) return;
  const changed = agmRt.failed || rtSig(next) !== rtSig(agmRt.data);
  agmRt.data = next; agmRt.failed = false;
  if (changed) repaintSettingsSec('agent');
}
async function agmRtLoad(fresh) {
  if (agmRt.failed) { agmRt.failed = false; repaintSettingsSec('agent'); }   // «Перевірити знову»: знову рядок «Перевіряю…»
  await agmRtRead(fresh);
}
/** Кнопки картки в налаштуваннях (`data-agm-act`): «Скопіювати команду» входу (той самий `frCopy`, що в панелі) і «Перевірити знову». */
async function agmRtAction(act) {
  if (act === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }
  if (act === 'rt-recheck') await agmRtLoad(true);
}

/* ---------- «Хуки» і «Скіли» простору (A5, спека A3a) ---------- */
/** Те, що малюється: вибір ТОГО Ж простору, чия сторінка відкрита (`connSpace`). Перший малюнок нового входу йде до відповіді `loadSpaces`, а `agb` ще тримає простір, відвіданий
 *  раніше: його вибір не показується під іменем іншого, а клік чи пошук тоді нічого не пишуть (див. `agbChange`, `agbSearch`). */
const agbOf = () => agb.space !== null && agb.space === connSpace()?.id;
const agbView = () => (agbOf() ? { data: agb.data, failed: agb.failed, q: agb.q } : { data: null, failed: false, q: '' });
const agbNode = (part) => (connOpen() && connSec === 'agent' ? homeNode()?.querySelector(`[data-agb="${part}"]`) : null);
/** Сегмент «Вимкнені | Усі» оживає після кожної перемальовки частини (ручки знімаються перед наступною). */
function agbAttach() {
  while (agb.segs.length) agb.segs.pop().destroy();
  const seg = agbNode('hooks')?.querySelector('[data-agb-seg="hooks"]');
  if (seg) agb.segs.push(attachSegment(seg, { onChange: (value) => agbSetHooks(value) }));
}
/** Перемалювати частини розділу (лише вони, не вся сторінка): фокус лишається на тій самій кнопці-прапорці, сегменті чи полі пошуку. */
function agbPaint(parts = ['hooks', 'skills']) {
  const a = document.activeElement;
  const skill = a?.closest?.('[data-agb-skill]')?.dataset.agbSkill ?? null;
  const seg = !!a?.closest?.('[data-agb-seg]');
  const caret = a?.id === 'agb-q' ? [a.selectionStart, a.selectionEnd] : null;
  for (const part of parts) {
    const old = agbNode(part);
    if (!old) continue;
    const box = document.createElement('div');
    box.innerHTML = part === 'hooks' ? hooksPartHTML(agbView()) : skillsPartHTML(agbView());
    old.replaceWith(box.firstElementChild);
  }
  agbAttach();
  if (skill) agbNode('skills')?.querySelector(`[data-agb-skill="${CSS.escape(skill)}"]`)?.focus({ preventScroll: true });
  else if (seg) agbNode('hooks')?.querySelector('.ds-seg__item[aria-checked="true"]')?.focus({ preventScroll: true });
  else if (caret) { const q = document.getElementById('agb-q'); q?.focus({ preventScroll: true }); try { q?.setSelectionRange(caret[0], caret[1]); } catch (e) {} }
}
/** Одне читання вибору й знайденого. Відповіді впорядковує `seq`; перемальовка лише коли побачене змінилось (`force` — після відмови запису: сегмент DS міг уже зсунутись); збій без жодної відповіді — «Не вдалося прочитати» з «Повторити». */
async function agbLoad(force = false) {
  const sid = connState.spaceId;
  if (!sid || connSec !== 'agent') return;
  if (agb.space !== sid) { Object.assign(agb, { space: sid, data: null, failed: false, q: '', busy: false, want: null }); agb.seq += 1; agb.epoch += 1; agbPaint(); }
  else if (agb.failed) { agb.failed = false; agbPaint(); }
  const seq = ++agb.seq;
  let next;
  try { next = await agmClient.machineGet(`behaviour?space=${encodeURIComponent(sid)}`); } catch (e) {
    if (agmUiDead(e) || seq !== agb.seq) return;
    if (agb.data === null && !agb.failed) { agb.failed = true; agbPaint(); }
    return;
  }
  if (seq !== agb.seq || agb.space !== sid) return;
  const before = behaviourSig(agbView());
  agb.data = next; agb.failed = false;
  if (force || behaviourSig(agbView()) !== before) agbPaint();
}
/** Клік по сегменту чи прапорцю: бажана зміна запам'ятовується ОДРАЗУ й іде на сервер ЛИШЕ тим полем, яке клікнули (сервер не чіпає те, чого запис не називає: клік
 *  по скілу у вкладці, що давно читала «Усі», не вмикає хуки, які вже вимкнуто в іншому вікні); екран показує те, що знає сервер, тож відмовлений перемикач не
 *  перекидається. Поки попередній запис летить, новіша зміна чекає в одному місці разом із попередньою й іде, щойно прийде відповідь («останній виграє»). */
function agbChange(patch) {
  if (!agb.space || !agb.data || !agbOf()) return;
  agb.want = { ...agb.want, ...patch };
  agbFlush();
}
async function agbFlush() {
  const sid = agb.space, epoch = agb.epoch;
  if (agb.busy || !sid || !agb.want) return;
  agb.busy = true;
  const sent = agb.want;
  let r = null, code = null;
  try { r = await agmClient.machinePost('behaviour', { space: sid, ...sent }); } catch (e) { if (agmUiDead(e)) { if (epoch === agb.epoch) { agb.busy = false; agb.want = null; agbPaint(); } return; } code = e?.code; }
  if (epoch !== agb.epoch) return;                       // простір змінили: відповідь старого запису не знімає `busy` нового й не шле його бажаного стану (два POST не накладаються)
  agb.busy = false;
  const before = behaviourSig(agbView());
  if (r) agb.data = { ...agb.data, hooks: r.hooks, skills: r.skills };      // підтверджене сервером приймається ОДРАЗУ: наступний запис може відмовити, а екран має лишитись на цьому
  if (r && agb.want !== sent) { agbFlush(); return; }
  agb.want = null;                                       // (відмова: новіша зміна тут теж скинута, бо збудована на відмовленому стані; тост і перечитування покажуть правду. Скіл, що зник з машини, відмовить клік по скілах, поки перечитування не виправить список)
  if (r) { if (behaviourSig(agbView()) !== before) agbPaint(); }
  else { if (code !== 'not-found') toast(errorText(code)); agbPaint(); }       // відмова: одразу назад до того, що знає сервер (читання теж може не вдатися)
  agbLoad(!r);
}
const agbSetHooks = (value) => { if (agb.data && (agb.want?.hooks ?? agb.data.hooks) !== value) agbChange({ hooks: value }); };
/** Пошук міняє лише список (поле лишається тим самим вузлом); під час складання тексту (IME) чекаємо кінця. */
function agbSearch(value, composing) {
  if (composing || !agbOf()) return;
  agb.q = value;
  const box = homeNode()?.querySelector('#agb-skills');
  if (box && agb.data) box.innerHTML = skillListHTML(agbView());
  const live = homeNode()?.querySelector('#agb-live');       // результат пошуку озвучує стала область поза списком (розмітка, що приходить зі своєю роллю, мовчить)
  if (live) live.textContent = agb.data && agb.q.trim() && !box?.querySelector('[data-agb-skill]') ? t('filterNone') : '';
}
function agbAction(v, b) {
  if (v === 'retry') agbLoad();
  else if (v === 'skill' && agb.data) agbChange({ skills: toggleSkill(agb.want?.skills ?? agb.data.skills, b?.dataset.agbSkill) });
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`; `b` — сама кнопка: рядок агента несе `data-agent`, `data-connect`, `data-button`). */
function agentsAction(v, b) {
  const a = agentsSt.data;
  if (v === 'copy' && a?.exists) agentsCopy(a.text ?? '', 'agCopied', '.agm-body');
  else if (v === 'copypath' && a?.path) agentsCopy(a.path, 'agPathCopied', '.agm-bar span');
  else if (v === 'update' || v === 'create') agentsWrite();
  else if (v === 'retry') { agentsSt.data = null; paintHome(); loadAgents(); }
  else if (v === 'runcopy') agentsCopy(runCommand(a?.path), 'frCmdCopied', '#fr-run-cmd');
  else if (v === 'agent') agentsAgent(b?.dataset.agent, b?.dataset.connect === '1', b?.dataset.button);
  else if (v === 'othercopy') { const cfg = otherAgentConfig(a?.paths?.mcp, a?.space); if (cfg) agentsCopy(cfg, 'frAgentOtherCopied', null); }
}

/* Розділ «Простір»: запис `space-update` іде ЧЕРГОЮ — назва й колір летять двома запитами, а сервер пише обидва поля разом;
   тіло кожного береться вже ПІСЛЯ попереднього запису (з оновленого `spaceNow()`), щоб пізніший запит не повернув старе. */
let spaceSaveChain = Promise.resolve();
function spaceSave(id, patch) {
  spaceSaveChain = spaceSaveChain.then(async () => {
    const cur = (Array.isArray(spacesResp?.spaces) ? spacesResp.spaces : []).find((x) => x.id === id) ?? spaceNow();
    if (!cur || cur.id !== id) return;
    const name = patch.name ?? cur.name;
    const color = patch.color ?? spaceColorToken(cur.color);
    if (name === cur.name && color === spaceColorToken(cur.color)) { if (homeOpen) paintHome(); return; }
    try { applySpaceMeta(id, await postForm('/api/space-update', { id, name, color })); }
    catch (e) { toast(t(spaceErrKey(e.code))); if (homeOpen) paintHome(); }
  });
  return spaceSaveChain;
}
/** Плитка кольору: позначка й tabindex міняються одразу (стрілки рахують від них), запис — чергою. */
function pickSpaceColor(color) {
  const sp = connSpace();
  if (!sp || spaceReadOnly(sp) || !homeNode()) return;
  const group = homeNode().querySelector('.sw-grid');
  if (!group) return;
  const to = spaceColorToken(color);
  for (const b of group.querySelectorAll('.sw')) { b.setAttribute('aria-checked', String(b.dataset.val === to)); b.tabIndex = b.dataset.val === to ? 0 : -1; }
  spaceSave(sp.id, { color: to });
}
/** Назва з поля: Enter/втрата фокуса. Порожня — не зберігаємо, повертаємо збережену й кажемо. */
function commitSpaceName(input) {
  const sp = connSpace();
  if (!sp || spaceReadOnly(sp)) return;
  const name = input.value.trim();
  if (!name) { toast(t('spaceErrName')); input.value = sp.name; return; }
  if (name !== sp.name) spaceSave(sp.id, { name });
}

/**
 * Клік по кнопці картки чи помилки сторінки (`data-cn`). Дія над модулем, що вже в польоті, — ігнор.
 *
 * Відкрита панель стоїть на заваді двом діям: ІНША панель (`enable`/`configure`) не мовчки з'їдає першу, а «Вимкнути»
 * модуля, чия панель відкрита, не лишає панель, що потім «зберегла» б налаштування вимкненого модуля. В обох випадках
 * панель спершу закривається — з тим самим питанням «Відкинути зміни?», коли форма брудна (`dismissCnDrawer`); під час
 * запиту панелі дія ігнорується. «Перевірити» панелі не заважає (перевіряється збережене, форма не чіпається), а
 * «Вимкнути» ІНШОГО модуля — теж (його панелі нема). Після питання світ міг змінитись (простір, список, зайнятість) —
 * картка перечитується зі свіжого списку, і дія йде далі лише в тому ж просторі.
 */
async function connAction(act, id, role, via = '') {
  if (act === 'retry') { loadConn(); return; }
  /* «Додати модуль» / «Додати» ролі: каталог (`role` — підсвітити роль, з чиєї пунктирної картки відкрито). */
  if (act === 'cat') { connCatalog(role); return; }
  /* Інструмент простору («В Figma», `tool:…`) — не модуль: свої дії, без шухляди й довіри. */
  if (id?.startsWith('tool:')) { connToolAction(act, id); return; }
  let e = (connState.list || []).find((x) => x.id === id);
  if (!e || connState.busy.has(id)) return;
  if (act === 'menu') { toggleConnMenu(id); return; }
  /* Клік по картці: потрібна довіра → діалог довіри; увімкнений → шухляда; решта — дія самої картки (`modules-grid.js`). */
  if (act === 'card') { act = cardModel(e).click; if (!act) return; }
  if (act === 'askno') { cancelConnAsk(); return; }
  if (act === 'askyes') { if (connAsk?.id === id) connDisable(e); return; }
  if (act === 'check') { connCheck(e); return; }
  if (act === 'untrust') { connUntrust(e); return; }
  if (cnDrawer && (act !== 'disable' || cnDrawer.id === id)) {
    const spaceId = connState.spaceId;
    if (!(await dismissCnDrawer())) return;
    if (!connOpen() || connState.spaceId !== spaceId) return;
    e = (connState.list || []).find((x) => x.id === id);
    if (!e || connState.busy.has(id)) return;
  }
  if (act === 'enable') openCnDrawer(e, 'enable', via === 'catalog' ? { role } : null);
  else if (act === 'configure') openCnDrawer(e, 'edit');
  else if (act === 'disable') askConnDisable(e);
  else if (act === 'pw') openCnDrawer(e, 'edit', null, 'password');
  else if (act === 'trust' || act === 'trustinfo') connTrust(e, act);
}

/**
 * Каталог «Додати модуль» (етап Е, `catalog-model.js` / `catalog-view.js`): діалог `askForm` у двох сторінках. Сторінка 1 — вимкнені вбудовані
 * модулі за ролями («Підключити» або «Замінити {поточний}»), роль із пунктирної картки (`role`) підсвічена; пункт «Свій модуль» → сторінка 2
 * в тому самому діалозі («‹» назад): кроки, поле «Що має робити модуль», живий запит агенту й «Скопіювати запит».
 * Вибір модуля закриває діалог і відкриває наявну шухляду в режимі «Підключити» (`connAction('enable', …, 'catalog')`): «Замінити» вдруге
 * не питає — назва кнопки й є згода (`cnConfirmReplace` лише звіряє тримачів ролі зі свіжим списком).
 * Фокус: на першу кнопку (підсвіченої групи); Esc закриває на обох сторінках; фокус вертається на того, хто відкрив — «Додати модуль»
 * в голові чи «Додати» пунктирної картки (`askForm` запамʼятовує відкривача; `focusBack` — запасний, коли смугу перемалювали).
 */
async function connCatalog(role = '') {
  if (!connOpen() || connState.list == null) return;
  const spaceId = connState.spaceId;
  const sp = connSpace();
  const groups = catalogGroups(connState.list, modName);
  let picked = null;
  let what = '';
  const promptNow = () => ownPrompt({ space: sp?.name ?? '', folder: sp?.path ?? '', authoring: connState.authoring, what, lang: getLang() });
  await askForm(() => catFormHTML(catListHTML(groups, role), 'list'), {
    onMount(form) {
      const x = form.querySelector('[data-a="cancel"]');       // хрестик шапки: єдиний «Скасувати», до якого `askForm` чіпляє закриття
      const page = (kind) => {
        form.dataset.page = kind;
        form.querySelector('.cat-pg').innerHTML = kind === 'own' ? catOwnHTML(promptNow(), what) : catListHTML(groups, role);
        form.querySelector('[data-cat-back]').hidden = kind !== 'own';
        form.querySelector('#cat-h').textContent = t(kind === 'own' ? 'catOwn' : 'catTitle');
      };
      form.querySelector('.cat--hl')?.scrollIntoView({ block: 'nearest' });
      form.addEventListener('click', async (ev) => {
        const b = ev.target.closest('button');
        if (!b || !form.contains(b) || b === x) return;
        if (b.dataset.catPick !== undefined) { picked = b.dataset.catPick; form.requestSubmit(); return; }
        if (b.hasAttribute('data-cat-own')) { page('own'); form.querySelector('#own-what')?.focus(); return; }
        if (b.hasAttribute('data-cat-back')) { page('list'); form.querySelector('[data-cat-own]')?.focus(); return; }
        if (b.dataset.a === 'cancel') { x?.click(); return; }  // «Закрити» другої сторінки — як хрестик
        if (b.hasAttribute('data-cat-copy')) {
          const pre = form.querySelector('#own-prompt');
          try {
            await navigator.clipboard.writeText(pre.textContent);
            toast(t('ownCopied'));
          } catch (err) {
            getSelection()?.selectAllChildren(pre);              // буфер недоступний (не-https, відмовлені права) — виділяємо запит, щоб скопіювати руками
          }
        }
      });
      form.addEventListener('input', (ev) => {
        if (ev.target.id !== 'own-what') return;
        what = ev.target.value;
        form.querySelector('#own-prompt').textContent = promptNow();
      });
    },
    focusBack: () => (role ? homeNode()?.querySelector(`[data-cn="cat"][data-role="${CSS.escape(role)}"]`) : null)
      ?? homeNode()?.querySelector('.th-head [data-cn="cat"]'),
  });
  if (picked === null || !connOpen() || connState.spaceId !== spaceId) return;
  const e = (connState.list || []).find((x) => x.id === picked);
  if (!e) return;
  await connAction('enable', picked, role, 'catalog');
  /* Модуль без налаштувань нічого не питає: вмикається одразу (той самий тост «Підключено: …»). */
  if (cnDrawer?.id === picked && cnDrawer.mode === 'enable' && cnDrawer.fields.length === 0) cnSubmit();
}

/** «⋯» картки модуля: меню `.cv-ctx` (`#th-menu`) під кнопкою; повторний клік закриває. Позиція й клавіші — як у меню картки задачі. */
function toggleConnMenu(id) {
  const m = document.getElementById('th-menu');
  if (m && m.dataset.for === id) { closeTaskMenu(); return; }
  closeTaskMenu(false);
  const home = homeNode();
  const card = id.startsWith('tool:') ? toolCards(connState.tools).find((c) => c.id === id) : null;
  const e = card ?? (connState.list || []).find((x) => x.id === id);
  const btn = home?.querySelector(`.mc-more[data-id="${CSS.escape(id)}"]`);
  if (!home || !e || !btn) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = (card ? toolMenuHTML(card) : connMenuHTML(e)).trim();
  const menu = tpl.content.firstChild;
  menu.style.position = 'fixed';
  home.appendChild(menu);
  const r = btn.getBoundingClientRect();
  positionCtxMenu(menu, { x: r.right - menu.offsetWidth, y: r.bottom + 4 });
  btn.setAttribute('aria-expanded', 'true');
  menu.dataset.for = id;
  menu.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
}

/** Дії картки інструмента простору: «⋯» · «Вимкнути» (питання в картці) · «Скасувати»/«Вимкнути» питання · «Увімкнути». */
function connToolAction(act, id) {
  const card = toolCards(connState.tools).find((c) => c.id === id);
  if (!card || connState.busy.has(id)) return;
  if (act === 'menu') { toggleConnMenu(id); return; }
  if (act === 'askno') { cancelConnAsk(); return; }
  if (act === 'toolask') {
    connAsk = { id };
    paintHome();
    homeNode()?.querySelector(`.mc--ask[data-id="${CSS.escape(id)}"] .cfm-no`)?.focus({ preventScroll: true });
  } else if (act === 'askyes') { if (connAsk?.id === id) connToolSet(card.tool, false); }
  else if (act === 'toolon') connToolSet(card.tool, true);
}

/**
 * Вимикач інструмента простору (`POST /api/space-tool`). Простір — `connState.spaceId` (той самий, що малює сторінку). Відповідь —
 * новий стан `tools`: ним оновлюємо картку й просторові рядки (`applySpaceTools`), тож смуга й ⌘K бачать його одразу, без
 * `render()` — макет не перезавантажується.
 */
async function connToolSet(tool, on) {
  const spaceId = connState.spaceId;
  const id = `tool:${tool}`;
  connAsk = null;
  connState.busy.set(id, 'tool'); paintHome();
  let saved = null;
  try { saved = await postForm('/api/space-tool', { space: spaceId, tool, on }); }
  catch (err) { const r = refusalView(err); tell([t(r.key), r.detail].filter(Boolean).join('\n\n')); }
  finally { connState.busy.delete(id); }
  if (saved?.tools && connState.spaceId === spaceId) {
    connState.tools = saved.tools;
    applySpaceTools(spaceId, saved.tools);
  }
  paintHome();
  if (connOpen() && connState.spaceId === spaceId) refocusCard(id, 'menu');
}

/** «Вимкнути» з меню: питання в самій картці (`.mc--ask`); фокус — на «Скасувати», Enter навмання нічого не вимкне. */
function askConnDisable(e) {
  connAsk = { id: e.id };
  paintHome();
  homeNode()?.querySelector(`.mc--ask[data-id="${CSS.escape(e.id)}"] .cfm-no`)?.focus({ preventScroll: true });
}
/** Питання знято (кнопка, Esc, клік повз). `refocus` — фокус на «⋯» цієї картки (клік повз віддає його тому, куди клікнули). */
function cancelConnAsk(refocus = true) {
  const id = connAsk?.id;
  if (!id) return;
  connAsk = null;
  paintHome();
  if (refocus) refocusMore(id);
}
/** «Забрати довіру» з меню картки: те саме питання й запит, що з панелі чи діалогу довіри; фокус — на картку. */
async function connUntrust(e) {
  const spaceId = connState.spaceId;
  await untrustFlow(e, spaceId);
  if (connOpen() && connState.spaceId === spaceId) refocusCard(e.id, 'card');
}

/** «Перевірити» на картці: вердикт міняє лише `status` модуля — перечитуємо сторінку. */
async function connCheck(e) {
  const spaceId = connState.spaceId;
  connState.busy.set(e.id, 'check'); paintHome();
  try { await checkPost('/api/module-check', { space: connState.spaceId, id: e.id }, e); }
  catch (err) { const r = refusalView(err); tell([t(r.key), r.detail].filter(Boolean).join('\n\n')); }
  finally { connState.busy.delete(e.id); }
  await loadConn();
  if (connOpen() && connState.spaceId === spaceId) refocusCard(e.id, 'check');
}

/**
 * «Вимкнути» після відповіді «Вимкнути» на питанні в картці (`askConnDisable`, `.mc--ask`); далі — як після будь-якої зміни
 * модулів. Простір — `connState.spaceId`, той самий, що малює сторінку: перехід сторінки в інший простір (`loadConn`) знімає
 * питання (`connAsk = null`), тож «Так» чужого простору не пише ніколи.
 */
async function connDisable(e) {
  const spaceId = connState.spaceId;
  connAsk = null;
  connState.busy.set(e.id, 'disable'); paintHome();
  try { await postForm('/api/module-disable', { space: spaceId, id: e.id }); }
  catch (err) {
    connState.busy.delete(e.id); paintHome();
    const r = refusalView(err); tell([t(r.key), r.detail].filter(Boolean).join('\n\n'));
    return;
  }
  /* Зайнятість знімаємо ПІСЛЯ перечитування: застаріла картка (з кнопкою «Вимкнути» вимкненого вже модуля) не
     клікається, поки свіжий список летить. */
  try { await afterModulesChange(); }
  finally {
    connState.busy.delete(e.id); paintHome();
    if (connOpen() && connState.spaceId === spaceId) refocusCard(e.id, 'disable');
  }
}

/**
 * Фокус на кнопку картки після перемальовки списку. Натиснута кнопка під час запиту вимикається (зайнятість) і
 * перемальовка її замінює — фокус пропадає на `body`, і клавіатура лишається «в нікуди». Повертаємо ЛИШЕ коли
 * він справді втрачений (не крадемо в того, хто вже клікнув деінде) і над сторінкою нема палітри чи діалогу.
 * Спершу та сама дія; її може вже не бути («Вимкнути» → лишилась «Підключити») — тоді будь-яка кнопка тієї ж картки.
 */
function refocusCard(id, act) {
  const a = document.activeElement;
  if ((a && a !== document.body && a.isConnected) || paletteOverlay || askUp()) return;
  const home = homeNode();
  const sel = CSS.escape(id);
  (home?.querySelector(`[data-cn="${act}"][data-id="${sel}"]:not([disabled])`)
    ?? home?.querySelector(`[data-cn][data-id="${sel}"]:not([disabled])`))?.focus({ preventScroll: true });
}

/**
 * Модулі змінились (вмикання, налаштування, вимкнення). Постачальник ролі й його налаштування — частина простору:
 * смуга (кнопки публікації) мусить побачити нові `capabilities`, а рамка (адаптер коментарів вбудовується в сторінку
 * при віддачі) й інспектор (токени) — новий документ. ПРОСТІР при цьому не змінився, тож це ЛЕГКИЙ шлях, а не
 * `afterSpaceChange`: той скидає пер-просторове (обрана ітерація, фільтри «Задач», плашки публікації), і людина, що
 * вимкнула модуль і повернулась до задачі, бачила б іншу ітерацію. Тут: простори перечитати → `render()` під оверлеєм
 * (той самий простір — нічого не скидає; свіжі `capabilities` → смуга; `keepFrame`: схована рамка не перезавантажується
 * вдруге) → список модулів. Рамку оновить сам `render()` при виході з оверлею (`leaveHome`): він присвоює `frame.src`
 * обраної сторінки — РІВНО один раз і саме тієї задачі, що відкрита. Якщо `render()` вже сам запустив `loadConn`
 * (задачі нема → `showNoTask` → `enterHome`), другого запиту не робимо.
 */
async function afterModulesChange() {
  /* ПЕРШИМ: коментатор «Огляду» тримає свій шар за ключем «ітерація | канал», а ключ не знає, що постачальник коментарів чи
     його адреса щойно змінились. Без цього рядка `render()` нижче (він у режимі «Огляд» кличе `ovc.enter()`) лишив би живий
     шар на старому сервісі, і нові піни йшли б туди до перезавантаження сторінки (фінальне ревʼю 0.5.0). Раніше за
     `loadSpaces`: інвалідація нічого не читає, а старий шар тим часом не повинен опитувати сервіс, якого вже нема. */
  ovc.invalidate();
  flc?.invalidate();   // той самий ключ «ітерація | канал» і в коментатора «Флоу» (якщо його вже піднімали)
  await loadSpaces();
  const seq = connState.seq;
  /* `keepFrame` — лише поки оверлей відкритий (`homeOpen`): рамка тоді схована, а при виході `leaveHome` → `render()` її
     однаково перезавантажить. Якщо людина встигла піти з оверлея, поки запис летів, ЖОДЕН подальший `leaveHome` уже не
     настане, а попередній `render()` взяв ще СТАРІ `capabilities` — рамку мусимо оновити тут. Саме `homeOpen`, а не
     `connOpen()`: з оверлея, відкритого на «Задачах», вихід теж іде через `leaveHome`, тож зайве друге перезавантаження
     було б марним. */
  await render({ keepFrame: homeOpen });
  /* Синк із git — ПІСЛЯ `render()`, не відразу за `loadSpaces()`: `spaceNow()` бере `curTask?.space`, який оновлює саме
     `render()`, тож раніше він читав би старі `capabilities` (щойно підключений модуль `git-sync` лишався б «без синку»,
     вимкнений — із застарілою зоною). Роль зникла — `refreshGitlab` скидає `glCache`. */
  await refreshGitlab();
  paintBar();
  await loadModExt();
  if (connOpen() && connState.seq === seq) await loadConn({ spaces: false });
}

/* ── довіра своєму модулю (етап 3c) ──────────────────────────────────────────────────────────────────────
   Діалог — `askForm` з розміткою `trust-view.js`; ним користуються картки «Підключень» (`connTrust`) і крок 2 майстра
   (`deps.openTrust`). Межа «довіряє лише людина» — системне вікно ОС, яке сервер показує ПІСЛЯ «Довіряю» і чекає до
   120 с, тож запит іде через `trustPost` зі своєю стелею, а не через `formApi` (20 с). */

/** `POST /api/module-trust` зі стелею `TRUST_POST_TIMEOUT_MS`: обрив — `code: 'timeout'`, як у `formApi`. */
function trustPost(body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TRUST_POST_TIMEOUT_MS);
  return api('/api/module-trust', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal,
  })
    .catch((e) => { throw e?.name === 'AbortError' ? Object.assign(new Error('timeout'), { code: 'timeout' }) : e; })
    .finally(() => clearTimeout(timer));
}

/**
 * Діалог довіри модулю `entry` простору `spaceId` (зафіксованого ВИКЛИКАЧЕМ до відкриття: агент, що перемкнув активний
 * простір, діалог не збиває). `true` — довіру видано (модулі вже перечитано, `afterModulesChange`).
 *   — «Довіряю» → рядок «Підтвердіть у системному вікні…» → `POST /api/module-trust {space, id, hash, lang}`;
 *   — `module-changed` (тека змінилась, поки діалог був відкритий) → діалог закривається й відкривається знову зі
 *     свіжими даними та рядком угорі; але лише коли діалог ще був НАШ: перебитий чужим `overlay()` посеред запиту
 *     (`interrupted`) знову не відкривається — він скасував би чужий оверлей (`tell`, який людина читала), тож лише
 *     перечитування модулів і `false`;
 *   — інша відмова (`trust-declined`, `trust-no-confirm`, `trust-busy`, `role-taken`…) → текст у діалозі, він лишається;
 *   — «Забрати довіру» → діалог закривається (питання поверх нього перебило б його), далі `untrustFlow`;
 *   — `state: trusted` (картка застаріла: довіру видали, поки йшло перечитування) → діалогу нема: лише `afterModulesChange`
 *     і `true`, системне вікно вдруге не питаємо;
 *   — `flight` — запит довіри в польоті: його результат дочікується й тоді, коли `askForm` вже віддав `null` (діалог
 *     перебито), бо сервер довіру міг видати; відмова перебитого діалогу тиха (`false`).
 * Усі `true` — модулі вже перечитано; усі `false` — довіри не видано (скасовано, відмова, відкликання виконано всередині).
 */
async function openTrust(entry, spaceId) {
  let reopened = false;
  for (;;) {
    let d;
    try {
      d = (await formApi(`/api/module-trust?space=${encodeURIComponent(spaceId)}&id=${encodeURIComponent(entry.id)}`))?.trust;
    } catch (err) {
      const r = refusalView(err); tell([t(r.key), r.detail].filter(Boolean).join('\n\n'));
      return false;
    }
    if (!d) return false;
    /* Картка застаріла: тека вже довірена (довіру видали, поки йшло перечитування модулів). Системне вікно вдруге
       питати нема сенсу — лише оновлюємо список. */
    if (d.state === 'trusted') { await afterModulesChange(); return true; }
    let again = false;
    let untrust = false;
    let granted = false;
    /* Запит довіри в польоті. `overlay()` може скасувати діалог посеред запиту (`askForm` тоді віддає `null`), а сервер
       довіру вже видав — тож результат запиту дочікуємо окремо, а не покладаємося на те, що `askForm` дочекався його. */
    let flight = null;
    /* `landed` — запит у польоті завершився (діалог дочекався `onSubmit`). Якщо `askForm` повернувся, а запит ще летить —
       діалог перебито ззовні (`interrupted` нижче): «Скасувати» під час запиту заблоковано `aria-busy`, а інакше `askForm`
       дочекається `onSubmit`. */
    let landed = false;
    await askForm(() => trustDialogHTML({ ...d, reopened }), {
      onMount: (form) => {
        /* «Забрати довіру» сама діалогу не відповідає: позначка + «Скасувати». Під час запиту (`aria-busy`) — нічого:
           «Скасувати» тоді не закриває, а позначка лишилась би й спрацювала б після успішної довіри. */
        form.querySelector('[data-tr="untrust"]')?.addEventListener('click', () => {
          if (form.getAttribute('aria-busy') === 'true') return;
          untrust = true;
          form.querySelector('[data-a="cancel"]')?.click();
        });
      },
      onSubmit: async (_vals, ctl) => {
        /* Нова відправка в тому самому діалозі (після відмови системного вікна) — новий політ: `landed` скидаємо. */
        landed = false;
        flight = (async () => {
          const wait = ctl.form.querySelector('[data-tr-wait]');
          if (wait) wait.hidden = false;
          try {
            await trustPost({ space: spaceId, id: d.id, hash: d.hash, lang: getLang() });
            granted = true;
            return undefined;
          } catch (err) {
            if (err?.code === 'module-changed') { again = true; return undefined; }
            const r = refusalView(err);
            /* Власні тексти відмов системного вікна вичерпні: технічна деталь сервера (англійською) в українському
               діалозі зайва. */
            if (['trust-declined', 'trust-no-confirm', 'trust-busy', 'trust-needs-ui', 'trust-unreadable'].includes(err?.code)) return t(r.key);
            /* Мережевий збій чи відповідь без впізнаваного коду: «Не вдалося зберегти» тут недоречне — нічого не зберігається. */
            if (r.key === 'cnRefGeneric') return t('errFailed', r.detail);
            return [t(r.key), r.detail].filter(Boolean).join(' — ');
          } finally {
            if (wait) wait.hidden = true;
            landed = true;
          }
        })();
        return flight;
      },
      /* Кнопка дії картки (`.mc-foot`: «Довірити»/«Чому не можна…»), інакше будь-який гачок цього модуля (сама картка). */
      focusBack: () => homeNode()?.querySelector(`.mc[data-id="${CSS.escape(entry.id)}"] .mc-foot [data-cn]:not([disabled])`)
        ?? homeNode()?.querySelector(`[data-cn][data-id="${CSS.escape(entry.id)}"]:not([disabled])`) ?? null,
    });
    const interrupted = flight !== null && !landed;
    if (flight) await flight;
    if (untrust) { await untrustFlow(entry, spaceId); return false; }
    /* Діалог перебито чужим оверлеєм: відкривати знову не можна (скасує чужий оверлей) — лише свіжий список модулів. */
    if (again && interrupted) { await afterModulesChange(); return false; }
    if (again) { reopened = true; continue; }
    if (!granted) return false;
    toast(t('cnToastTrusted', modName(entry)));
    await afterModulesChange();
    return true;
  }
}

/**
 * «Забрати довіру»: питання (небезпечна дія; для ввімкненого — які ролі перестануть працювати), далі
 * `POST /api/module-untrust` у простір `spaceId`, зафіксований ДО питання (як `connDisable`). `space.json` не змінюється.
 */
async function untrustFlow(entry, spaceId) {
  const name = modName(entry);
  const roles = (entry.roles || []).map(roleTitle).join(', ');
  const lines = [t('cnUntrustAsk', name), ...(entry.enabled === true && roles ? [t('cnUntrustRole', roles)] : []), t('cnUntrustKeeps')];
  if (!(await askYesNo(lines.join('\n\n'), { yes: t('cnUntrust'), danger: true }))) return false;
  try { await postForm('/api/module-untrust', { space: spaceId, id: entry.id }); }
  catch (err) { const r = refusalView(err); tell([t(r.key), r.detail].filter(Boolean).join('\n\n')); return false; }
  toast(t('cnToastUntrusted', name));
  await afterModulesChange();
  return true;
}

/** «Довіритись…» / «Чому не можна…» на картці: діалог для простору сторінки (знімок до відкриття), потім фокус на картку. */
async function connTrust(e, act = 'trust') {
  const spaceId = connState.spaceId;
  await openTrust(e, spaceId);
  if (connOpen() && connState.spaceId === spaceId) refocusCard(e.id, act);
}

/* ── бічна панель «Підключення» (`#cn-drawer`) ───────────────────────────────────────────────────────────
   Окремий вузол поза `#tasks-home`: перемальовка сторінки (перечитування списку, «Перевіряю…» на картці) не
   сміє стирати введене в полях. Поки панель відкрита, значення полів живуть у DOM; `cnDrawer.form` — знімок для
   перемальовки самої панелі (зайнятість, результат, мова). ⛔ Секрет у знімку не тримаємо й у розмітку не пишемо:
   після будь-якої відповіді сервера поля паролів порожні. Стан `cnDrawer` оголошено вгорі файла (Task 6).
   `cnDrawer.busy` — ВИД зайнятості, а не прапорець: `'save'` (запис у `cnSubmit`) чи `'check'` (`cnDrawerCheck`);
   розмітка підписує за ним кнопки («Зберігаю й перевіряю…» лише для `'save'`, «Перевіряю…» лише для `'check'`). */

function cnDrawerNode() {
  let el = document.getElementById('cn-drawer');
  if (el) return el;
  el = document.createElement('aside');
  el.id = 'cn-drawer';
  el.className = 'cn-drawer';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'cn-dr-title');
  document.body.appendChild(el);
  wireCnDrawer(el);
  return el;
}

/** Поточні значення панелі з DOM: `{values, secrets, erase}` (мапи — `Object.fromEntries`: ключ `__proto__` — поле). */
function readCnForm(el) {
  const values = [];
  const secrets = [];
  for (const n of el.querySelectorAll('[data-cn-field]')) {
    const k = n.dataset.cnField;
    if (n.dataset.type === 'secret') secrets.push([k, n.value]);
    else if (n.dataset.type === 'bool') values.push([k, n.checked]);
    else values.push([k, n.value]);
  }
  const erase = [...el.querySelectorAll('[data-cn-dr="erase"][aria-pressed="true"]')].map((b) => b.dataset.key);
  return { values: Object.fromEntries(values), secrets: Object.fromEntries(secrets), erase };
}

/** Селектор контрола панелі, що тримає фокус: поле (`data-cn-field`) чи кнопка (`data-cn-dr`, для «Стерти» ще й ключ
 *  секрету). `null` — фокус поза панеллю чи на чомусь без гачка. */
function cnFocusKey(el, a) {
  if (!a || !el.contains(a)) return null;
  if (a.dataset.cnField != null) return `[data-cn-field="${CSS.escape(a.dataset.cnField)}"]`;
  if (a.dataset.cnDr) {
    return `[data-cn-dr="${a.dataset.cnDr}"]${a.dataset.key != null ? `[data-key="${CSS.escape(a.dataset.key)}"]` : ''}`;
  }
  return null;
}

/**
 * Перемалювати панель. `innerHTML` будує вузли заново — фокус, що стояв на старому контролі, падає на `body`, тож ключ
 * контрола, який його тримав, береться ДО перемальовки і вертається ПІСЛЯ: зайнятість («Зберігаю й перевіряю…»),
 * результат (невдала перевірка, відмова), мова. Контрол вимкнено чи його нема — перший доступний контрол тіла й футера
 * (поля, потім кнопки). Поки запит летить, УСЕ вимкнено, крім хрестика: фокус стає на нього, а бажаний контрол
 * лишається в `cnDrawer.focusWant` — наступна перемальовка (відповідь) вертає фокус туди, де людина була, а не лишає
 * на хрестику. Фокус поза панеллю (палітра мови, діалог питання) не чіпаємо.
 */
function paintCnDrawer() {
  const el = cnDrawerNode();
  if (!cnDrawer) { el.hidden = true; el.innerHTML = ''; return; }
  const sp = currentSpace(spacesResp);
  const live = cnFocusKey(el, document.activeElement);
  const want = cnDrawer.focusWant ?? live;
  el.innerHTML = drawerHTML({ ...cnDrawer, spaceName: sp && sp.id === cnDrawer.spaceId ? sp.name : cnDrawer.spaceId });
  el.hidden = false;
  syncCnDrawer();
  if (!want) return;
  const usable = (n) => n && !n.disabled;
  const back = el.querySelector(want);
  if (usable(back)) { cnDrawer.focusWant = null; back.focus({ preventScroll: true }); return; }
  const first = [...el.querySelectorAll('.cn-dr-body [data-cn-field], .cn-dr-foot button:not([data-cn-dr="untrust"])')].find(usable);
  if (first) { cnDrawer.focusWant = null; first.focus({ preventScroll: true }); return; }
  cnDrawer.focusWant = want;
  el.querySelector('[data-cn-dr="close"]')?.focus({ preventScroll: true });
}

/** Кнопки за станом форми: «Зберегти» вимкнена без змін (у правці), «Перевірити» — зі змінами (перевіряє збережене). */
function syncCnDrawer() {
  if (!cnDrawer) return;
  const el = cnDrawerNode();
  const dirty = isDirty(formPatch(cnDrawer.fields, cnDrawer.init, readCnForm(el)));
  const submit = el.querySelector('[data-cn-dr="submit"]');
  if (submit) submit.disabled = !!cnDrawer.busy || (cnDrawer.mode === 'edit' && !dirty);
  const check = el.querySelector('[data-cn-dr="check"]');
  if (check) { check.disabled = !!cnDrawer.busy || dirty; check.title = dirty ? t('cnCheckSavedFirst') : ''; }
}

function openCnDrawer(e, mode, fromCatalog = null, focusKey = '') {
  const fields = formFields(e);
  const init = initialForm(fields);
  /* З каталогу: кнопка там уже сказала «Замінити {тримач}» — це й є згода (`catalogHolders`: кого вона називала); закриття шухляди
     вертає фокус на «Додати» (картки ще нема). */
  cnDrawer = { id: e.id, entry: e, mode, fields, init, form: init, busy: false, result: null, errors: {},
    spaceId: connState.spaceId, opener: fromCatalog ? { act: 'cat', id: e.id, role: fromCatalog.role || '' } : { act: mode === 'enable' ? 'enable' : 'configure', id: e.id },
    ...(fromCatalog ? { catalogHolders: roleHolders(e, connState.list) } : {}) };
  paintCnDrawer();
  const el = cnDrawerNode();
  /* `focusKey` (0.33.0, «Пароль превʼю»): шухляда відкривається одразу на потрібному полі. */
  const want = focusKey ? el.querySelector(`[data-cn-field="${CSS.escape(focusKey)}"]`) : null;
  (want ?? el.querySelector('[data-cn-field]') ?? el.querySelector('[data-cn-dr="submit"]'))?.focus({ preventScroll: true });
}

/** Закрити без питань. Фокус — на кнопку картки, що відкрила панель (після запису дія могла змінитись: «Підключити» →
 *  «Налаштувати», тому запасний варіант — будь-яка кнопка тієї ж картки). */
function closeCnDrawer({ focus = true } = {}) {
  if (!cnDrawer) return;
  const op = cnDrawer.opener;
  cnDrawer = null;
  paintCnDrawer();
  if (!focus || !op) return;
  const home = homeNode();
  const id = CSS.escape(op.id);
  if (op.act === 'cat') {
    (home?.querySelector(`[data-cn="cat"][data-role="${CSS.escape(op.role || '')}"]`) ?? home?.querySelector('.th-head [data-cn="cat"]')
      ?? home?.querySelector(`[data-cn][data-id="${id}"]`))?.focus({ preventScroll: true });
    return;
  }
  (home?.querySelector(`[data-cn="${op.act}"][data-id="${id}"]`) ?? home?.querySelector(`[data-cn][data-id="${id}"]`))
    ?.focus({ preventScroll: true });
}

/** Хрестик і Esc: з незбереженими змінами — спершу питання. Під час запиту панель не закривається. */
async function requestCloseCnDrawer() {
  if (!cnDrawer || cnDrawer.busy) return;
  const mine = cnDrawer;
  const dirty = isDirty(formPatch(mine.fields, mine.init, readCnForm(cnDrawerNode())));
  if (dirty && !(await askYesNo(t('cnDiscardAsk'), { yes: t('cnDiscard'), danger: true }))) return;
  if (cnDrawer === mine) closeCnDrawer();
}

/**
 * Панель стоїть на заваді іншій дії (відкрити іншу, вимкнути її модуль, вийти з екрана): закрити її — з питанням
 * «Відкинути зміни?», коли форма брудна. `true` — панелі більше нема, дію можна продовжувати; `false` — людина відмовилась
 * чи панель у запиті (тоді дію ігноруємо: запит не перебивається). Без панелі — `true` СИНХРОННО нічого не чекаючи.
 */
async function dismissCnDrawer() {
  if (!cnDrawer) return true;
  if (cnDrawer.busy) return false;
  await requestCloseCnDrawer();
  return !cnDrawer;
}

/**
 * «Стерти» секрет — без перемальовки (інакше зникли б інші введені секрети). Підпис кнопки СТАЛИЙ: стан — це
 * `aria-pressed` і видима примітка. Примітка читачеві екрана потрібна лише коли секрет позначено, тож її id
 * додається в `aria-describedby` ПОЛЯ рівно тоді (так само, як малює `fieldHTML`: після `-state`), а знімається
 * при поверненні; чужі id атрибута (`-state`, `-err`) лишаються.
 */
function toggleCnErase(btn) {
  const on = btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', String(on));
  const el = cnDrawerNode();
  const key = btn.dataset.key;
  const note = el.querySelector(`[data-cn-erase-note="${CSS.escape(key)}"]`);
  if (note) note.hidden = !on;
  const field = el.querySelector(`[data-cn-field="${CSS.escape(key)}"]`);
  if (field && note?.id) {
    const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== note.id);
    if (on) ids.splice(ids.findIndex((x) => x.endsWith('-state')) + 1, 0, note.id);
    if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
    else field.removeAttribute('aria-describedby');
  }
  syncCnDrawer();
}

/** Повернути введені секрети в щойно перемальовані поля паролів: лише властивість `.value` (DOM), без розмітки й стану. */
function restoreCnSecrets(secrets) {
  const el = cnDrawerNode();
  for (const [k, v] of Object.entries(secrets)) {
    const n = el.querySelector(`[data-cn-field="${CSS.escape(k)}"][data-type="secret"]`);
    if (n && v) n.value = v;
  }
  syncCnDrawer();
}

/** Ті самі власники ролі (за id, без порядку)? Для звірки «про кого питали» зі свіжим списком. */
const sameHolders = (a, b) => a.length === b.length && a.every((x) => b.some((y) => y.id === x.id));

/**
 * Показати результат у панелі, НЕ посилаючи нічого на сервер: введене лишається — значення полів у стані, секрети
 * повертаються в поля ВЛАСТИВІСТЮ `.value` (як при порожньому обовʼязковому полі: людина не вводить їх знову).
 */
function cnShowKept(mine, result) {
  const cur = readCnForm(cnDrawerNode());
  mine.form = { values: cur.values, secrets: {}, erase: cur.erase };
  mine.errors = {}; mine.result = result;
  paintCnDrawer();
  restoreCnSecrets(cur.secrets);
}

/**
 * Згода на заміну — СВІЖА. Питання «Замінити?» стоїть, поки людина читає, а агент (API) міг тим часом зайняти роль
 * іншим модулем — тоді її «Замінити» мовчки вимкнуло б і його. Тому після «так» список перечитується (`GET
 * /api/modules` простору панелі), і власники ролі звіряються з тими, про кого питали: ті самі — `replace: true`;
 * змінились — питаємо ще раз з новими назвами; вдруге змінились — відмова «роль уже зайнята», нічого не пишемо.
 * Роль тим часом звільнилась — заміняти нікого, і `replace` НЕ шлемо (власник, що зʼявиться між двома кроками, інакше
 * був би вимкнений мовчки: без `replace` сервер скаже `409 role-taken`).
 *
 * Повертає `true`/`false` (слати `replace` чи ні) або `null` — писати нічого: людина відмовилась, панель змінилась,
 * сервер не віддав список чи власники змінились вдруге (причина вже в панелі).
 */
async function cnConfirmReplace(mine) {
  let holders = roleHolders(mine.entry, connState.list);
  if (!holders.length) return false;
  mine.asking = true;
  try {
    for (let round = 0; ; round += 1) {
      const shared = (mine.entry.roles || []).filter((r) => holders.some((h) => (h.roles || []).includes(r)));
      const q = t('cnReplaceAsk', roleTitle(shared[0]), holders.map(modName).join(', '), modName(mine.entry));
      /* Каталог: першого разу не питаємо, якщо тримачі ті самі, що назвала кнопка «Замінити {…}»; змінились — питаємо як завжди. */
      const named = round === 0 && mine.catalogHolders && sameHolders(holders, mine.catalogHolders);
      if (!named && !(await askYesNo(q, { yes: t('cnReplace') }))) return null;
      if (cnDrawer !== mine) return null;
      let list;
      try { list = (await formApi(`/api/modules?space=${encodeURIComponent(mine.spaceId)}`))?.modules; }
      catch (err) {
        if (cnDrawer === mine) cnShowKept(mine, { kind: 'refused', ...refusalView(err) });
        return null;
      }
      if (cnDrawer !== mine) return null;
      if (!Array.isArray(list)) list = [];
      if (connOpen() && connState.spaceId === mine.spaceId) { connState.list = list; paintHome(); }
      const now = roleHolders(mine.entry, list);
      if (sameHolders(now, holders)) return true;
      if (!now.length) return false;
      if (round === 1) { cnShowKept(mine, { kind: 'refused', key: 'cnRefRoleTaken', detail: '' }); return null; }
      holders = now;
    }
  } finally { mine.asking = false; }
}

/** Людські назви модулів, вимкнених заміною (`replaced` відповіді): зі списку сторінки, а нема — сам id. */
function cnReplacedNames(r) {
  const ids = Array.isArray(r?.replaced) ? r.replaced : [];
  return ids.map((id) => {
    const e = (connState.list || []).find((x) => x.id === id);
    return e ? modName(e) : String(id);
  }).join(', ');
}

/** Картка модуля зайнята записом панелі (`'save'`) — лише коли сторінка ще показує той самий простір. Знявши, вертає
 *  фокус на кнопку картки, якщо він пропав: кнопки вимкнені на час зайнятості, і закриття панелі не мало куди його вернути. */
function cnCardBusy(spaceId, id, on) {
  if (!connOpen() || connState.spaceId !== spaceId) return;
  if (on) connState.busy.set(id, 'save'); else connState.busy.delete(id);
  paintHome();
  if (!on) refocusCard(id, 'configure');
}

/** Відмовлений запис (HTTP-відмова, тайм-аут) теж міг щось змінити: сервер пише секрети раніше за решту, а тайм-аут —
 *  це «невідомо». Прапорці `set` на картці й у панелі мусять відповідати диску — перечитуємо, якщо сторінка той самий простір. */
function cnRefreshAfterRefusal(spaceId) {
  if (connOpen() && connState.spaceId === spaceId) loadConn({ spaces: false });
}

/**
 * «Підключити» / «Зберегти». Обовʼязкові — до запиту. Підключення модуля, чиї ролі хтось тримає (зокрема неявний
 * `static-publish`), — спершу питання «Замінити?» зі СВІЖОЮ згодою (`cnConfirmReplace`), далі `replace: true` (сервер
 * міняє постачальника одним записом); тост після заміни називає вимкнені модулі.
 * Запис іде в простір, відкритий у панелі (`spaceId`), а не в активний зараз. Вердикт `ok` — панель закривається,
 * тост; `ok: false` — стан УЖЕ записано (так працює API), панель лишається з причиною й переходить у режим правки;
 * HTTP-відмова — нічого не збережено, причина в панелі.
 */
async function cnSubmit() {
  if (!cnDrawer || cnDrawer.busy || cnDrawer.asking) return;
  const el = cnDrawerNode();
  const cur = readCnForm(el);
  const miss = missingRequired(cnDrawer.fields, cur);
  if (miss.length) {
    cnDrawer.form = { values: cur.values, secrets: {}, erase: cur.erase };
    cnDrawer.errors = Object.fromEntries(miss.map((k) => [k, 'cnFieldRequired']));
    cnDrawer.result = null;
    paintCnDrawer();
    /* Перемальовка спорожнила поля паролів (у розмітку секрет не пишеться ніколи) — людина не мусить вводити їх знову
       через пропущене обовʼязкове поле: повертаємо введене ВЛАСТИВІСТЮ `.value`, а не розміткою чи станом. */
    restoreCnSecrets(cur.secrets);
    cnDrawerNode().querySelector('[aria-invalid="true"]')?.focus({ preventScroll: true });
    return;
  }
  const patch = formPatch(cnDrawer.fields, cnDrawer.init, cur);
  if (cnDrawer.mode === 'edit' && !isDirty(patch)) return;
  const mine = cnDrawer;
  let replace = false;
  if (mine.mode === 'enable') {
    const verdict = await cnConfirmReplace(mine);
    if (verdict === null) return;
    replace = verdict;
  }
  const body = writePayload(mine.spaceId, mine.id, patch, replace);
  mine.form = { values: cur.values, secrets: {}, erase: cur.erase };
  mine.errors = {}; mine.result = null; mine.busy = 'save';
  paintCnDrawer();
  let r;
  try {
    r = await checkPost(mine.mode === 'enable' ? '/api/module-enable' : '/api/module-settings', body, mine.entry);
  } catch (err) {
    cnRefreshAfterRefusal(mine.spaceId);
    if (cnDrawer !== mine) return;
    mine.busy = false; mine.result = { kind: 'refused', ...refusalView(err) };
    paintCnDrawer();
    return;
  }
  const name = modName(mine.entry);
  const off = cnReplacedNames(r);
  /* Картка зайнята від відповіді до кінця перечитування: список під нею ще СТАРИЙ, і «Налаштувати», натиснуте в цей
     проміжок, відкрило б колишній запис (стан секрету, значення). Як `connDisable`: знімаємо ПІСЛЯ перечитування. */
  cnCardBusy(mine.spaceId, mine.id, true);
  try {
    if (r?.check?.ok === true) {
      if (cnDrawer === mine) closeCnDrawer();
      toast(off ? t('cnToastReplaced', name, off) : t(mine.mode === 'enable' ? 'cnToastEnabled' : 'cnToastSaved', name));
    } else if (cnDrawer === mine) {
      const entry = r?.module ?? mine.entry;
      const fields = formFields(entry);
      const init = initialForm(fields);
      cnDrawer = { ...mine, entry, mode: 'edit', fields, init, form: init, busy: false,
        result: { kind: 'failed', ...verdictText(r?.check, entry) }, opener: { act: 'configure', id: mine.id } };
      paintCnDrawer();
    }
    await afterModulesChange();
  } finally {
    cnCardBusy(mine.spaceId, mine.id, false);
  }
}

/** «Перевірити» в панелі — по збереженому (зі змінами кнопка вимкнена): вердикт у панелі, сторінка перечитується. */
async function cnDrawerCheck() {
  if (!cnDrawer || cnDrawer.busy) return;
  const mine = cnDrawer;
  mine.form = { ...readCnForm(cnDrawerNode()), secrets: {} };
  mine.busy = 'check'; mine.result = null;
  paintCnDrawer();
  try {
    const r = await checkPost('/api/module-check', { space: mine.spaceId, id: mine.id }, mine.entry);
    if (cnDrawer !== mine) return;
    mine.result = { kind: r?.check?.ok === true ? 'ok' : 'check-failed', ...verdictText(r?.check, mine.entry) };
  } catch (err) {
    if (cnDrawer !== mine) return;
    mine.result = { kind: 'refused', ...refusalView(err) };
  } finally {
    mine.busy = false;
  }
  if (cnDrawer === mine) paintCnDrawer();
  loadConn();
}

/** «Забрати довіру» в панелі свого модуля: модуль і простір — з панелі ДО її закриття (питання «Відкинути?» могло
 *  висіти, а сторінка — перейти в інший простір), далі — те саме питання й запит, що з діалогу довіри. */
async function cnDrawerUntrust() {
  if (!cnDrawer || cnDrawer.busy) return;
  const { entry, spaceId } = cnDrawer;
  if (!(await dismissCnDrawer())) return;
  await untrustFlow(entry, spaceId);
}

function wireCnDrawer(el) {
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cn-dr]');
    if (!b || b.disabled) return;
    const a = b.dataset.cnDr;
    if (a === 'close') requestCloseCnDrawer();
    else if (a === 'check') cnDrawerCheck();
    else if (a === 'erase') toggleCnErase(b);
    else if (a === 'untrust') cnDrawerUntrust();
  });
  el.addEventListener('submit', (ev) => { ev.preventDefault(); cnSubmit(); });
  el.addEventListener('input', () => syncCnDrawer());
  el.addEventListener('change', () => syncCnDrawer());
}

/* Esc панелі: лише коли над нею нема діалогу питання й палітри (Esc тих — їхній) і коли цей Esc уже не закрив щось
   інше (відкритий дропдаун смуги: його слухач стоїть раніше й гасить подію через `preventDefault`). Не під час
   IME-композиції (`isComposing`): там Esc скасовує набране, а не закриває панель чи питає «Відкинути?». */
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && !ev.isComposing && !ev.defaultPrevented && cnDrawer && !paletteOverlay && !askUp()) {
    ev.preventDefault();
    requestCloseCnDrawer();
  }
});

/** Клавіші відкритого меню картки (`#th-menu`; і задачі, і модуля): ↑/↓/Home/End по колу, Esc закриває (фокус на «⋯»), Tab
 *  закриває й іде далі. `true` — меню відкрите (інших дій екрана під ним нема). */
function menuKeys(ev, a) {
  const menu = document.getElementById('th-menu');
  if (!menu) return false;
  const items = [...menu.querySelectorAll('[role="menuitem"]')];
  const at = items.indexOf(a);
  if (ev.key === 'Escape') { ev.preventDefault(); closeTaskMenu(); }
  else if (ev.key === 'Tab') closeTaskMenu();
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ev.key) && items.length) {
    ev.preventDefault();
    const n = ev.key === 'Home' ? 0 : ev.key === 'End' ? items.length - 1
      : (at + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[n].focus({ preventScroll: true });
  }
  return true;
}

/** Клавіатура розділу «Модулі»: меню «⋯» (як у картки задачі), Esc знімає питання «Вимкнути?» (фокус — на «⋯»). Enter/Пробіл на
 *  назві картки — рідне натискання кнопки `.mc-open` (власного обробника нема). Палітра, діалог питання й IME-композиція клавіш не віддають. */
document.addEventListener('keydown', (ev) => {
  if (!homeOpen || homePage !== 'conn' || ev.isComposing || paletteOverlay || askUp()) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const a = document.activeElement;
  if (menuKeys(ev, a)) return;
  if (ev.key === 'Escape' && connAsk) { ev.preventDefault(); cancelConnAsk(); return; }
});

/** Клавіатура екрана. `/` — у пошук; в пошуку: Esc чистить, потім знімає фокус,
 *  ↓ — до першої картки, Enter — відкрити першу; на картці: стрілки ходять по
 *  сітці (стовпців стільки, скільки дає розкладка зараз), Enter/Пробіл
 *  відкривають, ↑ з першого ряду — назад у пошук. Палітра, діалог питання й
 *  IME-композиція клавіш екрана не віддають. */
document.addEventListener('keydown', (ev) => {
  if (!homeOpen || ev.isComposing || paletteOverlay || askUp()) return;
  if (homePage !== 'tasks') return;   // «Підключення» й майстер: клавіші списку задач не діють; Esc панелі — свій обробник
  const el = homeNode();
  if (!el) return;
  const a = document.activeElement;
  const q = el.querySelector('#th-q');
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  /* Меню картки: ↑/↓/Home/End ходять по пунктах по колу, Esc закриває (фокус на «⋯»), Tab закриває й іде далі. Інших дій екрана
     (Esc, `/`, стрілки сітки) під відкритим меню нема. */
  if (menuKeys(ev, a)) return;
  /* Поле назви на картці: Enter зберігає, Esc відкидає — до гілки `typing`. */
  if (a && a.id === 'th-ren' && homeEdit.ren) {
    if (ev.key === 'Enter') { ev.preventDefault(); commitRenameCard(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); commitRenameCard(false); }
    return;
  }
  /* Esc у формі «Нова задача» вертає картку «+»; під час клону (`aria-busy`) не діє — запит однаково долетить. До гілки `typing`. */
  if (ev.key === 'Escape' && homeEdit.newForm && newFormEl && a && newFormEl.contains(a)) {
    ev.preventDefault();
    if (!newFormEl.hasAttribute('aria-busy')) closeNewTaskCard();
    return;
  }
  /* Esc під питанням «Видалити?» знімає його (фокус — на картку); до гілки `typing`. Enter/Пробіл на кнопках питання — рідні клавіші кнопки. */
  if (ev.key === 'Escape' && homeEdit.ask) { ev.preventDefault(); cancelAsk(); return; }
  const typing = !!a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable);
  if (ev.key === '/' && !typing) { q?.focus(); ev.preventDefault(); return; }
  if (a && a === q) {
    if (ev.key === 'Escape') {
      if (homeUi.q) { homeUi.q = ''; q.value = ''; paintHomeLower(); } else q.blur();
      ev.preventDefault();
    } else if (ev.key === 'ArrowDown') {
      homeCards()[0]?.focus();
      ev.preventDefault();
    } else if (ev.key === 'Enter') {
      /* Перша ЗАДАЧА, а не перша картка: першою в сітці стоїть «+». */
      const first = homeCards().find((c) => c.dataset.th === 'open');
      if (first) homeOpenTask(first.dataset.id);
      ev.preventDefault();
    }
    return;
  }
  if (!a || !a.classList || !a.classList.contains('th-card')) return;
  /* Меню під «⋯»: Shift+F10 і клавіша «Меню» (є «⋯» — є й меню; на картці «+» й під питанням його нема). */
  if ((ev.key === 'F10' && ev.shiftKey) || ev.key === 'ContextMenu') {
    if (a.querySelector('.th-more')) { ev.preventDefault(); openTaskMenu(a.dataset.id, { trash: a.dataset.trash === '1' }); }
    return;
  }
  if (ev.key === 'F2' && a.dataset.th === 'open') { ev.preventDefault(); startRenameCard(a.dataset.id); return; }
  /* Delete/Backspace на картці задачі (є «⋯» — є й що видаляти; не «Команда» й не картка «+») → питання. */
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && a.dataset.th === 'open' && a.querySelector('.th-more')) {
    ev.preventDefault(); askDeleteCard(a.dataset.id); return;
  }
  const cards = homeCards();
  const i = cards.indexOf(a);
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    if (a.dataset.th === 'open') homeOpenTask(a.dataset.id);
    else if (a.dataset.th === 'newtask') openNewTaskCard();
    return;
  }
  const grid = el.querySelector('#th-grid');
  const cols = Math.max(1, grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[ev.key];
  if (!step) return;
  ev.preventDefault();
  const next = cards[i + step];
  if (next) next.focus();
  else if (ev.key === 'ArrowUp') q?.focus();
}, false);

// --- GitLab-синхронизация (T-18) ---
// Статус кэшируем: смуга (Task 3) малює з кешу через `barState()`, мережу
// дьоргаємо лише на старті й після дій.
let glCache = null;
/* Ключ («простір|задача|ітерація»), для якого зібрано `glCache`. `resetPerTaskState` кеш навмисно не обнуляє (перемикання
   в межах простору не мигає смугою), тож без ключа чужий стан міг би пережити перемикання задачі. */
let glKey = null;
/* Номер останнього запиту статусу: відповідь старішого (повільний VPN, перемкнули задачу, вийшли з простору) відкидається. */
let glSeq = 0;
/* Відкладений повтор опиту після `vcs-busy`; ключ і лічильник спроб, до яких він прив'язаний. */
let glBusyTimer = null;
let glBusyFor = null;
let glBusyTries = 0;

/* Задачу чи ітерацію змінено, статус синку ще не питали: кінець наступного вдалого `render()` зробить це (`forgetGl`). */
let glAfterRender = false;
/* Скільки разів забували статус: `render()` знімає це число на вході, і лише render, що почався ПІСЛЯ останнього `forgetGl`, бере прапорець. */
let glForgetN = 0;

/** Забути статус синку попередньої задачі чи ітерації (сіра крапка, як на холодному старті; запізнілі відповіді відкидає `glSeq`) і
 *  попросити `render()` спитати новий ПІСЛЯ малювання: мережа (`git fetch`) не сміє тримати нову задачу. */
function forgetGl() { glCache = null; dropGlState(); glAfterRender = true; glForgetN += 1; }

/** `true` — прапорець `glAfterRender` піднято й `gen` (знятий `render()` на вході) належить останньому `forgetGl`: тоді знімаємо його.
 *  Старіший render (poll, it-stamp, подія агента, що ще в `loadPages()` під час кліку) прапорець лишає render нової задачі. */
function takeGlAfterRender(gen) { if (!glAfterRender || gen !== glForgetN) return false; glAfterRender = false; return true; }

/**
 * Статус синку ПІСЛЯ малювання: не чекаємо відповіді (`refreshGitlab` ходить у мережу); смугу перемальовуємо, лише коли відповідь
 * застосовано (запізнілу `refreshGitlab` відкинула) і людина не на екрані «Задачі». Дії, про які людина просила (`glpush`,
 * `glpull`, повтор після `vcs-busy`), статус і далі чекають.
 */
function refreshGitlabSoon() { refreshGitlab().then((applied) => { if (applied && !homeOpen) paintBar(); }).catch(() => {}); }

/** Підпис репозиторію для текстів дій: той самий нормалізатор, що в смузі й палітрі (`vcsLabel`). */
function glLabelNow() { return vcsLabel(glCache?.label, spaceNow()); }

/** Текст відмови синку: код із власним текстом (`vcsFailKey`: у ЛІГІ `vcs-bad-target` його не має) — ним, інакше `plain`. */
function glFailText(r, lbl, plain) {
  const k = vcsFailKey(r.code, spaceNow());
  return k ? t(k, lbl) : plain;
}

/** Ключ стану синку: простір, задача й ітерація, про які питає сервер, — ті, що відкриті ЗАРАЗ (статус питаємо після малювання). */
function glKeyNow() { return `${spaceNow()?.id ?? ''}|${curTask?.id ?? ''}|${picked || ''}`; }

/** Скасувати відкладений повтор опиту (вийшли на екран «Задачі», простір змінився, відповідь прийшла). */
function cancelGlRetry() { clearTimeout(glBusyTimer); glBusyTimer = null; }

/** Забути стан синку без кешу: ключ, повтор, і запізнілі відповіді (`glSeq`) — вони були про простір, якого більше нема. */
function dropGlState() { glKey = null; glSeq += 1; cancelGlRetry(); }

/**
 * Відкладений повтор опиту після `vcs-busy`, не більше `VCS_BUSY_MAX_TRIES` разів на ключ. Повтор питає про те, що відкрито
 * ЗАРАЗ (`refreshGitlab` сам бере поточну задачу): ключ запиту міг бути іншим (задачу змінили чи ітерацію нормалізував
 * `render()`), і звіряти ключі в таймері значило б, що повтор не спрацює ніколи. Не стріляє без ролі `vcs` і під екраном
 * «Задачі» (`leaveHome` поверне його, якщо стан лишився «зайнято»).
 */
function scheduleGlRetry(key) {
  cancelGlRetry();
  if (glBusyFor !== key) { glBusyFor = key; glBusyTries = 0; }
  if (glBusyTries >= VCS_BUSY_MAX_TRIES) return;
  glBusyTries += 1;
  glBusyTimer = setTimeout(async () => {
    glBusyTimer = null;
    if (noVcs() || homeOpen) return;
    await refreshGitlab();
    paintBar();
  }, VCS_BUSY_RETRY_MS);
}

/* `paintGitlab()` більше не існує: старий бар мав ПОРОЖНІЙ `<span id="gl-slot">`
   і патчив його руками (DOM без даних — без чого не показати статус). Нова
   смуга малює GitLab-дропдаун ЦІЛКОМ із `barState()`/`barModel()` при кожному
   `render()`/`paintBar()`, тобто фарбувати його ОКРЕМО — дублювати роботу, яку
   й так робить перемальовка. Дії (`glpush`/`glpull`/`glsetup`/`glhistory`)
   тепер у `BAR_ACTIONS`. */
/** `true` — відповідь застосовано (і стан «зайнято» теж); `false` — відкинуто (простір без `vcs`, запізніла, збій). */
async function refreshGitlab() {
  /* Простір без ролі `vcs` синку не має: статус там — «нема», а не запит, що
     повертає `configured:false` (і не мережа, і не рядок у журналі сервера). */
  if (noVcs()) { glCache = null; dropGlState(); return false; }
  const seq = ++glSeq;
  const key = glKeyNow();
  try {
    const r = await api(`/api/vcs-status?it=${encodeURIComponent(picked || '')}`);
    /* Запізніла відповідь: за час запиту (`git fetch` через VPN — секунди) питали вдруге, перемкнули задачу чи вийшли з
       простору. Застосовується лише найновіший запит — інакше стан A малювався б для B, а «зайнято» старого ключа затирало б добрий стан. */
    if (seq !== glSeq) return false;
    if (r.code === 'vcs-busy') {
      /* `vcs-busy` — не помилка, а «лок дзеркала тримає інша синхронізація (клон, відправка, отримання)». Власний стан
         ТОГО САМОГО ключа лишається (крапка не фарбується в помилку на кожен збіг у часі). Чужого стану — іншої задачі, ітерації
         чи простору — не лишаємо: він брехав би («збігається» там, де є незапушена робота). Тоді стан «зайнято»: ні
         помилка, ні «збігається», а дія в ньому каже `vcsErrBusy`. І один відкладений повтор, щоб стан не завис. */
      if (!(glCache && !glCache.busy && glKey === key)) glCache = { configured: true, busy: true };
      glKey = key;
      scheduleGlRetry(key);
    } else {
      glCache = r; glKey = key;
      cancelGlRetry(); glBusyFor = null; glBusyTries = 0;
    }
    return true;
  } catch { if (seq === glSeq) { glCache = null; glKey = null; } return false; }
}

// ===== Панель шарів (Task 4 Плану B) =====
// Розмітка — чиста `panelHTML()` (`shell-panel.js`), проводка — ТА САМА
// ідіома, що в смузі (Task 3): один делегований `click` на контейнер,
// `data-act`/`data-val` — контракт між модулем розмітки й тілами дій тут.
// Дерево (`flattenPages`, фільтр за `expandedPages`) лишається тут, а не в
// `shell-panel.js` — модуль розмітки отримує вже ГОТОВИЙ плаский список.

/** Скільки записів манифеста належать ширині `w` — кадр стану теж кадр,
 *  тому рахуємо за записами, не за сторінками (та сама пастка, що вже
 *  ловив колишній `noShotsHere`: без фільтра по ширині перемикання на
 *  мобайл, де кадрів іще нема, показало б число застарілих кадрів десктопу). */
function shotsCountForWidth(shots, w) {
  return Object.keys(shots).filter((id) => splitFrameKey(id).w === w).length;
}

/**
 * Стан секції «Кадри» для `panelHTML()`. `null` лише коли ітерації нема —
 * рахувати кадри нема для чого (`panelState()` не кличе цю функцію тоді).
 *
 * `stale: null` — свіжість НЕВІДОМА: `checkOf()` порожній, поки `freshen()`
 * жодного разу не бігав для ЦІЄЇ ітерації (типовий стан у «Макеті» до
 * першого входу в «Огляд», не рідкісний кут). `shell-panel.js` показує це
 * окремим текстом, а не «усе свіже» чи «0 застаріло» — обидва були б
 * брехнею, від якої вже рятує кнопку «Перезняти» коментар над `freshen()`. */
function shotsState() {
  const have = shotsCountForWidth(shotManifest.shots || {}, canvasW);
  if (shootingHere()) {
    return { bad: false, running: true, have,
             done: shootProgress?.done ?? 0, total: shootProgress?.total ?? null,
             stale: null };
  }
  if (shotManifest.error) {
    return { bad: true, running: false, have, done: 0, total: null, stale: null };
  }
  const check = checkOf();
  return {
    bad: false, running: false, have, done: 0,
    stale: check ? check.stale.length : null,
    total: check ? check.total : null,
  };
}

/** Видимі рядки панелі за поточним станом модуля — одне місце для рендера й клавіатури. */
function panelRows() {
  return visibleRows(panelPages, { expanded: expandedPages, focus: panelFocus, filter: panelFilter });
}

/**
 * Адаптер стану модуля в те, що чекає `panelHTML()` — той самий рядок думки,
 * що `barState()` для смуги: чиста функція, жодного DOM, жодного fetch.
 */
function panelState() {
  const vis = panelRows();
  const flatAll = flattenPages(panelPages);
  const byId = new Map(flatAll.map((f) => [f.page.id, f]));
  const parentIds = new Set(flatAll.map((f) => f.parent).filter(Boolean));
  // «у превʼю» — та сама видимість ланцюжком, що на сервері й у сітці
  const visible = visibleIds(panelPages);
  /* Лічильник лише на ЗГОРНУТОМУ вузлі й не під фільтром (там гілки розкриті
     примусово). Теки з одними теками рахуємо теками, інакше рядок мовчав би. */
  const counted = (f) => {
    if (!parentIds.has(f.page.id) || expandedPages.has(f.page.id) || panelFilter) return null;
    return statsOf(f.page, byId.get(f.parent)?.kind ?? null);
  };
  /* Roving tabindex: опора вибору, якщо вона видима, інакше відкрита сторінка,
     інакше перший рядок (`shell-panel.js` сам підстрахує, коли жодного нема). */
  const ids = vis.map((f) => f.page.id);
  const tabId = ids.includes(panelKbFocus) ? panelKbFocus : ids.includes(panelAnchor) ? panelAnchor : ids.includes(pickedPage) ? pickedPage : ids[0];
  const rows = vis.map((f) => {
    const p = f.page;
    const s = counted(f);
    return {
      id: p.id,
      depth: f.depth,
      kind: f.kind,
      isGroup: f.kind === 'folder',
      isState: f.kind === 'state',
      hasKids: parentIds.has(p.id),
      expanded: !!panelFilter || expandedPages.has(p.id),
      selected: p.id === pickedPage,
      recent: recentPages.has(p.id),
      multi: panelSel.has(p.id) && p.id !== pickedPage,
      // для читача екрана: вибір — це рядки panelSel; коли його нема, — відкрита сторінка
      ariaSelected: panelSel.size ? panelSel.has(p.id) : p.id === pickedPage,
      focus: p.id === tabId,
      name: p.name,
      // Мітка «у превью» — лише для СПРАВЖНІХ сторінок: організатор сам по
      // собі не публікується (serve.py, `_page_publish_toggle`); приховування
      // діє на все піддерево (`visibleIds`).
      mark: f.kind !== 'folder' && visible.has(p.id),
      count: s ? [s.pages && t('countPages', s.pages), s.states && t('countStates', s.states),
        !s.pages && !s.states && s.folders && t('countFolders', s.folders)].filter(Boolean).join(' · ') : '',
      countTitle: s ? t('countTitle', s.pages, s.states, s.folders) : '',
      news: cmtNewsPages[p.id] || 0,
    };
  });
  const focusNode = panelFocus ? byId.get(panelFocus)?.page : null;
  const crumbOf = (id) => pathOf(panelPages, id).map((n) => ({ id: n.id, name: n.name }));
  return {
    panel: panelCollapsed ? 'rail' : 'open',
    hasIteration: !!curIter(),
    /* Переклад — ТУТ, а не в `shell-panel.js`: той модуль лише малює готовий
       рядок (див. його шапку), а `pagesError` — це голе `e.message` з
       `loadPages()` (може бути «Failed to fetch», може — текст відповіді
       сервера). Без префікса дизайнер читає мережеву помилку як щось
       незрозуміле; префікс ніс іще старий `.pp-err` до переписування панелі
       (Task 4 Плану B) — переписування його загубило, повернуто ревʼю (живий
       тест K4: панель мусить сказати «не завантажились», а не показати сирий
       текст фетча). */
    pagesError: pagesError ? t('errPagesLoadFailed', pagesError) : '',
    rows,
    filter: panelFilter,
    focus: focusNode ? { id: focusNode.id, name: focusNode.name } : null,
    crumbs: focusNode ? crumbOf(focusNode.id) : (pickedPage ? crumbOf(pickedPage) : []),
    /* `overview` — чи ми в «Огляді»: тривогу кадрів панель піднімає лише там, де
       свіжість справді міряють (`shotsView`, fb-22092026-c74093). */
    shots: curIter() ? { ...shotsState(), overview: mode === 'canvas', ...setupShots() } : null,
    shotsOpen,
  };
}

/**
 * Панель шарів. Без параметра, як `paintBar()`: усе потрібне лежить у
 * змінних модуля, а `panelState()` їх читає. Ім'я й нуль аргументів лишаються
 * стабільними свідомо: `tests/i18n-literals.test.mjs` шукає РІВНО
 * `function renderPanel(` — виняток для кирилиці всередині її тіла (порожнього
 * тепер) знімає лише Task 8 Плану B, коли й смуга, і панель більше нізвідки
 * не звуться `render*`.
 *
 * `curTask` тут гарантовано не `null`: єдиний виклик з мережею (`render()`)
 * повертається раніше, ще до `applyMode`/`renderPanel`, якщо перше
 * завантаження впало цілком (див. коментар у `render()`); решта викликів
 * нижче — легкі перемальовки після ЛОКАЛЬНОЇ зміни (рейка, каретка, вибір
 * сторінки, такт прогресу зʼємки), а до першого рендера панелі їм узятись
 * нізвідки.
 *
 * Скрол `.panel-body` зберігаємо через перемальовку: секція «Кадри»
 * перемальовується щотакту зʼємки (`pollProgress`, 700ms), і без цього довге
 * дерево сторінок стрибало б нагору на кожному такті — той самий клас бага,
 * від якого раніше рятував куций `syncShootBtn`, патчаючи текст кнопки
 * нарізно від решти панелі. Тепер перемальовка одна на все, і саме тому їй
 * потрібне це збереження, якого точковий патч не потребував узагалі. */
function renderPanel() {
  if (mode === 'canvas' && !setupSt.asked) ensureSetup();   // «Огляд» при старті
  let el = document.getElementById('pages-panel');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pages-panel';
    wirePanelEvents(el);
    document.body.appendChild(el);
  }
  document.body.classList.add('with-panel');
  const st = panelState();
  document.body.classList.toggle('panel-collapsed', st.panel === 'rail');
  const body = el.querySelector('.panel-body');
  const scrollTop = body ? body.scrollTop : 0;
  el.className = `panel${st.panel === 'rail' ? ' panel--rail' : ''}${treeGate.busy ? ' panel--busy' : ''}`;
  if (paintFlowPanel()) return;
  const html = panelHTML(st);
  if (!patchAroundFilter(el, html, st.filter)) el.innerHTML = html;
  const newBody = el.querySelector('.panel-body');
  if (newBody) newBody.scrollTop = scrollTop;
  restoreRowFocus(el);
  dragRepaint?.();   // жест триває: нові вузли DOM — повернути підсвітку з пам'ятаних координат
}

/**
 * Перемалювати панель, НЕ чіпаючи `<input id="pp-filter">`. `innerHTML` на кожне
 * натискання знищив би поле разом із фокусом, кареткою й IME-композицією —
 * кирилиця з діакритикою не набиралась би. Тому живий вузол поля (а з ним його
 * батьків `.panel-body`) лишається, а підміняються лише сусіди: шапка, крихти з
 * деревом, заповнювач і секція кадрів. Переміщення самого `.panel-body` теж
 * зняло б фокус, тож сусідів вставляємо навколо нього, а не збираємо наново.
 * false — поля нема (рейка, помилка, перший рендер): тоді повний `innerHTML`.
 */
function patchAroundFilter(el, html, filterValue) {
  const oldBody = el.querySelector(':scope > .panel-body');
  const oldInput = oldBody?.querySelector('#pp-filter');
  if (!oldInput) return false;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const newBody = tmp.querySelector(':scope > .panel-body');
  if (!newBody?.querySelector('#pp-filter')) return false;
  const parts = ['.tree-head', '.tree-body', '.panel-fill'];
  if (parts.some((sel) => !oldBody.querySelector(`:scope > ${sel}`) || !newBody.querySelector(`:scope > ${sel}`))) return false;
  for (const sel of parts) oldBody.querySelector(`:scope > ${sel}`).replaceWith(newBody.querySelector(`:scope > ${sel}`));
  for (const c of [...el.children]) if (c !== oldBody) c.remove();
  let before = true;
  for (const c of [...tmp.children]) {
    if (c === newBody) { before = false; continue; }
    if (before) el.insertBefore(c, oldBody); else el.appendChild(c);
  }
  // значення міняємо лише коли воно розійшлось зі станом (скидання ззовні) і не посеред композиції
  if (!panelComposing && oldInput.value !== filterValue) oldInput.value = filterValue;
  return true;
}

/**
 * Повернути клавіатурний фокус на рядок після перемальовки — але лише коли
 * його знищила САМА перемальовка (фокус на `body` або в панелі). Якщо фокус
 * тим часом пішов деінде (рамка, поле), красти його назад не можна.
 */
function restoreRowFocus(el) {
  if (!panelKbFocus) return;
  const a = document.activeElement;
  if (a && a !== document.body && !el.contains(a)) return;
  [...el.querySelectorAll('[data-page]')].find((n) => n.dataset.page === panelKbFocus)?.focus();
}

/**
 * Ім'я дії → функція, той самий патерн, що `BAR_ACTIONS`. Делегація
 * (`wirePanelEvents`) кличе `PANEL_ACTIONS[act](val, el, ev)`.
 */
/**
 * Записати стан рейки й перемалювати панель — тіло, яке раніше жило лише
 * всередині `PANEL_ACTIONS.panel` (клік по стрілці). Винесено сюди Task 6
 * Плану B: пункт палітри «Сторінки» (`go-pages`) мусить РОЗГОРНУТИ панель,
 * а не ПЕРЕМКНУТИ її (`!panelCollapsed` затулила б панель, якби той якраз
 * був відкритий) — те саме тіло запису й перемальовки, інший виклик.
 */
function setPanelCollapsed(v) {
  panelCollapsed = v;
  try { localStorage.setItem('dc-panel-collapsed', panelCollapsed ? '1' : '0'); } catch (e) {}
  renderPanel();
}

const PANEL_ACTIONS = {
  shotscmd: () => frCopy(setupSt.data?.shots?.command ?? '', 'frCmdCopied'),
  panel: () => setPanelCollapsed(!panelCollapsed),

  /* Одна дія на ДВА контроли секції кадрів — тихий рядок (розгорнути) і
     заголовок розгорнутого блоку (згорнути назад). Саме перемикач, а не
     одностороннє відкриття: без дороги назад вибір «розгорнуто» неможливо
     було б скасувати нічим, крім сховища браузера. Який із двох контролів
     видно — вирішує `shotsHTML` (`shell-panel.js`), і він же не дає
     згорнути блок, у якому є про що кричати. */
  shotsopen: () => {
    shotsOpen = !shotsOpen;
    try { localStorage.setItem('dc-shots-open', shotsOpen ? '1' : '0'); } catch (e) {}
    renderPanel();
  },

  toggle: (val) => {
    if (expandedPages.has(val)) expandedPages.delete(val); else expandedPages.add(val);
    saveExpanded();
    renderPanel();
  },

  page: (val, el, ev) => {
    const f = flattenPages(panelPages).find((x) => x.page.id === val);
    if (!f) return;
    // ⌘/Ctrl — додати/зняти з вибору, нічого не відкриваючи
    if (ev && (ev.metaKey || ev.ctrlKey)) {
      if (panelSel.has(val)) panelSel.delete(val); else panelSel.add(val);
      panelAnchor = val;
      renderPanel();
      return;
    }
    // Shift — діапазон від опори по ВИДИМИХ рядках (згорнуте в діапазон не потрапляє)
    if (ev && ev.shiftKey && panelAnchor) {
      const ids = panelRows().map((r) => r.page.id);
      const [a, b] = [ids.indexOf(panelAnchor), ids.indexOf(val)].sort((x, y) => x - y);
      if (a >= 0) { panelSel = new Set(ids.slice(a, b + 1)); renderPanel(); return; }
    }
    // вибір поза гілкою фокуса виводить із фокуса — інакше обране зникло б з очей
    if (panelFocus && !pathOf(panelPages, val).some((n) => n.id === panelFocus)) panelFocus = null;
    panelSel = new Set([val]);
    panelAnchor = val;
    /* Тека не відкривається (кадру на полотні в неї нема) — її вибирають для дій
       над нею: меню, «у теку», перетягування. `pickedPage` НЕ міняємо: він мусить
       лишатись сторінкою, яку можна відкрити. */
    if (f.kind === 'folder') {
      /* У «Огляді» рядок, що не веде камеру, мусить сказати чому: інакше він виглядає
         зламаним (сусіди підлітають до кадру, цей мовчить). Вибір теки його дію не
         замінює — він лише відкриває меню/перетягування. */
      if (mode === 'canvas') toast(t('toastGroupNoFrame', f.page.name));
      renderPanel();
      return;
    }
    /* Стан скидаємо навіть коли рядок ТОЙ САМИЙ: сторінка не змінилась, тож
       охорона в `loadPages` тут не спрацює, а той, хто клікнув «Пошук», чекає
       звичайний пошук, а не «нічого не знайдено» з кадру флоу. */
    pickedPage = val; pickedState = null; followStamps = []; followLatchKey = null;   // свідомий перехід користувача скидає запобіжник
    /* У «Огляді» клік по рядку ВЕДЕ КАМЕРУ до кадру цієї сторінки й підсвічує
       його. Повного `render()` при цьому НЕ робимо: він перебудував би
       канвас і сів у `fitAll()`, тобто затер би щойно порахований переліт
       «вписати все». Перемальовуємо ЛИШЕ панель — вихід із «Огляду» відкриє
       саме цю сторінку, бо `applyMode` читає `pickedPage`. */
    if (mode === 'canvas') { focusPage(pickedPage); renderPanel(); nav.record(); return; }
    navigating(() => render());
  },

  // «⋯» рядка — той самий шар, що правий клік (нижче, `wirePanelEvents`), і
  // те саме меню (`pageMenu`): спека Task 4, п.1 вимагає ОБИДВА шляхи, не
  // лише правий клік. `el` тут — сама кнопка «⋯» (делегація передає елемент,
  // на якому знайшовся `data-act`), її `getBoundingClientRect()` і дає
  // якір — координати вікна, як уже працює в колишнє меню пілюлі (прибране у фазі И).
  pagemenu: (val, el) => {
    const b = el.getBoundingClientRect();
    pageMenu({ x: b.left, y: b.bottom + 4 }, val);
  },

  /* Лише ТЕКА: сторінки створює Claude, панель організовує (рішення власника
     30.09.2026; `/api/page-new` лишається лише для сумісності — клієнта в нього
     нема, а CLI `bin/pages.py` пише файл сам, повз сервер). Куди: у вибраний контейнер,
     якщо він може вмістити теку (тобто не стан), інакше — у корінь. */
  newfolder: async () => {
    const it = picked;                // фіксуємо ДО await: дизайнер може перемкнути ітерацію
    /* Куди: єдиний вибраний вузол, що може вмістити теку (не стан) → всередину;
       інакше, у фокусі гілки, → у фокус; інакше корінь. До `pickedPage` НЕ
       відкочуємось: порожній чи множинний вибір не означає «у відкриту сторінку». */
    const one = panelSel.size === 1 ? flattenPages(panelPages).find((x) => x.page.id === [...panelSel][0]) : null;
    const parent = one && one.kind !== 'state' ? one.page.id : (panelFocus || null);
    const r = await treePost('/api/folder-add', { parent, name: t('newFolder') }, { it });
    if (!r) return;
    /* Ітерацію перемкнули, поки запит летів: вузол створено в ІНШІЙ ітерації, і
       чіпати вибір, фільтр чи розкриті гілки поточної було б брехнею. */
    if (picked !== it) return;
    // нова тека під діючим фільтром лишилась би невидимою — а поле назви вже просить її ім'я
    panelFilter = '';
    if (parent) { expandedPages.add(parent); saveExpanded(); }
    panelSel = new Set([r.node.id]);
    panelAnchor = r.node.id;
    await loadPages(); render();
    /* Поле назви лише коли ми ще в тій самій ітерації й теку справді видно в
       дереві: інакше `ask` питав би ім'я для вузла, якого людина вже не бачить. */
    if (picked !== it || !flattenPages(panelPages).some((f) => f.page.id === r.node.id)) return;
    renamePage(r.node.id);            // той самий `ask`, що й для сторінок
  },
  groupsel: () => groupSelection(),
  ungroup: () => { const id = treeTarget(); if (id) ungroupNode(id); },
  outdent: () => { const id = treeTarget(); if (id) outdentNode(id); },
  focusbranch: () => { const id = treeTarget(); if (id) PANEL_ACTIONS.focus(id); },
  togglekind: () => { const id = treeTarget(); if (id) toggleKind(id); },
  focus: (val) => { panelFocus = val; renderPanel(); },
  unfocus: () => { panelFocus = null; renderPanel(); },

  shoot: async () => {
    const it = picked;                   // фіксуємо ДО await — ідіома `freshen()`
    /* Зупиняємо, лише поки знімають САМЕ ЦЮ ітерацію — ту саму умову, за якою
       рахує стан кнопки `shotsState()`. Без звірки з `shootingIt` (стояло
       голе `shootProgress?.running`) кнопка сусідньої ітерації теж зупиняла:
       у `autoShootStopped` лягала ітерація, якої ніхто не знімав, а сервер на
       `shoot-stop` не знаходив нічого — прогін тривав, і спинити його з
       інтерфейсу вже не було чим. */
    if (shootingHere()) {
      /* Зупинка ВРУЧНУ вимикає автостарт для цієї ітерації — в ОКРЕМИЙ набір,
         а не в `autoShootOff`.
         ⛔ Різниця несуча, і вона куплена живим виміром. `autoShootOff` знімає
         `freshen()`, щойно перелік застарілого став іншим, — а часткова зʼємка
         міняє його ЗАВЖДИ: будь-який кадр, знятий до зупинки, зникає з переліку.
         Тому позначка в `autoShootOff` стиралась тим самим `freshen()`, який
         біжить одразу після зупинки, і повернення в «Огляд» починало все
         спочатку: виміряно на 4 сторінках — зупинка на першому кадрі, вихід,
         повернення → «Стоп 2/3». Тобто кнопку «Стоп» не можна було перемогти,
         хоч спека вимагала протилежного.
         Цей набір `freshen()` НЕ чистить. Знімає його лише явна воля людини:
         натиснути кнопку зʼємки руками або перемкнути задачу. */
      autoShootStopped.add(it);
      try {
        const r = await post('/api/shoot-stop', { it });
        /* `stopped:false` — сервер не знайшов живого прогону (добіг саме між
           тактом опитування й натисканням). Мовчати про це не можна: людина
           натиснула «Стоп» і за відсутності слова вирішить, що зупинка не
           спрацювала, — а вона просто спізнилась. Позначку автозʼємки лишаємо:
           той, хто тиснув «Стоп», більше зʼємки не хотів. */
        if (!r.stopped) toast(t('shootStopTooLate', it));
      } catch (e) { tell(t('errShootStopFailed', e.message)); }
      return;
    }
    // Натиснув руками — це і є явна воля, знімаємо обидві позначки.
    autoShootStopped.delete(it);
    autoShootOff.delete(it);
    shootWithProgress(it);
  },

  /* Три дії нижче — Task 6 Плану B: палітра команд (`app/shell-palette.js`)
     називає їх `renpage`/`hidepage`/`delpage`, дослівно ті самі рядки
     дій, що прототипний `pageMenu()` контекстного меню (нижче) вже виконує
     кнопками «Перейменувати…»/«Сховати/показати в превью»/«Видалити
     сторінку». Тому тіла НЕ ДРУГА реалізація: обидва входи (меню рядка й
     палітра) кличуть ОДНІ Й ТІ САМІ функції `renamePage`/`togglePagePublish`/
     `deletePage`, оголошені нижче перед `pageMenu()`, — різниця лише в тому,
     ЯКУ сторінку їм назвати. Контекстне меню знає її з кліку (`pageId`
     аргумент), палітра — рівно ту, що зараз обрана (`pickedPage`), той самий
     принцип, за яким `BAR_ACTIONS.renit`/`dupit`/`delit` діють на
     `curIter()`, а не на аргумент виклику. */
  renpage: () => { if (pickedPage) renamePage(pickedPage); },
  hidepage: () => { if (pickedPage) togglePagePublish(pickedPage); },
  delpage: () => { if (pickedPage) deletePage(pickedPage); },
};

/** Одна делегація на весь контейнер панелі, той самий патерн, що на `bar`
 *  (Task 3). Правий клік по рядку — ОКРЕМИЙ слухач: `contextmenu` не
 *  `click`, і делегувати його разом означало б перевіряти тип події на
 *  кожному кліку. Викликається РІВНО ОДИН РАЗ — при першому створенні
 *  `#pages-panel` у `renderPanel()`, а не на кожен рендер: `innerHTML`
 *  переписує дітей, але сам контейнер (і його слухачі) лишається тим самим
 *  DOM-вузлом. */
function wirePanelEvents(el) {
  el.addEventListener('click', (ev) => {
    const target = ev.target.closest('[data-act]');
    if (!target || target.disabled) return;
    PANEL_ACTIONS[target.dataset.act]?.(target.dataset.val, target, ev);
  });
  /* Фільтр: кожен символ перемальовує ЛИШЕ дерево (`patchAroundFilter`), а під
     час IME-композиції не фільтруємо взагалі — незавершений символ не назва.
     Значення застосовуємо на `compositionend`. */
  el.addEventListener('compositionstart', (ev) => { if (ev.target.id === 'pp-filter') panelComposing = true; });
  el.addEventListener('compositionend', (ev) => {
    if (ev.target.id !== 'pp-filter') return;
    panelComposing = false;
    panelFilter = ev.target.value;
    renderPanel();
  });
  el.addEventListener('input', (ev) => {
    if (ev.target.id !== 'pp-filter' || panelComposing || ev.isComposing) return;
    panelFilter = ev.target.value;
    renderPanel();
  });
  /* Клавіатура дерева: ↑/↓ — сусідній видимий рядок (вибір і фокус, як клік),
     ← — згорнути або до батька, → — розгорнути, Enter — як клік. Лише коли
     фокус на САМОМУ рядку: кнопка «⋯», каретка й поле фільтра мають власні клавіші. */
  el.addEventListener('keydown', (ev) => {
    const row = ev.target.closest?.('.row[data-page]');
    if (!row || ev.target !== row || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    panelKeyNav(row.dataset.page, ev);
  });
  // клавіатурний фокус тримаємо, лише поки людина справді в дереві з клавіатури
  document.addEventListener('pointerdown', () => { panelKbFocus = null; }, true);
  el.addEventListener('focusin', (ev) => {
    const item = ev.target.closest?.('[role="treeitem"]');
    /* Фокус клавіатурою (Tab) на рядку — це і є клавіатурний фокус дерева: без
       запису стрілки стартували б не з того рядка, де стоїть фокус. Фокус від
       кліку (`:focus-visible` хибне) не рахуємо — його знімає pointerdown. */
    const kb = item && (item.matches?.(':focus-visible') ?? true);
    panelKbFocus = kb ? (item.dataset.page ?? null) : null;
  });
  el.addEventListener('contextmenu', (ev) => {
    const row = ev.target.closest('[data-page]');
    if (!row) return;
    ev.preventDefault();
    pageMenu({ x: ev.clientX, y: ev.clientY }, row.dataset.page);
  });
  wirePageDrag(el);
}

function panelKeyNav(rowId, ev) {
  const rows = panelRows();
  /* Поточний — ЗБЕРЕЖЕНИЙ клавіатурний фокус, а не вузол, на якому спрацювала
     подія: автоповтор клавіші може прийти до того, як перемальовка повернула
     фокус, і тоді `ev.target` застарів би — стрілка топталась би на місці. */
  const id = rows.some((r) => r.page.id === panelKbFocus) ? panelKbFocus : rowId;
  const f = rows.find((r) => r.page.id === id);
  if (!f) return;
  const kids = (f.page.children ?? []).length > 0;
  const open = !!panelFilter || expandedPages.has(id);   // під фільтром гілки розкриті примусово
  /* Стрілки переносять фокус і ВИБІР, але сторінку НЕ відкривають: відкриття —
     це `render()` із перезавантаженням рамки, і на кожне натискання автоповтору
     воно було б нестерпним. Відкриває Enter (як клік). Shift тягне діапазон від
     опори, не зрушуючи її. */
  const move = (target) => {
    if (!target) return;
    if (ev.shiftKey && panelAnchor) panelSel = new Set(rowRange(rows, panelAnchor, target) ?? [target]);
    else { panelSel = new Set([target]); panelAnchor = target; }
    panelKbFocus = target;
    renderPanel();
  };
  const flip = () => { panelKbFocus = id; PANEL_ACTIONS.toggle(id); };
  switch (ev.key) {
    case 'ArrowDown': move(stepRow(rows, id, 1)); break;
    case 'ArrowUp': move(stepRow(rows, id, -1)); break;
    case 'ArrowRight':
      if (kids && !open) flip();
      else if (kids) move(firstChildRow(rows, id));
      break;
    case 'ArrowLeft':
      if (kids && open && !panelFilter) flip();
      else if (f.parent && rows.some((r) => r.page.id === f.parent)) move(f.parent);
      break;
    case 'Enter': panelKbFocus = id; PANEL_ACTIONS.page(id); break;
    default: return;
  }
  ev.preventDefault();
}

/**
 * Перетягування рядків панелі — pointer-події (не HTML5 DnD): керований привид
 * і підказка «куди ляже / чому ні» біля курсора. Поріг 4px — клік без руху
 * лишається вибором. Зони рядка (`dropZone`): верх 25% — перед, середина —
 * всередину (лише контейнер), низ 25% — після; для стану 50/50. «Після»
 * розгорнутого контейнера з дітьми = перша дитина. Порожнє місце під деревом —
 * кінець кореня (у фокусі — кінець гілки).
 *
 * ⛔ Зміна вкладеності НІКОЛИ не тиха (свідома заміна межі з `page-order.js`):
 * «всередину» — рамка на весь рядок, «поруч» — лінія по краю; підказка
 * називає ціль; заборона каже причину. Куди саме — рахує `resolveDrop`
 * (`tree-actions.js` → `planMove`) тим самим правилом, що сервер.
 *
 * ⛔ Перемальовка (`renderPanel`) і прокрутка зсувають рядки під нерухомим
 * курсором: тому позицію курсора пам'ятаємо, підсвітку відновлюємо після
 * кожної перемальовки (`dragRepaint`) і прокрутки, а план при відпусканні
 * ЛІЧИМО НАНОВО з точки відпускання — кеш міг показувати вже неіснуючий рядок.
 *
 * Поза обсягом (свідомо): дотик (touch) — жест лише для миші/пера; автопрокрутка
 * біля краю панелі — довгий список тягнуть колесом.
 *
 * Делегація на корені панелі: рядки перемальовуються цілком, і слухачі на самих
 * рядках зникали б із кожною перемальовкою.
 */
let dragRepaint = null;   // хук для `renderPanel`: жест активний → відновити підсвітку
let dragActive = () => false;   // чи є жест (навіть до порогу руху): його ставить `wirePageDrag`
function wirePageDrag(el) {
  let d = null;          // {ids, x0, y0, cx, cy, on, pid, it, sig, openT, openId}
  dragActive = () => d !== null;
  let eatClick = false;  // клік, що завершує жест, не мусить ще й обрати рядок
  const mk = (id, cls) => document.getElementById(id)
    || Object.assign(document.body.appendChild(document.createElement('div')), { id, className: cls });
  const AIM = ['row--drop-before', 'row--drop-after', 'row--in', 'row--nope', 'panel-fill--drop'];
  const clearAim = () => el.querySelectorAll(`.${AIM.join(',.')}`).forEach((r) => r.classList.remove(...AIM));
  const hide = () => { document.getElementById('pp-ghost')?.remove(); document.getElementById('pp-tip')?.remove(); };
  const rowOf = (id) => el.querySelector(`[data-page="${CSS.escape(id)}"]`);
  const markDragged = () => { for (const id of d.ids) rowOf(id)?.classList.add('row--drag'); };
  const onEsc = (ev) => {
    if (ev.key !== 'Escape' || !d) return;
    // один Esc скасовує лише жест: не закриває заодно меню, палітру чи коментатор
    ev.preventDefault(); ev.stopPropagation();
    finish(false);
  };
  const onBlur = () => finish(false);
  const dragState = () => ({ expanded: expandedPages, filtering: !!panelFilter, focus: panelFocus });
  const hitAt = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const row = hit?.closest?.('#pages-panel [data-page]');
    if (row) {
      const r = row.getBoundingClientRect();
      return { kind: 'row', id: row.dataset.page, y, top: r.top, height: r.height };
    }
    return hit?.closest?.('.panel-fill') ? { kind: 'fill' } : null;
  };

  /* force — після перемальовки/прокрутки те саме «місце» вже інші вузли DOM. */
  const aim = (x, y, force = false) => {
    const hit = hitAt(x, y);
    const z = zoneOfHit(panelPages, hit, dragState());
    const sig = `${z.where}|${z.target}`;
    const tip = mk('pp-tip', 'drag-tip');
    tip.style.left = `${x + 14}px`; tip.style.top = `${y + 30}px`;
    if (!force && sig === d.sig) return;
    d.sig = sig;
    clearAim();
    const res = resolveDrop(panelPages, d.ids, hit, dragState());
    const all = flattenPages(panelPages);
    if (res.quiet) tip.style.display = 'none';
    else {
      const bad = !!res.plan?.err;
      const into = !bad && res.plan.parent ? all.find((r) => r.page.id === res.plan.parent)?.page.name : null;
      tip.textContent = bad ? t(errKey(res.plan.err) ?? 'treeErrNotFound') : into ? t('dropInto', into) : t('dropRoot');
      tip.className = `drag-tip${bad ? ' drag-tip--no' : ''}`;
      tip.style.display = '';
    }
    if (res.mark.row && res.mark.cls) rowOf(res.mark.row)?.classList.add(res.mark.cls);
    if (res.fill) el.querySelector('.panel-fill')?.classList.add('panel-fill--drop');
    // згорнутий контейнер розкривається при зависанні «всередину» 600 мс
    const f = hit?.kind === 'row' && all.find((r) => r.page.id === hit.id);
    if (res.where === 'inside' && f?.page.children?.length && !expandedPages.has(hit.id)) {
      if (d.openId !== hit.id) {
        clearTimeout(d.openT); d.openId = hit.id;
        d.openT = setTimeout(() => {
          if (d && d.openId === hit.id && picked === d.it) { expandedPages.add(hit.id); saveExpanded(); renderPanel(); }
        }, 600);
      }
    } else { clearTimeout(d.openT); d.openId = null; }
  };
  const repaint = () => { if (!d?.on) return; markDragged(); aim(d.cx, d.cy, true); };

  el.addEventListener('pointerdown', (ev) => {
    if (d?.on) return;                                      // другий вказівник посеред жесту
    if (ev.button !== 0) return;
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey) return;   // клік-вибір, не жест
    if (treeGate.busy) return;                              // запит у дорозі — рухати нічого
    const row = ev.target.closest?.('[data-page]');
    if (!row || ev.target.closest('button,input')) return;   // каретка, «⋯», фільтр — свої
    const id = row.dataset.page;
    d = { ids: panelSel.has(id) ? [...panelSel] : [id], x0: ev.clientX, y0: ev.clientY, cx: ev.clientX, cy: ev.clientY,
      on: false, pid: ev.pointerId, it: picked, sig: null };
  });
  el.addEventListener('pointermove', (ev) => {
    if (!d || ev.pointerId !== d.pid) return;
    d.cx = ev.clientX; d.cy = ev.clientY;
    if (!d.on) {
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 4) return;
      d.on = true;
      /* capture — лише ПІСЛЯ порогу: захоплений від pointerdown вказівник
         переносить ціль кліку на панель, і звичайний клік по рядку перестав би
         доходити до делегації `data-act`. */
      try { el.setPointerCapture(ev.pointerId); } catch { finish(false); return; }
      document.addEventListener('keydown', onEsc, true);
      window.addEventListener('blur', onBlur);
      dragRepaint = repaint;
      d.ids = topIds(panelPages, d.ids);
      markDragged();
      const first = flattenPages(panelPages).find((x) => x.page.id === d.ids[0]);
      mk('pp-ghost', 'drag-ghost').innerHTML = `${ico(first?.kind === 'folder' ? 'folder' : first?.kind === 'state' ? 'state' : 'page', 14)}<span>${esc(first?.page.name ?? '')}</span>${d.ids.length > 1 ? `<b>+${d.ids.length - 1}</b>` : ''}`;
    }
    const g = mk('pp-ghost', 'drag-ghost');
    g.style.left = `${ev.clientX + 14}px`; g.style.top = `${ev.clientY + 8}px`;
    aim(ev.clientX, ev.clientY);
  });
  // прокрутка не буває «bubbles» — слухаємо в capture; рядки поїхали під курсором
  el.addEventListener('scroll', (ev) => {
    if (d?.on && ev.target.classList?.contains('panel-body')) aim(d.cx, d.cy, true);
  }, true);
  const finish = async (commit, ev = null) => {
    const cur = d; d = null;
    if (!cur) return;
    dragRepaint = null;
    clearTimeout(cur.openT); clearAim(); hide();
    document.removeEventListener('keydown', onEsc, true);
    window.removeEventListener('blur', onBlur);
    el.querySelectorAll('.row--drag').forEach((r) => r.classList.remove('row--drag'));
    if (!cur.on) return;
    eatClick = true;
    /* Клік, що завершує жест, браузер шле лише коли pointerdown і pointerup на
       одному елементі; інакше прапор завис би й з'їв наступний справжній клік. */
    setTimeout(() => { eatClick = false; }, 0);
    /* План — з точки ВІДПУСКАННЯ, не з кешу руху (див. шапку). */
    const res = commit && ev ? resolveDrop(panelPages, cur.ids, hitAt(ev.clientX, ev.clientY), dragState()) : null;
    const plan = res?.plan ?? null;
    /* Ітерацію могли перемкнути посеред жесту: план лічили на старому дереві,
       тож у нову він не йде й розкриття не чіпає. */
    if (!shouldCommitDrop({ commit, plan, startIt: cur.it, currentIt: picked })) return;
    const r = await treePost('/api/page-move', { ids: plan.ids, parent: plan.parent, index: plan.index }, { it: cur.it });
    if (r && picked === cur.it) {
      // розкриваємо ціль лише ПІСЛЯ успішного переносу — відмова не лишає слід
      if (res.where === 'inside' || res.where === 'first') { expandedPages.add(res.target); saveExpanded(); }
      await loadPages(); render();
    }
  };
  el.addEventListener('pointerup', (ev) => finish(true, ev));
  el.addEventListener('pointercancel', () => finish(false));
  el.addEventListener('lostpointercapture', () => finish(false));
  el.addEventListener('click', (ev) => {
    if (eatClick) { eatClick = false; ev.stopPropagation(); ev.preventDefault(); }
  }, true);
}

/**
 * Позиціювання `.cv-ctx`: `position:fixed` із координатами від
 * `getBoundingClientRect()` — ТА САМА ідіома, що вже працює в колишнє меню пілюлі (прибране у фазі И)
 * (нижче). У прототипі це меню малюється дитиною рамки з `transform` на
 * предку (`docs/proto/shell.html`); у бою такого предка нема, а
 * `.panel-body` має `overflow:auto` й зрізала б `position:absolute` дитину —
 * звідси `fixed`, а не спроба повторити прототип буквально.
 *
 * Клемпінг — те, чого нема в колишнє меню пілюлі (прибране у фазі И)/старому `pageMenu`: обидва
 * відкривались лише правим кліком УСЕРЕДИНІ полотна, де вихід за край вікна
 * малоймовірний. Тут другий відкривач — кнопка «⋯» у панелі 246px (чи 46px
 * у рейці), і без клемпінгу меню поїхало б за правий (а в рейці й лівий)
 * край. Розмір міряємо ПІСЛЯ вставки в DOM — точніше за жорстко зашиту
 * константу прототипу (`W=230,H=210`, «на око»). */
function positionCtxMenu(el, { x, y }) {
  const maxX = Math.max(8, window.innerWidth - el.offsetWidth - 8);
  const maxY = Math.max(8, window.innerHeight - el.offsetHeight - 8);
  el.style.left = `${Math.min(Math.max(8, x), maxX)}px`;
  el.style.top = `${Math.min(Math.max(8, y), maxY)}px`;
}

// --- контекст-меню сторінки: перейменувати / сховати в превью / видалити ---
/**
 * Три тіла нижче — Task 6 Плану B: винесені з `pageMenu()` (де вони раніше
 * жили безіменними `onclick`), щоб палітра команд (`PANEL_ACTIONS.renpage`/
 * `hidepage`/`delpage`, `pickedPage` замість `pageId` контекстного меню)
 * кликала РІВНО ту саму дію, а не другу реалізацію поруч. Поведінка тут не
 * змінена — це чиста витяжка тіла з `onclick` у назване оголошення.
 */
async function renamePage(pageId) {
  const it = picked;                  // фіксуємо ДО await — див. «＋ стор.» у render()
  /* Поле — з ЧИННОЮ назвою (fb-22092026-31674a). Порожнє поле не показувало, що
     саме править дизайнер, а будь-яке «Гаразд» ЗАТИРАЛО назву. Ітерація свою
     назву в поле клала завжди (`renit`); сторінка — ні. `ask` сам виділяє
     значення, тож набір поверх замінює, а стрілка дає поправити частину. */
  const cur = flattenPages(panelPages).find((x) => x.page.id === pageId)?.page.name || '';
  const name = await ask(t('menuRenamePagePrompt'), cur);
  if (name === null) return;
  try { await post('/api/page-rename', { it, page: pageId, name }); await loadPages(); render(); }
  catch (e) { tellError(t('errTRenamePage'), e.message); }
}
/**
 * Переставити сторінку серед сусідів: `{delta: ±1}` із меню або `{index}` із
 * перетягування (fb-09092026-d4c51b). Одна дія на обидва входи — як
 * `renamePage` на меню й палітру: друга реалізація поруч розійшлася б.
 */
async function movePage(pageId, how) {
  const it = picked;                  // фіксуємо ДО await — див. «＋ стор.» у render()
  try { await post('/api/page-move', { it, page: pageId, ...how }); await loadPages(); render(); }
  catch (e) { tellError(t('errTMovePage'), e.message); }
}
/* Сторінку відкрили НЕ з панелі (посилання в макеті, Назад/Вперед/«Показати», кадр полотна, «Макет» із флоу чи проходу).
   Вибір панелі стосувався попередньої сторінки: він згортається до відкритої, як після старту. Інакше старий рядок лишався
   «вибраним», і команди дерева (`treeTarget`, `groupTargetIds`) діяли на нього, а не на відкриту сторінку. */
function selFollowsPage(id) {
  if (!id || id === pickedPage) return;   // та сама сторінка: вибір (зокрема ⌘-вибір кількох рядків) не чіпаємо
  panelSel = new Set();
  panelAnchor = id;
}
/** Вузол, на якому діє меню/палітра: єдиний вибраний, інакше відкрита сторінка. */
function treeTarget() {
  return pickTreeTarget(panelSel, pickedPage);
}
/** Загорнути вибране (або відкриту сторінку) у нову теку й одразу дати назву. */
async function groupSelection() {
  const it = picked;
  const ids = groupTargetIds(panelSel, pickedPage);
  if (!ids.length) return;
  const r = await treePost('/api/page-group', { ids, name: t('newFolder') }, { it });
  if (!r || picked !== it) return;
  panelSel = new Set([r.node.id]);
  panelAnchor = r.node.id;
  expandedPages.add(r.node.id); saveExpanded();
  await loadPages(); render();
  if (picked !== it) return;
  renamePage(r.node.id);              // той самий `ask`, що й для нової теки
}
async function ungroupNode(id) {
  const it = picked;
  if (!(await treePost('/api/page-ungroup', { id }, { it })) || picked !== it) return;
  panelSel.delete(id);
  await loadPages(); render();
}
/** На рівень вище: стати сусідом батька, одразу після нього. */
async function outdentNode(id) {
  const it = picked;
  const line = pathOf(panelPages, id);
  if (line.length < 2) return;
  const parent = line[line.length - 2];
  const grand = line.length > 2 ? line[line.length - 3] : null;
  const sibs = grand ? grand.children : panelPages;
  const r = await treePost('/api/page-move', { ids: [id], parent: grand ? grand.id : null,
    index: sibs.findIndex((n) => n.id === parent.id) + 1 }, { it });
  if (r && picked === it) { await loadPages(); render(); }
}
/** Стан ↔ сторінка; теку не чіпаємо (сервер однаково відмовить). */
async function toggleKind(id) {
  const it = picked;
  const f = flattenPages(panelPages).find((x) => x.page.id === id);
  if (!f || f.kind === 'folder') return;
  const r = await treePost('/api/page-kind', { id, kind: f.kind === 'state' ? 'page' : 'state' }, { it });
  if (r && picked === it) { await loadPages(); render(); }
}
/**
 * Дія над деревом: той самий `post`, плюс `it` і `rev`, плюс ОДНЕ місце, де
 * відмова стає зрозумілим текстом. 409 — дерево змінилось під панеллю
 * (Claude додав сторінку): перечитуємо й просимо повторити, а не мовчки
 * накладаємо дію на чужий стан. Повертає відповідь або null (відмова вже
 * показана).
 */
/* Замок запитів дерева — `treeBusyGate` (чистий, зі знятим замком і на винятку).
   Клас ставимо на живий вузол без перемальовки: перемальовка на початку й в
   кінці КОЖНОГО запиту скидала б фокус рядка й позицію скролу. */
const treeGate = treeBusyGate((on) => {
  const el = document.getElementById('pages-panel');
  el?.classList.toggle('panel--busy', on);
  if (el) { if (on) el.setAttribute('aria-busy', 'true'); else el.removeAttribute('aria-busy'); }
});
const TREE_TIMEOUT_MS = 15000;
/**
 * `opts.it` — ітерація, В ЯКІЙ людина вирішила діяти: якщо до виклику (діалог,
 * попередній крок циклу) вона вже змінилась, запиту НЕ буде — інакше id старої
 * ітерації лягли б у нову (`treePostNow` читає `picked` свіжим).
 */
async function treePost(path, body, opts = {}) {
  if (opts.it !== undefined && picked !== opts.it) return null;
  /* Дії над деревом не перекриваються: другий запит із ТИМ САМИМ rev дав би 409
     на наш же перший запис. Мовчки ігнорувати не можна — тост пояснює. */
  if (treeGate.busy) { toast(t('treeBusy')); return null; }
  lastTreeError = '';
  return treeGate.run(() => treePostNow(path, body, opts.it ?? picked, !!opts.quiet));
}
/* Текст останньої відмови: масова дія збирає його в ОДНЕ повідомлення (`quiet`
   крок не показує свого, бо оверлей один і скасував би підсумок). */
let lastTreeError = '';
async function treePostNow(path, body, it, quiet = false) {
  const say = (msg) => { lastTreeError = msg; if (!quiet) tell(msg); };
  /* Завислий запит тримав би замок вічно — обриваємо за 15 с. */
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TREE_TIMEOUT_MS);
  try {
    const r = await api(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ it, rev: panelRev, ...body }), signal: ctl.signal,
    });
    /* Успіх означає: файл не мінявся від rev клієнта, тож новий rev — стан
       після НАШОЇ ж дії. Без цього цикл дій (масове видалення) ловив би 409
       уже на другому запиті — власним же попереднім записом. */
    if (typeof r?.rev === 'string' && picked === it) panelRev = r.rev;
    return r;
  } catch (e) {
    if (e.name === 'AbortError') {
      /* Невідомо, чи сервер встиг записати: перечитуємо дерево й чесно кажемо. */
      if (picked === it) { await loadPages(); render(); }
      say(t('treeTimeout'));
      return null;
    }
    /* Дизайнер міг перемкнути ітерацію, поки дія летіла: «дерево змінилось»
       про дерево, якого він уже не бачить, — брехня, а `loadPages` перетер би
       стан нової ітерації. Відмову тоді просто ковтаємо (null). */
    if (e.status === 409) {
      if (picked === it) { await loadPages(); render(); say(t('treeStale')); }
      return null;
    }
    const key = errKey(e.code);
    say(key ? t(key) : t('errFailed', e.message));
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function togglePagePublish(pageId) {
  try { await post('/api/page-publish-toggle', { it: picked, page: pageId }); await loadPages(); render(); }
  catch (e) { tellError(t('errTPagePublish'), e.message); }
}
/* Видалення — ОДНА дорога для одного й багатьох вузлів (`deleteDialogModel`):
   питання зі списком того, що зникне (до 30 назв + «…і ще N»); «прибрати лише
   теку, вміст підняти» — лише для однієї цілі з дітьми. Скасування — нічого. */
async function deleteNodes(ids, { confirmed = false } = {}) {
  const it = picked;                  // фіксуємо ДО await — ідіома `freshen()`
  /* Зайнято — кажемо ДО діалогу: інакше людина підтвердила б видалення й
     втратила його на «дерево зайняте». */
  if (treeGate.busy) { toast(t('treeBusy')); return; }
  const model = deleteDialogModel(panelPages, ids);
  if (!model) return;
  let mode = 'all';
  if (model.kind === 'yesno') {
    if (!confirmed && !(await askYesNo(t('menuDeletePageConfirm'), { yes: t('menuDeleteYes'), danger: true }))) return;
  } else {
    const names = model.more ? [...model.names, t('delMore', model.more)] : model.names;
    const choices = [{ a: 'all', label: t('delAll'), danger: true }];
    if (model.unwrap) choices.unshift({ a: 'unwrap', label: t('delUnwrap') });
    const choice = await askChoice(t(model.titleKey, ...model.titleArgs),
      { details: names, choices, detailsLabel: t('delListLabel') });
    if (!choice) return;
    mode = choice;
  }
  /* Діалог міг тривати довго: ітерацію могли перемкнути, а дерево — змінити. */
  if (picked !== it) return;
  /* Відкрита сторінка зникне разом із предком; при `unwrap` — лише якщо вона САМА
     й є прибраним вузлом (вміст нащадків лишається). */
  const { done, stopped } = await runSequential(model.ids,
    async (id) => !!(await treePost('/api/page-delete', { page: id, mode }, { it, quiet: true })),
    { stillValid: () => picked === it });
  if (picked !== it) return;          // відповідь про іншу ітерацію не чіпає нинішню
  /* Відкрита сторінка зникла, коли серед ВИДАЛЕНИХ є її предок (режим `all`) або
     вона сама (`unwrap` прибирає сам вузол; вміст нащадків лишається). Рахуємо
     по `done`, а не по цілях: частково виконана дія не мусить скидати сторінку. */
  if (pickedPage && done.some((id) => (mode === 'all'
    ? pathOf(panelPages, pickedPage).some((n) => n.id === id) : id === pickedPage))) {
    pickedPage = null; pickedState = null;
  }
  const left = model.ids.filter((id) => !done.includes(id));
  panelSel = new Set(left);           // не видалене лишається виділеним
  const note = composeDeleteNote(t, { done: done.length, total: model.ids.length,
    why: lastTreeError, stopped });
  if (note) tell(note);
  await loadPages(); render();
}
const deletePage = (pageId) => deleteNodes([pageId]);

// Два входи до ОДНОГО меню: «⋯» рядка (`PANEL_ACTIONS.pagemenu`) і правий
// клік по рядку (`wirePanelEvents`) — спека Task 4, п.1: дія, досяжна лише
// правим кліком, недосяжна з клавіатури. `anchor` — вже порахована точка
// `{x,y}` у координатах вікна, а не подія: два виклики рахують її по-різному
// (кут кнопки проти курсора), і рахує це той, хто кличе, а не це меню.
function pageMenu(anchor, pageId) {
  document.getElementById('cv-ctx')?.remove();
  const m = document.createElement('div');
  m.id = 'cv-ctx';
  m.className = 'cv-ctx';
  const f = flattenPages(panelPages).find((x) => x.page.id === pageId);
  const kind = f?.kind ?? 'page';
  const multi = panelSel.size > 1 && panelSel.has(pageId);
  const ids = pageMenuItems({
    kind, multi, hasChildren: (f?.page.children ?? []).length > 0, hasParent: !!f?.parent,
    /* «Підняти/Опустити» — лише коли є куди: пункт, що на клік нічого не
       робить, обіцяв би дію, якої немає (та сама умова, що й у заголовка кадрів). */
    canUp: canMove(panelPages, pageId, -1), canDown: canMove(panelPages, pageId, 1),
  });
  const LABEL = {
    folder: kind === 'page' ? t('newWidgetFolder') : t('newFolder'),
    rename: t('menuRename'), group: t('menuGroup'), ungroup: t('menuUngroup'),
    up: t('menuMoveUp'), down: t('menuMoveDown'), out: t('menuOutdent'), focus: t('menuFocus'),
    kind: kind === 'state' ? t('menuToPage') : t('menuToState'),
    pub: t('menuTogglePublish'), delete: t('menuDeletePage'),
  };
  m.innerHTML = ids.map((a) => `<button data-a="${a}">${esc(LABEL[a])}</button>`).join('');
  document.body.appendChild(m);
  positionCtxMenu(m, anchor);
  // Клік повз ЗАКРИВАЄ, Escape ЗАКРИВАЄ (спека Task 4, п.3) — жодного з двох
  // не мав ані цей менюшник, ані колишнє меню пілюлі (прибране у фазі И) раніше: обидва рятував лише клік
  // повз. `setTimeout(…,0)` — щоб клік, який ВІДКРИВ меню, не долетів сюди й
  // не закрив його тієї ж миті.
  const close = () => {
    m.remove();
    document.removeEventListener('click', close);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  setTimeout(() => {
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
  }, 0);
  /* Не кожен пункт є в кожному меню (залежить від типу вузла) — прив'язуємо
     лише наявні. */
  const on = (a, fn) => { const b = m.querySelector(`[data-a="${a}"]`); if (b) b.onclick = () => { close(); fn(); }; };
  on('folder', () => { panelSel = new Set([pageId]); PANEL_ACTIONS.newfolder(); });
  on('rename', () => renamePage(pageId));
  on('group', () => { if (!multi) panelSel = new Set([pageId]); groupSelection(); });
  on('ungroup', () => ungroupNode(pageId));
  on('up', () => movePage(pageId, { delta: -1 }));
  on('down', () => movePage(pageId, { delta: 1 }));
  on('out', () => outdentNode(pageId));
  on('focus', () => PANEL_ACTIONS.focus(pageId));
  on('kind', () => toggleKind(pageId));
  on('pub', () => togglePagePublish(pageId));
  /* «Видалити» (етап В): для одного вузла без дітей меню саме стає питанням — підтвердження там, де дія.
     Тека з вмістом чи кілька вузлів — темна картка з переліком (`askChoice`), як було: перелік у меню не вміщається. */
  const delBtn = m.querySelector('[data-a="delete"]');
  if (delBtn) delBtn.onclick = (ev) => {
    const ids = multi ? [...panelSel] : [pageId];
    const model = deleteDialogModel(panelPages, ids);
    if (!model || model.kind !== 'yesno') { close(); deleteNodes(ids); return; }
    ev.stopPropagation();
    const name = f?.page.name || '';
    const titleKey = kind === 'state' ? 'cfmDelState' : (kind === 'folder' ? 'cfmDelFolder' : 'cfmDelPage');
    m.classList.add('cv-ctx--confirm');
    m.innerHTML = confirmHTML({ title: t(titleKey, name), yes: t('menuDeleteYes'), no: t('cfmNo'),
      yesAttrs: 'data-a="delyes"', noAttrs: 'data-a="delno"' });
    /* Клік усередині питання — не «повз»: інакше документний слухач закрив би меню раніше за кнопку. */
    m.addEventListener('click', (e) => e.stopPropagation());
    m.querySelector('[data-a="delno"]').onclick = () => close();
    m.querySelector('[data-a="delyes"]').onclick = () => { close(); deleteNodes(ids, { confirmed: true }); };
    positionCtxMenu(m, anchor);
    m.querySelector('.cfm-no')?.focus();
  };
}

// ===== Режим «Огляд» — bird-view холст (T-23) =====
/* Розміри кадру, зазори й поля смуги — у `canvas-geom.js`: ті самі числа міряють
   живі перевірки, і поки вони лежали тут, кожна зміна зазору червоніла в них
   «1376 !== 1480», ніби зламалась фіча. */
let cvx = 0, cvy = 0, cvscale = 1, cards = [];
/* Режим коментування коментатора полотна (етап 2 T-45): клік по кадру тоді —
   коментар, а не «відкрити кадр». Прапорець ставить сам коментатор (`armed`). */
let commentArmed = false;
/** Курсор прицілу полотна: клас + змінна `--cv-aim-cursor` на вузлі (CSS: `.cv-aim` / `.fv-host.fv-aim`); порожній `css` — зняти. */
function aimCursorOn(el, cls, css) {
  el.classList.toggle(cls, !!css);
  if (css) el.style.setProperty('--cv-aim-cursor', css); else el.style.removeProperty('--cv-aim-cursor');
}
/** Колбеки хоста коментатора полотна (панель коментарів — оболонки, 0.26.0): коментатор живе в цьому ж вікні й кличе приймач напряму.
 *  Спільні для кожного полотна (зараз лише «Огляд», `src = 'canvas'`; Т-В10b — ще й «Флоу»), `extra` перекриває чи доповнює. */
function commentsHost(src, extra = {}) {
  return {
    /* Скільки справа у вікні займає панель оболонки: композер коментатора не лягає під неї. */
    rightInset: () => (cmtOpen && !cmtEl.hidden ? cmtEl.getBoundingClientRect().width : (agentOpen && !agentEl.hidden ? agentEl.getBoundingClientRect().width : 0)),   // Т-В21: форма піна G не лягає під панель «Агент»
    /* Скільки знизу полотна перекриває острівець: форма піна й «Кілька» лягають над ним. */
    bottomInset: () => islandInsetOver(canvasEl.getBoundingClientRect()),
    /* Вигляд і мова форми піна — ті самі, що в рамці (0.35): токени `<body>` і підписи `t()`; провайдери — `__dcCmtTheme/__dcCmtLabels`. */
    theme: () => window.__dcCmtTheme(),
    labels: () => window.__dcCmtLabels(),
    /* `onReady` летить ВСЕРЕДИНІ `init()`, коли `ovc.layer` ще не присвоєно (присвоєння — після повернення з `init`):
       мікрозадача дає присвоїти, і `cmtLayer()` уже бачить шар (знімок, режим коментування при відкритій панелі). */
    onReady: () => queueMicrotask(() => onCommentsEvent(src, { ev: 'ready' })),
    /* 0.42: живий прототип — приціл на один коментар, чернетка піна, Tab міняє адресата; Enter надсилає. Стартового адресата дає `startAudience` (правило від стану панелі), вибір не памʼятається. */
    live: true,
    enterSends: true,
    /* Стартовий адресат ⌥-жесту (панель «Коментарі» відкрита — команда, інакше агент); приціл C/G/«+»/пігулки несе явного адресата. */
    startAudience: () => cmtStartAud(),
    /* ⌥-клік по кадру — пін без прицілу (власник 04.12: «⌥ всюди»), коли цей вид на екрані й клік нічий інший (`cmtGestureOk`). */
    gesture: () => cmtGestureOk(src === 'flow' ? 'flow' : 'overview'),
    onChange: (snapshot) => onCommentsEvent(src, { ev: 'change', snapshot }),
    onSelect: (id) => onCommentsEvent(src, { ev: 'select', id }),
    onMode: (on) => onCommentsEvent(src, { ev: 'mode', on: !!on }),
    ...extra,
  };
}
/** Аудиторії піна на полотні (поправки 11, 12, 20): без командного каналу — одна (чипів нема). Спільні для «Огляду» і «Флоу». */
const cmtAudiences = () => (noTeamComments() ? [] : [
  { id: 'local', label: t('audChipLocal'), icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR, private: true },
  { id: 'project', label: t('audChipTeam'), icon: 'comment', note: t('audChipTeamNote') },
]);
/** Коментатор полотна «Флоу» (Т-В10b): той самий `overviewComments` із гачками флоу-полотна. ЛІНИВИЙ — `ensureFlc()` піднімає його при ПЕРШОМУ вході
 *  у «Флоу» (інакше зайве сховище й підписка на кожен клієнт: квота egress); до того `flc === null`, а всі споживачі питають `flc?.…`. */
let flc = null;
/* Коментарі прямо на «Огляді» (T-45): comment-layer у режимі «полотно». Оболонка
   дає йому камеру, кадри й канал — пінів сама не малює (принцип 6 PRODUCT.md).
   Усі залежності — замикання, а не знімки: їх читають на кожному кадрі камери. */
const ovc = overviewComments({
  canvasEl,
  cam: () => ({ x: cvx, y: cvy, scale: cvscale }),
  cards: () => cards,
  cardW,
  picked: () => picked,
  channel: () => (noTeamComments() ? 'local' : 'dual'),
  frameKeyOf: (card) => frameKey(card.id, canvasW),
  shotOf: (card) => shotManifest.shots?.[frameKey(card.id, canvasW)] || null,
  camTo: (target) => { userMoved = true; camTo(target); },
  focusCard: (card) => {
    userMoved = true;
    camTo(focusBox({ x: card.x, y: card.y, w: cardW() },
                   { w: canvasEl.clientWidth, h: canvasEl.clientHeight }));
  },
  audiences: cmtAudiences,
  onCluster: clusterPanel,   // Т-В20b: те саме правило, що на «Флоу» (`ensureFlc`)
  onArmed: (on) => { commentArmed = !!on; canvasEl.classList.toggle('cv-commenting', commentArmed); },
  onAim: (css) => aimCursorOn(canvasEl, 'cv-aim', css),   // 0.42: курсор прицілу — пін стартового адресата
  /* Панель коментарів — оболонки (0.26.0): коментатор полотна живе в цьому ж вікні й кличе приймач напряму. */
  host: commentsHost('canvas'),
  offLabel: (n) => t('pinsOffFrame', n),
  fail: (e) => toast(t('toastOverviewCommentsDown', (e && e.message) || String(e))),
});
/* Ряди сіткового виду з їхніми підписами: `[{title, cards: [...]}]`. Модульна
   змінна, бо склад рядів знає лише `buildGridView`,
   а потрібен він і `relayoutAll` (де ряди перетворюються на координати й
   підписи), і `fitAll` (де з них береться габарит світу). */
let gridRows = [];
let userMoved = false;
/* Який світ зараз на полотні: `{task, it}`. Потрібен рівно для одного
   рішення — чи можна перенести камеру через перебудову. Переносимо ЛИШЕ в межах
   того самого світу: інша задача чи інша ітерація — це інші габарити
   й інша розкладка, і збережений там зум показував би порожнечу збоку від сітки
   замість роботи. `null` — полотна ще не будували або з нього вийшли (див.
   `applyMode`), тобто переносити нема чого. Виду в ключі нема: «Флоу» — окремий
   режим з власною камерою, а це полотно завжди сіткове.

   Задача в ключі ОБОВʼЯЗКОВА, і це не запас на майбутнє: id ітерацій ПЕР-ЗАДАЧНІ
   — `it1` є в кожній. Без неї перемикання задачі в «Огляді» нормалізує `picked` в
   `it1` НОВОЇ задачі, `camWorld.it === picked` виходить істинним, і камера
   переїжджає у світ чужої задачі (виміряно: зум 0.384 замість власного fit 0.229
   — дизайнер потрапляє в кадр, порахований для іншої роботи). Ключ мусить
   описувати світ ПОВНІСТЮ саме тут, бо будь-який новий шлях зміни задачі дістає
   захист безкоштовно, а обнулення в обробнику `#task-sel` було б черговим
   переліком місць, які треба не забути. */
let camWorld = null;

// ===== Інспектор: кнопка у смузі, сам оверлей — у iframe =====

/** API інспектора всередині макета, або null (макет ще не готовий / bare). */
function inspectorApi() {
  try { return frame.contentWindow?.CanvasInspector || null; } catch (e) { return null; }
}

/* ===== Тюнер: ручки в панелі, жива правка на макеті (Task 13+14) ===== */

/* Стан ТЮНЕРА — те, що дизайнер накрутив і що поїде Клоду пакетом
   рекомендацій. Живе ТУТ, у батьківському вікні, а не в документі макета:
   `applyMode` присвоює `frame.src` на кожному повному рендері (вище,
   `app.js:129`), тож будь-який клік, що перезавантажує рамку, тихо стер би
   всю роботу.
   ⛔ У МАКЕТ І В ШАР КОМЕНТАРІВ не пишеться нічого. На диск їде РІВНО пакет
   рекомендацій (`packageJSON` → `POST /api/tuner`, `saveTune`), і це окремий
   файл поруч із коментатором, а не всередині нього.
   Перезавантаження рамки стан не чіпає — і не мусить: інлайн-стилі, які воно
   знімає з макета, накладаються назад одразу після `load` (`reapplyTune`,
   Task 17). Доти це була відома межа Task 13/14: панель показувала правку,
   якої на макеті вже немає. */
let tuneState = emptyTune();

/**
 * Правки, які на ЦЬОМУ документі макета НЕ ЛЕЖАТЬ: список пар
 * `{selector, prop}`.
 *
 * ⛔ ЧОМУ ЦЕ НЕ В `tuner-model.js` І НЕ В ПАКЕТІ. Модель описує НАМІР
 * дизайнера — «цей блок, ця властивість, було/стало», — і рівно це їде на
 * диск і Клоду. «Лягло чи не лягло» наміром не є: це факт про ОДИН конкретний
 * документ, який щойно народився в рамці, і той самий пакет на сусідній
 * ітерації (чи після того, як Клод перепише сторінку) дасть іншу відповідь.
 * Поклади ми його в модель — він поїхав би у файл, тобто Клод читав би вчорашній
 * стан чужої вкладки як частину замовлення. Тому факт живе тут, помирає разом
 * із документом (`reapplyTune` перезбирає його на кожному `load`) і доїжджає
 * рівно до панелі — туди, де про нього питають очима.
 *
 * ⛔ І ПРАВКУ ВІН НЕ ПРИБИРАЄ. Не лягло — не означає «не було»: сторінку могли
 * переписати між двома відкриттями канваса, а замовлення дизайнера від цього
 * не зникає. Список лише дає панелі СКАЗАТИ про це замість малювати правку
 * так, ніби вона на екрані.
 *
 * Пари, а не ключ-рядок: другий формат ключа поруч із `elementKey` — це друга
 * реалізація тієї самої адреси, яка колись розійдеться з першою. Лінійний
 * пошук тут дешевий за побудовою: правок на сторінці — десятки.
 */
let tuneMissing = [];

const isMissing = (sel, prop) => tuneMissing
  .some((m) => m.selector === sel && m.prop === prop);

/** Правка лягла (або її більше немає) — факт про документ мусить це визнати.
 *  Без цього рядка панель бреше В ІНШИЙ БІК: дизайнер щойно крутнув ручку й
 *  побачив зміну, а поруч висить позначка «не лягло» з попереднього відкриття. */
function forgetMissing(sel, prop) {
  if (!isMissing(sel, prop)) return false;
  tuneMissing = tuneMissing.filter((m) => !(m.selector === sel && m.prop === prop));
  return true;
}

/* ⛔ ТУТ БІЛЬШЕ НЕМАЄ СТАНУ ПАНЕЛІ, і це головне, що T-39 прибрав із цього
   файла. Доти жили три поля — `inspTab` (яку вкладку тримає дизайнер),
   `inspModeWas` (останній бачений режим оверлея) і пара
   `inspFrameSeq`/`inspModeSeenAt` (покоління документа макета). Усі чотири
   існували заради ОДНІЄЇ умови: вкладок було три, режимів — два, тобто
   вкладка «Тюнер» не відповідала жодному режиму, мусила переживати
   перезавантаження рамки й при цьому не плутатись із «дизайнер натиснув M»
   (новий документ завжди починає з `cascade`, і без поколінь це виглядало
   однаково). Вміст тієї вкладки переїхав у підвал «Стилів» — умова зникла, і
   разом із нею зникла причина тримати друге джерело правди про те, що
   показано в панелі. Вкладка тепер і Є `CanvasInspector.mode`. */

/* Рядки ОСТАННЬОГО звіту, розкладені по властивостях. Звідси `setEdit` бере
   походження значення (`computed`, `raw`, токен, вирок, підказки). НЕ другий
   виклик `report()` у мить кручення: він порахував би каскад уже з накрученим
   інлайном і записав би в пакет сам тюнер замість джерела значення. */
let inspDecls = new Map();

/* Стан панелі властивостей. `inspSides` — дизайнер розкрив сторони відступів («окремо»); `inspOffAt` — курсор кола
   «N поза ДС» (скидається, коли вибрано інший елемент: `inspPinKey`); `inspScrub` — активне тягнення підпису. */
let inspSides = false;
let inspOffAt = -1;
let inspPinKey = '';
let inspScrub = null;

/** Сторінка як МЕЖА видимості правок: правка з «Головної» не сміє потрапити
 *  в пакет «Пошуку». Ключ збирається так само, як уже збирає `glpush`
 *  (`${picked}/${pickedPage}`) — другий спосіб назвати ту саму сторінку
 *  колись розійшовся б із першим. */
function tunePage() {
  if (!picked) return null;
  return pickedPage ? `${picked}/${pickedPage}` : picked;
}

/** Правки, записані на ЗАПІНЕНОМУ зараз елементі, або null.
 *  Ключ елемента рахує `elementKey` — рівно та сама функція, якою його рахує
 *  `setEdit` усередині моделі: друга реалізація ключа поруч із цією
 *  розійшлася б на першій же правці (докстрінг `elementKey`). */
function tuneEdits() {
  const api = inspectorApi();
  const page = tunePage();
  /* `identity()` БЕЗ властивості: тут потрібен лише ключ елемента (ланцюжок
     предків), а не переможець каскаду — тобто без `getComputedStyle` і без
     розбору каскаду (`pickWinner(declsFor(…))`, найдорожчої частини
     `identity(prop)`).

     ⚠️ «Обхід дерева» тут читалось як «вгору по предках», і це недоказувало:
     `ownText` має ФОЛБЕК — в елемента без власних текстових вузлів (а це
     будь-яка обгортка) він бере `el.textContent`, тобто весь текст піддерева.
     На запіненій кореневій обгортці це текст усієї сторінки, і кличеться воно
     на кожну перемальовку панелі ПІД ВКЛАДКОЮ КАСКАДУ (`rep` нижче) — тобто
     рівно там, де живуть ручки, і ~кожні 33мс, поки дизайнер тримає стрілку з
     автоповтором.

     ЗМІРЯНО 18.09.2026 живцем, на справжньому важкому лендингу (`bf360`, it6:
     712 вузлів, 18 839 символів тексту, 60 КБ розмітки), Chromium, по 2000
     викликів у пачці — бо `performance.now()` округлює до 0.1мс і один виклик
     виміряти неможливо взагалі:
       · найважча РЕАЛЬНА обгортка (252 вузли, 8 064 символи) — 0.033мс;
       · весь `body` сторінки (692 вузли, 18 839 символів) — 0.080мс;
       · лист із текстом — 0.004мс;
       · синтетика вдесятеро важча за найважчу справжню
         (6 930 вузлів, 188 390 символів) — 0.75мс.
     Для масштабу: на ТІЙ САМІЙ перемальовці `paintInsp` кличе `report()`, і він
     коштує 6.2мс — у 78 разів більше за найгірший реальний `identity()`.

     Тому кеша тут НЕМА і не треба: він зрізав би 1.3% того, що перемальовка
     витрачає й так, а купував би це новою поверхнею інвалідації — при тому, що
     ознаки мусять зніматись ДО першого інлайн-запису (див. `tuneSet`), і
     кешований пакет саме цю несучу умову й розмив би. Число нижче за поріг
     помітності: 0.08мс із бюджету 33мс — 0.24%. */
  const key = api ? elementKey(api.identity()) : null;
  if (!page || !key) return null;
  const elems = tuneState.pages[page];
  if (!elems || !Object.prototype.hasOwnProperty.call(elems, key)) return null;
  /* КОПІЯ, а не сам обʼєкт моделі: доліплюємо `missing` — факт про ЦЕЙ
     документ (`tuneMissing`), якого в моделі немає й не мусить бути. Модель
     їде на диск; позначка «не лягло» — ні. Копіюємо лише ту правку, якої це
     стосується: решта лишається тим самим обʼєктом, і зайвих алокацій на
     кожну перемальовку (а вона на кожен поворот ручки) не зʼявляється. */
  const out = {};
  for (const [prop, e] of Object.entries(elems[key].edits)) {
    out[prop] = isMissing(key, prop) ? { ...e, missing: true } : e;
  }
  return out;
}

/**
 * Накрутити одну властивість запіненого елемента: жива зміна на макеті +
 * запис у модель. Один шлях на всі ручки — стрілку, пікер і скидання.
 *
 * ⚠️ ПОРЯДОК ПЕРШИЙ, і він несучий. `identity(prop)` питаємо ДО того, як
 * `applyTune` напише інлайн-стиль. Інлайн ВИГРАЄ каскад, тож після першого ж
 * запису той самий виклик віддав би `selector: '[style]'` — і пакет радив би
 * Клоду правити атрибут, який щойно створив сам тюнер, замість правила, що
 * виграло насправді. Пастка тиха: усе працює, а в пакет їде неправда.
 *
 * ⚠️ ПОРЯДОК ДРУГИЙ. `tuneState` присвоюємо ДО `applyTune`: успішний
 * `applyTune` сам будить батька (`_tuned` → `_emit` → `paintBar` →
 * `paintInsp`), тобто панель малюється ВСЕРЕДИНІ цього виклику — і зі старою
 * моделлю намалювала б рядок без позначки «накручено». Відмову відкочуємо, і
 * панель тоді не чіпаємо взагалі: у полі лишається те, що дизайнер набрав.
 */
function tuneSet(prop, value, snap = null, opts = {}) {
  const api = inspectorApi();
  const decl = inspDecls.get(prop);
  const page = tunePage();
  if (!api || !decl || !page) return false;
  const ident = api.identity(prop);        // ⛔ ДО першого інлайн-запису
  if (!ident) return false;
  const key = elementKey(ident);
  const next = setEdit(tuneState, page, ident, decl, value, { snap });
  /* `setEdit` САМА прибирає правку, коли значення вернулось до початкового
     (звірка через `normalizeValue`, тобто `#FFF` і `#ffffff` — одне й те
     саме). Тоді й на макеті нічого не мусить лишитись: інакше в розмітці
     висів би інлайн, якого в пакеті вже немає. */
  const elems = next.pages[page];
  const kept = !!elems && Object.prototype.hasOwnProperty.call(elems, key)
    && Object.prototype.hasOwnProperty.call(elems[key].edits, prop);
  const was = tuneState;
  /* ⛔ ПОРЯДОК ТРЕТІЙ, і він той самий, що й у присвоєння `tuneState` вище:
     вдалий `applyTune` малює панель УСЕРЕДИНІ свого виклику, тож позначку «не
     лягло» треба зняти ДО нього — інакше дизайнер крутить ручку, бачить зміну
     на макеті й поруч читає, що її там немає. Відмову відкочуємо цілком: не
     лягло — позначка правдива. */
  const wasMissing = forgetMissing(key, prop);
  tuneState = next;
  if (!(kept ? api.applyTune(prop, value) : api.clearTune(prop))) {
    tuneState = was;
    if (wasMissing) tuneMissing = [...tuneMissing, { selector: key, prop }];
    return false;
  }
  /* Запис — ПІСЛЯ вдалого накладання і тільки після нього: пакет не сміє
     обіцяти Клоду зміну, якої дизайнер на макеті не побачив (браузер ковтає
     непридатне значення тихо, і саме тому `applyTune` віддає прапорець). */
  if (opts.save !== false) saveTune();
  return true;
}

/**
 * Записати кілька властивостей одним жестом: `[[prop, value, snap?], …]`. Пара полів (↔) — дві правки, матриця — дві,
 * «+» обведення — три. Запис пакета — ОДИН у кінці (`saveTune` зливає й так, але зайвий POST на кожну властивість
 * жодного сенсу не має). `save:false` — для скрабу: пакет пишеться лише на відпусканні.
 */
function tuneWrite(list, opts = {}) {
  const api = inspectorApi();
  const page = tunePage();
  const was = tuneState;
  const wasMissing = tuneMissing;
  const key = api && page ? elementKey(api.identity()) : null;
  const done = [];
  for (const [prop, value, snap] of list) {
    if (tuneSet(prop, value, snap || null, { save: false })) { done.push(prop); continue; }
    /* Дія атомарна: збій однієї властивості відкочує вже накладені в ЦІЙ дії — на макеті й у моделі. Інакше «+»
       обведення лишав би стиль без ширини, а пакет — обіцянку, якої дизайнер не побачив. Відкат — той самий
       `applyTune`/`clearTune`, що й у одиночного запису: правка, якої до дії не було, знімається, а що була — вертається. */
    const prior = (key && was.pages[page] && was.pages[page][key] && was.pages[page][key].edits) || {};
    for (const p of done) {
      if (Object.prototype.hasOwnProperty.call(prior, p)) api.applyTune(p, prior[p].to);
      else api.clearTune(p);
    }
    tuneState = was;
    tuneMissing = wasMissing;
    paintInsp();
    return false;
  }
  if (done.length && opts.save !== false) saveTune();
  return done.length > 0;
}


/* ===== Канал тюнера на диск (Task 16) ===== */

/* Чи йде зараз запис, і чи назбиралось нове, поки він ішов. Разом вони і є
   вся механіка збереження. */
let tuneSaving = false;
let tunePendingSave = false;

/**
 * Записати пакет на диск. Власник просив «записується ОДРАЗУ», тож кнопки
 * експорту тут немає: пише кожна правка й кожна літера записки.
 *
 * ⚠️ ЧОМУ БЕЗ ТАЙМЕРА (ні дебаунса, ні «запис у простої»), хоч стрілка з
 * автоповтором народжує правку кожні ~33мс. Таймер — це вікно, у якому остання
 * правка існує ТІЛЬКИ в памʼяті вкладки; закрий її всередині вікна — і
 * зникає саме той поворот ручки, на якому дизайнер зупинився, тобто рівно та
 * тиха брехня, від якої ця фіча й лікується. Ціна відмови від нього мала:
 * файл — кілька кілобайт, сервер свій і локальний, запис атомарний
 * (`atomic_write_json`).
 *
 * ⚠️ ЩО РОБИТЬ ЗЛИТТЯ (`tunePendingSave`), і це не оптимізація, а
 * КОРЕКТНІСТЬ. Без нього два поспіль повороти ручки дають два паралельні
 * POST, і порядок їхнього прибуття на сервер не гарантований нічим — старіший
 * пакет має повне право лягти ПОВЕРХ новішого, і на диску лишиться значення,
 * якого на екрані вже немає. Тут у польоті завжди рівно один запис, а все, що
 * назбиралось під час нього, зливається в ОДИН наступний.
 *
 * ⚠️ І ЧОМУ НАСТУПНИЙ ЗАПИС НЕ ГУБИТЬ ОСТАННЄ: пакет збирається В МИТЬ
 * ВІДПРАВКИ (`packageJSON(tuneState)` нижче), а не в мить постановки в чергу.
 * Тобто відкладений запис несе стан на момент відправки — найсвіжіший, який
 * існує. «Остання правка виграє» тут виходить за побудовою, а не щасливо.
 *
 * Пакет — ПОВНИЙ (без фільтра сторінки): на диску лежить уся робота над
 * задачею, і кожен елемент несе свою `page`. Сторінка — межа видимості у
 * ПАНЕЛІ, а не межа того, що поїде Клоду.
 *
 * Помилку ковтаємо мовчки, і це свідомо: сервер свій, падіння тут означає, що
 * канвас уже не працює цілком (смуга помилки покаже це голосніше), а тост на
 * кожну натиснуту стрілку зробив би роботу неможливою.
 */
/**
 * Підняти пакет із диска в памʼять — один раз, на старті канваса.
 *
 * ⛔ Не зручність, а умова того, щоб канал не ЗАТИРАВ. Пише він повний пакет
 * (`saveTune`), тож без цього читання перший же поворот ручки після ⌘R лягав
 * би на диск пакетом з однієї правки — тобто мовчки зносив би роботу, яку
 * дизайнер уважав збереженою. Це рівно та тиха брехня, від якої фіча й
 * лікується, лише з іншого кінця.
 *
 * Мовчазний `catch`: старого пакета могло не бути ніколи, а починати сесію з
 * повідомлення про порожній файл — гірше за тишу. Сервер на побитому файлі й
 * сам віддає `package: null`, не помилку.
 */
async function loadTune() {
  try {
    const r = await api('/api/tuner');
    if (r && r.package) tuneState = fromPackage(r.package);
    tuneRev = r ? (r.rev ?? null) : null;
  } catch (e) { /* немає пакета — і не мусить бути */ }
}

/* Ревізія файла пакета, поверх якої пише ЦЯ вкладка (`_tuner_rev`, `serve.py`).
   `undefined` — ще не читали: тоді пишемо без неї, як до появи ревізій, бо
   відмова без жодного прочитаного стану не мала б із чим звіряти. */
let tuneRev;

/**
 * Прийняти те, що лежить на диску, замість того, що в памʼяті вкладки.
 *
 * ⛔ fb-22092026-c11bff: Клод застосував пакет і очистив його, а вкладка далі
 * показувала «готово — чекає на Клода» і першим же записом клала старий
 * пакет назад. Тепер чужа зміна перемагає: макет після Клода однаково інший
 * (правки лягли в код), тож рамку перезавантажуємо — інлайн-стилі старого
 * пакета з неї зникають разом зі станом, з якого їх накладали.
 */
function adoptTune(pkg, rev) {
  tuneState = pkg ? fromPackage(pkg) : emptyTune();
  tuneRev = rev ?? null;
  inspDecls = new Map();
  render();
  agentRefresh();   // Т-В20: пакет змінила не ця вкладка (Клод очистив / сусідня вкладка) — картка `tuner` зникає чи зʼявляється разом із ним
}

async function saveTune() {
  agentRefresh();   // Т-В20 (правило 5): стан тюнера змінився (правка, «Надіслати Клоду», записка) — картка `tuner` і пігулка; запис на диск нижче
  if (tuneSaving) { tunePendingSave = true; return; }
  tuneSaving = true;
  try {
    const body = packageJSON(tuneState);
    if (tuneRev !== undefined) body.base_rev = tuneRev;
    const res = await fetch('/api/tuner', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 409) {
      /* Файл змінив хтось інший (Клод забрав пакет, або правила сусідня
         вкладка). Затерти його ми не маємо права, а тихо проковтнути відмову —
         означало б показувати дизайнерові правку, якої на диску немає. Тому
         беремо диск і КАЖЕМО, що останній поворот ручки не збережено. */
      const cur = await res.json();
      tunePendingSave = false;
      adoptTune(cur.package, cur.rev);
      tell(t('tuneTakenElsewhere'));
      return;
    }
    if (res.ok) tuneRev = (await res.json()).rev ?? null;
  } catch (e) { /* див. докстрінг: гучність тут дорожча за тишу */ } finally {
    tuneSaving = false;
    if (tunePendingSave) { tunePendingSave = false; saveTune(); }
  }
}

/**
 * Звірити пакет із диском, коли дизайнер ПОВЕРТАЄТЬСЯ у вкладку.
 *
 * Типовий шлях Клода: дизайнер натиснув «Надіслати Клоду», пішов у термінал,
 * Клод застосував і очистив пакет, дизайнер вернувся. Без цього читання панель
 * до перезавантаження показувала б пакет, якого вже немає. Звіряємо ревізію, а
 * не вміст: однакова ревізія — нічого не сталось, і рамку не чіпаємо.
 * Відмова, що прийде на запис (`saveTune`, 409), лишається другою лінією для
 * випадку, коли вкладка й не втрачала фокусу.
 */
async function syncTuneFromDisk() {
  if (tuneSaving || tuneRev === undefined) return;
  const seen = tuneRev;
  try {
    const r = await api('/api/tuner');
    /* ⛔ Поки ця відповідь летіла, вкладка могла сама записати поворот ручки —
       і тоді відповідь описує диск ДО нашого запису. Прийняти її означало б
       відкотити власну правку, тому звіряємо з ревізією НА СТАРТІ запиту. */
    if (tuneSaving || tuneRev !== seen) return;
    const rev = r ? (r.rev ?? null) : null;
    if (rev !== seen) adoptTune(r.package, rev);
  } catch (e) { /* сервер лежить — смуга помилки скаже про це голосніше */ }
}
/**
 * Те саме для дерева сторінок: Клод чи `bin/pages.py` могли переписати
 * `pages.json`, поки вкладка була в тіні, — без цього панель показувала б старе
 * дерево, а перша ж дія дала б `stale`. Звіряємо `rev`, а не вміст: той самий
 * rev — нічого не сталось, панель не чіпаємо. Рішення «чи можна» — чиста
 * `shouldRefreshPanel` (ДО запиту і ПІСЛЯ: за час запиту могли почати жест чи
 * запис, а підміна дерева посеред дії її зламала б).
 */
let panelRefreshing = false;
async function refreshPanelFromDisk() {
  /* Екран «Задачі» відкритий: сцена схована, а `render()` у «Огляді» запустив би
     `ovc.enter()` на полотні нульового розміру й автозʼємку невидимого. Вихід з
     екрана робить повний `render()` і наздожене все сам. */
  if (homeOpen) return;
  const it = picked;
  const quiet = () => ({ busy: treeGate.busy, dragging: dragActive(),
    askOpen: askUp() });
  if (panelRefreshing || !shouldRefreshPanel({ it, current: picked, ...quiet() })) return;
  panelRefreshing = true;
  try {
    const r = await api(`/api/iteration-pages?it=${encodeURIComponent(it)}`);
    if (!shouldRefreshPanel({ it, current: picked, ...quiet(), rev: r?.rev ?? '', seenRev: panelRev })) return;
    const before = pickedPage;
    // loadPages зводить вибір, фокус і відкриту сторінку з новим деревом (одне місце)
    await loadPages();
    if (picked !== it) return;
    // «Огляд» малює картки з дерева — без повного render() нова картка не зʼявиться
    if (mode === 'canvas' || pickedPage !== before) render(); else renderPanel();
  } catch (e) { /* сервер лежить — смуга помилки скаже про це голосніше */ }
  finally { panelRefreshing = false; }
}
window.addEventListener('focus', () => { syncTuneFromDisk(); refreshPanelFromDisk(); });
/* Свіжість локальних піни (Б2.1): Claude міг дописати їх на диск, поки вікно не мало фокуса. */
window.addEventListener('focus', cmtRefreshLocal);
/* «Перший запуск» (0.33.0): людина могла щойно виконати команду в терміналі — перепитати стан знімків, коли вікно знову у
   фокусі; лише поки знімати нема чим і не частіше разу на 5 с. */
window.addEventListener('focus', () => {
  const st = setupSt.data?.shots?.state;
  if (!st || st === 'ok' || st === 'unknown' || Date.now() - setupSt.at < 5000) return;
  ensureSetup(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { syncTuneFromDisk(); refreshPanelFromDisk(); }
});

/* ===== Автооновлення рамки (fb-01102026-309e3b) =====
   Опитуємо відбиток ВМІСТУ ітерації, поки вкладка видима й відкритий робочий
   вид. Рішення — `reloadStep` (тиша QUIET_MS, «в руках» → плашка). */
const STAMP_EVERY_MS = 2000;
let reloadState = null;

/* ===== Статус Клода (ідея 02.09.2026; острівець і бейдж — 12.10.2026; Visual v2 — стан у капсулі «Агент») =====
   Сервер віддає статус лише поки серцебиття від мода pipeline-band свіже (TTL у
   `serve.claude_view`), тож тут ми нічого не «знімаємо» — просто питаємо. Острівець
   оновлюється НА МІСЦІ (`paintIslandAgent`): жива область постійна, і текст стану
   переписується лише тоді, коли він справді змінився.
   ⛔ Опит іде і в ПРИХОВАНОМУ вікні: бейдж на іконці дивляться саме тоді, коли вікно
   канваса перекрите вікном Claude. Пропуск прихованих (як було до 1.54) заморожував
   би бейдж у старому стані — «працює» після того, як Клод зупинився. Запит легкий
   (удари — у памʼяті сервера; `tasks.json` читається, але він малий); у фоні Chrome
   сам рідшає таймери (до ~1 хв). */
const CLAUDE_EVERY_MS = 5000;
/** Останній застосований вид бейджа (`badgeFor`): API не смикаємо кожні 5 с. */
let claudeBadge = null;
function paintClaude(force = false) {
  paintIslandAgent();
  agmExternalSync();
  paintBadge(force);
}
/** Бейдж Dock: ЄДИНЕ місце, що його ставить (`badgeFor`: число запитів агентів, що чекають, інакше удар відкритої задачі). Другого письменника нема: опит запитів лише кличе це. */
function paintBadge(force = false) {
  const kind = badgeFor(claudeView, agmAsksTotal);
  if (force || kind !== claudeBadge) { claudeBadge = kind; applyBadge(navigator, kind); }
}
async function pollClaude() {
  let r;
  try { r = await api('/api/claude-status'); } catch (e) { r = null; }
  const next = r && r.state ? r : null;
  if (JSON.stringify(next) === JSON.stringify(claudeView)) return;
  claudeView = next;
  paintClaude();
}
/* Бейдж належить ЗАСТОСУНКУ, а не вікну: закрили одне вікно канваса — воно зняло
   бейдж за всіх. Решта вікон чує це й ставлять свій стан знову. */
const badgeChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('deai-canvas-badge') : null;
badgeChannel?.addEventListener('message', () => paintClaude(true));
/** Відповідь `/api/claude-statuses` → `{tasks, spaces}` або `null` (битий вміст — порожні мапи, а не виняток). */
function claudeStatuses(r) {
  if (!r || !r.tasks || typeof r.tasks !== 'object') return null;
  return { tasks: r.tasks, spaces: r.spaces && typeof r.spaces === 'object' ? r.spaces : {} };
}
/* Стан Claude на вкладках: один запит на всі задачі, лише коли відкрита хоч одна вкладка. Той самий таймер, що й `pollClaude`. */
async function pollClaudeAll() {
  /* Крапки на вкладках приховане вікно не бачить; `visibilitychange` опитує одразу, коли воно знову видиме. */
  if (document.visibilityState !== 'visible') return;
  if (!tabs.length) { if (claudeAll) { claudeAll = null; paintTabs(); } return; }
  let r; try { r = await api('/api/claude-statuses'); } catch (e) { r = null; }
  const next = claudeStatuses(r);
  if (JSON.stringify(next) === JSON.stringify(claudeAll)) return;
  claudeAll = next; paintTabs();
}
/* Запити агента режиму «Тут» (дозвіл чи питання чекають, поки дизайнер деінде): число — на бейдж Dock, ОДИН тост на опит. Крапку на вкладці вже світить серцебиття ходу `waiting`. Опит іде ЗАВЖДИ, і в
   прихованому вікні (бейдж дивляться саме тоді; `pollClaude` так само), і з однією вкладкою (хід живе й після закриття вкладки, запит може бути в іншому просторі): `GET asks` вузол агента створює ліниво й
   дешево. Лише тост — тільки коли вікно видиме. Текст запиту в тост не йде. «Відкрити» — лише для задачі цього ж простору. Запит ПОТОЧНОЇ задачі тосту не дає лише поки його картка перед очима (`agmCardVisible`). */
const ASK_TOAST_MS = 10 * 60 * 1000;
const AGM_NOTE_MS = 20000;
/** DS-тост із хрестиком: запит чи підсумок оновлення важливі, 4 с мало (як `pollAgentShow`, а не однорядковий `toast`). */
function agmNote(text, action = null, onAction = () => {}, ms = AGM_NOTE_MS) {
  return showToast(dsToastHost(), { text, action, closeLabel: t('agShowClose'), ms, onAction });
}
/** Назва задачі запиту: вкладка, список задач цього простору, картки «Задач»; чужий простір чи невідома задача — порожньо (сирий id не показуємо). */
function agmAskTitle(a) {
  const mine = a.space === (spaceNow()?.id ?? '');
  if (!mine) return '';   // назву шукає лише поточний простір: вкладки чи списки чужого простору не читаємо
  const hit = tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)
    || (curTaskList?.tasks || []).find((x) => x.id === a.task) || (homeData?.mine || []).find((x) => x.id === a.task);
  return typeof hit?.title === 'string' ? hit.title.trim() : '';
}
/** Картка запиту поточної задачі видима, коли панель відкрита на «Тут» цієї задачі й лише для чату, який вона показує (`chat` у запиті до `askToasts`). Закрита панель, «Зовні» чи інший екран картки не показують: тоді тост потрібен і для відкритої задачі. */
function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen && agmAllowed() && !!agm && agm.way() === 'inside'; }
/** Тост про запит стоїть, доки хоч один із його запитів відкритий (`agmAsksOpen`) і не на екрані: відповіли деінде, хід спинили чи агент тієї задачі зʼявився — зникає. */
function agmAskToastDrop() {
  if (!agmAskToast) return;
  const here = agmCardVisible() && agentOpen ? `${spaceNow()?.id ?? ''}/${currentTaskId}/` : null;
  if (agmAskToast.keys.some((k) => agmAsksOpen.has(k) && !(here && k.startsWith(here)))) return;
  agmAskToast.handle?.dismiss(); agmAskToast = null;
}
async function pollAgentAsks() {
  if (spacesResp?.off || !spaceNow()) return;   // без шару просторів чи простору агентних чатів не буває (`agmAllowed()` потребує шляху простору): опит був би чистим шумом, а A3 живий тест 28 забороняє будь-який `/api/agent/`. `spacesResp` сам може бути порожнім на сторінці, відкритій прямо на задачі, тож шар «вимкнений» лише коли це відомо, а простір береться з `spaceNow()`
  if (agmUiStale) return;
  const seq = ++agmAsksSeq;
  let r;
  try { r = await agmClient.machineGet('asks'); } catch (e) { agmUiDead(e); return; }
  if (seq !== agmAsksSeq) return;
  const asks = Array.isArray(r?.asks) ? r.asks : [];
  agm?.setAsks(asks);
  agmAsksOpen = new Set(asks.map((a) => `${a?.space}/${a?.task}/${a?.request}`));
  agmAskToastDrop();
  paintIslandAgent();                  // слово «Чекає» — з самого опиту
  const total = asksByTask(asks, null).total;
  if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }
  if (document.visibilityState !== 'visible') return;
  const sp = spaceNow()?.id ?? '';
  const out = askToasts(asks, agmCardVisible() ? { space: sp, task: currentTaskId, chat: agentOpen ? null : agm.state.chatId || '' } : null, agmAskSeen);   // панель показує запити всіх розмов задачі, картки над острівцем — лише розмови «Чату»
  agmAskSeen = out.seen;
  const plan = askToastPlan(out.fresh, { here: sp, titleOf: agmAskTitle });
  const want = plan?.go ? out.fresh.find((a) => a.space === sp && a.task === plan.go)?.chat : null;
  if (plan) agmAskToast = { keys: out.fresh.map((a) => a.key), handle: agmNote(t(plan.key, plan.arg), plan.go ? t('agmAskGo') : null, () => agmGoToAsk(plan.go, want), ASK_TOAST_MS) };
}
/** «Відкрити» з тоста: задача, а в ній — та розмова, що питає (вона може бути не поточною). */
function agmGoToAsk(task, chat) {
  if (chat) {
    if (agm && agm.key === `${spaceNow()?.id}|${task}`) agm.openChat(chat);
    else agmWant = { key: `${spaceNow()?.id}|${task}`, chat };
  }
  BAR_ACTIONS.tab(task);
}
/** ПЕРШИЙ опит — щойно простір відомий, а не за п'ять секунд. Виклик на старті модуля нічого не знає (`spacesResp` і `curTask` ще порожні, шлюз `pollAgentAsks` його завжди відкидає), тож перша правда — одразу після першого `render()` сторінки (ланцюг старту). Один раз; потім — інтервал і `visibilitychange`. Дві відповіді поспіль не дублюють тост: номер опиту відкидає ту, що спізнилась, а `askToasts` знає вже показане. */
function agmAsksFirstPoll() {
  if (agmAsksFirst || spacesResp?.off || !spaceNow()) return;
  agmAsksFirst = true;
  pollAgentAsks();
}
/* Нові командні на ІНШИХ вкладках (поправка 17): лише вкладки поточного простору, крім активної (її рахує острівець), лише
   коли вікно видиме; одразу при зміні складу вкладок (`saveTabs`) і на `focus`, далі раз на 90 с. Маркер «бачив» — той самий,
   що в острівця. Маркер-основу пишемо ЛИШЕ з відповіді `supported:true`: впала/відсутня команда не мусить лишити порожній
   маркер, після якого кожен коментар колеги став би «новим». */
const NEWS_EVERY_MS = 90000;
async function pollTabNews(force = false) {
  if (document.visibilityState !== 'visible') return;
  const now = Date.now();
  /* focus / visibilitychange / таймер — не частіше разу на 30 с; зміна складу вкладок чи активної задачі — `force`. */
  if (!force && now - newsLastAt < 30000) return;
  if (newsBusy) { newsAgain = newsAgain || (force ? 'force' : true); return; }
  newsLastAt = now;
  newsBusy = true;
  try {
    const sp = spaceNow()?.id ?? null;
    const next = {};
    for (const x of tabs) {
      if (x.id === currentTaskId || (x.space ?? null) !== sp) continue;
      let r = null;
      try { r = await api(`/api/comment-news?task=${encodeURIComponent(x.id)}`); } catch (e) { r = null; }
      /* `error` при supported:true — команда впала (квота/мережа): порожній список НЕ основа, інакше після одужання усе «нове». */
      if (!r || !r.supported || r.error || !Array.isArray(r.items)) continue;
      /* Два маркера, як у `cmtSeenSet` (0.35): головний `dc-seen:` і відповідей `dc-seen-r:`; «бачене» — їх обʼєднання, інакше
         відповідь агента в проєкті без команди (її бачив відкритий вид, а головного маркера немає) висіла б «новою» вічно. */
      const key = seenKey(sp, x.id), rkey = replySeenKey(sp, x.id);
      let seen = loadSeen(key), rseen = loadSeen(rkey);
      /* Як `cmtSeenSet`: ГОЛОВНИЙ маркер — «команда жива», його пишемо лише з відповіді, де `recent` модуля справді опитано без
         помилки (`team`); інакше (проєкт без команди, зламаний модуль) основа — маркер відповідей, а головний лишається
         незаданим: коли команда зʼявиться чи оживе, її коментарі не мусять усі стати «новими». */
      if (!seen && r.team) {
        /* є лише маркер відповідей — основа командних БЕЗ відповідей, щоб відповідь після останнього погляду лишилась новою */
        seen = baseline(rseen ? r.items.filter((c) => !c.parent) : r.items); saveSeen(key, seen);
      } else if (!seen && !rseen) { rseen = baseline(r.items); saveSeen(rkey, rseen); }
      const n = countNew(r.items, new Set([...(seen || []), ...(rseen || [])]), myName());
      if (n && x.id !== currentTaskId) next[x.id] = n;
    }
    /* Простір перемкнули, поки ішов опит: чужі числа не малюємо (новий опит уже в черзі від paintTabs). */
    if (sp !== (spaceNow()?.id ?? null)) return;
    if (JSON.stringify(next) !== JSON.stringify(tabNews)) { tabNews = next; paintTabs(); }
  } finally {
    newsBusy = false;
    if (newsAgain) { const f = newsAgain === 'force'; newsAgain = false; pollTabNews(f); }
  }
}
setInterval(pollTabNews, NEWS_EVERY_MS);
/* Окремий слухач (не в наявних `focus`: їх приколюють регекс-охоронці). */
window.addEventListener('focus', () => { pollTabNews(); });
setInterval(pollClaude, CLAUDE_EVERY_MS);
setInterval(pollClaudeAll, CLAUDE_EVERY_MS);
setInterval(pollAgentAsks, CLAUDE_EVERY_MS);
/* Старт: спершу ЗНЯТИ бейдж, що міг лишитись від упалого вікна (`pagehide` тоді не
   прийшов), — інакше перший опит з «нічого» дорівнював би початковому `null`, і
   застарілий бейдж висів би, поки статус не зміниться. Потім — перший опит одразу. */
paintClaude(true);
agmPoller.kick();
pollClaude();
pollClaudeAll();
pollAgentAsks();
/* Оновлення інструмента: перший знімок одразу, ще один — коли сервер вже встиг першу перевірку тегів (вона стартує за кілька секунд
   після запуску; без цього пігулка зʼявилась би лише за півгодини), далі раз на півгодини. Сам remote питає сервер, не вкладка. */
loadWhatsNew();
pollUpdate();
setTimeout(pollUpdate, 20000);
setInterval(pollUpdate, UPDATE_POLL_MS);
/* Повернулись до вікна — правду одразу, не через 5 с; бейдж — ще раз, якщо система
   його скинула. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { paintClaude(true); pollClaude(); pollClaudeAll(); pollTabNews(); pollAgentAsks(); }
});
/* Прихована вкладка теж пише відкладені чернетки: Safari не завжди шле `pagehide` при вивантаженні вкладки (F-5). */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') agmDraftStore.flush({ keepFlying: true }); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') agmContextStore.flush({ keepFlying: true }); });   // чипи тієї ж відправки
/* Вікно закрили — опитувати більше нікому, і бейдж без нагляду брехав би. Решту вікон
   канваса про це сповіщаємо: бейдж спільний, вони поставлять його знову. */
addEventListener('pagehide', () => {
  agmDraftStore.flush({ keepFlying: true });   // відкладені записи чернеток (300 мс) не мають пропасти разом зі сторінкою; текст відправки в дорозі — теж (F-3)
  agmContextStore.flush({ keepFlying: true });   // і чипи тієї ж відправки
  claudeBadge = 'none';
  applyBadge(navigator, 'none');
  badgeChannel?.postMessage('gone');
});
/* Сторінку повернули з bfcache — бейдж знято на pagehide, а відповідь сервера та
   сама, тож `pollClaude` його б не повернув. Опитуємо й одразу: `claudeView` у
   відновленої сторінки може бути годинної давнини. */
addEventListener('pageshow', (e) => { if (e.persisted) { paintClaude(true); pollClaude(); pollClaudeAll(); } });
/* Звіт вкладки «що відкрито» (план А підключення агентів, `view-report.js`): з нього сервер пише агентові, що бачить дизайнер.
   Без `api()`: ні тостів, ні префікса задачі; збій мовчить — наступний тік чи звіт спробує знову. На `pagehide` — `sendBeacon`
   з `text/plain` (тип без preflight; сервер читає JSON за тілом), без нього — `fetch` з `keepalive`. */
const viewPost = (b) => fetch('/api/view-state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), keepalive: true }).catch(() => {});
const viewReport = createViewReporter({
  getLoc: curLoc,
  isVisible: () => document.visibilityState === 'visible',
  tab: makeTabId(),
  send: viewPost,
  beacon: (b) => {
    let sent = false;
    try { sent = navigator.sendBeacon('/api/view-state', new Blob([JSON.stringify(b)], { type: 'text/plain;charset=UTF-8' })); } catch (e) { sent = false; }
    if (!sent) viewPost(b);
  },
});
setInterval(() => viewReport.tick(), VIEW_TICK_MS);
document.addEventListener('visibilitychange', () => viewReport.tick());
addEventListener('pagehide', () => viewReport.leave());
/* «Показати дизайнерові місце» (план Б підключення агентів): агент кладе прохання (`POST /api/agent-show`), видима вкладка
   забирає його тим самим тіком і показує тост DS із кнопкою «Показати» й ×; перехід — лише кліком. Кожне прохання — один тост на
   вкладку. Тост живе, поки живе прохання на сервері (`agent_show.TTL_S`, 10 хв), чи доки його не закрили або не замінило наступне:
   прохання агента не зникає, поки дизайнер дивиться деінде. */
const showSeen = new Set();
const SHOW_TOAST_MS = 10 * 60 * 1000;
/** Ведучий тостів DS в оболонці — одна жива область на сторінку; ставиться з першим тостом DS. */
function dsToastHost() {
  let host = document.querySelector('.ds-toasts');
  if (!host) {
    document.body.insertAdjacentHTML('beforeend', toastHostHTML());
    host = document.body.lastElementChild;
  }
  return host;
}
async function pollAgentShow() {
  const sp = spaceNow()?.id;
  if (document.visibilityState !== 'visible' || !sp) return;
  let s = null;
  try { s = (await (await fetch(`/api/agent-show?space=${encodeURIComponent(sp)}`)).json()).show; } catch (e) { return; }
  if (!s || showSeen.has(s.id)) return;
  showSeen.add(s.id);
  showToast(dsToastHost(), { text: t('agShow', s.it, s.page_name || ''), action: t('agShowGo'), closeLabel: t('agShowClose'),
    ms: SHOW_TOAST_MS, onAction: () => agentShowGo(s) });
}
async function agentShowGo(s) {
  const page = s.page || (s.task === currentTaskId && s.it === picked ? pickedPage : null);
  await navigating(() => goTo({ ...curLoc(), t: s.task, it: s.it, p: page, st: null, h: null, m: null }));
  if (s.comment && picked === s.it) goToComment(s.comment, { it: s.it, page: pickedPage });
  if (s.selector) flashSelector(s.selector, s.it, pickedPage);
}
/** Контур, яким агент показує елемент: той самий, що спалах `cl-el-flash` коментатора, але інлайном — коментатора в кадрі може
   й не бути (сторінка без коментарів). */
const SHOW_OUTLINE = '3px solid #FBBC55';
/** Обвести елемент макета на 2 с; не знайшовся — `missed()`, а без нього тихо. */
function flashSelector(sel, it, page, missed) {
  return findAndFlash(sel, { doc: () => frame.contentDocument, here: () => picked === it && pickedPage === page, flash: (el) => flashElement(el, SHOW_OUTLINE), missed });
}
setInterval(pollAgentShow, VIEW_TICK_MS);
/** Чи є в рамці щось, що перезавантаження знищило б: відкритий інспектор
 *  (запінений елемент) або набір коментаря. Не можемо подивитись — вважаємо,
 *  що є: зайва плашка дешевша за знищений текст. Стан тюнера живе тут, у
 *  батьківському вікні, і переживає перезавантаження сам (`reapplyTune`). */
function frameHeld() {
  try {
    if (inspectorApi()?.on) return true;
    const host = frame.contentDocument?.querySelector('[data-comment-layer]');
    return !!host?.shadowRoot?.querySelector('.compose');
  } catch (e) { return true; }
}
/** Точки «Змінено щойно» — НА МІСЦІ, без `renderPanel()`. Повна перемальовка
 *  кожні 2 с, щойно Клод правив сторінку, рвала б жест у панелі й скидала фокус
 *  рядка (так і впав живий тест panel-click під навантаженням). Наступний
 *  справжній `renderPanel()` намалює ті самі точки з `recentPages` сам. */
function paintRecentDots() {
  for (const row of document.querySelectorAll('#pages-panel [data-page]')) {
    const want = recentPages.has(row.dataset.page);
    const dot = row.querySelector('.row-recent-dot');
    if (want && !dot) {
      const s = document.createElement('span');
      s.className = 'row-recent-dot';
      s.title = t('pageRecent');
      row.querySelector('.row-name')?.after(s);
    } else if (!want && dot) {
      dot.remove();
    }
  }
}

/** Перезавантажити ЛИШЕ документ рамки. Не `render()`: той перебудовує смугу й
 *  панель і присвоює `frame.src`, а потрібен тільки новий макет.
 *  Прокрутку НЕ відновлюємо руками: `location.reload()` зберігає її сам — живий
 *  тест B лишався зеленим і без власного `scrollTo` (мутація 02.10.2026), тож
 *  такий рядок охороняв би лише себе. Фолбек `src` прокрутку губить — він на
 *  випадок, коли до документа рамки не дістатись. */
function reloadFrame() {
  try { frame.contentWindow.location.reload(); } catch (e) { frame.src = frame.src; }
}
frame.addEventListener('load', () => dropNotice('frame-changed'));
/* Картка «Що змінилось» (C2): обидві картинки — з чистого прихованого кадру; тут лише те, що відкрито, відбиток, журнал ходу й запис. */
const turnShot = createTurnShot({
  page: () => {
    if (mode === 'canvas' || homeOpen || !picked || !currentTaskId) return null;
    try {
      const win = frame.contentWindow;
      return win?.document?.body ? { space: spaceNow().id, task: currentTaskId, it: picked, page: pickedPage || '', win } : null;
    } catch (e) { return null; }
  },
  stamp: async (e) => (await api(`/t/${encodeURIComponent(e.task)}/api/it-stamp?it=${encodeURIComponent(e.it)}`))?.stamp,
  turnStamps: (e) => agmClient.taskGet(e.task, `turn?chat=${encodeURIComponent(e.chat)}&turn=${encodeURIComponent(e.turn)}`),
  post: (e, body) => agmClient.taskPost(e.task, 'picture', body),
  pictureData: async (e) => {
    const res = await fetch(`/t/${encodeURIComponent(e.task)}/api/local-shots/chg-${e.turn}-b.jpg`);
    if (!res.ok) throw Object.assign(new Error('not-found'), { code: res.status === 404 ? 'not-found' : 'away' });
    const blob = await res.blob();
    return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });
  },
  frames: createShotFrames({ win: window }),                      // знімають на іншому імені сервера: для браузера це інший сайт
  visible: () => document.visibilityState === 'visible',
  space: () => spaceNow()?.id ?? null,
  report: (n) => { document.body.dataset.turnPairs = String(n); },        // скільки пар ще чекають (видно живому тесту й у DevTools)
});
setInterval(() => { turnShot.tick(); }, STAMP_EVERY_MS);
setInterval(agmShotMarks, STAMP_EVERY_MS);       // бейдж і клікабельність картинки: перехід на іншу сторінку чат не перемальовує
setInterval(async () => {
  if (!shouldPollStamp({ mode, picked, visible: document.visibilityState === 'visible', home: homeOpen })) return;
  const it = picked, pg = pickedPage || '';
  let r;
  try { r = await api(`/api/it-stamp?it=${encodeURIComponent(it)}`); } catch (e) { return; }
  if (picked !== it || (pickedPage || '') !== pg || mode === 'canvas') return;
  /* «Де саме міняє»: сторінки, чиї файли змінились за 2 хв (сервер рахує з диска). */
  const rec = new Set(Array.isArray(r?.recent) ? r.recent : []);
  recentAt = Date.now();
  if (rec.size !== recentPages.size || [...rec].some((id) => !recentPages.has(id))) {
    recentPages = rec;
    paintRecentDots();
    paintIslandAgent();
  }
  const step = reloadStep(reloadState, { it, page: pg, stamp: r?.stamp, now: Date.now(), held: frameHeld() });
  reloadState = step.state;
  if (step.action === 'reload') reloadFrame();
  else if (step.action === 'notice') {
    notice('frame-changed', t('frameChanged'),
      [{ act: 'reload', label: t('frameReload'), run: () => { dropNotice('frame-changed'); reloadFrame(); } }]);
  }
}, STAMP_EVERY_MS);

/**
 * Скинути ОДНУ правку зі списку вкладки «Тюнер».
 *
 * ⚠️ Чому це не `tuneSet(prop, edit.from)`, як робить хрестик у рядку звіту:
 * той шлях крутить ЗАПІНЕНИЙ елемент, а на вкладці тюнера не запінено нічого —
 * дизайнер дивиться в список, а не на макет. Тому елемент адресується ключем
 * (`selector` пакета), а інлайн знімається `clearBySelector` — тим самим, чим
 * його зніме перезавантаження рамки.
 *
 * Модель ПЕРША, макет другий, і порядок тут протилежний до `tuneSet` навмисно:
 * там `applyTune` може відмовити (браузер не прийняв значення), і відкочувати
 * доводиться модель. ЗНЯТТЯ не відмовляє: властивості, якої немає, немає і
 * після `removeProperty`. Єдине, чого `clearBySelector` не може, — знайти
 * елемент, якого вже немає в документі; і тоді правку все одно треба прибрати
 * зі списку, інакше вона висітиме там вічно.
 */
function tuneDrop(selector, prop) {
  const page = tunePage();
  if (!page) return;
  const next = clearEdit(tuneState, page, selector, prop);
  if (next === tuneState) return;         // такої правки немає — нічого не сталось
  tuneState = next;
  /* Правки немає — немає й факту про те, що вона не лягла: інакше позначка
     пережила б власний рядок і чекала б на правку з тим самим імʼям. */
  forgetMissing(selector, prop);
  inspectorApi()?.clearBySelector(selector, prop);
  saveTune();
  paintInsp();
}

/** Скинути ВСЕ накручене на цій сторінці. Записка лишається: вона про задачу
 *  цілком, а не про правки, і губити її разом із ними було б несподіванкою
 *  (про це прямо каже й питання підтвердження). */
async function tuneDropAll() {
  const page = tunePage();
  const elems = page ? tuneState.pages[page] : null;
  if (!elems) return;
  /* Перелік знімаємо ДО запитання: поки відкрите вікно підтвердження, дизайнер
     може крутити далі (воно не модальне для макета), і скидати треба рівно те,
     що було показано в списку, який він бачив. */
  const todo = [];
  for (const el of Object.values(elems)) {
    for (const prop of Object.keys(el.edits || {})) todo.push([el.selector, prop]);
  }
  if (!todo.length) return;
  /* ⛔ Питаємо. Дія незворотна (моделі «відмінити» в тюнері немає) і зносить
     роботу цілої сесії — єдине місце фічі, де ціна помилкового кліка не
     дорівнює одному повороту ручки назад. */
  if (!await askYesNo(t('inspTunerResetAllAsk', todo.length), { danger: true })) return;
  for (const [selector, prop] of todo) tuneDrop(selector, prop);
}

/**
 * Записка Клоду. Панель НЕ перемальовуємо на кожну літеру: розмітка
 * переписується цілком (`paintInsp`), тобто перемальовка на кожне натискання
 * знищувала б поле, у якому дизайнер саме пише.
 *
 * ⚠️ Виняток рівно один — коли записка ЗНЯЛА «готово» (T-39). Тоді на екрані
 * висить позначка «готово — чекає на Клода», якої модель уже не підтверджує,
 * а це саме та тиха брехня, проти якої `status` і заводили. Перемальовка тут
 * безпечна: вона стається один раз на перехід `ready → draft`, а не на
 * літеру, і `paintInsp` вертає в записку і фокус, і каретку.
 */
function tuneNote(text) {
  const was = tuneState.status;
  tuneState = setNote(tuneState, text);
  saveTune();
  if (tuneState.status !== was) paintInsp();
}

/**
 * «Надіслати Клоду»: позначити пакет готовим.
 *
 * ⛔ НЕ НАДСИЛАЄ і не зберігає — зберігається все й так, на кожну правку
 * (`saveTune`). Єдине, що тут стається: `status` стає `ready`, тобто читач
 * пакета отримує відповідь на питання «дизайнер іще крутить чи вже
 * закінчив». `saveTune()` нижче потрібен саме тому, що сам `status` — теж
 * частина пакета, і без запису він лишився б у памʼяті вкладки.
 *
 * Порожній пакет позначати нічим: кнопки в цьому стані й немає (підвал не
 * малюється), але дія лишається чесною й без UI — вона просто нічого не
 * робить, замість оголошувати готовою порожнечу.
 */
function tuneReady() {
  const page = tunePage();
  if (!page) return;
  const pkg = packageJSON(tuneState, page);
  if (!pkg.editCount && !editCount(tuneState) && !tuneState.note) return;
  const next = markReady(tuneState);
  if (next === tuneState) return;         // уже готовий — перемальовувати нічого
  tuneState = next;
  saveTune();
  paintInsp();
}

/**
 * Накласти накручене заново — після кожного завантаження рамки (Task 17).
 *
 * ⛔ ЦЕ ЗАКРИВАЄ ЄДИНУ БРЕХНЮ, ЯКОЮ ФІЧА МОЖЕ ЗІПСУВАТИСЬ. `applyMode`
 * переприсвоює `frame.src` на кожному повному рендері (`app.js:129`), і навіть
 * той самий рядок перезавантажує документ: усі інлайн-стилі тюнера зникають
 * разом із ним. Модель при цьому живе в батьківському вікні й переживає все —
 * тобто БЕЗ цього виклику панель показувала б правку, якої на макеті вже
 * немає, а пакет обіцяв би Клоду зміну, якої дизайнер більше не бачить. Саме
 * ця розбіжність і була відомою відкритою межею Task 13/14.
 *
 * Накладаємо ТІЛЬКИ поточну сторінку: правки інших сторінок до цього документа
 * стосунку не мають (сторінка — межа видимості, `tunePage`), і застосовувати
 * їх тут означало б фарбувати чужий екран за чужим селектором.
 *
 * Селектор, який більше не резолвиться, `applyBySelector` пропускає мовчки, і
 * правку ми при цьому НЕ прибираємо: вона описує те, що дизайнер справді
 * зробив, і мусить доїхати Клоду разом із рештою. Мовчання тут — не ковтання
 * помилки: сторінку могли переписати між двома відкриттями канваса, і це
 * звичайний хід роботи, а не збій. АЛЕ мовчить тут лише КОД: те, що не лягло,
 * доїжджає в `tuneMissing` і панель про це каже (`tuneFootHTML`).
 *
 * ⛔ ОДНІЄЇ СПРОБИ НА `load` МАЛО, і це вада, зловлена живцем 18.09.2026 на
 * справжньому макеті (`bf360`, it6/main, `h1.hero__title`). Ключ елемента
 * несе до двох класів (`label`, `inspector-dom.js`), а класи макетові дописує
 * ЙОГО ВЛАСНИЙ скрипт — уже після `load` (`split-ready`, `is-split-in`). У мить
 * `load` селектор `…h1.hero__title.split-ready` не збігається ні з чим,
 * `applyBySelector` мовчки пропускає — і правка, піднята з диска, не лягає, доки
 * канвас відкритий. Правки ЦІЄЇ сесії при цьому живі (їх кладе `applyTune` на
 * запінений елемент), тож вада видно лише на ХОЛОДНОМУ старті: панель показує
 * зміну, якої на макеті немає. Рівно та брехня, проти якої фіча й заведена.
 *
 * ЧОМУ ОБМЕЖЕНІ ПОВТОРИ, А НЕ `MutationObserver`. Спостерігач за всім
 * документом макета коштував би стільки, скільки макет рухається (анімації,
 * лінива підвантажка, каретки), і жив би весь час, поки відкрита сторінка, —
 * заради факту, який треба дізнатись ОДИН раз, на початку. Ще й гасити його
 * довелось би руками на кожному перезавантаженні рамки, тобто зʼявилась би
 * друга річ, яку легко забути. Тут — фіксована, названа стеля: макет має
 * `REAPPLY_BUDGET_MS`, щоб добудуватись, далі ми припиняємо й КАЖЕМО про те,
 * що не лягло. Повторюємо ЛИШЕ те, що не лягло: те, що вже стоїть, чіпати
 * вдруге нема чого.
 */

/* Крок між спробами й СТЕЛЯ загалом. Стеля названа свідомо: «повторюємо, поки
   не вийде» — це не бюджет, а вічний цикл, який ховає мертвий селектор замість
   того, щоб про нього сказати.

   ⚠️ 9 секунд ЗМІРЯНІ, а не вибрані на око — і перша спроба (1с) виявилась
   короткою рівно на тому макеті, заради якого все й робиться. `bf360`, it6/main,
   Chromium: клас `split-ready` зʼявляється через 3.2с після завантаження рамки,
   бо `js/split-text.js` чекає спершу `document.fonts.ready`, потім поки піде
   лоадер (опитує його стан кожні 100мс), і лише тоді +260мс паузи. Власна
   страховка того ж скрипта ставить стелю на 6с — тобто найпізніший законний
   момент появи класу ≈6.3с, і бюджет мусить бути ЗА ним, інакше ми знову
   обіцяємо те, чого не зробили.

   Ціна повторів нульова за побудовою: кожна спроба — це один `querySelector`
   на КОЖНУ ще не накладену правку (їх одиниці), і черга гасне тієї ж миті, як
   усе лягло. Платить лише той випадок, у якому правка не ляже ніколи, — а він
   і закінчується чесним «не лягло» в панелі. */
const REAPPLY_STEP_MS = 150;
const REAPPLY_BUDGET_MS = 9000;
const REAPPLY_TRIES = Math.round(REAPPLY_BUDGET_MS / REAPPLY_STEP_MS);

/* Хвіст повторів попереднього документа. Гаситься на кожному `load`: інакше
   стара черга добивала б у рамку, у якій уже інша сторінка. */
let reapplyTimer = 0;

/** Один прохід накладання. `only` — список пар, які ще не лягли (null на
 *  першому проході). Вертає ті, що не лягли ЦЬОГО разу. */
function reapplyPass(api, elems, only) {
  const missed = [];
  for (const el of Object.values(elems)) {
    for (const e of Object.values(el.edits || {})) {
      if (only && !only.some((m) => m.selector === el.selector && m.prop === e.prop)) continue;
      if (!api.applyBySelector(el.selector, e.prop, e.to)) {
        missed.push({ selector: el.selector, prop: e.prop });
      }
    }
  }
  return missed;
}

function reapplyTune(api) {
  /* Нова рамка — нова правда про те, що на ній лежить: і чергу, і факт
     починаємо з чистого аркуша. */
  if (reapplyTimer) { clearTimeout(reapplyTimer); reapplyTimer = 0; }
  tuneMissing = [];
  const page = tunePage();
  if (!api || !page || !tuneState.pages[page]) return;

  const step = (tryNo, only) => {
    reapplyTimer = 0;
    /* Документ міг змінитись, поки ми чекали: у рамці вже інший `CanvasInspector`,
       а наш — від сторінки, якої на екрані немає. Мовчки виходимо: свій `load`
       новий документ уже отримав і власну чергу завів сам. */
    if (inspectorApi() !== api) return;
    /* Модель перечитуємо на КОЖНІЙ спробі, а не знімаємо знімок на вході:
       поки черга чекає, дизайнер міг скинути ту саму правку хрестиком — і
       відкладена спроба намалювала б на макеті те, чого в пакеті вже немає.
       Це та сама брехня, лише навиворіт. */
    const elems = tunePage() === page ? tuneState.pages[page] : null;
    if (!elems) return;
    const missed = reapplyPass(api, elems, only);
    const changed = missed.length !== tuneMissing.length;
    tuneMissing = missed;
    if (missed.length && tryNo < REAPPLY_TRIES) {
      reapplyTimer = setTimeout(() => step(tryNo + 1, missed), REAPPLY_STEP_MS);
    }
    /* Перший прохід панель не чіпає: його кличе обробник `load`, за яким
       одразу йде `paintBar()` — і той малює вже з новим `tuneMissing`. Другий
       і далі приходять поза будь-якою перемальовкою, тож мусять розбудити її
       самі, інакше позначка «не лягло» лишиться висіти на правці, яка щойно
       лягла. */
    if (tryNo && changed) paintInsp();
  };
  step(0, null);
}

/** Без хвоста з плаваючої точки: `0.1 + 0.2` не сміє поїхати в макет як
 *  `0.30000000000000004` — ні на екран, ні в пакет для Клода. */
const tuneRound = (n) => String(Math.round(n * 1000) / 1000);

/** Застосувати поле панелі (Enter / change). Порожнє, недобране й незмінене — не значення; «Різні» порожнім не перетираємо. */
function inspCommit(el) {
  const props = String(el.dataset.props || el.dataset.prop || '').split(' ').filter(Boolean);
  if (!props.length) return;
  if (el.dataset.act === 'insptunecolor') {
    let h = el.value.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, '$&$&');
    if (!/^[0-9a-f]{6}$/i.test(h) || h.toUpperCase() === el.defaultValue.toUpperCase()) return;
    tuneWrite(props.map((p) => [p, `#${h.toUpperCase()}`]));
    return;
  }
  if (el.tagName === 'SELECT') { tuneWrite(props.map((p) => [p, el.value])); return; }
  const raw = el.value.trim().replace(',', '.');
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n) || raw === el.defaultValue.trim()) return;
  const min = el.dataset.min === undefined ? null : Number(el.dataset.min);
  const delta = Number(el.dataset.delta || 0);
  /* W/H показують РЕНДЕРЕНИЙ розмір; у CSS іде «введене − delta» (рамка/відступи content-box). ↑/↓ і скраб теж
     сходяться сюди й у `inspScrubApply`. Мінімум клампимо ПІСЛЯ віднімання: 10 при відступах 48 дає 0px, а не -38px,
     яке браузер мовчки відкине. */
  const css = min === null ? n - delta : Math.max(min, n - delta);
  tuneWrite(props.map((p) => [p, tuneRound(css) + (el.dataset.unit || '')]));
}

/** ↑/↓ у полі: крок поля (`data-step`) × множник (Shift = ×10). Порожнє поле (`normal`, «Різні») крокує від `data-base` або 0. */
function inspStep(el, mult) {
  const step = Number(el.dataset.step) || 1;
  const cur = parseFloat(String(el.value).replace(',', '.'));
  const base = Number.isFinite(cur) ? cur : (Number(el.dataset.base) || 0);
  const min = el.dataset.min === undefined ? null : Number(el.dataset.min);
  let v = Math.round((base + mult * step) * 100) / 100;
  if (min !== null) v = Math.max(min, v);
  el.value = String(v);
  inspCommit(el);
}

/* `syncInspectorBtn()` більше не існує: старий бар мав фіксований `#insp-toggle`
   і патчив на ньому клас `.on` руками. Нова смуга малює кнопку інспектора (і її
   дублікат у «⋯», коли ширина ховає основну) із моделі при кожному
   `paintBar()` — підсвітити кнопку «за реальним станом оверлея» тепер значить
   просто перемалювати смугу, `barState()` сам читає `inspectorApi()?.on`. */

// Кожне завантаження макета — новий документ, отже новий екземпляр інспектора:
// ховаємо його власну кнопку (керуємо зі смуги) і підписуємось на зміни, щоб
// клавіша `I` всередині макета теж підсвічувала кнопку. Слухач вішається один
// раз на модуль, а не в render(), інакше на кожну перемальовку смуги
// накопичувались би дублікати.
frame.addEventListener('load', () => {
  const api = inspectorApi();
  if (api) {
    api.setChrome(false);
    /* Підписи власного хрому оверлея — ЗГОРИ: він живе в документі макета,
       тобто свій імпорт `i18n.js` дав йому ОКРЕМИЙ екземпляр модуля з власним
       `lang` (докстрінг `setLabels`). Ключі — ключі СЛОВНИКА, ті самі, що в
       `data-lbl` розмітки оверлея.

       Лишився один підпис: чип режимів прибрано (Task 8), перемикач живе в
       правій панелі. Сам оверлей з Task 8 читає мову зі сховища (`dc-lang`)
       і збирає дефолти через `t()`, тобто цей виклик уже не рятує від
       кириличної кнопки в англійському інтерфейсі, а лишається ОВЕРРАЙДОМ:
       правда про мову в канвасі — тут, у оболонки, а не в сховищі.
       Штовхаємо на завантаження макета: кожне завантаження — новий документ,
       тобто новий екземпляр оверлея. */
    api.setLabels({ inspector: t('inspector') });
    /* Esc поступається відкритому питанню/поповеру/формі оболонки (`askUp()`, палітра, модальні): драбина інспектора
       — найнижча сходинка Esc. */
    api.yieldEsc = () => shellModalOpen();
    /* Накручене — НАЗАД на макет (Task 17). Тут і тільки тут: документ щойно
       народився, і це перша мить, коли є на що накладати. До `api.onChange`
       нижче — щоб панель, яку розбудить найближчий сигнал, малювалась уже по
       макету з накладеними правками, а не по голому. */
    reapplyTune(api);
    /* `paintBar` — і цього досить на ВСІ зміни стану оверлея, включно зі
       зміною піна: він сам кличе `paintInsp()` останнім рядком (його
       докстрінг). Другий, явний `paintInsp()` поруч виглядав би надійніше, а
       коштував би на КОЖНУ подію другого `report()` (це `getComputedStyle` по
       пʼятьох групах) і другого перезапису `innerHTML` панелі — разом із
       виділенням тексту, яке дизайнер у ній щойно зробив; від цього ж
       береже й порівняння сигнатур у `_emit`. Що виклик у `paintBar` не
       зникне непоміченим, стереже перевірка A в `tests/live/shell-inspect`. */
    api.onChange = paintBar;
  }
  paintBar();
});

/**
 * Права панель інспектора (Task 5 Плану B). Стан рахує РІВНО те, що написано
 * в докстрінгу `inspectHTML` (`shell-inspect.js`): `shellMode` — той самий
 * термін, що вже несе `barState().mode`, і `on`/`mode` — напряму з
 * `inspectorApi()`, БЕЗ власної копії — другого джерела правди тут і не
 * мало б зʼявитись (задача прямо про це попереджає).
 *
 * Перемальовка БЕЗУМОВНА (як `paintBar()`/`renderPanel()`, а не з охороною
 * «нічого не змінилось»): охорона тут виглядала б природно, але коштувала б
 * реального бага — перемикання мови (`setLang`) не міняє ЖОДНОГО з полів
 * стану, і кешована охорона тут лишила б панель зі старим текстом після зміни
 * мови, поки щось інше не зрушить `on`/`mode`. `paintBar()`/`renderPanel()`
 * цього репозиторію теж ніколи не кешують — той самий принцип. Від зайвих
 * викликів береже не ця функція, а `_emit` оверлея: він порівнює сигнатуру
 * `on|mode|_pinSeq|_measSig` (його власний докстрінг — джерело правди про неї)
 * і на рух курсора не сигналить узагалі.
 */
function paintInsp() {
  /* Під час скрабу панель не перемальовується: оновлюється лише значення в самому полі (слухачі нижче). */
  const api = inspectorApi();
  /* Єдине місце, де видно «інспектор увімкнено» з обох шляхів (кнопка/⌘K і клавіша `I` у рамці → `onChange` → `paintBar`):
     права панель одна, тож увімкнений інспектор закриває інструмент модуля. */
  if (api && api.on && modOpen) closeModTool();
  if (api && api.on && histOpen) closeHistory();   // інспектор увімкнено клавішею `I` у рамці — історія поступається
  if (api && api.on && agentOpen) closeAgent();    // …і панель «Агент»
  /* Скраб, якому не прийшов pointerup (Esc вимкнув інспектор, вікно втратило фокус), не сміє заморозити панель до
     перезавантаження: коли інспектор вимкнено чи панелі вже немає — жест кинуто, а те, що встигли накрутити, мусить
     лягти в пакет одним записом. */
  if (inspScrub && (!(api && api.on) || inspEl.hidden || !inspEl.isConnected)) inspScrubEnd();
  if (inspScrub) return;
  /* Звіт коштує `getComputedStyle` по пʼятьох групах на кожну перемальовку — тобто на кожен поворот ручки, — тож
     питаємо його лише при увімкненому інспекторі. */
  const rep = api && api.on ? api.report() : null;
  /* Рядки звіту — у мапу по властивості, для `tuneSet`. Знімаємо саме ТУТ, бо
     тут звіт уже порахований і ще не зіпсований накрученим: другий `report()`
     у мить кручення побачив би інлайн, який щойно поклав сам тюнер. */
  inspDecls = new Map();
  if (rep) {
    for (const items of Object.values(rep.groups)) {
      for (const d of items) inspDecls.set(d.prop, d);
    }
    /* `border-style` та інші властивості, яких немає в групах, але які пише «+» біля обведення. */
    for (const d of (rep.facts && rep.facts.extra) || []) inspDecls.set(d.prop, d);
    /* Яка ДС стоїть за цими вироками — у стан пакета, а не в кожну правку:
       це факт про ЗАДАЧУ. Без нього читач пакета не відрізнить «жодного
       порушення» від «ДС для цього напрямку немає, тому й не перевіряли».
       `setDs` віддає ТОЙ САМИЙ обʼєкт, коли нічого не змінилось, тож
       перезапису на кожну перемальовку не буває. */
    tuneState = setDs(tuneState, rep.dsInfo);
  }
  /* Пакет ЦІЄЇ сторінки — те саме, що поїде Клоду, лише звужене до сторінки,
     на яку дизайнер зараз дивиться. Рахує його чиста модель (`packageJSON`),
     панель лише малює — той самий принцип, що зі звітом і лінійкою.
     `tuneOther` — решта пакета, яка на цю сторінку не потрапила: без цього
     числа підвал мовчки казав би «це все», а сторінка — лише МЕЖА ВИДИМОСТІ
     правок, а не межа пакета.
     ⚠️ Рахуємо його ЗАВЖДИ, а не лише під однією вкладкою, як було до T-39:
     підвал живе під «Стилями», тобто рівно там, де крутять ручки, і кожен
     поворот ручки мусить одразу оновити список змін під ним. Ціна виміряна
     на порядок величин: `packageJSON` — це прохід по правках у памʼяті
     (десятки), а `report()` поруч — `getComputedStyle` по пʼятьох групах
     (6.2мс на важкому лендингу). */
  const tunePkg = packageJSON(tuneState, tunePage());
  /* Для моста модулів (`selection`): останній вибір на цій сторінці; інспектор вимкнено — вибір лишається (сторінка та сама). */
  if (rep) modSel = { key: modPageKey(), value: modSelectionOf(rep) };
  const pinKey = rep ? rep.crumbs.join('>') : '';
  if (pinKey !== inspPinKey) { inspPinKey = pinKey; inspOffAt = -1; }
  const st = {
    shellMode: mode === 'canvas' ? 'overview' : 'layout',
    on: !!(api && api.on),
    tune: tunePkg,
    tuneOther: editCount(tuneState) - tunePkg.editCount,
    /* Що з пакета НЕ лягло на цей документ (`tuneMissing`). Окремим полем, а
       не всередині пакета: пакет — намір дизайнера й те, що їде на диск, а це
       факт про рамку, яка зараз на екрані. Без нього підвал малює правку, якої
       на макеті немає, рівно так само впевнено, як і всі інші. */
    tuneMissing,
    /* Модель панелі: звіт рахує САМ оверлей (`report()`) усередині iframe — єдиний, хто бачить живий DOM макета, —
       а чистий збирач (`insp-model.js`) робить із нього поля. `edits` доліплює БАТЬКО, а не оверлей: модель тюнера
       живе тут (рамка перезавантажується, вона — ні), і оверлей про неї не знає нічого. */
    model: rep ? buildModel(rep, { edits: tuneEdits(), sides: inspSides }) : null,
  };
  const html = inspectHTML(st);
  /* Прокрутку тіла панелі знімаємо ДО перезапису розмітки й вертаємо після.
     Не косметика: пінують КЛІКОМ, тобто в мить піна `:hover` іще активний і
     бейджі токенів на кнопках/посиланнях/картках виходять порожні; оверлей
     перечитує звіт правдиво, щойно курсор зійде (`_repaintPinned`), — і це
     ДРУГА подія на той самий пін. Без збереження перше, що бачить дизайнер
     після піна, — стрибок панелі на початок, посеред читання. Оверлей робить
     рівно це для СВОГО вікна (там же, `_repaintPinned`: читає `scrollTop` до,
     вертає після) — беремо той самий прийом, а не вигадуємо другий. */
  const top = inspEl.querySelector('.insp-body')?.scrollTop || 0;
  /* ФОКУС вертаємо разом із прокруткою, і з тієї ж причини: перезапис
     `innerHTML` знищує саме те поле, у якому дизайнер зараз крутить, а панель
     перемальовується на КОЖЕН поворот ручки (`_tuned` в оверлеї). Без цього
     друга стрілка поспіль уже не доїхала б нікуди — а стрілки тут основний
     спосіб роботи. Тримаємо пару «дія + властивість», а не сам вузол: до
     перемальовки той вузол не доживає, і `data-prop` є і в крутилки, і в
     кнопки скидання поруч.
     Поля — текстові, тож каретку теж відновлюємо (`selectionStart`): без цього курсор стрибав би в кінець
     посеред набору. */
  const act = document.activeElement;
  const mine = act && act !== document.body && inspEl.contains(act) && act.dataset;
  /* Записка Клоду (Task 15) — другий контрол, який мусить пережити
     перемальовку, і він відновлюється ІНАКШЕ. Крутилку адресує пара
     «дія + властивість»; у записки властивості немає й бути не може (вона про
     задачу цілком), зате є КАРЕТКА: у `<textarea>` `selectionStart` не кидає,
     і без неї курсор стрибав би в кінець тексту з середини речення. Сама
     перемальовка посеред набору — подія рідкісна (записка панель не малює), але
     від сусіднього сигналу оверлея вона стається, а текст тоді псується тихо. */
  const keep = mine && act.dataset.act === 'insptunenote'
    ? { act: 'insptunenote', prop: null, sel: [act.selectionStart, act.selectionEnd] }
    : (mine && act.dataset.act && act.dataset.prop
      ? { act: act.dataset.act, prop: act.dataset.prop,
        sel: act.tagName === 'INPUT' && act.type === 'text' ? [act.selectionStart, act.selectionEnd] : null } : null);
  inspEl.hidden = !html;
  document.body.classList.toggle('with-insp', !!html);
  inspEl.innerHTML = html;
  const body = inspEl.querySelector('.insp-body');
  if (body && top) body.scrollTop = top;
  if (keep) {
    const q = keep.prop === null
      ? `[data-act="${keep.act}"]`
      : `[data-act="${keep.act}"][data-prop="${CSS.escape(keep.prop)}"]`;
    const el = inspEl.querySelector(q);
    el?.focus();
    if (el && keep.sel) el.setSelectionRange(keep.sel[0], keep.sel[1]);
  }
}

/* Делегація панелі — ОКРЕМИЙ слухач (контейнер `#insp-panel` живе поза
   `#bar`, куди дивиться `bar.addEventListener` вище), але кличе ТУ САМУ
   мапу `BAR_ACTIONS`: кнопка закриття тут (`data-act="inspector"`) — той
   самий рядок коду, що й кнопка відкриття в смузі, не друга реалізація
   «увімкнено/вимкнено» поруч із першою. */
inspEl.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  /* Поля вводу мають СВОЇ події (`input` у крутилки й записки, `change` у
     пікера), а клік по них — це лише постановка каретки чи відкриття вибору
     кольору. Пропускаємо його тут: інакше кожен клік у поле перемальовував би
     панель разом із самим полем — під курсором, який щойно в нього цілився.
     `TEXTAREA` поруч із `INPUT` не про майбутнє: записка Клоду (Task 15) — це
     `<textarea>`, і без цього рядка клік у неї йшов би в `BAR_ACTIONS` і
     переписував би модель тим самим текстом на кожну постановку каретки. */
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return;
  BAR_ACTIONS[el.dataset.act]?.(el.dataset.val, el, ev);
});

/* Записка Клоду — на КОЖНУ літеру (власник просив «записується одразу»). Поля властивостей на `input` НЕ пишуть:
   значення застосовує Enter або вихід із поля (`change`). */
inspEl.addEventListener('input', (ev) => {
  const note = ev.target.closest?.('[data-act="insptunenote"]');
  if (note) BAR_ACTIONS.insptunenote(note.value, note, ev);
});
inspEl.addEventListener('change', (ev) => {
  const el = ev.target.closest?.('[data-act="insptune"],[data-act="insptunecolor"]');
  if (el) inspCommit(el);
});
/* Enter застосовує, Esc скасовує введене й знімає фокус, ↑/↓ — ±1, Shift — ±10 (крок поля — `data-step`). */
inspEl.addEventListener('keydown', (ev) => {
  const el = ev.target.closest?.('[data-act="insptune"],[data-act="insptunecolor"]');
  if (!el || el.tagName !== 'INPUT') return;
  if (ev.key === 'Enter') { ev.preventDefault(); inspCommit(el); return; }
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); el.value = el.defaultValue; el.blur(); return; }
  if (el.dataset.act !== 'insptune') return;
  const dir = ev.key === 'ArrowUp' ? 1 : (ev.key === 'ArrowDown' ? -1 : 0);
  if (!dir) return;
  ev.preventDefault();
  inspStep(el, dir * (ev.shiftKey ? 10 : 1));
});

/* Скраб: тягнути підпис поля вліво-вправо. 3 px руху — один крок, Shift — десять. Правка застосовується не частіше
   разу на кадр (rAF), а пакет пишеться ОДИН раз — на відпусканні. Поки йде жест, панель не перемальовується
   (`paintInsp` виходить рано): оновлюється лише значення в самому полі. */
function inspScrubApply(s) {
  if (s.next === null || s.applied === s.next) return;
  s.applied = s.next;
  const css = s.min === null ? s.next - s.delta : Math.max(s.min, s.next - s.delta);   // кламп ПІСЛЯ delta
  tuneWrite(s.props.map((p) => [p, tuneRound(css) + s.unit]), { save: false });
}
inspEl.addEventListener('pointerdown', (ev) => {
  const lab = ev.target.closest?.('[data-scrub]');
  const inp = lab && lab.parentElement.querySelector('input[data-act="insptune"]');
  if (!inp || ev.button !== 0) return;
  ev.preventDefault();
  lab.setPointerCapture(ev.pointerId);
  const cur = parseFloat(String(inp.value).replace(',', '.'));
  inspScrub = { inp, props: String(inp.dataset.props || inp.dataset.prop).split(' '), x0: ev.clientX,
    v0: Number.isFinite(cur) ? cur : (Number(inp.dataset.base) || 0), step: Number(inp.dataset.step) || 1,
    min: inp.dataset.min === undefined ? null : Number(inp.dataset.min), unit: inp.dataset.unit || '',
    delta: Number(inp.dataset.delta || 0), next: null, applied: undefined, raf: 0 };
});
inspEl.addEventListener('pointermove', (ev) => {
  const s = inspScrub;
  if (!s) return;
  let v = Math.round((s.v0 + Math.round((ev.clientX - s.x0) / 3) * s.step * (ev.shiftKey ? 10 : 1)) * 100) / 100;
  if (s.min !== null) v = Math.max(s.min, v);
  s.inp.value = String(v);
  s.next = v;
  if (!s.raf) s.raf = requestAnimationFrame(() => { s.raf = 0; inspScrubApply(s); });
});
const inspScrubEnd = () => {
  const s = inspScrub;
  if (!s) return;
  if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
  inspScrubApply(s);                       // останній кадр жесту
  inspScrub = null;
  if (s.applied !== undefined) saveTune(); // ОДИН запис пакета на весь жест; нічого не крутили — нічого й не пишемо
  paintInsp();
};
inspEl.addEventListener('pointerup', inspScrubEnd);
inspEl.addEventListener('pointercancel', inspScrubEnd);
/* Захоплення вказівника могло зникнути без pointerup (елемент прибрано, вікно втратило фокус): жест закінчується й тоді. */
inspEl.addEventListener('lostpointercapture', inspScrubEnd);

/* Клавіші інспектора, коли фокус в ОБОЛОНЦІ, а не в рамці: Alt, Esc, Enter, ← →, Alt+←/→/↑. Рамка слухає їх сама
   (`_onKey` оверлея); тут — той самий `handleKey`, одна логіка на обидва шляхи. Стрілки й Enter віддаємо лише коли
   нічого не сфокусовано (`target === body`): на кнопці чи в дереві шарів вони належать їм. Поле вводу, питання, палітра
   й дропдаун — теж не наші. */
function inspShellKey(ev) {
  const api = inspectorApi();
  if (!api || !api.on || mode === 'canvas' || homeOpen) return;
  if (ev.isComposing || ev.defaultPrevented || ev.metaKey || ev.ctrlKey) return;
  if (shellModalOpen() || openDd || cnDrawer || typingIn(ev, document)) return;
  if (ev.key === 'Alt') { api.setAlt(true); return; }
  if (ev.shiftKey) return;                 // Shift+←/→ — виділення тексту, не навігація
  if (ev.target !== document.body) return;
  if (api.handleKey(ev.key, { alt: ev.altKey })) ev.preventDefault();
}
document.addEventListener('keydown', inspShellKey);
document.addEventListener('keyup', (ev) => { if (ev.key === 'Alt') inspectorApi()?.setAlt(false); });
window.addEventListener('blur', () => inspectorApi()?.setAlt(false));

/* Делегація панелі «Коментарі» — окремий слухач (контейнер `#cmt-panel` живе поза `#bar`), як у `#insp-panel`. */
cmtEl.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
  BAR_ACTIONS[el.dataset.act]?.(el.dataset.val, el, ev);
});
cmtEl.addEventListener('input', (ev) => {
  if (ev.target.classList?.contains('cmt-edit')) { cmtDraft = ev.target.value; return; }
  if (ev.target.classList?.contains('cmt-redit')) { cmtReplyEditDraft = ev.target.value; return; }
  if (ev.target.id !== 'cmt-q') return;
  cmtQuery = ev.target.value;
  paintComments();
});
/* Фокус або набір у полі відповіді — `replying` = цей коментар БЕЗ перемальовки (вона замінила б textarea посеред mousedown і згубила б
   каретку); поле ДС розгортається саме. Наступна звичайна перемальовка дає той самий стан із `cmtReplying`. */
function armReply(id) {
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  if (!c || c.status !== 'open' || repliesOff(c) != null) return;
  cmtReplying = id;
}
/* Т-В20b: рядки й пошук панелі — спільний модуль `comments-rows.js` (його ж бере превʼю, рішення власника 04.12.2026): Enter/Пробіл
   і ↑/↓ на рядку, Esc у пошуку, порожній пошук без фокуса закривається. Дії `cmtrow` і `cmtsearch` — тут, у `BAR_ACTIONS`. */
attachCommentRows(cmtEl, {
  searching: () => cmtSearching,
  painting: () => cmtPainting,
  closeSearch: () => { cmtSearching = false; paintComments(); },
  clearSearch: () => { cmtSearching = false; cmtQuery = ''; paintComments(); },
  onRow: (id) => BAR_ACTIONS.cmtrow(id),
});
cmtEl.addEventListener('focusin', (ev) => {
  if (cmtRestoringFocus) return;
  const f = ev.target.closest?.('.ds-reply');
  if (f) armReply(f.dataset.replyFor);
});
/* Порожнє поле відповіді втратило фокус — закривається (ДС), і `replying` знімаємо, щоб перемальовка не розгорнула його знову. */
cmtEl.addEventListener('focusout', (ev) => {
  const f = cmtPainting ? null : ev.target.closest?.('.ds-reply');
  if (!f || f.contains(ev.relatedTarget) || cmtReplying !== f.dataset.replyFor) return;
  if (!String(cmtReplyDraft.get(cmtReplying) ?? '').trim()) cmtReplying = null;
});
/* ⌘/Ctrl+Enter зберігає редагування, Esc скасовує; `stopPropagation`, щоб глобальний Esc не закрив панель. */
cmtEl.addEventListener('keydown', (ev) => {
  const ta = ev.target.closest?.('.cmt-edit, .cmt-redit');   // поле відповіді — своя проводка (`attachReplyField` нижче)
  if (!ta) return;
  const [save, cancel] = ta.classList.contains('cmt-redit') ? ['cmtreditsave', 'cmtreditcancel'] : ['cmteditsave', 'cmteditcancel'];
  if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); BAR_ACTIONS[save](ta.dataset.val); }
  else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS[cancel](ta.dataset.val); }
});
/* Поле відповіді ДС (спека пінів 4): ⌘↵ / Ctrl+↵ — `cmtreplysend`; «Скасувати» й Esc у порожньому — `cmtreplycancel`; Esc із чернеткою лише
   знімає фокус. Esc поле забирає собі — глобальний Esc панель не закриває. Кнопки поля — `data-reply-act`, не `data-act`: делегація вище їх оминає. */
attachReplyField(cmtEl, {
  onSend: (id) => BAR_ACTIONS.cmtreplysend(id),
  onCancel: (id) => BAR_ACTIONS.cmtreplycancel(id),
  onDraft: (id, text) => { cmtReplyDraft.set(id, text); armReply(id); },
});
cmtEl.setAttribute('aria-label', t('cmtTitle'));

/* Опитування (300мс) тут стояло до 17.09.2026, бо `CanvasInspector` кликав
   `onChange` лише з `set()`, і про клавішу `M` усередині iframe дізнатись не
   було як. Тепер оверлей емітить на КОЖНУ зміну стану (`_emit`), тож другий
   механізм на той самий стан більше не потрібен — а два механізми на один
   стан рано чи пізно розходяться. Живий тест «клавіша M оновлює панель»
   стереже саме це. */

// ===== Автозʼємка: старт на вході в «Огляд», лічильник, живі кадри, зупинка =====

/**
 * Чи знімають САМЕ ту ітерацію, яку зараз видно. Одне місце на цю звірку, бо
 * від неї залежать і підпис кнопки, і її підсвітка, і те, кого зупинить
 * натискання — розійдуться вони, і «Стоп» знову битиме не по тій ітерації.
 * `Boolean(shootingIt)` не зайвий: без жодної ітерації `picked` теж `null`, і
 * гола рівність зробила б «знімають» із «нема чого знімати».
 */
const shootingHere = () => Boolean(shootingIt) && shootingIt === picked;

/* Підпис кнопки зʼємки, підрахунок «немає кадрів цієї ширини» й точкове
   патчання `#pp-shoot` (`shootBtnLabel`/`noShotsHere`/`syncShootBtn`) жили
   тут до Task 4 Плану B. Нова панель (`shotsCountForWidth`/`shotsState`,
   вище) рахує те саме зі свіжими підписами прототипу, а й перемальовується
   ЦІЛКОМ (`renderPanel()`) замість точкового патча — окремого «синка» для
   самої лише кнопки більше не треба. */

/** Підмінити знімок однієї картки на льоту, без перебудови полотна. */
function applyFrame(f) {
  if (!f || !f.key || appliedFrames.has(`${f.key}:${f.sha}`)) return;
  appliedFrames.add(`${f.key}:${f.sha}`);
  /* querySelectorAll, а не querySelector: у флоу-виді той самий екран може стояти
     в ДВОХ смугах законно — `readFlows` тримає `seen` у межах однієї смуги, тож
     дві картки з тим самим `data-key` не помилка. З одиничним пошуком живий кадр
     проявлявся б лише в першій, а друга чекала б кінця прогону. */
  // `els`, а не `cards`: модульний `cards` — це ЗАПИСИ карток, і нижче нам
  // потрібні саме вони, щоб оновити висоту.
  const els = world.querySelectorAll(`.cv-card[data-key="${CSS.escape(f.key)}"]`);
  if (!els.length) return;               // картки може не бути у цьому виді
  /* Ключ кеша будує ТОЙ САМИЙ `shotVersion`, що й `cardEl`: другого джерела
     правди для URL кадру не заводимо — саме через нього кадр колись і застряг
     у вічному кеші. */
  const v = shotVersion({ stamp: f.stamp, capturedAt: f.capturedAt, sha: f.sha });
  // Через ту саму перевірку, що й у `cardEl`: подія прогресу — не привід вірити
  // числу на слово (див. `num` нагорі файла).
  const w = num(f.w);
  const h = num(f.h);
  const img = `<img alt="" draggable="false"`
    + (w ? ` width="${w}"` : '') + (h ? ` height="${h}"` : '')
    + ` decoding="async" loading="lazy"`
    + ` src="/shot?it=${encodeURIComponent(picked)}&node=${encodeURIComponent(f.key)}`
    + `&v=${encodeURIComponent(v)}">`;
  for (const card of els) {
    const body = card.querySelector('.cv-card-body');
    if (!body) continue;
    body.innerHTML = img;
    // Кадр щойно знято — бейдж «застаріло» на ньому вже неправда.
    card.querySelector('.cv-badge')?.remove();
  }
  /* Висота КАРТКИ під живий кадр — тим самим правилом, що в `cardEl`/`rowsLayout`
     (`head + h`), і через МОДЕЛЬ, а не прямим записом у стиль: картка, що
     виросла з заглушкових 900 до 3406, накрила б наступний ряд, тож ряди мусить
     розсунути `relayoutAll`. Без цього на ітерації без жодного кадру (де
     автостарт найцінніший) весь прогін видно кадр, стиснутий до чверті.

     У «Флоу» не чіпаємо нічого: там свій вид (`flow-view.js`) зі своєю розкладкою, а ряди
     цієї сітки в цей час приховані й застарілі. */
  if (!h || canvasView === 'flow') return;
  let grew = false;
  for (const card of cards) {
    /* ПʼЯТИЙ споживач ключа кадру, і він поза `cardEl` — тому його легко
       проґавити (таблиця в плані T-35 його не називає). `card.id` — ключ ВУЗЛА
       (`holovna`), бо запис у `cards` описує екран: поруч лежать `page` і
       `state`, які ширини не знають. А `f.key` приїхав із прогресу зʼємки, тобто
       це ключ КАДРУ (`holovna@390`). Порівняти їх напряму — значить на будь-якій
       не-типовій ширині не збігтись ЖОДНОГО разу: висота картки лишилась би
       заглушковою (900), і весь прогін кадр було б видно стиснутим до чверті
       саме там, де кадрів ще немає й автостарт найцінніший. */
    if (frameKey(card.id, canvasW) !== f.key || card.h === h) continue;
    card.h = h;
    grew = true;
  }
  if (grew) relayoutAll();
}

/** Один такт опитування. Повертає `true`, поки зʼємка триває. */
async function pollProgress(it) {
  let snap;
  try {
    snap = await api(`/api/shoot-progress?it=${encodeURIComponent(it)}`);
  } catch (e) {
    return false;                        // сервер не відповів — не крутимо вічно
  }
  if (it !== picked) return false;       // дизайнер перемкнув ітерацію
  /* Такт, що завис на `fetch`, приземляється ПІСЛЯ того, як `shootWithProgress`
     уже все закрив: `clearInterval` не скасовує колбек, який уже виконується.
     Без цього рядка такий такт воскрешав би `shootProgress` із мертвим знімком —
     охорона нижче на порожньому стані дає `0 >= 0` і пропускає його.
     Звіряємо ІТЕРАЦІЮ, а не голе «йде зʼємка»: пізній такт минулого прогону
     інакше проходив би тут наскрізь, поки йде наступний, і писав би у спільний
     `shootProgress` чужий знімок. */
  if (shootingIt !== it) return false;
  (snap.frames || []).forEach(applyFrame);
  /* ⚠️ Сервер знімає запис із реєстру `_SHOOTS` ДО того, як віддасть відповідь на
     `POST /api/shoot` — виміряно живою пробою під час виконання Задачі 5. Такт
     опитування, що приземлився в це вікно, приносить ПОРОЖНІЙ знімок
     (`running:false, done:0`). Без цієї охорони лічильник блимнув би «0 з 8»
     рівно на фініші, тобто збрехав би саме там, де людина дивиться на результат.
     Підсумок канвас усе одно бере з відповіді на POST, а не звідси. */
  if (snap.running || (snap.done ?? 0) >= (shootProgress?.done ?? 0)) shootProgress = snap;
  renderPanel();
  return Boolean(snap.running);
}

/**
 * Запустити зʼємку й вести прогрес. POST свідомо БЕЗ `await` у гілці опитування:
 * він блокує до кінця прогону (хвилини), а прогрес мусить бути видно вже зараз.
 * Сервер — ThreadingHTTPServer, тож опитування йде паралельно тому ж процесу.
 */
async function shootWithProgress(it, { auto = false } = {}) {
  if (shootingIt) {
    /* Мовчазна відмова гірша за відмову: кнопка ітерації, яку НЕ знімають, тепер
       чесно каже «Оновити кадри (N)» (див. `shotsState()`), і натискання, після
       якого не відбувається нічого, читається як зламана кнопка. Автостарту
       казати нема чого — його ніхто не просив, і його відкладає `maybeAutoShoot`. */
    if (!auto) toast(t('toastShootBusy', shootingIt));
    return;
  }
  shootingIt = it;
  appliedFrames = new Set();
  shootProgress = { running: true, total: null, done: 0, frames: [], failed: [] };
  renderPanel();

  /* Хендл таймера — ЛОКАЛЬНИЙ, а `progressTimer` лише дзеркалить його для
     наступного прогону. Колбек читає змінну модуля вже ПІСЛЯ свого `await`, тож
     такт, що завис на `fetch` минулого прогону, приземлявся під час наступного
     (`shootingIt` знову зайнятий, тобто охорона в `pollProgress` не рятує) і
     гасив ЧУЖИЙ таймер — другий прогін ішов наосліп, без лічильника й без живих
     кадрів. Гасимо лише свій: `progressTimer === ticking`. */
  clearInterval(progressTimer);
  let pollDone;
  const polling = new Promise((resolve) => { pollDone = resolve; });
  const ticking = setInterval(async () => {
    if (await pollProgress(it)) return;
    clearInterval(ticking);
    if (progressTimer === ticking) progressTimer = null;
    pollDone();
  }, 700);
  progressTimer = ticking;

  /* Ширина прогону — та, у якій зараз стоїть полотно. Читається СИНХРОННО від
     входу у функцію (жодного `await` вище), тобто це та сама ширина, під яку
     дизайнер щойно натиснув, — рівно як `it` вище. Прогін однієї ширини кадрів
     інших не чіпає: ключ кадру несе ширину суфіксом. */
  const done = post('/api/shoot', { it, vp: canvasW })
    .catch((e) => ({ ok: false, error: e.message }));
  const res = await done;
  /* Приєднались до чужого прогону (сервер зводить другу спробу на ту саму
     ітерацію до наявної): відповідь приходить МИТТЄВО, а зʼємка йде далі, і
     кадри на диск кладе вона. Тому таймер тут НЕ гасимо, а чекаємо, поки
     опитування саме скаже «скінчилось»: інакше лічильник і живі кадри згасали б
     ще до першого такту — ця вкладка не бачила б ані прогресу, ані кадрів, ані
     слова. (Доти тут стояв коментар «прогрес уже було видно» — неправда за
     побудовою: відповідь `already` випереджає перший такт.) */
  if (res.already) {
    if (res.progress) { shootProgress = res.progress; renderPanel(); }
    await polling;
  }
  clearInterval(ticking);
  if (progressTimer === ticking) progressTimer = null;
  shootingIt = null;
  /* Скільки кадрів СПРАВДІ лягло на диск — читаємо ДО обнулення прогресу. Перша
     редакція обнуляла його рядком вище й казала «знято 0» саме тоді, коли зняти
     встигли найбільше; виправлення того нуля дало протилежну брехню — бралось
     `done`, а сервер рахує ним і `frame`, і `fail`. SIGTERM на зупинці вбиває
     Chromium, але не node, тож решта сторінок перетворюється на швидкі `fail`
     (виміряно живою перевіркою C у `tests/live/autoshoot.test.mjs`) — і зупинка
     на 2-му з 22 давала тост «зупинено, знято 22». Рахуємо `frames`.
     Беремо БІЛЬШЕ з двох спостережень: знімок у відповіді сервера знято після
     `finish()`, тобто він останнє слово на зупинці, а наш локальний свіжіший у
     гілці `already`, де відповідь приїхала на самому початку чужого прогону. */
  const frameCount = (snap) => (Array.isArray(snap?.frames) ? snap.frames.length : 0);
  const shotCount = Math.max(frameCount(shootProgress), frameCount(res.progress));
  shootProgress = null;

  const r = res.report || {};
  if (res.stopped) {
    toast(t('toastShootStopped', it, shotCount));
  } else if (res.already) {
    toast(t('toastShootAlready', it, shotCount));
  } else if (!res.ok) {
    /* Автостарт не сміє кидати модалку в обличчя: дизайнер її не просив. Ручний
       перезнім — навпаки, там `tell`, бо людина натиснула й чекає відповіді. */
    /* 0.33.0: Playwright без Chromium — людська причина й команда замість дампу; блок «Кадри» теж має це побачити. */
    if (res.code === 'no-browser') ensureSetup(true);
    const msg = res.code === 'no-browser'
      ? t('frShootNoBrowser', it) + (res.command || '')
      : r.failed?.length
        ? t('errShootPartial', it, r.shot?.length ?? 0)
          + r.failed.map((f) => t('errShootFailedItem', f.id, f.problem)).join('\n')
        : t('errShootCrashed', it)
          + (res.error || res.stderr || r.raw || t('errShootNoReason'));
    if (auto) toast(r.failed?.length ? t('toastShootAutoFailedCount', r.failed.length) : t('toastShootAutoFailedGeneric'));
    else tell(msg);
  } else {
    toast(t('toastShootDone', it, r.shot?.length ?? 0)
          + (r.left?.length ? t('toastShootLeftAlone', r.left.length) : ''));
  }
  await freshen();
  render();
  /* Автостарт, який цей прогін проковтнув (див. `maybeAutoShoot`): перевіряємо
     ще раз ЗАРАЗ, коли `shootingIt` уже порожній, — іншого приводу не буде,
     дизайнер уже й у «Огляді», і на своїй ітерації. Циклу немає: позначку
     `autoShootOff` ставить сам `maybeAutoShoot` ДО запуску, а сюди ми потрапляємо
     лише з ітерацією, чий автостарт справді відклали, і рівно один раз. */
  const deferred = autoShootDeferred;
  autoShootDeferred = null;
  if (deferred === picked && mode === 'canvas') maybeAutoShoot();
}

/**
 * Автостарт: після перевірки свіжості зняти те, що застаріло.
 *
 * ⛔ РІВНО ОДИН автостарт на набір застарілого. Позначку ставимо ДО запуску, а
 * знімає її `freshen()`, коли перелік застарілих СТАВ ІНШИМ (тобто макет
 * правили). Без цього сторінка, яка стабільно не знімається, давала б нову
 * зʼємку на КОЖЕН вхід у «Огляд»: `shootWithProgress` наприкінці кличе
 * `freshen()`, перелік лишається тим самим, а `autoShootOff` порожній — і
 * дизайнер отримує браузерний прогін щоразу, коли просто зайшов подивитись.
 * Ручна кнопка при цьому лишається доступна завжди: позначка глушить лише
 * автоматичний запуск, не людський.
 */
function maybeAutoShoot() {
  const check = checkOf();
  if (!check || !check.stale.length) return;
  /* Зʼємка ІНШОЇ ітерації — не привід забути автостарт цієї, а привід відкласти
     його. Кличуть нас лише вхід у «Огляд» і зміна ітерації, тож проста відмова
     означала «ніколи»: перемкнувся під час прогону — і лишився з ітерацією, де
     кадрів немає, а зняти їх уже ніхто не запропонує. Кінець прогону перевірить
     це місце ще раз (`shootWithProgress`). */
  if (shootingIt) { autoShootDeferred = picked; return; }
  if (autoShootOff.has(picked) || autoShootStopped.has(picked)) return;
  autoShootOff.add(picked);
  shootWithProgress(picked, { auto: true });
}

/* `keepFrame` — лише в «робочому вигляді»: рамка не переприсвоюється (кожне присвоєння `frame.src` перезавантажує
   документ). Для «Огляду» не діє: полотно перебудовується завжди, рамка там схована. */
/* ===== «Флоу» (Flow 2а, T13c-2): полотно `createFlowView` у `#flow-root`, заголовок, перевірки ===== */
let flowView = null, flowHostEl = null, flowGen = 0;
let flowShown = null;                 // розібраний файл, який зараз на полотні (для `flowTitle`)
let flowScopeSeen = null;
let flowSelRef = null, flowHoverRef = null;   // вибір і ховер із полотна (і з панелі); панель підсвічує їх БЕЗ повної перемальовки
/* `flowParsedNow` (справжній розбір файла без чернетки/«поза флоу», з нього `refOf` бере rawFlow/rawNode/synth) і `flowChecksNow` (перевірки відкритого
   флоу: ТОЙ САМИЙ перелік малює бейдж ⚠ у заголовку й крапки на рядках шарів) оголошено нагорі, поряд зі станом панелі «Агент»: її модель читає їх
   із першого ж `paintBar` (TDZ). */
const loadSet = (key) => { try { const a = JSON.parse(localStorage.getItem(key) ?? '[]'); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []); } catch (e) { return new Set(); } };
/* Згортання — окремо на ЗАДАЧУ (ітерації й флоу різних задач мають однакові id): набори живуть у памʼяті на життя сторінки (переживають `render()`
   і працюють, коли `localStorage` недоступний) і зберігаються під ключем із id задачі. */
const flowFoldedByKey = new Map();
const foldedSet = (key) => {
  if (!flowFoldedByKey.has(key)) flowFoldedByKey.set(key, loadSet(key));
  return flowFoldedByKey.get(key);
};
const flowFoldKeyNow = () => foldKey(flowScopeNow());
const flowFoldLayersKeyNow = () => foldLayersKey(flowScopeNow(), picked, flowId);
const flowFoldedNow = () => foldedSet(flowFoldKeyNow());
const flowLayersFolded = () => foldedSet(flowFoldLayersKeyNow());
/** Геометрія кадрів для перевірок і чернетки: `задача|ітерація|ключ кадру` → `{sha, v, done, p}`. Версія — `sha` кадру з манифеста: перезйомка → нова
 *  геометрія. `v` — лише `{flow, links}` (повні `els` не тримаємо) або `null`, коли геометрії нема. Кешується тільки 404 («нема»); 5xx і мережа — ні (повтор). */
const flowGeo = new Map();
let flowGeoVer = 0;                   // росте, коли приїхала НОВА геометрія: за ним видно, чи треба перемалювати перевірки й чернетку
let flowGeoTask = null;
const FLOW_GEO_PAR = 4;               // одночасних запитів геометрії
let flowGeoBusy = 0;
const flowGeoQueue = [];
const flowGeoKey = (fkey) => `${curTask?.id ?? ''}|${picked}|${fkey}`;
function flowGeoSlot() {
  return new Promise((res) => {
    const go = () => { flowGeoBusy++; res(() => { flowGeoBusy--; flowGeoQueue.shift()?.(); }); };
    if (flowGeoBusy < FLOW_GEO_PAR) go(); else flowGeoQueue.push(go);
  });
}
function flowGeoPeek(fkey) {
  const e = flowGeo.get(flowGeoKey(fkey));
  return e && e.done && e.sha === (shotManifest.shots?.[fkey]?.sha ?? '') ? e.v : null;
}
function flowGeoLoad(fkey) {
  const tid = curTask?.id ?? null;
  if (flowGeoTask !== tid) { flowGeo.clear(); flowGeoTask = tid; }   // відповідь, що летіла зі старої задачі, під ключем нової не осяде
  const shot = shotManifest.shots?.[fkey];
  if (!shot) return Promise.resolve(null);
  const k = flowGeoKey(fkey), sha = shot.sha || '';
  const old = flowGeo.get(k);
  if (old && old.sha === sha) return old.p;
  const e = { sha, v: null, done: false, p: null };
  const it = picked;
  const fail = () => { if (flowGeo.get(k) === e) flowGeo.delete(k); return null; };   // не «нема», а «спробуй наступного разу»
  e.p = flowGeoSlot().then((release) => fetch(`/shot-geo?it=${encodeURIComponent(it)}&node=${encodeURIComponent(fkey)}&v=${encodeURIComponent(sha)}`)
    .then((r) => (r.ok ? r.json() : (r.status === 404 ? null : Promise.reject(new Error(String(r.status))))))
    .then((d) => {
      if (flowGeo.get(k) !== e) return null;   // кеш скинуто (інша задача): результат не приймаємо
      e.v = d && typeof d === 'object' && !Array.isArray(d) ? { flow: d.flow ?? null, links: Array.isArray(d.links) ? d.links : [] } : null;
      e.done = true; if (e.v) flowGeoVer++; return e.v;
    })
    .catch(fail)
    .finally(release));
  flowGeo.set(k, e);
  return e.p;
}
/** Клавіші полотна «Флоу» вимкнені, коли їх чекає щось інше (спека T13c-2). */
function flowKeysEnabled(ev) {
  return mode3() === 'flow' && !homeOpen && !paletteOverlay && !shellModalOpen() && !typingIn(ev, document)
    && !aimShown().aim && !ev.repeat && !ev.isComposing;
}
/* ── flow-2c: П Т-В11 — «▶ Пройти» ──
   Оболонка лише проводить: стан і ходи — чисті `flow-walk.js` (Т-В2), панелька — `flow-walk-view.js` (Т-В8), підсвітка й замок — `flowView.setWalk`/`setLock('walk')` (Т-В7b/Т-В8).
   Виключність із коментуванням (DВ5): старт знімає приціл і закриває «Коментарі»; C/G під час проходу ЗУПИНЯЮТЬ його (`walkStop()` у `toggleAim`/`setCommentsOpen`), тож `walk` і `comment` не стикаються. */
const walkFlow = () => flowShown?.flows.find((f) => f.id === flowId) ?? null;
const walkOk = (flow) => !!flow && flowId !== DRAFT_ID && walkable(flow);
/** Гейт клавіш проходу — ті самі умови, що в клавіш полотна (режим «Флоу», не «Задачі», нема палітри/діалогу, не поле вводу, нема C/G). */
/** Відкриті спливні елементи «Флоу» (перелік перевірок, легенда «Показати», меню рядка дерева) володіють Esc/стрілками: перший Esc закриває їх, а не прохід (flow-2c: П Т-В15-fix2). */
const walkPopupOpen = () => flowChecksOpen || !!flowRootEl?.querySelector('.fv-legend.open') || !!document.querySelector('.ft-menu');
const walkKeysEnabled = (ev) => !!walk && !openDd && !walkPopupOpen() && flowKeysEnabled(ev);   // відкрите меню смуги (експорт, «⋯») володіє клавіатурою: Esc закриває його, а не прохід
function walkPaintBar() {
  const flow = walkFlow();
  if (walk && flow) walk.bar.show(walkBarModel(flow, walk.s, { t }));
}
/** Показати поточний крок: підсвітка й панелька, вибір вузла, камера (`fly`: при синхронізації з файлом камера лишається). */
function walkGo({ fly = true } = {}) {
  const flow = walkFlow();
  if (!walk || !flow || !flowView) return;
  const s = walk.s, at = walkAt(s), v = walkView(flow, s);
  flowView.setWalk({ at, nodes: v.nodes, steps: v.steps, mainEdges: v.mainEdges, curEdge: v.curEdge });
  walkPaintBar();
  focusAfter({ type: 'node', id: at });
  if (!fly) return;
  /* на основному шляху — разом із наступним вузлом, крім рішення (його гілки камера не вписує) */
  const onMain = !s.trail.length && flow.nodes.find((n) => n.id === at)?.kind !== 'decision';
  flowView.focus(at, onMain ? { withNext: s.main[s.i + 1] } : {});
}
function walkMove(act, to) {
  const flow = walkFlow();
  if (!walk || !flow) return;
  const s = walk.s;
  const next = act === 'next' ? walkNext(flow, s) : act === 'prev' ? walkPrev(s) : walkPick(flow, s, to);
  if (next === s) return;
  walk.s = next;
  walkGo();
}
/** Кінець проходу: підсвітка, панелька, замок (лише свій). Камера НЕ повертається (Р9). Безпечно, коли проходу нема. */
function walkStop() {
  if (!walk) {   // flow-2c: П Т-В15-fix2 — старт, що впав після `setLock('walk')`, не лишає замка назавжди
    let freed = false;
    try { if (flowView?.kit().locked() === 'walk') { flowView.setLock(null); freed = true; } } catch (e) { /* вид уже знищено */ }
    if (freed) paintIsland();
    return;
  }
  const w = walk;
  walk = null;
  try { flowView?.setWalk(null); } catch (e) { /* вид уже знищено */ }
  try { w.bar.hide(); w.bar.destroy(); } catch (e) { /* панельку вже прибрано */ }
  try { if (flowView?.kit().locked() === 'walk') flowView.setLock(null); } catch (e) { /* вид уже знищено */ }
  paintIsland();   // інструменти створення острівця знову живі (Т-В22)
}
function walkStart() {
  if (mode3() !== 'flow' || !flowView || homeOpen) return;
  const flow = walkFlow();
  if (!walkOk(flow)) return;
  const s = walkInit(flow);
  if (!s) return;
  walkStop();
  if (cmtOpen) setCommentsOpen(false);   // права панель поступається проходу (DВ5)
  aimOff();                               // приціл знято; панель «Агент» лишається
  flowView.setLock('walk');
  try {   // flow-2c: П Т-В15-fix2 — збій налаштування не лишає замка й напівзібраної панельки (`walkStop` без `walk` теж знімає замок)
  paintIsland();   // інструменти створення острівця вимкнено на час проходу (Т-В22)
  if (window.__dcWalkBarFail === true) { window.__dcWalkBarFail = false; throw new Error('walk bar seam'); }   // лише для живих тестів: один збій створення панельки
  const bar = createWalkBar(flowRootEl, {
    t,
    onPrev: () => walkMove('prev'),
    onNext: () => walkMove('next'),
    onPick: (to) => walkMove('pick', to),
    onOpenPage: (page) => {   // «Макет» із панельки: прохід зупиняється, сторінка відкривається
      const n = walkFlow()?.nodes.find((x) => x.id === walkAt(walk?.s ?? s));
      walkStop();
      selFollowsPage(page); pickedPage = page; pickedState = n?.state ?? null; BAR_ACTIONS.mode('layout');
    },
    onOpenSub: (id) => { walkStop(); openFlow(id); },
    onClose: () => walkStop(),
    bottomInset: () => islandInsetOver(flowRootEl.getBoundingClientRect()),
    axis: () => walkAxisLeft(islandEl.getBoundingClientRect(), flowRootEl.getBoundingClientRect()),   // P2: центр панельки = центр острівця
  });
  walk = { s, bar, flowId, it: picked };
  walkGo();
  } catch (e) {
    flowRootEl.querySelectorAll('.fv-walk').forEach((el) => el.remove());
    try { walkStop(); } catch (e2) { /* замок уже знято першим кроком */ }
  }
}
/** Після перебудови полотна (файл перечитано, приїхала геометрія): стан проходу — на нове флоу. Вузол кроку зник — тост і зупинка; інакше той самий крок без польоту камери. */
function walkSync() {
  if (!walk) return;
  const flow = walkFlow();
  if (walk.it !== picked) { walkStop(); return; }                                   // інша ітерація: прохід був про попередню
  const next = flow && flowId === walk.flowId && walkOk(flow) ? walkRebase(flow, walk.s) : null;
  if (!next) { walkStop(); toast(t('fwkLost')); return; }
  walk.s = next;
  walkGo({ fly: false });
}
/* Клавіші проходу — капчер на `document` ДО клавіш полотна й `flow-edit` (реєструється при завантаженні, вони — ледачо): `→`/`N` далі, `←`/`⇧N` назад, `Esc` вихід.
   Споживаємо лише поки прохід іде (`walkKeysEnabled`); `stopImmediatePropagation` — щоб `N` не вибрав ще й наступний вузол (`flowKeyOf` у клавіш полотна). */
document.addEventListener('keydown', (ev) => {
  if (!walkKeysEnabled(ev)) return;
  let act = null;
  if (!ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    if (ev.key === 'ArrowRight' && !ev.shiftKey) act = 'next';
    else if (ev.key === 'ArrowLeft' && !ev.shiftKey) act = 'prev';
    else if (ev.key === 'Escape') act = 'exit';
    else { const f = flowKeyOf(ev); if (f === 'next' || f === 'prev') act = f; }
  }
  if (!act) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (act === 'exit') walkStop(); else walkMove(act);
}, true);
/* ── flow-2c: П Т-В12 — експорт флоу ──
   Оболонка лише проводить: оркестратор — `flow-export.js` (Т-В9). Експорт нічого не пише у файли власника: PDF — друк, PNG — завантаження, текст — буфер обміну. */
/** Іконка й меню є лише у «Флоу» з побудованим полотном: не екран проблем (побитий `flow.json`), не «Макет»/«Огляд», не збій переліку сторінок. */
function flowExportOk() {
  return mode3() === 'flow' && !homeOpen && !!flowView && !!flowShown && flowId != null && flowId !== DRAFT_ID && flowShown.flows.some((f) => f.id === flowId);
}
let exportEpoch = 0;
let flowExporter = null;
function flowExp() {
  if (flowExporter) return flowExporter;
  flowExporter = createFlowExport({
    t,
    view: () => flowView,
    parsed: () => flowShown,
    flowId: () => flowId,
    width: () => canvasW,
    iteration: () => picked,
    gen: () => `${exportEpoch}:${taskSwitchGen}:${picked}`,   // зміна задачі чи ітерації посеред експорту скасовує його
    get settleMaxMs() { return window.__dcExportSeam?.settleMaxMs; },       // лише для живих тестів: скоротити межі очікування
    get printFallbackMs() { return window.__dcExportSeam?.printFallbackMs; },
    now: () => new Date(),
    toast: (msg) => toast(msg),
    /* Офскрін-вид «усі флоу»: ті самі знімки й геометрія, що в живого, але без клавіш, сховища й наслідків (жодного `document`-слухача після `destroy()`, жодного запису `dc-flow-*` у `localStorage` — лише читання, жодної адреси чи запису). */
    mkLiteView: (host) => {
      const v = createFlowView(host, flowViewDeps({
        onSelect() {}, onHover() {}, onSavePos: async () => false, onIntent() {}, onOpenFlow() {}, onComment() {}, onOpenPage() {}, onUnremove() {},
        onLockedClick() {}, toast() {}, keysEnabled: () => false,
        storage: { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set() {} },   // лише читання: легенда й розгорнуті екрани як у живому виді, а запису нема (П Т-В15-fix2)
      }));
      const gate = window.__dcExportSeam?.settleGate;   // лише для живих тестів: «знімок, що не відповідає» (проміс, який тест тримає чи не вирішує)
      return gate ? { ...v, settled: async () => { await gate; return v.settled(); } } : v;
    },
    async copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; } },   // нема дозволу чи фокуса → `false`, оркестратор завантажить файл
    download(blob, name) {
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; a.hidden = true;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
  });
  return flowExporter;
}
function flowExportRun(kind) {
  if (!flowExportOk()) return;
  return flowExp().run(kind);
}
/** Відкрити меню експорту там, де видно його кнопку: на широкому вікні — на ній, на вузькому (кнопка схована контейнерним запитом) — на «⋯». */
function flowExportMenu() {
  if (!flowExportOk()) return;
  const btn = bar.querySelector('[data-dd="export"]');
  openDd = btn && btn.getClientRects().length ? 'export' : 'exportx';
  paintBar();
  bar.querySelector('.dd--export .dd-item')?.focus({ preventScroll: true });
}

/** flow-2c: П Т-В12 — залежності полотна «Флоу» (знімки, геометрія, назви, сховище). Виведено з `ensureFlowView`, щоб офскрін-вид експорту (`mkLiteView`) брав ТІ САМІ джерела знімків і геометрії,
 *  що й живий; `overrides` замінює лише те, що офскрін-вид не мусить робити (клавіші, сховище, наміри). Поведінка живого виду не змінилась: без `overrides` обʼєкт той самий. */
function flowViewDeps(overrides = {}) {
  return {
    t,
    shotSrc(key) {
      const fkey = frameKey(key, canvasW), shot = shotManifest.shots?.[fkey];
      /* `v` = `shotVersion(shot)` (хеш байтів кадру): ПЕРЕЗЙОМКА міняє URL — інакше запамʼятоване «битим» посилання
         тримало б кадр на «немає знімка» до перезавантаження. */
      return shot ? `/shot?it=${encodeURIComponent(picked)}&node=${encodeURIComponent(fkey)}&v=${encodeURIComponent(shotVersion(shot))}` : null;
    },
    shotInfo(key) {
      const shot = shotManifest.shots?.[frameKey(key, canvasW)];
      return shot ? { stale: !!shot.stale, problem: shot.problem ?? null } : null;
    },
    shotSize(key) {
      const shot = shotManifest.shots?.[frameKey(key, canvasW)];
      const w = shot ? num(shot.w) : null, h = shot ? num(shot.h) : null;
      return w && h ? { w, h } : null;
    },
    geoOf: (key) => flowGeoLoad(frameKey(key, canvasW)),
    flowTitle: (id) => flowShown?.flows.find((f) => f.id === id)?.title ?? id,
    onOpenFlow: (id) => openFlow(id),
    onComment: (ref) => flowComment(ref),
    onOpenPage: (page, stateId) => { selFollowsPage(page); pickedPage = page; pickedState = flowStateQueryOf(page, stateId); BAR_ACTIONS.mode('layout'); },
    onSelect: (sel) => { flowSelRef = sel?.type === 'node' ? sel.id : null; flowPanelHighlight({ sel: flowSelRef }); },
    onHover: (id) => { flowHoverRef = id ?? null; flowPanelHighlight({ hover: flowHoverRef }); },
    onSavePos: flowSavePos,
    onIntent: (intent) => onFlowIntent(intent),
    onIntents: (list) => onFlowIntents(list),          // flow-2g Г3: «прибрати вибране» — одним кроком ⌘Z
    removeEditOf: flowRemoveEditOf,
    onUnremove: (id) => { flowUnremove(id); },
    toast: (msg) => toast(msg),
    keysEnabled: flowKeysEnabled,
    scope: flowScopeNow,
    onLockedClick: () => agentToast('ptOnScreens'),   // Т-В21: під замком `comment` вузол/ребро без кадру — підказка, куди клацати
    storage: { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* без сховища налаштування виду не памʼятаються */ } } },
    ...overrides,
  };
}
function ensureFlowView() {
  if (flowView) return flowView;
  flowHostEl = document.createElement('div');
  flowHostEl.className = 'fv-host';
  flowRootEl.appendChild(flowHostEl);
  flowHeadEl.addEventListener('click', (ev) => {
    if (ev.target.closest?.('#walkbtn')) { walkStart(); return; }   // flow-2c: П Т-В11
    const b = ev.target.closest?.('.ft-crumb[data-flow]');
    if (b) { openFlow(b.dataset.flow); return; }
    const li = ev.target.closest?.('.fv-checks-list li[data-ref]');
    if (li) { showFlowCheck(li); return; }
    if (ev.target.closest?.('.fv-checks')) setFlowChecksOpen(!flowChecksOpen);
  });
  /* Подвійний клік по назві флоу в крихтах → поле перейменування на його рядку в дереві (подія `flow-crumb-dbl` на корені панелі; без панелі — нічого). */
  flowHeadEl.addEventListener('dblclick', (ev) => {
    const c = ev.target.closest?.('.ft-crumb[data-flow], .fv-crumbs b');
    if (!c || !flowTreeEdit || mode3() !== 'flow') return;
    const id = c.dataset.flow ?? flowId;
    if (id) flowPanelRoot()?.dispatchEvent(new CustomEvent('flow-crumb-dbl', { detail: { id } }));
  });
  flowHeadEl.addEventListener('keydown', (ev) => {
    const li = ev.target.closest?.('.fv-checks-list li[data-ref]');
    if (!li || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault(); showFlowCheck(li);
  });
  document.addEventListener('pointerdown', (ev) => {
    if (flowChecksOpen && !ev.target.closest?.('.fv-checks-wrap')) setFlowChecksOpen(false);
  }, true);
  /* Escape з відкритим переліком закриває ЛИШЕ його: обробник стоїть ДО обробника полотна (той самий `document`, порядок підписки) і гасить подію,
     тож вибір вузла тим самим натисканням не знімається. */
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !flowChecksOpen || mode3() !== 'flow') return;   // прихований перелік чужих Escape не їсть
    setFlowChecksOpen(false); ev.preventDefault(); ev.stopImmediatePropagation();
  });
  flowView = createFlowView(flowHostEl, flowViewDeps());
  objBadges = createObjBadges(flowView, { t, onScope: (fid, nid) => agentScope(fid, nid), labelOf: (fid, nid) => agentLookup.nodeLabel(fid, nid) });
  /* Редагування на полотні (етап Б): наміри йдуть у `deps.onIntent` (контролер запису), решту залежностей (`removeEditOf`, `onUnremove`, `keysEnabled`, `onOpen*`) воно бере з `kit().deps()`.
     Вибір екрана показує відкривні сторінки й стани дерева сторінок. Зміна інструмента → острівець (кнопки V S D A тримають `aria-pressed` з `flowEdit.tool()`). */
  flowEdit = createFlowEdit(flowView, { t, pages: () => flattenPages(panelPages).filter((f) => f.kind !== 'folder').map((f) => ({ id: f.page.id, name: f.page.name, kind: f.kind === 'state' ? 'state' : 'page' })) });
  flowEdit.on('tool', () => paintIsland());
  return flowView;
}
/** Дія вузла «Коментар» (Т-В10c): кадр у центр, форма на ньому (0.42: адресат — у полі, панелей не відкриваємо). Не намір і не правка — дія оболонки. */
async function flowComment(ref) {
  if (!flc) return;   // шар піднімає вхід у «Флоу» (`applyMode`); дія вузла без нього неможлива
  await flowView?.focus(ref);
  const r = await flc?.composeAt(ref);
  if (r === 'nogeo' || r === 'nocard') toast(t('fpnNoGeo')); else if (r === 'noelement') toast(t('fpnNoElement'));
}
/** Піднімає `flc` (раз): коментатор живе в постійному `.fv-host` (DВ15), тож монтується один раз і не потребує `invalidate()` при перестворенні виду. */
function ensureFlc() {
  if (flc) return flc;
  const view = ensureFlowView();
  const kit = () => view.kit();
  flc = overviewComments({
    canvasEl: flowHostEl,
    cam: () => { const c = view.camera(); return { x: c.x, y: c.y, scale: c.s }; },
    cards: () => kit().frames(),
    cardsAt: (tt) => kit().framesAt(tt),
    cardW: () => canvasW,
    head: 0, via: 'flow', bodySel: '.fv-frame',
    imgOf: (card) => kit().imageOf(card.id),
    picked: () => picked,
    channel: () => (noTeamComments() ? 'local' : 'dual'),
    frameKeyOf: (card) => frameKey(card.key, canvasW),
    shotOf: (card) => shotManifest.shots?.[frameKey(card.key, canvasW)] || null,
    camTo: (c) => { view.flyTo({ x: c.x, y: c.y, s: c.scale }); },
    focusCard: (card) => { view.focus(card.id); },
    unfold: (card) => view.unfold(card.id, true),
    /* Лічильник-кластер (DВ9): хоч один командний пін — «Коментарі», інакше «Агент». Відкриті «Коментарі» не перемикаємо. */
    onCluster: clusterPanel,
    audiences: cmtAudiences,
    /* Режим коментування = замок полотна `comment`: вузли без кадру не тягаються й не виділяються, кадр бере коментатор. (Замок проходу `walk` — окремо: `onArmed(false)` його не чіпає.) */
    onAim: (css) => aimCursorOn(flowHostEl, 'fv-aim', css),   // 0.42: той самий курсор прицілу, що на «Огляді»
    onArmed: (on) => { if (on) view.setLock('comment'); else if (view.kit().locked() === 'comment') view.setLock(null); },   // знімаємо лише СВІЙ замок: замок проходу `walk` не наш
    host: commentsHost('flow', { bottomInset: () => islandInsetOver(flowRootEl.getBoundingClientRect()), enterSends: true }),
    offLabel: (n) => t('pinsOffFrame', n),
    fail: (e) => toast(t('toastOverviewCommentsDown', (e && e.message) || String(e))),
  });
  view.on('camera', () => flc.tick());
  /* `render` летить і під час проходу в «Огляді»/«Макеті», коли `flc` вимкнено: перебудова ЛИШЕ на своїй поверхні. */
  view.on('render', () => { if (cmtSurface() === 'flow') { flc.rebuild(); flowCmtApply(); } });
  new ResizeObserver(() => flc.remeasure()).observe(flowHostEl);   // панель оболонки стискає полотно без `resize` вікна
  return flc;
}
let flowChecksOpen = false;           // перелік перевірок відкритий; переживає `paintFlowHead()` (він іде на кожен render і приїзд геометрії)
function setFlowChecksOpen(on) {
  flowChecksOpen = on;
  flowHeadEl.querySelector('.fv-checks-list')?.toggleAttribute('hidden', !on);
  flowHeadEl.querySelector('.fv-checks')?.setAttribute('aria-expanded', on ? 'true' : 'false');
}
/** «Показати» з переліку перевірок: камера до вузла зі спалахом, перелік закривається (інакше він затуляє спалах). */
function showFlowCheck(li) {
  setFlowChecksOpen(false);
  flowView?.focus(li.dataset.ref, { pulse: true });
}
/** Полотно віддає стан параметрично (`page` батька + id стану), а «Макет» чекає сам запит стану (`pickedState` — обʼєкт, як у `openCard`):
 *  id → `state` зі стану вузла відкритого флоу (потім — решти флоу). Не знайшли — без стану: відкриваємо сторінку, не вгадуємо. */
function flowStateQueryOf(page, stateId) {
  if (!stateId) return null;
  const flows = flowParsedNow?.flows ?? [];
  const ordered = [...flows.filter((f) => f.id === flowId), ...flows.filter((f) => f.id !== flowId)];
  for (const f of ordered) for (const n of f.nodes) {
    if (n.page !== page) continue;
    const st = n.states.find((x) => x.id === stateId && x.state);
    if (st) return st.state;
  }
  return null;
}
const flowPanelRoot = () => document.querySelector('#pages-panel > .ft-root');
/** Підсвітка рядків панелі (вибір/ховер/відкритий флоу) БЕЗ повної перемальовки: вузли DOM, прокрутка й фокус цілі. */
function flowPanelHighlight(h) {
  const r = flowPanelRoot();
  if (r) setPanelHighlight(r, h);
}
/** Ліва панель «Флоу»: дерево флоу й шари відкритого. `false` — малювати нічого (не «Флоу», рейка, помилка переліку сторінок): лишається звичайна панель. */
function paintFlowPanel() {
  const el = document.getElementById('pages-panel');
  if (!el || mode3() !== 'flow' || panelCollapsed || !flowShown) return false;
  let root = el.querySelector(':scope > .ft-root');
  if (!root) {
    el.innerHTML = `<div class="panel-top"><button class="icob" data-act="panel" title="${esc(t('collapsePanel'))}">${ico('chevleft')}</button></div><div class="ft-root"></div>`;
    root = el.querySelector(':scope > .ft-root');
  }
  wireFlowPanel(el);
  renderFlowPanel(root, {
    parsed: flowShown, flowId, t,
    folded: flowFoldedNow(), foldedKey: flowFoldKeyNow(),
    foldedLayers: flowLayersFolded(), foldedLayersKey: flowFoldLayersKeyNow(),
    problemsByRef: flowChecks(flowChecksNow, flowId).byRef,   // той самий перелік, що в бейджі ⚠
    sel: flowSelRef, hover: flowHoverRef,
    edit: flowTreeEdit,
  });
  return true;
}
function wireFlowPanel(el) {
  if (el._flowWired) return;
  el._flowWired = true;
  el.addEventListener('flow-open', (e) => { openFlow(e.detail.id); });
  el.addEventListener('loose-open', () => { openFlow(LOOSE_ID); });
  el.addEventListener('layer-select', (e) => {
    const ref = e.detail.ref;
    flowSelRef = ref;
    flowView?.select({ type: 'node', id: ref });
    flowPanelHighlight({ sel: ref });
    flowView?.focus(ref);                       // без спалаху: спалах — лише для «Показати» з переліку перевірок
  });
  el.addEventListener('layer-hover', (e) => {
    flowHoverRef = e.detail.ref ?? null;
    flowView?.hover(flowHoverRef);
    flowPanelHighlight({ hover: flowHoverRef });
  });
  /* Правка дерева (Т-Б13): `+ новий флоу`, перейменування, прибрати, перенести — наміри до контролера запису; відкриття нового/наступного флоу — `onTreeIntent`. */
  el.addEventListener('flow-intent', (e) => { onTreeIntent(e.detail).catch(() => {}); });
  /* Alt+клік шле fold-change і для нащадків, що не змінились: це «перевір», а не «щось змінилось». Рядки вже перемальовані
     самою панелею — звіряємо лише підсвітку з тим, що знає оболонка. */
  el.addEventListener('fold-change', () => { flowPanelHighlight({ sel: flowSelRef, hover: flowHoverRef, flowId }); });
}
/** Вузол відкритого флоу за id з розбору й сирого файла: `{rawNode, ref}` | `null` (нема / не сирий запис). `flowRefOf` дає індекси в `flowRaw`, `rawNode` — сам запис. */
function flowRefOf(fid, nodeId) {
  const fl = flowParsedNow?.flows.find((f) => f.id === fid);
  const n = fl?.nodes.find((x) => x.id === nodeId);
  if (!fl || !n || !Number.isInteger(fl.rawFlow) || fl.rawFlow < 0 || !Number.isInteger(n.rawNode)) return null;
  const rawNode = flowRaw?.flows?.[fl.rawFlow]?.nodes?.[n.rawNode];
  return { rawFlow: fl.rawFlow, rawNode: n.rawNode, flowId: fid, nodeId, page: rawNode?.page ?? null, kind: rawNode?.kind, pos: rawNode?.pos, synth: !!fl.synth };
}
/** Розкладка з полотна → намір `node-layout` через ТОЙ САМИЙ контролер (одна черга, стек ⌘Z, без журналу й без коміту в історію). `from` — сирий `pos` вузла з файлу
 *  (`null`, коли його нема); не цілі `col/row` у файлі — не гадаємо, відмова `stale`. Вирішується ПІСЛЯ `accept` (нова розкладка вже в `show()`) — вузол не мигає. */
async function flowSavePos(fid, changes) {
  if (fid === DRAFT_ID || fid === LOOSE_ID) return false;     // захист у глибину: ці флоу readonly
  const moves = [];
  for (const c of changes) {
    const r = flowRefOf(fid, c.nodeId);
    const p = r?.pos;
    const from = p === undefined || p === null ? null : (typeof p === 'object' && Number.isInteger(p.col) && Number.isInteger(p.row) ? { col: p.col, row: p.row } : undefined);
    if (!r || from === undefined) { await finishWrite({ ok: false, reason: 'stale' }); return false; }
    moves.push({ node: { id: c.nodeId, kind: typeof r.kind === 'string' && r.kind !== '' ? r.kind : 'screen', page: r.page }, from, to: { col: c.cell.col, row: c.cell.row } });
  }
  const r = await onFlowIntent({ op: 'node-layout', flow: fid, moves });
  return r.ok === true;
}

/* ── Запис із полотна, дерева й ⌘Z: наміри → контролер запису ──
   Усе, що змінює флоу, іде ОДНИМ шляхом (`ctl.commit`/`undo`/`redo`/`dropEdit`) і закінчується в `finishWrite`: тост за єдиною мапою `toastKeyFor`
   (`agErr*`), а будь-яка відмова — `render()`, щоб вузол/кінець став на місце. Нічого не кидає (контролер не кидає, а збій обгортки — теж відмова). */
function focusAfter(focus) {
  if (!focus || !flowView || mode3() !== 'flow') return;
  if (focus.type === 'node' && typeof focus.id === 'string') { flowSelRef = focus.id; flowView.select({ type: 'node', id: focus.id }); flowPanelHighlight({ sel: flowSelRef }); }
  else if (focus.type === 'edge' && Number.isInteger(focus.id)) { flowSelRef = null; flowView.select({ type: 'edge', id: focus.id }); flowPanelHighlight({ sel: null }); }
}
/** Результат контролера → тост і (при відмові) перемальовка. `kind` — `'undo'`/`'redo'` для скасування (`note: 'changed'` теж варте тосту). Повертає сам результат. */
async function finishWrite(r, kind = null) {
  const res = r && typeof r === 'object' ? r : { ok: false, reason: 'error' };
  const key = toastKeyFor(kind ? { type: kind } : null, res);
  if (key) agentToast(key);
  if (res.ok !== true) {
    /* нічого не записано й нічого не змінилось (`empty`, `scope-changed`, тихий `no-change`) — перемальовувати нема чого; ще одна операція в черзі —
       її власний `accept` віддасть свіжий знімок, перемальовка тут гналася б з нею. */
    const quiet = res.reason === 'empty' || res.reason === 'scope-changed' || (res.reason === 'no-change' && !res.code);
    let busy = false;
    try { busy = editCtlNow().busy() === true; } catch (e) { /* без контролера черги нема */ }
    if (!quiet && !busy) { try { await render(); } catch (e) { /* перемальовка не мусить валити жест */ } }
  } else {
    if (res.focus) { try { focusAfter(res.focus); } catch (e) { /* фокус — косметика: запис уже лежить */ } }
    /* відкрита історія цієї ітерації не мусить застаріти: запис змінив flow.json — перечитуємо список без закриття панелі (помилка — стара картина). */
    try { if (!histRestoring && histOpen && histOpen.id === picked) histRefresh(histOpen.id).catch(() => {}); } catch (e) { /* історія — другорядна */ }
  }
  return res;
}
async function onFlowIntent(intent) {
  let r;
  try { r = await editCtlNow().commit(intent); } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
  return finishWrite(r);
}
/** flow-2g Г3: група намірів («прибрати вибране») ОДНИМ кроком ⌘Z (`commitMany` контролера); тост і перемальовка — той самий `finishWrite`. */
async function onFlowIntents(list) {
  let r;
  try { r = await editCtlNow().commitMany(list); } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
  return finishWrite(r);
}
/** ⌘Z / ⇧⌘Z і кнопки ↶ ↷: лише «Флоу» з дозволеною правкою. */
async function flowUndoRedo(kind) {
  if (mode3() !== 'flow' || !flowEditNow) return null;
  if (flowView?.kit().locked() === 'walk') return null;   // під проходом ↶/↷ вимкнені, тож і ⌘Z не пише у flow.json з-під нього
  const ctl = editCtlNow();
  let r;
  try { r = await (kind === 'redo' ? ctl.redo() : ctl.undo()); } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
  return finishWrite(r, kind);
}
/** `removeEditOf` полотна (I-11): id запису `remove-*`, що прибрав цей елемент, — лише якщо його ще не взято (`new`, без відповідей агента). Найновіший за `n`. Нема — `null`. */
function flowRemoveEditOf(ref) {
  const fid = flowId, same = (a, b) => a?.from === b?.from && a?.to === b?.to && String(a?.el ?? '') === String(b?.el ?? '');
  let best = null;
  for (const e of editsRaw) {
    if (!e || e.flow !== fid || isTaken(e) || !e.target) continue;
    const tg = e.target;
    const hit = ref.edge !== undefined ? e.kind === 'remove-edge' && same(tg.edge, ref.edge)
      : ref.state !== undefined ? e.kind === 'remove-node' && `${tg.node}#${tg.state}` === ref.state
      : ref.node !== undefined ? e.kind === 'remove-node' && tg.node === ref.node && (tg.state === undefined || tg.state === null)
      : ref.flow !== undefined ? e.kind === 'remove-flow' && tg.flow === ref.flow : false;
    if (hit && (best === null || (e.n ?? 0) > (best.n ?? 0))) best = e;
  }
  return best ? best.id : null;
}
/** «Не прибирати»: скасувати запис журналу контролером (зміст першим, потім запис) — те саме, що ↶ у картці, але без стека. */
async function flowUnremove(id) {
  let r;
  try { r = await editCtlNow().dropEdit(id); } catch (e) { r = { ok: false, reason: 'error', message: e?.message }; }
  return finishWrite(r);
}
/** Події дерева флоу (`flow-intent`): намір → контролер; новий флоу відкривається, прибраний поточний → батько чи перший. */
async function onTreeIntent(it) {
  if (!it || typeof it !== 'object') return;
  let next = null;
  if (it.op === 'remove-flow' && it.flow === flowId && flowParsedNow) {
    next = flowCrumbs(flowParsedNow, it.flow).at(-2)?.id ?? flowTree(flowParsedNow).map((n) => n.id).find((id) => id !== it.flow) ?? null;
  }
  const r = await onFlowIntent(it);
  if (r.ok !== true) return;
  try {
    if (it.op === 'add-flow' && r.focus?.type === 'flow') await openFlow(r.focus.id);
    else if (it.op === 'remove-flow' && it.flow === flowId && next !== null) await openFlow(next);
  } catch (e) { /* відкриття — косметика: запис уже лежить */ }
}
document.addEventListener('keydown', (ev) => {
  if (mode3() !== 'flow' || !flowEditNow) return;
  const k = undoKeyOf(ev, NAV_MAC);
  if (!k || !flowKeysEnabled(ev)) return;
  ev.preventDefault();
  flowUndoRedo(k);
}, true);

/** Заголовок полотна: крихти, бейдж чернетки, бейдж перевірок. Увесь текст з даних — через `textContent` (крихти екранує `esc`). */
function paintFlowHead(shown, state, checks, editWhy = '') {
  flowHeadEl.textContent = '';
  const crumbs = document.createElement('span');
  crumbs.className = 'fv-crumbs';
  crumbs.innerHTML = crumbsHTML(flowCrumbs(shown, flowId));   // `crumbsHTML` екранує назви
  flowHeadEl.append(crumbs);
  if (state === 'draft') {
    const b = document.createElement('span');
    b.className = 'fv-draft-badge';
    b.textContent = t('fvDraftBadge');
    flowHeadEl.append(b);
  }
  const shownFlow = shown.flows.find((f) => f.id === flowId);
  if (state !== 'draft' && flowId !== DRAFT_ID && shownFlow && walkable(shownFlow)) {   // flow-2c: П Т-В11 — «▶ Пройти»: лише коли є що проходити
    const wb = document.createElement('button');
    wb.type = 'button'; wb.id = 'walkbtn'; wb.className = 'fv-walkbtn';
    wb.textContent = `▶ ${t('fwkWalk')}`;
    flowHeadEl.append(wb);
  }
  const { flowLevel, byRef } = flowChecks(checks, flowId);
  const list = [...flowLevel, ...[...byRef.values()].flat()];
  if (!list.length) flowChecksOpen = false;
  if (list.length) {
    const wrap = document.createElement('span');
    wrap.className = 'fv-checks-wrap';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fv-checks';
    btn.title = t('flowChecksTitle');
    btn.textContent = `⚠ ${list.length}`;
    btn.setAttribute('aria-controls', 'fv-checks-list');
    btn.setAttribute('aria-expanded', flowChecksOpen ? 'true' : 'false');
    const ul = document.createElement('ul');
    ul.className = 'fv-checks-list'; ul.id = 'fv-checks-list'; ul.hidden = !flowChecksOpen;
    for (const c of list) {
      const li = document.createElement('li');
      li.textContent = c.text;
      if (c.ref) { li.dataset.ref = c.ref; li.tabIndex = 0; li.setAttribute('role', 'button'); }   // «Показати»: камера до вузла зі спалахом
      ul.append(li);
    }
    wrap.append(btn, ul);
    flowHeadEl.append(wrap);
  }
  if (editWhy) {   // причина, чому правка вимкнена (Т-Б16): один рядок, не тост — тост згас би за 3 с, а причина лишається, поки діє
    const why = document.createElement('span');
    why.className = 'fv-why';
    why.textContent = t(editWhy);
    flowHeadEl.append(why);
  }
}
/** Що на полотні «Флоу»: вибір флоу (адреса → `dc-flow-last` → перший корінь → чернетка), перевірки, заголовок. Полотно показується ОДРАЗУ;
 *  геометрія кадрів приїжджає після — тоді вид і перевірки перемальовуються (камера та сама: той самий `scope`). */
function buildFlow(task, { panel = true } = {}) {
  const gen = ++flowGen;
  flowHeadEl.textContent = '';
  const view = ensureFlowView();
  flowRootEl.querySelector('.fv-err')?.remove();
  if (pagesError) {
    /* Перелік сторінок не завантажився: звіряти граф нема з чим, а вигадані «немає сторінки» збрехали б. Смуга каже «Флоу», тож у сітку
       не відступаємо — кажемо причину. */
    flowHostEl.hidden = true;
    walkStop();   // екран помилки не має ні панельки проходу, ні замка
    flowEditNow = false; flowTreeEdit = false;
    view.show({ parsed: null, flowId: null, width: canvasW, scope: null, checks: [], readonly: true });
    const err = document.createElement('div');
    err.className = 'fv-err';
    err.textContent = t('errPagesLoadFailed', pagesError);
    flowRootEl.append(err);
    nodeProblems = []; paintFlowProblems();
    flowShown = null; flowParsedNow = null; flowChecksNow = [];   // панель «Флоу» нема з чого малювати: лишається дерево сторінок
    paintBar();   // flow-2c: П Т-В12 — полотна нема: іконки експорту теж
    agentAfterFlowPaint();
    return;
  }
  flowHostEl.hidden = false;
  const flat = flattenPages(panelPages).filter((f) => f.kind !== 'folder');
  const openable = flat.map((f) => ({ id: f.page.id, name: f.page.name }));
  const parentOfId = new Map(flat.map((f) => [f.page.id, f.parent]));
  const parsed = readFlows(flowRaw, openable);
  const state = flowStateOf(flowRaw, flowError, parsed);
  nodeProblems = parsed.problems;
  const typical = (key) => flowGeoPeek(frameKey(key, CANVAS_W));
  const draftLinks = (id) => { const g = typical(id); return g && Array.isArray(g.links) ? g.links : null; };

  const paint = (withPanel = true) => {
    if (gen !== flowGen || mode3() !== 'flow') return;
    let shown = parsed;
    if (state === 'draft') {
      shown = { ...parsed, flows: [draftFlow(openable, draftLinks, (id) => parentOfId.get(id) ?? null)] };
      flowId = DRAFT_ID;
    } else if (state === 'broken') {
      flowId = null;
    } else {
      const ids = new Set(parsed.flows.map((f) => f.id));
      let last = null;
      try { last = localStorage.getItem(flowLastKey()); } catch (e) { last = null; }
      if (flowId === LOOSE_ID) { /* «Поза флоу» — свідомий вибір (дерево, T13c-3) */ }
      else if (!(flowId && ids.has(flowId))) flowId = last && ids.has(last) ? last : (flowTree(parsed)[0]?.id ?? parsed.flows[0]?.id ?? null);
      if (flowId === LOOSE_ID) shown = { ...parsed, flows: [...parsed.flows, looseFlow(parsed.orphans)] };
    }
    flowShown = shown; flowParsedNow = parsed;
    const scopeNow = `${picked}|${flowId}|${canvasW}`;
    if (scopeNow !== flowScopeSeen) { flowScopeSeen = scopeNow; flowSelRef = null; flowHoverRef = null; }   // полотно скидає свій вибір при зміні scope — копія оболонки теж
    const checks = state === 'flows' ? checkFlows(parsed, typical) : [];
    flowChecksNow = checks;
    const shownFlow = shown.flows.find((f) => f.id === flowId);
    const editWhy = flowEditWhy(state, parsed);
    const edit = editWhy === '' && state === 'flows' && !!shownFlow && !shownFlow.readonly && !shownFlow.synth;
    flowEditNow = edit;
    /* Дерево (+ новий флоу, «⋯», перетягування) правиться, коли файл правиться взагалі: v3, обидва файли читаються. Не залежить від того, який флоу відкрито (є й порожній «чернетковий» вид). */
    flowTreeEdit = editWhy === '' && (state === 'flows' || state === 'draft');
    /* Стек ⌘Z — на пару «ітерація | флоу»: інший флоу чи ітерація — чистий стек (той самий ключ нічого не чіпає, тож повторні `paint` безпечні). */
    if (picked && curTask) editCtlNow().setScope(`${picked}|${flowId}`);
    paintFlowHead(shown, state, checks, editWhy);
    view.show({ parsed: shown, flowId, width: canvasW, scope: `${picked}|${flowId}|${canvasW}`, checks, readonly: !!shownFlow?.readonly, edit });
    paintFlowProblems();
    agentAfterFlowPaint();
    walkSync();   // flow-2c: П Т-В11 — файл перечитано / приїхала геометрія
    paintBar();   // flow-2c: П Т-В12 — іконка експорту з'являється, коли полотно побудоване (флоу відкрито), і зникає, коли ні
    if (withPanel) paintFlowPanel();
  };
  /* Панель з `render()` малює `renderPanel()` одразу ПІСЛЯ `applyMode` (`panel: false`): інакше повна перебудова `innerHTML` ішла б двічі. */
  paint(panel);   // `flowId` міг змінитись (вибір за замовчуванням, відкинутий `fl`): адресу перепише `nav.sync()` наприкінці `render()`
  /* Геометрія кадрів ТИПОВОЇ ширини (незалежно від ширини полотна): на вужчих елементи можуть бути сховані, і перевірка збрехала б
     `el-missing`. Приїхала нова — перемальовуємо один раз. */
  const before = flowGeoVer;
  const keys = new Set([...framesOf(parsed).map((f) => f.key), ...(state === 'draft' ? openable.map((p) => p.id) : [])]);
  Promise.all([...keys].map((k) => flowGeoLoad(frameKey(k, CANVAS_W)))).then(() => {
    if (flowGeoVer !== before) paint();
  });
}
/** Відкрити флоу: запис стека (`nav.sync()` стоїть наприкінці `render()`), `dc-flow-last:<задача>/<it>` — для наступного відкриття. Кличе дерево (T13c-3). */
function openFlow(id) {
  walkStop();   // flow-2c: П Т-В11 — інший флоу: прохід не переходить
  return navigating(() => {
    flowId = id; flowIdIt = picked; flowIdTask = curTask?.id ?? null;
    try { if (picked && id !== LOOSE_ID && id !== DRAFT_ID) localStorage.setItem(flowLastKey(), id); } catch (e) { /* без сховища «останній флоу» не памʼятається */ }
    return render();
  });
}
function applyMode(task, { keepFrame = false } = {}) {
  if (walk && !(mode === 'canvas' && canvasView === 'flow')) walkStop();   // flow-2c: П Т-В11 — вийшли з «Флоу»: `applyMode` іде й на кожному перечитуванні, тож зупиняє лише справжню зміну режиму
  if (mode === 'canvas' && canvasView === 'flow') {
    /* «Флоу»: рамка й стара сітка приховані, `buildCanvas` не кличемо; коментарів тут нема — відкриту панель закриваємо. */
    frameHash = null;
    stage.hidden = true; canvasEl.hidden = true; flowRootEl.hidden = false;
    ovc.leave();
    buildFlow(task, { panel: false });
    ensureFlc().enter();   // ПІСЛЯ `buildFlow`: кадри вже на полотні, габарит `.fv-host` справжній
    cmtViewSwitch();
    return;
  }
  flowRootEl.hidden = true;
  flc?.leave();
  flowCmtDrop();   // вийшли з «Флоу»: відкладений показ уже нікуди
  if (flowChecksOpen) setFlowChecksOpen(false);   // вийшли з «Флоу»: перелік не лишається «відкритим» невидимим
  if (mode === 'canvas') {
    frameHash = null;
    // ховаємо СЦЕНУ, а не рамку: рамка лежить у сцені, і сцена зі своєю підкладкою
    // накрила б полотно «Огляду» світлим прямокутником
    stage.hidden = true; canvasEl.hidden = false;
    buildCanvas(task);
    cmtViewSwitch();
    ovc.enter();
  } else {
    ovc.leave();
    canvasEl.hidden = true; stage.hidden = false;
    /* Хвіст стану — ОСТАННІМ і вже екранованим (`stateQuery`), рівно як у
       `bin/shoot.mjs`: інакше живий вид і кадр показували б різні екрани. Наші
       параметри стан перебити не може — це стереже `checkState`. */
    if (!keepFrame) {
      frame.src = (picked && pickedPage)
        ? `/commented?it=${encodeURIComponent(picked)}&page=${encodeURIComponent(pickedPage)}`
          + `&host=1${stateQuery(pickedState)}${hashFor(frameHash, picked, pickedPage)}`
        : (picked ? `/commented?it=${encodeURIComponent(picked)}&host=1` : 'about:blank');
      frameHash = null;
      setFrameRaw(false);   // рамка йде на `/commented`: до `load` вважаємо макет живим (`render` уже намалював смугу — тож із перемальовкою)
      /* Нова сторінка в рамці — новий коментатор: старий знімок і готовність уже не про неї (`ready` поверне нове). */
      /* Змінилась адреса (ітерація/канал/сторінка) — вибір, редагування й чернетка належать старому документу. */
      const srcNow = frame.getAttribute('src');
      dropFrameCmt({ sel: srcNow !== lastFrameSrc });
      lastFrameSrc = srcNow;
      /* Інша сторінка, стан, ітерація чи задача (інший стан тієї ж сторінки — теж нова адреса) — сцена починає згори.
         Злітна смуга (`body.dc-tpl .cv-stage`) робить сцену прокрутною, а `scrollIntoView` у макеті прокручує й її; без скидання
         наступна сторінка відкривалась із схованими верхніми ~100 px. Хвіст `#…` не рахується: та сама сторінка з якорем — не нова.
         Простір і задача — у ключі: `it1` і id сторінок повторюються між задачами, адреса там може збігатись. */
      const stageKey = `${spaceNow()?.id ?? ''}|${currentTaskId ?? ''}|${(srcNow || '').split('#')[0]}`;
      if (stageKey !== lastStageKey) stage.scrollTop = 0;
      lastStageKey = stageKey;
      cmtPendingArm();
    }
    cmtViewSwitch();
  }
}

// Камера: `cvx/cvy/cvscale` — ДЕ ми зараз, `camTarget` — куди їдемо. Один rAF-цикл
// тягне перше до другого, тому колесо, стрибок і «вписати все» відчуваються однаково.
let camTarget = null, camRaf = null, camLast = 0;

/* Останнє, що ми ПОКЛАЛИ в `--cv-scale` і в індикатор. Тримаємо самі, а не
   питаємо DOM: читання `style.getPropertyValue` посеред кадру — це той самий
   доступ до стилю, від якого ми й ховаємось. */
let cvScaleVar = null, cvZoomText = null;

function applyT() {
  world.style.transform = `translate(${cvx}px,${cvy}px) scale(${cvscale})`;
  /* Масштаб У СТИЛЬ — щоб підпис смуги міг вирахувати свій кегль через `calc()` і
     не зникнути на дрібному зумі (він живе у світі, отже масштабується разом із
     ним). Змінна на `#world` УСПАДКОВУЄТЬСЯ, тобто кожен її запис інвалідує стиль
     усім кадрам і підписам світу — тому пишемо лише коли значення СПРАВДІ інше, а
     «інше» рахуємо по грубій сітці (`quantScale`): згладжування камери міняє
     масштаб на мільйонні частки навіть на хвості, коли на екрані вже нічого не
     рухається. На панорамі масштаб не змінюється зовсім, тобто записів нуль. */
  const q = quantScale(cvscale);
  if (q !== cvScaleVar) {
    cvScaleVar = q;
    world.style.setProperty('--cv-scale', q);
  }
  /* Індикатор зуму — ТУТ, а не окремим таймером: єдине місце, де камера справді
     стає новою, вже є, і будь-який другий шлях показував би відсоток, якого немає.
     Текст пишемо теж лише на зміні: цілий відсоток не міняється більшу частину
     кадрів згладжування. */
  const zoomText = `${Math.round(cvscale * 100)}%`;
  if (zoomEl && zoomText !== cvZoomText) {
    cvZoomText = zoomText;
    zoomEl.textContent = zoomText;
  }
  /* Піни — у ТОМУ Ж виклику, що трансформ світу, а не своїм rAF: драг пише
     трансформ прямо з `pointermove`, і пін, що їде наступним кадром, відставав
     би від кадру на кожному русі. */
  ovc.tick();
}

function camTick(now) {
  const dt = camLast ? now - camLast : 16;
  camLast = now;
  const next = step({ x: cvx, y: cvy, scale: cvscale }, camTarget, dt);
  cvx = next.x; cvy = next.y; cvscale = next.scale;
  applyT();
  if (next.done) { camRaf = null; camTarget = null; camLast = 0; return; }
  camRaf = requestAnimationFrame(camTick);
}

/** Поставити ціль камери. Цикл сам зупиниться, коли доїде. */
function camTo(target) {
  camTarget = target;
  // Хендл обнуляється в кінці циклу, а не лише скасовується: інакше «скасовано»
  // і «не запущено» стають нерозрізнимими, і другий виклик не запустить нічого.
  if (camRaf === null) { camLast = 0; camRaf = requestAnimationFrame(camTick); }
}

/** Убити живий цикл камери. Викликається там, де камера задається авторитетно
    (рука на драгу, `fitAll()`): цикл, що доїжджає до старої цілі, інакше пише
    cvx/cvy поверх щойно порахованих і виглядає це як стрибок. */
function camStop() {
  if (camRaf !== null) cancelAnimationFrame(camRaf);
  camRaf = null; camTarget = null; camLast = 0;
}

/**
 * Розкладка сіткового виду — з місцем під підписи рядів.
 *
 * Зсув на `ROW_TITLE_TOP` живе ТУТ, а не в циклі розстановки карток, бо його
 * мусять бачити ОБИДВА читачі розкладки: і `relayoutAll` (де стоять картки), і
 * `fitAll` (звідки береться габарит світу). Порахований в одному з них, він
 * зрізав би низ останнього ряду на «вписати все»: `worldBox` рахує габарит по
 * КАРТКАХ, тобто по вже зсунутих координатах, і недобір там нічим не видно,
 * поки він менший за поле `fitBox`.
 *
 * Зсув потрібен узагалі тому, що підпис стоїть НАД рядом, а `#world` не має
 * відʼємних координат: без зсуву підпис першого ряду сідає вище нуля, а вище
 * нуля камера не дивиться.
 */
function gridPlaced() {
  const placed = rowsLayout(gridRows.map((r) => r.cards),
                            { cardW: cardW(), gap: GAP, head: HEAD });
  return placed.map((p) => ({ ...p, y: p.y + ROW_TITLE_TOP }));
}

function relayoutAll() {
  /* У «Флоу» ця сітка прихована й застаріла: перекладати її картки нема навіщо. */
  if (canvasView === 'flow') return;
  const placed = gridPlaced();
  const byId = new Map(placed.map((p) => [p.id, p]));
  for (const card of cards) {
    const p = byId.get(card.id);
    if (!p) continue;
    card.x = p.x;
    card.y = p.y;
    card.el.style.cssText = `left:${p.x}px;top:${p.y}px;width:${cardW()}px;height:${p.h}px`;
  }
  /* Підпис ряду — окреме дитя світу, а не вміст
     першої картки: він належить РЯДУ, стоїть ВИЩЕ за картки (над їхніми головами)
     і живе поза їхніми межами — усередині картки його зрізала б сама картка.

     Малюється тут, а не в `buildGridView`, бо `top` підпису рахується від `y`
     ряду, а `y` зʼявляється лише після розкладки.

     Підписи МИНУЛОЇ розкладки знімаємо рядком нижче. Доти тут стояло «дублів не
     буде: єдиний викликач — `buildCanvas`, який щойно почистив `world`» — це
     більше не так: живий кадр автозʼємки (`applyFrame`) міняє висоту картки й
     мусить розсунути ряди, тобто кличе розкладку по ходу прогону. Без прибирання
     кожен такий кадр лишав би по підпису на ряд — видимою плямою. */
  world.querySelectorAll('.cv-row-title').forEach((n) => n.remove());
  for (const row of gridRows) {
    /* Порожнього ряду тут не буває: `rowFor` завжди кладе САМУ сторінку, і це не
       здогад, а покритий тест `rows-model`. Тому охорони на `row.cards[0]` немає
       — вона не змогла б назвати, що саме зробило ряд порожнім, тобто була б
       охороною без ЧОМУ (на відміну від такої ж гілки в `rowsLayout`: та стереже
       контракт ЧИСТОЇ функції, у якої свій вхід і свій тест). */
    const label = document.createElement('div');
    label.className = 'cv-row-title';
    label.style.cssText = `left:${row.cards[0].x}px;top:${row.cards[0].y - ROW_TITLE_TOP}px`;
    // `textContent`, а не `innerHTML`: імʼя сторінки приходить із `pages.json`,
    // який пишуть руками, — те саме правило, що на підписі кадру.
    label.textContent = row.title;
    world.appendChild(label);
  }
}

function fitAll() {
  /* Гасимо цикл ДО охорони на порожній канвас: інваріант «fitAll завжди вбиває
     живий цикл» мусить бути справжнім, інакше на нього не можна спиратися.

     Це НЕСУЩА охорона, і ось виміряний шлях, де вона єдина (ревʼю 24.08.2026):
     колесо → вихід із «Огляду» кнопкою смуги → одразу назад. Жодного pointerdown
     на холсті, тому запобіжник у драгу не спрацьовує, і без цього рядка камера
     сідає не у fit: scale 0.483573 замість 0.399096 — інший зум на 21% і сотні
     px зсуву. Живих циклів тепер заводять ДВА викликачі — колесо (`camTo` у
     `wheel`) і переліт до кадру (`focusPage`), — тобто «зумнув і пішов» уже не
     єдиний шлях сюди: «клікнув рядок панелі й одразу вийшов з Огляду» рівно
     такий самий. */
  camStop();
  if (!cards.length) return;
  const box = worldBox(gridPlaced(), cardW());
  const cam = fitBox(box, { w: canvasEl.clientWidth, h: canvasEl.clientHeight });
  cvx = cam.x; cvy = cam.y; cvscale = cam.scale;
  applyT();
}

/**
 * Привести камеру до кадру цієї сторінки й підсвітити його: клік по рядку панелі
 * сторінок у «Огляді».
 *
 * ЧЕРЕЗ ЦІЛЬ (`camTo`), а не прямим записом `cvx/cvy`: переліт мусить відчуватись
 * тією ж ощущалкою, що колесо. Це ДРУГИЙ викликач `camTo` — через нього `camStop()`
 * у драгу й у `fitAll()` стереже вже не теоретичний випадок.
 *
 * Математика — у `app/camera.js` (`focusBox`), тут лишається знайти кадр і взяти
 * габарит полотна.
 */
function focusPage(pageId) {
  const mine = cards.filter((c) => c.page === pageId);
  /* Сторінка без кадру. Сьогодні цим шляхом не проходить НІЩО, і це не здогад:
     кадри будуються з того самого дерева, що й рядки панелі, — у сітці ряд
     кладе САМУ сторінку завжди (`buildRows`), а у флоу все, що в граф не
     потрапило, іде групою «не у флоу», навіть сторінка, чий вузол викинув
     `readFlows`. Тека-організатор кадру справді не має, але її рядок сюди не
     доходить (див. обробник кліку). Тобто це охорона КОНТРАКТУ, живою
     перевіркою не покрита — сказано вголос, щоб її не рахували доведеною.
     Мовчати тут однаково не можна: рядок, який не робить нічого, виглядає як
     зламана фіча. */
  if (!mine.length) {
    toast(t('toastNoFrameForPage'));
    return;
  }
  /* Кадрів у сторінки буває кілька, і тепер В ОБОХ видах: у флоу той самий екран
     буває у двох смугах, у сітці поруч зі сторінкою стоять її СТАНИ (той самий
     `page`, інший ключ кадру). Ведемо до першого в порядку читання (вище, а при
     рівних — лівіше), тобто в сітці — до самої сторінки, бо стани стоять правіше
     за неї. Саме детермінований порядок, а не «найближчий до камери»: інакше
     повторний клік по тому ж рядку кидав би камеру між копіями. «Перебирати копії
     кліками» — інша фіча, і її ніхто не просив. */
  const card = mine.reduce((a, b) => ((b.y < a.y || (b.y === a.y && b.x < a.x)) ? b : a));
  /* Підсвітка — це «куди ми щойно полетіли», а не «яка сторінка обрана»: тому
     ставиться тут, а не в `cardEl` по `pickedPage`. Інакше вхід у «Огляд»
     обводив би перший кадр завжди — сигнал без події за ним. Перебудова холста
     її знімає разом із самими елементами, і це те саме, що діється з камерою. */
  for (const c of cards) c.el.classList.toggle('sel', c === card);
  /* Переліт — це рух камери РУКОЮ людини, отже `userMoved`. Без цього рядка
     `buildCanvas` лишає прапорець збитим, і перший же ресайз вікна вписує все
     заново — тобто відкидає людину з кадру назад у bird-view. */
  userMoved = true;
  camTo(focusBox({ x: card.x, y: card.y, w: cardW() },
                 { w: canvasEl.clientWidth, h: canvasEl.clientHeight }));
}

/**
 * Розмітка бейджа кадру — ОДНЕ місце на тег `em` і клас `cv-badge`. Початкова
 * побудова нижче і `onerror`-обробник кадру, який не доїхав, малюють бейдж У
 * ДВОХ різних точках коду; без спільної функції вони мусили б погоджувати тег
 * і клас окремо, і перша ж зміна розмітки (напр. `em` → `span`) розійшлася б
 * між ними мовчки — саме ту гілку, яку живцем стереже K3, ніхто не помітив би.
 * `esc()` завжди: `shot.problem` — рядок із чужого `manifest.json`.
 */
const badgeHTML = (text, warn) => `<em class="cv-badge${warn ? ' cv-badge-warn' : ''}">${esc(text)}</em>`;

/**
 * Один кадр на полотні. `key` — ключ ВУЗЛА (сторінка або сторінка+стан), тобто
 * який це екран; ключ КАДРУ (з шириною полотна) рахується всередині — див.
 * `fkey` нижче. `label` — підпис у голові. Однаковий у сітці й у флоу: кадр той
 * самий, різна лише розкладка.
 *
 * Параметра `page` тут НЕМАЄ, хоч 8a лишив його «на виріст під флоу»: id сторінки
 * потрібен не картці, а запису в `cards` — його читає `openCard`, коли вирішує,
 * що відкривати. Кадр про сторінку не знає нічого, крім ключа знімка.
 */
function cardEl({ key, label, published }) {
  /* ⛔ Ключів тут ДВА, і плутати їх не можна. `key` — ключ ВУЗЛА (`holovna`,
     `poshuk~48d0ed7a`): він приходить із дерева сторінок і `flow.json` і каже,
     який це ЕКРАН. `fkey` — ключ КАДРУ (`holovna@390`): знімок цього екрана в
     ТІЙ ширині, у якій зараз стоїть полотно, і саме під ним лежать `.webp`,
     запис манифеста й події прогресу зʼємки.

     Споживачів ключа кадру рівно чотири, і перейти на нього мусять УСІ, бо
     половинчаста заміна дає три різні НА ВИГЛЯД баги: запис манифеста (інакше
     картка каже «немає знімка» при наявному кадрі), `dataset.key` (інакше
     `applyFrame` не знайде картку — кадри перестануть проявлятись по одному),
     `src` кадру (інакше 404 замість знімка) і звірка з подією прогресу, яка
     ключ кадру вже несе (`bin/shoot.mjs`) — вона зійдеться лише якщо `data-key`
     теж ключ кадру.

     Ключ ВУЗЛА при цьому лишається в записі `cards` (`id`), як і `page`/`state`:
     він про екран, і його читають ті, кого ширина не обходить. */
  const fkey = frameKey(key, canvasW);
  const shot = shotManifest.shots?.[fkey] || null;
  // Розміри з манифеста — через спільний `num` нагорі файла (там і причина, чому
  // непридатне число викидається, а не екранується).
  const w = shot ? num(shot.w) : null;
  const h = shot ? num(shot.h) : null;
  // Немає знімка — картка все одно є, але каже про це: полотно, яке вдає
  // повноту, гірше за полотно, яке називає свої дірки.
  // `problem` — ПЕРШИЙ після відсутності кадру: битий кадр і застарілий кадр
  // вимагають різних дій, а «застаріло» на битому кадрі відправляє дизайнера
  // шукати зміну в макеті, якої не було. Через це ж `shot.stable === false`
  // нижче для СВІЖИХ записів мертва за побудовою: `bin/shoot.mjs` завжди кладе
  // `problem` поруч із `stable: false`, і ця гілка дотягне до бейджа лише
  // запис, зроблений ДО цього фікса — її лишили живою саме для такого запису.
  const badge = !shot ? badgeHTML(t('badgeNoShot'), false)
    : shot.problem ? badgeHTML(shot.problem, true)
      : shot.stale ? badgeHTML(t('badgeStale'), true)
        : shot.stable === false ? badgeHTML(t('badgeUnstable'), true)
          /* Обрізаний кадр мусить казати про це вголос: інакше він тихо показує
             менше, ніж є у макеті, і виглядає при цьому нормальним. Висота — лише
             уточнення до цього сигналу, тому непридатна відбирає уточнення, а не
             сам сигнал. */
          : shot.truncated
            ? badgeHTML(t('badgeTruncated', h), true) : '';
  const el = document.createElement('div');
  el.className = 'cv-card';
  /* Ключ кадру в DOM — щоб подія прогресу могла знайти саме цю картку й
     підмінити знімок, не перебудовуючи полотно. Перебудова тут неприпустима:
     вона скидає камеру й рве панораму просто під рукою дизайнера. */
  el.dataset.key = fkey;
  el.innerHTML = `<div class="cv-card-head">${published ? '<i class="cv-dot"></i>' : ''}${esc(label)}`
    + ` <small>${published ? t('cardPublishedLabel') : t('cardDraftLabel')}</small>${badge}`
    + `<button class="cv-open" type="button" title="${t('cardOpenTitle')}">${ico('ext', 14)}<span>${t('openFrame')}</span></button></div>`
    + `<div class="cv-card-body">${shot
      /* `draggable="false"` — не косметика: кадр без нього «відтягується» з полотна
         як файл (native drag браузера), і жест, яким пануть холст, часом кінчається
         привидом картинки в руці. Виділення це не лікує — `user-select` про
         перетягування картинок не знає нічого, це окремий механізм. */
      ? `<img alt="" draggable="false"${w ? ` width="${w}"` : ''}${h ? ` height="${h}"` : ''} decoding="async"`
        /* Нативне лінивe завантаження браузера: «Огляд» малює картки для ВСІХ
           сторінок одразу, а користувач бачить лише ту частину полотна, куди
           панорамить камера — без цього браузер тягнув би повнорозмірні webp
           і поза екраном. Свого механізму лінивого монтування тут більше
           немає (`updateLazy()` прибрали ще на етапі 1 флоу-канваса) — тобто
           конфлікту двох реалізацій нема, `loading="lazy"` єдина. */
        + ' loading="lazy"'
        /* Ключ кадру рахує `shotVersion` — ОДНА реалізація на канвас і на тести.
           Головна його складова — хеш байтів знімка: ні штамп (хеш ДЖЕРЕЛ), ні
           `capturedAt` (точність до ХВИЛИНИ) не міняються при перезйомці того
           самого макета двічі поспіль, а кадр віддається з `immutable`. */
        + ` src="/shot?it=${encodeURIComponent(picked)}&node=${encodeURIComponent(fkey)}`
        + `&v=${encodeURIComponent(shotVersion(shot))}">`
      : `<div class="cv-card-ph">${esc(label)}</div>`}</div>`;
  // Висота КАДРУ для розкладки: без придатного числа беремо ту саму заглушку, що
  // й для картки без знімка, інакше `NaN` доїхав би до `style.height` і кадр
  // лишився б без висоти зовсім.
  /* Кадр міг не доїхати, хоч запис у манифесті є: тека ітерації приїжджає з
     GitLab з чужої машини, і `manifest.json` та `.webp` — окремі файли. Без цього
     обробника картка показує іконку битої картинки, тобто дірку без імені. */
  const img = el.querySelector('img');
  if (img) {
    img.addEventListener('error', () => {
      const body = el.querySelector('.cv-card-body');
      if (body) body.innerHTML = `<div class="cv-card-ph">${esc(label)}</div>`;
      // Один виклик `badgeHTML` — розмітка тегу й класу йде з ТОГО САМОГО
      // місця, що й початковий бейдж вище, тож замінити наявний чи вставити
      // новий однаково безпечно: обидві гілки малюють ідентичний бейдж.
      const newBadge = badgeHTML(t('badgeUnreadable'), true);
      const b = el.querySelector('.cv-badge');
      if (b) b.outerHTML = newBadge;
      else el.querySelector('.cv-card-head')?.insertAdjacentHTML('beforeend', newBadge);
    }, { once: true });
  }
  return { el, h: h ?? 900 };
}

/**
 * Сітковий вид «Огляду»: ряд = сторінка й усе, що під нею.
 *
 * Склад ряду рахує `buildRows` (без DOM, покрито `tests/rows-model.test.mjs`),
 * тут лишається тільки малювання. Стани беруться з ГРАФА, але ряд від графа не
 * залежить: немає файла, файл побитий, вузол в нікуди — ряд схлопується до
 * сторінки з дітьми, і полотно працює. Це навмисно: у задачі 3 батчу v1.25.0
 * протилежна помилка (ранній вихід лишав `flowRaw` старим) змушувала полотно
 * малювати фейковий перелік «немає сторінки».
 *
 * ⚠️ Два входи, і кожен потрібен саме такий. `pageTree` — ДЕРЕВО (`panelPages`),
 * бо ряд це «сторінка й усе під нею», тобто `buildRows` потрібен звʼязок «батько
 * → діти», якого плоский перелік уже не має. `openable` — той самий плоский
 * перелік ВІДКРИВАНИХ сторінок, що й у флоу-виді (`srcPages`), бо його чекає
 * `readFlows`. Порахувати другий із першого тут ЗАМАНЛИВО, але `buildCanvas` уже
 * порахував — і другий прохід розійшовся б із першим у фільтрі тек саме тихо.
 */
function buildGridView(pageTree, openable) {
  const nodes = flowNodesForGrid(openable);
  const rows = buildRows(pageTree, nodes);
  const cards = [];
  gridRows = [];
  for (const row of rows) {
    const built = row.map((c) => {
      const { el, h } = cardEl({ key: c.key, label: c.label, published: c.published });
      world.appendChild(el);
      /* `page` тут НЕСУЩИЙ, і в ряду зі станами вже НЕ дорівнює `id`: `openCard`
         читає саме його, бо ключ кадру стану — це `сторінка~хеш`. Прибери `page`
         — і «Відкрити» кладе в `pickedPage` `undefined`, після чого `loadPages()`
         мовчки відкриває першу сторінку замість тієї, по якій клікнули (ловить
         I3). `raw` — вузол у сирому `flow.json`; у сітці вузли не тягаються
         мишею, тому null, але поле лишається, щоб запис сітки й запис флоу мали
         ОДНАКОВІ поля: інакше наступний читач вирішить, що стан буває лише у
         флоу, і напише розвилку по виду там, де її не треба. */
      return { id: c.key, page: c.page, state: c.state, el, h, x: 0, y: 0, raw: null };
    });
    gridRows.push({ title: row.title, cards: built });
    cards.push(...built);
  }
  return cards;
}

/**
 * Вузли графа для сітки — або порожньо, якщо графа немає чи він не читається.
 *
 * Ковтати помилку тут МОЖНА і треба саме тут: у сітці граф — джерело ДОДАТКОВИХ
 * кадрів, а не умова показу. Причина не зникає — її показує `paintFlowProblems`
 * (перелік про ФАЙЛ, а не про вид, і в сітці він лишається свідомо).
 *
 * `openable` подається ГОТОВИМ і саме таким, як його описує контракт `readFlows`
 * (`app/flow-model.js`): плоский перелік відкриваних сторінок, без тек. Обидва
 * викликачі `readFlows` мусять годувати його однаково — інакше «що ця функція
 * приймає» доводиться вивчати по викликачах, а не по її ж докстрінгу.
 */
function flowNodesForGrid(openable) {
  if (!flowRaw) return [];
  try {
    const parsed = readFlows(flowRaw, openable.map((f) => ({ id: f.page.id, name: f.page.name })));
    /* Скарги розбору — у ту саму скриньку, що й у флоу-виді. Доти сітка їх
       мовчки викидала, а `paintFlowProblems` пояснював це тим, що «свій
       `readFlows` канвас там не кличе взагалі», — після появи цієї функції
       неправда. Дірка не теоретична: у `catch` `freshen()` стоїть
       `lastCheck = null`, і тоді в сітці не лишається ЖОДНОГО джерела скарг.

       Але ЛИШЕ коли переліку сторінок можна вірити. На транзиентному збої
       `/api/iteration-pages` (сервер рестартує, файли на диску цілі) `openable`
       порожній, і `readFlows` чесно скаржиться на КОЖЕН вузол «немає сторінки» —
       брехня, бо зник перелік, а не сторінки. Рівно її Task 3 прибрав з полотна
       гейтом `!pagesError`; без цього рядка вона вернулась би
       панеллю скарг. Знайдено не міркуванням, а червоним живим тестом
       «полотно не малює фейкові „немає сторінки“». */
    if (!pagesError) nodeProblems = parsed.problems;
    // кадри екранів і станів без повторів: `buildRows` чекає `{key, page, state, label}`
    return framesOf(parsed);
  } catch (e) {
    return [];
  }
}

/** Що викинув наш `readFlows` у ЦІЙ побудові графа; у сітці — порожньо. */
let nodeProblems = [];

/**
 * Єдина постійна поверхня скарг на `flow.json`. Саме перелік, а не «граф має
 * помилки»: дизайнер мусить бачити, який вузол зник і чому, інакше полотно
 * виглядає цілим і бреше.
 *
 * Джерел три, і всі троє мусять доходити до людини:
 *   • `flowError` — сервер не дав графа (нечитний файл, відібрані права);
 *   • `problems` серверної перевірки свіжості — джерело, яке доїжджає й тоді,
 *     коли наш розбір узагалі не відбувся (`freshen` викидав їх разом з усім
 *     звітом, і скарга гинула);
 *   • `nodeProblems` — те, що викинув наш `readFlows` під час цієї побудови графа,
 *     і у флоу-виді, і в сітці (`flowNodesForGrid`). Сітка теж мусить: коли
 *     серверна перевірка впала, це тут ЄДИНЕ джерело.
 *
 * Перелік показуємо в ОБОХ видах: скарга про файл, а не про вид, і лічильник
 * «Перезняти» рахує той самий граф навіть коли на екрані сітка. Дублі знімаємо
 * множиною — модуль розбору один, тож рядки з сервера й наші збігаються дослівно.
 */
function paintFlowProblems() {
  const check = checkOf();
  const list = [...new Set([
    ...(flowError ? [flowError] : []),
    ...(check ? check.problems : []),
    ...nodeProblems,
  ])];
  let el = document.getElementById('cv-flow-problems');
  // Нема скарг — нема панелі. Саме тут, ДО створення: інакше порожня рамка
  // висіла б над цілим графом і виглядала б як «щось не так».
  if (!list.length) { el?.setAttribute('hidden', ''); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'cv-flow-problems';
    el.className = 'cv-flow-problems';
  }
  /* Перелік живе там, де зараз видно полотно: у «Флоу» — у `#flow-root` (він сусід `#canvas`, і прихований `#canvas` забрав би перелік з очей). */
  const host = mode === 'canvas' && canvasView === 'flow' ? flowRootEl : canvasEl;
  if (el.parentNode !== host) host.appendChild(el);
  el.innerHTML = `<b>${t('canvasFlowProblemsHeading', list.length)}</b><ul>`
    + list.map((p) => `<li>${esc(p)}</li>`).join('') + '</ul>';
  el.hidden = false;
}

function buildCanvas(task) {
  // у «Огляді» кожна картка — сторінка обраної ітерації (picked), а не сама ітерація;
  // теки (kind folder) не показуємо; підсторінка й стани — окремі ряди сітки
  const srcPages = flattenPages(panelPages).filter((f) => f.kind !== 'folder');
  world.innerHTML = '';
  /* Скарги ЦІЄЇ побудови — з нуля: перелік минулого разу (чи іншої ітерації) інакше
     висів би над чистою сіткою і брехав. Малюємо після побудови, коли `buildGridView`
     уже сказав, що викинув `readFlows`. */
  nodeProblems = [];
  /* Ряди — теж стан МИНУЛОГО світу, і тримати їх до побудови не можна. Вузьке
     вікно виміряне: поки не приїхав перелік сторінок, `resize` між відповіддю
     й перебудовою встигає покликати `fitAll()` — а той порахував би габарит по рядах ІНШОЇ ітерації й вписав
     камеру у світ, якого на полотні немає. Плюс до перебудови ці ряди тримають
     посилання на вузли, які `world.innerHTML = ''` нижче вже знищив. */
  gridRows = [];
  /* Камера переживає перебудову. Раніше `buildCanvas` завжди кінчався
     `userMoved = false; fitAll()`, а `render()` у режимі канваса кличуть чекбокс
     «на превью», перемикач режиму коментарів, `gl-sync` і `gl-pull` — тобто
     дизайнера, який зумнувся в кадр, викидало у bird-view будь-яким кліком у
     смузі. Тут цей обхід загальний, і
     кол-сайти `render()`, яких ще нема, дістають його безкоштовно.

     Переносимо тільки те, що дизайнер наставив САМ (`userMoved`): камера, яка й
     так у fit, мусить перерахуватись — світ після правки міняє габарит. І тільки
     в межах того самого світу; інакше лишається `fitAll()`, бо стара камера в
     чужих габаритах не значить нічого. */
  const sameWorld = camWorld && camWorld.task === task.id
    && camWorld.it === picked;
  const keep = (userMoved && sameWorld) ? { x: cvx, y: cvy, scale: cvscale } : null;
  /* Світ записуємо ТУТ, до побудови, а не в кінці: усе, чим він визначається, уже
     відоме, і жодна помилка нижче не лишить `camWorld` вказувати на світ, якого
     на полотні вже немає.

     Задачу беремо з `task` — того самого обʼєкта, з якого щойно побудовано
     полотно, а не з окремої змінної модуля: ключ тоді описує РІВНО той світ, що
     на екрані, і синхронізувати його ні з чим не треба. */
  camWorld = { task: task.id, it: picked };
  /* Сітці потрібні ОБА джерела: дерево — щоб зібрати ряди, плоский `srcPages` —
     щоб звірити граф зі сторінками рівно тим переліком, яким це робить флоу
     (див. `buildGridView`). Флоу з дерева не дістав би нічого. */
  cards = buildGridView(panelPages, srcPages);
  paintFlowProblems();
  userMoved = false;
  relayoutAll();
  wireCanvas();
  if (keep) {
    camStop();          // цикл, що доїжджає до старої цілі, інакше пише поверх
    /* `userMoved = true` — не лише «щоб наступна перебудова теж перенесла». Це
       зміна поведінки й поза перебудовою: обробник `resize` вписує все лише поки
       `!userMoved`, тож після побічної перебудови розгортання вікна більше не
       перевписує камеру, наставлену рукою. Семантично так і треба — рука її
       наставила й нічого не забувала, — але назвати це треба вголос. */
    cvx = keep.x; cvy = keep.y; cvscale = keep.scale; userMoved = true;
    applyT();
  } else {
    fitAll();
  }
  // Кадри й розкладка нові — точки пінів теж (канал чи ітерація могли змінитись).
  ovc.rebuild();
}

function cardOf(el) { return cards.find((x) => x.el === el?.closest?.('.cv-card')); }
/**
 * Відкрити те, що НА КАДРІ. Саме `c.page`, а не `c.id`: у флоу-виді `id` — ключ
 * знімка (`poshuk~a1b2c3d4`), сторінки з таким іменем не існує, і `loadPages()`
 * мовчки скидала вибір на першу — кадр показував одне, живий вид інше.
 */
function openCard(c) {
  selFollowsPage(c.page); pickedPage = c.page; pickedState = c.state || null; mode = 'single'; navigating(() => render());
}

function wireCanvas() {
  if (canvasEl.dataset.wired) return;
  canvasEl.dataset.wired = '1';
  // На холсті макети заморожені (bare, pointer-events:none). Тягни — рух, колесо — зум,
  // клік по макету — відкрити його в повний розмір (там уже живий інтерактив і коментарі).
  let drag = null;
  canvasEl.addEventListener('pointerdown', (e) => {
    /* Порядок: спершу гасимо цикл, потім виходимо на кнопці. Це ДЕШЕВА ДРУГА
       охорона, а не несуща — перевірено чотирма варіантами (ревʼю 24.08.2026):
       з перевернутим порядком камера все одно сідає у fit, бо `fitAll()` гасить
       цикл сам. Шкода настає лише коли немає ОБОХ охорон. Тримаємо порядок таким,
       бо він нічого не коштує, але не приписуємо йому чужої заслуги. */
    // Драг має ПЕРЕБИВАТИ живий цикл камери. Інакше звичайний жест «зумнув колесом
    // і одразу потягнув» дає стрибок: цикл ще їде до старої цілі й перезаписує
    // cvx/cvy поверх руки — виміряно ~20-30px у бік, протилежний драгу, і ще
    // кілька кадрів боротьби. До Task 11 цього не було, бо зум застосовувався
    // синхронно за один тік.
    camStop();
    // Кнопка ВСЕРЕДИНІ кадру: не починаємо драг і не забираємо вказівник, інакше
    // холст отримає pointer capture, mouseup прийде на нього, і click народиться
    // на ХОЛСТІ, а не на кнопці — обробник кнопки не вистрілить (виміряно
    // мутаційно), і вона «працює» лише завдяки випадковому шляху через pointerup.
    // Те саме для «Вмістити все» (`#cv-zoom`): без виходу її клік теж народжувався б на холсті.
    if (e.target.closest('.cv-open, .cv-zoom')) return;
    /* Шар коментатора живе в `#canvas` (T-45), тож його події доходять сюди.
       `setPointerCapture` нижче забрав би в піна/панелі і `pointerup`, і
       `click` — клік не дійшов би ніколи (та сама пастка, що з `.cv-open`). */
    if (e.target.closest('[data-comment-layer]')) return;
    drag = { sx: e.clientX, sy: e.clientY, ox: cvx, oy: cvy, moved: false, t: e.target };
    canvasEl.setPointerCapture(e.pointerId);
    canvasEl.classList.add('dragging');
  });
  canvasEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; userMoved = true; }
    cvx = drag.ox + dx; cvy = drag.oy + dy; applyT();
  });
  canvasEl.addEventListener('pointerup', () => {
    if (!drag) return;
    canvasEl.classList.remove('dragging');
    // клік без руху = відкрити; у режимі коментування цей клік — коментатора (етап 2 T-45)
    if (!drag.moved && !commentArmed) { const c = cardOf(drag.t); if (c) openCard(c); }
    drag = null;
  });
  // Кнопка живе на `click`, а не на `pointerup` холста: `click` народжується і від
  // Enter/пробілу, тому кнопка працює й з клавіатури, а не лише під мишею.
  canvasEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.cv-open');
    if (!btn) return;
    const card = cardOf(btn);
    if (card) openCard(card);
  });
  canvasEl.addEventListener('wheel', (e) => {
    /* Колесо над панеллю скарг — це ЇЇ прокрутка, а не рух полотна: у панелі є
       стеля висоти й власний скрол, а `preventDefault` нижче забрав би в неї
       колесо цілком — і скарги за стелею стали б недосяжні, тобто стеля просто
       ховала б частину переліку. Панель лежить у канвасі (щоб не їздити зі
       світом), тому її подія сюди й доходить. */
    if (e.target.closest?.('#cv-flow-problems')) return;
    /* Колесо над панеллю коментатора — ЇЇ прокрутка; над піном — рух і зум полотна, як
       над кадром: пін не сміє красти основний жест. Справжня ціль — всередині
       shadow root, тому `composedPath()[0]`, а не ретаргетований `target`. */
    if (e.target.closest?.('[data-comment-layer]') && !e.composedPath()[0]?.closest?.('.cp')) return;
    e.preventDefault(); userMoved = true;
    const r = canvasEl.getBoundingClientRect();
    /* Рахуємо від ЦІЛІ, якщо цикл ще їде, а не від того, де камера зараз. Інакше
       щиглики не накопичуються: кожен новий рахується від позиції, яку камера вже
       покинула, і вони частково гасять один одного. Виміряно на справжньому графі
       блогу: ті самі 12 щигликів давали 10.0× повільно (з доїздом між ними) і лише
       1.81× швидко — розбіжність у 5.5 раза, тобто флік трекпадом виглядав як
       мертвий. Один щиглик після зупинки не змінюється: тоді `camTarget` порожній
       і формула та сама.

       Ціль тепер буває не лише зумом, а й перельотом до кадру — тобто колесо
       посеред перельоту зумить навколо курсора В ЦІЛЬОВІЙ камері, а не в тій, що
       на екрані, і точка під курсором трохи зʼїде. Це свідомий обмін: рахувати
       від того, де камера ЗАРАЗ, ламає накопичення щигликів (перевірка P,
       розбіжність була 5.5 раза), а зʼїзд на пів секунди перельоту людина
       довертає тим самим колесом. */
    const w = wheelIntent(e, r.height);
    if (w.kind === 'pan') {
      /* Рух — МИТТЄВО, тим самим шляхом, що й тягнення мишею (`cvx/cvy` + `applyT`),
         а не через `camTo`: згладжування (~90мс «хвіст») на трекпаді, де події йдуть
         щокадру, давало б відчуття, що полотно пливе за пальцями. Накопичення при
         цьому лишається правильним: якщо камера ще їде (зум чи переліт), зсуваємо
         на (dx, dy) і ПОТОЧНУ позицію, і ЦІЛЬ — цикл доїде туди, куди їхав, але вже
         зі зсувом, без стрибка, і наступний зум рахується від сумісної цілі. */
      const now = panBy({ x: cvx, y: cvy, scale: cvscale }, w.dx, w.dy);
      cvx = now.x; cvy = now.y;
      if (camTarget) camTarget = panBy(camTarget, w.dx, w.dy);
      applyT();
      return;
    }
    const from = camTarget || { x: cvx, y: cvy, scale: cvscale };
    camTo(zoomAt(from, { cx: e.clientX - r.left, cy: e.clientY - r.top, delta: w.delta }));
  }, { passive: false });

  // Вписати заново при зміні розміру вікна: без цього розгорнуте вікно лишає
  // полотно в куті на тому масштабі, який був порахований для маленького.
  addEventListener('resize', () => { if (!userMoved && !homeOpen && canvasView !== 'flow') fitAll(); });
}

/* ===== ⌘K палітра команд (Task 6 Плану B) =====
 *
 * Проводка `app/shell-palette.js`: `paletteActions`/`paletteHTML`/
 * `paletteListHTML`/`keysHTML` — чисті функції реєстру й розмітки (жодного
 * DOM, жодного слухача, див. шапку модуля); усе, що ТУТ, — стан і виконання,
 * той самий поділ, що вже стоїть для смуги (`bar-model.js`/`shell-bar.js`) і
 * панелі. Виконання дії йде через ТІ САМІ `BAR_ACTIONS`/`PANEL_ACTIONS`
 * (Task 3/4) — палітра не несе другої реалізації жодної з них.
 *
 * ── Драбинка Escape: чому два ОКРЕМІ слухачі, а не один ────────────────────
 * Палітра/довідка клавіш закриваються СВОЇМ, окремим document-слухачем У
 * ФАЗІ ЗАХОПЛЕННЯ (`{capture:true}` — третій аргумент нижче), а не бульбашки,
 * як лишається чинний закривач дропдауна смуги (Task 3, вище за файлом).
 * Причина — та сама, що вже документує `app/ask.js` (`overlay()`, коментар
 * над `onKey`): `comment-layer.min.js` вішає СВІЙ обробник `Escape` в фазі
 * захоплення НЕ лише на iframe макета, а й на `window` БАТЬКІВСЬКОГО
 * документа (конструктор іде вгору по `i.parent`, поки не впреться в
 * себе-таки, — цей файл сюди пише) і, коли коментування заморожене
 * (`freeze`) чи відкрите вікно вводу/лайтбокс/панель, гасить подію
 * (`stopImmediatePropagation`) РАНІШЕ, ніж вона дійде бодай до фази
 * бульбашки на `document`. Бульбашковий слухач у ТАКИХ станах Escape не
 * побачив би ВЗАГАЛІ — рівно тому чинний закривач дропдауна (бульбашка)
 * ніколи не намагався перебити коментатора: він просто не встигав.
 *
 * Слухач на `document` у фазі захоплення стоїть МІЖ `window`-захопленням
 * коментатора і рештою документа: якщо коментатор гасить подію (заморожене
 * коментування, відкрите вікно вводу) — наш слухач її НЕ бачить, і палітра
 * лишається чіпляти лише Escape, вільний від конфлікту, — рівно вимога
 * задачі «не сміє перебивати Escape коментатора». Якщо коментатор НЕ гасить
 * (озброєне, але не заморожене коментування — `_armComment(false)` тоді
 * виконується, а подія летить далі) — наш слухач усе одно спрацьовує, і
 * палітра закривається РАЗОМ із розброюванням коментатора на той самий
 * натиск; це не нова вада ЦІЄЇ задачі, а вже наявна поведінка чинного
 * закривача дропдауна в тому самому стані (перевірено читанням
 * `comment-layer.min.js`, розділ звіту).
 *
 * Порядок самої драбинки («палітра → дропдаун») тримається на природному
 * порядку фаз, а не на ручному `if/else` в одному спільному обробнику:
 * capture ЗАВЖДИ виконується РАНІШЕ за bubble для того самого натиску, тож
 * поки `paletteOverlay` не `null`, наш `stopPropagation()` не дає Escape-у
 * дійти до бульбашкового закривача `openDd` — другий крок драбинки бачить
 * Escape лише тоді, коли перший уже нічого не закрив. Відкриття палітри
 * (`openPalette`) саме чистить `openDd` (нижче) — тому насправді обидва
 * ніколи не стоять відкритими одночасно, і про порядок фаз дбати доводиться
 * лише про людське око, не про реальну гонку.
 *
 * ── Мова інтерфейсу ──────────────────────────────────────────────────────
 * `setLang()`/`getLang()` — `i18n.js` (чистий модуль, без сховища за
 * патерном `viewport.js`); запис у `localStorage` під `LANG_KEY` і повний
 * перемальовок трьох поверхонь (`paintBar`/`renderPanel`/`paintInsp`) —
 * тут, у `switchLang`. Дія `act:"lang"` СВІДОМО не лежить у `BAR_ACTIONS`/
 * `PANEL_ACTIONS`: вона не належить ні смузі, ні панелі, а самому
 * застосунку — додавати її в одну з двох мап означало б брехати, чия це дія.
 */

let paletteOverlay = null; // null | 'pal' | 'keys'
let palQuery = '';
let palCursor = 0;
let overlayEl = null;

/** Стан для `paletteActions()` — той самий рядок думки, що `barState()`/
 *  `panelState()`: чиста функція, лише читає модульні змінні й останній
 *  успішний `curTask`. Докладний опис полів — докстрінг `paletteActions`
 *  у `shell-palette.js`. */
/** Тип і місце вузла, на який діють команди дерева (`treeTarget`). */
function paletteTreeTarget() {
  const id = treeTarget();
  const f = id ? flattenPages(panelPages).find((x) => x.page.id === id) : null;
  return { pickedKind: f ? f.kind : null, pickedHasParent: !!f?.parent,
    pickedHasChildren: (f?.page.children ?? []).length > 0, selCount: panelSel.size };
}
function paletteState() {
  const st = barState();
  return {
    mode: st.mode, lastCanvas, hasIteration: st.hasIteration,
    iterCount: (curTask?.iterations || []).length,
    iterTrashCount: (curTask?.iteration_trash || []).length,
    homeOpen: st.homeOpen,
    homePage: st.homePage,
    pagesError: st.pagesError,
    published: st.published, iterPub: st.iterPub, pagePub: st.pagePub,
    figmaBusy: st.figmaBusy,
    frameRaw: st.frameRaw,
    pickedPage,
    ...paletteTreeTarget(),
    gl: st.gl, glBrand: vcsBrand(st.glLabel, st.space), iterLabel: st.iterLabel,
    shots: curIter() ? { ...shotsState(), ...setupShots() } : null,
    lang: getLang(),
    canInstall: pwa.canInstall(),
    standalone: pwa.isStandalone(),
    /* Простори для ⌘K: МАСИВ лише коли шар увімкнено (`off` / не питали — `undefined`,
       і пунктів просторів нема зовсім, а не «Новий простір…» без реєстру). `space` —
       вимикач: синк із git палітра показує за роллю `vcs` (`capabilities.vcs`), публікацію й командний канал — за їхніми
       постачальниками (`capabilities.publish`/`capabilities.comments`). */
    spaces: spacesResp && !spacesResp.off ? spacesResp.spaces : undefined,
    spaceId: st.space?.id ?? null,
    space: st.space ? { id: st.space.id, capabilities: st.space.capabilities, compat: st.space.compat, tools: st.space.tools } : null,
    update: st.update,
    whatsNew: !!whatsNewFor(updateInfo?.current),   // 0.42: є запис «Що нового» поточної версії
    hasTask: !!st.taskId,
    noTeam: noTeamComments(),
    walkable: mode3() === 'flow' && walkOk(walkFlow()),   // flow-2c: П Т-В11
    flowExport: flowExportOk(),                            // flow-2c: П Т-В12
    modTools: paletteModTools(modExtNow()),
    templates: st.tpls,
    modActs: actionItems(modExtNow(), 'palette'),
  };
}

/** Перемкнути мову інтерфейсу, записати в `localStorage`, перемалювати три
 *  поверхні шкаралупи. Викликається лише з палітри (`act:"lang"`), але
 *  оголошена іменованою функцією, а не інлайном у `execPaletteAction`, —
 *  щоб мутація «забув перемалювати панель/інспектор після зміни мови» була
 *  видима одним рядком, а не похована в гілці виконання. */
/* Підпис і підказка полотна «Огляду»: текст ставить код, а не розмітка, щоб мова перемикалась без перезавантаження. */
function paintCanvasChrome() {
  const hint = document.getElementById('canvas-hint');
  if (hint) hint.textContent = t('canvasHint');
  if (zoomEl) { zoomEl.title = t('fitAll'); zoomEl.setAttribute('aria-label', t('fitAll')); }
}
paintCanvasChrome();
// «Вмістити все»: як після перемикання вигляду — камера знову слідкує за вікном.
if (zoomEl) zoomEl.addEventListener('click', () => { userMoved = false; fitAll(); });

function switchLang(v) {
  if (v === getLang()) return;      // дропдаун-пункт і так вимкнений, але подвійна безпека дешева
  setLang(v);
  try { localStorage.setItem(LANG_KEY, v); } catch (e) {}
  toast(t('langDone'));
  paintBar(); paintClaude(); renderPanel(); paintInsp(); paintCanvasChrome();
  relabelResizeHandles(document);
  relabelComposer(composerEl, composerLabels());   // композер будується раз: назви групи й поля міняємо на місці (вузол поля той самий), решту шматків домалює `agmSchedule`
  if (agm) agmSchedule(['head', 'chat', 'composer']);
  applyViewport();
  cmtEl.setAttribute('aria-label', t('cmtTitle')); paintComments();
  histEl.setAttribute('aria-label', t('iterHistoryPal'));
  /* Екран «Задачі» — окремий вузол зі своєю розміткою: без цього він лишався б
     старою мовою, поки його щось не змусить перемалюватись. */
  if (homeOpen) paintHome();
  /* Відкрита бічна панель «Підключення» — теж окремий вузол. У розмітку секрети не пишуться ніколи, тож введені
     повертаються в поля ВЛАСТИВІСТЮ `.value` (як при порожньому обовʼязковому полі): зміна мови не стирає набране. */
  if (cnDrawer && !cnDrawer.busy) {
    const cur = readCnForm(cnDrawerNode());
    cnDrawer.form = { ...cur, secrets: {} };
    paintCnDrawer();
    restoreCnSecrets(cur.secrets);
  }
}

function onOverlayClick(ev) {
  const closeBtn = ev.target.closest('[data-act="closeoverlay"]');
  if (closeBtn && !ev.target.closest('[data-stop]')) { closeOverlay(); return; }
  const it = ev.target.closest('[data-act="pal"]');
  if (it && !it.disabled) {
    const list = filterActions(paletteActions(paletteState()), palQuery);
    execPaletteAction(list[+it.dataset.val]);
  }
}

/** Контейнер оверлея створюється РАЗ (як `#pages-panel` у `renderPanel()`) і
 *  переживає відкриття/закриття — слухачі вішаються рівно один раз, а не на
 *  кожен `paintOverlay()`. */
function ensureOverlayEl() {
  if (overlayEl) return overlayEl;
  overlayEl = document.createElement('div');
  overlayEl.addEventListener('click', onOverlayClick);
  /* Живе фільтрування живить ЛИШЕ `.pal-list` (`repaintPaletteList`), не
     весь оверлей: пересотворення `<input>` на кожен символ скидало б фокус
     і позицію курсора в полі — той самий клас пастки, що вже стереже
     поля палітри `vpw`. */
  overlayEl.addEventListener('input', (ev) => {
    if (ev.target.id !== 'palq') return;
    palQuery = ev.target.value; palCursor = 0;
    repaintPaletteList();
  });
  document.body.appendChild(overlayEl);
  return overlayEl;
}

function repaintPaletteList() {
  const list = overlayEl?.querySelector('.pal-list');
  if (!list) return;
  list.innerHTML = paletteListHTML(paletteActions(paletteState()), palQuery, palCursor);
}

function paintOverlay() {
  if (!paletteOverlay) { overlayEl?.remove(); overlayEl = null; return; }
  const el = ensureOverlayEl();
  if (paletteOverlay === 'keys') { el.innerHTML = keysHTML(); return; }
  el.innerHTML = paletteHTML(paletteActions(paletteState()), palQuery, palCursor);
  document.getElementById('palq')?.focus();
}

function openPalette() {
  /* Під відкритим діалогом (`.cv-ask-scrim`: форма простору, «Нова задача», питання) палітра не
     відкривається: підкладка ловить кліки, але не клавіатуру, і ⌘K поверх зайнятої форми
     дозволив би виконати дію палітри (перемкнути простір) просто під запитом, що вже летить. */
  if (askUp()) return;
  document.getElementById('cv-ctx')?.remove(); // контекстне меню сторінки не сміє висіти під палітрою
  paletteOverlay = 'pal'; palQuery = ''; palCursor = 0;
  if (openDd) { openDd = null; paintBar(); }    // дропдаун смуги закритий ДО відкриття — драбинці нема з чим змагатись
  paintOverlay();
  /* Перелік просторів у палітрі — свіжий, як і в дропдауні: малюємо одразу з відомим,
     перемальовуємо список, коли відповідь прийде (якщо палітра ще відкрита). */
  loadSpaces().then(() => { if (paletteOverlay === 'pal') repaintPaletteList(); });
}
function openKeys() { paletteOverlay = 'keys'; paintOverlay(); }
function closeOverlay() { paletteOverlay = null; paintOverlay(); }

/**
 * Виконати обрану дію. `navOnly` — три пункти `gGo` без `act` (шапка
 * `shell-palette.js`): виконує САМ `app.js`, тим самим станом, яким керує
 * клік по крихті/панелі (`openDd`/`panelCollapsed`), а не другою розміткою
 * дропдауна. `act:"lang"` — див. докстрінг секції вище. Решта — пряме
 * звернення до `BAR_ACTIONS`/`PANEL_ACTIONS`, БЕЗ жодної логіки поміж:
 * забути тут якийсь `act` означає забути в РЕЄСТРІ (`shell-palette.js`), а
 * не тут — тому цей диспетчер такий короткий.
 */
function execPaletteAction(a) {
  if (!a || a.disabled) return;
  closeOverlay();
  if (a.navOnly) {
    if (a.id === 'go-iter') { openDd = 'iter'; paintBar(); }
    else if (a.id === 'go-pages') { setPanelCollapsed(false); }
    return;
  }
  if (a.act === 'lang') { switchLang(a.val); return; }
  /* Встановлення — теж дія самого застосунку (як мова): викликається прямо з
     жесту (клік/Enter у палітрі), без якого Chrome відхилить `prompt()`. */
  if (a.act === 'pwainstall') { pwa.install(); return; }
  /* Дія модуля з ⌘K: ціль — відкрита задача й поточна ітерація (`picked`, може бути `null`). */
  if (a.act === 'modact') { runModuleAction(a.val, 'palette', currentTaskId, picked); return; }
  (BAR_ACTIONS[a.act] || PANEL_ACTIONS[a.act])?.(a.val);
}

document.addEventListener('keydown', (ev) => {
  const meta = ev.metaKey || ev.ctrlKey;
  if (meta && ev.key.toLowerCase() === 'k') {
    ev.preventDefault();
    openPalette();
    return;
  }
  if (navKeys(ev)) { ev.preventDefault(); return; }
  /* ⌘G / Ctrl+G — «загорнути в теку». Не в полі вводу й не під відкритим
     діалогом чи палітрою: там це «знайти далі»/звичайний набір. */
  if (meta && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 'g'
      && !homeOpen && !paletteOverlay && !askUp()
      && !ev.target.closest?.('input,textarea,[contenteditable]')) {
    /* Спершу рахуємо ціль: нема що групувати — гарячу клавішу браузера
       («знайти далі») не відбираємо. Автоповтор не запускає другу теку. */
    if (!groupTargetIds(panelSel, pickedPage).length) return;
    ev.preventDefault();
    if (ev.repeat) return;
    groupSelection();
    return;
  }
  if (paletteOverlay === 'pal') {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const list = filterActions(paletteActions(paletteState()), palQuery);
      const max = Math.max(0, list.length - 1);
      palCursor = Math.max(0, Math.min(max, palCursor + (ev.key === 'ArrowDown' ? 1 : -1)));
      repaintPaletteList();
      overlayEl?.querySelector('.pal-it--cur')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const list = filterActions(paletteActions(paletteState()), palQuery);
      execPaletteAction(list[palCursor]);
      return;
    }
    return; // палітра відкрита — інші клавіші (зокрема «?») їй не належать, фокус усе одно в полі пошуку
  }
  if (paletteOverlay) return; // довідка клавіш відкрита — так само не мовчить лише про Escape (капчер-слухач нижче)
  /* Глибока перевірка (як у рамці): на «Огляді» форма коментатора — у тіньовому DOM ЦЬОГО документа, і `ev.target` тут —
     її хост (DIV), а не textarea: без цього «с»/«р» у тексті коментаря перемикали б панель і знищували форму. */
  if (typingIn(ev, document)) return;
  if (!meta && !ev.altKey && ev.key === '?') { openKeys(); return; }
  /* Екран «Задачі»: усе нижче — ⌥M, ⇧⌘\\, ⌘\\ — діє на задачу, якої людина зараз
     не бачить (режим, чистий перегляд, панель під екраном). ⌘G вище має власну
     умову на `homeOpen`; `I`/`M` інспектора й клавіші коментатора живуть у рамці,
     яка схована й фокус не бере. */
  if (homeOpen) return;

  /* Коментарі (0.42): `C` і `G` — приціл на один коментар, `H` — сховати піни, поки панель відкрита, `Esc` — зняти приціл, потім закрити панель.
     Після `typing` вище: у полі пошуку панелі `c` друкується. */
  const cmtFree = !ev.repeat && !ev.isComposing && !ev.defaultPrevented && !shellModalOpen();
  /* F2 — перейменувати поточну задачу (Task 10). Без модифікаторів; поле вводу, палітра, діалог і екран «Задачі» відсіяні вище. */
  if (cmtFree && ev.key === 'F2' && !meta && !ev.altKey && !ev.shiftKey && currentTaskId) { ev.preventDefault(); BAR_ACTIONS.rentask(); return; }
  if (cmtFree && !meta && !ev.altKey && !ev.shiftKey && (['c', 'g'].includes(ev.key.toLowerCase()) || ev.code === 'KeyC' || ev.code === 'KeyG')) {
    ev.preventDefault(); BAR_ACTIONS.askagent(); return;   // 0.42: C і G — той самий приціл (адресат — у полі)
  }
  if (cmtFree && cmtOpen && !meta && !ev.altKey && !ev.shiftKey && (ev.key.toLowerCase() === 'h' || ev.code === 'KeyH')) {
    ev.preventDefault(); BAR_ACTIONS.cmtpins(); return;
  }
  /* Esc при питанні «Видалити назавжди?» (етап В) знімає лише питання — панель лишається. */
  if (cmtFree && cmtOpen && cmtDelAsk && ev.key === 'Escape') { ev.preventDefault(); closeDelAsk(true); return; }
  if (cmtFree && cmtOpen && cmtReplyDelAsk && ev.key === 'Escape') { ev.preventDefault(); closeReplyDelAsk(true); return; }
  if (cmtFree && (cmtAim || aimReqShown()) && ev.key === 'Escape') { ev.preventDefault(); aimOff(); return; }
  if (cmtFree && ev.key === 'Escape' && agmPress.cancel()) { ev.preventDefault(); return; }
  if (cmtFree && islandCmpOpen && ev.key === 'Escape' && !composerEl.querySelector('.ds-menu:popover-open')) { ev.preventDefault(); closeIslandComposer({ focus: true }); return; }   // B2a: Esc — приціл, потім композер над острівцем (з поля Esc веде `composerEl`)   // 0.42: Esc спершу знімає приціл, панель лишається (у полі вводу цього не доходить: `typingIn` вище)
  if (cmtFree && cmtOpen && ev.key === 'Escape') { setCommentsOpen(false); return; }
  /* Літера інструмента модуля — ПІСЛЯ літер ядра (`modKeyMap` їх не віддає), лише «Макет»: той самий перемикач, що кнопка. */
  if (cmtFree && !meta && !ev.altKey && !ev.shiftKey) {
    const mk = modKeyOf(ev);
    if (mk) { ev.preventDefault(); BAR_ACTIONS.modtool(mk); return; }
  }

  /* ⌥M (режим) і ⌘\ (панель шарів) — акорди із ЗАТВЕРДЖЕНОГО прототипу
   * (`docs/proto/shell.html`, обробник клавіш: `ev.altKey && k === 'm'` і
   * `(ev.metaKey || ev.ctrlKey) && ev.key === '\\'`). Перенос у бій привіз
   * їхні ПІДКАЗКИ — і в довідку клавіш, і в колонку `kbd` реєстру палітри, —
   * а обробники загубив: до 02.09.2026 їх не було НІ ДЕ (`grep altKey` по
   * `app/*.js` давав один рядок, і той про «?»). Довідка обіцяла клавіші,
   * яких не існує, — рівно те, чого цей інструмент не сміє робити. Тепер
   * обіцянка виконується, а `tests/shell-palette.test.mjs` стереже інваріант
   * «кожна підказка має обробника» — односторонньо і свідомо: підказка без
   * обробника це брехня, обробник без підказки — лише незадокументована
   * зручність (там же, у докстрінгу того тесту, записано чому).
   *
   * ⛔ Порядок і гейти тут не косметика:
   *   · стоять ПІСЛЯ `paletteOverlay`-виходу — при відкритій палітрі клавіші
   *     належать їй, не екрану (той самий вибір, що для «?»);
   *   · стоять ПІСЛЯ `typing` — інакше ⌥M у полі ширини вьюпорта
   *     перемикав би режим замість набору;
   *   · Escape не чіпають узагалі — драбинка (докстрінг секції вище) лишається
   *     цілою;
   *   · з коментатором і інспектором конфлікту немає СТРУКТУРНО: обидва
   *     виходять зі свого обробника першим же рядком, якщо натиснуто
   *     `metaKey||ctrlKey||altKey` (`_keyHandler` у `comment-layer.min.js`,
   *     `_onKey` у `vendor/inspector.js`), тож їхні власні `C`/`P`/`H` та
   *     `I`/`M` живуть у голих літерах і на ці два акорди не претендують.
   *
   * `ev.code` поруч із `ev.key` — не подвійна перевірка про запас, а два різні
   * розкладки-випадки: на macOS ⌥M віддає `key:'µ'` (Option — модифікатор
   * ВВОДУ, не лише прапорець), а українська розкладка віддає `key:'ь'`. Обидва
   * лишають `code:'KeyM'`. Той самий прийом, яким `vendor/inspector.js` уже
   * ловить свої `ш`/`ь` — тільки там перелічені літери, тут `code`. */
  if (ev.altKey && !meta && (ev.key.toLowerCase() === 'm' || ev.code === 'KeyM')) {
    ev.preventDefault();
    BAR_ACTIONS.mode(mode === 'canvas' ? 'layout' : lastCanvas);
    return;
  }
  /* ⇧⌘\\ — чистий перегляд (fb-01102026-7f7b6d). ПЕРЕД ⌘\\ і з `code`: із Shift
     клавіша дає `key: '|'`, а ⌘\\ нижче явно без Shift — інакше спрацювали б обидва. */
  if (meta && ev.shiftKey && !ev.altKey && ev.code === 'Backslash') {
    ev.preventDefault();
    toggleClean();
    return;
  }
  /* ⇧⌘E — меню експорту флоу (flow-2c: П Т-В12). Лише «Флоу» з побудованим полотном; не в полі вводу, без діалогу й палітри (вище), без автоповтору. Прохід і коментування НЕ перешкода: експорт читає сцену, а не жести. */
  if (meta && ev.shiftKey && !ev.altKey && ev.code === 'KeyE' && !ev.repeat && !ev.isComposing && !shellModalOpen() && mode3() === 'flow' && flowExportOk()) {
    ev.preventDefault();
    flowExportMenu();
    return;
  }
  if (meta && !ev.shiftKey && !ev.altKey && (ev.key === '\\' || ev.code === 'Backslash')) {
    ev.preventDefault();
    PANEL_ACTIONS.panel();
  }
});

/* Escape — капчер, окремим слухачем: причина й наслідки — докстрінг секції
   вище («Драбинка Escape»). */
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !paletteOverlay) return;
  ev.stopPropagation();
  closeOverlay();
}, true);

/* Підказки (0.40): одна плашка на весь застосунок; ховається, коли ручка панелі починає перетягування (подія `dc-tip-hide`). */
mountTooltip(document);
mountTooltips(islandEl, { skip: '.agc-cmp' });   // підказки острівця — DS (назва з клавішею, завжди над ним); загальна `tooltip.js` в `.island` мовчить
mountTooltips(composerEl);   // B2a: композер агента (панель чи острівець) веде своя DS-плашка — одна на обидва місця, острівцева його не чіпає (`skip`), загальна `tooltip.js` теж (`.agc-cmp`)
/* Друга вкладка змінила місце агента (`dc-agent-place`): підказка пілюлі й наступне відкриття читають нове; відкритий тут композер не висмикуємо. */
window.addEventListener('storage', (ev) => { if (isPlaceEvent(ev)) paintIslandAgent(); });

/* Ручка ширини лівої панелі (0.40). `onResize`: подія `resize` вікна тут не приходить, тож «Огляд» вписуємо сам — лише коли камеру не рухали руками (`userMoved`); світ камери (`camWorld`) тут НЕ чіпаємо — його скидає тільки перемикач режиму (`setModeState`). */
/* Ручка панелі «Агент» стає ПЕРЕД лівою: на зміну вікна спершу віддає вона. */
const stageRefit = () => { if (mode === 'canvas' && canvasView !== 'flow' && !userMoved && !homeOpen) fitAll(); };
mountAgentResize({
  leftW: () => {
    const c = document.body.classList;
    if (!c.contains('with-panel') || homeOpen) return 0;
    return parseFloat(getComputedStyle(document.body).getPropertyValue(c.contains('panel-collapsed') ? '--panel-rail-w' : '--panel-w')) || 0;
  },
  onResize: stageRefit,
});
mountPanelResize({
  rightW: () => (['with-insp', 'with-cmt', 'with-mod', 'with-hist', 'with-agent'].some((c) => document.body.classList.contains(c))
    ? parseFloat(getComputedStyle(document.body).getPropertyValue('--insp-w')) || 308 : 0),
  overflows: () => [...document.querySelectorAll('#pages-panel .row-name')].map((n) => n.scrollWidth - n.clientWidth),
  onResize: stageRefit,
});

// Ширина зі сховища мусить лягти у стиль ДО першого рендера: інакше макет
// встигне вималюватись на повну ширину й перекластись, тобто вибраний мобайл
// повернувся б стрибком, а не одразу.
applyViewport();

/* render() нормалізує picked → потім статус GitLab по обраній ітерації.
   `paintBar()` після — легка перемальовка ЛИШЕ смуги: `curTask` уже є
   (перший `render()` відбувся), мережа не потрібна, iframe не чіпаємо. Без
   неї GitLab-дропдаун лишався б порожнім до першої дії, що й так кличе
   `render()`. */
/* `loadTune()` — ПЕРЕД першим рендером, і саме `await`, а не «паралельно»:
   пакет мусить лежати в памʼяті ДО першої правки, інакше та правка запише на
   диск пакет БЕЗ усього, що там уже було. Вікно між стартом і відповіддю
   виглядає невеликим (дизайнер спершу мусить дочекатись макета, увімкнути
   інспектор і запінити елемент), але це саме вікно, а не його відсутність —
   а ціна тут один запит до того ж локального сервера, з якого `render()`
   однаково починається. Сервер лежить — `loadTune` ковтає це сам і не
   затримує нічого. */
/**
 * Задача з адреси (0.40): `'current'` | `'switched'` | `'unknown'` | `'error'`. Рядки — `/api/tasks?all=1` (без `?all=1` бачимо лише
 * поточний простір); рішення — чиста `classifyTask` (`location-model.js`). `'unknown'` ЛИШЕ коли запит удався, а задачі нема, вона
 * `missing` чи її id двозначний (`/api/task-switch` приймає тільки `id` — однаковий id у двох просторах дає 409, `sp` його не
 * розвʼязує: `sp` в адресі — лише інформація). Збій запиту чи відмова перемикання — `'error'`, НЕ «нема»: запис стека через
 * збій мережі не викидається. Без тостів.
 */
async function resolveTaskLoc(loc, current, doSwitch) {
  if (!loc.t || loc.t === current) return 'current';
  let rows = null;
  let skipped = [];
  try { const r = await api('/api/tasks?all=1'); rows = r.tasks || []; skipped = r.skipped_spaces || []; } catch (e) { rows = null; }
  const st = classifyTask(loc, current, rows, skipped);
  if (st !== 'switch') return st;
  try { await doSwitch(loc.t); return 'switched'; } catch (e) { return 'error'; }
}
/** «Огляд» (старт і `goTo`): ітерація з адреси мусить існувати в ЦІЙ задачі, інакше — остання; далі те саме, що робить кнопка режиму
 *  (`freshen` + автозйомка). У `goTo` — перед єдиним `render()` (там `curTask` уже є). На СТАРТІ — лише ПІСЛЯ першого `render()`:
 *  `maybeAutoShoot` → `shootWithProgress` → `renderPanel`/`panelState` читають `curTask`/`panelPages`, а до першого `render()` їх нема
 *  (`curTask === null`) — безпечність цього не перевірено, тож не покладаємось. */
async function freshenForCanvas() {
  try {
    const task = await api('/api/task');
    const its = task.iterations || [];
    if (!its.some((x) => x.id === picked)) picked = its.length ? its[its.length - 1].id : null;
  } catch (e) { return; }
  await freshen();
  maybeAutoShoot();
}
/* Старт із адреси (0.40). Сервер володіє поточними простором і задачею, тож задачу з адреси перемикаємо НА СЕРВЕРІ — до
   `loadTune()` (пакет тюнера береться для поточної задачі); решту (ітерація, сторінка, стан, режим, вид) ставимо змінними до
   першого `render()`. ⛔ Лише коли задача знайдена (чи її в адресі нема): невідому/видалену тихо замінюємо на звичне місце
   її ПОТОЧНОЇ задачі — ітерація з адреси іншої задачі в цій не мала б сенсу. */
/** Тип входу в документ: `navigate` (посилання, нова вкладка) | `reload` | `back_forward`… Збій читання — `navigate` (поведінка за посиланням). */
function bootNavType() {
  try { return performance.getEntriesByType('navigation')[0]?.type || 'navigate'; } catch (e) { return 'navigate'; }
}
async function bootPlace() {
  const loc = parseLocation(location.hash);
  if (!hasPlace(loc)) {
    /* `dc-mode` читається ТІЛЬКИ тут — коли місця в адресі нема. «Макет» в адресі не має ключа `m`, тож будь-яка непорожня адреса
       сама вирішує режим, і ⌘R у «Макеті» (`#t=…&p=…`) його не міняє. */
    const dm = storedMode();
    return dm === 'flow' ? { ...EMPTY_LOC, m: 'f' } : dm === 'overview' ? { ...EMPTY_LOC, m: 'o' } : null;
  }
  try {
    const cur = loc.t ? (await api('/api/tasks')).current : null;
    /* Посилання — явний намір (перемикаємо сервер); перезавантаження — ні: перемикання від агента/CLI/іншого вікна мусить його
       пережити, тож іншу задачу з адреси відкидаємо й ідемо за сервером (без тосту); перший `render()` перепише адресу. */
    if (bootFollowsServer(bootNavType(), loc, cur)) {
      const keep = { ...EMPTY_LOC, m: loc.m, h: loc.h };   // `fl` не переноситься: він належить ітерації відкинутого посилання
      return hasPlace(keep) ? keep : null;
    }
    const st = await resolveTaskLoc(loc, cur, (id) => post('/api/task-switch', { id }));
    return st === 'unknown' || st === 'error' ? null : loc;   // невідома чи збій — звичне місце поточної задачі
  } catch (e) { return null; }
}
function applyBootPlace(loc) {
  if (!loc) return;
  if (loc.it) picked = loc.it;
  if (loc.p) { pickedPage = loc.p; pickedState = stateFromHash(loc.st); }
  if (loc.m === 'o') { mode = 'canvas'; canvasView = 'grid'; lastCanvas = 'overview'; }
  if (loc.m === 'f') { mode = 'canvas'; canvasView = 'flow'; lastCanvas = 'flow'; flowId = loc.fl || null; flowIdIt = loc.it || null; flowIdTask = null; }
}
bootPlace()
  .then(async (loc) => {
    await loadTune();
    applyBootPlace(loc);
    await render();
    agmAsksFirstPoll();
    if (mode === 'canvas') { await freshenForCanvas(); await render(); }   // як вхід у «Огляд» кнопкою, але ПІСЛЯ першого render (див. `freshenForCanvas`)
    return loc;
  })
  .then(async (loc) => {
    if (loc?.h === 'tasks') enterHome({ page: 'tasks' });
    else if (loc?.h === 'settings') await enterConnections();
    await refreshGitlab(); paintBar();
  });
