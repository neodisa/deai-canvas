"""Маршрути режиму агента `/api/agent/*` без HTTP-обгортки: охоронець, розбір тіла, виклики hub. serve.py лише звʼязує їх із сокетом (спека A4/A5/A8a). stdlib."""
import hmac
import secrets
import sys
import time
from urllib.parse import urlsplit

import agent_batch
import agent_bridge
import agent_events
import agent_hub
import agent_policy

#: Стеля тіла `POST /api/agent/*`: `serve.py` відмовляє 413 ДО читання тіла (`Content-Length`), тож тут лише число.
BODY_MAX = 64 * 1024
#: Стеля тіла `POST /api/agent/bridge`: міст дозволів (`bin/deai-permission-mcp.py`) сам обмежує рядок 20 МіБ, тож канвас приймає хоч стільки (413 тут
#: дав би мосту «відмова» на великий, але чесний запит). Лише цей маршрут; решта `/api/agent/*` — `BODY_MAX`.
BRIDGE_BODY_MAX = 20 * 1024 * 1024 + 4096
BRIDGE_PATH = '/api/agent/bridge'
#: Картинка ходу (C2): JPEG до 2 МіБ у base64. Друге й останнє виключення з `BODY_MAX`.
PICTURE_PATH = '/api/agent/picture'
PICTURE_BODY_MAX = 3 * 1024 * 1024
LOCAL_HOSTS = ('localhost', '127.0.0.1', '::1')
#: Модульні змінні, а не значення за замовчуванням аргументів: тест SSE скорочує їх, не чекаючи 15 с.
SSE_PING_S = 15.0
SSE_WAIT_S = 1.0
CODES = {'not-found': 404, 'no-chat': 404, 'busy': 409, 'limit': 429, 'empty': 400, 'bad-config': 400, 'bad-option': 400, 'bad-answer': 400,
         'bad-way': 400, 'bad-skill': 400, 'bad-hooks': 400, 'skills-full': 400, 'bad-context': 400, 'context-count': 400, 'context-element': 400, 'context-total': 400, 'bad-request': 400, 'runtime-not-ready': 409, 'updating': 409, 'process': 502, 'auth': 401,
         'stale': 409, 'too-large': 413, 'card-chat': 409, 'pins-unreadable': 503, 'bad-card': 400, 'no-card': 404, 'cards-unreadable': 503, 'cards-unwritable': 503, 'way-changed': 409, 'note-too-long': 400,
         'pin-unsaved': 503, 'team-unavailable': 503, 'team-one-at-a-time': 400, 'team-outside': 409}


def new_token():
    """32 випадкові байти (спека A3), у url-safe тексті."""
    return secrets.token_urlsafe(32)


def local_origin(value, port):
    """`Origin` чи `Referer` — лише `http://<локальний хост>:<порт цього канваса>` (як `_local_origin` у `serve.py`): сторінка з іншого локального
    порту, інша схема чи порожнє значення — ні."""
    if not value:
        return False
    try:
        u = urlsplit(value)
        return u.scheme == 'http' and (u.hostname or '').lower() in LOCAL_HOSTS and u.port == port
    except ValueError:
        return False


def guard(headers, token, port, *, stream=False, query_token=None):
    """Охоронець (A3, A8a): локальний Origin (чи, без нього, локальний Referer) + `Sec-Fetch-Site: same-origin` + `X-Deai-UI` = токен процесу.
    → `(True, None)` | `(False, код)`; коди — `foreign-origin` і `ui-token` (спека A6). Токен порівнюється як байти: не-ASCII значення не кидає
    винятку, а відмовляє. SSE (`EventSource`) не вміє заголовків: там токен іде в рядку запиту, решта перевірок ті самі."""
    get = lambda k: headers.get(k) or headers.get(k.lower()) or ''  # noqa: E731
    origin = get('Origin')
    if origin and not local_origin(origin, port):
        return False, 'foreign-origin'
    if not origin and not stream and not local_origin(get('Referer'), port):
        return False, 'foreign-origin'
    if get('Sec-Fetch-Site') != 'same-origin':
        return False, 'foreign-origin'
    given = query_token if stream else get('X-Deai-UI')
    if not given or not hmac.compare_digest(str(given).encode('utf-8', 'surrogatepass'), token.encode('utf-8')):
        return False, 'ui-token'
    return True, None


def _s(d, k, n=200):
    v = d.get(k)
    return v[:n] if isinstance(v, str) else ''


def post(hub, runtime, space, task, path, body):
    """POST `/api/agent/<path>` → `(status, dict)`. `HubError` → код стану."""
    try:
        return 200, _post(hub, runtime, space, task, path, body)
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code, 'detail': e.detail}


def _post(hub, runtime, space, task, path, b):
    chat = _s(b, 'chat', 64)
    if path == 'send':
        return {'turn': hub.send(space, task, _s(b, 'text', agent_batch.USER_TEXT_MAX), chat or None, **{k: b[k] for k in ('context', 'screen') if b.get(k) is not None})}
    if path == 'cards/send':
        return hub.send_cards(space, task, b.get('cards'), _s(b, 'mode', 32), _s(b, 'model', 64), _s(b, 'effort', 32), _s(b, 'note', agent_batch.USER_TEXT_MAX + 1), modes=b.get('modes'))   # довше за межу вузол відхиляє, а не ріже
    if path == 'cards/say':
        return hub.say(space, task, _s(b, 'card', 64), _s(b, 'text', agent_batch.USER_TEXT_MAX + 1), _s(b, 'id', 65), _s(b, 'author', 200),
                       _s(b, 'mode', 32), _s(b, 'model', 64), _s(b, 'effort', 32), modes=b.get('modes'))
    if path == 'cards/drop-note':
        return hub.drop_note(space, task, _s(b, 'card', 64))
    if path == 'cards/cancel':
        card = b.get('card')
        if (card is None) == (b.get('all') is not True):               # рівно одне: `card` або `all: true`
            raise agent_hub.HubError('bad-request')
        if card is not None and not isinstance(card, str):
            raise agent_hub.HubError('bad-request')
        return {'cancelled': hub.cancel_card(space, task, card)}
    if path == 'picture':
        return hub.picture(space, task, chat, _s(b, 'turn', 40), _s(b, 'side', 8), b.get('dataUrl'), b.get('meta'))
    if path == 'cancel':
        return {'cancelled': hub.cancel(space, task, chat or None)}
    if path == 'queue':
        if b.get('cancel') is not True:
            raise agent_hub.HubError('not-found')
        if b.get('chat') is not None and not isinstance(b['chat'], str):
            raise agent_hub.HubError('bad-request')
        return {'back': hub.cancel_queue(space, task, b.get('chat'))}
    if path == 'batch':
        for key in ('add', 'remove'):
            if key in b and not (isinstance(b[key], list) and all(isinstance(i, str) for i in b[key])):
                raise agent_hub.HubError('bad-request')              # не список імен пінів: 400, а не збій
        st = hub.store(hub._task_dir(space, task))
        if 'add' in b:
            return {'pending': st.add(b['add'], hub.host.read_pins(space, task))}
        if 'remove' in b:
            return {'pending': st.remove(b['remove'])}
        raise agent_hub.HubError('not-found')
    if path == 'chat':
        action = _s(b, 'action', 16)
        if action == 'new':
            return {'chat': hub.new_chat(space, task)}
        if action == 'open':
            return {'chat': hub.open_chat(space, task, chat)}
        if action == 'close':
            hub.close_chat(space, task, chat)
            return {}
        if action == 'delete':
            hub.delete_chat(space, task, chat)
            return {}
        raise agent_hub.HubError('not-found')
    if path == 'config':
        key = _s(b, 'configId', 32)
        return {'held': hub.config(space, task, chat, key, b.get('value') if key == 'always' else _s(b, 'value', 64))}
    if path == 'cards/team-again':
        return hub.reread_team(space, task)
    if path == 'cards/forget-always':
        return {'cleared': hub.forget_card_always(space, task)}
    if path == 'permission':
        hub.answer_permission(space, task, chat, _s(b, 'request', 64), _s(b, 'option', 32))
        return {}
    if path == 'answer':
        hub.answer_question(space, task, chat, _s(b, 'request', 64), _s(b, 'action', 16), b.get('answers') if isinstance(b.get('answers'), dict) else None)
        return {}
    raise agent_hub.HubError('not-found')


def bridge(hub, headers, body):
    """`POST /api/agent/bridge` → `(status, dict)`. Кличе міст дозволів процесу `claude` (НЕ браузер): тому охоронець UI-токена цей маршрут не стосується, а
    автентифікація — секрет чату (`X-Deai-Bridge-Secret`) і id чату (`X-Deai-Chat`). Запит блокується, доки дизайнер не відповість; «Стоп», закриття чату,
    вихід процесу й видалення чату його відпускають (`Chat`). Секрет не потрапляє ні в тіло відповіді, ні в журнал."""
    get = lambda k: headers.get(k) or headers.get(k.lower()) or ''  # noqa: E731
    chat_id = get('X-Deai-Chat')
    secret = get('X-Deai-Bridge-Secret')
    try:
        return 200, hub.bridge_ask(chat_id, secret, body)
    except agent_bridge.BadSecret:
        return 403, {'error': 'bridge-secret'}
    except agent_policy.PolicyError:
        return 400, {'error': 'bad-request'}
    except Exception as e:  # noqa: BLE001 — НЕ дозвіл: відповідь не 200, і міст трактує її як «відмову»; у журнал лише імʼя винятку
        print(f'agent: bridge failed ({type(e).__name__})', file=sys.stderr)
        return 500, {'error': 'bridge-error'}


def bridge_authorized(hub, headers):
    """Секрет мосту з двох заголовків підходить чату? `serve.py` питає це ДО читання тіла `POST /api/agent/bridge`: невпізнаний виклик не змушує канвас
    вичитувати до 20 МіБ. Саме рішення про запит лишається за `bridge()` (він перевіряє секрет ще раз)."""
    get = lambda k: headers.get(k) or headers.get(k.lower()) or ''  # noqa: E731
    return bool(hub.bridge_authorized(get('X-Deai-Chat'), get('X-Deai-Bridge-Secret')))


def post_way(hub, body):
    """`POST /api/agent/way {space, way}` (реєстр, без задачі) → `(status, dict)`."""
    try:
        return 200, {'way': hub.set_way(_s(body, 'space', 64), _s(body, 'way', 16))}
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code, 'detail': e.detail}


_MISSING = object()


def get_behaviour(hub, space):
    """`GET /api/agent/behaviour?space=` → `(status, {hooks, skills, found})` (A3a): вибір простору й що знайдено на машині."""
    try:
        return 200, hub.behaviour(space if isinstance(space, str) else '')
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code}


def post_behaviour(hub, body):
    """`POST /api/agent/behaviour {space, hooks?, skills?}` → `(status, {hooks, skills})`. Поле, якого нема в тілі, не міняється; поле зі значенням
    `null` чи хибного типу — відмова (`bad-hooks`, `bad-skill`); список, що не вміститься в рядок ходу цілим, — `skills-full`. Працює й під час оновлення
    (`begin_update`): пише лише `spaces.json` і нічого не стартує, тож `updating` тут не буває (свідомо)."""
    hooks, skills = body.get('hooks', _MISSING), body.get('skills', _MISSING)
    try:
        return 200, hub.set_behaviour(_s(body, 'space', 64), None if hooks is _MISSING else (hooks if hooks is not None else {}),
                                      None if skills is _MISSING else (skills if skills is not None else {}))
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code, 'detail': e.detail}


def get_turn(hub, space, task, chat, turn):
    """GET `/api/agent/turn?chat=&turn=` → `(status, dict)`: відбитки ходу (C2)."""
    try:
        return 200, hub.turn_stamps(space, task, chat, turn)
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code}


def get(hub, runtime, space, task, path, fresh=False, chat='', rev='', card=''):
    """GET `/api/agent/<path>` (крім `events`) → `(status, dict)`. `runtime?fresh=1` — повторна перевірка без кешу."""
    try:
        if path == 'runtime':
            state = runtime.snapshot(fresh=fresh)
            if fresh and hub is not None:          # «перевірити ще раз» — і перелік моделей
                hub.models_view(fresh=True)
            return 200, state
        if path == 'chats':
            return 200, {'chats': hub.chats(space, task), 'current': hub.current_chat(space, task), 'way': hub.way(space), 'commands': agent_events.opening_commands(),
                         'defaults': hub.new_chat_options(), 'models': hub.models_view(),
                         'ownCompactOff': hub.own_compaction_off(space)}   # B3a: меню «/» живе й до першого чату
        if path == 'batch':
            return 200, hub.batch_view(space, task)
        if path == 'cards':
            return 200, hub.cards_view(space, task, rev)
        if path == 'cards/chat':
            return 200, {'chat': hub.card_chat(space, task, card)}
        if path == 'asks':
            return 200, {'asks': hub.asks()}
        if path == 'context':
            return 200, hub.context_view(space, task, chat)
    except agent_hub.HubError as e:
        return CODES.get(e.code, 500), {'error': e.code}
    return 404, {'error': 'not-found'}


def _resume(ring, last_id):
    """Звідки продовжувати потік. `last_id` > 0 — перепідключення (`Last-Event-ID`); `None`/0 — свіжа вкладка. → `(reset, after)`.
    Свіжа вкладка отримує все, що тримає кільце. Перепідключення, яке кільце вже перекрило (чи клієнт «з майбутнього»: канвас перезапущено,
    і `seq` почався заново), — `reset`: UI скидає показане, далі те саме — усе, що тримає кільце."""
    if not (isinstance(last_id, int) and last_id > 0):
        return False, ring.head - 1
    if last_id > ring.last or ring.since(last_id) is None:
        return True, ring.head - 1
    return False, last_id


def last_event_id(raw):
    """`Last-Event-ID` → число чи `None`: лише ASCII-цифри, не довше 12 знаків (довге число й `²` не мусять ні падати, ні рахуватись)."""
    if isinstance(raw, str) and 0 < len(raw) <= 12 and raw.isascii() and raw.isdigit():
        return int(raw)
    return None


SKIPPED = b': skipped\n\n'


def _reset_frame(ring):
    """Кадр `reset` несе `id: head-1`, а не `last`: браузер запамʼятовує id останнього кадру, і перепідключення одразу після `reset` продовжило б ПІСЛЯ
    кінця кільця (чат лишився б порожнім). З `head-1` воно знову отримає все, що тримає кільце."""
    try:
        return agent_events.sse_frame({'seq': ring.head - 1, 'type': 'reset', 'head': ring.head, 'last': ring.last})
    except (ValueError, TypeError):
        return SKIPPED


def _config_frame(ring, after, current):
    """Кадр `config` із налаштуваннями на зараз (`current()`) з `id` останнього відданого кадру; нема чого сказати — `None`."""
    cfg = current()
    if not cfg:
        return None
    try:
        return agent_events.sse_frame(dict(cfg, type='config', seq=after, chat=ring.chat))
    except (ValueError, TypeError):
        return None


def stream(ring, last_id, stop, ping_s=None, wait_s=None, current=None):
    """Генератор байтів SSE. `reset` (див. `_resume`) — лише перепідключенню, що відстало; потім усе, що тримає кільце, і живий потік.
    `stop()` обриває цикл; `: ping` — коли `ping_s` (типово `SSE_PING_S`) нічого не надсилалось.

    `current` — налаштування чату на зараз. З ним минулі події `config` із кільця не повторюються (кнопка режиму показала б чужий режим, і натиск
    у цю мить пішов би з ним): замість них — один кадр після всього накопиченого. Живі зміни йдуть, як ішли."""
    ping_s = SSE_PING_S if ping_s is None else ping_s
    wait_s = SSE_WAIT_S if wait_s is None else wait_s
    reset, after = _resume(ring, last_id)
    if reset:
        yield _reset_frame(ring)
    evs = ring.since(after) or []
    last_sent = time.monotonic()
    past = current is not None                 # накопичене, а не живе: `config` звідти — минулий
    while not stop():
        for ev in evs:
            after = ev['seq']
            if current is not None and ev.get('type') == 'config' and (past or ev.get('replay')):
                continue
            try:
                frame = agent_events.sse_frame(ev)
            except (ValueError, TypeError):            # зіпсована подія в кільці пропускається, потік живе далі
                frame = SKIPPED
            yield frame
            last_sent = time.monotonic()
        if past:
            past = False
            frame = _config_frame(ring, after, current)
            if frame:
                yield frame
        if ring.wait(after, wait_s):
            evs = ring.since(after)
            if evs is None:                          # кільце перекрило клієнта, поки той чекав
                yield _reset_frame(ring)
                after = ring.head - 1
                evs = ring.since(after) or []
                past = current is not None
            continue
        evs = []
        if time.monotonic() - last_sent >= ping_s:
            last_sent = time.monotonic()
            yield agent_events.PING
