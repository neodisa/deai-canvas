"""Сховища режиму агента на машині (спека decision 7 і A2): умовчання нових чатів (`agent.json`) та індекс чатів (`agent/chats.json`).

Обидва — у `<DEAI_HOME>`, атомарно, під власним замком; ні в `space.json`, ні в git вони не потрапляють. stdlib.
"""
import json
import os
import re
import threading
import time
import uuid

import agent_cards
import agent_pictures
import agent_policy
import agent_stream
import space_context
from atomic_io import atomic_write_json

PROVIDERS = ('claude',)
OPTION_KEYS = ('model', 'effort', 'autoCompact')
SWITCH = ('on', 'off')                  # «Стискати автоматично»
PREVIEW_MAX = 480                      # із запасом: перелік показує один рядок, а знаки розмітки знімає інтерфейс (`plainText`) ПЕРЕД обрізанням
CHAT_ID_RE = re.compile(r'a-[0-9a-f]{12}')       # рівно те, що робить `ChatIndex.create`
ALWAYS_MAX = 50                       # правил «Завжди для цього» (інструменти) на чат
COMMANDS_MAX = 200                    # і стільки ж окремо — дозволених команд
TITLE_MAX = 80
_LOCK = threading.RLock()              # один на всі екземпляри: хаб може створити їх кілька, а записи рідкісні


def _mode_ok(m):
    return isinstance(m, str) and m in agent_policy.MODE_VALUES        # нехешований режим (`[]`, `{}`) — не збій, а відмова


ITEMS_MAX = space_context.FOLDERS_MAX + space_context.SKILLS_MAX + 1      # теки, скіли й пайплайн


def _items_ok(v):
    """Сказане про пункти контексту: `{підпис пункту: підпис сказаного}`. Щось не так — відкидається все разом."""
    return isinstance(v, dict) and len(v) <= ITEMS_MAX and all(_ctx_ok(x) for pair in v.items() for x in pair)


def _ctx_ok(v):
    """Підпис контексту простору: 16 шістнадцяткових знаків."""
    return isinstance(v, str) and re.fullmatch(r'[0-9a-f]{16}', v) is not None


#: Що памʼятає розмова картки про себе: чим скінчився її останній хід і чому її зняли з черги.
CARD_RESULTS = ('done', 'question', 'back', 'deleted', 'made')
CARD_REASONS = ('stopped', 'failed', 'limit', 'auth', 'billing', 'restart', 'no-answer', 'edited', 'unreadable', 'team-unavailable')
CARD_HALTS = ('limit', 'auth', 'billing')
WORDS_MAX = 280


def _count(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def _last_ok(v):
    """Підсумок останнього ходу картки: `{turn, result, reason, words, at}`, коли хтось відповів — `model`, і `hash` тексту коментаря на старті
    ходу; у командної картки — ще й відбиток треду (`replies`)."""
    if isinstance(v, dict) and not all(k not in v or isinstance(v[k], str) and len(v[k]) <= 40 for k in ('hash', 'replies')):
        return False
    return (isinstance(v, dict) and set(v) - {'model', 'hash', 'replies'} == {'turn', 'result', 'reason', 'words', 'at'} and ('model' not in v or _value_ok(v['model'])) and isinstance(v['turn'], str) and len(v['turn']) <= 40
            and v['result'] in CARD_RESULTS and (v['reason'] is None or v['reason'] in CARD_REASONS)
            and isinstance(v['words'], str) and len(v['words']) <= WORDS_MAX and _count(v['at']))


def _note_ok(v):
    """Чому картку зняли з черги: `{reason, resetsAt, at}`."""
    return (isinstance(v, dict) and set(v) == {'reason', 'resetsAt', 'at'} and v['reason'] in CARD_HALTS
            and (v['resetsAt'] is None or _count(v['resetsAt'])) and _count(v['at']))


TYPED_MAX = 20000                  # слова, набрані на картці, що ще не дійшли до агента

def _typed_ok(v):
    """Набране, що ще не дійшло: список записів, як їх віддавали; разом, із переносами між ними, — не довше за `TYPED_MAX`."""
    return isinstance(v, list) and bool(v) and all(isinstance(x, str) and x for x in v) and len('\n'.join(v)) <= TYPED_MAX


def _turn_ok(v):
    return isinstance(v, str) and bool(agent_pictures.TURN_RE.fullmatch(v))


def _picture_ok(v):
    """Пара картинок картки: хід, два наші імені файлів, ділянка й рядки, за якими «Показати на макеті» відкриє той самий стан."""
    return (isinstance(v, dict) and _turn_ok(v.get('turn')) and isinstance(v.get('box'), dict)
            and all(isinstance(v.get(k), str) and agent_pictures.NAME_RE.fullmatch(v[k]) for k in ('before', 'after'))
            and all(isinstance(v.get(k), str) for k in ('it', 'page', 'selector', 'state', 'hash')))


_CARD_FIELDS = {'seen': _count, 'turns': _count, 'last': _last_ok, 'note': _note_ok,
                'typed': lambda v: _typed_ok(v), 'was': _count,
                'missing': _count, 'missingDay': _count, 'recap': lambda v: v is True,
                'shot': _turn_ok, 'picture': _picture_ok, 'pictureOff': lambda v: v in ('queued', 'chat', 'outside')}


def _card_fields(r):
    """Поля розмови картки з рядка індексу; лише в рядка з ключем картки."""
    if not agent_cards.pin_of(r.get('card')):
        return {}
    return {'card': r['card'], **{k: r[k] for k, ok in _CARD_FIELDS.items() if ok(r.get(k))}}


def _value_ok(v):
    return isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v) is not None


def _read(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, type(default)) else default
    except (OSError, ValueError, RecursionError):
        return default


def _option_ok(key, v):
    return isinstance(v, str) and (v in SWITCH if key == 'autoCompact' else bool(agent_stream.VALUE_RE.fullmatch(v)))


class Unreadable(OSError):
    """`chats.json` є, але не читається: що в ньому записано — невідомо. Ні починати з ним хід, ні писати поверх не можна."""


class Defaults:
    """`<DEAI_HOME>/agent.json`: `{version, mode, providers: {id: {model, effort}}}`. Режим — останній вибір дизайнера для НОВИХ чатів."""

    def __init__(self, home):
        self.path = os.path.join(home, 'agent.json')
        self._lock = _LOCK

    def get(self):
        raw = _read(self.path, {})
        mode = raw.get('mode') if _mode_ok(raw.get('mode')) else agent_policy.DEFAULT_MODE
        provs = {}
        for pid, o in (raw.get('providers') or {}).items() if isinstance(raw.get('providers'), dict) else ():
            if pid in PROVIDERS and isinstance(o, dict):
                provs[pid] = {k: o[k] for k in OPTION_KEYS if _option_ok(k, o.get(k))}
        return {'version': 1, 'mode': mode, 'providers': provs}

    def _put(self, doc):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, doc)

    def set_mode(self, mode):
        if not _mode_ok(mode):
            raise ValueError('bad-mode')
        with self._lock:
            doc = self.get()
            doc['mode'] = mode
            self._put(doc)

    def set_option(self, provider, key, value):
        """`value=None` — прибрати: знову вирішує `claude`."""
        if provider not in PROVIDERS or key not in OPTION_KEYS or not (value is None or _option_ok(key, value)):
            raise ValueError('bad-option')
        with self._lock:
            doc = self.get()
            chosen = doc['providers'].setdefault(provider, {})
            if value is None:
                chosen.pop(key, None)
            else:
                chosen[key] = value
            self._put(doc)


def clean_always(names):
    """Правила «Завжди для цього» (імена інструментів): лише коректні імена, без повторів, не більше `ALWAYS_MAX`; решта відкидається."""
    out = []
    for n in names if isinstance(names, (list, tuple)) else ():
        if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in agent_policy.NEVER_ALWAYS and n not in out:
            out.append(n)
    commands = [n for n in out if agent_policy.COMMAND_KEY_RE.fullmatch(n)]
    return [n for n in out if n not in commands][:ALWAYS_MAX] + commands[:COMMANDS_MAX]


class ChatIndex:
    """`<DEAI_HOME>/agent/chats.json`: `{version, chats: [{id, space, task, provider, sessionId, title, createdAt, updatedAt, preview, model, effort, mode, always}]}`."""

    def __init__(self, home, clock=time.time):
        self.path = os.path.join(home, 'agent', 'chats.json')
        self._lock = _LOCK
        self._clock = clock

    def _rows(self):
        """Рядки з диска чи `Unreadable`; нема файла — нема рядків."""
        try:
            with open(self.path, encoding='utf-8') as f:
                raw = json.load(f)
        except FileNotFoundError:
            return []
        except (OSError, ValueError, RecursionError) as e:
            raise Unreadable('chats.json: %s' % type(e).__name__) from e
        rows = raw.get('chats') if isinstance(raw, dict) else None
        if not isinstance(rows, list):
            raise Unreadable('chats.json: shape')
        return [n for n in (self._norm(r) for r in rows) if n is not None]

    def _all(self):
        """Для показу: непрочитаний файл — порожній перелік."""
        try:
            return self._rows()
        except Unreadable:
            return []

    @staticmethod
    def _norm(r):
        """Рядок індексу з диска не довіряємо: перебудований лише зі знайомих ключів; без валідних id/space/task/provider — відкинуто."""
        if not isinstance(r, dict) or any(not isinstance(r.get(k), str) for k in ('id', 'space', 'task', 'provider')) or not CHAT_ID_RE.fullmatch(r['id']):
            return None
        num = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else 0  # noqa: E731
        return {'id': r['id'], 'space': r['space'], 'task': r['task'], 'provider': r['provider'],
                'sessionId': r['sessionId'] if _value_ok(r.get('sessionId')) else None,
                'title': agent_policy.clean_text(r['title'].strip().splitlines()[0] if r['title'].strip() else '', TITLE_MAX) if isinstance(r.get('title'), str) else '',
                'createdAt': num(r.get('createdAt')), 'updatedAt': num(r.get('updatedAt')),
                'preview': agent_policy.clean_text(r['preview'], PREVIEW_MAX) if isinstance(r.get('preview'), str) else '',
                'model': r['model'] if _value_ok(r.get('model')) else None, 'effort': r['effort'] if _value_ok(r.get('effort')) else None,
                'mode': r['mode'] if _mode_ok(r.get('mode')) else agent_policy.DEFAULT_MODE, 'autoCompact': 'off' if r.get('autoCompact') == 'off' else 'on',
                'always': clean_always(r.get('always')), **({'answered': r['answered']} if _value_ok(r.get('answered')) else {}), **({'ctx': r['ctx']} if _ctx_ok(r.get('ctx')) else {}), **({'items': r['items']} if _items_ok(r.get('items')) else {}),
                **_card_fields(r)}

    def _save(self, rows):
        d = os.path.dirname(self.path)
        os.makedirs(d, mode=0o700, exist_ok=True)
        os.chmod(d, 0o700)                    # тека могла існувати вільнішою
        atomic_write_json(self.path, {'version': 1, 'chats': rows})

    def list(self, space, task):
        """Чати задачі, свіжі першими; з однаковою секундою — новіший за записом перший (сортування стійке, тому беремо з кінця).
        Розмов карток тут нема: їх дає `cards`."""
        rows = [r for r in reversed(self._all()) if r.get('space') == space and r.get('task') == task and not r.get('card')]
        return sorted(rows, key=lambda r: r.get('updatedAt') or 0, reverse=True)

    def cards(self, space, task):
        """Розмови карток задачі: `{ключ картки: рядок}`."""
        found = {}
        for r in self._all():                       # двох рядків картки не заводять; коли вже є два — той, де були ходи, далі новіший
            if r['space'] == space and r['task'] == task and r.get('card'):
                have = found.get(r['card'])
                if have is None or (r.get('turns') or 0, r['updatedAt']) > (have.get('turns') or 0, have['updatedAt']):
                    found[r['card']] = r
        return found

    def took(self, space, task, heard):
        """Зовнішній агент узяв картки й читає їхні треди: `heard` — `{ключ: скільки в треді відповідей дизайнера}`. Лічильник лише росте; що було
        до КОЖНОГО взяття, лишається в `was`: саме туди повертає `gave_back`, коли відповідь цього взяття агентові не дійшла."""
        with self._lock:
            rows = self.cards(space, task)
            for card, n in heard.items():
                row = rows.get(card)
                if row:
                    seen = row.get('seen') or 0
                    self.update(row['id'], was=seen, seen=max(seen, n), pictureOff='outside')

    def gave_back(self, space, task, card):
        """Відповідь із карткою до агента не дійшла: відповіді треду знову нечуті."""
        with self._lock:
            row = self.cards(space, task).get(card)
            if row and 'was' in row:
                self.update(row['id'], seen=row['was'], was=None)

    def clear_notes(self, notes):
        """`{id чату: позначка}` — прибрати ці позначки одним записом; та, що відтоді змінилась, лишається."""
        with self._lock:
            rows = self._all()
            gone = [r for r in rows if r.get('note') and r.get('note') == notes.get(r['id'])]
            for r in gone:
                del r['note']
            if gone:
                self._save(rows)

    def add_typed(self, chat_id, note):
        """Дописати слова. Не вміщуються з наявними — наявні лишаються, нові не беруться."""
        self.handed_cards({}, words={chat_id: note})

    def drop_typed(self, chat_id, n):
        """Прибрати перші `n` записів — ті, що поніс хід; дописане тим часом лишається. Один крок під замком індексу."""
        with self._lock:
            row = self.get(chat_id)
            if row and row.get('typed'):
                self.update(chat_id, typed=row['typed'][n:])

    def card_row(self, space, task, card, provider, **options):
        """Рядок розмови картки: наявний, а нема — новий. Під замком індексу: дві віддачі з двох вікон дістають одну розмову."""
        with self._lock:
            self._rows()              # непрочитаний файл — не «картка ще без розмови»: нова пішла б з умовчаним режимом і лягла б поверх
            return self.cards(space, task).get(card) or self.create(space, task, provider, card=card, **options)

    def get(self, chat_id):
        return next((r for r in self._all() if r['id'] == chat_id), None)

    def row(self, chat_id):
        """Рядок, з яким стартує хід: не прочитався чи його нема — `Unreadable`, а не здогад."""
        found = next((r for r in self._rows() if r['id'] == chat_id), None)
        if found is None:
            raise Unreadable('chats.json: no row')
        return found

    def swap(self, chat_id, key, was, value):
        """`value` замість `was`, одним кроком під замком індексу: вибране тим часом інше лишається."""
        with self._lock:
            rows = self._rows()
            row = next((r for r in rows if r['id'] == chat_id), None)
            if row is not None and row.get(key) == was:
                row[key] = value
                self._save(rows)

    def create(self, space, task, provider, *, mode, model=None, effort=None, auto_compact=None, card=None):
        if not all(isinstance(v, str) for v in (space, task, provider)) or not _mode_ok(mode) \
                or any(v is not None and not _value_ok(v) for v in (model, effort)) or (card is not None and not agent_cards.pin_of(card)):
            raise ValueError('bad-chat')
        now = int(self._clock())
        row = {'id': 'a-' + uuid.uuid4().hex[:12], 'space': space, 'task': task, 'provider': provider, 'sessionId': None, 'title': '',
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode,
               'autoCompact': 'off' if auto_compact == 'off' else 'on', 'always': []}
        if card:
            row['card'] = card
        with self._lock:
            rows = self._rows()       # непрочитаний файл — не порожній: новий рядок ліг би поверх усіх розмов
            rows.append(row)
            self._save(rows)
        return row

    def outdated(self, space, task, keys, why):
        """Пін карток `keys` змінили вже після пари: з чату (`chat`) чи зовнішній агент (`outside`). Пара лишається в рядку (її файли рахує ліміт пар),
        але на картці її нема."""
        with self._lock:
            rows = self.cards(space, task)
            for key in keys:
                if key in rows:
                    self.update(rows[key]['id'], pictureOff=why)

    def _restore(self, before, wrote):
        with self._lock:
            for chat_id, fields in before.items():
                if 'mode' in fields and (self.get(chat_id) or {}).get('mode') != wrote.get(chat_id):
                    fields = {k: v for k, v in fields.items() if k != 'mode'}       # вибране тим часом лишається
                self.update(chat_id, **fields)

    def loosen(self, later):
        """`{chat_id: (було, стане)}` з `handed_cards` — вільніший режим, одним записом і лише там, де відтоді нічого не вибрали."""
        with self._lock:
            rows, touched = self._rows(), False
            for row in rows:
                was, mode = later.get(row['id'], (None, None))
                if mode and row.get('mode') == was:
                    row['mode'], touched = mode, True
            if touched:
                self._save(rows)

    def handed_cards(self, marks, choices=None, words=None, listed=None, later=None):
        """Нова віддача карток, одним записом: стара пара йде, `shot` — хід, чия пара тепер стане на картку, `pictureOff` — чому її не буде.
        `marks` — `{chat_id: (хід або None, 'queued' або None)}`;
        `choices` — `{chat_id: {mode?, model?, effort?}}`: вибране з віддачею, тим самим записом; `words` — `{chat_id: набране}`, теж ним.
        `listed` — віддача з переліку: `{chat_id: режим, з яким рядок щойно заведено, або None}`. Режим — суворіший із названого й того, що в рядку
        зараз (під цим замком); щойно заведений і відтоді не чіпаний рядок свого режиму не має.
        `later` — словник, куди відкладається режим, вільніший за наявний (`{chat_id: (було, стане)}`, далі `loosen`): поки черга не записана,
        рядок не стає вільнішим, навіть коли повернути його назад не вдасться.
        → `undo()`: повертає рядки, якими вони були (черга так і не записалась), разом із набраним, що відтоді дописали."""
        with self._lock:
            rows, touched, before, wrote = self._rows(), False, {}, {}
            for row in rows:
                marked, chosen = row['id'] in marks, dict((choices or {}).get(row['id'], {}))
                note = (words or {}).get(row['id'])
                if not (marked or chosen or note) or not row.get('card'):
                    continue
                if 'mode' in chosen:
                    own = row.get('mode')
                    if row['id'] in (listed or {}) and own != listed[row['id']]:
                        chosen['mode'] = agent_policy.strictest(chosen['mode'], own)
                    if later is not None and agent_policy.looser(chosen['mode'], own):
                        later[row['id']] = (own, chosen.pop('mode'))
                    else:
                        wrote[row['id']] = chosen['mode']
                before[row['id']] = {k: row.get(k) for k in (*(('shot', 'pictureOff', 'picture', 'typed') if marked else ()), *chosen)}
                if any(row.get(k) != v for k, v in chosen.items()):
                    row.update(chosen)
                    touched = True
                if note and _typed_ok(row.get('typed', []) + [note]):     # не вміщується з наявним — наявне лишається
                    row['typed'], touched = row.get('typed', []) + [note], True
                for k, v in zip(('shot', 'pictureOff', 'picture'), (*marks[row['id']], None) if marked else ()):
                    if v is None:
                        touched = row.pop(k, None) is not None or touched
                    else:
                        row[k], touched = v, True
            if touched:
                self._save(rows)
        return lambda: self._restore(before, wrote)

    def update(self, chat_id, **fields):
        """Оновити поля чату; `title` — перший рядок першого повідомлення, поки вже не стоїть; `preview` — останній текст агента, ≤ `PREVIEW_MAX`."""
        with self._lock:
            rows = self._rows()
            row = next((r for r in rows if r['id'] == chat_id), None)
            if row is None:
                return None
            for k, v in fields.items():
                if k == 'preview':
                    v = agent_policy.clean_text(str(v or ''), PREVIEW_MAX)
                elif k == 'title':
                    if row['title']:
                        continue                  # назва ставиться один раз
                    v = agent_policy.clean_text(str(v or '').strip().splitlines()[0] if str(v or '').strip() else '', TITLE_MAX)
                elif k == 'always':
                    v = clean_always(v)
                elif k in ('ctx', 'items'):
                    if not (_ctx_ok if k == 'ctx' else _items_ok)(v):
                        row.pop(k, None)      # нічого не сказано: поля нема
                        continue
                elif k in _CARD_FIELDS:
                    if not row.get('card'):
                        continue
                    if not _CARD_FIELDS[k](v):
                        row.pop(k, None)      # `None` — прибрати
                        continue
                elif k == 'mode':
                    if not _mode_ok(v):
                        continue
                elif k == 'autoCompact':
                    if v not in SWITCH:
                        continue
                elif k in ('sessionId', 'model', 'effort', 'answered'):
                    if v is not None and not (isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v)):
                        continue                  # значення, що стало б прапором (`--x`), не записуємо: кожен новий чат падав би в `build_flags`
                else:
                    continue
                row[k] = v
            if 'title' in fields or 'preview' in fields:      # дата розмови в історії — це повідомлення чи відповідь, а не зміна налаштування чи відновлення сесії
                row['updatedAt'] = int(self._clock())
            self._save(rows)
            return dict(row)

    def delete_task(self, space, task):
        """Прибрати всі рядки задачі (чати й розмови карток) → їхні id."""
        with self._lock:
            rows = self._all()
            keep = [r for r in rows if (r['space'], r['task']) != (space, task)]
            if len(keep) != len(rows):
                self._save(keep)
            return [r['id'] for r in rows if (r['space'], r['task']) == (space, task)]

    def delete(self, chat_id):
        with self._lock:
            rows = self._all()
            keep = [r for r in rows if r['id'] != chat_id]
            if len(keep) != len(rows):
                self._save(keep)
            return len(keep) != len(rows)
