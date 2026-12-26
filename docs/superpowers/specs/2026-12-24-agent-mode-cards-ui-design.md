# Agent mode: cards beside the chat, the screen (U2) - design

Web part of `2026-12-24-agent-mode-cards-design.md` (the server design). Prototype v6, accepted, with scene 8 («Зовні»).

Two tabs: «Картки · N» and «Чат». A card is a comment for the agent. The window joins two sources by key: the comments snapshot (number, text, page, thread) and `GET /api/agent/cards` (everything about the work). All iterations arrive; the window filters as it does for comments.

## 1. What the server answers

| Part of the screen | Fields |
|---|---|
| List and groups | per card `key, it, state, reason, place, via, chat, turns, endedAt` |
| Card at work | `step {kind, title, where}` |
| Card that waits | `request` (the shape of `chats[].pending`) and `chat`; `waiting: reply` needs nothing: the words are in the thread |
| Result | `words` (≤280), `picture {turn, it, page, before, after, box, selector, state, hash}` or `pictureOff`, `model` |
| Card as a conversation | `GET /api/agent/cards/chat?card=` (a row of `chats`), its event stream, `chat {open}`; `chat: null` before the first hand-over |
| Head of the list, buttons | `limit {reason, resetsAt, at}`, `defaults {mode, model, effort}`, `listener {state, who}`, `rev` |
| Elsewhere | `asks[].card`; `cards/send` answers `skipped {key: reason}` and takes `note` for a team card |

The window polls with `rev` every 2 s, also with the panel closed. It holds one event stream: of the chat or of the opened card, never of the list.

Groups, first match: «Чекають на вас» (`waiting`), «В роботі» (`queued`, `working`; a waiting chat message is a one-line row here), «Відкриті» (`open`, `returned` with its reason in words), «Готові» (folded; cards that ended since the fold was last opened stay visible with their reply field). In «Зовні» with nobody listening a handed card stays in «Відкриті».

Counters. **«Віддати всі · N», under the list and on the island, is the number of rows that have «↑», and those are exactly the rows of «Відкриті».** «Картки · N» counts every row outside «Готові». The island's badge counts waiting cards and chat requests.

## 2. Today's panel

| Today | Then |
|---|---|
| Four tabs | Two. A remembered tab other than the chat becomes «Картки»; search and "focus this pin" scroll to the card |
| A new pin joins the chat (`reconcile`) | Gone. «Додати в чат» in the card's menu is the only way in; × on the chip takes it out, the card stays |
| Batch in the chat field, «↑ N» | Chips stay; the button is a plain «↑» |
| Results with pins in the chat, «Повторити» | The words stay in the chat; the state is on the card, a returned card has «↑» again |
| Queue row | Only chat messages. A queued card has its own × (`cards/cancel`). While both rows still exist (step 1), the row's × cancels a card turn by its card |
| History | Chat conversations only; a card's conversation is reached from the card |
| Context ring | With a conversation: the chat tab and an opened card, not the list |
| Picture card | The same component in the conversation; on the card a small frame that opens it |
| Island cap, island composer | The cap hands over the cards. The composer stays the chat's: chips it was given, no batch |

The foot is the same in both tabs: model and mode; «Віддати всі · N» in «Картки», the field and «↑» in «Чат». On a card `mode`, `model` and `effort` go with the hand-over.

An opened card: back button, bubble, text; then its conversation and a field. An answer on a local card is a reply in the thread and then the hand-over. On a team card it is `cards/send {note}`: it stays in the card's conversation and never reaches the team thread; the field's placeholder says so («Відповісти агенту»).

## 3. Макет, Флоу, Огляд

`agmAllowed()` becomes "there is a task in a space with a folder"; the mode is not asked. The controller is no longer dropped on a change of mode, so drafts and the stream survive it.

Without an open page: no element pick (the button is absent, not disabled); the chat's context chip says «Флоу» or «Огляд»; a chat turn gets no before/after; «Показати на макеті» goes to Макет first. A card's pictures are of the pin's own page, so the mode on screen should not matter: group 2b confirms it.

## 4. «Зовні»

Same list and «↑», no chat tab, no model or mode.

| `listener.state` | Handed card says | Connect block |
|---|---|---|
| `listening` | «У черзі» | «Стежить за канвасом · {who}», no phrase |
| `busy` | «У черзі» | «Підключено · {who}», no phrase |
| `nobody` | «Чекає агента» | the phrase to copy, or the connect steps if no client is set up |

A taken card: «Працює · {who} · з 14:20», × takes it back. A question in the thread: «Чекають на вас» with the reply field; the answer hands the card again. A gone holder: «Агент не відповідає», «↑» (hand again) and × (take back); it is never passed on by itself.

## 5. Rows without «↑»

Flow edits stay rows in «Картки» and reach the agent as today. New ones sit in a group of their own, «Правки флоу», after «Відкриті», with the edit's icon where a card has its number; the tuner's package sits there too. Team comments, until the server takes `team:` keys, form the group «Від команди» the same way. So none of them is inside N. A row that waits, works or is done goes to the common group of that state.

## 6. The first day, and an update in the middle of work

Nothing runs by itself. All open comments are cards in «Відкриті», also those placed in Флоу or Огляд. The chat opens on the last conversation; the old batch is not in its field; old results stay in its history. A turn that was running when the canvas restarted comes back as «Перервано перезапуском» on its card with «↑». No tour and no hint text.

## 7. Focus, keyboard, screen reader

- The list is patched by card key, never rebuilt. **A card that holds the focus or an open draft with the caret does not move**: its contents change in place (state word, buttons, request) and it goes to its new group when the focus leaves. Moving a node would drop the focus and the on-screen input.
- A request that appears never takes the focus. Drafts are kept per card and survive moving, a change of tab and opening the card.
- Groups are headed lists; a card is a list item whose title is a button. «↑» is named «Віддати агенту: коментар 3»; after it the focus is on the same button, now ×. Back from a conversation returns to that card.
- One polite live region says changes of state («Коментар 3: чекає на вас»), not steps. The tabs keep the arrows of the segment control; Escape closes search, then the opened card.

## 8. Order of building

Each step leaves a working canvas. Live files are listed by a search for the selectors each step changes, not by a run.

| Step | Needs | Live files to rework |
|---|---|---|
| 1. Two tabs, groups, «↑», ×, «Додати в чат», rows without «↑» (turns as group 1 makes them) | group 1 | agent-mode, agent-behaviour, agent-flows, agent-command, agent-cards-u1, agent-sources, agent-task-edit, agent-interaction, flow-edits, flow-edits-view, comments-panel, comments-team, pin-tones, ds-motion, tasks-home |
| 2. Island cap and composer on cards | group 1 | island-b1, island-here, island-wave4, agent-island-composer, viewport |
| 3. «Зовні»: listener, holder, gone | group 1b | agent-outside, agent-island-composer |
| 4. `cards` route: step, request on the card, opened card | group 2a | agent-flows, agent-open-race, agent-pick, agent-pick-look |
| 5. Pictures on cards | group 2b | agent-turn-picture, agent-context-picture |
| 6. Флоу and Огляд | step 1 | flow-comments, flow-2c-e2e, flow-2g3, overview-comments, pin-click-scroll, pin-tools |
| 7. Real model names, team cards | group 3 | agent-mode, comments-team |

`ds-gallery` changes with any new component state (the thumbnail, the card row).
