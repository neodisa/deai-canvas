"""Перелік моделей (`app/agent_models.py`): окрема проба `claude`, кеш `agent/models.json`, погані відповіді й назви."""
import json
import os
import shutil
import stat
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
sys.path.insert(0, HERE)
import agent_models  # noqa: E402
import scenarios  # noqa: E402
import test_agent_hub  # noqa: E402


class Runtime:
    """Те, що `Models` бере з `agent_runtime.Runtime`: знімок, команда запуску (тут шов на фальшивий `claude`) і шлях `claude`."""

    def __init__(self, scenario, home):
        self.home, self.log = home, os.path.join(home, 'fake.log')
        self.ready, self.version, self.method, self.state, self.path, self.fresh = True, '2.1.348', 'claude.ai', 'logged-in', None, []
        self.argv = None
        self.use(scenario)

    def use(self, scenario):
        self.sc = scenarios.write_scenario(self.home, scenario)

    def snapshot(self, fresh=False):
        self.fresh.append(fresh)
        return {'state': 'ready' if self.ready else 'not-logged-in', 'ready': self.ready, 'claude': {'found': True, 'version': self.version},
                'auth': {'state': self.state, 'method': self.method}}

    def launch_argv(self):
        return self.argv if self.argv is not None else scenarios.seam_argv(self.sc, self.log)

    def claude_path(self):
        return self.path


class Clock:
    def __init__(self):
        self.now = 1000000.0

    def __call__(self):
        return self.now


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def gone(pid, timeout=8):
    end = time.monotonic() + timeout
    while alive(pid):
        if time.monotonic() > end:
            return False
        time.sleep(0.02)
    return True


def probe_threads():
    return [t for t in threading.enumerate() if t.name == 'agent-models' and t.is_alive()]


def answer_line(rid='q["request_id"]', subtype='success', kind='control_response', value='a'):
    return ("json.dumps({'type':%r,'response':{'subtype':%r,'request_id':%s,'response':{'models':[{'value':%r}]}}})" % (kind, subtype, rid, value))


HEAD = "import json,sys,time\nq=json.loads(sys.stdin.readline())\n"


class Base(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp(prefix='models-')
        self.addCleanup(shutil.rmtree, self.home, True)
        self.clock = Clock()
        self.path = os.path.join(self.home, 'agent', 'models.json')
        self.probe_dir = os.path.join(self.home, 'agent', 'probe')

    def make(self, scenario=None, **kw):
        self.runtime = Runtime(scenario or {'turns': []}, self.home)
        return self.again(**kw)

    def again(self, **kw):
        """Ще один `Models` на тому ж домі (другий канвас або перезапуск)."""
        m = agent_models.Models(self.home, self.runtime, clock=self.clock, **dict({'timeout': 10, 'check_s': 0}, **kw))
        self.addCleanup(m.close)
        return m

    def settled(self, m, fresh=False):
        m.view(fresh)
        self.assertTrue(m.wait(20), 'the probe thread did not end')
        out = m.view()
        self.assertTrue(m.wait(20))
        return out

    def rows(self, kind):
        try:
            with open(self.runtime.log, encoding='utf-8') as f:
                return [r['msg'] for r in map(json.loads, f) if r['kind'] == kind]
        except OSError:
            return []

    def probes(self):
        return len(self.rows('control'))

    def cache(self):
        with open(self.path, encoding='utf-8') as f:
            return json.load(f)

    def no_process_left(self):
        for pid in self.rows('pid') + self.rows('child'):
            self.assertTrue(gone(pid), 'process %s is left' % pid)


class Names(unittest.TestCase):
    def test_a_name_is_made_from_a_real_id(self):
        for mid, want in (('claude-opus-5-6', 'Opus 5.6'), ('claude-opus-5-6[1m]', 'Opus 5.6 · 1M'), ('claude-sonnet-5', 'Sonnet 5'),
                          ('claude-haiku-4-5-20251001', 'Haiku 4.5'), ('claude-fable-5-1-20260101[1m]', 'Fable 5.1 · 1M'), ('claude-opus-4-20250514', 'Opus 4')):
            self.assertEqual(agent_models.model_name(mid, 'whatever'), want, mid)

    def test_another_shape_is_shown_as_claude_calls_it_and_a_bare_id_as_it_is(self):
        for mid in ('claude-3-5-sonnet-20241022', 'us.anthropic.claude-opus-5-6', 'claude-opus-5-6-fast', 'claude-opus', 'xclaude-opus-5-6', 'claude-opus-123456'):
            self.assertEqual(agent_models.model_name(mid, 'Shown'), 'Shown', mid)
            self.assertEqual(agent_models.model_name(mid), mid, mid)
        self.assertEqual(agent_models.model_name(None, 'Shown'), 'Shown')


class Probe(Base):
    def test_the_first_answer_is_pending_and_then_the_list(self):
        m = self.make()
        self.assertEqual(m.view(), {'state': 'pending', 'list': []})
        self.assertTrue(m.wait(20))
        got = m.view()
        self.assertTrue(m.wait(20))              # `check_s=0`: і цей `view()` пустив фонову перевірку — потік мусить добігти
        self.assertEqual(got, {'state': 'ready', 'list': [
            {'value': 'default', 'id': 'claude-sonnet-5-5', 'name': 'Sonnet 5.5', 'about': 'The usual choice', 'efforts': ['low', 'medium', 'high']},
            {'value': 'opus[1m]', 'id': 'claude-opus-5-6[1m]', 'name': 'Opus 5.6 · 1M', 'about': 'For long work', 'efforts': None}]})
        self.assertEqual(self.probes(), 1)
        self.no_process_left()
        self.assertEqual(probe_threads(), [])

    def test_the_command_the_folder_the_env_and_the_one_line(self):
        m = self.make()
        self.settled(m)
        argv = self.rows('probe')[0]
        self.assertEqual(argv, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
                                '--strict-mcp-config', '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}'])
        self.assertEqual(os.path.realpath(self.rows('cwd')[0]), os.path.realpath(self.probe_dir))
        self.assertEqual(os.listdir(self.probe_dir), [])
        self.assertEqual([n for n in self.rows('env')[0] if n.startswith('DEAI')], [])
        self.assertIn('CLAUDE_CODE_DISABLE_FILE_MENTIONS', self.rows('env')[0])
        control = self.rows('control')[0]
        self.assertEqual(control['request'], {'subtype': 'initialize', 'hooks': None})
        self.assertRegex(control['request_id'], r'^deai-models-[0-9a-f]{8,}$')
        self.assertEqual(self.rows('user'), [])

    def test_the_folder_of_claude_goes_first_in_path(self):
        claude = os.path.join(self.home, 'bin', 'claude')
        os.makedirs(os.path.dirname(claude))
        open(claude, 'w').close()
        m = self.make()
        self.runtime.path = claude
        self.settled(m)
        self.assertEqual(self.rows('path')[0].split(os.pathsep)[0], os.path.dirname(claude))

    def test_the_cache_is_private_and_holds_no_account(self):
        m = self.make()
        self.settled(m)
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        doc = self.cache()
        self.assertEqual(sorted(doc), ['at', 'key', 'list', 'state', 'version'])
        self.assertEqual(doc['key'], {'path': None, 'claude': '2.1.348', 'mtime': None, 'auth': 'logged-in:claude.ai'})
        for root, _dirs, files in os.walk(os.path.join(self.home, 'agent')):
            for name in files:
                with open(os.path.join(root, name), 'rb') as f:
                    data = f.read()
                self.assertNotIn(b'MARKER', data, name)
        self.assertNotIn('MARKER', json.dumps(m.view()))

    def test_bad_entries_are_dropped_and_texts_are_cleaned(self):
        models = [{'value': '--model', 'displayName': 'flag'}, {'value': 'ok', 'resolvedModel': 'a b'}, 'opus', {'displayName': 'no value'},
                  {'value': 5}, {'value': 'good', 'displayName': 'Go\x1b[31mod‮ ' + 'n' * 200, 'description': '<b>' + 'd' * 500,
                                                  'supportedEffortLevels': ['low', '--x', 3, 'max']},
                  {'value': 'bare', 'supportedEffortLevels': 'high'}]
        got = self.settled(self.make({'turns': [], 'models': models}))
        self.assertEqual([x['value'] for x in got['list']], ['good', 'bare'])
        good, bare = got['list']
        self.assertEqual((len(good['name']), len(good['about']), good['efforts'], good['id']), (80, 200, ['low', 'max'], None))
        self.assertNotIn('\x1b', good['name'])
        self.assertNotIn('‮', good['name'])
        self.assertTrue(good['about'].startswith('<b>'))          # чищення — не екранування: це робить екран
        self.assertEqual(bare, {'value': 'bare', 'id': None, 'name': 'bare', 'about': '', 'efforts': None})

    def test_a_text_that_is_not_text(self):
        got = self.settled(self.make({'turns': [], 'models': [{'value': 'a', 'displayName': 5, 'description': {'x': 1}}]}))
        self.assertEqual((got['list'][0]['name'], got['list'][0]['about']), ('a', ''))

    def test_at_most_ten_efforts(self):
        got = self.settled(self.make({'turns': [], 'models': [{'value': 'a', 'supportedEffortLevels': ['e%d' % i for i in range(20)]}]}))
        self.assertEqual(got['list'][0]['efforts'], ['e%d' % i for i in range(10)])

    def test_at_most_forty_entries(self):
        got = self.settled(self.make({'turns': [], 'models': [{'value': 'm%d' % i} for i in range(45)]}))
        self.assertEqual([x['value'] for x in got['list']], ['m%d' % i for i in range(40)])


class BadCases(Base):
    def check(self, scenario, timeout=10):
        """Межа велика: під навантаженням фальшивий стартує довго, а тест мусить перевіряти відповідь, а не його старт."""
        m = self.make(scenario, timeout=timeout)
        before = time.monotonic()
        self.assertEqual(m.view(), {'state': 'pending', 'list': []})
        self.assertLess(time.monotonic() - before, 0.5)
        self.assertTrue(m.wait(timeout + 20), 'the probe did not end')
        self.assertEqual(self.probes(), 1, 'the fake never got the request')
        self.assertEqual(m.view(), {'state': 'unavailable', 'list': []})
        self.assertTrue(m.wait(10))
        self.no_process_left()
        self.assertEqual(probe_threads(), [])
        self.assertEqual(self.cache()['state'], 'unavailable')
        return m

    def test_an_error_answer(self):
        self.check({'turns': [], 'probe': 'error'})

    def test_silence_ends_by_the_timeout(self):
        self.check({'turns': [], 'probe': 'silent'})

    def test_an_exit_with_no_answer(self):
        start = time.monotonic()
        self.check({'turns': [], 'probe': 'exit'})
        self.assertLess(time.monotonic() - start, 8)

    def test_a_line_that_is_not_json_fails_at_once(self):
        start = time.monotonic()
        self.check({'turns': [], 'probe': 'garbage'})
        self.assertLess(time.monotonic() - start, 8)

    def test_a_line_over_the_limit_fails_at_once(self):
        start = time.monotonic()
        self.check({'turns': [], 'probe': 'huge'})
        self.assertLess(time.monotonic() - start, 8)

    def test_an_answer_to_another_request_is_not_ours(self):
        self.check({'turns': [], 'probe': 'wrong_id'})

    def test_models_that_are_not_a_list(self):
        self.check({'turns': [], 'models': 7})

    def test_no_good_entry(self):
        self.check({'turns': [], 'probe': 'bad_entries'})

    def test_a_process_that_ignores_the_end_of_stdin(self):
        self.check({'turns': [], 'probe': 'ignore_term'})

    def test_a_child_that_holds_stdout(self):
        self.check({'turns': [], 'probe': 'child'})
        self.assertEqual(len(self.rows('child')), 1)

    def test_a_command_that_does_not_start(self):
        m = self.make()
        self.runtime.argv = [os.path.join(self.home, 'nothing')]
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})

    def test_no_claude_to_launch(self):
        m = self.make()
        self.runtime.launch_argv = lambda: None
        self.assertEqual(self.settled(m)['state'], 'unavailable')

    def test_noise_around_a_good_answer(self):
        """Порожні рядки й чужі рядки потоку (не наша відповідь) пропускаються."""
        code = ("import json,sys\nq=json.loads(sys.stdin.readline())\nprint()\nprint(json.dumps({'type':'system'}))\nprint('[1]')\n"
                "print(json.dumps({'type':'control_response','response':{'subtype':'success','request_id':q['request_id'],'response':{'models':[{'value':'a'}]}}}))\n")
        m = self.make()
        self.runtime.argv = [sys.executable, '-c', code]
        self.assertEqual([x['value'] for x in self.settled(m)['list']], ['a'])

    def test_a_whole_line_over_the_limit(self):
        with mock.patch.object(agent_models, 'MAX_LINE', 200):
            self.assertEqual(self.settled(self.make())['state'], 'unavailable')

    def test_an_end_of_line_that_comes_in_a_later_piece(self):
        code = ("import json,sys,time\nq=json.loads(sys.stdin.readline())\n"
                "s=json.dumps({'type':'control_response','response':{'subtype':'success','request_id':q['request_id'],'response':{'models':[{'value':'a'}]}}})\n"
                "sys.stdout.write(s[:20]); sys.stdout.flush(); time.sleep(0.3); sys.stdout.write(s[20:]+chr(10))\n")
        m = self.make()
        self.runtime.argv = [sys.executable, '-c', code]
        self.assertEqual([x['value'] for x in self.settled(m)['list']], ['a'])

    def script(self, code):
        m = self.make()
        self.runtime.argv = [sys.executable, '-c', HEAD + code]
        return self.settled(m)

    def test_a_line_that_is_not_a_control_response_is_not_the_answer(self):
        got = self.script("print(%s)\nprint(%s)\n" % (answer_line(kind='system', value='other'), answer_line()))
        self.assertEqual([x['value'] for x in got['list']], ['a'])

    def test_an_error_that_carries_a_list(self):
        self.assertEqual(self.script("print(%s)\n" % answer_line(subtype='error'))['state'], 'unavailable')

    def test_a_short_line_right_after_a_long_one_cut_in_two(self):
        code = ("s=json.dumps({'type':'system','pad':'x'*600})\nsys.stdout.write(s[:500]); sys.stdout.flush(); time.sleep(0.3)\n"
                "sys.stdout.write(s[500:]+chr(10)+%s+chr(10)); sys.stdout.flush(); sys.stdin.read()\n" % answer_line())
        self.assertEqual([x['value'] for x in self.script(code)['list']], ['a'])

    def test_after_the_answer_claude_gets_to_end_by_itself(self):
        mark = os.path.join(self.home, 'ended')
        code = "print(%s, flush=True)\nsys.stdin.read()\ntime.sleep(0.3)\nopen(%r,'w').close()\n" % (answer_line(), mark)
        self.assertEqual(self.script(code)['state'], 'ready')
        self.assertTrue(os.path.exists(mark), 'killed before the end of its stdin reached it')

    def test_a_broken_runtime_reaches_no_caller(self):
        m = self.make()
        self.runtime.snapshot = mock.Mock(side_effect=ValueError('boom'))
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})
        self.assertEqual(probe_threads(), [])


class Folder(Base):
    """Тека проби — наша й одна. Файли в ній не заважають (налаштування проєкту відсікає `--setting-sources user`), посилання в інше місце — не тека."""

    def test_files_left_in_it_do_not_turn_the_list_off(self):
        os.makedirs(os.path.join(self.probe_dir, '.claude'))
        for name in ('.DS_Store', 'CLAUDE.md'):
            open(os.path.join(self.probe_dir, name), 'w').close()
        self.assertEqual(self.settled(self.make())['state'], 'ready')
        self.assertEqual(os.path.realpath(self.rows('cwd')[0]), os.path.realpath(self.probe_dir))

    def test_the_same_folder_every_time(self):
        m = self.make()
        self.settled(m)
        self.settled(m, fresh=True)
        self.assertEqual({os.path.realpath(c) for c in self.rows('cwd')}, {os.path.realpath(self.probe_dir)})
        self.assertEqual(len(self.rows('cwd')), 2)

    def test_a_link_to_another_folder(self):
        other = os.path.join(self.home, 'project')
        os.makedirs(other)
        os.makedirs(os.path.dirname(self.probe_dir))
        os.symlink(other, self.probe_dir)
        m = self.make()
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})
        self.assertEqual(self.rows('pid'), [])
        os.unlink(self.probe_dir)
        self.assertEqual(self.settled(m, fresh=True)['state'], 'ready')


class Stale(Base):
    def start(self, **kw):
        m = self.make(**kw)
        self.assertEqual(self.settled(m)['state'], 'ready')
        self.assertEqual(self.probes(), 1)
        return m

    def test_not_asked_again_while_nothing_changed(self):
        m = self.start()
        self.clock.now += 24 * 3600 - 1
        self.settled(m)
        self.assertEqual(self.probes(), 1)

    def test_a_day_later(self):
        m = self.start()
        self.clock.now += 24 * 3600
        self.assertEqual(self.settled(m)['state'], 'ready')
        self.assertEqual(self.probes(), 2)

    def test_a_clock_that_went_back(self):
        m = self.start()
        self.clock.now -= 60
        self.settled(m)
        self.assertEqual(self.probes(), 2)

    def test_recheck(self):
        m = self.start()
        self.settled(m, fresh=True)
        self.assertEqual((self.probes(), self.runtime.fresh.count(True)), (2, 1))

    def test_another_version_method_state_or_path(self):
        m = self.start()
        for i, change in enumerate((('version', '2.1.354'), ('method', 'api_key'), ('state', 'unknown'), ('path', self.home)), 2):
            setattr(self.runtime, *change)
            self.settled(m)
            self.assertEqual(self.probes(), i, change)

    def test_another_binary_mtime(self):
        claude = os.path.join(self.home, 'claude')
        open(claude, 'w').close()
        m = self.make()
        self.runtime.path = claude
        self.settled(m)
        os.utime(claude, (1, 1))
        self.settled(m)
        self.assertEqual(self.probes(), 2)

    def test_another_path_to_a_binary_of_the_same_age(self):
        paths = [os.path.join(self.home, n) for n in ('claude-a', 'claude-b')]
        for p in paths:
            open(p, 'w').close()
            os.utime(p, (1, 1))
        m = self.make()
        for p in paths:
            self.runtime.path = p
            self.settled(m)
        self.assertEqual(self.probes(), 2)

    def test_the_list_of_another_key_is_not_shown(self):
        m = self.start()
        self.runtime.version = '2.1.354'
        self.runtime.use({'turns': [], 'probe': 'error'})
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})

    def test_a_failure_keeps_the_good_list_of_the_same_key_and_is_retried_after_ten_minutes(self):
        m = self.start()
        good = m.view()['list']
        self.assertTrue(m.wait(10))
        self.runtime.use({'turns': [], 'probe': 'error'})
        self.assertEqual(self.settled(m, fresh=True), {'state': 'unavailable', 'list': good})
        self.clock.now += 599
        self.settled(m)
        self.assertEqual(self.probes(), 2)
        self.runtime.use({'turns': []})
        self.clock.now += 1
        self.assertEqual(self.settled(m)['state'], 'ready')
        self.assertEqual(self.probes(), 3)

    def test_not_probed_when_the_runtime_is_not_ready(self):
        m = self.make()
        self.runtime.ready = False
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})
        self.assertEqual(self.probes(), 0)
        self.runtime.ready = True
        self.assertEqual(self.settled(m)['state'], 'ready')
        self.runtime.ready = False
        self.assertEqual(self.settled(m), {'state': 'unavailable', 'list': []})

    def test_not_probed_while_the_canvas_is_updating(self):
        paused = [True]
        m = self.make(paused=lambda: paused[0])
        self.assertEqual(self.settled(m)['state'], 'pending')
        self.assertEqual((self.probes(), self.runtime.fresh), (0, []))
        paused[0] = False
        self.assertEqual(self.settled(m)['state'], 'ready')

    def test_the_runtime_is_not_asked_on_every_read(self):
        m = self.start(check_s=5)
        asked = len(self.runtime.fresh)
        self.settled(m)
        self.assertEqual(len(self.runtime.fresh), asked)
        self.clock.now += 5
        self.settled(m)
        self.assertEqual(len(self.runtime.fresh), asked + 1)
        self.settled(m, fresh=True)                      # «перевірити ще раз» вікна не чекає
        self.assertEqual((len(self.runtime.fresh), self.probes()), (asked + 2, 2))

    def test_one_probe_at_a_time(self):
        m = self.make({'turns': [], 'probe': 'silent'}, timeout=60)     # кінчає її `close` у прибиранні
        m.view()
        end = time.monotonic() + 30
        while not self.rows('control') and time.monotonic() < end:
            time.sleep(0.02)
        m.view()
        m.view(fresh=True)
        time.sleep(0.3)
        self.assertEqual((self.probes(), len(probe_threads())), (1, 1))


class File(Base):
    def test_a_restart_reads_the_cache_and_does_not_ask(self):
        first = self.settled(self.make())
        self.assertEqual(self.settled(self.again()), first)
        self.assertEqual(self.probes(), 1)

    def test_a_half_written_or_foreign_file_counts_as_missing(self):
        m = self.make()
        self.settled(m)
        good = self.cache()
        item = good['list'][0]
        bad = ['{"version": 1, "key": ', '', '[]', 'null', '"x"', '[' * 100000, b'\xff\xfe',
               dict(good, version=2), dict(good, key=None), dict(good, at='now'), dict(good, at=True), dict(good, state='pending'), dict(good, list={}),
               dict(good, list=[1]), dict(good, list=[dict(item, value='a b')]), dict(good, list=[dict(item, id='a b')]), dict(good, list=[dict(item, name=1)]),
               dict(good, list=[dict(item, about=None)]), dict(good, list=[dict(item, efforts='low')]), dict(good, list=[dict(item, efforts=[1])]),
               dict(good, list=[dict(item, extra=1)]), dict(good, list=[dict(item, name='n' * 81)]), dict(good, list=[dict(item, about='a' * 201)]),
               dict(good, list=[item] * 41), dict(good, list=[]), dict(good, pad='p' * (1 << 20)), json.dumps(good) + ' ' * (1 << 20),
               {k: v for k, v in good.items() if k != 'key'}]
        for i, doc in enumerate(bad, 1):
            data = doc if isinstance(doc, bytes) else (doc if isinstance(doc, str) else json.dumps(doc)).encode('utf-8')
            with open(self.path, 'wb') as f:
                f.write(data)
            n = self.again()
            self.assertEqual(n.view(), {'state': 'pending', 'list': []}, i)
            self.assertTrue(n.wait(20))
            self.assertEqual(n.view()['state'], 'ready', i)
            self.assertTrue(n.wait(10))
            self.assertEqual(self.probes(), i + 1, data[:80])

    def test_something_that_is_not_a_file_there(self):
        os.makedirs(os.path.dirname(self.path))
        os.mkfifo(self.path)
        m = self.make()
        self.assertEqual(m.view(), {'state': 'pending', 'list': []})
        self.assertTrue(m.wait(20))

    def test_a_write_that_fails_starts_no_storm_of_probes(self):
        m = self.make()
        with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', side_effect=OSError('full')):
            self.assertEqual(self.settled(m)['state'], 'ready')
            self.settled(m)
        self.assertEqual(self.probes(), 1)

    def test_a_newer_result_that_was_not_written_wins_over_the_file(self):
        m = self.make()
        self.settled(m)
        self.runtime.use({'turns': [], 'probe': 'error'})
        self.clock.now += 1
        with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', side_effect=OSError('full')):
            self.assertEqual(self.settled(m, fresh=True)['state'], 'unavailable')
        self.assertEqual(self.cache()['state'], 'ready')

    def test_what_a_caller_does_to_the_answer_changes_nothing(self):
        m = self.make()
        with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', side_effect=OSError('full')):
            got = self.settled(m)
            name = got['list'][0]['name']
            got['list'][0]['name'] = 'changed'
            got['list'].pop()
            again = m.view()
        self.assertEqual((len(again['list']), again['list'][0]['name']), (2, name))

    def test_a_file_that_others_could_read_is_made_private(self):
        os.makedirs(os.path.dirname(self.path))
        open(self.path, 'w').close()
        os.chmod(self.path, 0o644)
        self.settled(self.make())
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)

    def test_the_write_is_atomic(self):
        m = self.make()
        with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', wraps=agent_models.atomic_io.atomic_write_json) as w:
            self.settled(m)
        self.assertEqual([c.args[0] for c in w.call_args_list], [self.path])

    def test_two_canvases_on_one_home(self):
        a = self.make()
        b = self.again()
        a.view()
        b.view()
        self.assertTrue(a.wait(20) and b.wait(20))
        self.assertEqual(a.view(), b.view())
        self.assertEqual(a.view()['state'], 'ready')
        self.assertTrue(a.wait(10) and b.wait(10))
        self.assertEqual(sorted(os.listdir(os.path.join(self.home, 'agent'))), ['models.json', 'probe'])

    def test_the_other_canvas_wrote_another_key(self):
        """Останній запис переміг; перший не показує чужий перелік і не падає."""
        m = self.make()
        self.settled(m)
        doc = self.cache()
        doc['key']['claude'] = '9.9.9'
        doc['list'][0]['name'] = 'Foreign'
        with open(self.path, 'w', encoding='utf-8') as f:
            json.dump(doc, f)
        self.assertNotIn('Foreign', json.dumps(m.view()))
        self.assertTrue(m.wait(20))


class Records(Base):
    """Запис рахується лише з `0 <= at <= тепер`; пізня невдача не затирає свіжіший добрий перелік."""

    UNWRITABLE = dict(side_effect=OSError('read only'))

    def rereads(self, m):
        for _ in range(5):
            self.assertEqual(self.settled(m)['state'], 'ready')
            self.clock.now += 6

    def test_a_clock_set_back_asks_once_even_with_an_unwritable_file(self):
        m = self.make()
        self.settled(m)
        self.clock.now -= 3600
        with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', **self.UNWRITABLE):
            self.rereads(m)
        self.assertEqual(self.probes(), 2)

    def test_a_time_that_cannot_be_is_no_record_and_starts_no_storm(self):
        m = self.make()
        self.settled(m)
        good = self.cache()
        for i, at in enumerate((10 ** 400, float('nan'), float('inf'), -1, self.clock.now + 1000), 1):
            with open(self.path, 'w', encoding='utf-8') as f:
                json.dump(dict(good, at=at), f)
            n = self.again()
            with mock.patch.object(agent_models.atomic_io, 'atomic_write_json', **self.UNWRITABLE):
                self.rereads(n)
            self.assertEqual(self.probes(), i + 1, repr(at)[:20])

    def test_the_list_of_a_record_from_before_time_began_is_not_carried(self):
        m = self.make()
        self.settled(m)
        saved = self.cache()
        with open(self.path, 'w', encoding='utf-8') as f:
            json.dump(dict(saved, at=-1), f)
        self.runtime.use({'turns': [], 'probe': 'error'})
        self.assertEqual(self.settled(self.again()), {'state': 'unavailable', 'list': []})

    def test_a_record_of_this_very_moment_counts(self):
        m = self.make()
        self.settled(m)
        self.assertEqual(self.settled(self.again())['state'], 'ready')
        self.assertEqual(self.probes(), 1)

    def slow_failure(self, meanwhile):
        """Проба `a`, що падає; поки вона чекає, робиться `meanwhile`."""
        a = self.make()

        def fail():
            meanwhile()
            self.clock.now += 5
            return None
        a._probe = fail
        a.view()
        self.assertTrue(a.wait(30))
        return a

    def test_a_late_failure_does_not_replace_a_newer_good_list(self):
        def meanwhile():
            self.clock.now += 1
            self.assertEqual(self.settled(self.again())['state'], 'ready')
        a = self.slow_failure(meanwhile)
        self.assertEqual(self.cache()['state'], 'ready')
        self.assertEqual(len(self.cache()['list']), 2)
        self.assertEqual(a.view()['state'], 'ready')

    def test_a_late_failure_carries_the_list_of_the_fresh_reading(self):
        """Інший канвас устиг записати свою невдачу з добрим переліком, якого на старті цієї проби ще не було."""
        def meanwhile():
            self.clock.now += 1
            b = self.again()
            self.settled(b)
            self.runtime.use({'turns': [], 'probe': 'error'})
            self.clock.now += 1
            self.settled(b, fresh=True)
        a = self.slow_failure(meanwhile)
        self.assertEqual((self.cache()['state'], len(self.cache()['list'])), ('unavailable', 2))
        self.assertEqual(self.cache()['at'], self.clock.now)          # чужа невдача не заважає записати свою, пізнішу
        self.assertEqual(len(a.view()['list']), 2)


class Close(Base):
    def test_close_kills_the_live_probe_and_no_probe_starts_after(self):
        m = self.make({'turns': [], 'probe': 'ignore_term'}, timeout=60)
        m.view()
        end = time.monotonic() + 10
        while not self.rows('control') and time.monotonic() < end:
            time.sleep(0.02)
        pid = self.rows('pid')[0]
        self.assertTrue(alive(pid))
        start = time.monotonic()
        m.close()
        self.assertLess(time.monotonic() - start, 10)
        self.assertTrue(gone(pid))
        self.assertEqual(probe_threads(), [])
        self.assertFalse(os.path.exists(self.path), 'a probe killed by shutdown is not a failure')
        self.runtime.use({'turns': []})
        m.view(fresh=True)
        self.assertTrue(m.wait(5))
        self.assertEqual(self.probes(), 1)
        m.close()

    def test_close_after_a_probe_signals_no_one(self):
        m = self.make()
        self.settled(m)
        with mock.patch.object(agent_models, '_killpg') as kill:
            m.close()
        kill.assert_not_called()                          # номер прибраного процесу міг дістатись чужій групі

    def test_close_while_the_runtime_is_still_answering(self):
        hold = threading.Event()
        m = self.make()
        snap = self.runtime.snapshot
        self.runtime.snapshot = lambda fresh=False: (hold.wait(10), snap(fresh))[1]
        m.view()
        t = threading.Timer(0.2, hold.set)
        t.start()
        self.addCleanup(t.cancel)
        m.close()
        self.assertEqual(probe_threads(), [])
        self.assertEqual(self.rows('pid'), [])


class BesideATurn(test_agent_hub.Base):
    """Проба, що зависла чи впала, не чіпає ні стану середовища, ні старту ходу."""

    def test_the_probe_hangs_and_a_turn_starts_and_ends_as_always(self):
        hub = self.make(dict(scenarios.SCENARIOS['turn_text'], probe='ignore_term'))
        ask = self.runtime.snapshot
        self.runtime.snapshot = lambda fresh=False: ask()          # у справжнього `Runtime` є `fresh`, у цієї заглушки — ні
        before = self.runtime.snapshot()
        models = agent_models.Models(self.home, self.runtime, timeout=60)
        self.addCleanup(models.close)
        models.view()
        self.assertTrue(test_agent_hub.wait_for(lambda: os.path.exists(self.log) and '"control"' in open(self.log, encoding='utf-8').read()))
        turn = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.assertEqual(self.turn_state('s', 't', turn['id']), 'done')
        self.assertEqual(len(probe_threads()), 1, 'the probe was still hanging through the whole turn')
        self.assertEqual(self.runtime.snapshot(), before)
        models.close()
        self.assertEqual(probe_threads(), [])


if __name__ == '__main__':
    unittest.main()
