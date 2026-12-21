// Рядки таблиці текстів торця (мітка й підказка за станом, обидві мови): окремо від тесту, щоб тест читався як таблиця станів.
const SLOT = { state: "queued", reason: "slot", pins: ["a", "b"] };
const TASK = { state: "queued", reason: "task", pins: ["a"] };
const CHAT = { state: "queued", reason: "task", pins: ["a"], waitingFor: { title: "Second chat" } };
export const createIslandSendRows = () => [
  ["пачка 3", { pending: 3 }, (t) => `${t("agmSend")}: 3`, (t) => t("islSendTip", 3)],
  ["пачка 3, хід іде", { pending: 3, running: true }, (t) => t("islSendNextLabel", 3), (t) => t("islSendNextTip", 3)],
  ["у черзі (слот)", { queued: SLOT }, (t) => t("islSendQueuedLabel", 2), (t) => `${t("islSendQueuedTip", 2)}. ${t("agmQueueSlot")}`],
  ["у черзі (задача)", { queued: TASK }, (t) => t("islSendQueuedLabel", 1), (t) => `${t("islSendQueuedTip", 1)}. ${t("agmQueueTask")}`],
  ["у черзі (інший чат)", { queued: CHAT }, (t) => t("islSendQueuedLabel", 1), (t) => `${t("islSendQueuedTip", 1)}. ${t("agmQueueTaskChat", "Second chat")}`],
  ["у черзі й 2 нових", { queued: SLOT, pending: 2 }, (t) => t("islSendMergeLabel", 2), (t) => t("islSendMergeTip", 2)],
  ["середовище не готове", { ready: false, pending: 2 }, (t) => t("islSendNotReadyLabel", 2), (t) => t("islSendNotReadyTip")],
  ["чужий агент", { external: true, pending: 2 }, (t) => `${t("agmSend")}: 2`, (t) => `${t("islSendTip", 2)}. ${t("agmExternalWarn")}`],
  ["чужий агент і хід іде", { external: true, pending: 2, running: true }, (t) => t("islSendNextLabel", 2), (t) => `${t("islSendNextTip", 2)}. ${t("agmExternalWarn")}`],
];
