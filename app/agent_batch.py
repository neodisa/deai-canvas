"""Пачки коментарів агентові (спека A4): сховище `<тека задачі>/.dc-agent-batch.json` і збирач промпта. stdlib.

Сервер — єдиний писар: один замок на файл, запис атомарний. Файл у `TASK_IGNORE` (не їде в git). Тексти пінів — інструкції
дизайнера його власному агентові, тому йдуть у промпт як прохання, але очищені й обмежені (`agent_policy.clean_text`).
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import threading
import time
import uuid
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlparse

import agent_cards
import agent_context
import agent_events
import agent_policy
from atomic_io import atomic_write_json

BATCH_FILE = '.dc-agent-batch.json'
TURNS_KEPT = 50
DONE_KEPT = 10                  # закінчених ходів лишається завжди
PIN_TEXT_MAX = 4000
USER_TEXT_MAX = 20000
SHOTS_MAX = 6
SHOT_BYTES_MAX = 2 * 1024 * 1024
SKILLS_LINE_MAX = 300
FROM_DESIGNER = 'Message from the designer:\n'
SHOTS_DIR_NAME = '.dc-local-shots'
SHOTS_DIR = '.dc-local-shots'
ID_RE = re.compile(r'[\w.-]{1,64}')
STATES = ('queued', 'running', 'done', 'partial', 'cancelled', 'failed')
#: Версія файла пачки. 1 — канвас, що сам клав кожен новий пін у пачку (`pending`); 2 — у пачці лише те, що дизайнер додав сам.
VERSION = 2
LIVE = ('queued', 'running')
HTML_MAX = 20000
#: Класи, які comment-layer САМ вішає на елементи сторінки (дзеркало `CL_OWN_CLASSES` з `bin/inbox.py`): у селектор для агента не йдуть.
CL_OWN_CLASSES = frozenset({'cl-hl', 'cl-msel', 'cl-el-flash'})

_LOCKS = {}
_LOCKS_GUARD = threading.Lock()


def _lock_for(path):
    with _LOCKS_GUARD:
        return _LOCKS.setdefault(os.path.realpath(path), threading.RLock())


def text_hash(text):
    return hashlib.sha1(str(text or '').encode('utf-8', 'surrogatepass')).hexdigest()[:12]


def is_resolved(pin):
    return pin.get('status') == 'resolved'


def last_reply_is_agent(pin):
    rs = pin.get('replies')
    return isinstance(rs, list) and bool(rs) and isinstance(rs[-1], dict) and rs[-1].get('agent') is True


def _lstart(pid):
    """Час старту процесу рядком (`ps`); `''` — процесу нема. Пара (pid, lstart) не збігається з перевживаним pid."""
    try:
        out = subprocess.run(['ps', '-o', 'lstart=', '-p', str(int(pid))], capture_output=True, text=True, timeout=5,
                             env=dict(os.environ, LC_ALL='C')).stdout
    except (OSError, subprocess.SubprocessError, ValueError):
        return ''
    return ' '.join(out.split())


_OWN = []


def own_stamp():
    """`(pid, lstart)` ЦЬОГО процесу (`ps` один раз): ним штампуються ходи, щоб після аварії канваса чужі читачі відрізнили живий хід від мертвого."""
    if not _OWN:
        _OWN.append((os.getpid(), _lstart(os.getpid())))
    return _OWN[0]


def process_alive(pid, started):
    """Чи живий процес, що поставив штамп. Нема штампа (старий файл) — вважаємо живим, не вгадуємо; інакше pid мусить існувати з тим самим часом старту."""
    if isinstance(pid, bool) or not isinstance(pid, int):
        return True
    if (pid, started) == own_stamp() or (pid == os.getpid() and not started):
        return True
    now = _lstart(pid)
    return bool(now) and (not started or now == started)


class BatchStore:
    def __init__(self, task_dir, clock=time.time, stamp=own_stamp, alive=process_alive, ignore=None):
        self.path = os.path.join(task_dir, BATCH_FILE)
        self.task_dir = task_dir
        self._lock = _lock_for(self.path)
        self._clock, self._stamp, self._alive = clock, stamp, alive
        self._ignore = ignore                      # `(тека задачі)`: дописати правила `.gitignore` ДО запису файла агента

    # ---------- файл ----------

    def _load(self):
        try:
            with open(self.path, encoding='utf-8') as f:
                d = json.load(f)
        except (OSError, ValueError, RecursionError):
            d = {}
        d = d if isinstance(d, dict) else {}
        pend = [i for i in d.get('pending', []) if isinstance(i, str) and ID_RE.fullmatch(i)] if isinstance(d.get('pending'), list) else []
        # Файл старого канваса: те, що лежить у `pending`, клав канвас, а не дизайнер. Читається порожнім; піни лишаються звичайними відкритими.
        old = bool(d) and d.get('v') != VERSION
        if old:
            pend = []
        turns = [t for t in d.get('turns', []) if isinstance(t, dict) and t.get('state') in STATES] if isinstance(d.get('turns'), list) else []
        # `pins` ходу — список імен: усе інше (нема, число, рядок) читається як `[]`, зайве в списку відкидається; файл на диску не чіпаємо
        turns = [dict(t, pins=[p for p in t['pins'] if isinstance(p, str)] if isinstance(t.get('pins'), list) else []) for t in turns]
        turns = [dict(t, context=agent_context.stored(t['context'])) if 'context' in t else t for t in turns]     # файл пачки лежить у теці задачі
        return {'v': 1 if old else VERSION, 'pending': list(dict.fromkeys(pend)), 'turns': turns}

    def _save(self, d):
        d['v'] = VERSION
        # обрізаємо лише закінчені: живий хід, що випав із файла, уже не стартує й не скасовується. Останні `DONE_KEPT` закінчених лишаються й тоді,
        # коли живих більше за межу: щойно закінчений хід ще читають
        done = [t for t in d['turns'] if t.get('state') not in LIVE]
        over = len(done) - max(DONE_KEPT, TURNS_KEPT - (len(d['turns']) - len(done)))
        if over > 0:
            gone = {id(t) for t in done[:over]}
            d['turns'] = [t for t in d['turns'] if id(t) not in gone]
        if self._ignore:
            try:
                self._ignore(self.task_dir)        # крок на стару версію канваса не повинен закомітити пачку в історію макета
            except Exception:  # noqa: BLE001 — `.gitignore`, який не записати, не умова відправки
                pass
        atomic_write_json(self.path, d, indent=1)

    def snapshot(self):
        with self._lock:
            return self._load()

    def _live_turns(self, d):
        """Живі ходи ЦЬОГО канваса: хід, штампований процесом, якого вже нема (аварія без `recover`), не рахується."""
        return [t for t in d['turns'] if t['state'] in LIVE and self._alive(t.get('pid'), t.get('pstart'))]

    def _taken(self, d):
        """Піни, що вже в живому ходу (чекає чи йде): вони не в `pending`."""
        return {p for t in d['turns'] if t['state'] in LIVE for p in t.get('pins', [])}

    # ---------- пачка ----------

    def _held(self, pins):
        """Піни, що в руках зовнішнього агента: взяті, і він відтоді в треді нічого не сказав. `pins` — піни задачі; без них агентову відповідь не видно."""
        by_id = {p.get('id'): p for p in pins or () if isinstance(p, dict)}
        marks = agent_cards.handed(self.task_dir)
        return {agent_cards.pin_of(k) for k, v in marks.items() if agent_cards.held(v, by_id.get(agent_cards.pin_of(k)))}

    def add(self, ids, pins=None):
        """Додати піни в пачку (порядок додавання); недійсні id, дублі, піни живого ходу й ті, що в руках зовнішнього агента, — пропуск.
        → поточний `pending`."""
        with self._lock:
            d = self._load()
            taken = self._taken(d) | self._held(pins)
            for i in ids if isinstance(ids, list) else ():
                if isinstance(i, str) and ID_RE.fullmatch(i) and i not in d['pending'] and i not in taken:
                    d['pending'].append(i)
            self._save(d)
            return list(d['pending'])

    def remove(self, ids):
        """Прибрати піни з пачки. Те, що не є імʼям (`{}`, `[]`, число), пропускається, а не валить виклик: множину імен збираємо один раз, до циклу."""
        with self._lock:
            d = self._load()
            gone = {i for i in ids if isinstance(i, str)} if isinstance(ids, list) else set()
            d['pending'] = [i for i in d['pending'] if i not in gone]
            self._save(d)
            return list(d['pending'])

    def clear_pending(self):
        """Пачка розчиняється (перехід «Тут» → «Зовні»): піни лишаються звичайними відкритими. → скільки було."""
        with self._lock:
            d = self._load()
            n, d['pending'] = len(d['pending']), []
            self._save(d)
            return n

    # ---------- ходи ----------

    def queue(self, chat, text, sealed=(), context=(), pins=None):
        """Відправити: усе з `pending` + текст → хід `queued`. Уже є `queued` хід — друга відправка зливається в ОСТАННІЙ такий (і хід переходить
        до цього чату), крім ходів із `sealed` (id ходів, які вузол уже віддав на старт: для іншого чату вони закриті) — тоді створюється новий
        `queued` хід. Тож на мить можуть бути два `queued`: той, що стартує (запечатаний), і новий за ним. Хід штампується pid і часом старту процесу. Хеші текстів пінів («змінено після відправки») знімає `mark_running`: агент бачить
        піни такими, якими вони були на старті ходу, а не на відправці. → хід (копія).

        `context` — очищені елементи з макета (`agent_context.parse`): зливаються разом із текстом. Злитий перелік понад межу — `ContextError`, і ні піни,
        ні черга тоді не чіпаються.

        Команда (`agent_events.command_of`) — окремий хід: пінів вона не бере (пачка лишається дизайнерові) й ні з чим не зливається, а звичайна
        відправка не зливається в хід-команду. Зливаємо лише в ОСТАННІЙ такий хід черги: злиття в давніший поставило б текст перед командою."""
        text = agent_policy.clean_text((text or '').strip(), USER_TEXT_MAX).strip()      # команду впізнаємо по тексту ТАКОМУ, ЯКИЙ ПІДЕ
        command = agent_events.command_of(text)
        with self._lock:
            d = self._load()
            held, pins = self._held(pins), []
            if command is None:
                pins, d['pending'] = [p for p in d['pending'] if p not in held], []
            q = None
            for t in reversed(d['turns']):
                if t['state'] != 'queued':
                    continue
                if t.get('card'):              # злиття в хід ПЕРЕД карткою обігнало б її
                    break
                if t['id'] not in sealed:
                    q = t
                    break
            if command is not None or (q is not None and q.get('command')):
                q = None
            merged = agent_context.merge(q.get('context') or [] if q else [], context) if command is None else []      # ДО запису: відмова не лишає сліду
            if q is None:
                pid, started = self._stamp()
                q = {'id': 't-' + uuid.uuid4().hex[:12], 'chat': chat, 'pins': [], 'text': '', 'at': int(self._clock()), 'state': 'queued',
                     'results': {}, 'hashes': {}, 'pid': pid, 'pstart': started}
                if command is not None:
                    q['command'] = command
                d['turns'].append(q)
            else:
                q['chat'] = chat
            q['pins'] += [p for p in pins if p not in q['pins']]
            if merged:
                q['context'] = merged
            q['text'] = (q['text'] + '\n\n' + text).strip() if q['text'] and text else (q['text'] or text)
            self._save(d)
            return dict(q)

    def queue_cards(self, chat, keys, pins=None):
        """Віддати картки: по ходу `queued` на кожну, у порядку `keys`, одним записом. Хід картки несе рівно свій пін, без тексту, і ні з чим не
        зливається. Пін, що вже в живому ході, пропускається; пін із чипа чату з чипа знімається. Режиму й моделі в ході нема: файл пачки доступний агентові.
        → `(ходи, пропущені ключі)`."""
        with self._lock:
            d = self._load()
            taken = self._taken(d) | self._held(pins)
            turns, skipped = [], []
            pid, started = self._stamp()
            for key in keys:
                pin = agent_cards.pin_of(key)
                if pin is None:
                    continue
                if pin in taken:
                    skipped.append(key)
                    continue
                taken.add(pin)
                q = {'id': 't-' + uuid.uuid4().hex[:12], 'chat': chat, 'card': key, 'pins': [pin], 'text': '', 'at': int(self._clock()),
                     'state': 'queued', 'results': {}, 'hashes': {}, 'pid': pid, 'pstart': started}
                d['turns'].append(q)
                turns.append(dict(q))
            if turns:
                gone = {p for t in turns for p in t['pins']}
                d['pending'] = [p for p in d['pending'] if p not in gone]
                self._save(d)
                self._unmark([t['card'] for t in turns])
            return turns, skipped

    def _unmark(self, keys):
        """Картку забрав хід канваса: позначку віддачі знято. Після запису ходів і без відмови: хід уже в черзі, і невдалий другий запис
        не лишає його невідомим вузлу (позначка тоді лишається, а пін тримає живий хід)."""
        try:
            doc = agent_cards.read(self.task_dir)
            if doc is None or not any(k in doc['handed'] for k in keys):
                return
            for k in keys:
                doc['handed'].pop(k, None)
            agent_cards.write(self.task_dir, doc)
        except OSError:
            pass

    def cancel_card(self, key=None, sealed=()):
        """Зняти з черги хід картки `key` (`None` — усіх карток). Хід, що вже стартує (`sealed`), не чіпаємо: його скасовує хаб. Пін у чат не
        повертається: картка просто знову відкрита. → ключі знятих."""
        with self._lock:
            d = self._load()
            gone = [t for t in d['turns'] if t['state'] == 'queued' and t.get('card') and key in (None, t['card']) and t['id'] not in sealed]
            if gone:
                d['turns'] = [t for t in d['turns'] if t not in gone]
                self._save(d)
            return [t['card'] for t in gone]

    # ---------- віддані зовнішньому агентові ----------

    def _edit_cards(self, change):
        """`change(doc, d)` під замком задачі → `(відповідь, писати, піни з чипів геть)`. Нечитний файл карток — `agent_cards.Unreadable`.
        Спершу позначки, потім чип: чип, який не вдалось зняти, не губить уже записаної віддачі."""
        with self._lock:
            doc = agent_cards.read(self.task_dir)
            if doc is None:
                raise agent_cards.Unreadable(agent_cards.CARDS_FILE)
            d = self._load()
            out, changed, drop = change(doc, d)
            if changed:
                if self._ignore:
                    try:
                        self._ignore(self.task_dir)
                    except Exception:  # noqa: BLE001 — те саме, що в `_save`
                        pass
                try:
                    agent_cards.write(self.task_dir, doc)
                except OSError as ex:
                    raise agent_cards.NotWritten(str(ex))
            if drop & set(d['pending']):
                d['pending'] = [p for p in d['pending'] if p not in drop]
                try:
                    self._save(d)
                except OSError:
                    pass
            return out

    def hand(self, keys, pins):
        """Віддати картки зовнішньому агентові, у порядку `keys`. Вже віддана (крім тієї, в чиєму треді агент відповів після взяття) чи з живим
        ходом — пропускається. `pins` — піни задачі. → `(віддані, пропущені)`."""
        by_id = {p.get('id'): p for p in pins if isinstance(p, dict)}

        def change(doc, d):
            live, out, skipped = self._taken(d), [], []
            for key in keys:
                pin = agent_cards.pin_of(key)
                if pin is None:
                    continue
                was = doc['handed'].get(key)
                if pin in live or key in out or (was and not agent_cards.asked_since(was, by_id.get(pin))):
                    skipped.append(key)
                    continue
                doc['seq'] += 1
                doc['handed'][key] = {'n': doc['seq'], 'at': int(self._clock()), 'taken': None}
                out.append(key)
            return (out, skipped), bool(out), {agent_cards.pin_of(k) for k in out}
        return self._edit_cards(change)

    def take_back(self, key=None):
        """Дизайнер забирає віддану картку (`None` — усі), взяту агентом теж. → ключі."""
        def change(doc, d):
            gone = [k for k in doc['handed'] if key in (None, k)]
            for k in gone:
                del doc['handed'][k]
            return gone, bool(gone), set()
        return self._edit_cards(change)

    def take(self, ids, by, pins):
        """Зовнішній агент `by` (`{who, pid, pstart}`) бере піни: віддані на канвасі чи відкриті, про які дизайнер попросив у його вікні. Один пін
        дістається одному; повторне взяття тим самим — не відмова; іншому — лише вільний (`free_for_another`), і тримачем стає він. → `{'taken': [id], 'refused': {id: 'closed' | 'canvas' | 'taken'}}`."""
        by_id = {p.get('id'): p for p in pins if isinstance(p, dict)}

        def change(doc, d):
            busy, out, changed = self._taken(d), {'taken': [], 'refused': {}}, False
            for pid in ids:
                key, pin = f'local:{pid}', by_id.get(pid)
                entry = doc['handed'].get(key)
                mine = entry and entry['taken'] and entry['taken']['by']['who'] == by['who']
                if pin is None or is_resolved(pin) or not agent_cards.pin_of(key):
                    out['refused'][pid] = 'closed'
                elif pid in busy:
                    out['refused'][pid] = 'canvas'
                elif entry and entry['taken'] and not mine and not agent_cards.free_for_another(entry, pin):
                    out['refused'][pid] = 'taken'
                else:
                    if not entry:
                        doc['seq'] += 1
                        entry = doc['handed'][key] = {'n': doc['seq'], 'at': int(self._clock()), 'taken': None}
                    replies = agent_cards.agent_replies(pin)
                    if not mine or entry['taken']['replies'] != replies:          # новий тримач чи нова відповідь: записати
                        entry['taken'] = {'by': by, 'at': int(self._clock()), 'replies': replies}
                        changed = True
                    out['taken'].append(pid)
            return out, changed, set(out['taken'])
        return self._edit_cards(change)

    def drop_untaken(self):
        """Дизайнер перейшов у «Тут»: ще не взяті картки знову просто відкриті; взяті агент доробляє. → ключі."""
        def change(doc, d):
            gone = [k for k, v in doc['handed'].items() if not v['taken']]
            for k in gone:
                del doc['handed'][k]
            return gone, bool(gone), set()
        return self._edit_cards(change)

    def handed(self):
        """Віддані картки за порядком віддачі: `[{card, n, at, taken}]`."""
        with self._lock:
            return sorted(({'card': k, **v} for k, v in agent_cards.handed(self.task_dir).items()), key=lambda x: x['n'])

    def cancel_queued(self, sealed=(), chat=None):
        """× на рядку черги: піни повертаються в пачку, текст — дизайнерові. Бере ОСТАННІЙ `queued` хід, що не в `sealed` (хід, який уже стартує,
        — не те, що дизайнер щойно відправив); коли запечатані всі `queued`, — останній із них, як раніше. → `{'id', 'text', 'pins'}` | `None`."""
        with self._lock:
            d = self._load()
            live = [t for t in d['turns'] if t['state'] == 'queued' and not t.get('card') and chat in (None, t.get('chat'))]      # картку знімає `cancel_card`
            q = next((t for t in reversed(live) if t['id'] not in sealed), live[-1] if live else None)
            if q is None:
                return None
            d['turns'].remove(q)
            d['pending'] = [p for p in q['pins'] if p not in d['pending']] + d['pending']
            self._save(d)
            out = {'id': q['id'], 'text': q['text'], 'pins': list(q['pins'])}
            if q.get('command'):
                out['command'] = q['command']
            if q.get('context'):
                out['context'] = list(q['context'])          # чипи вертаються в композер разом із текстом
            return out

    def forget_chat(self, chat):
        """Розмову видаляють: з її ходів зникають текст і елементи з макета. Результати на піни лишаються — вони належать пінам; назва команди теж (це не слова дизайнера, а без неї
        хід стиснення став би «останньою пачкою» й сховав би її результати)."""
        with self._lock:
            d = self._load()
            mine = [t for t in d['turns'] if t.get('chat') == chat]
            for t in mine:
                t['text'] = ''
                t.pop('context', None)
            if mine:
                self._save(d)

    def _turn(self, d, tid):
        return next((t for t in d['turns'] if t['id'] == tid), None)

    def mark_running(self, tid, pin_texts=None):
        """Хід стартує: `queued` → `running`, піни, яких агент нині отримає, хешуються (`pin_texts` — `{id: текст}`) для «змінено після
        відправки». → хід (копія) | `None`, коли його вже нема (× на черзі встиг раніше: хід скасовано)."""
        with self._lock:
            d = self._load()
            t = self._turn(d, tid)
            if t is not None and t['state'] == 'queued':
                t['state'] = 'running'
                t['hashes'] = {p: text_hash(pin_texts[p]) for p in t['pins'] if isinstance(pin_texts, dict) and p in pin_texts}
                t['pid'], t['pstart'] = self._stamp()
                self._save(d)
            return dict(t) if t else None

    def get(self, tid):
        with self._lock:
            t = self._turn(self._load(), tid)
            return dict(t) if t else None

    def finish(self, tid, pins, outcome):
        """Кінець ходу. `pins` — поточні піни задачі (список обʼєктів); `outcome` — `done | cancelled | failed`. Результат на пін:
        закритий — `done`; останньою відповів агент — `question`; піна вже нема — `deleted`; інакше `back` (пін іде в пачку).
        Пін, текст якого змінили після відправки, — теж `back`. `pins` — `None`, коли файл пінів не прочитався (лише для ходу картки): нічого не
        «видалено», картка повертається з причиною `unreadable`. → хід (копія) з `state` і `results`."""
        unread = pins is None
        by_id = {p.get('id'): p for p in pins or () if isinstance(p, dict)}
        with self._lock:
            d = self._load()
            t = self._turn(d, tid)
            if t is None:
                return None
            res = {}
            for pid in t['pins']:
                pin = by_id.get(pid)
                if unread:
                    res[pid] = 'back'
                elif pin is None:
                    res[pid] = 'deleted'
                elif is_resolved(pin):
                    res[pid] = 'done'
                elif outcome == 'failed':
                    res[pid] = 'back'
                elif pid in t.get('hashes', {}) and t['hashes'][pid] != text_hash(pin.get('text')):
                    res[pid] = 'back'
                elif last_reply_is_agent(pin):
                    res[pid] = 'question'
                else:
                    res[pid] = 'back'
            t['results'] = res
            if t.get('card') and 'back' in res.values():
                edited = any(p in by_id and p in t.get('hashes', {}) and t['hashes'][p] != text_hash(by_id[p].get('text')) for p in t['pins'])
                t['reason'] = {'failed': 'failed', 'cancelled': 'stopped'}.get(outcome) or ('unreadable' if unread else 'edited' if edited else 'no-answer')
            if 'context' in t:
                t['context'] = agent_context.public(t['context'])     # закритий хід знімків не тримає
            if outcome == 'failed':
                t['state'] = 'failed'
            elif outcome == 'cancelled':
                t['state'] = 'cancelled'
            else:
                t['state'] = 'done' if all(v in ('done', 'question', 'deleted') for v in res.values()) else 'partial'
            back = [] if t.get('card') else [p for p, v in res.items() if v == 'back']      # картка сама повертається в перелік, не в чип чату
            d['pending'] = back + [p for p in d['pending'] if p not in back]
            self._save(d)
            return dict(t)

    def recover(self):
        """Старт канваса: ходи, що були `running` чи `queued`, — `failed`, піни — назад у пачку (процесів уже нема). Файл версії 1 нічого в пачку не повертає."""
        with self._lock:
            d = self._load()
            back, changed = [], False
            for t in d['turns']:
                if t['state'] in LIVE:
                    t['state'], t['results'] = 'failed', {p: 'back' for p in t['pins']}
                    if 'context' in t:
                        t['context'] = agent_context.public(t['context'])
                    if t.get('card'):
                        t['reason'] = 'restart'
                    elif d['v'] == VERSION:
                        back += t['pins']
                    changed = True
            if changed:
                d['pending'] = list(dict.fromkeys(back + d['pending']))
                self._save(d)
            return len(back)

    def edited(self, pins):
        """Піни живого ходу, текст яких змінили після відправки: `[id]`. Вони знову йдуть у пачку (хід лишає старий текст)."""
        by_id = {p.get('id'): p for p in pins if isinstance(p, dict)}
        with self._lock:
            d = self._load()
            out = []
            for t in self._live_turns(d):
                out += [i for i, h in t.get('hashes', {}).items() if i in by_id and h != text_hash(by_id[i].get('text'))]
            return out


# ---------- промпт ----------

def claimed(task_dir, alive=process_alive):
    """Піни, що вже веде агент канваса: у пачці чи в ході, що чекає або йде. Зовнішній агент їх не чіпає (`inBatch`), а три рядки стану
    не рахують їх «очікує». Лише читання файла (без `recover`). Хід, штампований процесом, якого вже нема (канвас упав), не тримає піни:
    інакше вони висіли б «захопленими» до наступного старту канваса."""
    store = BatchStore(task_dir, alive=alive)
    d = store.snapshot()
    ids = set(d['pending'])
    for t in store._live_turns(d):
        ids.update(t['pins'])
    return ids


def one(s, n):
    """Очищений рядок без жодного переносу: поле з файла піна (версія, тег, id) не підробить наступний пункт списку в промпті."""
    return ' '.join(agent_policy.clean_text(s, n).split())


def _target(pin):
    """`(itN, сторінка)` піна: з `meta.version` «15/me--welcome», інакше з `meta.url` (дзеркало `inbox.pin_target`); нема — `(None, None)`."""
    m = pin.get('meta') if isinstance(pin.get('meta'), dict) else {}
    v = str(m.get('version') or '')
    if '/' in v:
        n, page = v.split('/', 1)
        if n.isdigit():
            return f'it{n}', page
    try:
        q = parse_qs(urlparse(str(m.get('url') or '')).query)
    except ValueError:
        return None, None
    if q.get('it'):
        return q['it'][0], (q.get('page') or [''])[0]
    return None, None


class _FirstTag(HTMLParser):
    """Лише ПЕРШИЙ відкривальний тег: решта outerHTML — нащадки, не корінь (дзеркало `_FirstTag` з `bin/inbox.py`)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.attrs = None

    def handle_starttag(self, tag, attrs):
        if self.attrs is None:
            self.attrs = attrs


def root_selector(html):
    """Селектор кореневого елемента піна (`.a.b`) з `class` ПЕРШОГО тегу (дзеркало `inbox.root_selector`: розбір `html.parser`, а не регекс —
    значення атрибута в лапках може містити `>` чи `class=`)."""
    if not html or not isinstance(html, str):
        return ''
    parser = _FirstTag()
    try:
        parser.feed(html[:HTML_MAX])
    except Exception:  # noqa: BLE001 — зіпсований знімок не валить промпт
        return ''
    cls = next((v for k, v in (parser.attrs or []) if k == 'class'), None) or ''
    return ''.join('.' + c for c in cls.split() if c not in CL_OWN_CLASSES)


def _element(pin):
    fp = pin.get('fp') if isinstance(pin.get('fp'), dict) else {}
    tag, text = one(fp.get('tag') or '', 40), one(fp.get('text') or '', 60)
    snap = pin.get('htmlSnapshot') if isinstance(pin.get('htmlSnapshot'), dict) else {}
    classes = [c for c in root_selector(snap.get('outerHTML')).split('.') if c][:6]
    sel = ''.join('.' + c for c in classes if re.fullmatch(r'[\w:/-]{1,40}', c))
    if not tag and not text:
        return ''
    return 'element: ' + (tag or '?') + (f' {json.dumps(text, ensure_ascii=False)}' if text else '') + (f' (selector {sel})' if sel else '')


HEADER = ('Batch of {n} comment{s} from the designer. Do each one, then answer on its pin:\n'
          'call comment_resolve with a one-line summary when it is done, or comment_reply with a question when you need the designer.\n'
          'Never leave a pin without an answer.')


def quiet_mentions(s):
    """`claude` замінює `@шлях` у повідомленні вмістом локального файла — без інструмента, отже без картки дозволу й без хука. У всьому, що Deai складає не з
    набраного дизайнером, `@` стає `\\u0040`: у значенні JSON агент прочитає той самий знак, а згадки файла там нема. Кличуть на ГОТОВИЙ блок: нове поле не забудеш."""
    return s.replace('@', '\\u0040')


def _foreign(s):
    return {'type': 'text', 'text': quiet_mentions(s)}


#: Чого рендер сторінки не малює: агент не повинен читати порожнє місце на знімку як порожнє місце в макеті.
PICTURE_LIMITS = ('The pictures of the pins are renderings of the page: video, WebGL, embedded frames, images from other sites, '
                  'gradient text, CSS filters, background images behind an element and the faded opacity of its parents may be missing or wrong in them.')


def build_prompt(text, pins, *, page_name=lambda it, page: None, shots_dir=None, read_file=None, skills='', shots='blocks', context=()):
    """Вміст ОДНОГО рядка користувача stream-json: блоки `text` та `image`. Спершу (необов'язковий) рядок навичок простору — ПЕРШИМ блоком кожного
    ходу (`host.skills_line`: рядок навичок простору, вибраних у «Скілах»; порожній, коли нічого не вибрано), тоді текст дизайнера (як є, очищений), тоді один англійський блок з пронумерованими пінами,
    тоді зображення (знімки пінів: беремо перші `SHOTS_MAX` ІСНУЮЧИХ файлів, а не знімки перших `SHOTS_MAX` пінів). `shots='blocks'` — base64-блоки
    `image`; `shots='paths'` (запас, коли блоки не пройшли перевірку розміру й виду) — файл лишається в теці задачі, а в рядку піна стоїть шлях.
    У рядку піна — повний id, щоб агент відповідав саме йому. Текст піна — одним рядком у JSON-лапках: перенос рядка в ньому не підробить
    наступний пункт списку; решта полів піна (версія, тег, id) іде через `one`: без переносів узагалі. Ні тексту, ні пінів — `[]`
    (`Hub._start` такий хід не відправляє; один рядок навичок хід не робить)."""
    text = agent_policy.clean_text((text or '').strip(), USER_TEXT_MAX)
    if text.lstrip().startswith('/'):      # не команда з переліку, а починається з риски: попереду рядок, щоб CLI не виконав її (що він робить зі списком блоків, не відомо)
        text = FROM_DESIGNER + text
    elements = agent_context.prompt(list(context or ()))
    if not text and not pins and not elements:
        return []
    blocks = []
    skills = one(skills or '', SKILLS_LINE_MAX)
    if skills:
        blocks.append(_foreign(skills))
    if text:
        blocks.append({'type': 'text', 'text': text})
    shot_of = _shots(pins, shots_dir, read_file or _read_bytes)
    lines = [HEADER.format(n=len(pins), s='' if len(pins) == 1 else 's'), '']
    if shot_of:
        lines.insert(1, PICTURE_LIMITS)
    for i, pin in enumerate(pins, 1):
        meta = pin.get('meta') if isinstance(pin.get('meta'), dict) else {}
        seq = meta.get('seq')
        it, page = _target(pin)
        head = [f'{i}. Pin L{seq if isinstance(seq, (int, str)) and str(seq).isdigit() else "?"} (id {one(pin.get("id") or "", 64)})']
        if it:
            title = page_name(it, page)
            head.append(f'page {json.dumps(one(title, 80), ensure_ascii=False)} ({one(it, 20)} / {one(page, 80)})' if title
                        else f'page {one(it, 20)} / {one(page, 80)}')
        el = _element(pin)
        if el:
            head.append(el)
        lines.append(' · '.join(head))
        lines.append('   Request: ' + json.dumps(agent_policy.clean_text(pin.get('text') or '', PIN_TEXT_MAX), ensure_ascii=False))
        if shots == 'paths' and pin.get('id') in shot_of:
            lines.append(f'   Screenshot: {SHOTS_DIR_NAME}/{pin["id"]}.jpg')
    if pins:                  # лише текст дизайнера (чи всі піни видалено після відправки): блоку «Batch of 0 comments» не буде
        blocks.append(_foreign('\n'.join(lines)))
    if elements:
        blocks.append(_foreign(elements))
    if shots == 'blocks':
        for pin in pins:
            raw = shot_of.get(pin.get('id'))
            if raw is not None:
                blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg', 'data': base64.b64encode(raw).decode('ascii')}})
    return blocks


def _shots(pins, shots_dir, reader):
    """`{id піна: байти}` для перших `SHOTS_MAX` пінів, чий знімок існує й не більший за `SHOT_BYTES_MAX` (порядок пінів зберігається)."""
    out = {}
    if not shots_dir:
        return out
    for pin in pins:
        pid = pin.get('id')
        if len(out) >= SHOTS_MAX:
            break
        if not (isinstance(pid, str) and ID_RE.fullmatch(pid)):
            continue
        raw = reader(os.path.join(shots_dir, pid + '.jpg'))
        if raw and len(raw) <= SHOT_BYTES_MAX:
            out[pid] = raw
    return out


def _read_bytes(path):
    try:
        with open(path, 'rb') as f:
            return f.read(SHOT_BYTES_MAX + 1)
    except OSError:
        return None
