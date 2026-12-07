import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
assert.match(src, /_pinAudNow\(\) \{[^}]*_formAuds\(\)\.some\(/, "інструмент перевіряється щоразу проти аудиторій");
assert.match(src, /_audChipsHTML\(\) \{\s*if \(this\._pinAudNow\(\)\) return '';/, "чипів нема, поки адресата задає інструмент");
assert.match(src, /_pickedAud\(box\) \{\s*const pin = this\._pinAudNow\(\);\s*if \(pin\) return pin;/, "адресат — з інструмента");
assert.equal((src.match(/if \(aud && !this\._pinAudNow\(\)\) this\._emit\('onAudiencePick', aud\)/g) || []).length, 3, "вибір інструмента не пишеться в памʼять адресата");
assert.equal((src.match(/_emit\('onAudiencePick'/g) || []).length, 3, "рівно три місця шлють onAudiencePick");
assert.match(src, /LABEL_KEYS = \[[^\]]*'placeholderLocal', 'placeholderProject', 'submitLocal', 'submitProject'\]/, "підписи плейсхолдерів у білому списку");
assert.equal((src.match(/this\._ph\(L,/g) || []).length, 5, "три форми, перемикач адресата й живий «Кілька» (_syncMultiSubmit, 0.42 доводка) беруть плейсхолдер через _ph");
console.log("pin-audience: ok");
