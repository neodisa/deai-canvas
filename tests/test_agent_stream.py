"""Процес `claude -p` у stream-json (`app/agent_stream.py`): команда, рядки в stdin, читач stdout, зупинка, вихід."""
import io
import json
import os
import shutil
import signal
import sys
import tempfile
import threading
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_stream as st  # noqa: E402


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class Flags(unittest.TestCase):
    def flags(self, **kw):
        base = dict(mode='acceptEdits', mcp_config='/cfg.json')
        base.update(kw)
        return st.build_flags(**base)

    def pair(self, flags, name):
        return flags[flags.index(name) + 1]

    def test_the_full_list_in_order(self):
        f = self.flags(model='sonnet', effort='high', resume='11111111-2222-3333-4444-555555555555', append_prompt='hi')
        self.assertEqual(f, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
                             '--model', 'sonnet', '--permission-mode', 'acceptEdits', '--effort', 'high', '--resume', '11111111-2222-3333-4444-555555555555',
                             '--mcp-config', '/cfg.json', '--permission-prompt-tool', 'mcp__deai_perm__approve', '--settings', '{"disableAllHooks":true}',
                             '--append-system-prompt', 'hi'])

    def test_the_context_of_a_space_adds_two_rules_a_folder_and_no_working_directory(self):
        allow, deny = ['Read(//w/a b/**)'], ['Edit(//w/a b/**)']
        f = self.flags(allow=allow, deny=deny, auto_compact=False, hooks_off=False)
        self.assertEqual(f.count('--settings'), 1)
        self.assertEqual(json.loads(self.pair(f, '--settings')), {'autoCompactEnabled': False, 'permissions': {'allow': allow, 'deny': deny}})
        self.assertNotIn('--add-dir', f)

    def test_folders_nobody_may_read_now_still_carry_their_deny(self):
        f = self.flags(allow=[], deny=['Edit(//w/a/**)'])
        self.assertEqual(json.loads(self.pair(f, '--settings'))['permissions'], {'deny': ['Edit(//w/a/**)']})

    def test_without_a_context_the_command_is_the_same_byte_for_byte(self):
        for kw in ({}, {'hooks_off': False}, {'append_prompt': 'hi', 'auto_compact': False}):
            self.assertEqual(self.flags(allow=(), deny=(), **kw), self.flags(**kw))
            self.assertNotIn('permissions', ''.join(self.flags(**kw)))

    def test_optional_flags_are_absent_when_unset(self):
        f = self.flags(hooks_off=False)
        for name in ('--model', '--effort', '--resume', '--settings', '--append-system-prompt', '--strict-mcp-config'):
            self.assertNotIn(name, f)

    def test_the_mode_is_one_of_four_and_never_bypass(self):
        for mode in st.MODES:
            self.assertEqual(self.pair(self.flags(mode=mode), '--permission-mode'), mode)
        for bad in ('bypassPermissions', 'dontAsk', 'default', '', None):
            with self.assertRaises(ValueError, msg=bad):
                self.flags(mode=bad)

    def test_values_that_could_become_flags_are_refused(self):
        for kw in ({'model': '--dangerously-skip-permissions'}, {'model': 'a b'}, {'effort': '-x'}, {'model': ''}, {'resume': '--print'}, {'resume': 'a b'}, {'model': 5}):
            with self.assertRaises(ValueError, msg=kw):
                self.flags(**kw)

    def test_the_appended_prompt_is_capped_below_the_os_limit_at_a_character_boundary(self):
        self.assertEqual(st.cap_prompt('abc'), 'abc')
        big = 'ж' * 20000                                     # 2 байти на знак
        out = st.cap_prompt(big)
        self.assertLessEqual(len(out.encode('utf-8')), st.APPEND_PROMPT_MAX)
        self.assertTrue(out.endswith('[…]'))
        out.encode('utf-8')                                    # без розрізаного знака
        self.assertEqual(self.pair(self.flags(append_prompt=big), '--append-system-prompt'), out)
        self.assertEqual(st.cap_prompt(None), '')
        self.assertLess(st.APPEND_PROMPT_MAX, 32767)

    def test_the_mcp_config_has_ours_and_the_bridge_and_is_not_strict(self):
        cfg = st.mcp_config([{'name': 'deai', 'command': 'python3', 'args': ['x'], 'env': [{'name': 'A', 'value': '1'}]}],
                            {'command': 'python3', 'args': ['b'], 'env': {'DEAI_PORT': '9'}})
        self.assertEqual(cfg, {'mcpServers': {'deai': {'command': 'python3', 'args': ['x'], 'env': {'A': '1'}},
                                              'deai_perm': {'command': 'python3', 'args': ['b'], 'env': {'DEAI_PORT': '9'}}}})
        self.assertEqual(st.mcp_config(None, {'command': 'c'})['mcpServers']['deai_perm']['args'], [])

    def test_the_config_file_is_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'sub', 'c.json')
        st.write_private_json(p, {'a': 1})
        self.assertEqual(oct(os.stat(p).st_mode & 0o777), '0o600')
        st.write_private_json(p, {'a': 2})
        self.assertEqual(json.load(open(p)), {'a': 2})

    def test_a_control_character_and_a_lone_surrogate_never_reach_the_flag(self):
        out = st.cap_prompt('x\0y\ud800')
        self.assertNotIn('\0', out)
        out.encode('utf-8')                                    # без самотнього сурогата
        self.assertEqual(out, 'xy?')
        big = ('ж\0' * 20000) + '\ud800'
        capped = st.cap_prompt(big)
        self.assertNotIn('\0', capped)
        self.assertLessEqual(len(capped.encode('utf-8')), st.APPEND_PROMPT_MAX)

    def test_the_mcp_config_path_must_be_an_absolute_string_that_is_not_a_flag(self):
        for bad in ('-x', '--print', 'rel/cfg.json', 'cfg.json', '', None, 5, ['/a']):
            with self.assertRaises(ValueError, msg=bad):
                self.flags(mcp_config=bad)

    def test_the_mcp_config_refuses_malformed_servers(self):
        perm = {'command': 'python3'}
        for bad in ({'name': 'a'}, {'name': 'a', 'command': 5}, {'name': 'a', 'command': ''}, {'name': 'a', 'command': 'c', 'args': 'x'},
                    {'name': 'a', 'command': 'c', 'args': ['x', 5]}, {'name': 'a', 'command': 'c', 'env': {'A': '1'}},
                    {'name': 'a', 'command': 'c', 'env': [{'name': 'A'}]}, {'name': 'a', 'command': 'c', 'env': [{'name': 'A', 'value': 1}]},
                    {'name': 'a', 'command': 'c', 'env': [{'name': 5, 'value': '1'}]}, {'name': 'a', 'command': 'c', 'env': ['A=1']},
                    {'command': 'c'}):
            with self.assertRaises(ValueError, msg=bad):
                st.mcp_config([bad], perm)
        with self.assertRaises(ValueError):
            st.mcp_config([], {'command': 5})
        with self.assertRaises(ValueError):
            st.mcp_config([], {})
        for bad_perm in (None, 5, {'command': 'c', 'env': {'A': 1}}, {'command': 'c', 'env': {5: 'a'}}, {'command': 'c', 'args': 'x'}):
            with self.assertRaises(ValueError, msg=bad_perm):
                st.mcp_config([], bad_perm)

    def test_an_existing_file_is_replaced_and_ends_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        open(p, 'w').write('old')
        os.chmod(p, 0o644)
        st.write_private_json(p, {'a': 3})
        self.assertEqual((oct(os.stat(p).st_mode & 0o777), json.load(open(p))), ('0o600', {'a': 3}))
        self.assertEqual(os.listdir(d), ['c.json'])

    def test_a_symlink_at_the_path_is_replaced_and_its_target_untouched(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        target = os.path.join(d, 'target.txt')
        open(target, 'w').write('keep')
        p = os.path.join(d, 'c.json')
        os.symlink(target, p)
        st.write_private_json(p, {'a': 4})
        self.assertFalse(os.path.islink(p))
        self.assertEqual((open(target).read(), json.load(open(p))), ('keep', {'a': 4}))

    def test_the_directory_ends_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        sub = os.path.join(d, 'sub')
        os.mkdir(sub, 0o755)
        os.chmod(sub, 0o755)
        st.write_private_json(os.path.join(sub, 'c.json'), {})
        self.assertEqual(oct(os.stat(sub).st_mode & 0o777), '0o700')

    def test_a_failed_fchmod_leaks_no_descriptor_and_no_temp_file(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        fds = []
        real_open, real_fchmod = os.open, os.fchmod

        def spy(*a, **k):
            fd = real_open(*a, **k)
            fds.append(fd)
            return fd

        def boom(fd, mode):
            raise OSError('boom')
        os.open, os.fchmod = spy, boom
        try:
            with self.assertRaises(OSError):
                st.write_private_json(p, {'a': 1})
        finally:
            os.open, os.fchmod = real_open, real_fchmod
        self.assertEqual(len(fds), 1)
        with self.assertRaises(OSError):
            os.fstat(fds[0])                                   # descriptor закрито
        self.assertEqual(os.listdir(d), [])

    def test_a_failed_write_leaves_no_temp_file_and_the_old_content(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        st.write_private_json(p, {'a': 1})
        with self.assertRaises(TypeError):
            st.write_private_json(p, {'a': object()})
        self.assertEqual((os.listdir(d), json.load(open(p))), (['c.json'], {'a': 1}))


PNG = 'iVBORw0KGgo='


class UserLine(unittest.TestCase):
    def test_text_line(self):
        self.assertEqual(json.loads(st.user_line('hi')), {'type': 'user', 'message': {'role': 'user', 'content': 'hi'}})
        self.assertNotIn('\n', st.user_line('a\nb'))

    def test_image_and_text_blocks(self):
        line = json.loads(st.user_line([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}}, {'type': 'text', 'text': 'look'}]))
        self.assertEqual(line['message']['content'], [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}},
                                                       {'type': 'text', 'text': 'look'}])

    def test_other_blocks_and_odd_images_are_refused(self):
        img = lambda **kw: [{'type': 'image', 'source': dict({'type': 'base64', 'media_type': 'image/png', 'data': PNG}, **kw)}]  # noqa: E731
        for bad in ([], [{'type': 'tool_use'}], [{'type': 'text', 'text': 5}], 5, None, img(media_type='image/svg+xml'), img(data='!!!'), img(data=''), img(type='url'),
                    [{'type': 'image'}]):
            with self.assertRaises(ValueError, msg=bad) as c:
                st.user_line(bad)
            self.assertEqual(str(c.exception), 'bad-content', bad)

    def test_image_size_and_count_are_capped_before_any_decoding(self):
        img = lambda data: {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}}  # noqa: E731
        ok = img('A' * st.MAX_IMAGE_B64)
        self.assertEqual(len(json.loads(st.user_line([ok]))['message']['content']), 1)
        for bad in (img('A' * (st.MAX_IMAGE_B64 + 4)), img('AAAA=A'), img('AA AA'), img('====')):
            with self.assertRaises(ValueError, msg=bad['source']['data'][:12]):
                st.user_line([bad])
        many = [img(PNG)] * st.MAX_IMAGES
        self.assertEqual(len(json.loads(st.user_line(many))['message']['content']), st.MAX_IMAGES)
        with self.assertRaises(ValueError):
            st.user_line(many + [img(PNG)])
        self.assertEqual(len(json.loads(st.user_line(many + [{'type': 'text', 'text': 'a'}]))['message']['content']), st.MAX_IMAGES + 1)

    def test_base64_length_must_be_a_multiple_of_four(self):
        img = lambda data: [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}}]  # noqa: E731
        self.assertEqual(len(json.loads(st.user_line(img('AAAA')))['message']['content']), 1)
        for bad in ('A', 'AAA', 'AAAAA', 'AAAAAAA', 'iVBORw0KGgo'):     # знаки допустимі, довжина не кратна 4
            with self.assertRaises(ValueError, msg=bad):
                st.user_line(img(bad))

    def test_the_line_is_pure_ascii_whatever_the_text(self):
        for text in ('a\ud800b', 'a\u2028b\u2029c\u0085d', 'жук', 'x\0y'):
            line = st.user_line(text)
            self.assertTrue(line.isascii(), repr(text))
            self.assertNotIn('\n', line)
            self.assertEqual(json.loads(line)['message']['content'], text)
        line = st.user_line([{'type': 'text', 'text': 'a\ud800\u2028'}])
        self.assertTrue(line.isascii())
        line.encode('utf-8')

    def test_the_whole_line_is_capped(self):
        a = 'A' * st.MAX_IMAGE_B64
        img = {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': a}}
        self.assertLessEqual(4 * st.MAX_IMAGE_B64, st.MAX_LINE_BYTES)
        self.assertGreater(5 * st.MAX_IMAGE_B64, st.MAX_LINE_BYTES)
        self.assertEqual(len(json.loads(st.user_line([img] * 4))['message']['content']), 4)
        with self.assertRaises(ValueError) as c:
            st.user_line([img] * 5)
        self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line('x' * (st.MAX_LINE_BYTES + 1))
        self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line([img] * 4 + [{'type': 'text', 'text': 'y' * (st.MAX_LINE_BYTES - 4 * st.MAX_IMAGE_B64 + 1)}])
        self.assertEqual(str(c.exception), 'too-large')

    def test_the_cap_counts_the_escaped_size_of_text(self):
        for text in ('ж' * 6_000_000, '\ud800' * 6_000_000):            # кожен знак стає шестизнаковою послідовністю `\\uXXXX`
            with self.assertRaises(ValueError, msg=text[:1]) as c:
                st.user_line(text)
            self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line([{'type': 'text', 'text': 'ж' * 6_000_000}])
        self.assertEqual(str(c.exception), 'too-large')
        edge = st.user_line('a' * (st.MAX_LINE_BYTES // 6))
        self.assertLessEqual(len(edge), st.MAX_LINE_BYTES)
        with self.assertRaises(ValueError):
            st.user_line('a' * (st.MAX_LINE_BYTES // 6 + 1))
        worst = st.user_line('ж' * (st.MAX_LINE_BYTES // 6))
        self.assertLessEqual(len(worst), st.MAX_LINE_BYTES + 100)       # межа — на вміст; обгортка `{"type":"user",…}` додає кілька десятків байтів

    def test_a_message_with_no_text_and_no_image_is_empty(self):
        for bad in ('', [{'type': 'text', 'text': ''}], [{'type': 'text', 'text': ''}, {'type': 'text', 'text': ''}]):
            with self.assertRaises(ValueError, msg=bad) as c:
                st.user_line(bad)
            self.assertEqual(str(c.exception), 'empty')
        only_image = [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}}]
        self.assertEqual(len(json.loads(st.user_line(only_image))['message']['content']), 1)
        self.assertEqual(len(json.loads(st.user_line(only_image + [{'type': 'text', 'text': ''}]))['message']['content']), 2)

    def test_extra_fields_of_a_block_are_dropped(self):
        line = json.loads(st.user_line([{'type': 'text', 'text': 'a', 'cache_control': {'x': 1}}]))
        self.assertEqual(line['message']['content'], [{'type': 'text', 'text': 'a'}])


class Proc(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(prefix='stream-')
        self.addCleanup(shutil.rmtree, self.d, True)
        self.lines, self.exits, self.lines_at_exit = [], [], []

    def stream(self, script, on_line=None, **kw):
        s = st.Stream([sys.executable, '-B', '-c', script], {'PATH': os.environ['PATH']}, self.d, os.path.join(self.d, 'k.log'), on_line or self.lines.append,
                      lambda info: (self.lines_at_exit.append(len(self.lines)), self.exits.append(info)), name='t', **kw)
        self.addCleanup(self._kill, s)
        return s.start()

    @staticmethod
    def _kill(s):
        try:
            os.killpg(s.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass

    def test_lines_are_framed_split_merged_and_noise_is_counted(self):
        s = self.stream('import sys,time\nw=sys.stdout.write\n'
                        'w(\'{"type":"system","subtype":"init","session_id":"S1"}\\n{"type":"a"}\\n\'); sys.stdout.flush()\n'
                        'w(\'{"type":"b",\'); sys.stdout.flush(); time.sleep(0.2); w(\'"x":1}\\nnot json\\n[1]\\n"s"\\n{"type":"result"}\\n\'); sys.stdout.flush()')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual([o['type'] for o in self.lines], ['system', 'a', 'b', 'result'])
        self.assertEqual((s.session_id, s.saw_init, s.saw_result, s.malformed), ('S1', True, True, 3))
        self.assertEqual(self.exits[0]['code'], 0)

    def test_an_overlong_line_is_skipped(self):
        old = st.MAX_LINE
        st.MAX_LINE = 64
        self.addCleanup(setattr, st, 'MAX_LINE', old)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"big","x":"\' + "a"*300 + \'"}\\n{"type":"small"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.oversized, s.malformed), (['small'], 1, 0))

    def test_a_raising_handler_does_not_stop_the_reader(self):
        seen = []

        def on_line(o):
            seen.append(o['type'])
            if o['type'] == 'a':
                raise RuntimeError('boom')
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"b"}\\n\')', on_line=on_line)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((seen, s.malformed, s.handler_errors), (['a', 'b'], 0, 1))

    def test_send_after_our_own_stop_is_streamclosed(self):
        s = self.stream('import sys,time\ntime.sleep(60)')
        s.stop()
        self.assertTrue(wait_for(lambda: self.exits))
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')
        s.proc.popen.stdin = io.BytesIO()                       # канал «приймає» запис: відмовляти мусить сама перевірка «зупинено й помер»
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')

    def test_interrupt_marks_our_own_stop_at_once(self):
        s = self.stream('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\ntime.sleep(60)', interrupt_wait=5, grace=0.3)
        self.assertFalse(s.stopping)
        s.interrupt()
        self.assertTrue(s.stopping)

    def test_send_writes_one_line_and_a_dead_process_raises_streamclosed(self):
        s = self.stream('import sys\nl=sys.stdin.readline()\nsys.stdout.write(l); sys.stdout.flush()')
        s.send('{"type":"user"}')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(self.lines, [{'type': 'user'}])
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')

    def test_exit_info_tells_init_result_and_our_own_stop_apart(self):
        s = self.stream('import sys\nsys.exit(3)')
        self.assertTrue(wait_for(lambda: self.exits))
        e = self.exits[0]
        self.assertEqual((e['code'], e['saw_init'], e['saw_result'], e['stopping']), (3, False, False, False))
        s2 = self.stream('import time\ntime.sleep(60)')
        s2.stop()
        self.assertTrue(wait_for(lambda: len(self.exits) == 2))
        self.assertEqual((self.exits[1]['stopping'], self.exits[1]['signal']), (True, signal.SIGTERM))

    def test_the_exit_is_reported_once_after_the_tail_is_read(self):
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        time.sleep(0.3)
        self.assertEqual((len(self.exits), self.lines, self.lines_at_exit), (1, [{'type': 'result'}], [1]), 'останній рядок вичитано до сповіщення про вихід')

    def test_the_exit_waits_for_the_reader_to_drain_the_tail_of_a_process_that_already_exited(self):
        """Дітвора вийшла, а читача тримає затвор: без очікування вичитки `_exited` ставиться раніше, ніж читач бодай торкнувся хвоста."""
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 5.0
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        gate, waited = threading.Event(), threading.Event()

        class GatedOut:
            def __init__(self, real):
                self.real = real

            def readline(self, *a):
                gate.wait(10)
                return self.real.readline(*a)

            def __getattr__(self, name):
                return getattr(self.real, name)

        class SpyDrained(threading.Event):
            def wait(self, timeout=None):
                waited.set()                                # спостерігач виходу дійшов до очікування вичитки
                return super().wait(timeout)

        s = st.Stream([sys.executable, '-B', '-c', 'import sys\nsys.stdout.write(\'{"type":"result"}\\n\')'], {'PATH': os.environ['PATH']}, self.d,
                      os.path.join(self.d, 'k.log'), self.lines.append, lambda info: (self.lines_at_exit.append(len(self.lines)), self.exits.append(info)), name='t')
        self.addCleanup(self._kill, s)
        self.addCleanup(gate.set)
        s.proc.popen.stdout = GatedOut(s.proc.popen.stdout)
        s._drained = SpyDrained()
        s.start()
        self.assertTrue(wait_for(lambda: s.proc.popen.poll() is not None, 10), 'процес вийшов, хвіст ще в трубі')
        self.assertTrue(wait_for(lambda: waited.is_set() or s._exited, 10), 'спостерігач виходу дійшов до рішення')
        gate.set()
        self.assertTrue(wait_for(lambda: self.exits, 10))
        self.assertEqual((self.lines, self.lines_at_exit, s.late, self.exits[0]['late']), ([{'type': 'result'}], [1], 0, 0))

    def test_the_exit_waits_for_a_reader_that_is_still_busy_with_the_last_line(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()

        def slow(o):                                           # читач ще обробляє рядок, а процес уже вийшов і пільга вичитки сплила
            entered.set()
            release.wait(8)
            self.lines.append(o)
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')', on_line=slow)
        self.assertTrue(entered.wait(8))
        time.sleep(0.4)
        self.assertEqual(self.exits, [], 'вихід не сповіщено, поки обробник рядка ще працює')
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((self.lines_at_exit, len(self.lines)), ([1], 1))

    def test_a_handler_that_never_returns_holds_the_exit_only_for_the_bound(self):
        old = (st.EXIT_DRAIN_S, st.EXIT_BUSY_MAX_S)
        st.EXIT_DRAIN_S, st.EXIT_BUSY_MAX_S = 0.05, 0.3
        self.addCleanup(lambda: setattr(st, 'EXIT_DRAIN_S', old[0]) or setattr(st, 'EXIT_BUSY_MAX_S', old[1]))
        release = threading.Event()
        self.addCleanup(release.set)
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')', on_line=lambda o: release.wait(30))
        self.assertTrue(wait_for(lambda: self.exits, 5), 'обробник завис, а вихід усе одно сповіщено після межі')

    def test_the_tail_behind_a_slow_line_is_still_delivered_before_the_exit(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()

        def on_line(o):
            if o['type'] == 'a':
                entered.set()
                release.wait(8)
            self.lines.append(o)
        self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"result"}\\n\')', on_line=on_line)
        self.assertTrue(entered.wait(8))
        time.sleep(0.3)
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], self.lines_at_exit), (['a', 'result'], [2]))

    def test_a_line_still_being_parsed_when_the_drain_expires_is_delivered(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()
        real = st.json.loads

        def slow(line, *a, **k):
            if b'"slow"' in line:
                entered.set()
                release.wait(8)
            return real(line, *a, **k)
        st.json.loads = slow
        self.addCleanup(setattr, st.json, 'loads', real)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"slow"}\\n\')')
        self.assertTrue(entered.wait(8))
        time.sleep(0.4)
        self.assertEqual(self.exits, [], 'розбір рядка ще триває: вихід не сповіщено')
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.late, self.lines_at_exit), (['slow'], 0, [1]))

    def test_no_line_is_delivered_after_the_exit(self):
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        s._dispatch(b'{"type":"late"}\n')
        self.assertEqual(([o['type'] for o in self.lines], s.late), (['a'], 1))
        self.assertEqual(self.exits[0]['late'], 0)

    def test_a_late_init_line_changes_nothing(self):
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        s._dispatch(b'{"type":"system","subtype":"init","session_id":"late-id"}\n')
        s._dispatch(b'{"type":"result"}\n')
        self.assertEqual((s.saw_init, s.saw_result, s.session_id, s.late), (False, False, None, 2))

    def test_deep_nesting_is_one_malformed_line_and_the_reader_goes_on(self):
        s = self.stream('import sys\nsys.stdout.write("[" * 200000 + "\\n" + \'{"type":"good"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.malformed), (['good'], 1))
        self.assertEqual(self.exits[0]['malformed'], 1)

    def test_dispatch_itself_survives_a_recursion_error(self):
        s = self.stream('import time\ntime.sleep(60)')
        s._dispatch(b'[' * 200000 + b'\n')
        self.assertEqual(s.malformed, 1)

    def test_an_unexpected_error_in_one_line_does_not_stop_the_reader(self):
        real = st.json.loads

        def boom(line, *a, **k):
            if b'"boom"' in line:
                raise KeyError('boom')
            return real(line, *a, **k)
        st.json.loads = boom
        self.addCleanup(setattr, st.json, 'loads', real)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"boom"}\\n{"type":"good"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.malformed), (['good'], 1))

    def test_handler_errors_are_counted(self):
        def on_line(o):
            raise RuntimeError('boom')
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"b"}\\n\')', on_line=on_line)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((s.handler_errors, self.exits[0]['handler_errors']), (2, 2))

    def test_an_exit_handler_error_is_counted(self):
        def on_exit(info):
            raise RuntimeError('boom')
        s = st.Stream([sys.executable, '-B', '-c', 'pass'], {'PATH': os.environ['PATH']}, self.d, os.path.join(self.d, 'k.log'), self.lines.append, on_exit, name='t')
        self.addCleanup(self._kill, s)
        s.start()
        self.assertTrue(wait_for(lambda: s.handler_errors == 1))

    def test_a_descendant_holding_the_pipe_does_not_hold_back_the_exit(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.3
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        pidfile = os.path.join(self.d, 'child.pid')
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)'
        t0 = time.monotonic()
        self.stream('import subprocess,sys\nk=subprocess.Popen([sys.executable,"-c",%r], start_new_session=True)\nopen(%r,"w").write(str(k.pid))\n' % (child, pidfile))
        self.assertTrue(wait_for(lambda: os.path.exists(pidfile) and open(pidfile).read()))
        pid = int(open(pidfile).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        self.assertTrue(wait_for(lambda: self.exits, 6), 'нащадок тримає кінець труби, а вихід усе одно повідомлено')
        self.assertLess(time.monotonic() - t0, 6)
        self.assertEqual(self.exits[0]['code'], 0)

    def test_interrupt_sends_sigint_then_terminates_a_process_that_ignores_it(self):
        s = self.stream('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\ntime.sleep(60)', interrupt_wait=0.3, grace=0.3)
        time.sleep(0.4)
        t0 = time.monotonic()
        s.interrupt()
        self.assertTrue(wait_for(lambda: self.exits, 6))
        self.assertLess(time.monotonic() - t0, 6)
        self.assertTrue(self.exits[0]['stopping'])

    def test_interrupt_of_a_well_behaved_process_is_enough(self):
        s = self.stream('import signal,sys,time\n'
                        'def h(a,b):\n    sys.stdout.write(\'{"type":"result","terminal_reason":"aborted_streaming"}\\n\'); sys.stdout.flush(); sys.exit(0)\n'
                        'signal.signal(signal.SIGINT, h)\nprint("{}", flush=True)\ntime.sleep(60)')
        self.assertTrue(wait_for(lambda: self.lines))
        s.interrupt()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((self.exits[0]['code'], self.exits[0]['saw_result']), (0, True))


if __name__ == '__main__':
    unittest.main()
