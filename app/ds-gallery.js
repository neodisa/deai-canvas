/**
 * Вітрина дизайн-системи Visual v2 (спека компонентів, розділ 6): токени й кожен компонент у кожному стані, намальовані
 * справжніми будівниками. `CASES` — опис випадків без побічних ефектів (його читають охоронці в node); сторінку малює
 * `renderGallery(doc, env)`, яку викликає `app/ds.html`. Тексти — англійською: це інструмент розробки, не інтерфейс.
 * Стани показуються примусом `data-ds-force` — він дозволений лише тут (охоронець `tests/ds-vocab.test.mjs`).
 */
import { SPRITE } from "./icons.js";
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "./ds-button.js";
import { badgeHTML, kbdHTML, chipHTML, itemChipHTML, TONES } from "./ds-tag.js";
import { promptHTML } from "./ds-prompt.js";
import { composerShellHTML, composerNoteHTML } from "./ds-composer.js";
import { fieldHTML } from "./ds-field.js";
import { segmentHTML, attachSegment } from "./ds-segment.js";
import { menuHTML, attachMenu, searchMenuHTML, searchListHTML } from "./ds-menu.js";
import { tipHTML, mountTooltips } from "./ds-tooltip.js";
import { toastHTML, toastHostHTML, showToast } from "./ds-toast.js";
import { dialogHTML, openDialog } from "./ds-dialog.js";
import { paletteHTML, attachPalette } from "./ds-palette.js";
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded } from "./ds-row.js";
import { tabsHTML, attachTabs } from "./ds-tabs.js";
import { panelHTML, gripHTML, setPanelOpen } from "./ds-panel.js";
import { islandHTML, setIslandAgent, attachIsland } from "./ds-island.js";
import { mountMarks } from "./agent-mark.js";
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
import { bubbleHTML, BUBBLE_TONES } from "./ds-bubble.js";
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
import { replyFieldHTML, attachReplyField, growReply, clearReply } from "./ds-reply.js";
import { DURATIONS, flipKeyed } from "./motion.js";

/** Вставити примус стану в перший тег фрагмента. */
export const force = (html, state) => html.replace(/^<([a-z]+)/, `<$1 data-ds-force="${state}"`);

const STATES = ["rest", "hover", "active", "focus"];
const at = (html, state) => (state === "rest" ? html : force(html, state));

const MODES = [
  { value: "flow", label: "Flow", icon: "flow" },
  { value: "layout", label: "Layout", icon: "layout" },
  { value: "overview", label: "Overview", icon: "overview" },
];
const DEVICES = [
  { value: "desktop", icon: "desktop", tip: "Desktop" },
  { value: "tablet", icon: "tablet", tip: "Tablet" },
  { value: "mobile", icon: "mobile", tip: "Mobile" },
];

function buttonCases() {
  const out = [];
  for (const kind of BUTTON_KINDS) {
    const opts = { label: kind === "primary" ? "Publish" : "Button", icon: kind === "primary" ? "up" : null, kind };
    const html = buttonHTML(opts);
    for (const state of STATES) out.push({ component: "button", variant: kind, state, html: at(html, state) });
    out.push({ component: "button", variant: kind, state: "disabled", html: buttonHTML({ ...opts, disabled: true }) });
  }
  out.push({ component: "button", variant: "sm", state: "rest", html: buttonHTML({ label: "Small", size: "sm" }) });
  out.push({ component: "button", variant: "xs", state: "rest", html: buttonHTML({ label: "Tiny", size: "xs", kind: "ghost" }) });
  out.push({ component: "button", variant: "icon", state: "rest", html: buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost", kbd: "⌘K" }) });
  out.push({ component: "button", variant: "icon", state: "hover", html: force(buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost" }), "hover") });
  out.push({ component: "button", variant: "kbd", state: "rest", html: buttonHTML({ label: "Comment", icon: "comment", kbd: "C", kind: "ghost" }) });
  out.push({ component: "button", variant: "pressed", state: "rest", html: buttonHTML({ label: "Inspect", icon: "inspect", kind: "ghost", pressed: true }) });
  out.push({ component: "button", variant: "expanded", state: "rest", html: buttonHTML({ label: "More", icon: "dots", iconOnly: true, kind: "ghost", expanded: true }) });
  out.push({ component: "split", variant: "primary", state: "rest", html: splitButtonHTML({ main: { label: "Publish", icon: "up", kind: "primary" }, menuLabel: "Publish options" }) });
  out.push({ component: "split", variant: "default", state: "rest", html: splitButtonHTML({ main: { label: "Export" }, menuLabel: "Export options" }) });
  return out;
}

function tagCases() {
  const out = [];
  for (const tone of TONES) {
    out.push({ component: "badge", variant: tone, state: "rest", html: badgeHTML({ text: tone === "neutral" ? "Edited" : tone, tone }) });
    out.push({ component: "badge", variant: tone, state: "sm", html: badgeHTML({ text: "3", tone, size: "sm" }) });
  }
  out.push({ component: "kbd", variant: "single", state: "rest", html: kbdHTML("C") });
  out.push({ component: "kbd", variant: "combo", state: "rest", html: kbdHTML("⌘K") });
  const chip = chipHTML({ label: "Budgets", icon: "page" });
  for (const state of ["rest", "hover", "focus"]) out.push({ component: "chip", variant: "page", state, html: at(chip, state) });
  /* чип-елемент: із «×» (вміст композера) і лише для читання (очікувані піни «Зовні»); стани «×» — примус на самій кнопці */
  const item = itemChipHTML({ label: "Header", icon: "element", removeLabel: "Remove: Header" });
  out.push({ component: "chip", variant: "item", state: "rest", html: item });
  for (const state of ["hover", "focus"]) out.push({ component: "chip", variant: "item-x", state, html: item.replace('class="ds-chip__x"', `class="ds-chip__x" data-ds-force="${state}"`) });
  out.push({ component: "chip", variant: "item", state: "pin", html: itemChipHTML({ label: "Make the header sticky", pin: 3, removeLabel: "Remove: Make the header sticky" }) });
  out.push({ component: "chip", variant: "item", state: "long", html: itemChipHTML({ label: "A very long element name that does not fit", icon: "element", removeLabel: "Remove: A very long element name that does not fit" }) });
  out.push({ component: "chip", variant: "item", state: "read-only", html: itemChipHTML({ label: "Make the header sticky", pin: 3 }) });
  out.push({ component: "chip", variant: "item", state: "agent-pin", html: itemChipHTML({ label: "Make the header sticky", pin: 3, agent: true, removeLabel: "Remove: Make the header sticky" }) });
  return out;
}

function fieldCases() {
  const base = { label: "Filter pages", placeholder: "Filter pages", icon: "search" };
  return [
    { component: "field", variant: "empty", state: "rest", html: fieldHTML(base) },
    { component: "field", variant: "empty", state: "hover", html: force(fieldHTML(base), "hover") },
    { component: "field", variant: "empty", state: "focus", html: force(fieldHTML(base), "focus") },
    { component: "field", variant: "filled", state: "rest", html: fieldHTML({ ...base, value: "Budgets" }) },
    { component: "field", variant: "kbd", state: "rest", html: fieldHTML({ ...base, kbd: "⌘F" }) },
    { component: "field", variant: "plain", state: "rest", html: fieldHTML({ label: "Width", value: "1280", type: "number" }) },
    { component: "field", variant: "invalid", state: "rest", html: fieldHTML({ label: "Name", value: "?", invalid: true }) },
    { component: "field", variant: "disabled", state: "rest", html: fieldHTML({ ...base, disabled: true }) },
  ];
}

function segmentCases() {
  return [
    { component: "segment", variant: "text", state: "rest", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }) },
    { component: "segment", variant: "text", state: "focus", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }).replace('aria-checked="true"', 'aria-checked="true" data-ds-force="focus"') },
    { component: "segment", variant: "why", state: "rest", html: segmentHTML({ label: "Mode", items: [MODES[0], MODES[1], { ...MODES[2], disabled: true, why: "one page" }], value: "layout" }) },
    { component: "segment", variant: "icons", state: "rest", html: segmentHTML({ label: "Device", items: DEVICES, value: "desktop" }) },
    { component: "segment", variant: "full", state: "rest", html: segmentHTML({ label: "Tabs", size: "sm", full: true, items: [{ value: "cards", label: "Cards", badge: 3 }, { value: "chat", label: "Chat" }], value: "cards" }) },
    { component: "segment", variant: "sm", state: "rest", html: segmentHTML({ label: "Panel", size: "sm", items: [{ value: "c", label: "Comments" }, { value: "i", label: "Inspect" }], value: "c" }) },
  ];
}

/* ───── Оверлеї (партія 1b) ───── */
const MENU_ITEMS = [
  { type: "header", label: "Page" },
  { label: "Rename", icon: "pencil", kbd: "F2", attrs: 'data-value="rename"' },
  { label: "Duplicate", icon: "copy", kbd: "⌘D", attrs: 'data-value="duplicate"' },
  { type: "check", label: "Show grid", checked: true, attrs: 'data-value="grid"' },
  { type: "sep" },
  { label: "Publish", icon: "up", disabled: true, why: "Nothing changed since last publish" },
  { label: "Delete", icon: "trash", danger: true, attrs: 'data-value="delete"' },
];
/** Режими коментування островка: вибір одного (`radio`) і «Заморозити» (`check`); меню відкривається над островком (`side`). */
const MODE_ITEMS = [
  { type: "radio", label: "Element", checked: true, attrs: 'data-value="element"', group: "mode" },
  { type: "radio", label: "Text", attrs: 'data-value="text"', group: "mode" },
  { type: "radio", label: "Several", attrs: 'data-value="multi"', group: "mode" },
  { type: "radio", label: "Area", attrs: 'data-value="area"', group: "mode" },
  { type: "sep" },
  { type: "check", label: "Freeze the page", attrs: 'data-value="freeze"' },
];
const PAL_GROUPS = [
  { label: "Go to", items: [
    { id: "flow", label: "Flow", icon: "flow", kbd: "⌥1" },
    { id: "layout", label: "Layout", icon: "layout", kbd: "⌥2" },
    { id: "overview", label: "Overview", icon: "overview", kbd: "⌥3" },
  ] },
  { label: "Page", items: [
    { id: "rename", label: "Rename page", icon: "pencil" },
    { id: "duplicate", label: "Duplicate page", icon: "copy" },
    { id: "publish", label: "Publish", icon: "up", hint: "to Vercel" },
  ] },
];
const PAL_EMPTY = "No commands found";
/** Фільтр вітрини: підрядок без регістру (у застосунку — `filterActions` з `shell-palette.js`). */
const palFilter = (query, groups) => {
  const q = query.trim().toLowerCase();
  return q ? groups.map((g) => ({ ...g, items: g.items.filter((it) => it.label.toLowerCase().includes(q)) })) : groups;
};
/** Статичний показ у потоці сторінки: меню без `popover` (інакше його не видно), діалог відкритий немодально. */
const inline = (html) => html.replace(' popover="auto"', "");
const opened = (html) => html.replace("<dialog ", "<dialog open ");

function overlayCases() {
  const menu = (n) => inline(menuHTML({ id: `g-case-menu-${n}`, label: "Page actions", items: MENU_ITEMS }));
  const dialog = (n, opts) => opened(dialogHTML({ id: `g-case-dialog-${n}`, closeLabel: "Close", ...opts }));
  const palette = (n, query, groups) => paletteHTML({ id: `g-case-pal-${n}`, label: "Commands", placeholder: "Type a command or search…",
    query, groups, emptyText: PAL_EMPTY });
  const toast = toastHTML({ text: "Page deleted", action: "Undo", closeLabel: "Dismiss" });
  const found = searchListHTML({ id: "g-case-search-list", active: 1, notes: ["1 folder did not answer"], groups: [
    { title: "Mine · 2", items: [{ label: "draw-icons", why: "Draw custom SVG icons in the visual style of the product, whatever it is", checked: true }, { label: "delegate", why: "Hand an isolated task to another model" }] },
    { title: "Plugins · 1", items: [{ label: "frontend-design", why: "Intentional visual design for new interfaces" }] },
  ] });
  return [
    { component: "menu", variant: "items", state: "rest", html: menu(1) },
    { component: "menu", variant: "items", state: "hover", html: menu(2).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="hover"') },
    { component: "menu", variant: "items", state: "focus", html: menu(3).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "menu", variant: "radio", state: "rest", html: inline(menuHTML({ id: "g-case-menu-radio", label: "Comment mode", items: MODE_ITEMS, side: "above" })) },
    { component: "menu", variant: "radio", state: "focus", html: inline(menuHTML({ id: "g-case-menu-radio-focus", label: "Comment mode", items: MODE_ITEMS, side: "above" })).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "menu", variant: "search", state: "rest", html: searchMenuHTML({ id: "g-case-search", label: "Skills", inputId: "g-case-search-q", placeholder: "Find a skill", listHTML: found, popover: false }) },
    { component: "tooltip", variant: "plain", state: "rest", html: tipHTML({ text: "Inspect" }) },
    { component: "tooltip", variant: "kbd", state: "rest", html: tipHTML({ text: "Search", kbd: "⌘K" }) },
    { component: "toast", variant: "plain", state: "rest", html: toastHTML({ text: "Page published", closeLabel: "Dismiss" }) },
    { component: "toast", variant: "action", state: "rest", html: toast },
    { component: "toast", variant: "in host", state: "rest", html: toastHostHTML().replace("></div>", `>${toast}</div>`) },
    { component: "dialog", variant: "default", state: "rest", html: dialog(1, { title: "Rename page",
      bodyHTML: fieldHTML({ label: "Page name", value: "Budgets" }),
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Rename", kind: "primary", value: "rename" }] }) },
    { component: "dialog", variant: "danger", state: "rest", html: dialog(2, { title: "Delete page?",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] }) },
    { component: "dialog", variant: "wide", state: "rest", html: dialog(3, { title: "Publish", width: 560,
      bodyHTML: "<p>The page goes to Vercel with its current iteration. Comments stay private.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Publish", kind: "primary", value: "publish" }] }) },
    { component: "palette", variant: "results", state: "rest", html: palette(1, "", PAL_GROUPS) },
    { component: "palette", variant: "query", state: "rest", html: palette(2, "pa", palFilter("pa", PAL_GROUPS)) },
    { component: "palette", variant: "empty", state: "rest", html: palette(3, "zebra", palFilter("zebra", PAL_GROUPS)) },
  ];
}

/* ───── Складені (партія 2a): рядок дерева, вкладки, панель ───── */
const ROW = { name: "Budgets", icon: "page", chevron: "closed", chevronLabel: "Expand", count: 3, actions: [{ label: "Page actions", icon: "dots" }] };
const lineOn = (html) => html.replace('class="ds-row-line"', 'class="ds-row-line ds-row-line--on"');
const ghostGone = (html) => html.replace('class="ds-row-ghost"', 'class="ds-row-ghost ds-row-ghost--gone"');
const PAGE_ROWS = () => rowHTML({ name: "Overview", selected: true }) + rowHTML({ name: "Budgets" })
  + rowHTML({ name: "Archive", icon: "folder", chevron: "closed", chevronLabel: "Expand" });

function rowCases() {
  const row = rowHTML(ROW);
  return [
    ...["rest", "hover", "focus"].map((state) => ({ component: "row", variant: "page", state, html: at(row, state) })),
    { component: "row", variant: "selected", state: "current", html: rowHTML({ ...ROW, selected: true }) },
    { component: "row", variant: "selected", state: "multi", html: rowHTML({ ...ROW, multi: true }) },
    { component: "row", variant: "folder", state: "open", html: rowHTML({ name: "Reports", icon: "folder", chevron: "open", chevronLabel: "Collapse", count: 12 }) },
    { component: "row", variant: "leaf", state: "rest", html: rowHTML({ name: "Quarterly budget review — final numbers for the board", depth: 1 }) },
    { component: "row", variant: "badges", state: "rest", html: rowHTML({ name: "Taxes", depth: 2,
      badges: [{ text: "2", tone: "warn", attrs: 'role="img" aria-label="2 new comments"' }, { text: "Edited" }] }) },
    { component: "row", variant: "deep", state: "rest", html: rowHTML({ name: "Level nine", depth: 8 }) },
    { component: "row", variant: "drop", state: "inside", html: rowHTML({ ...ROW, name: "Archive", icon: "folder", attrs: 'data-drop="inside"' }) },
    { component: "tree", variant: "pages", state: "rest", html: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() }) },
    { component: "tree", variant: "drag", state: "line", html: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() + lineOn(rowLineHTML({ attrs: 'style="top:32px"' })) }) },
    { component: "tree", variant: "drag", state: "ghost", html: rowGhostHTML({ name: "Budgets", count: 2 }) },
    { component: "tree", variant: "drag", state: "gone", html: ghostGone(rowGhostHTML({ name: "Budgets" })) },
  ];
}

const TABS = [
  { id: "t1", name: "Budgets", space: "space-1", active: true, closeLabel: "Close Budgets" },
  { id: "t2", name: "Quarterly tax return", space: "space-4", state: "working", stateLabel: "Agent is working", closeLabel: "Close Quarterly tax return" },
  { id: "t3", name: "Landing", space: "space-2", state: "waiting", stateLabel: "Agent is waiting for you", news: 3, newsLabel: "3 new comments", closeLabel: "Close Landing" },
  { id: "t4", name: "Onboarding flow — second iteration with the new copy", space: "space-6", state: "done", stateLabel: "Agent is done", closeLabel: "Close Onboarding flow" },
];
const strip = (tabs, attrs = "") => tabsHTML({ label: "Tasks", addLabel: "Open task", tabs, attrs });

function tabsCases() {
  const one = strip([{ ...TABS[1] }]);
  return [
    { component: "tabs", variant: "strip", state: "rest", html: strip(TABS) },
    { component: "tabs", variant: "tab", state: "hover", html: one.replace('<div class="ds-tab" ', '<div class="ds-tab" data-ds-force="hover" ') },
    { component: "tabs", variant: "tab", state: "focus", html: one.replace('class="ds-tab__main"', 'class="ds-tab__main" data-ds-force="focus"') },
    { component: "tabs", variant: "state", state: "blocked", html: strip([{ id: "b", name: "Payments", space: "space-3", state: "blocked",
      stateLabel: "Agent is blocked", closeLabel: "Close Payments" }]) },
  ];
}

function panelCases() {
  const grip = gripHTML({ label: "Panel width", now: 246, min: 200, max: 480 });
  return [
    { component: "panel", variant: "right", state: "open", html: panelHTML({ title: "Comments", closeLabel: "Close panel",
      headHTML: buttonHTML({ label: "Filter", icon: "sliders", iconOnly: true, kind: "ghost", size: "sm" }),
      bodyHTML: '<p class="g-note">Comments on this page appear here.</p>' }) },
    { component: "panel", variant: "left", state: "open", html: panelHTML({ title: "Pages", side: "left", bodyHTML: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() }) }) },
    ...["rest", "hover", "focus"].map((state) => ({ component: "grip", variant: "width", state, html: at(grip, state) })),
  ];
}

/* ───── Партія 2b: острівець, поля інспектора, картка коментаря ───── */
const ISLAND_WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking",
  finishing: "Finishing", editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const ISLAND_LIVE = { idle: "Agent: idle", reading: "Agent: reading the task", thinking: "Agent: thinking over the design",
  working: "Agent: working, writing code", checking: "Agent: checking, running the checks", finishing: "Agent: finishing, saving the result",
  editing: "Agent: editing, 3 edits in progress", waiting: "Agent: waiting for your reply", done: "Agent: done",
  stopped: "Agent: stopped, needs you", off: "Agent: off, not set up" };
/** Інструменти — як у сьогоднішньому острівці в «Макеті»: коментарі, інспектор, баг. */
const islandTools = () => buttonHTML({ label: "Comments", icon: "comment", iconOnly: true, kind: "ghost", size: "sm" })
  + buttonHTML({ label: "Inspector", icon: "inspect", iconOnly: true, kind: "ghost", size: "sm" })
  + buttonHTML({ label: "Report a bug", icon: "bug", iconOnly: true, kind: "ghost", size: "sm" });
/** Агент острівця вітрини; `key` — власний годинник марки кожного екземпляра. */
const islandAgent = (state, key, more = {}) => ({ state, words: ISLAND_WORDS, name: "Agent", live: ISLAND_LIVE[state], key,
  add: { label: "Ask the agent", kbd: "G" }, ...more });
/** Примус стану на торці капсули (`force` ставить його лише на корінь). */
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
const SHIMMER = { shimmer: true };
/** Примус стану на пігулці (у ній торець-число «Зовні»). */
const pillAt = (html, state) => (state === "rest" ? html : html.replace('data-island="agent"', `data-island="agent" data-ds-force="${state}"`));
const TALLY = { text: 2, cap: true, label: "2 comments waiting" };
const SEND = { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" };
const SEND_BUSY = { text: "2", label: "Queue the batch: 2 edits", tip: "Next batch · 2 — goes after the current one", pressed: false };
const SEND_QUEUED = { text: "2", label: "Queued: 2 edits. Press to cancel", tip: "Queued · 2", icon: "clock", pressed: true };
const ISLAND_CHIPS = { chips: [{ label: "Home" }, { label: "Budgets" }], chipsLabel: "Changed 2 pages" };

function islandCases() {
  const isl = (key, state, more = {}, rest = {}) => islandHTML({ agent: islandAgent(state, `g-island-${key}`, more), toolsHTML: islandTools(), ...rest });
  return [
    { component: "island", variant: "tools", state: "rest", html: islandHTML({ toolsHTML: islandTools() }) },
    ...["idle", "reading", "checking", "off"].map((state) => ({ component: "island", variant: "agent", state, html: isl(state, state) })),
    { component: "island", variant: "signals", state: "working", html: isl("working", "working", { count: { text: 3 } }) },
    { component: "island", variant: "signals", state: "waiting", html: isl("waiting", "waiting", { count: { text: 2, tone: "warn" }, alert: "1 canvas check pending" }) },
    { component: "island", variant: "wait", state: "waiting", html: isl("wait", "waiting", { wait: true }) },
    { component: "island", variant: "signals", state: "stopped", html: isl("stopped", "stopped") },
    { component: "island", variant: "pressed", state: "open", html: isl("open", "idle", { pressed: true, add: { label: "Ask the agent", kbd: "G", pressed: true } }) },
    { component: "island", variant: "done", state: "chips", html: isl("done", "done", {}, ISLAND_CHIPS) },
    /* Торець капсули (рішення 07.12): число несе сам торець; «у черзі» — порожній, `aria-pressed` */
    ...["rest", "hover", "focus"].map((state) => ({ component: "island", variant: "send", state, html: sendAt(isl(`send-${state}`, "idle", { add: undefined, send: SEND }), state) })),
    { component: "island", variant: "send", state: "default", html: isl("send-default", "idle", { add: undefined, send: { ...SEND, kind: "default" } }) },
    { component: "island", variant: "send", state: "default-focus", html: sendAt(isl("send-default-focus", "idle", { add: undefined, send: { ...SEND, kind: "default" } }), "focus") },
    { component: "island", variant: "send", state: "busy", html: isl("send-busy", "working", { add: undefined, send: SEND_BUSY }) },
    ...["queued", "queued-hover", "queued-focus"].map((state) => ({ component: "island", variant: "send", state,
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* верхня секція: острівець у повному розмірі, ряд по центру (композер — вміст викликача) */
    { component: "island", variant: "top", state: "rest", html: isl("top", "idle", { add: undefined }, { topHTML: fieldHTML({ label: "Message", placeholder: "Ask the agent…" }) }) },
    /* слова «у роботі» — з трикрапкою під одним переливом (`shimmer`); резерв ширини несе їх теж */
    ...["reading", "working", "editing"].map((state) => ({ component: "island", variant: "shimmer", state, html: isl(`shimmer-${state}`, state, SHIMMER) })),
    { component: "island", variant: "shimmer", state: "waiting", html: isl("shimmer-waiting", "waiting", SHIMMER) },
    /* «Зовні»: число — нейтральний торець самої пігулки, не кнопка; вся капсула — одна кнопка */
    ...["rest", "hover", "focus"].map((state) => ({ component: "island", variant: "tally", state, html: pillAt(isl(`tally-${state}`, "working", { add: undefined, count: TALLY }), state) })),
  ];
}

const NUM = { axis: "W", value: "120", unit: "px", label: "Width", min: 0 };
function inspectCases() {
  const num = numFieldHTML(NUM);
  return [
    ...["rest", "hover", "focus"].map((state) => ({ component: "number", variant: "axis", state, html: at(num, state) })),
    { component: "number", variant: "changed", state: "rest", html: numFieldHTML({ ...NUM, axis: "H", value: "48", label: "Height", changed: true, changedLabel: "Changed here" }) },
    { component: "number", variant: "plain", state: "rest", html: numFieldHTML({ axis: "X", value: "-12.5", label: "X", step: 0.5 }) },
    { component: "token", variant: "colour", state: "token", html: tokenFieldHTML({ swatch: "var(--ds-accent)", name: "--ds-accent" }) },
    { component: "token", variant: "colour", state: "off", html: tokenFieldHTML({ swatch: "#7c6cf0", name: "#7c6cf0", badge: { text: "Not a token" } }) },
    { component: "token", variant: "spacing", state: "token", html: tokenFieldHTML({ name: "--ds-g-4" }) },
  ];
}

/** Агентська бульбашка — силует логотипа (спека пінів 2.1): номер у тілі, дві цифри — ширше праворуч, без номера — логотип із вікном. */
function bubbleCases() {
  return [
    ...BUBBLE_TONES.map((tone) => ({ component: "bubble", variant: "tone", state: tone, html: bubbleHTML({ n: 3, tone }) })),
    ...["ink", "ask", "done"].map((tone) => ({ component: "bubble", variant: "agent", state: tone, html: bubbleHTML({ n: 4, tone, agent: true }) })),
    { component: "bubble", variant: "agent-wide", state: "ink", html: bubbleHTML({ n: 12, tone: "ink", agent: true }) },
    { component: "bubble", variant: "agent-logo", state: "ink", html: bubbleHTML({ tone: "ink", agent: true }) },
    { component: "bubble", variant: "wide", state: "paper", html: bubbleHTML({ n: 12 }) },
    /* рядок агента в панелі: у роботі — чорнило із зеленою крапкою; зроблено — приглушена з галочкою замість номера */
    { component: "bubble", variant: "live", state: "ink", html: bubbleHTML({ n: 2, tone: "ink", live: true }) },
    { component: "bubble", variant: "check", state: "done", html: bubbleHTML({ n: 2, tone: "done", check: true }) },
  ];
}

/** Блок промпта «Зовні»: текст від викликача, назви кнопки — до й після копіювання. */
const PROMPT = { text: "Take the open comments from Deai Canvas and work through them.", copyLabel: "Copy", copiedLabel: "Copied" };
function promptCases() {
  return [{ component: "prompt", variant: "block", state: "rest", html: promptHTML(PROMPT) }];
}

const CMT = { id: "g1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky on scroll." };
const cmtActions = () => buttonHTML({ label: "Resolve", icon: "check", kind: "ghost", size: "xs" })
  + buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs" });
function commentCases() {
  const card = commentHTML(CMT);
  return [
    ...["rest", "hover"].map((state) => ({ component: "comment", variant: "card", state, html: at(card, state) })),
    { component: "comment", variant: "new", state: "rest", html: commentHTML({ ...CMT, id: "g2", n: 4, isNew: true, newLabel: "New" }) },
    { component: "comment", variant: "resolved", state: "rest", html: commentHTML({ ...CMT, id: "g3", n: 1, resolved: true, resolvedLabel: "Resolved" }) },
    { component: "comment", variant: "replies", state: "rest", html: commentHTML({ ...CMT, id: "g4", n: 5, actionsHTML: cmtActions(),
      repliesHTML: replyHTML({ id: "r1", author: "Max", time: "12:20", text: "Only on desktop?" })
        + replyHTML({ id: "r2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px.", isNew: true, newLabel: "New" }) }) },
    { component: "comment", variant: "agent", state: "open", html: commentHTML({ ...CMT, id: "g5", n: 6, author: "AI", agent: true,
      text: "Add a skip link before the header?" }) },
    { component: "comment", variant: "agent", state: "ask", html: commentHTML({ ...CMT, id: "g6", n: 7, author: "AI", agent: true,
      text: "Which breakpoint: 1024 or 1280?", ask: true, askLabel: "Needs your answer" }) },
  ];
}

/** Поле відповіді: команді — ⌘↵, агентові — Enter (`enterSends` у контролері); підказки під полем нема (рішення власника 04.12.2026). */
const RF = { placeholder: "Reply…", sendLabel: "Send", cancelLabel: "Cancel" };
const RF_AGENT = { ...RF, placeholder: "Answer the agent…" };
const LONG = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}: the answer goes on.`).join("\n");
function replyCases() {
  const rest = replyFieldHTML({ ...RF, id: "gr1" });
  return [
    ...["rest", "hover"].map((state) => ({ component: "reply", variant: "field", state, html: at(rest, state) })),
    { component: "reply", variant: "field", state: "focus", html: force(replyFieldHTML({ ...RF, id: "gr2", open: true }), "focus") },
    { component: "reply", variant: "draft", state: "rest", html: replyFieldHTML({ ...RF, id: "gr3", value: "Only on desktop, from 1024 px." }) },
    { component: "reply", variant: "long", state: "rest", html: replyFieldHTML({ ...RF, id: "gr4", value: LONG }) },
    { component: "reply", variant: "enter", state: "rest", html: replyFieldHTML({ ...RF_AGENT, id: "gr5", open: true }) },
  ];
}

/** Композер (дошка B, екран 2): порожній, з пачкою, з рядком-приміткою, поки агент працює («Стоп» поруч із кнопкою відправки), з кнопками місця. */
function composerCases() {
  const field = (id, value = "") => replyFieldHTML({ id, value, placeholder: "Write to the agent", sendLabel: "Send", cancelLabel: "Stop", open: true });
  const chips = ["Add the cost", "Leftover", "Food"].map((label, i) => itemChipHTML({ label, pin: i + 1, agent: true, removeLabel: `Remove from the batch: ${label}` })).join("");
  const mode = buttonHTML({ label: "Edits", icon: "pencil", kind: "ghost", size: "sm" }), model = buttonHTML({ label: "Sonnet 5.5", kind: "ghost", size: "sm" });
  const stop = buttonHTML({ label: "Stop", icon: "stop", iconOnly: true, kind: "line", size: "sm" });
  const send = (n) => (n ? buttonHTML({ label: String(n), icon: "up", kind: "primary", size: "sm", attrs: 'aria-label="Send 3"' }) : buttonHTML({ label: "Send", icon: "up", iconOnly: true, kind: "primary", size: "sm", disabled: true }));
  const head = buttonHTML({ label: "To the panel", icon: "dockpanel", iconOnly: true, kind: "ghost", size: "sm" }) + buttonHTML({ label: "Collapse", icon: "chevdown", iconOnly: true, kind: "ghost", size: "sm" });
  return [
    { component: "composer", variant: "empty", state: "rest", html: composerShellHTML({ fieldHTML: field("gc1"), rightHTML: mode + model + send(0) }) },
    { component: "composer", variant: "batch", state: "rest", html: composerShellHTML({ chipsHTML: chips, chipsLabel: "Pin batch", headHTML: head, fieldHTML: field("gc2", "Add it to the batch"), rightHTML: mode + model + send(3) }) },
    { component: "composer", variant: "busy", state: "rest", html: composerShellHTML({ chipsHTML: chips, chipsLabel: "Pin batch", fieldHTML: field("gc3"), rightHTML: mode + model + stop + send(3) }) },
    { component: "composer", variant: "left", state: "rest", html: composerShellHTML({ leftHTML: buttonHTML({ label: "Left slot", icon: "element", iconOnly: true, kind: "ghost", size: "sm" }), fieldHTML: field("gc7"), rightHTML: mode + model + send(0) }) },
    { component: "composer", variant: "note", state: "warn", html: composerShellHTML({ noteHTML: composerNoteHTML({ text: "The weekly limit is used up", tone: "warn" }), fieldHTML: field("gc4"), rightHTML: mode + model + send(0) }) },
    { component: "composer", variant: "note", state: "quiet", html: composerShellHTML({ noteHTML: composerNoteHTML({ text: "The weekly limit is almost used up", tone: "quiet" }), fieldHTML: field("gc5"), rightHTML: mode + model + send(0) }) },
    { component: "composer", variant: "note", state: "plain", html: composerShellHTML({ noteHTML: composerNoteHTML({ text: "An agent in your own window is already working" }), fieldHTML: field("gc6"), rightHTML: mode + model + send(0) }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...promptCases(), ...commentCases(), ...replyCases(), ...composerCases()]);

/* ───── Мікровзаємодії (спека компонентів, 5.2–5.3) ───── */

/**
 * Мікровзаємодії партії 1 — по рядку таблиці 5.3 спеки. З цих записів вітрина малює картки розділу Motion, і їх же
 * проходить живий `tests/live/ds-motion.test.mjs`. `enter` / `exit` — крок тривалості (`--ds-d-N`) і крива токена
 * (`out`, `inOut`, `in`); `keyboard`: `jump` (М3), `same` (одиночна дія), `none`; `interrupt`: `retarget` (М4), `replace`,
 * `none`; `reduced` — що лишається під «менше руху»: `fade`, `jump`, `none` (нічого не рухається).
 */
export const MOTION = Object.freeze([
  { id: "button-hover", component: "button", name: "Hover", trigger: "Pointer over a button or a chip",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The background changes at once: a fading hover trails the pointer by one control (M1)." },
  { id: "button-press", component: "button", name: "Press", trigger: ":active from the pointer, Space or Enter",
    animates: ["transform"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "none",
    note: "Shrinks by 2% while held; a release turns it back from where it is." },
  { id: "field-focus", component: "field", name: "Focus ring", trigger: "Focus",
    animates: [], enter: null, exit: null, keyboard: "same", interrupt: "none", reduced: "none",
    note: "The ring appears at once (M2)." },
  { id: "segment-select", component: "segment", name: "Select", trigger: "Click; ← → Home End",
    animates: ["transform", "width"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "jump", interrupt: "retarget", reduced: "jump",
    note: "The thumb slides from where it is. Width is the named exception (M5): the thumb is absolute and rounded, so scaling would bend its radius, and it pushes nothing. Keys jump (M3)." },
  { id: "menu-open", component: "menu", name: "Open and close", trigger: "Click; Enter, Space, ↓ ↑ on the button; Esc",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Drops 4px into place; closing only fades, a step faster (M6)." },
  { id: "menu-highlight", component: "menu", name: "Item highlight", trigger: "Pointer; ↑ ↓ Home End, first letter",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "Focus and background move to the item at once (M1, M3)." },
  { id: "tooltip-show", component: "tooltip", name: "Show and hide", trigger: "Hover or keyboard focus: 500 ms, warm group 300 ms",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Only fades, on the shortest step both ways. The wait is for the resting pointer only (M8)." },
  { id: "toast", component: "toast", name: "Appear and leave", trigger: "showToast; after 4 s, the action, Dismiss",
    animates: ["opacity", "transform"], enter: { d: 3, ease: "out" }, exit: { d: 2, ease: "in" }, keyboard: "same", interrupt: "replace", reduced: "fade",
    note: "Rises 8px into place and leaves by fading. A new toast replaces the old one." },
  { id: "dialog", component: "dialog", name: "Open and close", trigger: "openDialog; Esc or an action",
    animates: ["opacity", "transform"], enter: { d: 3, ease: "out" }, exit: { d: 2, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Grows from 98% and shrinks back on close; the backdrop only fades." },
  { id: "palette-highlight", component: "palette", name: "Row highlight", trigger: "Pointer; ↑ ↓",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The selected row's background changes at once (M1, M3)." },
  /* Партія 2a — рядки таблиці 5.4. `loop` — скільки кроків `enter` триває один подих циклічної анімації; `scroll` —
     прокрутка, яку веде твін на годиннику (не перехід CSS). */
  { id: "row-select", component: "row", name: "Hover and select", trigger: "Pointer; click, Shift- or ⌘-click",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "Background and the selection mark change at once (M1). The open page also gets weight, not only colour (M11)." },
  { id: "row-expand", component: "row", name: "Expand", trigger: "Chevron; → ← on the row",
    animates: ["transform"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "jump", interrupt: "retarget", reduced: "jump",
    note: "Only the chevron turns 90°. Children appear at once: trees get long, and height never animates (M5). Keys jump (M3)." },
  { id: "row-drag", component: "row", name: "Drag", trigger: "Press and move more than 4 px (the gesture lives in app.js)",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "jump", interrupt: "none", reduced: "fade",
    note: "The ghost follows the pointer 1:1; the insertion line and the inside highlight jump with it. Only the line's appearance and the ghost's fade on drop animate." },
  { id: "row-drag-cancel", component: "row", name: "Cancel a drag", trigger: "Esc, blur, pointercancel",
    animates: ["opacity"], enter: null, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "none", reduced: "fade",
    note: "The ghost fades and the line goes; nothing is changed or saved (M9)." },
  { id: "tabs-switch", component: "tabs", name: "Hover and switch", trigger: "Pointer; click",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "Background, close button and marker change at once; the label keeps its weight, so nothing shifts (M1, M7)." },
  { id: "tabs-new", component: "tabs", name: "New tab", trigger: "+, opening a task",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The new tab fades in; + and everything to its right slide over by FLIP." },
  { id: "tabs-close", component: "tabs", name: "Close", trigger: "Close button, middle click",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The tab fades first (exit), then its neighbours slide in by FLIP (enter)." },
  { id: "tabs-working", component: "tabs", name: "Agent working", trigger: "Task state",
    animates: ["opacity"], enter: { d: 4, ease: "inOut" }, loop: 5, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The dot breathes 1 → 0.45 and back. Reduced motion stops it; the state icon stays (M11)." },
  { id: "tabs-scroll", component: "tabs", name: "Scroll to the active tab", trigger: "Choosing a tab cut off by the edge",
    animates: ["scroll"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "jump", interrupt: "replace", reduced: "jump",
    note: "A tween on the clock; the wheel, a touch or a press stops it. From the keyboard — at once." },
  { id: "panel-open", component: "panel", name: "Open and close", trigger: "Island and panel buttons",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The grid track appears and goes at once: the preview iframe sits next to it (M5). Only the content fades and shifts 8px." },
  { id: "panel-grip", component: "panel", name: "Width handle", trigger: "Pointer resting on the edge for 60 ms; press",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "jump", interrupt: "retarget", reduced: "fade",
    note: "Appears after a 60 ms rest on the edge (M8). Dragging, Esc and double-click live in panel-resize.js; ← → step at once." },
  /* Партія 2b — решта рядків таблиці 5.4. Марку агента рухає `agent-mark.js` (власний годинник, rAF): острівець лише каже
     їй стан, тож своєї картки марка не має, а «Pause» і покадровий перегляд її не тримають. */
  { id: "island-status", component: "island", name: "Agent state", trigger: "Agent state: Agent → Working → Checking → Done",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "none", interrupt: "retarget", reduced: "fade",
    note: "The old word drops 6px and fades; the new one comes from above. Every word of the language shares one grid cell, so the capsule keeps its width (M7). The mark beside it runs on its own clock." },
  { id: "island-chips", component: "island", name: "Changed pages", trigger: "The agent is done",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "none", interrupt: "replace", reduced: "fade",
    note: "Each chip rises 4px in turn, 24 ms apart; leaving done, they fade out together." },
  { id: "number-scrub", component: "number", name: "Scrub", trigger: "Press the axis letter and move more than 4 px",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The value follows the pointer 1:1: a step per 3px, Shift ×10. Esc and pointercancel put the old value back and write nothing (M9). ↑ ↓ step at once." },
  { id: "number-changed", component: "number", name: "Changed, token", trigger: "A value changes",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The changed mark and the token badge switch at once." },
  { id: "comment-new", component: "comment", name: "New", trigger: "A new comment is seen (here: click it)",
    animates: ["opacity"], enter: null, exit: { d: 4, ease: "out" }, keyboard: "none", interrupt: "retarget", reduced: "fade",
    note: "The accent layer and the ink of the number fade to the plain card once the new mark goes: the only slow fade, because it tells you something." },
  { id: "comment-resolve", component: "comment", name: "Resolve and reopen", trigger: "Resolve or Reopen on the card",
    animates: ["transform", "opacity"], enter: { d: 3, ease: "out" }, exit: null, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The card travels to its group by FLIP. With reduced motion it jumps and fades in over 100 ms." },
  { id: "comment-reply", component: "comment", name: "New reply", trigger: "A reply is added",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "none", interrupt: "none", reduced: "fade",
    note: "The reply rises 4px into place." },
  { id: "reply-open", component: "reply", name: "Open and close", trigger: "Focus the field; Esc, Cancel or focus leaving an empty one",
    animates: ["min-height", "grid-template-rows"], enter: { d: 2, ease: "out" }, exit: { d: 2, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "jump",
    note: "The field opens to three lines and the button row unfolds; closing folds both back. Height is the named exception (M5): one field, it pushes only the card's own content. Growing with the text is at once; a draft keeps the field open." },
].map(Object.freeze));

const M_MENU = [{ label: "Rename", kbd: "F2" }, { label: "Duplicate" }, { label: "Move to…" }, { type: "sep" }, { label: "Delete", danger: true }];
const menuStage = (id) => buttonHTML({ label: "Page actions", icon: "dots", kind: "line", attrs: `id="m-${id}-btn"` })
  + menuHTML({ id: `m-${id}-menu`, label: "Page actions", items: M_MENU });

/** Живий екземпляр кожної картки; картку й екземпляр знаходять за `id="m-<id>"` (так і живий тест). */
const STAGES = {
  "button-hover": () => buttonHTML({ label: "Hover me" }) + chipHTML({ label: "Budgets", icon: "page" }),
  "button-press": () => buttonHTML({ label: "Press me", kind: "primary" }),
  "field-focus": () => fieldHTML({ label: "Search pages", placeholder: "Search pages…", icon: "search" }),
  "segment-select": () => segmentHTML({ label: "Mode", items: MODES, value: "layout" }),
  "menu-open": () => menuStage("menu-open"),
  "menu-highlight": () => menuStage("menu-highlight"),
  "tooltip-show": () => buttonHTML({ label: "Inspect", icon: "inspect", iconOnly: true, kind: "ghost", kbd: "I" }),
  toast: () => buttonHTML({ label: "Show toast", kind: "line" }) + toastHostHTML(),
  dialog: () => buttonHTML({ label: "Open dialog", kind: "line" })
    + dialogHTML({ id: "m-dialog-dlg", title: "Rename page", closeLabel: "Close", bodyHTML: "<p>The page keeps its iterations and comments.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Rename", kind: "primary", value: "rename" }] }),
  "palette-highlight": () => paletteHTML({ id: "m-pal", label: "Commands", placeholder: "Type a command…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }),
  "row-select": () => treeHTML({ label: "Pages", rowsHTML: rowHTML({ name: "Overview", selected: true, tabbable: true })
    + rowHTML({ name: "Budgets" }) + rowHTML({ name: "Taxes", multi: true }) }),
  "row-expand": () => treeHTML({ label: "Pages", rowsHTML: rowHTML({ name: "Reports", icon: "folder", chevron: "closed", chevronLabel: "Expand", tabbable: true }) }),
  "row-drag": () => dragStage(),
  "row-drag-cancel": () => dragStage(),
  "tabs-switch": () => strip(M_TABS.slice(0, 3)),
  "tabs-new": () => strip(M_TABS.slice(0, 2)),
  "tabs-close": () => strip(M_TABS.slice(0, 3)),
  "tabs-working": () => strip([{ ...TABS[1], active: true }]),
  "tabs-scroll": () => strip(M_TABS),
  "panel-open": () => buttonHTML({ label: "Toggle panel", kind: "line" }) + `<div class="g-split">${panelHTML({ title: "Comments",
    closeLabel: "Close panel", bodyHTML: '<p class="g-note">Two comments on this page.</p>' })}</div>`,
  "panel-grip": () => `<div class="g-split">${panelHTML({ title: "Pages", side: "left", bodyHTML: '<p class="g-note">Rest the pointer on the edge.</p>' })}`
    + `${gripHTML({ label: "Panel width", now: 200, min: 160, max: 320 })}</div>`,
  "island-status": () => islandHTML({ agent: islandAgent("idle", "m-island-status"), toolsHTML: islandTools() }),
  "island-chips": () => islandHTML({ agent: islandAgent("working", "m-island-chips"), toolsHTML: islandTools() }),
  "number-scrub": () => numFieldHTML(NUM) + numFieldHTML({ axis: "H", value: "48", unit: "px", label: "Height", min: 0 }),
  "number-changed": () => numFieldHTML(NUM) + tokenFieldHTML({ swatch: "var(--ds-accent)", name: "--ds-accent" }),
  "comment-new": () => commentHTML({ ...CMT, id: "mn", isNew: true, newLabel: "New" }),
  "comment-resolve": () => `<div class="g-cmts">${resolveListHTML(M_CMTS)}</div>`,
  "comment-reply": () => commentHTML({ ...CMT, id: "mr", repliesHTML: replyHTML(M_REPLIES[0]),
    actionsHTML: buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs", attrs: 'data-g-act="reply"' }) }),
  "reply-open": () => `<div class="g-replies">${replyFieldHTML({ ...RF, id: "team" })}${replyFieldHTML({ ...RF_AGENT, id: "agent" })}</div>`,
};

/** Коментарі живого екземпляра «вирішити»: дві відкриті, одна вирішена; групи — заголовком. */
const M_CMTS = [
  { id: "mc1", n: 1, author: "Anna", time: "12:04", text: "Make the header sticky.", resolved: false },
  { id: "mc2", n: 2, author: "Max", time: "12:10", text: "The logo is blurry on retina.", resolved: false },
  { id: "mc3", n: 3, author: "Anna", time: "11:52", text: "Use the new copy in the hero.", resolved: true },
];
function resolveListHTML(list) {
  const card = (c) => commentHTML({ ...c, resolvedLabel: "Resolved",
    actionsHTML: buttonHTML({ label: c.resolved ? "Reopen" : "Resolve", icon: c.resolved ? "refresh" : "check", kind: "ghost", size: "xs",
      attrs: `data-g-act="toggle" data-g-id="${c.id}"` }) });
  return `<h4 class="g-group">Open</h4>${list.filter((c) => !c.resolved).map(card).join("")}`
    + `<h4 class="g-group">Resolved</h4>${list.filter((c) => c.resolved).map(card).join("")}`;
}
const M_REPLIES = [
  { id: "mr1", author: "Max", time: "12:20", text: "Only on desktop?" },
  { id: "mr2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px." },
  { id: "mr3", author: "Anna", time: "12:40", text: "Thanks, looks right." },
];

/** Вкладки живих екземплярів: короткі назви, кожна — свій простір; перша активна. */
const M_TABS = ["Budgets", "Taxes", "Landing", "Onboarding", "Payments", "Reports", "Pricing", "Support"]
  .map((name, i) => ({ id: `m${i}`, name, space: `space-${(i % 6) + 1}`, active: i === 0, closeLabel: `Close ${name}` }));
/** Дерево для перетягування: `data-name` — щоб тест читав порядок, `data-kind` — тека приймає «всередину». */
function dragStage() {
  const rows = ["Overview", "Budgets", "Taxes", "Reports"].map((name, i) => rowHTML({ name, icon: i === 3 ? "folder" : "page",
    attrs: `data-name="${name}"${i === 3 ? ' data-kind="folder"' : ""}` })).join("");
  return treeHTML({ label: "Pages", rowsHTML: rows + rowLineHTML() }) + ghostGone(rowGhostHTML({ name: "Budgets" }));
}

const CURVE = { out: "ease-out", inOut: "ease-in-out", in: "ease-in" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** Час фази картки; `loop` — один подих циклічної анімації триває стільки кроків. */
const timing = (t, loop = 1) => (t ? `${loop > 1 ? `${loop} × ` : ""}--ds-d-${t.d} · ${DURATIONS[t.d] * loop} ms · ${CURVE[t.ease]}` : "—");
const WORDS = {
  keyboard: { jump: "Jumps, no animation (M3)", same: "Same as the pointer", none: "—" },
  interrupt: { retarget: "Turns from where it is (M4)", replace: "The new one replaces the old", none: "—" },
  reduced: { fade: "Fades only", jump: "Jumps", none: "Nothing moves" },
};

/** Розділ Motion: картка на кожен запис `MOTION` — живий екземпляр, «Replay», тригер, що рухається, час, клавіші. */
export function motionHTML() {
  return `<section id="motion"><h2>Motion</h2><p class="g-note">Every micro-interaction in the components (spec, section 5). `
    + "Replay runs it on the instance in the card. Pause in the bar stops every animation on the page; the time slider then scrubs them frame by frame.</p>"
    + `<div class="g-cards">${MOTION.map((m) => `<article class="g-card" data-motion="${m.id}"><div class="g-card__head"><h3>${cap(m.component)} · ${m.name}</h3>`
      + buttonHTML({ label: "Replay", icon: "refresh", kind: "ghost", size: "sm", attrs: `data-replay="${m.id}"` }) + "</div>"
      + `<div class="g-stage" id="m-${m.id}">${STAGES[m.id]()}</div><dl class="g-dl">`
      + [["Trigger", m.trigger], ["Moves", m.animates.join(", ") || "Nothing: changes at once"], ["Enter", timing(m.enter, m.loop)], ["Exit", timing(m.exit)],
        ["Keys", WORDS.keyboard[m.keyboard]], ["Interrupted", WORDS.interrupt[m.interrupt]], ["Reduced motion", WORDS.reduced[m.reduced]]]
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")
      + `</dl><p class="g-note">${m.note}</p></article>`).join("")}</div></section>`;
}

/* ───── Токени ───── */
const COLORS = {
  Surfaces: ["bg-base", "bg-panel", "bg-raised", "bg-overlay", "bg-sunken"],
  Text: ["fg-1", "fg-2", "fg-3", "fg-4"],
  "Lines & states": ["line-1", "line-2", "hover", "press", "selected", "focus"],
  Accent: ["accent", "accent-hover", "on-accent", "accent-text", "marker"],
  Fixed: ["ok", "warn", "danger", "pin", "pick"],
  Stage: ["stage", "stage-dot", "stage-fg-1", "stage-fg-2", "stage-raised", "stage-line"],
};
const TEXT_ON_PANEL = ["fg-1", "fg-2", "fg-3", "fg-4", "accent-text"];

function tokensHTML() {
  const swatches = Object.entries(COLORS).map(([group, names]) => `<h3>${group}</h3><div class="g-swatches">${names.map((n) =>
    `<div class="g-sw"><span class="g-chip" style="background:var(--ds-${n})" data-token="${n}"></span><code>--ds-${n}</code>`
    + `${TEXT_ON_PANEL.includes(n) ? `<span class="g-ratio" data-ratio="${n}"></span>` : ""}</div>`).join("")}</div>`).join("");
  const type = [1, 2, 3, 4, 5].map((i) => `<p style="font-size:var(--ds-fs-${i});line-height:var(--ds-lh-${i});letter-spacing:var(--ds-tr-${i});margin:0">`
    + `<code>fs-${i}</code> Sphinx of black quartz, judge my vow 0123</p>`).join("");
  const boxes = (prefix, names, style) => names.map((n) => `<div class="g-box"><span style="${style(`var(--ds-${prefix}${n})`)}"></span><code>${prefix}${n}</code></div>`).join("");
  return `<section id="tokens"><h2>Tokens</h2>${swatches}<h3>Type</h3>${type}`
    + `<h3>Radius</h3><div class="g-row">${boxes("r-", ["1", "2", "3", "full"], (v) => `display:block;width:48px;height:32px;border-radius:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Spacing</h3><div class="g-row">${boxes("g-", ["1", "2", "3", "4", "5", "6", "7", "8"], (v) => `display:block;width:${v};height:16px;background:var(--ds-accent)`)}</div>`
    + `<h3>Heights</h3><div class="g-row">${boxes("h-", ["1", "2", "3", "4", "tabs", "head"], (v) => `display:block;width:48px;height:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Elevation</h3><div class="g-row">${boxes("e-", ["1", "2", "3"], (v) => `display:block;width:96px;height:56px;border-radius:var(--ds-r-3);background:var(--ds-bg-raised);box-shadow:${v}`)}</div>`
    + `<h3>Motion</h3><div class="g-motion">${["out", "in-out", "in"].map((c) => `<div class="g-track"><span class="g-dot" style="transition:transform var(--ds-d-4) var(--ds-ease-${c})"></span><code>ease-${c}</code></div>`).join("")}`
    + `${buttonHTML({ label: "Play", kind: "line", attrs: 'id="g-play"' })}</div></section>`;
}

function componentsHTML() {
  const groups = [...new Set(CASES.map((c) => c.component))];
  return groups.map((g) => {
    const rows = [...new Set(CASES.filter((c) => c.component === g).map((c) => c.variant))];
    return `<section id="c-${g}"><h2>${g}</h2><table class="g-grid"><tbody>${rows.map((v) => `<tr><th>${v}</th>${CASES
      .map((c, i) => [c, i]).filter(([c]) => c.component === g && c.variant === v)
      .map(([c, i]) => `<td><div class="g-cell" data-case="${i}">${c.html}</div><small>${c.state}</small></td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
  }).join("");
}

/** Живий розділ: меню, тултіпи, тости, діалог і палітра з настоящим фокусом і клавіатурою. */
function liveHTML() {
  return `<section id="live"><h2>Live</h2><p class="g-note">Real focus, keyboard and timing. Hover any icon button for a tooltip; ⌘K opens the palette.</p>`
    + `<div class="g-row">`
    + buttonHTML({ label: "Page actions", icon: "dots", kind: "line", attrs: 'id="g-menu-btn"' })
    + menuHTML({ id: "g-menu", label: "Page actions", items: MENU_ITEMS })
    + buttonHTML({ label: "Show toast", kind: "line", attrs: 'id="g-toast-btn"' })
    + buttonHTML({ label: "Toast with action", kind: "line", attrs: 'id="g-toast-act"' })
    + buttonHTML({ label: "Delete page…", kind: "danger", attrs: 'id="g-dialog-btn"' })
    + buttonHTML({ label: "Command palette", icon: "search", kind: "line", kbd: "⌘K", attrs: 'id="g-pal-btn"' })
    + buttonHTML({ label: "Inspect", icon: "inspect", iconOnly: true, kind: "ghost", kbd: "I", attrs: 'id="g-tip-btn"' })
    + `<span class="g-trunc" id="g-trunc" data-tip-overflow>Quarterly budget review — final numbers for the board</span>`
    + `</div><p class="g-out" id="g-out" aria-live="polite"></p>`
    + dialogHTML({ id: "g-dialog", title: "Delete page?", closeLabel: "Close",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] })
    + dialogHTML({ id: "g-pal-dialog", label: "Command palette", width: 560,
      bodyHTML: paletteHTML({ id: "g-pal", label: "Commands", placeholder: "Type a command or search…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }) })
    + toastHostHTML({ attrs: 'id="g-toasts"' })
    + "</section>";
}

function toolbarHTML() {
  return `<header class="g-bar"><strong>Deai DS</strong>`
    + segmentHTML({ label: "Space", items: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `space-${n}`, label: String(n) })), value: "space-1", size: "sm", attrs: 'id="g-space"' })
    + segmentHTML({ label: "Scene", items: [{ value: "light", label: "Light scene" }, { value: "dark", label: "Dark scene" }], value: "light", size: "sm", attrs: 'id="g-scene"' })
    + `<label class="g-range">Contrast <input type="range" id="g-contrast" min="0" max="1" step="0.1" value="0.5"></label>`
    + segmentHTML({ label: "Motion", items: [{ value: "normal", label: "Normal" }, { value: "slow", label: "Slow ×4" }, { value: "still", label: "No movement" }], value: "normal", size: "sm", attrs: 'id="g-motion"' })
    + buttonHTML({ label: "Pause", kind: "line", size: "sm", pressed: false, attrs: 'id="g-pause"' })
    + `<label class="g-range">Time <input type="range" id="g-time" min="0" max="320" step="16" value="0" disabled></label>`
    + `<output class="g-time" id="g-time-out" for="g-time">0 ms · frame 0</output>`
    + `</header>`;
}

/** Контраст двох кольорів CSS через піксель полотна (браузер сам переводить oklch у sRGB). */
function ratio(doc, fg, bg) {
  const c = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [lum(rgb(fg)), lum(rgb(bg))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Оживити оверлеї вітрини. Що сталося — пише в `#g-out` (його читає живий тест). */
function attachLive(doc, env) {
  const out = doc.getElementById("g-out");
  const say = (text) => { out.textContent = text; };
  attachMenu(doc.getElementById("g-menu-btn"), doc.getElementById("g-menu"), {
    onSelect: ({ value, checked }) => say(`Menu: ${value}${checked == null ? "" : ` ${checked}`}`),
  });
  const host = doc.getElementById("g-toasts");
  doc.getElementById("g-toast-btn").addEventListener("click", () => showToast(host, { text: "Page published", closeLabel: "Dismiss" }, env));
  doc.getElementById("g-toast-act").addEventListener("click", () => showToast(host,
    { text: "Page deleted", action: "Undo", closeLabel: "Dismiss", onAction: () => say("Toast: undo") }, env));
  const dialog = doc.getElementById("g-dialog");
  doc.getElementById("g-dialog-btn").addEventListener("click", async () => say(`Dialog: ${await openDialog(dialog)}`));
  const palDialog = doc.getElementById("g-pal-dialog");
  const pal = attachPalette(palDialog.querySelector(".ds-pal"),
    { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY, onRun: (id) => palDialog.close(id) });
  const openPal = async () => {
    if (palDialog.open) return;
    palDialog.querySelector(".ds-pal__input").value = "";
    pal.refresh();
    const id = await openDialog(palDialog);
    if (id) say(`Palette: ${id}`);
  };
  doc.getElementById("g-pal-btn").addEventListener("click", openPal);
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); }
  });
  for (const p of doc.querySelectorAll(".g-main [data-case] .ds-pal")) {
    attachPalette(p, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY });
  }
  mountTooltips(doc, env);
}

/* ───── Демо партії 2a: вибір і розгортання рядків, перетягування, вкладки, панель ───── */

/** Вибір у дереві: клік — відкрита сторінка, Shift / ⌘ — додати до вибраних. Усе миттєво (М1). */
function selectDemo(tree) {
  tree.addEventListener("click", (e) => {
    const row = e.target.closest(".ds-row");
    if (!row) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      if (row.hasAttribute("aria-current")) return;
      const on = row.getAttribute("aria-selected") !== "true";
      row.setAttribute("aria-selected", String(on));
      row.classList.toggle("ds-row--multi", on);
      return;
    }
    for (const r of tree.querySelectorAll(".ds-row")) {
      const me = r === row;
      r.setAttribute("aria-selected", String(me));
      r.classList.remove("ds-row--multi");
      if (me) r.setAttribute("aria-current", "page"); else r.removeAttribute("aria-current");
      r.tabIndex = me ? 0 : -1;
    }
  });
}

/** Розгортання: шеврон — поворот переходом, → ← на рядку — стрибком (М3); дитина зʼявляється й зникає одразу. */
function expandDemo(tree) {
  const toggle = (row, how) => {
    const open = row.getAttribute("aria-expanded") !== "true";
    setExpanded(row, open, { how, label: open ? "Collapse" : "Expand" });
    if (open) row.insertAdjacentHTML("afterend", rowHTML({ name: "Q1 report", depth: 1 }));
    else row.nextElementSibling?.remove();
  };
  tree.addEventListener("click", (e) => { const c = e.target.closest(".ds-row__chev"); if (c) toggle(c.closest(".ds-row"), "pointer"); });
  tree.addEventListener("keydown", (e) => {
    const row = e.target.closest?.(".ds-row[aria-expanded]");
    const open = row?.getAttribute("aria-expanded") === "true";
    if (row && ((e.key === "ArrowRight" && !open) || (e.key === "ArrowLeft" && open))) { e.preventDefault(); toggle(row, "key"); }
  });
  return { toggle };
}

/**
 * Перетягування рядка — демо для карток (у застосунку жест живе в `app.js`): поріг 4 px (М9), привид іде за вказівником
 * 1:1, лінія вставки й «всередину» перескакують за ним; кидок — привид гасне; Esc, `pointercancel` і `blur` скасовують і
 * нічого не змінюють. `play` — той самий жест сценарієм для «Replay».
 */
function dragDemo(stage) {
  const tree = stage.querySelector(".ds-tree");
  const line = tree.querySelector(".ds-row-line");
  const ghost = stage.querySelector(".ds-row-ghost");
  const doc = stage.ownerDocument;
  const rows = () => [...tree.querySelectorAll(".ds-row")];
  const initial = rows();
  let press = null, drag = null;
  const move = (x, y) => {
    if (!drag) {
      if (Math.hypot(x - press.x, y - press.y) <= 4) return;
      drag = { row: press.row, target: null };
      ghost.querySelector(".ds-row-ghost__name").textContent = press.row.querySelector(".ds-row__name").textContent;
      ghost.classList.remove("ds-row-ghost--gone");   // зʼявляється одразу: перехід стоїть лише на згасанні
    }
    ghost.style.transform = `translate(${x + 12}px,${y + 8}px)`;
    for (const r of rows()) r.removeAttribute("data-drop");
    drag.target = null;
    const r = rows().find((el) => { const b = el.getBoundingClientRect(); return y >= b.top && y < b.bottom; });
    if (!r || r === drag.row) { line.classList.remove("ds-row-line--on"); return; }
    const b = r.getBoundingClientRect();
    const k = (y - b.top) / b.height;
    if (r.dataset.kind === "folder" && k > 0.25 && k < 0.75) {
      r.setAttribute("data-drop", "inside");
      line.classList.remove("ds-row-line--on");
      drag.target = { row: r, where: "inside" };
      return;
    }
    const after = k >= 0.5;
    line.style.top = `${r.offsetTop + (after ? r.offsetHeight : 0) - 1}px`;
    line.classList.add("ds-row-line--on");
    drag.target = { row: r, where: after ? "after" : "before" };
  };
  const end = (drop) => {
    press = null;
    if (!drag) return;
    const { row, target } = drag;
    drag = null;
    ghost.classList.add("ds-row-ghost--gone");
    line.classList.remove("ds-row-line--on");
    for (const r of rows()) r.removeAttribute("data-drop");
    if (!drop || !target) return;
    if (target.where === "inside") { row.style.setProperty("--_d", "1"); target.row.after(row); return; }
    row.style.setProperty("--_d", "0");
    target.row.insertAdjacentElement(target.where === "after" ? "afterend" : "beforebegin", row);
  };
  tree.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(".ds-row");
    if (!row || e.button !== 0) return;
    press = { row, x: e.clientX, y: e.clientY };
    tree.setPointerCapture(e.pointerId);
  });
  tree.addEventListener("pointermove", (e) => { if (press) move(e.clientX, e.clientY); });
  tree.addEventListener("pointerup", () => end(true));
  tree.addEventListener("pointercancel", () => end(false));
  tree.addEventListener("lostpointercapture", () => end(false));
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape" && drag) { e.preventDefault(); end(false); } });
  doc.defaultView.addEventListener("blur", () => end(false));
  return {
    /* Щоразу з початкового порядку: Budgets — під Taxes (повз «всередину» теки Reports). */
    async play(wait, { cancel = false } = {}) {
      for (const r of initial) { r.style.removeProperty("--_d"); line.before(r); }
      const r = rows();
      const at = (el, k) => { const b = el.getBoundingClientRect(); return [b.left + 40, b.top + b.height * k]; };
      const [x, y] = at(r[1], 0.5);
      press = { row: r[1], x, y };
      for (const [el, k] of [[r[1], 0.7], [r[3], 0.5], [r[2], 0.3], [r[2], 0.8]]) { move(...at(el, k)); await wait(260); }
      end(!cancel);
    },
  };
}

/** Вкладки живого екземпляра з власною моделлю: вибір, закриття, «+». */
function tabsDemo(root, env, tabs) {
  let model = tabs.map((t) => ({ ...t }));
  let n = 0;
  const ctl = attachTabs(root, {
    onSelect: (id, how) => { model = model.map((t) => ({ ...t, active: t.id === id })); ctl.render(model, { how }); },
    onClose: (id) => { model = model.filter((t) => t.id !== id); ctl.render(model); },
    onAdd: () => {
      n += 1;
      model = [...model.map((t) => ({ ...t, active: false })),
        { id: `new${n}`, name: `Untitled ${n}`, space: "space-1", active: true, closeLabel: `Close Untitled ${n}` }];
      ctl.render(model);
    },
  }, env);
  return {
    get model() { return model; },
    select: (id) => { model = model.map((t) => ({ ...t, active: t.id === id })); ctl.render(model); },
    close: (id) => ctl.close(id),
    add: () => root.querySelector('[data-flip="add"]').click(),
    reset: () => { model = tabs.map((t) => ({ ...t })); ctl.render(model); },
  };
}

/** Живі екземпляри й «Replay» карток партії 2a. */
function motion2a(doc, env, { stage, wait, flash }) {
  selectDemo(stage("row-select").querySelector(".ds-tree"));
  const expand = expandDemo(stage("row-expand").querySelector(".ds-tree"));
  const drags = Object.fromEntries(["row-drag", "row-drag-cancel"].map((id) => [id, dragDemo(stage(id))]));
  const tabs = Object.fromEntries(["tabs-switch", "tabs-new", "tabs-close", "tabs-working", "tabs-scroll"].map((id) =>
    [id, tabsDemo(stage(id).querySelector(".ds-tabs"), env, id === "tabs-working" ? [{ ...TABS[1], active: true }]
      : M_TABS.slice(0, { "tabs-switch": 3, "tabs-new": 2, "tabs-close": 3, "tabs-scroll": 8 }[id]))]));
  const panel = stage("panel-open").querySelector(".ds-panel");
  stage("panel-open").querySelector(":scope > .ds-btn").addEventListener("click", () => setPanelOpen(panel, panel.hidden));
  panel.querySelector('[data-ds-panel="close"]').addEventListener("click", () => setPanelOpen(panel, false));
  return {
    "row-select": async () => { for (const r of stage("row-select").querySelectorAll(".ds-row")) await flash(r, "hover", 300); },
    "row-expand": async () => { const r = stage("row-expand").querySelector(".ds-row"); expand.toggle(r, "pointer"); await wait(800); expand.toggle(r, "pointer"); },
    "row-drag": () => drags["row-drag"].play(wait),
    "row-drag-cancel": () => drags["row-drag-cancel"].play(wait, { cancel: true }),
    "tabs-switch": () => {
      const t = tabs["tabs-switch"];
      const i = t.model.findIndex((x) => x.active);
      t.select(t.model[(i + 1) % t.model.length].id);
    },
    "tabs-new": () => (tabs["tabs-new"].model.length >= 4 ? tabs["tabs-new"].reset() : tabs["tabs-new"].add()),
    "tabs-close": () => {
      const t = tabs["tabs-close"];
      if (t.model.length <= 1) { t.reset(); return; }
      t.close(t.model[t.model.length > 2 ? 1 : 0].id);
    },
    "tabs-working": () => tabs["tabs-working"].reset(),
    "tabs-scroll": async () => {
      const t = tabs["tabs-scroll"];
      t.select(t.model[t.model.length - 1].id);
      await wait(900);
      t.select(t.model[0].id);
    },
    "panel-open": async () => { setPanelOpen(panel, panel.hidden); await wait(900); setPanelOpen(panel, panel.hidden); },
    "panel-grip": () => flash(stage("panel-grip").querySelector(".ds-grip"), "hover", 900),
  };
}

/** Скраб сценарієм для «Replay»: натиск на літеру осі, рух праворуч і назад, відпускання — ті самі події, що від миші.
    Власний `pointerId`: справжня миша (id 1) не вплітається в жест, а захоплення такого вказівника браузер не дає. */
async function scrubPlay(field, wait) {
  const axis = field.querySelector(".ds-num__axis");
  const input = field.querySelector(".ds-num__input");
  input.value = input.defaultValue;
  const b = axis.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const fire = (type, dx) => axis.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 99, isPrimary: true, button: 0, clientX: x + dx, clientY: y }));
  fire("pointerdown", 0);
  for (const dx of [6, 12, 18, 24, 30, 24, 18]) { fire("pointermove", dx); await wait(90); }
  fire("pointerup", 18);
}

/** Живі екземпляри й «Replay» карток партії 2b. */
function motion2b(doc, env, { stage, wait }) {
  const isl = (id) => stage(id).querySelector(".ds-island");
  /* Що записано, а що скасовано — у `data-g-log` екземпляра (його читає живий тест: М9 — «нічого не пише»). */
  const scrubStage = stage("number-scrub");
  const log = (what) => (_, v) => { scrubStage.dataset.gLog = `${what}:${v}`; };
  attachScrub(scrubStage, { onCommit: log("commit"), onCancel: log("cancel") });
  const changed = stage("number-changed");
  const cmtNew = stage("comment-new");
  cmtNew.addEventListener("click", (e) => { const c = e.target.closest(".ds-cmt"); if (c) markCommentSeen(c); });
  let cmts = M_CMTS.map((c) => ({ ...c }));
  const list = stage("comment-resolve").querySelector(".g-cmts");
  const toggle = (id) => {
    cmts = cmts.map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c));
    flipKeyed(list, "data-flip", () => { list.innerHTML = resolveListHTML(cmts); }, env, { step: 3, ease: "out", fadeMoved: true });
  };
  list.addEventListener("click", (e) => { const b = e.target.closest('[data-g-act="toggle"]'); if (b) toggle(b.dataset.gId); });
  /* Відповіді по колу: третя — і картка знову з однією. */
  const replyStage = stage("comment-reply");
  let replies = 1;
  const reply = () => {
    if (replies >= M_REPLIES.length) { replyStage.innerHTML = STAGES["comment-reply"](); replies = 1; return; }
    appendReply(replyStage.querySelector(".ds-cmt"), replyHTML(M_REPLIES[replies]), env);
    replies += 1;
  };
  replyStage.addEventListener("click", (e) => { if (e.target.closest('[data-g-act="reply"]')) reply(); });
  return {
    /* Початок сесії: марка вітається (`intro`), далі — стани; слово міняється поруч. */
    "island-status": async () => {
      const set = (state, more) => setIslandAgent(isl("island-status"), islandAgent(state, "m-island-status", more), env);
      set("idle");
      await wait(300);
      set("working", { intro: true });
      await wait(1200);
      for (const state of ["working", "checking", "done"]) { set(state); await wait(900); }
    },
    "island-chips": async () => {
      setIslandAgent(isl("island-chips"), islandAgent("done", "m-island-chips", ISLAND_CHIPS), env);
      await wait(1400);
      setIslandAgent(isl("island-chips"), islandAgent("working", "m-island-chips"), env);
    },
    "number-scrub": () => scrubPlay(stage("number-scrub").querySelector(".ds-num"), wait),
    "number-changed": async () => {
      changed.innerHTML = numFieldHTML({ ...NUM, value: "128", changed: true, changedLabel: "Changed here" })
        + tokenFieldHTML({ swatch: "#7c6cf0", name: "#7c6cf0", badge: { text: "Not a token" } });
      await wait(1200);
      changed.innerHTML = STAGES["number-changed"]();
    },
    "comment-new": async () => {
      cmtNew.innerHTML = STAGES["comment-new"]();
      await wait(600);
      markCommentSeen(cmtNew.querySelector(".ds-cmt"));
    },
    "comment-resolve": () => toggle(cmts.find((c) => !c.resolved)?.id ?? cmts[0].id),
    "comment-reply": reply,
  };
}

/** Живий екземпляр і «Replay» поля відповіді (спека пінів 3.3). Що надіслано чи скасовано — у `data-g-log` екземпляра
    (його читає живий тест); надіслане приймається одразу — поле очищається. */
function motionPins(doc, env, { stage, wait }) {
  const s = stage("reply-open");
  const opts = {
    onSend: (id, text, field) => { s.dataset.gLog = `send:${id}:${text}`; clearReply(field); },
    onCancel: (id) => { s.dataset.gLog = `cancel:${id}`; },
  };
  attachReplyField(s.querySelector('[data-reply-for="team"]'), opts);
  attachReplyField(s.querySelector('[data-reply-for="agent"]'), { ...opts, enterSends: true });
  return {
    "reply-open": async () => {
      const ta = s.querySelector('[data-reply-for="team"] .ds-reply__ta');
      ta.focus();
      await wait(1000);
      ta.blur();
    },
  };
}

/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
function attachMotion(doc, env) {
  const stage = (id) => doc.getElementById(`m-${id}`);
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms * (env.scale ?? 1)); });
  const flash = async (el, state, ms) => { el.setAttribute("data-ds-force", state); await wait(ms); el.removeAttribute("data-ds-force"); };
  const seg = attachSegment(stage("segment-select").querySelector(".ds-seg"));
  const menus = Object.fromEntries(["menu-open", "menu-highlight"].map((id) => [id, attachMenu(stage(id).querySelector(".ds-btn"), stage(id).querySelector(".ds-menu"))]));
  const toastHost = stage("toast").querySelector(".ds-toasts");
  stage("toast").querySelector(".ds-btn").addEventListener("click", () => showToast(toastHost, { text: "Page saved", closeLabel: "Dismiss" }, env));
  const dialog = stage("dialog").querySelector("dialog");
  stage("dialog").querySelector(".ds-btn").addEventListener("click", () => openDialog(dialog));
  const pal = stage("palette-highlight").querySelector(".ds-pal");
  attachPalette(pal, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY });
  const tipBtn = stage("tooltip-show").querySelector(".ds-btn");
  const REPLAY = {
    "button-hover": () => { for (const el of stage("button-hover").children) flash(el, "hover", 600); },
    "button-press": () => flash(stage("button-press").querySelector(".ds-btn"), "active", 300),
    "field-focus": () => flash(stage("field-focus").querySelector(".ds-field"), "focus", 800),
    "segment-select": () => {
      const items = [...stage("segment-select").querySelectorAll(".ds-seg__item")];
      const i = items.findIndex((b) => b.getAttribute("aria-checked") === "true");
      seg.select(items[(i + 1) % items.length].dataset.value);
    },
    "menu-open": async () => { menus["menu-open"].open(0); await wait(900); menus["menu-open"].close(); },
    /* Фокус зі сценарію після кліку миші — не `:focus-visible`, тож підсвітку показує примус вітрини, пункт за пунктом. */
    "menu-highlight": async () => {
      const m = menus["menu-highlight"];
      m.open(0);
      for (const el of stage("menu-highlight").querySelectorAll(".ds-menu__item")) {
        el.setAttribute("data-ds-force", "hover");
        await wait(250);
        el.removeAttribute("data-ds-force");
      }
      m.close();
    },
    "tooltip-show": async () => {
      tipBtn.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      await wait(1400);
      tipBtn.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
    },
    toast: () => stage("toast").querySelector(".ds-btn").click(),
    dialog: async () => { const done = openDialog(dialog); await wait(900); dialog.close("replay"); await done; },
    "palette-highlight": async () => {
      const input = pal.querySelector(".ds-pal__input");
      for (let i = 0; i < 3; i += 1) { input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); await wait(250); }
    },
    ...motion2a(doc, env, { stage, wait, flash }),
    ...motion2b(doc, env, { stage, wait }),
    ...motionPins(doc, env, { stage, wait }),
  };
  for (const b of doc.querySelectorAll("[data-replay]")) b.addEventListener("click", () => REPLAY[b.dataset.replay]());
}

/**
 * Покадровий перегляд (спека, 5.6): «Pause» зупиняє всі анімації сторінки — і CSS-переходи, і WAAPI; повзунок ставить їм
 * `currentTime` (крок 16 мс — стрілками). Поки на паузі, нові анімації (Replay) теж стають на час повзунка.
 */
function attachFrames(doc) {
  const btn = doc.getElementById("g-pause");
  const range = doc.getElementById("g-time");
  const out = doc.getElementById("g-time-out");
  const win = doc.defaultView;
  const end = (a) => a.effect?.getComputedTiming().endTime ?? 0;
  let paused = false, raf = 0;
  const seek = () => {
    const t = Number(range.value);
    for (const a of doc.getAnimations()) { a.pause(); a.currentTime = Math.min(t, end(a)); }
    out.textContent = `${t} ms · frame ${Math.round(t / 16)}`;
  };
  const hold = () => {
    const all = doc.getAnimations();
    const longest = Math.max(320, ...all.map(end).filter(Number.isFinite));
    range.max = String(Math.ceil(longest / 16) * 16);
    if (all.some((a) => a.playState === "running")) seek();
    raf = win.requestAnimationFrame(hold);
  };
  btn.addEventListener("click", () => {
    paused = !paused;
    btn.setAttribute("aria-pressed", String(paused));
    range.disabled = !paused;
    if (paused) { range.value = "0"; seek(); hold(); return; }
    win.cancelAnimationFrame(raf);
    for (const a of doc.getAnimations()) a.play();
  });
  range.addEventListener("input", seek);
}

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`): множники руху воно читає з CSS
    (М12), тож панель вітрини міняє лише CSS. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}${motionHTML()}${liveHTML()}</main>`;
  mountMarks(root);   // марки агента в острівцях: слоти → SVG (agent-mark.js)
  for (const isl of root.querySelectorAll(".ds-island")) attachIsland(isl);   // краї рядка чипів (острівець 2c)
  const ratios = () => {
    const panel = doc.querySelector('[data-token="bg-panel"]');
    for (const el of doc.querySelectorAll("[data-ratio]")) {
      const fg = doc.querySelector(`[data-token="${el.dataset.ratio}"]`);
      el.textContent = `${ratio(doc, getComputedStyle(fg).backgroundColor, getComputedStyle(panel).backgroundColor).toFixed(1)}:1 on panel`;
    }
  };
  attachSegment(doc.getElementById("g-space"), { onChange: (v) => { html.dataset.spaceColor = v; ratios(); } });
  attachSegment(doc.getElementById("g-scene"), { onChange: (v) => { if (v === "dark") html.dataset.scene = "dark"; else delete html.dataset.scene; } });
  attachSegment(doc.getElementById("g-motion"), { onChange: (v) => {
    /* Знімаємо, а не ставимо 1: інакше вбудований стиль перебив би системне «менше руху» з tokens.css. JS читає обидва
       множники з CSS (М12), тож іншого перемикача не треба. */
    if (v === "slow") html.style.setProperty("--ds-motion", "4"); else html.style.removeProperty("--ds-motion");
    if (v === "still") html.style.setProperty("--ds-move", "0"); else html.style.removeProperty("--ds-move");
    html.toggleAttribute("data-am-still", v === "still");   // марка агента — у статичні пози, як під системним «менше руху»
  } });
  doc.getElementById("g-contrast").addEventListener("input", (e) => { html.style.setProperty("--ds-contrast", e.target.value); ratios(); });
  doc.getElementById("g-play").addEventListener("click", () => { for (const d of doc.querySelectorAll(".g-dot")) d.classList.toggle("g-dot--end"); });
  for (const seg of root.querySelectorAll(".g-main [data-case] .ds-seg")) attachSegment(seg);
  for (const ta of root.querySelectorAll(".g-main [data-case] .ds-reply__ta")) if (ta.value) growReply(ta);
  attachLive(doc, env);
  attachMotion(doc, env);
  attachFrames(doc);
  ratios();
  return { cases: root.querySelectorAll("[data-case]").length };
}
