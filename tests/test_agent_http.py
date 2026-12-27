"""Режим агента по HTTP: токен UI в оболонці, охоронець маршрутів, відправка пачки → хід → результат, SSE, журнал без токена, стеля тіла, кінець
ходу, міст дозволів, зупинка при видаленні задачі, перезапуск і SIGTERM. Справжнього `claude` нема: `DEAI_AGENT_CLAUDE_CMD` (JSON-argv, лише в
ізольованому прогоні) веде на фальшивого `claude` з `tests/fixtures/claude/`."""
import http.client
import io
import json
import os
import signal
import socket
import subprocess
import shutil
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import serve  # noqa: E402
import agent_routes  # noqa: E402
import agent_runtime  # noqa: E402
import feedback  # noqa: E402
import scenarios  # noqa: E402
import spaces  # noqa: E402
import spaces_guard  # noqa: E402
import task_trash  # noqa: E402
import test_spaces_serve as base  # noqa: E402  (модуль, не клас: його тести тут не збираються вдруге)

_REAL = None
_SC = None
_SIGNALS = {}


def setUpModule():
    global _REAL, _SC
    _REAL = spaces_guard.snapshot()
    _SIGNALS.update({sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGHUP)})
    _SC = tempfile.mkdtemp(prefix='agent-http-sc-')


def tearDownModule():
    shutil.rmtree(_SC, True)
    spaces_guard.assert_untouched(_REAL)


def scenario(name):
    """Значення `DEAI_AGENT_CLAUDE_CMD`: фальшивий `claude` із цим сценарієм (A1: `scenarios.seam_argv`; прапори `claude` дописує бігун)."""
    return json.dumps(scenarios.seam_argv(scenarios.write_scenario(_SC, name), os.path.join(_SC, name + '.log')))


def wait_for(pred, timeout=10.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        v = pred()
        if v:
            return v
        time.sleep(0.05)
    return None


class Stderr:
    """Збирає stderr процесу на час тесту (потоки сервера пишуть у той самий `sys.stderr`)."""

    def __init__(self, case):
        self.buf = io.StringIO()
        p = mock.patch.object(sys, 'stderr', self.buf)
        p.start()
        case.addCleanup(p.stop)

    def text(self):
        return self.buf.getvalue()


class Http(base.Fixture):
    """Сервер у процесі (фікстура `test_spaces_serve`) + помічники: запит із токеном, оболонка, потік, чистий стан агента."""

    def setUp(self):
        super().setUp()
        self.addCleanup(self._reset)
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('turn_text')
        serve._AGENT = None
        for f in (os.path.join(self.a_dir, '.dc-agent-batch.json'), os.path.join(self.x_dir, '.dc-agent-batch.json'),
                  os.path.join(spaces.home(), 'agent', 'chats.json')):      # теки класу спільні для тестів: кожен тест починає з чистої пачки й списку чатів
            if os.path.exists(f):
                os.remove(f)
        self.hdr = {'Origin': self.base, 'Sec-Fetch-Site': 'same-origin', 'X-Deai-UI': serve.UI_TOKEN}
        self.document = {'Sec-Fetch-Dest': 'document'}

    def _reset(self):
        leaked = {sig: signal.getsignal(sig) for sig in _SIGNALS if signal.getsignal(sig) != _SIGNALS[sig]}
        for sig in leaked:
            signal.signal(sig, _SIGNALS[sig])          # спершу повертаємо: одна витічка не тягне наступні тести
        hub = serve._AGENT
        real = hub is not None and not isinstance(hub, mock.Mock)
        mine = {'agent-events-' + i for i in hub._entries} | {'agent-release', 'agent-open'} if real else set()
        maint = hub._maint if real else None      # потік обслуговування саме ЦЬОГО хаба (за іменем побачили б хаби, які тест підмінив і не вимкнув)
        if real:
            hub.shutdown()
        serve._AGENT = None
        serve._AGENT_DOWN = False
        serve._IDLE_UPDATE.update(state='none', code=None)      # стан відкладеного оновлення — модульна змінна: наступний тест починає з чистого
        os.environ.pop('DEAI_AGENT_CLAUDE_CMD', None)
        if real:         # пізня подія чату не має пережити тест: вона нарахувала б синк (і зламала б підміни) вже в наступному
            self.assertTrue(wait_for(lambda: not [t for t in threading.enumerate() if t.name in mine or t.name == 'agent-start' or t is maint], 5), 'потоки хабу пережили вимкнення')
        self.assertFalse(leaked, 'тест залишив SIGTERM/SIGHUP зміненими: діти наступних тестів успадкували б SIG_IGN')

    def _drop_hub(self):
        """Підміна вузла посеред тесту: справжній поточний хаб спершу вимикається (інакше його потік обслуговування й процеси лишились б жити), потім `None`."""
        hub = serve._AGENT
        if hub is not None and not isinstance(hub, mock.Mock):
            hub.shutdown()
        serve._AGENT = None

    def call(self, method, path, body=None, headers=None):
        h = dict(self.hdr if headers is None else headers)
        h['Content-Type'] = 'application/json'
        req = urllib.request.Request(self.base + path, method=method, headers=h, data=json.dumps(body or {}).encode() if method == 'POST' else None)
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode() or '{}')

    def last(self):
        st, d = self.call('GET', '/t/a/api/agent/batch')
        return d.get('last')

    def shell(self, path='/app/', headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('GET', path, headers=headers or {})
        r = conn.getresponse()
        return r, r.read().decode()

    def stream(self, chat, token=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        hdr = {'Origin': self.base, 'Sec-Fetch-Site': 'same-origin', **(headers or {})}
        conn.request('GET', f'/t/a/api/agent/events?chat={chat}&token={serve.UI_TOKEN if token is None else token}', headers=hdr)
        self.addCleanup(conn.close)
        return conn, conn.getresponse()

    def turn_chat(self):
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        wait_for(self.last)
        return self.call('GET', '/t/a/api/agent/chats')[1]['current']

    def push_world(self, settings=True, over=None):
        """Підміни `ai_commit`, `vcs_task` й `autosync`: жодного git і жодної мережі."""
        mod, ctx, legacy, target = object(), {'settings': {'autosync': settings}}, None, {'repo': 'r'}
        order = []
        seen = {}
        patches = {
            'ai_commit': mock.Mock(side_effect=lambda t: order.append('ai') or {'it': 'it1', 'sha': 'abc'}),
            'vcs_task': mock.Mock(side_effect=lambda i, t: seen.update(space=spaces.request_space_id()) or (mod, ctx, legacy, target)),
            'autosync': mock.Mock(side_effect=lambda i, t, gl, vcs=None: order.append('push') or {'ok': True, 'changed': True, 'synced': True}),
        }
        patches.update(over or {})
        for k, v in patches.items():
            p = mock.patch.object(serve, k, v)
            p.start()
            self.addCleanup(p.stop)
        return patches, order, seen


class AgentHttp(Http):
    # ---------- оболонка й охоронець ----------

    def test_shell_carries_the_ui_token_for_a_browser_navigation_only(self):
        r, html = self.shell(headers=self.document)
        self.assertIn(f'<meta name="deai-ui" content="{serve.UI_TOKEN}">', html)
        self.assertEqual(r.getheader('Cache-Control'), 'no-store')
        self.assertEqual(r.getheader('X-Frame-Options'), 'DENY')
        for dest in (None, 'empty', 'iframe', 'script'):         # `curl`, `fetch`, рамка, скрипт агента: токена нема
            r, html = self.shell(headers={'Sec-Fetch-Dest': dest} if dest else {})
            self.assertEqual(r.status, 200)
            self.assertNotIn('deai-ui', html, dest)

    def test_no_worker_script_for_the_root_or_the_app_on_127(self):
        """Заголовок `Service-Worker: script` несе лише браузер, коли реєструє воркер. Найширший його обсяг — тека скрипта."""
        for rel in ('w.js', os.path.join('own', 'w.js')):
            p = os.path.join(self.a_dir, 'iterations', 'it1', rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'w', encoding='utf-8') as f:
                f.write('self.x = 1')

        def get(path, host='127.0.0.1', worker=True):
            conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
            head = {'Host': f'{host}:{self.port}', 'Referer': f'http://{host}:{self.port}/t/a/it-assets/it1/main/index.html'}
            if worker:
                head['Service-Worker'] = 'script'
            conn.request('GET', path, headers=head)
            r = conn.getresponse()
            r.read()
            self.assertIsNone(r.getheader('Service-Worker-Allowed'), path)      # ширшого за теку обсягу прототипові не дає ніщо
            return r.status

        for path in ('/w.js', '/w.js?v=1', '//w.js', '/%77.js', '/own/../w.js', '/own%2F..%2Fw.js', '/app/w.js', '/app//w.js', '/%61pp/w.js', '//app/w.js',
                     '/app%2Fw.js', '/t/a/w.js',
                     '/w.js?x=/y/z', '/t/a//w.js'):      # коса в запиті не робить скрипт «глибшим»; подвійна коса лишається після зняття префікса
            self.assertEqual(get(path), 403, path)
        self.assertEqual(get('/w.js', worker=False), 200, 'той самий файл без реєстрації воркера віддається')
        self.assertEqual(get('/w.js', host='localhost'), 200, 'на localhost прототип і так свого походження')
        for path in ('/app/sw.js', '/app/sw.js?v=2', '/it-assets/it1/w.js', '/t/a/it-assets/it1/w.js', '/own/w.js'):
            self.assertEqual(get(path), 200, path)
        for name in os.listdir(os.path.join(os.path.dirname(serve.__file__))):
            if name.endswith('.py'):
                with open(os.path.join(os.path.dirname(serve.__file__), name), encoding='utf-8') as f:
                    self.assertNotIn("'Service-Worker-Allowed'", f.read(), name)

    def test_app_without_the_slash_is_not_served_as_the_shell(self):
        r, html = self.shell('/app', headers=self.document)        # відносні адреси оболонки зламались би: лише `/app/` і `/app/index.html`
        self.assertNotIn('deai-ui', html)
        self.assertIsNone(r.getheader('X-Frame-Options'))
        r, html = self.shell('/app/index.html', headers=self.document)
        self.assertIn('deai-ui', html)

    def test_post_without_token_is_403(self):
        h = {k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {'add': ['c-1']}, h), (403, {'ok': False, 'error': 'ui-token'}))

    def test_post_with_wrong_token_is_403(self):
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {'add': ['c-1']}, dict(self.hdr, **{'X-Deai-UI': 'nope'}))[0], 403)

    def test_a_non_ascii_token_header_is_a_403_not_a_crash(self):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('POST', '/t/a/api/agent/batch', b'{}', dict(self.hdr, **{'X-Deai-UI': 'töken', 'Content-Type': 'application/json'}))
        r = conn.getresponse()
        self.assertEqual((r.status, json.loads(r.read())['error']), (403, 'ui-token'))

    def test_post_from_foreign_origin_is_403_with_the_stable_code(self):
        for path in ('/t/a/api/agent/batch', '/api/agent/way', '/api/agent/bridge'):
            self.assertEqual(self.call('POST', path, {}, dict(self.hdr, Origin='https://evil.example')), (403, {'ok': False, 'error': 'foreign-origin'}), path)
        self.assertEqual(self.call('POST', '/api/task-switch', {}, dict(self.hdr, Origin='https://evil.example'))[1]['error'], 'foreign origin')   # решта — як досі

    def test_post_from_another_local_port_is_403(self):
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {}, dict(self.hdr, Origin='http://127.0.0.1:1'))[1]['error'], 'foreign-origin')

    def test_cross_site_fetch_is_403(self):
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {}, dict(self.hdr, **{'Sec-Fetch-Site': 'cross-site'}))[0], 403)

    def test_get_without_fetch_site_is_403(self):
        h = {k: v for k, v in self.hdr.items() if k != 'Sec-Fetch-Site'}
        self.assertEqual(self.call('GET', '/api/agent/runtime', headers=h)[0], 403)

    def test_the_picture_route_has_its_own_ceiling(self):
        """Картинка ходу — сотні КіБ: її маршрут приймає до `PICTURE_BODY_MAX`, решта — ні."""
        big = {'dataUrl': 'x' * (serve.AGENT_BODY_MAX * 4)}
        self.assertNotEqual(self.call('POST', '/t/a/api/agent/picture', big)[0], 413)
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.putrequest('POST', '/t/a/api/agent/picture')
        for k, v in dict(self.hdr, **{'Content-Type': 'application/json', 'Content-Length': str(agent_routes.PICTURE_BODY_MAX + 1)}).items():
            conn.putheader(k, v)
        conn.endheaders()
        self.assertEqual(conn.getresponse().status, 413)

    def test_a_picture_without_the_token_is_refused_before_its_body_is_read(self):
        """Токен — раніше за тіло: невпізнаний виклик не змушує вичитувати 3 МіБ (тіла тут не шлемо взагалі)."""
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.putrequest('POST', '/t/a/api/agent/picture')
        for k, v in dict({k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}, **{'Content-Type': 'application/json', 'Content-Length': str(agent_routes.PICTURE_BODY_MAX)}).items():
            conn.putheader(k, v)
        conn.endheaders()
        r = conn.getresponse()
        self.assertEqual((r.status, json.loads(r.read())['error']), (403, 'ui-token'))

    def test_the_page_for_a_picture_is_the_bare_mockup_with_the_guard_first(self):
        """`bare=1&shot=1`: жодного шару чи інспектора, охоронець кадру раніше за будь-який скрипт сторінки; без `bare` прапорець не діє."""
        def body(query):
            conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
            conn.request('GET', '/t/a/commented?' + query)
            r = conn.getresponse()
            return r.status, r.read().decode('utf-8')
        st, html = body('it=it1&page=main&bare=1&shot=1')
        self.assertEqual(st, 200)
        self.assertTrue(html[html.index('<script'):].startswith('<script>/* Охоронець'), 'перший скрипт сторінки — охоронець')
        self.assertNotIn('comment-layer', html)
        for part in ('this.muted = true', 'A.prototype.resume', 'w.name = \'\';', 'H.pushState = H.replaceState', 'w.__dcPause'):      # охоронець — увесь файл
            self.assertIn(part, html)
        driver = '<script type="module" src="/app/shot-driver.js"></script>'
        self.assertIn('})(window);\n</script>' + driver, html, 'водій — одразу після охоронця')
        self.assertNotIn(driver, body('it=it1&page=main&bare=1')[1])

        def framers(path):
            conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
            conn.request('GET', path)
            r = conn.getresponse()
            r.read()
            return r.status, r.getheader('Content-Security-Policy')
        only = f'frame-ancestors http://localhost:{self.port}'
        # Сторінка знімка ще й не вантажить вкладених сторінок: вони забирали б набір у дизайнера й ходили б на чужі сервери вдруге.
        self.assertEqual(framers('/t/a/commented?it=it1&page=main&bare=1&shot=1'), (200, f"{only}; frame-src 'none'; object-src 'none'"),
                         'кадр вставить лише оболонка на localhost')
        self.assertEqual(framers('/app/shot-room.html'), (200, only))
        self.assertEqual(framers('/app/shot-hold.html'), (200, f"default-src 'none'; {only}"), 'тримач: лише для оболонки на localhost, і нічого в собі не виконує')
        for path in ('/t/a/commented?it=it1&page=main&bare=1', '/commented?it=it1&page=main', '/app/shot-room.js'):
            self.assertEqual(framers(path), (200, None), path)
        self.assertNotIn('__dcChanged', body('it=it1&page=main&bare=1')[1])
        self.assertNotIn('__dcChanged', body('it=it1&page=main&shot=1')[1])
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)       # сторінка з шаром (поточна задача): прапорець без `bare` не діє
        conn.request('GET', '/commented?it=it1&page=main&shot=1')
        r = conn.getresponse()
        layered = r.read().decode('utf-8')
        self.assertEqual(r.status, 200)
        self.assertIn('comment-layer', layered)
        self.assertNotIn('__dcChanged', layered)
        # Охоронець — одразу після доктайпу НА ПОЧАТКУ документа (чи на самому початку): тегів не шукаємо, тож ні коментар, ні атрибут, ні рядок скрипта його не зіб'ють.
        for lead, rest in (('<!DOCTYPE html>', '<html><head lang="x"><script>p()</script></head><body><header></header></body></html>'),
                           ('<!doctype html>', '<!-- <head> --><html><head></head><body><script>p()</script></body></html>'),
                           ('\ufeff\n <!-- <!doctype x> <script> --> <!DOCTYPE html>', '<html><body></body></html>'),
                           ('<?xml version="1.0"?>\n<!x></ y></><!--><!---><!-- a --!><!DOCTYPE html>', '<html></html>'),
                           ('<!DOCTYPE html>', '<html lang="uk" class="dark"><body data-t="<head>"><script>var s = "<head><!-- <script>"</script></body></html>'),
                           ('', '<html><body><header></header><script src="a.js"></script></body></html>'),
                           ('', '<!-- <!doctype html> --><p>p</p>'),
                           ('\ufeff', '<html></html>'),
                           ('', '\xa0<!DOCTYPE html><p></p>'),                      # NBSP — для парсера вже текст, доктайп після нього не діє
                           ('', '<p></p><!DOCTYPE html>'),
                           ('', '</p><!DOCTYPE html>')):                             # справжній тег-закриття: доктайп після нього теж не діє
            out = serve._with_shot_guard(lead + rest)
            self.assertTrue(out.startswith(lead + '<script>/* Охоронець'), repr(out[:120]))
            self.assertTrue(out.endswith('</script>' + rest), repr(rest))
        os.makedirs(os.path.join(self.a_dir, '.dc-local-shots'), exist_ok=True)      # картинка картки читається з теки ЗАДАЧІ з адреси
        with open(os.path.join(self.a_dir, '.dc-local-shots', 'chg-t-000000000001-b.jpg'), 'wb') as f:
            f.write(b'\xff\xd8\xff')
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('GET', '/t/a/api/local-shots/chg-t-000000000001-b.jpg')
        r = conn.getresponse()
        self.assertEqual((r.status, r.read()), (200, b'\xff\xd8\xff'))

    def test_body_over_the_cap_is_413(self):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        body = b'{"text":"' + b'x' * (serve.AGENT_BODY_MAX + 10) + b'"}'
        conn.request('POST', '/t/a/api/agent/send', body, dict(self.hdr, **{'Content-Type': 'application/json'}))
        self.assertEqual(conn.getresponse().status, 413)

    # ---------- тіло POST: лише обʼєкт ----------

    def raw_post(self, path, raw):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('POST', path, raw, dict(self.hdr, **{'Content-Type': 'application/json'}))
        r = conn.getresponse()
        out = r.read().decode()
        conn.close()
        return r.status, (json.loads(out) if out else {})

    def test_every_agent_post_refuses_a_json_body_that_is_not_an_object_before_any_route_runs(self):
        serve._agent(self.port)
        hub = serve.agent_hub.Hub
        routes = (('/t/a/api/agent/send', 'send'), ('/t/a/api/agent/batch', 'store'), ('/t/a/api/agent/chat', 'new_chat'),
                  ('/t/a/api/agent/cancel', 'cancel'), ('/api/agent/way', 'set_way'))
        for path, name in routes:
            with mock.patch.object(hub, name) as called:
                for raw in (b'[]', b'"x"', b'1', b'null'):
                    st, d = self.raw_post(path, raw)
                    self.assertEqual((st, d.get('error')), (400, 'bad-request'), (path, raw))
                called.assert_not_called()

    # ---------- пачка й хід ----------

    def test_a_batch_body_with_junk_is_a_json_400_not_a_dropped_connection(self):
        for body in ({'remove': [{}]}, {'remove': [['x']]}, {'remove': 'c-1'}, {'add': [1]}):
            st, d = self.call('POST', '/t/a/api/agent/batch', body)
            self.assertEqual((st, d['error']), (400, 'bad-request'), body)
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {'add': ['c-1']})[1]['pending'], ['c-1'])

    def test_an_unexpected_failure_in_a_route_is_a_json_500_and_only_its_type_is_logged(self):
        err = Stderr(self)
        with mock.patch.object(serve.agent_hub.Hub, 'send', side_effect=RuntimeError('SECRET-TEXT')):
            st, d = self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertEqual((st, d['error']), (500, 'agent-error'))
        self.assertIn('route failed (RuntimeError)', err.text())
        self.assertNotIn('SECRET-TEXT', err.text())
        with mock.patch.object(serve.agent_hub.Hub, 'asks', side_effect=RuntimeError('SECRET-TEXT')):
            st, d = self.call('GET', '/api/agent/asks')                      # читання теж: JSON, а не обірване зʼєднання
        self.assertEqual((st, d['error']), (500, 'agent-error'))
        self.assertNotIn('SECRET-TEXT', err.text())

    def test_a_registry_failure_keeps_its_central_code_and_other_failures_are_a_500(self):
        err = spaces.SpacesError('spaces-unreadable', '/x/y')
        with mock.patch.object(serve.agent_host.CanvasHost, 'task_dir', side_effect=err):
            st, d = self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
            st2, d2 = self.call('GET', '/t/a/api/agent/batch')
        self.assertEqual((st, d['code']), (503, 'spaces-unreadable'))
        self.assertEqual((st2, d2['code']), (503, 'spaces-unreadable'))

    def test_runtime_is_ready_through_the_test_seam(self):
        st, d = self.call('GET', '/api/agent/runtime')
        self.assertEqual((st, d['ready']), (200, True))

    def test_batch_send_turn_result(self):
        self.assertEqual(self.call('POST', '/t/a/api/agent/batch', {'add': ['c-1']})[1]['pending'], ['c-1'])
        st, d = self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertEqual(st, 200)
        last = wait_for(self.last)
        self.assertIsNotNone(last)
        self.assertIn(last['state'], ('done', 'partial'))
        self.assertEqual(last['results'], {'c-1': 'deleted'})        # піна c-1 у задачі нема: результат чесний, а не «done»

    def test_chats_listed_after_send(self):
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        wait_for(self.last)
        st, d = self.call('GET', '/t/a/api/agent/chats')
        self.assertEqual(len(d['chats']), 1)

    def test_agent_files_never_enter_task_commits(self):
        self.assertIn('.dc-agent-batch.json', serve.TASK_IGNORE)

    # ---------- потік подій ----------

    def test_events_stream_needs_token_in_query_and_replays(self):
        chat = self.turn_chat()
        self.assertEqual(self.stream(chat, token='bad')[1].status, 403)
        conn, r = self.stream(chat)
        self.assertEqual((r.status, r.getheader('Content-Type')), (200, 'text/event-stream; charset=utf-8'))
        self.assertTrue((r.fp.readline() + r.fp.readline()).startswith(b'id: 1\n'))

    def test_last_event_id_resumes_after_that_event(self):
        chat = self.turn_chat()
        conn, r = self.stream(chat, headers={'Last-Event-ID': '2'})
        self.assertTrue(r.fp.readline().startswith(b'id: 3\n'))

    def test_a_last_event_id_from_the_future_gets_a_reset(self):
        chat = self.turn_chat()
        conn, r = self.stream(chat, headers={'Last-Event-ID': '99999'})
        self.assertIn(b'event: reset', r.fp.readline() + r.fp.readline())

    def test_a_hostile_last_event_id_is_a_fresh_start_not_a_crash(self):
        chat = self.turn_chat()
        for value in ('9' * 5000, '²', 'abc'):
            conn, r = self.stream(chat, headers={'Last-Event-ID': value})
            self.assertEqual(r.status, 200, value[:10])
            self.assertTrue(r.fp.readline().startswith(b'id: 1\n'), value[:10])

    def test_a_closed_tab_ends_the_stream_quietly(self):
        err = Stderr(self)
        chat = self.turn_chat()
        # чужі потоки-обробники (сервери інших тестів цього процесу) не рахуємо: лише ті, що зʼявилися після цієї точки
        serving = lambda t: getattr(getattr(t, '_target', None), '__name__', '') == 'process_request_thread'  # noqa: E731 — імʼя потоку в Python 3.9 цілі не називає
        before = [t for t in threading.enumerate() if serving(t)]       # самі обʼєкти: ідентифікатор потоку може повторитись
        handlers = lambda: sum(1 for t in threading.enumerate() if serving(t) and t not in before)  # noqa: E731
        self.assertTrue(wait_for(lambda: handlers() == 0, 5))        # усі попередні запити цього сервера відпрацювали
        with mock.patch.object(agent_routes, 'SSE_PING_S', 0.05), mock.patch.object(agent_routes, 'SSE_WAIT_S', 0.05):
            s = socket.create_connection(('127.0.0.1', self.port), timeout=5)
            s.sendall((f'GET /t/a/api/agent/events?chat={chat}&token={serve.UI_TOKEN} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n'
                       f'Origin: {self.base}\r\nSec-Fetch-Site: same-origin\r\n\r\n').encode())
            self.assertIn(b'200', s.recv(256))
            self.assertTrue(wait_for(lambda: handlers() == 1, 5), 'потік тримає один потік-обробник')
            s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, b'\x01\x00\x00\x00\x00\x00\x00\x00')      # RST: вкладку «убито», а не закрито чемно
            s.close()
            self.assertTrue(wait_for(lambda: handlers() == 0, 5), 'потік-обробник вийшов, а не завис на мертвому сокеті')
        self.assertNotIn('Traceback', err.text())

    def test_the_access_log_and_error_ring_never_hold_the_token(self):
        err = Stderr(self)
        chat = self.turn_chat()
        conn, r = self.stream(chat, token='SECRET-token-1')
        self.assertEqual(r.status, 403)
        conn, r = self.stream(chat)
        r.fp.readline()
        log = err.text()
        self.assertIn('token=REDACTED', log)
        self.assertNotIn('SECRET-token-1', log)
        self.assertNotIn(serve.UI_TOKEN, log)
        self.assertNotIn('SECRET', feedback.route_of('/t/a/api/agent/events?chat=c&token=SECRET'))

    def test_the_stream_ends_when_the_hub_is_shut_down(self):
        chat = self.turn_chat()
        conn, r = self.stream(chat)
        r.fp.readline()
        serve._AGENT.shutdown()
        self.assertEqual(r.fp.read().count(b'event: reset'), 0)        # дочитали до кінця потоку: обробник повернувся (інакше таймаут сокета)

    # ---------- системний промпт ----------

    def test_the_agent_guide_text_is_the_live_guide_of_the_space(self):
        text = serve._agent_guide_text(self.p_id)
        self.assertTrue(text.startswith('# Deai Canvas — live agent guide'))
        self.assertIn('"P"', text)                                      # простір названо його іменем
        self.assertEqual(serve._agent_guide_text('ghost'), '')

    # ---------- кінець ходу: коміт AI й пуш ----------

    def test_turn_end_sync_commits_then_pushes_for_the_turns_space_and_task(self):
        patches, order, seen = self.push_world()
        out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual(order, ['ai', 'push'])
        self.assertEqual((out['changed'], out['ai']['sha']), (True, 'abc'))
        self.assertEqual(seen['space'], self.p_id)                    # простір ходу, а не відкритий на екрані
        self.assertEqual(patches['autosync'].call_args.args[:2], ('x', {'dir': self.x_dir}))
        self.assertIsNone(spaces.request_space_id())                  # простір запиту відновлено

    def test_turn_end_sync_with_autosync_off_commits_but_does_not_push(self):
        patches, order, _ = self.push_world(settings=False)
        out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual((order, out['reason']), (['ai'], 'autosync-off'))
        patches['autosync'].assert_not_called()

    def test_turn_end_sync_without_a_gitlab_role_is_quiet(self):
        self.push_world(over={'vcs_task': mock.Mock(side_effect=serve.VcsError('no-role', 'x'))})
        self.assertEqual(serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)['reason'], 'no-gitlab')

    def test_a_failing_push_never_raises_and_logs_only_the_exception_name(self):
        err = Stderr(self)
        self.push_world(over={'autosync': mock.Mock(side_effect=RuntimeError('boom /secret/path'))})
        out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual((out['reason'], out['changed']), ('error', False))
        self.assertIn('RuntimeError', err.text())
        self.assertNotIn('secret', err.text())

    def test_a_failing_ai_commit_does_not_stop_the_push_and_logs_only_the_name(self):
        err = Stderr(self)
        patches, order, _ = self.push_world(over={'ai_commit': mock.Mock(side_effect=OSError('disk /secret/path'))})
        out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertIsNone(out['ai'])
        self.assertEqual(order, ['push'])
        self.assertIn('OSError', err.text())
        self.assertNotIn('secret', err.text())

    def test_a_space_failure_inside_the_sync_is_swallowed(self):
        err = Stderr(self)
        self.push_world(over={'vcs_task': mock.Mock(side_effect=spaces.SpacesError('x', 'p'))})
        self.assertIsNone(serve._autosync_task('x', {'dir': self.x_dir}, self.p_id))
        self.assertIn('SpacesError', err.text())

    # ---------- кінець ходу: командний дашборд (останній крок `/api/autosync`) ----------

    def dashboard_world(self, no_overview=False):
        """Дашборд без Supabase і без процесів: роль `dashboard` «є», запуск синку лише записується (ключ, аргументи CLI)."""
        calls = []
        for obj, name, val in ((serve, '_overview_launch', lambda key, target: calls.append((key, target))),
                               (serve, '_shared_module', lambda sp, prov: False),
                               (serve.deai_modules, 'provider', lambda role, *a, **k: object())):
            p = mock.patch.object(obj, name, val)
            p.start()
            self.addCleanup(p.stop)
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        if no_overview:
            os.environ['DC_NO_OVERVIEW'] = '1'
        else:
            os.environ.pop('DC_NO_OVERVIEW', None)
        return calls

    def test_turn_end_sync_launches_one_dashboard_sync_for_the_turns_space(self):
        calls = self.dashboard_world()
        self.push_world()
        self.assertIsNone(spaces.request_space_id())                  # на екрані інший простір (чи жодного): синк усе одно ПРОСТОРУ ХОДУ
        serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual(calls, [(self.p_id, ['--space', self.p_id])])

    def test_turn_end_sync_launches_no_dashboard_sync_when_nothing_changed_or_it_is_switched_off(self):
        calls = self.dashboard_world()
        self.push_world(over={'autosync': mock.Mock(return_value={'ok': True, 'changed': False, 'synced': True})})
        serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.push_world(settings=False)                               # автосинк вимкнено: пушу нема, тож і дашборду нема чого показувати
        serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual(calls, [])
        calls = self.dashboard_world(no_overview=True)                # `DC_NO_OVERVIEW` — тиша, хоч би що змінилось
        self.push_world()
        out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual((out['changed'], calls), (True, []))

    def test_a_failing_dashboard_launch_does_not_lose_the_sync_result(self):
        err = Stderr(self)
        self.dashboard_world()
        self.push_world()

        def boom(key, target):
            raise RuntimeError('boom /secret/path')
        with mock.patch.object(serve, '_overview_launch', boom):
            out = serve._autosync_task('x', {'dir': self.x_dir}, self.p_id)
        self.assertEqual((out['changed'], out['ai']['sha']), (True, 'abc'))
        self.assertIn('RuntimeError', err.text())
        self.assertNotIn('secret', err.text())

    def test_the_route_still_syncs_the_dashboard_exactly_once(self):
        calls = self.dashboard_world()
        self.push_world()
        st, body = self.call('POST', '/t/a/api/autosync', {})
        self.assertEqual((st, body.get('changed')), (200, True))
        self.assertEqual(len(calls), 1)

    def test_the_dashboard_sync_of_a_given_space_does_not_depend_on_the_request_space(self):
        calls = self.dashboard_world()
        self.assertIsNone(spaces.request_space_id())
        serve._overview_sync_space(self.p_id)
        self.assertEqual(calls, [(self.p_id, ['--space', self.p_id])])
        self.assertIsNone(spaces.request_space_id())                  # простір запиту відновлено

    def test_the_handler_method_stays_a_thin_wrapper_that_does_not_need_a_request(self):
        with mock.patch.object(serve, '_overview_sync_space') as inner:
            serve.Handler._overview_sync(None)                        # так її кличуть зовнішні заглушки й тести дашборда
        inner.assert_called_once_with()

    # ---------- видалення задачі, перезапуск, вихід ----------

    def test_deleting_a_task_stops_its_agent_before_the_trash(self):
        order = []
        serve._AGENT = mock.Mock()
        serve._AGENT.stop_task.side_effect = lambda *a, **k: order.append('stop')
        with mock.patch.object(serve.task_trash, 'delete', side_effect=lambda *a, **k: order.append('delete') or (_ for _ in ()).throw(task_trash.TrashError('task-in-trash'))):
            self.assertEqual(self.call('POST', '/api/task-delete', {'id': 'x'})[0], 409)
        self.assertEqual(order, ['stop', 'delete'])
        serve._AGENT.stop_task.assert_called_once_with(self.p_id, 'x')

    def test_deleting_an_unknown_task_or_a_bad_id_stops_nothing(self):
        serve._AGENT = mock.Mock()
        for tid in ('nope', 5, '', None):
            self.call('POST', '/api/task-delete', {'id': tid})
        serve._AGENT.stop_task.assert_not_called()

    def test_a_restart_closes_the_chats_first(self):
        order = []
        serve._AGENT = mock.Mock()
        serve._AGENT.close_all.side_effect = lambda reason: order.append('close:' + reason)
        with mock.patch.object(serve, '_restart', side_effect=lambda: order.append('restart') or True):
            serve._restart_or_flag()
        self.assertEqual(order, ['close:restart', 'restart'])

    def test_a_failing_close_does_not_block_the_restart(self):
        serve._AGENT = mock.Mock()
        serve._AGENT.close_all.side_effect = RuntimeError('x')
        with mock.patch.object(serve, '_restart', return_value=True) as restart:
            serve._restart_or_flag()
        restart.assert_called_once()

    def test_exit_hooks_close_chats_at_exit_and_turn_sigterm_and_sighup_into_a_normal_exit(self):
        saved = {sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGHUP)}      # `_term` ставить СПРАВЖНІЙ `SIG_IGN` (підміна `signal.signal` діє лише в блоці `with`)
        self.addCleanup(lambda: [signal.signal(sig, h) for sig, h in saved.items()])  # restore-sigs
        with mock.patch.object(serve.atexit, 'register') as reg, mock.patch.object(serve.signal, 'signal') as sig, \
                mock.patch.object(serve.signal, 'getsignal', return_value=signal.SIG_DFL):
            serve._install_exit_hooks()
        reg.assert_called_once_with(serve._at_exit)
        self.assertEqual({c.args[0] for c in sig.call_args_list}, {signal.SIGTERM, signal.SIGHUP})
        for c in sig.call_args_list:
            left = threading.Event()
            with mock.patch.object(serve, '_leave', side_effect=left.set):
                c.args[1](c.args[0], None)               # без винятку: у невдалій точці Python проковтнув би його мовчки
                self.assertTrue(left.wait(5), 'вихід веде окремий потік')
        serve._AGENT = mock.Mock()
        serve._agent_shutdown()
        serve._AGENT.shutdown.assert_called_once()

    def test_a_sighup_the_process_ignores_on_purpose_stays_ignored(self):
        with mock.patch.object(serve.atexit, 'register'), mock.patch.object(serve.signal, 'signal') as sig, \
                mock.patch.object(serve.signal, 'getsignal', return_value=signal.SIG_IGN):       # `nohup python3 app/serve.py` (start.command)
            serve._install_exit_hooks()
        self.assertEqual([c.args[0] for c in sig.call_args_list], [signal.SIGTERM])

    def test_the_runtime_seam_makes_the_runtime_say_a_state_without_probing_but_only_when_isolated(self):
        os.environ['DEAI_AGENT_RUNTIME_FAKE'] = 'no-claude'
        self.addCleanup(os.environ.pop, 'DEAI_AGENT_RUNTIME_FAKE', None)
        self._drop_hub()
        snap = self.call('GET', '/api/agent/runtime')[1]
        self.assertEqual((snap['state'], snap['ready'], snap['claude']['found']), ('no-claude', False, False))
        self.assertEqual(set(snap) - {'ok', 'busy', 'idleUpdate'}, {'state', 'ready', 'claude', 'auth', 'seam'}, 'форма A1: без `node`, `adapter`, `job`; шов `DEAI_AGENT_CLAUDE_CMD` видно')
        self.assertIs(snap['seam'], True)
        os.environ.pop('DEAI_AGENT_CLAUDE_CMD')
        self._drop_hub()
        self.assertNotIn('seam', self.call('GET', '/api/agent/runtime')[1], 'без шва `claude` ключа нема')
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('turn_text')
        os.environ['DEAI_AGENT_RUNTIME_FAKE'] = 'not-logged-in'
        self._drop_hub()
        self.assertEqual(self.call('GET', '/api/agent/runtime')[1]['auth']['state'], 'logged-out')
        os.environ['DEAI_AGENT_RUNTIME_FAKE'] = 'no-such-state'
        self._drop_hub()
        self.assertTrue(self.call('GET', '/api/agent/runtime')[1]['ready'], 'неназваний стан ігнорується')
        os.environ['DEAI_AGENT_RUNTIME_FAKE'] = 'no-claude'
        self._drop_hub()
        with mock.patch.object(serve.isolation, 'isolated', return_value=False):
            self.assertIsInstance(serve._agent().runtime, agent_runtime.Runtime, 'поза ізольованим прогоном змінна не діє')

    def test_the_light_busy_read_does_not_probe_the_runtime(self):
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        hub = serve._agent()
        with mock.patch.object(hub.runtime, 'snapshot', side_effect=AssertionError('probe')):
            self.assertEqual(self.call('GET', '/api/agent/runtime?busy=1')[1], {'ok': True, 'busy': 0, 'tasks': [], 'idleUpdate': {'state': 'none', 'code': None}})
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        with mock.patch.object(hub.runtime, 'snapshot', side_effect=AssertionError('probe')):
            d = self.call('GET', '/api/agent/runtime?busy=1')[1]
        self.assertEqual((d['busy'], [t['task'] for t in d['tasks']]), (1, ['a']))
        self.call('POST', '/t/a/api/agent/cancel')

    def test_the_runtime_asks_the_agent_busy_sensor(self):
        self.assertEqual(serve._agent_busy(), 0)                 # вузла ще нема
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._agent_busy() == 1))
        self.assertEqual(serve._agent().runtime.busy(), 1, 'Runtime питає саме його')
        self.call('POST', '/t/a/api/agent/cancel')

    def test_exit_hooks_outside_the_main_thread_do_not_raise(self):
        done = []
        t = threading.Thread(target=lambda: (serve._install_exit_hooks(), done.append(1)))
        with mock.patch.object(serve.atexit, 'register'):
            t.start()
            t.join(5)
        self.assertEqual(done, [1])

    def test_the_installed_term_and_hup_handlers_ignore_a_second_signal_while_exiting(self):
        saved = {sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGHUP)}

        def restore():
            for sig, h in saved.items():
                signal.signal(sig, h)
        self.addCleanup(restore)
        signal.signal(signal.SIGHUP, signal.SIG_DFL)               # хук ставить SIGHUP лише коли той не ігнорується свідомо
        with mock.patch.object(serve.atexit, 'register'):
            serve._install_exit_hooks()
        for sig in (signal.SIGTERM, signal.SIGHUP):
            handler = signal.getsignal(sig)
            self.assertTrue(callable(handler), sig)
            left = threading.Event()
            with mock.patch.object(serve, '_leave', side_effect=left.set):
                handler(sig, None)
                self.assertTrue(left.wait(5))
            self.assertIs(signal.getsignal(sig), signal.SIG_IGN, 'друга TERM/HUP під час виходу не обриває закриття чатів')

    def test_no_thread_for_the_exit_means_the_handler_leaves_itself(self):
        saved = signal.getsignal(signal.SIGTERM)
        self.addCleanup(signal.signal, signal.SIGTERM, saved)
        with mock.patch.object(serve._thread, 'start_new_thread', side_effect=RuntimeError("can't start new thread")), \
                mock.patch.object(serve, '_leave') as leave:
            serve._term(signal.SIGTERM, None)
        leave.assert_called_once_with()

    def test_a_bad_content_length_on_an_agent_route_is_a_400_at_once(self):
        for value in ('-5', 'abc'):
            s = socket.create_connection(('127.0.0.1', self.port), timeout=3)
            self.addCleanup(s.close)
            s.sendall((f'POST /api/agent/way HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {self.base}\r\nSec-Fetch-Site: same-origin\r\n'
                       f'X-Deai-UI: {serve.UI_TOKEN}\r\nContent-Type: application/json\r\nContent-Length: {value}\r\n\r\n').encode())
            chunks = []
            while True:                      # заголовки й тіло відмови — два окремі записи: читаємо, доки сервер не закриє зʼєднання (`Connection: close`)
                chunk = s.recv(4096)
                if not chunk:
                    break
                chunks.append(chunk)
            raw = b''.join(chunks).decode()
            self.assertRegex(raw.split('\r\n')[0], r'^HTTP/1\.[01] 400 ', value)
            self.assertIn('"bad-request"', raw, value)

    def test_the_canvas_host_gets_the_beats_and_the_ttl_of_the_canvas(self):
        self.addCleanup(serve.CLAUDE_BEATS.clear)
        host = serve._agent(self.port).host
        serve.record_beat('x', 'p', 'in_progress', '', None, source='mcp', space=self.p_id)
        self.assertTrue(host.external_working(self.p_id, 'x'))
        serve.CLAUDE_BEATS.clear()
        serve.record_beat('x', 'p', 'in_progress', '', None, source='runner', space=self.p_id)
        self.assertFalse(host.external_working(self.p_id, 'x'), 'удар самого бігуна — не зовнішній агент')

    def test_no_hub_is_created_after_the_shutdown(self):
        self.assertIsNone(serve._AGENT)
        serve._agent_shutdown()
        with self.assertRaises(RuntimeError):
            serve._agent(self.port)
        self.assertIsNone(serve._AGENT)

    # ---------- спосіб роботи ----------

    def test_way_defaults_to_inside_when_ready_and_persists_after_a_switch(self):
        st, d = self.call('GET', f'/t/x/api/agent/chats', headers=self.hdr)
        self.assertEqual((st, d['way']), (200, 'inside'))
        self.assertEqual(self.call('POST', '/api/agent/way', {'space': self.p_id, 'way': 'outside'})[1]['way'], 'outside')
        self.assertEqual(self.call('GET', '/t/x/api/agent/chats')[1]['way'], 'outside')

    def test_way_route_rejects_bad_way_and_unknown_space(self):
        self.assertEqual(self.call('POST', '/api/agent/way', {'space': self.p_id, 'way': 'sideways'})[0], 400)
        self.assertEqual(self.call('POST', '/api/agent/way', {'space': 'ghost', 'way': 'inside'})[0], 404)

    def test_way_route_has_no_task_prefix(self):
        self.assertEqual(self.call('POST', '/t/x/api/agent/way', {'space': self.p_id, 'way': 'inside'})[0], 400)

    def test_machine_routes_refuse_the_task_prefix(self):
        self.assertEqual(self.call('GET', '/t/a/api/agent/runtime')[0], 400)

    def test_update_is_busy_while_a_turn_runs_and_free_after_cancel(self):
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        self.call('POST', '/t/a/api/agent/cancel')
        self.assertTrue(wait_for(lambda: serve._update_busy() is None))


class Bridge(Http):
    """`POST /api/agent/bridge` по HTTP: міст дозволів справжнього процесу (фальшивий `claude` кличе справжній `bin/deai-permission-mcp.py`)."""

    def bridge_call(self, body=None, headers=None, length=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=10)
        data = json.dumps(body if body is not None else {'tool_name': 'Write', 'input': {'file_path': '/x'}}).encode()
        h = {'Content-Type': 'application/json', 'Content-Length': str(len(data) if length is None else length)}
        h.update(headers or {})
        conn.putrequest('POST', '/api/agent/bridge', skip_accept_encoding=True)
        for k, v in h.items():
            conn.putheader(k, v)
        conn.endheaders()
        if length is None:
            try:
                conn.send(data)
            except (ConnectionResetError, BrokenPipeError):
                pass                              # відмову ДО читання тіла сервер шле й закриває зʼєднання: велике тіло клієнт ще дописує, а відповідь уже чекає
        r = conn.getresponse()
        out = r.read().decode()
        conn.close()
        return r.status, (json.loads(out) if out else {})

    def waiting(self):
        rows = self.call('GET', '/t/a/api/agent/chats')[1].get('chats') or []
        return rows[0] if rows and rows[0]['live'] == 'waiting' else None

    def test_a_real_permission_request_goes_through_the_bridge_to_the_designer_and_back(self):
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('perm_write')
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': 'go'})[0], 200)
        row = wait_for(self.waiting)
        self.assertIsNotNone(row, 'міст дістався канваса, чат чекає дизайнера')
        self.assertEqual([p['type'] for p in row['pending']], ['permission'])
        st, _d = self.call('POST', '/t/a/api/agent/permission', {'chat': row['id'], 'request': row['pending'][0]['request'], 'option': 'allow_once'})
        self.assertEqual(st, 200)
        last = wait_for(self.last)
        self.assertIsNotNone(last)
        self.assertIn(last['state'], ('done', 'partial'))
        log = [json.loads(ln) for ln in open(os.path.join(_SC, 'perm_write.log'), encoding='utf-8')]
        self.assertEqual([m['msg']['body']['behavior'] for m in log if m['kind'].startswith('bridge:')], ['allow'])

    def test_a_stop_releases_the_waiting_bridge_request_with_a_denial(self):
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertIsNotNone(wait_for(self.waiting))
        self.call('POST', '/t/a/api/agent/cancel')
        self.assertIsNotNone(wait_for(self.last))
        self.assertEqual(self.last()['state'], 'cancelled')
        log = [json.loads(ln) for ln in open(os.path.join(_SC, 'long_perm.log'), encoding='utf-8')]
        self.assertEqual([m['msg']['body']['behavior'] for m in log if m['kind'].startswith('bridge:')], ['deny'])

    def test_the_route_needs_no_ui_token_but_needs_the_chat_secret(self):
        for headers in ({}, {'X-Deai-Chat': 'a-nope', 'X-Deai-Bridge-Secret': 'x'}, {'X-Deai-Chat': 'a-nope'}):
            st, d = self.bridge_call(headers=headers)
            self.assertEqual((st, d['error']), (403, 'bridge-secret'), headers)

    def test_a_wrong_secret_is_refused_before_the_body_is_read(self):
        """Тіло заявлене в 5 МіБ і не надіслане: сервер, що спробував би його вичитати, чекав би (таймаут сокета тесту), а не відповів."""
        st, d = self.bridge_call(length=5 * 1024 * 1024, headers={'X-Deai-Chat': 'a-000000000000', 'X-Deai-Bridge-Secret': 'wrong'})
        self.assertEqual((st, d['error']), (403, 'bridge-secret'))

    def test_the_bridge_is_a_machine_route_that_refuses_the_task_prefix(self):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('POST', '/t/a/api/agent/bridge', b'{}', {'Content-Type': 'application/json', 'X-Deai-Chat': 'a-000000000000', 'X-Deai-Bridge-Secret': 'x'})
        r = conn.getresponse()
        self.assertEqual(r.status, 400)
        self.assertEqual(self.bridge_call(headers={'X-Deai-Chat': 'a-000000000000', 'X-Deai-Bridge-Secret': 'x'})[0], 403, 'без префікса маршрут є')

    def test_an_unexpected_failure_in_the_bridge_is_a_json_500_that_is_not_an_allow(self):
        serve._agent(self.port)
        err = Stderr(self)
        with mock.patch.object(serve.agent_hub.Hub, 'bridge_authorized', return_value=True), \
                mock.patch.object(serve.agent_hub.Hub, 'bridge_ask', side_effect=RuntimeError('SECRET-TEXT')):
            st, d = self.bridge_call(headers={'X-Deai-Chat': 'a-000000000000', 'X-Deai-Bridge-Secret': 'x'})
        self.assertEqual((st, d), (500, {'error': 'bridge-error'}))
        self.assertIn('bridge failed (RuntimeError)', err.text())
        self.assertNotIn('SECRET-TEXT', err.text())

    def test_a_malformed_request_with_a_good_secret_would_be_400_but_a_wrong_secret_is_checked_first(self):
        self.assertEqual(self.bridge_call({'nope': 1})[0], 403)

    def test_a_non_object_body_with_a_good_secret_is_a_400_and_never_reaches_the_hub(self):
        serve._agent(self.port)
        with mock.patch.object(serve.agent_hub.Hub, 'bridge_authorized', return_value=True), \
                mock.patch.object(serve.agent_hub.Hub, 'bridge_ask') as ask:
            for raw in (b'[]', b'"x"', b'1', b'null'):
                conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
                conn.request('POST', '/api/agent/bridge', raw, {'Content-Type': 'application/json', 'X-Deai-Chat': 'a-000000000000', 'X-Deai-Bridge-Secret': 'x'})
                r = conn.getresponse()
                self.assertEqual((r.status, json.loads(r.read())['error']), (400, 'bad-request'), raw)
            ask.assert_not_called()

    def test_a_web_page_cannot_reach_the_bridge(self):
        st, d = self.bridge_call(headers={'Origin': 'https://evil.example', 'X-Deai-Chat': 'a-1', 'X-Deai-Bridge-Secret': 'x'})
        self.assertEqual((st, d['error']), (403, 'foreign-origin'))

    def test_the_exception_does_not_widen_to_other_agent_routes(self):
        h = {'X-Deai-Chat': 'a-1', 'X-Deai-Bridge-Secret': 'x', 'Origin': self.base, 'Sec-Fetch-Site': 'same-origin'}      # браузерні заголовки є, UI-токена нема
        for path in ('/t/a/api/agent/send', '/api/agent/way', '/api/agent/bridge/more', '/api/agent/bridges', '/api/agent/cancel'):
            conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
            conn.request('POST', path, b'{}', dict(h, **{'Content-Type': 'application/json'}))
            r = conn.getresponse()
            self.assertEqual((r.status, json.loads(r.read())['error']), (403, 'ui-token'), path)

    def test_the_body_ceiling_of_the_bridge_is_twenty_megabytes_not_sixty_four_kib(self):
        big = {'tool_name': 'Write', 'input': {'content': 'x' * (agent_routes.BODY_MAX * 4)}}
        self.assertEqual(self.bridge_call(big)[0], 403, 'тіло в 4 рази більше за стелю решти маршрутів не дістає 413 (секрет перевіряється й без його читання)')
        st, d = self.bridge_call(length=agent_routes.BRIDGE_BODY_MAX + 1)
        self.assertEqual((st, d['code']), (413, 'body-too-large'))
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': 'x' * (serve.AGENT_BODY_MAX + 10)})[0], 413, 'решта маршрутів лишається при 64 КіБ')

    def test_the_secret_never_reaches_the_log_or_the_answer(self):
        err = Stderr(self)
        st, d = self.bridge_call(headers={'X-Deai-Chat': 'a-1', 'X-Deai-Bridge-Secret': 'SECRET-VALUE-123'})
        self.assertNotIn('SECRET-VALUE-123', json.dumps(d) + err.text())


class UpdateDeferral(Http):
    # ---------- «Оновити, коли агенти закінчать» ----------

    def updater_mock(self):
        ups = mock.Mock()
        ups.status.return_value = {'available': True, 'blocked': None, 'state': 'ok'}
        ups.apply.return_value = (409, {'ok': False, 'code': 'isolated'})      # без перезапуску: тест нічого не оновлює
        p = mock.patch.object(serve, '_updater', return_value=ups)
        p.start()
        self.addCleanup(p.stop)
        return ups

    def test_update_when_idle_applies_at_once_when_nothing_runs(self):
        ups = self.updater_mock()
        st, d = self.call('POST', '/api/agent/update-when-idle')
        self.assertEqual((st, d['waiting'], d['back']), (200, False, []))
        self.assertTrue(wait_for(lambda: ups.apply.called))

    def test_update_when_idle_waits_for_a_running_turn(self):
        ups = self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        st, d = self.call('POST', '/api/agent/update-when-idle')
        self.assertEqual((st, d['waiting'], d['back']), (200, True, []))
        time.sleep(0.3)
        self.assertFalse(ups.apply.called, 'оновлення не сміє піти, поки агент працює')
        self.call('POST', '/t/a/api/agent/cancel')
        self.assertTrue(wait_for(lambda: ups.apply.called))

    def test_update_stop_cancels_the_turn_then_applies(self):
        ups = self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        self.assertEqual(self.call('POST', '/api/agent/update-stop')[0], 200)
        self.assertTrue(wait_for(lambda: ups.apply.called))
        self.assertIsNone(serve._update_busy())

    def test_update_stop_gives_back_the_text_of_a_send_that_was_still_queued(self):
        self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: [c for c in self.call('GET', '/t/a/api/agent/chats')[1]['chats'] if c['live'] in ('running', 'waiting')]))
        self.call('POST', '/t/a/api/agent/send', {'text': 'second thought'})      # та сама задача: стає в чергу за ходом, що йде
        st, d = self.call('POST', '/api/agent/update-stop')
        self.assertEqual((st, [(b['task'], b['text']) for b in d['back']]), (200, [('a', 'second thought')]))

    def idle_state(self):
        return self.call('GET', '/api/agent/runtime?busy=0')[1].get('idleUpdate')

    def test_an_update_that_cannot_be_applied_is_refused_before_anything_is_stopped(self):
        ups = self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        for status, code in (({'available': True, 'blocked': None, 'state': 'offline'}, 'offline'),
                             ({'available': True, 'blocked': None, 'state': 'disabled'}, 'disabled'),
                             ({'available': False, 'blocked': None, 'state': 'ok'}, 'nothing-to-update'),
                             ({'available': True, 'blocked': 'dirty', 'state': 'ok'}, 'dirty'),
                             ({'available': True, 'blocked': 'detached', 'state': 'ok'}, 'detached')):
            ups.status.return_value = status
            for route in ('update-stop', 'update-when-idle'):
                self.assertEqual(self.call('POST', '/api/agent/' + route), (409, {'ok': False, 'code': code}), (route, code))
        ups.status.return_value = {'available': True, 'blocked': 'busy', 'state': 'ok'}      # зйомка чи синк, а не агенти
        with mock.patch.object(serve, '_update_busy', return_value='shooting'):
            self.assertEqual(self.call('POST', '/api/agent/update-stop'), (409, {'ok': False, 'code': 'busy'}))
        self.assertEqual(serve._update_busy(), 'agents', 'хід не зупинено')
        self.assertFalse(ups.apply.called)
        ups.status.return_value = {'available': True, 'blocked': 'busy', 'state': 'ok'}      # `busy` лише від агентів — не відмова
        self.assertEqual(self.call('POST', '/api/agent/update-stop')[0], 200)
        self.assertTrue(wait_for(lambda: ups.apply.called))

    def test_a_failed_apply_is_kept_for_the_watcher_instead_of_being_dropped(self):
        ups = self.updater_mock()
        ups.apply.return_value = (409, {'ok': False, 'code': 'dirty'})
        self.call('POST', '/api/agent/update-when-idle')
        self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'failed', 'code': 'dirty'}))

    def test_a_manual_restart_and_an_auto_restart_are_told_apart(self):
        ups = self.updater_mock()
        ups.apply.return_value = (202, {'ok': True, 'restart': 'manual'})
        self.call('POST', '/api/agent/update-when-idle')
        self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'manual-restart', 'code': None}))
        serve._IDLE_UPDATE.update(state='none', code=None)      # «перезапустіть вручну» — стан активний (друге звернення нічого не стартує): тест скидає його сам
        ups.apply.return_value = (202, {'ok': True, 'restart': 'auto'})
        with mock.patch.object(serve, '_restart_or_flag') as restart:
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(wait_for(lambda: restart.called))
        self.assertEqual(self.idle_state(), {'state': 'restarting', 'code': None})

    def test_a_turn_that_starts_between_idle_and_apply_makes_the_update_wait_again(self):
        ups = self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        calls = []

        def apply():
            calls.append(1)
            if len(calls) == 1:                                   # хід стартував ДО прапорця `updating` (в щілині між «вільно» й `begin_update`): `apply` відмовляє `busy`
                serve._AGENT.end_update()                         # прапорець, що його вже поставив `_idle_update_go`, імітує «хід устиг раніше»
                self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
                self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
                return 409, {'ok': False, 'code': 'busy'}
            return 202, {'ok': True, 'restart': 'manual'}
        ups.apply.side_effect = apply
        with mock.patch.object(serve, 'IDLE_RETRY_S', 0.01):
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'waiting', 'code': None}))
            time.sleep(0.3)
            self.assertEqual(len(calls), 1, 'поки агент працює, оновлення чекає, а не губиться')
            self.call('POST', '/t/a/api/agent/cancel')
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'manual-restart', 'code': None}))
        self.assertEqual(len(calls), 2)

    def test_the_busy_retry_is_bounded_and_ends_as_a_failure_with_the_code(self):
        ups = self.updater_mock()
        ups.apply.return_value = (409, {'ok': False, 'code': 'busy'})                  # `busy` не від агентів: сам не минеться
        with mock.patch.object(serve, 'IDLE_RETRY_S', 0.01), mock.patch.object(serve, 'IDLE_RETRY_MAX', 3):
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'failed', 'code': 'busy'}))
        self.assertEqual(ups.apply.call_count, 3)

    def test_update_routes_need_the_token_and_refuse_a_task_prefix(self):
        self.updater_mock()
        h = {k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}
        self.assertEqual(self.call('POST', '/api/agent/update-stop', headers=h)[0], 403)
        self.assertEqual(self.call('POST', '/t/a/api/agent/update-when-idle')[0], 400)

    # ---------- після рев'ю: одне відкладене оновлення, жодного нового ходу під час застосування, збій перезапуску ----------

    def agent_update_threads_gone(self):
        return wait_for(lambda: not [t for t in threading.enumerate() if t.name == 'agent-update'], 5)

    def test_a_second_call_while_the_update_is_applying_starts_no_second_apply_and_keeps_the_result(self):
        ups = self.updater_mock()
        entered, release, calls = threading.Event(), threading.Event(), []
        flight = threading.Lock()

        def apply():
            calls.append(1)
            if not flight.acquire(blocking=False):        # справжній `apply` відмовляє другому одночасному: `busy`
                return 409, {'ok': False, 'code': 'busy'}
            try:
                entered.set()
                release.wait(5)
                return 202, {'ok': True, 'restart': 'manual'}
            finally:
                flight.release()
        ups.apply.side_effect = apply
        with mock.patch.object(serve, 'IDLE_RETRY_S', 0.01):
            self.assertEqual(self.call('POST', '/api/agent/update-when-idle')[1]['waiting'], False)
            self.assertTrue(entered.wait(5))
            st, d = self.call('POST', '/api/agent/update-when-idle')          # перше оновлення ще застосовується
            self.assertEqual((st, d['ok'], d['back']), (200, True, []))
            release.set()
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'manual-restart', 'code': None}))
            self.assertTrue(self.agent_update_threads_gone())
        self.assertEqual(len(calls), 1, 'другий `apply` не стартував')
        self.assertEqual(self.idle_state(), {'state': 'manual-restart', 'code': None})

    def test_stop_after_wait_stops_the_agents_and_registers_no_second_callback(self):
        ups = self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        hub = serve._AGENT
        with mock.patch.object(hub, 'stop_all', wraps=hub.stop_all) as stop_all, mock.patch.object(hub, 'update_when_idle', wraps=hub.update_when_idle) as when_idle:
            self.assertTrue(self.call('POST', '/api/agent/update-when-idle')[1]['waiting'])
            st, d = self.call('POST', '/api/agent/update-stop')
            self.assertEqual((st, d['ok'], d['waiting']), (200, True, True))
            stop_all.assert_called_once()
            self.assertTrue(wait_for(lambda: ups.apply.called))
            self.assertTrue(self.agent_update_threads_gone())
            self.assertEqual(when_idle.call_count, 1, 'відкладений виклик один: «зупинити» його не дублює')
        self.assertEqual(ups.apply.call_count, 1)

    def test_stop_stops_agents_only_while_the_update_is_still_waiting(self):
        self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        hub = serve._AGENT
        for state in ('applying', 'restarting', 'manual-restart'):          # оновлення вже пішло далі за «чекає»: «зупинити» агентів нічого б не дало
            serve._IDLE_UPDATE.update(state=state, code=None)
            with mock.patch.object(hub, 'stop_all', wraps=hub.stop_all) as stop_all:
                st, d = self.call('POST', '/api/agent/update-stop')
            self.assertEqual((st, d, stop_all.call_count), (200, {'ok': True, 'waiting': False, 'back': []}, 0), state)
            self.assertEqual(serve._update_busy(), 'agents', f'{state}: хід не зупинено')

    def hold_apply(self, ups, outcome):
        """`apply`, що стоїть на події, поки тест не відпустить: вікно, в якому оновлення застосовується."""
        entered, release = threading.Event(), threading.Event()

        def apply():
            entered.set()
            release.wait(5)
            if isinstance(outcome, Exception):
                raise outcome
            return outcome
        ups.apply.side_effect = apply
        return entered, release

    def test_no_turn_starts_while_the_update_is_applying_and_sends_work_again_after_a_failure(self):
        ups = self.updater_mock()
        entered, release = self.hold_apply(ups, (409, {'ok': False, 'code': 'dirty'}))
        self.call('POST', '/api/agent/update-when-idle')
        self.assertTrue(entered.wait(5))
        st, d = self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertEqual((st, d['error']), (409, 'updating'))
        release.set()
        self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'failed', 'code': 'dirty'}))
        self.assertTrue(self.agent_update_threads_gone())
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': 'go'})[0], 200, 'після відмови нові ходи знову стартують')

    def test_an_apply_that_raises_ends_as_a_failure_and_unblocks_sends(self):
        ups = self.updater_mock()
        entered, release = self.hold_apply(ups, RuntimeError('boom'))
        with mock.patch('sys.stderr', io.StringIO()):
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(entered.wait(5))
            release.set()
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'failed', 'code': 'error'}))
            self.assertTrue(self.agent_update_threads_gone())
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': 'go'})[0], 200)

    def test_a_failed_restart_ends_as_a_failure_not_as_restarting_forever(self):
        ups = self.updater_mock()
        ups.apply.return_value = (202, {'ok': True, 'restart': 'auto'})
        with mock.patch.object(serve, '_restart', return_value=False), mock.patch('sys.stderr', io.StringIO()):
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'failed', 'code': 'restart-failed'}))
            self.assertTrue(self.agent_update_threads_gone())
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': 'go'})[0], 200, 'процес лишився старим: ходи знову стартують')
        ups.mark_restart_failed.assert_called_once()

    def test_a_restart_that_was_handed_over_keeps_the_hub_closed_to_new_turns(self):
        ups = self.updater_mock()
        ups.apply.return_value = (202, {'ok': True, 'restart': 'auto'})
        with mock.patch.object(serve, '_restart', return_value=True):
            self.call('POST', '/api/agent/update-when-idle')
            self.assertTrue(wait_for(lambda: self.idle_state() == {'state': 'restarting', 'code': None}))
            self.assertTrue(self.agent_update_threads_gone())
            st, d = self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertEqual((st, d['error']), (409, 'updating'), 'між закриттям процесів і `execv` нового `claude` не зʼявиться')


class RealProcess(unittest.TestCase):
    """Справжній `serve.py` у дочірньому процесі: оболонка з токеном і чистий вихід по SIGTERM та SIGHUP. Порт вільний (не 8765 і не 4317), дім і реєстр — свої."""

    def boot(self, sighup):
        """Запускає канвас; `sighup` — як процес успадкував SIGHUP (`SIG_DFL` — запуск у вікні термінала, `SIG_IGN` — `nohup`). → `(proc, html)`."""
        import tempfile
        tmp = tempfile.mkdtemp(prefix='agent-proc-')
        self.addCleanup(__import__('shutil').rmtree, tmp, True)
        s = socket.socket()
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
        s.close()
        proc = subprocess.Popen([sys.executable, '-B', os.path.join(ROOT, 'app', 'serve.py')], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                preexec_fn=lambda: signal.signal(signal.SIGHUP, sighup),
                                env={**os.environ, 'PORT': str(port), 'HOME': tmp, 'DEAI_HOME': os.path.join(tmp, 'deai'),
                                     'DC_TASKS_FILE': os.path.join(tmp, 'tasks.json'), 'DC_NO_OVERVIEW': '1', 'DEAI_NO_UPDATE_CHECK': '1',
                                     'DEAI_FEEDBACK_URL': '', 'DEAI_FEEDBACK_KEY': ''})
        self.addCleanup(lambda: proc.poll() is None and proc.kill())

        def shell():
            try:
                c = http.client.HTTPConnection('127.0.0.1', port, timeout=2)
                c.request('GET', '/app/', headers={'Sec-Fetch-Dest': 'document'})
                return c.getresponse().read().decode()
            except OSError:
                return None
        html = wait_for(shell, 20)
        self.assertIsNotNone(html, 'сервер не піднявся')
        return proc, html

    def test_the_shell_is_served_and_sigterm_is_a_clean_exit(self):
        proc, html = self.boot(signal.SIG_DFL)
        self.assertIn('<meta name="deai-ui" content="', html)
        proc.send_signal(signal.SIGTERM)
        self.assertEqual(proc.wait(timeout=15), 0)

    def test_closing_the_terminal_window_is_a_clean_exit(self):
        proc, _ = self.boot(signal.SIG_DFL)
        proc.send_signal(signal.SIGHUP)
        self.assertEqual(proc.wait(timeout=15), 0)

    def test_a_canvas_started_with_nohup_survives_the_window(self):
        proc, _ = self.boot(signal.SIG_IGN)
        proc.send_signal(signal.SIGHUP)
        time.sleep(1.0)
        self.assertIsNone(proc.poll(), 'свідомо ігнорований SIGHUP не вбиває канвас')
        proc.send_signal(signal.SIGTERM)
        self.assertEqual(proc.wait(timeout=15), 0)


class LeavingOnASignal(unittest.TestCase):
    """Вихід за TERM/HUP у справжньому процесі. Раніше обробник кидав `SystemExit`: коли сигнал приходив усередині `__del__` чи колбека
    weakref, Python виняток мовчки ковтав, TERM уже ігнорувався, і канвас лишався жити; а звичайне завершення інтерпретатора чекало чужі
    потоки й зрідка падало (`_enter_buffered_busy`)."""
    HEAD = '''
import os, signal, sys, threading, time
signal.signal(signal.SIGINT, signal.default_int_handler)      # фоновий запуск тестів (`&`) передав би ігнорований Ctrl+C
if hasattr(signal, 'SIGHUP'):
    signal.signal(signal.SIGHUP, signal.SIG_DFL)              # так само HUP від `nohup`: канвас свідомо лишив би його ігнорованим, і тіло нічого б не спинило
sys.path.insert(0, sys.argv[1])
import serve
def down():
    print('down', flush=True)
REAL, serve._agent_shutdown = serve._agent_shutdown, down
'''

    def leave(self, body, sig=signal.SIGTERM):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        env = {k: v for k, v in os.environ.items() if not k.startswith(('DEAI_', 'DC_'))}
        env.update(HOME=tmp, DEAI_HOME=os.path.join(tmp, 'deai'), PYTHONDONTWRITEBYTECODE='1')
        t0 = time.monotonic()
        r = subprocess.run([sys.executable, '-B', '-c', self.HEAD + body.replace('SIG', str(int(sig))), os.path.join(ROOT, 'app')],
                           capture_output=True, text=True, timeout=60, env=env)
        return r, time.monotonic() - t0

    def test_a_signal_where_python_swallows_exceptions_still_ends_the_canvas(self):
        for sig in (signal.SIGTERM, signal.SIGHUP):
            r, _ = self.leave('''
serve._install_exit_hooks()
class Trap:
    def __del__(self):
        os.kill(os.getpid(), SIG)
        for _ in range(1000): pass
x = Trap()
del x
time.sleep(5)
print('alive', flush=True)
''', sig)
            self.assertEqual((r.returncode, r.stdout), (0, 'down\n'), r.stderr[-400:])

    def test_a_busy_thread_does_not_hold_the_exit(self):
        r, _ = self.leave('''
serve._install_exit_hooks()
def work():
    time.sleep(5)
    print('late', flush=True)
threading.Thread(target=work).start()
os.kill(os.getpid(), SIG)
time.sleep(20)
''')
        self.assertEqual((r.returncode, r.stdout), (0, 'down\n'), r.stderr[-400:])

    def test_a_second_signal_does_not_cut_the_shutdown_and_a_failing_shutdown_does_not_stop_the_exit(self):
        r, _ = self.leave('''
def slow():
    print('begin', flush=True)
    time.sleep(1)
    print('end', flush=True)
    raise RuntimeError('x')
serve._agent_shutdown = slow
serve._install_exit_hooks()
os.kill(os.getpid(), SIG)
time.sleep(0.3)
os.kill(os.getpid(), SIG)
time.sleep(20)
print('alive', flush=True)
''')
        self.assertEqual((r.returncode, r.stdout), (0, 'begin\nend\n'), r.stderr[-400:])

    def test_no_pair_of_signals_cuts_the_shutdown(self):
        term, hup, intr = int(signal.SIGTERM), int(signal.SIGHUP), int(signal.SIGINT)
        for first, second in ((term, hup), (hup, term), (term, intr), (intr, term), (intr, intr)):
            with self.subTest(first=first, second=second):
                r, _ = self.leave(f'''
import _thread
serve._agent_shutdown = REAL
calls = []
def close(fn, what):
    calls.append(what)
    if len(calls) > 1: return
    print('begin', flush=True)
    time.sleep(1.5)
    print('end', flush=True)
serve._agent_call = close
serve._install_exit_hooks()
def signals():
    os.kill(os.getpid(), {first})
    time.sleep(0.5)
    os.kill(os.getpid(), {second})
threading.Thread(target=signals, daemon=True).start()
time.sleep(20)
print('alive', flush=True)
''')
                self.assertEqual(r.stdout, 'begin\nend\n', r.stderr[-400:])

    def test_a_shutdown_that_never_returns_ends_at_the_deadline(self):
        for body in ("serve._agent_shutdown = lambda: time.sleep(60)", "serve._agent_shutdown = REAL\nserve._EXIT_LOCK = threading.Lock()\nserve._EXIT_LOCK.acquire()"):
            with self.subTest(body):
                r, took = self.leave(f'''
{body}
serve.EXIT_MAX_S = 1
serve._install_exit_hooks()
os.kill(os.getpid(), SIG)
time.sleep(40)
print('alive', flush=True)
''')
                self.assertEqual((r.returncode, r.stdout), (0, ''), r.stderr[-400:])
                self.assertLess(took, 30)

    def test_what_the_canvas_printed_is_not_lost(self):
        r, _ = self.leave('''
serve._agent_shutdown = lambda: None
serve._install_exit_hooks()
print('last line')
os.kill(os.getpid(), SIG)
time.sleep(20)
''')
        self.assertEqual((r.returncode, r.stdout), (0, 'last line\n'), r.stderr[-400:])


class ModelList(Http):
    """Вузол канваса має перелік моделей; проба запускає `claude`, тож в ізольованому прогоні без шва її нема."""

    def test_wired_with_the_seam_and_not_without_it(self):
        hub = serve._agent(self.port)
        self.assertIsNotNone(hub.models)
        self._drop_hub()
        os.environ.pop('DEAI_AGENT_CLAUDE_CMD')
        hub = serve._agent(self.port)
        self.assertIsNone(hub.models)
        self.assertEqual(hub.models_view(fresh=True), {'state': 'unavailable', 'list': []})


if __name__ == '__main__':
    unittest.main()
