"""`.claude/settings.local.json` і теки проєктів (D1 T5): чуже — байт у байт, спільний і зіпсований файл не чіпаються, «Відключити»
прибирає рівно наше. Тимчасова домівка; git — справжній, у тимчасовій теці."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import agent_clients  # noqa: E402
import context_settings as cs  # noqa: E402
import space_context as sc  # noqa: E402
import spaces  # noqa: E402
import spaces_guard  # noqa: E402

A, B = '/w/repo a', '/w/тека "b"'
OUR = cs.wanted([A, B])

SHAPES = [
    b'{}', b'{}\n', b'{ }', b'{"permissions":{}}', b'{"permissions": { }, "x": 1}\n',
    b'{\n    "permissions": {\n        "deny": [],\n        "allow": ["Bash(ls)"]\n    }\n}',
    b'{\n\t"permissions": {\n\t\t"deny": [\n\t\t\t"Edit(//etc/**)"\n\t\t],\n\t\t"allow": [ "Read(//etc/**)" ]\n\t}\n}\n',
    b'{"env":{"N":"1E5"},"n":1E5,"u":"\\u0041\\/","permissions":{"additionalDirectories":["/mine"],"allow":["Bash(ls)","Read(//other/**)"],"deny":[ ]},"last":null}',
    b'{\r\n  "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "a, ] } b"}]}]},\r\n  "model": "x"\r\n}\r\n',
    b'  {\n  "a": [1, {"b": "]"}]\n}  \n\n',
]


def setUpModule():
    global _REAL
    _REAL = spaces_guard.snapshot()


def tearDownModule():
    spaces_guard.assert_untouched(_REAL)


class Rewrite(unittest.TestCase):
    def test_add_then_remove_gives_the_same_bytes(self):
        for raw in SHAPES:
            with self.subTest(raw=raw):
                data, rec = cs.rewrite(raw, OUR, {})
                got, was = json.loads(data), json.loads(raw)
                for k in cs.KEYS:
                    self.assertEqual(got['permissions'][k], was.get('permissions', {}).get(k, []) + OUR[k])
                    self.assertEqual(rec[k], OUR[k])
                got['permissions'] = {k: v for k, v in got['permissions'].items() if k not in cs.KEYS or k in was.get('permissions', {})}
                for k in cs.KEYS:
                    if k in got['permissions']:
                        got['permissions'][k] = was['permissions'][k]
                if 'permissions' not in was:
                    del got['permissions']
                self.assertEqual(got, was, 'решта значень ті самі')
                back, rec2 = cs.rewrite(data, cs.wanted([]), rec)
                self.assertEqual(back, raw)
                self.assertEqual(rec2, {})

    def test_one_folder_at_a_time(self):
        for raw in SHAPES:
            with self.subTest(raw=raw):
                one, rec = cs.rewrite(raw, cs.wanted([A]), {})
                two, rec = cs.rewrite(one, OUR, rec)
                only_b, rec = cs.rewrite(two, cs.wanted([B]), rec)
                self.assertEqual(json.loads(only_b)['permissions']['deny'][-1], cs.deny_rule(B))
                self.assertNotIn(cs.deny_rule(A), json.loads(only_b)['permissions']['deny'])
                self.assertEqual(cs.rewrite(only_b, cs.wanted([]), rec)[0], raw)

    def test_a_missing_file_is_made_and_removed(self):
        data, rec = cs.rewrite(None, cs.wanted([A]), {})
        self.assertEqual(json.loads(data), {'permissions': {'allow': ['Read(//w/repo a/**)'], 'deny': ['Edit(//w/repo a/**)']}}, 'лише два правила: тека не стає робочою')
        self.assertEqual(cs.rewrite(data, cs.wanted([]), rec), (None, {}))
        self.assertEqual(cs.rewrite(None, cs.wanted([]), {}), (None, {}))

    def test_of_two_equal_entries_ours_is_the_later_one(self):
        r = cs.read_rule(A)
        raw = json.dumps({'permissions': {'allow': [r, '/mine', r]}}).encode()
        data, rec = cs.rewrite(raw, {k: [] for k in cs.KEYS}, {'allow': [r]})
        self.assertEqual(json.loads(data)['permissions']['allow'], [r, '/mine'])
        self.assertEqual(rec, {})

    def test_an_entry_of_the_designer_never_becomes_ours(self):
        raw = json.dumps({'permissions': {'allow': [cs.read_rule(A)], 'deny': [cs.deny_rule(A)]}}).encode()
        data, rec = cs.rewrite(raw, cs.wanted([A]), {})
        self.assertEqual((data, rec), (raw, {}))
        self.assertEqual(cs.rewrite(raw, cs.wanted([]), rec), (raw, {}))

    def test_a_copy_the_designer_added_earlier_stays(self):
        data, rec = cs.rewrite(b'{}', cs.wanted([A]), {})
        doc = json.loads(data)
        doc['permissions']['allow'].insert(0, cs.read_rule(A))
        out, _ = cs.rewrite(json.dumps(doc).encode(), cs.wanted([]), rec)
        self.assertEqual(json.loads(out)['permissions']['allow'], [cs.read_rule(A)])

    def test_shapes_we_do_not_touch(self):
        for raw in (b'', b'[1]', b'{"a":1,"a":2}', b'{"permissions": []}', b'{"permissions": {"deny": "x"}}', b'// c\n{}', b'\xef\xbb\xbf{}', b'\xff'):
            with self.subTest(raw=raw), self.assertRaises(OSError):
                cs.rewrite(raw, OUR, {})


class Space(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx set '))
        self.addCleanup(shutil.rmtree, self.home, True)
        env = mock.patch.dict(os.environ, {'HOME': self.home, 'DEAI_HOME': os.path.join(self.home, '.deai'), 'DC_TASKS_FILE': os.path.join(self.home, 't.json'),
                                           'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1'})
        env.start()
        self.addCleanup(env.stop)
        self.space = os.path.join(self.home, 'spaces', 'p')
        os.makedirs(os.path.join(self.space, '.claude'))
        self.path = os.path.join(self.space, '.claude', 'settings.local.json')
        self.saved = []

    def put(self, data):
        with open(self.path, 'wb') as f:
            f.write(data)

    def get(self):
        with open(self.path, 'rb') as f:
            return f.read()

    def sync(self, folders, record=None, connected=True, **kw):
        return cs.sync(self.space, folders, self.saved[-1] if record is None and self.saved else record, self.saved.append, connected=connected, **kw)

class Died(BaseException):
    """Процес убито посеред запису: жоден `except` цього не бачить."""


class File(Space):
    def test_a_death_in_the_middle_of_a_write_leaves_nothing_forgotten(self):
        real = cs.agent_clients._write
        for written in (False, True):
            with self.subTest(written=written):
                self.put(SHAPES[6])
                self.saved.clear()
                self.assertEqual(self.sync([A]), 'ok')

                def die(*args):
                    if written:
                        real(*args)
                    raise Died
                with mock.patch.object(cs.agent_clients, '_write', die), self.assertRaises(Died):
                    self.sync([B])
                self.assertEqual(self.sync([]), 'ok')
                self.assertEqual(self.get(), SHAPES[6])
                self.assertEqual(self.saved[-1], {})

    def test_deleting_our_file_leaves_the_exclude_line_of_the_designer(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        exclude = os.path.join(self.space, '.git', 'info', 'exclude')
        os.makedirs(os.path.dirname(exclude), exist_ok=True)
        with open(exclude, 'w') as f:
            f.write('mine\n/' + cs.REL + '\n')
        self.assertEqual(self.sync([A]), 'ok')
        self.assertEqual(self.sync([]), 'ok')
        self.assertFalse(os.path.exists(self.path))
        with open(exclude) as f:
            self.assertEqual(f.read(), 'mine\n/' + cs.REL + '\n')

    def test_write_and_revoke(self):
        self.put(SHAPES[6])
        self.assertEqual(self.sync([A]), 'ok')
        self.assertIn(cs.deny_rule(A), json.loads(self.get())['permissions']['deny'])
        self.assertEqual(self.sync([]), 'ok')
        self.assertEqual(self.get(), SHAPES[6])
        self.assertEqual(self.saved[-1], {})

    def test_not_connected_only_ever_takes_away(self):
        self.assertEqual(self.sync([A], connected=False), 'not-connected')
        self.assertFalse(os.path.exists(self.path))
        self.sync([A])
        self.assertEqual(self.sync([A, B], connected=False), 'left')
        self.assertEqual(json.loads(self.get())['permissions']['allow'], [cs.read_rule(A)])
        self.sync([], connected=False)
        self.assertFalse(os.path.exists(self.path), 'наш файл, що спорожнів, зникає')
        self.assertEqual(self.sync([], connected=False), 'none')

    def test_a_broken_or_shared_file_is_named_even_before_claude_code_is_connected(self):
        self.put(b'{ broken')
        self.assertEqual(self.sync([A], connected=False), 'unreadable')
        self.assertEqual(self.get(), b'{ broken')
        self.put(b'{}')
        self.assertEqual(self.sync([A], connected=False), 'not-connected')
        self.assertEqual((self.get(), self.saved[-1:]), (b'{}', [{}]))

    def test_a_dry_run_only_reports(self):
        self.put(b'{}')
        self.assertEqual(self.sync([A], dry=True), 'stale', 'файл не такий, як має: «ok» про нього не кажуть')
        self.assertEqual((self.get(), self.saved), (b'{}', []))

    def test_a_shared_file_is_not_written(self):
        self.put(b'{}\n')
        for args in (['init', '-q'], ['add', '-f', '.claude/settings.local.json']):
            subprocess.run(['git', '-C', self.space, *args], check=True, capture_output=True)
        self.assertEqual(self.sync([A]), 'shared')
        self.assertEqual(self.get(), b'{}\n')
        self.assertEqual(self.saved, [])

    def test_a_space_inside_another_repository(self):
        subprocess.run(['git', '-C', os.path.join(self.home, 'spaces'), 'init', '-q'], check=True, capture_output=True)
        self.assertEqual(self.sync([A]), 'elsewhere')
        self.assertFalse(os.path.exists(self.path))

    def test_a_new_file_is_hidden_from_git(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        self.sync([A])
        with open(os.path.join(self.space, '.git', 'info', 'exclude')) as f:
            self.assertIn('/.claude/settings.local.json\n', f.read())

    def test_a_file_of_the_designer_is_hidden_from_git_once_we_write_into_it(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        self.put(b'{"env":{}}\n')
        self.sync([A])
        with open(os.path.join(self.space, '.git', 'info', 'exclude')) as f:
            self.assertIn('/.claude/settings.local.json\n', f.read())

    @unittest.skipIf(os.name == 'nt' or (hasattr(os, 'geteuid') and os.geteuid() == 0), 'права POSIX')
    def test_a_file_that_could_not_be_hidden_from_git_is_named(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        exclude = os.path.join(self.space, '.git', 'info', 'exclude')
        os.makedirs(os.path.dirname(exclude), exist_ok=True)
        with open(exclude, 'w') as f:
            f.write('')
        os.chmod(exclude, 0o444)
        self.addCleanup(os.chmod, exclude, 0o644)
        self.assertEqual(self.sync([A]), 'exposed')
        self.assertEqual(self.sync([A], dry=True), 'exposed')
        self.assertEqual(self.sync([A]), 'exposed', 'і коли писати вже нема чого')
        os.chmod(exclude, 0o644)
        self.assertEqual(self.sync([A]), 'ok')
        self.assertEqual(self.sync([A], dry=True), 'ok')
        self.assertEqual(self.sync([]), 'ok', 'нашого не лишилось: ховати нема чого')

    def test_deeply_nested_json_is_a_broken_file_not_an_error(self):
        for depth in (5000, 200000):       # перший читається, але не переписується; другий не читається зовсім
            raw = b'{"x":' + b'[' * depth + b']' * depth + b'}'
            self.put(raw)
            self.assertEqual(self.sync([A]), 'unreadable', depth)
            self.assertEqual(self.get(), raw)

    def test_broken_read_only_and_linked_files_are_left_alone(self):
        self.put(b'{"permissions": {')
        self.assertEqual(self.sync([A]), 'unreadable')
        self.assertEqual(self.get(), b'{"permissions": {')
        self.put(b'{}')
        os.chmod(self.path, 0o400)
        self.assertEqual(self.sync([A]), 'unreadable')
        os.chmod(self.path, 0o600)
        os.rename(self.path, self.path + '.real')
        os.symlink(self.path + '.real', self.path)
        self.assertEqual(self.sync([A]), 'unreadable')
        self.assertTrue(os.path.islink(self.path))
        self.assertEqual(self.saved, [])

    def test_an_edit_during_our_write_is_not_lost(self):
        self.put(b'{}')
        real = cs.rewrite

        def race(*a, **k):
            out = real(*a, **k)
            self.put(b'{"theirs": 1}')
            return out
        with mock.patch.object(cs, 'rewrite', race):
            self.assertEqual(self.sync([A]), 'changed')
        self.assertEqual(self.get(), b'{"theirs": 1}')
        self.assertEqual(self.saved[-1], {})
        self.assertEqual(self.sync([A], dry=True), 'stale')
        self.assertEqual(self.sync([A]), 'ok')
        self.assertEqual(self.sync([A], dry=True), 'ok')

    def test_a_write_that_fails_is_said_until_a_write_succeeds(self):
        folder = os.path.dirname(self.path)

        def locked():
            os.chmod(folder, 0o555)
            self.addCleanup(os.chmod, folder, 0o755)
            return lambda: os.chmod(folder, 0o755)

        def full():
            p = mock.patch.object(cs.agent_clients, '_write', mock.Mock(side_effect=OSError(28, 'No space left on device')))
            p.start()
            self.addCleanup(p.stop)
            return p.stop
        for name, fail in (('unwritable folder', locked), ('full disk', full)):
            for before, after in (([A], [A, B]), ([A, B], [A])):          # додати й прибрати
                with self.subTest(name, after=len(after)):
                    self.assertEqual(self.sync(before), 'ok')
                    held, record = self.get(), self.saved[-1]
                    mend = fail()
                    self.assertEqual(self.sync(after), 'unwritten')
                    self.assertEqual(self.get(), held, 'попередній доступ лишився')
                    self.assertEqual(self.saved[-1], record)
                    self.assertEqual(self.sync(after, dry=True), 'stale', 'невдалий запис не стає «ok»')
                    mend()
                    self.assertEqual(self.sync(after), 'ok')
                    self.assertEqual(self.sync(after, dry=True), 'ok')

    def test_a_folder_closed_for_writing_costs_no_registry_write_however_often_it_is_read(self):
        folder = os.path.dirname(self.path)
        self.assertEqual(self.sync([A]), 'ok')
        record, saves = self.saved[-1], len(self.saved)
        os.chmod(folder, 0o555)
        self.addCleanup(os.chmod, folder, 0o755)
        for _ in range(3):
            self.assertEqual(cs.sync(self.space, [A, B], record, self.saved.append, connected=True), 'unwritten')
        self.assertEqual(len(self.saved), saves)
        os.chmod(folder, 0o755)
        empty = os.path.join(self.home, 'spaces', 'q')                    # `.claude` ще нема, а простір закритий від запису
        os.makedirs(empty)
        os.chmod(empty, 0o555)
        self.addCleanup(os.chmod, empty, 0o755)
        self.assertEqual(cs.sync(empty, [A], {}, self.saved.append, connected=True), 'unwritten')
        self.assertEqual(len(self.saved), saves)

    def test_a_registry_that_cannot_be_written_is_said_and_the_folder_stays_listed_as_ours(self):
        self.assertEqual(self.sync([A, B]), 'ok')
        held, record = self.get(), self.saved[-1]
        broken = mock.Mock(side_effect=spaces.SpacesError('spaces-unwritable', 'spaces.json', 'full'))
        self.assertEqual(cs.sync(self.space, [A], record, broken, connected=True), 'unwritten')
        self.assertEqual(self.get(), held, 'теку B не прибрано')
        self.assertEqual(self.sync([A], dry=True), 'stale', 'невдалий запис не стає «ok»')
        self.assertEqual(self.sync([A]), 'ok')

    def test_a_record_that_fails_after_the_file_was_written_is_no_error(self):
        self.assertEqual(self.sync([A, B]), 'ok')
        record, calls = self.saved[-1], []

        def second_fails(value):
            calls.append(value)
            if len(calls) > 1:
                raise spaces.SpacesError('spaces-unwritable', 'spaces.json', 'full')
        self.assertEqual(cs.sync(self.space, [A], record, second_fails, connected=True), 'ok')
        self.assertNotIn(cs.deny_rule(B), self.get().decode('utf-8'))

    def test_a_file_that_is_only_out_of_date_is_not_called_a_failure(self):
        self.assertEqual(self.sync([A, B]), 'ok')
        self.assertEqual(self.sync([A], dry=True), 'stale', 'теки не стало')
        self.put(b'{}')
        self.assertEqual(self.sync([A, B], dry=True), 'stale', 'правила прибрано руками')
        with mock.patch.object(cs.agent_clients, '_write', side_effect=OSError(28, 'full')):
            self.assertEqual(self.sync([A, B]), 'unwritten')
        self.assertEqual(self.sync([A, B]), 'ok')
        self.put(b'{}')
        self.assertEqual(self.sync([A, B], dry=True), 'stale', 'після вдалого запису минулий збій забуто')

    def test_without_claude_code_a_deleted_file_is_not_made_again(self):
        self.assertEqual(self.sync([A]), 'ok')
        os.remove(self.path)
        self.assertEqual(self.sync([A], connected=False), 'not-connected')
        self.assertFalse(os.path.exists(self.path))
        self.assertEqual(self.saved[-1], {})

    def test_rules_that_stay_without_claude_code_are_said(self):
        self.assertEqual(self.sync([A]), 'ok')
        self.assertEqual(self.sync([A], connected=False, dry=True), 'left')
        self.assertEqual(self.sync([A], connected=False), 'left')
        os.chmod(os.path.dirname(self.path), 0o555)
        self.addCleanup(os.chmod, os.path.dirname(self.path), 0o755)
        self.assertEqual(self.sync([], connected=False), 'unwritten', '«Відключити», а прибрати не вдалося')
        self.assertEqual(self.sync([A], connected=False, dry=True), 'left')
        os.chmod(os.path.dirname(self.path), 0o755)
        self.assertEqual(self.sync([], connected=False), 'not-connected')
        self.assertEqual(self.sync([], connected=False, dry=True), 'none')

    def test_a_deny_of_ours_alone_is_not_called_left(self):
        self.assertEqual(self.sync([A]), 'ok')
        for dry in (True, False, True):                                     # файл ще з читанням, потім лише з забороною
            got = self.sync([], connected=False, deny_only=[A], dry=dry)
        self.assertEqual(got, 'not-connected')
        self.assertEqual(json.loads(self.get())['permissions'], {'deny': [cs.deny_rule(A)]})
        self.assertEqual(self.sync([], connected=False, deny_only=[A]), 'not-connected')

    def test_a_reading_rule_the_designer_removed_by_hand_is_not_called_left(self):
        self.assertEqual(self.sync([A]), 'ok')
        doc = json.loads(self.get())
        del doc['permissions']['allow']
        self.put(json.dumps(doc).encode())
        self.assertEqual(self.sync([A], connected=False, dry=True), 'not-connected')
        self.assertEqual(self.sync([A], connected=False), 'not-connected')

    def test_a_removal_that_fails_is_said(self):
        self.assertEqual(self.sync([A]), 'ok')
        with mock.patch.object(cs.agent_clients, '_remove', side_effect=OSError(13, 'denied')):
            self.assertEqual(self.sync([]), 'unwritten')
        self.assertEqual(self.sync([], dry=True), 'stale')
        self.assertEqual(self.sync([]), 'ok')
        self.assertFalse(os.path.exists(self.path))

    def test_a_read_only_file_is_said_and_the_state_goes_away(self):
        self.assertEqual(self.sync([A]), 'ok')
        os.chmod(self.path, 0o400)
        for folders in ([A, B], []):
            self.assertEqual(self.sync(folders), 'unreadable')
            self.assertEqual(self.sync(folders, dry=True), 'unreadable')
        os.chmod(self.path, 0o600)
        self.assertEqual(self.sync([A, B], dry=True), 'stale', 'файл ще не записаний')
        self.assertEqual(self.sync([A, B]), 'ok')
        self.assertEqual(self.sync([A, B], dry=True), 'ok')

    def test_the_record_is_written_before_the_file(self):
        self.put(b'{}')
        seen = []
        cs.sync(self.space, [A], {}, lambda r: seen.append((r, self.get())), connected=True)
        self.assertEqual(seen[0][1], b'{}')
        self.assertEqual(seen[0][0]['deny'], [cs.deny_rule(A)])

    def test_a_space_that_is_the_home_folder_is_never_written(self):
        self.assertEqual(cs.sync(self.home, [A], {}, self.saved.append, connected=True), 'unreadable')
        self.assertFalse(os.path.exists(os.path.join(self.home, '.claude')))


class Apply(Space):
    def setUp(self):
        super().setUp()
        os.makedirs(os.environ['DEAI_HOME'])
        self.repo = os.path.join(self.home, 'Work', 'repo')
        os.makedirs(self.repo)
        with open(spaces.registry_path(), 'w') as f:
            json.dump({'version': 1, 'current': 'p', 'spaces': [{'id': 'p', 'path': self.space}]}, f)
        self.c = agent_clients.ctx(8901, os.path.dirname(HERE), 'p')

    def folders(self):
        return [r[len('Read(/'):-len('/**)')] for r in json.loads(self.get())['permissions']['allow']]

    def test_only_a_connected_claude_code_gets_the_folders_and_disconnect_takes_them_back(self):
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        self.assertEqual(cs.apply('p', self.c), 'not-connected')
        self.assertFalse(os.path.exists(self.path))
        agent_clients.connect(self.space, 'claude', self.c)
        connected = self.get()
        self.assertEqual(cs.apply('p', self.c), 'ok')
        self.assertEqual(self.folders(), [self.repo])
        self.assertEqual(cs.apply('p', self.c, disconnect=True), 'not-connected')
        self.assertEqual(self.get(), connected)
        agent_clients.disconnect(self.space, 'claude', self.c)
        self.assertFalse(os.path.exists(self.path))

    def test_when_we_are_not_sure_reading_goes_and_the_deny_stays(self):
        agent_clients.connect(self.space, 'claude', self.c)
        other = self.second_repo()
        for path in (self.repo, other):
            spaces.change_context('p', {'op': 'folder-add', 'path': path})
        read, deny = cs.read_rule(self.repo), cs.deny_rule(self.repo)
        perms = lambda: json.loads(self.get()).get('permissions', {})
        for state in ('timeout', 'unreadable', 'missing', 'moved'):
            with self.subTest(state=state):
                cs.apply('p', self.c, states={self.repo: 'ok', other: 'ok'})
                self.assertEqual(cs.apply('p', self.c, states={self.repo: state, other: 'ok'}), 'ok')
                self.assertIn(deny, perms()['deny'])
                self.assertEqual(read in perms().get('allow', []), state == 'timeout')
                self.assertIn(cs.deny_rule(other), perms()['deny'])
        spaces.change_context('p', {'op': 'folder-remove', 'path': self.repo})
        cs.apply('p', self.c, states={other: 'missing'})
        self.assertEqual(perms(), {**perms(), 'deny': [cs.deny_rule(other)]}, 'тека, якої нема в контексті, не лишає нічого')
        cs.apply('p', self.c, disconnect=True)
        self.assertNotIn('permissions', json.loads(self.get()), '«Відключити» прибирає й заборону')

    def test_a_folder_that_is_refused_now_loses_the_deny_with_the_reading(self):
        """Теку, в якій тепер лежить задача простору, агент мусить редагувати: записана раніше заборона не лишається."""
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        connected = self.get()
        for state in ('space-in-path', 'path-in-space', 'path-too-broad', 'path-system'):
            with self.subTest(state=state):
                cs.apply('p', self.c, states={self.repo: 'ok'})
                self.assertIn(cs.deny_rule(self.repo), json.loads(self.get())['permissions']['deny'])
                self.assertEqual(cs.apply('p', self.c, states={self.repo: state}), 'ok')
                self.assertEqual(self.get(), connected)

    def tasks(self, *dirs):
        with open(os.path.join(self.space, 'tasks.json'), 'w') as f:
            json.dump({'tasks': {f't{i}': {'dir': d, 'title': 'x'} for i, d in enumerate(dirs)}}, f)

    def test_a_folder_replaced_by_a_link_onto_our_own_takes_the_deny_away(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        connected, task, harmless = self.get(), os.path.join(self.home, 'tasks', 't1'), self.second_repo()
        os.makedirs(task)
        self.tasks(task)
        for where, kept in ((self.space, False), (task, False), (self.home, False), (harmless, True)):
            with self.subTest(where=where):
                cs.apply('p', self.c)
                self.assertIn(cs.deny_rule(self.repo), json.loads(self.get())['permissions']['deny'])
                os.rename(self.repo, self.repo + '-x')
                os.symlink(where, self.repo)
                self.assertEqual(cs.apply('p', self.c), 'ok')
                if kept:
                    self.assertEqual(json.loads(self.get())['permissions']['deny'], [cs.deny_rule(self.repo)])
                else:
                    self.assertEqual(self.get(), connected)
                os.unlink(self.repo)
                os.rename(self.repo + '-x', self.repo)

    def test_a_silent_folder_around_a_task_keeps_neither_rule(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        connected, silent = self.get(), {self.repo: 'timeout'}
        for name, task in (('task inside the folder', os.path.join(self.repo, 'task')), ('folder inside a task', os.path.dirname(self.repo)),
                           ('task elsewhere', os.path.join(self.home, 'tasks', 't1'))):
            with self.subTest(name):
                self.tasks()
                cs.apply('p', self.c, states={self.repo: 'ok'})
                self.tasks(task)
                self.assertEqual(cs.apply('p', self.c, states=silent), 'ok')
                if name == 'task elsewhere':
                    self.assertEqual(json.loads(self.get())['permissions'], {'allow': [cs.read_rule(self.repo)], 'deny': [cs.deny_rule(self.repo)]})
                else:
                    self.assertEqual(self.get(), connected)

    def test_a_folder_that_was_never_granted_gets_no_deny_while_we_are_not_sure(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        connected = self.get()
        for state in ('timeout', 'missing', 'path-in-space'):
            cs.apply('p', self.c, states={self.repo: state})
            self.assertEqual(self.get(), connected, state)

    def test_the_designers_own_allow_does_not_cost_the_deny_on_a_slow_folder(self):
        agent_clients.connect(self.space, 'claude', self.c)
        doc = json.loads(self.get())
        doc.setdefault('permissions', {})['allow'] = [cs.read_rule(self.repo)]
        self.put(json.dumps(doc).encode())
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        cs.apply('p', self.c)
        cs.apply('p', self.c, states={self.repo: 'timeout'})
        self.assertEqual(json.loads(self.get())['permissions'], {'allow': [cs.read_rule(self.repo)], 'deny': [cs.deny_rule(self.repo)]})

    def test_a_folder_that_is_gone_is_not_passed_and_comes_back_by_itself(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        cs.apply('p', self.c)
        os.rename(self.repo, self.repo + '-x')
        cs.apply('p', self.c)
        self.assertEqual(json.loads(self.get())['permissions'], {'deny': [cs.deny_rule(self.repo)]})
        os.rename(self.repo + '-x', self.repo)
        cs.apply('p', self.c)
        self.assertEqual(self.folders(), [self.repo])

    def test_a_folder_that_does_not_answer_keeps_what_it_had(self):
        record = cs.wanted([self.repo])
        ctx = dict(sc.empty(), folders=[self.repo])
        env = sc.Env(self.home, self.space, ())
        with mock.patch.object(sc, 'wait', side_effect=sc.Slow):
            self.assertEqual(cs.grantable(ctx, env, record), [self.repo])
            self.assertEqual(cs.grantable(ctx, env, {}), [])

    def test_the_start_step_syncs_every_space_with_a_context_and_logs_no_paths(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        cs.sync_spaces(8901, os.path.dirname(HERE))
        self.assertEqual(self.folders(), [self.repo])
        lines = []
        with mock.patch.object(cs, 'apply', side_effect=OSError(self.repo)):
            cs.sync_spaces(8901, os.path.dirname(HERE), log=lines.append)
        self.assertEqual(lines, ["context: skipped 'p': OSError"])

    def hidden(self):
        """Рядки exclude про файл налаштувань разом із нашою міткою."""
        with open(os.path.join(self.space, '.git', 'info', 'exclude'), encoding='utf-8') as f:
            rows = f.read().splitlines()
        return [ln for i, ln in enumerate(rows) if ln == '/' + cs.REL or (ln == agent_clients.EXCLUDE_MARK and rows[i + 1:i + 2] == ['/' + cs.REL])]

    def designers_settings_with_a_folder(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        self.put(b'{"env": {}}\n')
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        self.assertEqual(cs.apply('p', self.c), 'ok')
        self.assertEqual(self.hidden(), [agent_clients.EXCLUDE_MARK, '/' + cs.REL])

    def test_the_folders_go_first_and_the_hooks_keep_the_file_hidden_until_they_go(self):
        self.designers_settings_with_a_folder()
        spaces.change_context('p', {'op': 'folder-remove', 'path': self.repo})
        cs.apply('p', self.c)
        self.assertEqual(len(self.hidden()), 2, 'наші хуки ще у файлі')
        agent_clients.disconnect(self.space, 'claude', self.c)
        self.assertEqual(self.hidden(), [])
        self.assertEqual(json.loads(self.get()), {'env': {}})

    def test_the_hooks_go_first_and_the_rules_keep_the_file_hidden_until_they_go(self):
        self.designers_settings_with_a_folder()
        agent_clients.disconnect(self.space, 'claude', self.c)
        self.assertEqual(len(self.hidden()), 2, 'наші правила ще у файлі')
        spaces.change_context('p', {'op': 'folder-remove', 'path': self.repo})
        cs.apply('p', self.c)
        self.assertEqual(self.hidden(), [])

    def test_the_file_we_made_is_let_go_once_the_designer_keeps_something_in_it(self):
        subprocess.run(['git', '-C', self.space, 'init', '-q'], check=True, capture_output=True)
        saved = []
        self.assertEqual(cs.sync(self.space, [self.repo], {}, saved.append, connected=True), 'ok')
        self.assertEqual(self.hidden(), [agent_clients.EXCLUDE_MARK, '/' + cs.REL])
        doc = json.loads(self.get())
        doc['env'] = {'A': '1'}
        self.put(json.dumps(doc).encode())
        self.assertEqual(cs.sync(self.space, [], saved[-1], saved.append, connected=True), 'ok')
        self.assertEqual(json.loads(self.get()), {'env': {'A': '1'}})
        self.assertEqual(self.hidden(), [])
        self.assertEqual(cs.sync(self.space, [], saved[-1], saved.append, connected=True, dry=True), 'ok', 'наших шляхів у файлі нема: ховати нема чого')
        self.assertEqual(cs.sync(self.space, [], saved[-1], saved.append, connected=True), 'ok')
        self.assertEqual(self.hidden(), [])

    def second_repo(self):
        other = os.path.join(self.home, 'Work', 'other')
        os.makedirs(other, exist_ok=True)
        return other

    def test_a_slow_apply_does_not_orphan_the_rules_another_one_wrote(self):
        other = self.second_repo()
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': other})
        paused, go, real = threading.Event(), threading.Event(), cs.grantable

        def slow(*args):
            out = real(*args)
            if threading.current_thread().name == 'first':
                paused.set()
                go.wait(3)
            return out

        def second():
            spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
            cs.apply('p', self.c)
        with mock.patch.object(cs, 'grantable', slow):
            one = threading.Thread(target=cs.apply, args=('p', self.c), name='first')
            one.start()
            self.assertTrue(paused.wait(5))
            two = threading.Thread(target=second)
            two.start()
            two.join(1)
            go.set()
            one.join(10)
            two.join(10)
        self.assertEqual(sorted(self.folders()), sorted([self.repo, other]))
        for folder in (self.repo, other):
            spaces.change_context('p', {'op': 'folder-remove', 'path': folder})
        cs.apply('p', self.c)
        self.assertNotIn('permissions', json.loads(self.get()), 'жодного правила без теки в контексті')

    def test_a_space_that_is_gone_by_the_time_of_the_write_is_left_alone(self):
        agent_clients.connect(self.space, 'claude', self.c)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        before, real = self.get(), sc.folder_state

        def gone(path, env):
            with open(spaces.registry_path(), 'w') as f:
                json.dump({'version': 1, 'current': 'q', 'spaces': [{'id': 'q', 'path': self.space + '-q'}]}, f)
            return real(path, env)
        with mock.patch.object(sc, 'folder_state', gone):
            self.assertEqual(cs.apply('p', self.c), 'none')
        self.assertEqual(self.get(), before)

    def test_a_hung_folder_of_one_space_does_not_hold_the_write_of_another(self):
        other, q_dir = self.second_repo(), os.path.join(self.home, 'spaces', 'q')
        os.makedirs(q_dir)
        with open(spaces.registry_path(), 'w') as f:
            json.dump({'version': 1, 'current': 'p', 'spaces': [{'id': 'p', 'path': self.space}, {'id': 'q', 'path': q_dir}]}, f)
        c_q = agent_clients.ctx(8901, os.path.dirname(HERE), 'q')
        agent_clients.connect(self.space, 'claude', self.c)
        agent_clients.connect(q_dir, 'claude', c_q)
        spaces.change_context('p', {'op': 'folder-add', 'path': self.repo})
        spaces.change_context('q', {'op': 'folder-add', 'path': other})
        probing, release, real = threading.Event(), threading.Event(), sc.folder_state
        self.addCleanup(release.set)

        def state(path, env):
            if path == self.repo:
                probing.set()
                release.wait(20)
            return real(path, env)
        with mock.patch.object(sc, 'folder_state', state), mock.patch.object(sc, 'PROBE_S', 3):
            one = threading.Thread(target=cs.apply, args=('p', self.c))
            one.start()
            self.assertTrue(probing.wait(5))
            start = time.monotonic()
            self.assertEqual(cs.apply('q', c_q), 'ok')
            took = time.monotonic() - start
            release.set()
            one.join(10)
        self.assertLess(took, 1.5, 'чужа зависла тека не тримає запис цього простору')


if __name__ == '__main__':
    unittest.main()
