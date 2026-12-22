"""Маршрути контексту, хук старту, гайд, файл налаштувань і приватність (D1 T6). Сервер у процесі, тимчасові HOME і DEAI_HOME
(фікстура `test_spaces_serve`)."""
import contextlib
import io
import json
import os
import re
import shutil
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.parse
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_spaces_serve as base  # noqa: E402

serve = base.serve
import agent_clients  # noqa: E402
import agent_state  # noqa: E402
import context_scan  # noqa: E402
import space_context  # noqa: E402
import spaces  # noqa: E402
import spaces_guard  # noqa: E402

_REAL = None
_HOME = None


def setUpModule():
    global _REAL, _HOME
    _REAL = spaces_guard.snapshot()
    _HOME = mock.patch.dict(os.environ, {'DEAI_HOME': tempfile.mkdtemp(prefix='context-serve-')})
    _HOME.start()
    base.setUpModule()


def tearDownModule():
    base.tearDownModule()
    _HOME.stop()
    spaces_guard.assert_untouched(_REAL)


class Case(base.Fixture):
    def setUp(self):
        super().setUp()
        self.repo = os.path.join(os.path.realpath(self.home), 'Work', 'zz-private-repo')
        os.makedirs(os.path.join(self.repo, '.claude', 'skills', 'check'), exist_ok=True)
        with open(os.path.join(self.repo, 'CLAUDE.md'), 'w') as f:
            f.write('x' * 8000)
        with open(os.path.join(self.repo, '.claude', 'skills', 'check', 'SKILL.md'), 'w') as f:
            f.write('---\nname: check\ndescription: Checks\n---\n')
        self.addCleanup(self.reset)

    def reset(self):
        reg = spaces.read_registry()
        for s in reg['spaces']:
            s.pop('context', None)
            s.pop('contextWritten', None)
        with open(spaces.registry_path(), 'w') as f:
            json.dump(reg, f)
        shutil.rmtree(os.path.join(self.p_path, '.claude'), ignore_errors=True)
        for n in ('.mcp.json', 'CLAUDE.md', 'AGENTS.md'):
            with contextlib.suppress(FileNotFoundError):
                os.remove(os.path.join(self.p_path, n))

    def change(self, **op):
        return self.post('/api/space-context', dict(op, space=self.p_id))

    def context(self):
        st, d = self.jget(f'/api/space-context?space={self.p_id}')
        self.assertEqual(st, 200, d)
        return d

    def fill(self):
        for op in ({'op': 'folder-add', 'path': '~/Work/zz-private-repo'}, {'op': 'skill-add', 'name': 'check', 'from': self.repo},
                   {'op': 'pipeline', 'name': 'check', 'from': self.repo}):
            st, d = self.change(**op)
            self.assertEqual(st, 200, d)
        return d

    def start(self, client='claude', sid='s-1'):
        st, text = self.post_raw(f'/api/agent-state/{client}/start/{self.p_id}', {'session_id': sid})
        self.assertEqual(st, 200, text)
        out = json.loads(text)
        return (out.get('hookSpecificOutput') or {}).get('additionalContext') or out.get('additional_context') or out.get('additionalContext')


class Routes(Case):
    def test_add_read_and_remove(self):
        d = self.fill()
        self.assertEqual(d['folders'], [{'path': self.repo, 'name': 'zz-private-repo', 'short': '~/Work/zz-private-repo', 'state': 'ok',
                                         'claudeMd': True, 'skills': 1, 'skillsCut': False, 'tokens': (8000 + len('checkChecks')) // 4}])
        self.assertEqual(d['skills'], [{'name': 'check', 'from': self.repo, 'found': True}])
        self.assertEqual(d['pipeline'], {'name': 'check', 'from': self.repo})
        self.assertGreater(d['tokens'], d['folders'][0]['tokens'])
        self.assertEqual((d['rev'], d['settings']), (3, 'not-connected'))
        self.assertEqual(self.context(), d)
        st, d = self.change(op='folder-remove', path=self.repo)
        self.assertEqual((d['folders'], d['skills'][0]['found']), ([], False))

    def test_an_empty_context(self):
        d = self.context()
        self.assertEqual((d['folders'], d['skills'], d['pipeline'], d['tokens'], d['settings']), ([], [], None, 0, 'none'))

    def test_refusals_are_named_and_write_nothing(self):
        for op, status, code in (({'op': 'folder-add', 'path': self.p_path}, 400, 'path-in-space'),
                                 ({'op': 'folder-add', 'path': '~'}, 400, 'path-too-broad'),
                                 ({'op': 'folder-add', 'path': '~/nope'}, 400, 'path-missing'),
                                 ({'op': 'folder-add'}, 400, 'path-not-absolute'),
                                 ({'op': 'folder-move', 'path': '/none', 'to': self.repo}, 400, 'path-missing'),
                                 ({'op': 'notes', 'notes': 'x', 'base': ''}, 400, 'bad-op'),
                                 ({'op': 'nothing'}, 400, 'bad-op'), ({}, 400, 'bad-op')):
            st, d = self.change(**op)
            self.assertEqual((st, d['code']), (status, code), op)
        self.assertEqual(self.context()['rev'], 0)

    def test_the_same_folder_under_another_name(self):
        self.change(op='folder-add', path=self.repo)
        os.symlink(self.repo, os.path.join(self.home, 'Work', 'again'))
        self.addCleanup(os.unlink, os.path.join(self.home, 'Work', 'again'))
        st, d = self.change(op='folder-add', path='~/Work/again')
        self.assertEqual((st, d['code']), (400, 'path-dup'))

    def test_moving_a_folder(self):
        self.fill()
        os.rename(self.repo, self.repo + ' 2')
        self.addCleanup(shutil.rmtree, self.repo + ' 2', True)
        self.assertEqual(self.context()['folders'][0]['state'], 'missing')
        st, d = self.change(op='folder-move', path=self.repo, to=self.repo + ' 2')
        self.assertEqual((st, d['folders'][0]['state'], d['skills'][0]['found']), (200, 'ok', True), d)

    def test_a_move_without_the_old_path_is_not_an_add(self):
        st, d = self.change(op='folder-move', to=self.repo)
        self.assertEqual((st, d['code']), (400, 'bad-op'))
        self.assertEqual(self.context()['folders'], [])

    def test_a_folder_that_became_a_link_to_the_new_one(self):
        self.change(op='folder-add', path=self.repo)
        os.rename(self.repo, self.repo + '-new')
        os.symlink(self.repo + '-new', self.repo)
        self.addCleanup(shutil.rmtree, self.repo + '-new', True)
        self.addCleanup(os.unlink, self.repo)
        st, d = self.change(op='folder-add', path=self.repo + '-new')
        self.assertEqual((st, d.get('code')), (400, 'path-dup'), 'та сама тека під збереженою й новою назвою')

    def test_the_menu_of_skills(self):
        self.change(op='folder-add', path=self.repo)
        st, d = self.jget(f'/api/space-skills?space={self.p_id}')
        self.assertEqual([(g['title'], g['skills']) for g in d['groups']],
                         [('zz-private-repo', [{'name': 'check', 'from': self.repo, 'desc': 'Checks'}])])

    def test_the_menu_counts_late_folders_apart_from_late_groups_of_skills(self):
        self.change(op='folder-add', path=self.repo)
        late = (['user', 'plugins', self.repo], [])
        with mock.patch.object(context_scan, 'groups', lambda ctx, env: (late[1], late[0])):
            st, d = self.jget(f'/api/space-skills?space={self.p_id}')
        self.assertEqual((st, d['slow'], d['slowSkills']), (200, 1, ['user', 'plugins']))

    def test_foreign_pages_and_unknown_spaces(self):
        for path in ('/api/space-context', '/api/space-skills', '/api/space-instructions'):
            st, d = self.jget(f'{path}?space={self.p_id}', {'Sec-Fetch-Site': 'cross-site'})
            self.assertEqual(st, 403)
            st, d = self.jget(f'{path}?space={self.p_id}', {'Origin': 'http://localhost:1'})
            self.assertEqual(st, 403)
            st, d = self.jget(f'{path}?space=nope')
            self.assertEqual((st, d['code']), (404, 'unknown-space'))
        for path, body in (('/api/space-context', {'op': 'folder-add', 'path': self.repo}), ('/api/space-instructions', {'text': 'x', 'base': ''})):
            st, d = self.post(path, dict(body, space=self.p_id), {'Origin': 'http://evil.example'})
            self.assertEqual(st, 403, path)
        self.assertFalse(os.path.exists(os.path.join(self.p_path, 'AGENTS.md')))


class NoFolder(Case):
    def test_a_space_whose_folder_is_gone_has_no_context_routes(self):
        os.rename(self.e_path, self.e_path + '-gone')
        self.addCleanup(os.rename, self.e_path + '-gone', self.e_path)
        for path in ('/api/space-context', '/api/space-skills', '/api/space-instructions'):
            st, d = self.jget(f'{path}?space={self.e_id}')
            self.assertEqual((st, d.get('code')), (409, 'no-folder'), path)
        st, d = self.post('/api/space-context', {'space': self.e_id, 'op': 'folder-add', 'path': self.repo})
        self.assertEqual((st, d.get('code')), (409, 'no-folder'))


class Instructions(Case):
    """Поле «Інструкції» — власна частина AGENTS.md простору."""

    def read(self):
        st, d = self.jget(f'/api/space-instructions?space={self.p_id}')
        self.assertEqual(st, 200, d)
        return d

    def write(self, text, base=None):
        return self.post('/api/space-instructions', {'space': self.p_id, 'text': text, 'base': self.read()['hash'] if base is None else base})

    def file(self):
        with open(os.path.join(self.p_path, 'AGENTS.md'), encoding='utf-8', newline='') as f:
            return f.read()

    def test_read_write_and_the_block(self):
        d = self.read()
        self.assertEqual((d['exists'], d['text'], d['readonly']), (False, '', None))
        self.assertTrue(d['path'].endswith('AGENTS.md'))
        st, d = self.write('Ukrainian UI.')
        self.assertEqual((st, d['text'], self.file()), (200, 'Ukrainian UI.', 'Ukrainian UI.\n'), d)
        self.post('/api/agents-md', {'space': self.p_id})
        block = self.file()[:-len('\nUkrainian UI.\n')]
        self.assertEqual(self.write('Ukrainian UI.\nNo frameworks.')[0], 200)
        self.assertEqual(self.file(), block + '\nUkrainian UI.\nNo frameworks.\n')

    def test_refusals(self):
        self.write('mine')
        base = self.read()['hash']
        with open(os.path.join(self.p_path, 'AGENTS.md'), 'w') as f:
            f.write('theirs\n')
        for text, b, status, code in (('x', base, 409, 'changed'), (None, None, 400, 'bad-op'), ('<!-- deai:begin v1.0.0 -->\n<!-- deai:end -->', None, 400, 'marker'),
                                      ('x' * 70000, None, 413, 'too-big')):
            st, d = self.write(text, b) if text is not None else self.post('/api/space-instructions', {'space': self.p_id, 'text': 1, 'base': ''})
            self.assertEqual((st, d['code']), (status, code), code)
        self.assertEqual(self.file(), 'theirs\n')
        with mock.patch.object(serve.agents_md, 'write_own', side_effect=OSError('disk')):
            st, d = self.write('x')
        self.assertEqual((st, d['code']), (503, 'unwritable'))

    def test_the_estimate_counts_agents_md(self):
        before = self.context()['tokens']
        self.write('y' * 3999)
        self.assertEqual(self.context()['tokens'] - before, 1000)


class Start(Case):
    def write_own(self, text):
        st, d = self.post('/api/space-instructions', {'space': self.p_id, 'text': text, 'base': ''.join(self.jget(f'/api/space-instructions?space={self.p_id}')[1]['hash'])})
        self.assertEqual(st, 200, d)

    def test_every_client_gets_the_block_first_and_without_context_nothing_changes(self):
        plain = self.start(sid='a')
        self.assertTrue(plain.startswith('# Deai Canvas — live agent guide'))
        self.fill()
        self.write_own('Ukrainian UI.')
        for client in agent_state.CLIENTS:
            text = self.start(client, f'b-{client}')
            self.assertTrue(text.startswith(serve.context_block.HEAD), client)
            self.assertIn(f'"{self.repo}" (CLAUDE.md)', text)
            self.assertNotIn('Ukrainian UI.', text, 'інструкції агент читає з AGENTS.md сам')
            self.assertIn('\n\n# Deai Canvas — live agent guide', text)
            self.assertLessEqual(len(text), agent_state.START_MAX)
        self.reset()
        self.assertEqual(self.start(sid='c'), plain, 'без контексту — байт у байт')

    def test_the_prompt_hook_has_no_block(self):
        self.fill()
        st, text = self.post_raw(f'/api/agent-state/claude/prompt/{self.p_id}', {'session_id': 'p'})
        self.assertNotIn('Space context', text)

    def test_the_canvas_own_agent_gets_none(self):
        self.fill()
        with mock.patch.object(serve.Handler, '_own_agent', lambda h: {'space': self.p_id, 'task': 'x', 'running': True}):
            self.assertNotIn('Space context', self.start(sid='own'))

    def test_a_hung_folder_does_not_hold_the_hook(self):
        self.fill()
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(context_scan, 'folder_info', lambda p, e: release.wait(20)):
            before = time.monotonic()
            text = self.start(sid='hung')
        self.assertLess(time.monotonic() - before, 1.3, 'хук чекає диск 0,7 с, а не скільки Налаштування: `curl --max-time 2`')
        self.assertIn('# Deai Canvas', text)
        self.assertNotIn('zz-private-repo/CLAUDE.md', text)

    def ten(self, pad=200):
        """Десять тек (імена з `pad` зайвих знаків) і двадцять скілів — найбільше, що може бути."""
        self.fill()
        for i in range(9):
            d = os.path.join(os.path.realpath(self.home), 'Work', f'project number {i} ' + 'n' * pad)
            os.makedirs(os.path.join(d, '.claude', 'skills', f'skill-{i}'), exist_ok=True)
            with open(os.path.join(d, 'CLAUDE.md'), 'w') as f:
                f.write('x')
            for name in (f'skill-{i}', f'extra-{i}'):
                os.makedirs(os.path.join(d, '.claude', 'skills', name), exist_ok=True)
                with open(os.path.join(d, '.claude', 'skills', name, 'SKILL.md'), 'w') as f:
                    f.write('x')
            self.assertEqual(self.change(op='folder-add', path=d)[0], 200)
            for name in (f'skill-{i}', f'extra-{i}'):
                self.assertEqual(self.change(op='skill-add', name=name, **{'from': os.path.realpath(d)})[0], 200)

    def test_the_guide_is_whole_however_large_the_context(self):
        plain = self.start(sid='a')
        headings = [x for x in plain.split('\n') if x.startswith('## ')]
        self.assertIn('## Never', headings)
        self.ten()
        text = self.start(sid='b')
        for h in headings:
            self.assertIn('\n' + h + '\n', text)
        self.assertNotIn(agent_state.CUT, text)
        self.assertLessEqual(len(text), agent_state.START_MAX)
        block = text.split('\n\n# Deai Canvas')[0]
        self.assertTrue(block.startswith(serve.context_block.HEAD))
        self.assertIn('more (not listed here', block)
        cut = self.context()['cut']
        self.assertGreater(cut['folders'] + cut['skills'], 0, 'розділ каже те саме, що дістав агент')
        self.assertIn(serve.context_block.MORE.format(cut['folders'] or cut['skills']), block)

    def test_the_section_and_the_agent_count_the_cut_alike_whatever_the_state_lines(self):
        """Рядки стану міняються від старту до старту (перший, далі «без змін»), а в розділу — свої: місце для блоку те саме."""
        real = agent_state.block_room
        rooms = []

        def room(guide, lines):
            rooms.append((len(lines), real(guide, lines)))
            return rooms[-1][1]

        for pad in (1, 37, 90, 200):
            with self.subTest(pad=pad), mock.patch.object(agent_state, 'block_room', room):
                self.reset()
                self.ten(pad)
                for _ in range(2):
                    rooms.clear()
                    block = self.start(sid=f'n{pad}').split('\n\n# Deai Canvas')[0]
                    cut = self.context()['cut']
                    self.assertEqual(len({r for _n, r in rooms}), 1, rooms)
                    for n in (cut['folders'], cut['skills']):
                        if n:
                            self.assertIn(serve.context_block.MORE.format(n), block)

    def test_state_lines_longer_than_the_reserve_cost_the_block_not_the_guide(self):
        guide = 'g' * 6000
        short, long = agent_state.block_room(guide, 'x' * 100), agent_state.block_room(guide, 'x' * (agent_state.LINES_RESERVE + 300))
        self.assertEqual(short, agent_state.block_room(guide, 'x' * agent_state.LINES_RESERVE))
        self.assertEqual(long, short - 300)
        text = agent_state.start_text(guide, 'x' * (agent_state.LINES_RESERVE + 300), 'b' * long)
        self.assertTrue(text.startswith('b' * long + '\n\n' + guide))
        self.assertLessEqual(len(text), agent_state.START_MAX)

    def test_the_guide_tool_lists_what_the_start_text_cut(self):
        self.ten()
        with mock.patch.object(agent_state, 'block_room', return_value=1500):
            start = self.start(sid='e').split('\n\n# Deai Canvas')[0]
        self.assertIn('more (not listed here: call the Deai guide tool', start)
        self.assertNotIn('project number 8 ', start)
        st, guide = self.get(f'/api/agent-guide?space={self.p_id}')
        self.assertEqual(st, 200)
        block = guide.split('\n\n# Deai Canvas')[0]
        self.assertNotIn('more (', block)
        self.assertGreater(len(block), serve.context_block.BLOCK_MAX, 'інструмент не має межі старту')
        for i in range(9):
            self.assertIn(f'project number {i} ', block)
            self.assertIn(f'"skill-{i}"', block)
            self.assertIn(f'"extra-{i}"', block)

    def test_the_block_of_the_hook_and_of_the_section_never_passes_its_cap(self):
        self.ten()
        with mock.patch.object(serve.agent_guide, 'render_live', return_value='# Deai Canvas'):      # гайд малий — місця понад межу блоку
            block = self.start(sid='g').split('\n\n# Deai Canvas')[0]
            with mock.patch.object(serve.context_block, 'render', wraps=serve.context_block.render) as render:
                self.context()
        self.assertTrue(block.startswith(serve.context_block.HEAD))
        self.assertLessEqual(len(block), serve.context_block.BLOCK_MAX)
        self.assertEqual(render.call_args.args[1], serve.context_block.BLOCK_MAX, 'розділ міряє тим самим, що й хук')

    def test_the_room_counts_the_state_lines_the_hook_has(self):
        self.fill()
        with mock.patch.object(agent_state, 'block_room', wraps=agent_state.block_room) as room:
            text = self.start(sid='f')
        guide, lines = room.call_args.args
        self.assertTrue(text.endswith(f'{guide.rstrip(chr(10))}\n\n{lines}'))
        with mock.patch.object(agent_state, 'block_room', wraps=agent_state.block_room) as room:
            self.context()
        self.assertEqual(room.call_args.args[1].split('\n')[0].split(':')[0], lines.split('\n')[0].split(':')[0], 'розділ міряє з тими самими рядками стану')

    def test_a_slow_folder_is_named_in_the_start_text(self):
        self.fill()
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(context_scan, 'folder_info', lambda p, e: release.wait(20)):
            text = self.start(sid='slow')
        block = text.split('\n\n# Deai Canvas')[0]
        self.assertIn(f'{serve.context_block.SLOW}\n  - "{self.repo}"\n  - "check" from "{self.repo}"', block)
        self.assertIn('- Pipeline "check" comes from a place not reachable', block)

    def test_a_broken_context_leaves_the_hook_as_it_was(self):
        self.fill()
        err = io.StringIO()
        with mock.patch.object(context_scan, 'snapshot', side_effect=OSError(self.repo)), contextlib.redirect_stderr(err):
            text = self.start(sid='broken')
        self.assertTrue(text.startswith('# Deai Canvas'))
        self.assertIn('context: block skipped: OSError', err.getvalue())
        self.assertNotIn('zz-private-repo', err.getvalue())

    def test_the_guide_on_demand(self):
        st, plain = self.get(f'/api/agent-guide?space={self.p_id}')
        self.fill()
        st, text = self.get(f'/api/agent-guide?space={self.p_id}')
        self.assertTrue(text.startswith(serve.context_block.HEAD))
        self.assertTrue(text.endswith(plain))
        st, d = self.jget(f'/api/agent-guide?space={self.p_id}&format=json')
        self.assertTrue(d['context'].startswith(serve.context_block.HEAD))
        self.reset()
        self.assertEqual(self.get(f'/api/agent-guide?space={self.p_id}')[1], plain)
        self.assertNotIn('context', self.jget(f'/api/agent-guide?space={self.p_id}&format=json')[1])
        self.assertNotIn('Space context', serve._agent_guide_text(self.p_id))


class OneAnswer(Case):
    def test_every_read_of_the_context_answers_once(self):
        for route in ('space-context', 'space-skills', 'space-instructions'):
            with socket.create_connection(('127.0.0.1', self.port), timeout=5) as s:
                s.sendall(f'GET /api/{route}?space={self.p_id} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n'.encode())
                data = b''.join(iter(lambda: s.recv(65536), b''))
            self.assertEqual(re.findall(rb'HTTP/1\.\d (\d{3})', data), [b'200'], route)


class Settings(Case):
    FILE = property(lambda self: os.path.join(self.p_path, '.claude', 'settings.local.json'))

    def settings(self):
        with open(self.FILE, encoding='utf-8') as f:
            return json.load(f)

    def agent(self, on):
        st, d = self.post('/api/agents-md', {'space': self.p_id, 'agent': 'claude', 'connect': on})
        self.assertEqual(st, 200, d)
        return d

    def test_connect_writes_the_folders_and_disconnect_removes_them(self):
        self.fill()
        self.assertFalse(os.path.exists(self.FILE))
        self.agent(True)
        self.assertEqual(self.settings()['permissions'], {'allow': [f'Read(/{self.repo}/**)'], 'deny': [f'Edit(/{self.repo}/**)']})
        self.assertEqual(self.context()['settings'], 'ok')
        self.change(op='folder-remove', path=self.repo)
        self.assertNotIn('permissions', self.settings())
        self.change(op='folder-add', path=self.repo)
        self.assertIn('permissions', self.settings())
        d = self.agent(False)
        self.assertFalse(os.path.exists(self.FILE))

    def test_a_write_that_fails_is_told_by_the_change_and_after_a_reload(self):
        self.agent(True)
        self.assertEqual(self.change(op='folder-add', path=self.repo)[1]['settings'], 'ok')
        folder = os.path.dirname(self.FILE)
        os.chmod(folder, 0o555)
        self.addCleanup(os.chmod, folder, 0o755)
        st, d = self.change(op='folder-remove', path=self.repo)
        self.assertEqual((st, d['settings']), (200, 'unwritten'))
        self.assertIn('permissions', self.settings(), 'доступ лишився — про це й сказано')
        self.assertEqual(self.context()['settings'], 'unwritten')
        os.chmod(folder, 0o755)
        st, d = self.change(op='folder-add', path=self.repo)
        self.assertEqual(d['settings'], 'ok')
        self.assertEqual(self.context()['settings'], 'ok')

    def test_rules_that_a_disconnect_could_not_remove_are_said(self):
        self.agent(True)
        self.assertEqual(self.change(op='folder-add', path=self.repo)[1]['settings'], 'ok')
        with mock.patch.object(serve, '_context_apply', return_value='unwritten'):      # наші правила прибрати не вдалося
            self.agent(False)
        self.assertIn('permissions', self.settings())
        self.assertEqual(self.context()['settings'], 'left')

    def test_a_file_changed_while_writing_is_told_by_the_change(self):
        self.agent(True)
        with mock.patch.object(serve.context_settings.agent_clients, '_write', side_effect=ValueError('changed')):
            self.assertEqual(self.change(op='folder-add', path=self.repo)[1]['settings'], 'changed')

    def test_a_broken_file_is_named_and_left(self):
        self.agent(True)
        with open(self.FILE, 'w') as f:
            f.write('{ broken')
        st, d = self.change(op='folder-add', path=self.repo)
        self.assertEqual((st, d['settings']), (200, 'unreadable'))
        with open(self.FILE) as f:
            self.assertEqual(f.read(), '{ broken')

    def test_a_folder_that_vanished_leaves_the_file_at_the_next_session_start(self):
        self.agent(True)
        self.change(op='folder-add', path=self.repo)
        os.rename(self.repo, self.repo + '-x')
        self.addCleanup(shutil.rmtree, self.repo + '-x', True)
        self.start(sid='gone')
        deadline = time.monotonic() + 5
        while 'allow' in self.settings().get('permissions', {}) and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertEqual(self.settings()['permissions'], {'deny': [f'Edit(/{self.repo}/**)']}, 'читати зниклу теку не дозволено, редагувати — й далі заборонено')



class Hung(Case):
    def test_ten_hung_folders_hold_no_route_past_two_seconds(self):
        dirs = []
        for i in range(10):
            d = os.path.join(os.path.realpath(self.home), 'Work', f'hung-{i}')
            os.makedirs(d, exist_ok=True)
            self.assertEqual(self.change(op='folder-add', path=d)[0], 200)
            dirs.append(d)
        agent_clients.connect(self.p_path, 'claude', agent_clients.ctx(self.port, serve.UPDATER_ROOT, self.p_id))
        release = threading.Event()
        self.addCleanup(release.set)
        real_state, real_info = space_context.folder_state, context_scan.folder_info
        hang = mock.patch.object(space_context, 'folder_state', lambda p, e: release.wait(60) if p in dirs else real_state(p, e))
        with hang:
            for name, call in (('context', self.context), ('skills', lambda: self.jget(f'/api/space-skills?space={self.p_id}')),
                               ('change', lambda: self.change(op='folder-remove', path=dirs[0])),
                               ('add', lambda: self.change(op='folder-add', path=self.repo)),
                               ('agents-md', lambda: self.jget(f'/api/agents-md?space={self.p_id}'))):
                before = time.monotonic()
                got = call()
                self.assertLess(time.monotonic() - before, 2.0, name)
            with open(os.path.join(self.p_path, '.claude', 'settings.local.json'), encoding='utf-8') as f:
                self.assertIn(f'Read(/{self.repo}/**)', f.read(), 'здорова тека записана попри десять завислих')
            self.assertLessEqual(sum(t.name == 'deai-context-probe' and t.is_alive() for t in threading.enumerate()), 22,
                                 'на завислу теку — по одному потоку на подробиці й на стан, а не по одному на запит')
class Races(Case):
    """Зміни разом: жодне наше правило не переживає свою теку."""
    def setUp(self):
        super().setUp()
        self.both = ((self.p_id, self.p_path), (self.e_id, self.e_path))
        self.addCleanup(shutil.rmtree, os.path.join(self.e_path, '.claude'), True)
        self.addCleanup(lambda: os.path.exists(os.path.join(self.e_path, '.mcp.json')) and os.remove(os.path.join(self.e_path, '.mcp.json')))
        for sid, _ in self.both:
            self.assertEqual(self.post('/api/agents-md', {'space': sid, 'agent': 'claude', 'connect': True})[0], 200)
        self.dirs = {}
        for sid, _ in self.both:
            self.dirs[sid] = [os.path.join(os.path.realpath(self.home), 'Work', f'race-{sid}-{i}') for i in range(10)]
            for d in self.dirs[sid]:
                os.makedirs(d, exist_ok=True)

    def at_once(self, calls):
        out = []
        threads = [threading.Thread(target=lambda f=f: out.append(f())) for f in calls]
        for t in threads:
            t.start()
        for t in threads:
            t.join(30)
        self.assertEqual(len(out), len(calls))
        return out

    def calls(self, op):
        return [lambda s=sid, d=d: self.post('/api/space-context', {'space': s, 'op': op, 'path': d})[0]
                for sid, _ in self.both for d in self.dirs[sid]]

    def starts(self):
        return [lambda s=sid, i=i: self.post_raw(f'/api/agent-state/claude/start/{s}', {'session_id': f'r{i}'})[0]
                for sid, _ in self.both for i in range(5)]

    def settle(self):
        for t in threading.enumerate():
            if t.name == 'context-settings':
                t.join(10)

    def check_nothing_left(self):
        for sid, path in self.both:
            with open(os.path.join(path, '.claude', 'settings.local.json'), encoding='utf-8') as f:
                self.assertNotIn('permissions', json.load(f), sid)
            record = next(s for s in spaces.read_registry()['spaces'] if s['id'] == sid).get('contextWritten')
            self.assertFalse(record and (record.get('allow') or record.get('deny')), sid)

    def test_ten_adds_then_ten_removes_at_once_leave_nothing_of_ours(self):
        self.assertEqual(set(self.at_once(self.calls('folder-add'))), {200})
        self.assertEqual(set(self.at_once(self.calls('folder-remove'))), {200})
        self.check_nothing_left()

    def test_the_same_with_session_starts_syncing_in_between(self):
        for op in ('folder-add', 'folder-remove'):
            self.assertEqual(set(self.at_once(self.calls(op) + self.starts())), {200})
            self.settle()
        self.check_nothing_left()

    def test_a_folder_added_while_claude_is_disconnected_leaves_nothing(self):
        self.assertEqual(self.change(op='folder-add', path=self.repo)[0], 200)
        real, seen = serve.Handler._agent_write, []
        path = os.path.join(self.p_path, '.claude', 'settings.local.json')
        late = self.dirs[self.p_id][0]

        def write(folder, c, agent, on):
            with open(path, encoding='utf-8') as f:
                seen.append('permissions' in json.load(f))
            spaces.change_context(self.p_id, {'op': 'folder-add', 'path': late})
            serve._context_apply(self.p_id, self.port)
            return real(folder, c, agent, on)
        with mock.patch.object(serve.Handler, '_agent_write', staticmethod(write)):
            st, d = self.post('/api/agents-md', {'space': self.p_id, 'agent': 'claude', 'connect': False})
        self.assertEqual(st, 200, d)
        self.assertEqual(seen, [False], 'наші теки прибрано раніше, ніж хуки')
        with open(path, encoding='utf-8') as f:            # файл, що спорожнів не від наших хуків, лишається як `{}`
            self.assertEqual(json.load(f), {}, 'тека, додана посеред «Відключити», не лишає правил')
        self.assertIsNone(next(s for s in spaces.read_registry()['spaces'] if s['id'] == self.p_id).get('contextWritten'))


class Lengths(Case):
    """`Content-Length`, якому не можна вірити: відмова одразу, тіло не чекаємо."""
    def status_line(self, path, header):
        with socket.create_connection(('127.0.0.1', self.port), timeout=3) as s:
            s.sendall(f'POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Type: application/json\r\nContent-Length: {header}\r\n\r\n'.encode())
            data = b''
            while b'\r\n' not in data:
                chunk = s.recv(4096)
                if not chunk:
                    break
                data += chunk
        return data.split(b'\r\n', 1)[0].decode()

    def test_a_negative_garbage_or_absurd_length_is_refused_at_once(self):
        for path in ('/api/space-context', '/api/space-instructions'):
            for header, status in (('-1', 400), ('abc', 400), ('-99999999999', 400), ('99999999999', 413), (str(serve.CONTEXT_BODY_MAX + 1), 413)):
                with self.subTest(path=path, header=header):
                    self.assertIn(f' {status} ', self.status_line(path, header))


class Fresh(Case):
    """Щойно додана тека й тека, що повернулась: правила є, а «ok» сказано лише про файл, який такий, як має."""
    def setUp(self):
        super().setUp()
        self.other = os.path.join(os.path.realpath(self.home), 'Work', 'other-repo')
        os.makedirs(self.other, exist_ok=True)

    def connect(self):
        agent_clients.connect(self.p_path, 'claude', agent_clients.ctx(self.port, serve.UPDATER_ROOT, self.p_id))

    def rules(self):
        try:
            with open(os.path.join(self.p_path, '.claude', 'settings.local.json'), encoding='utf-8') as f:
                return json.load(f).get('permissions', {})
        except FileNotFoundError:
            return {}

    @contextlib.contextmanager
    def slow_details(self):
        """Подробиці теки (скіли, CLAUDE.md) читаються довше за ліміт відповіді; сама тека відповідає."""
        real = context_scan.folder_info

        def slow(path, env):
            time.sleep(2.2)
            return real(path, env)
        with mock.patch.object(context_scan, 'folder_info', slow):
            yield
        for t in threading.enumerate():
            if t.name == 'deai-context-probe':
                t.join(5)

    def test_slow_details_do_not_cost_the_rules(self):
        self.change(op='folder-add', path=self.other)
        self.connect()
        with self.slow_details():
            st, d = self.change(op='folder-add', path=self.repo)
            self.assertEqual((st, d['settings'], [f['state'] for f in d['folders']]), (200, 'ok', ['timeout', 'timeout']), d)
            self.assertEqual(self.rules()['allow'], [f'Read(/{self.other}/**)', f'Read(/{self.repo}/**)'])

    def test_the_folder_this_change_has_checked_is_granted_even_when_it_is_late_to_answer_again(self):
        self.connect()
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(space_context, 'folder_state', lambda p, e: release.wait(30) and 'ok'):
            st, d = self.change(op='folder-add', path=self.repo)
        self.assertEqual((st, d['settings']), (200, 'ok'), d)
        self.assertEqual(self.rules()['allow'], [f'Read(/{self.repo}/**)'])
        release.set()

    def test_a_folder_moved_while_its_state_is_late_is_granted_too(self):
        self.connect()
        self.change(op='folder-add', path=self.repo)
        moved = self.repo + ' moved'
        os.rename(self.repo, moved)
        self.addCleanup(shutil.rmtree, moved, True)
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(space_context, 'folder_state', lambda p, e: release.wait(30) and 'ok'):
            st, d = self.change(op='folder-move', path=self.repo, to=moved)
        self.assertEqual((st, d['settings']), (200, 'ok'), d)
        self.assertEqual(self.rules()['allow'], [f'Read(/{moved}/**)'])
        release.set()

    def test_opening_the_section_writes_what_is_not_written_yet(self):
        self.change(op='folder-add', path=self.repo)
        self.connect()
        self.assertEqual(self.rules(), {})
        self.assertEqual(self.context()['settings'], 'ok')
        self.assertEqual(self.rules()['allow'], [f'Read(/{self.repo}/**)'])

    def test_a_folder_that_came_back_heals_when_the_section_is_opened(self):
        self.connect()
        self.change(op='folder-add', path=self.repo)
        os.rename(self.repo, self.repo + '-x')
        self.addCleanup(shutil.rmtree, self.repo + '-x', True)
        self.assertEqual(self.context()['settings'], 'ok')
        self.assertNotIn('allow', self.rules())
        os.rename(self.repo + '-x', self.repo)
        d = self.context()
        self.assertEqual((d['settings'], self.rules()['allow']), ('ok', [f'Read(/{self.repo}/**)']))

    def test_a_section_whose_write_fails_is_not_called_ok(self):
        self.change(op='folder-add', path=self.repo)
        self.connect()
        with mock.patch.object(agent_clients, '_write', side_effect=OSError(28, 'full')):
            self.assertEqual(self.context()['settings'], 'unwritten')

    def test_a_removed_folder_loses_its_rules_even_when_the_answer_cannot_be_built(self):
        self.connect()
        self.change(op='folder-add', path=self.repo)
        with mock.patch.object(serve.context_block, 'render', side_effect=RuntimeError('boom')), \
                contextlib.redirect_stderr(io.StringIO()), contextlib.suppress(Exception):
            self.change(op='folder-remove', path=self.repo)
        deadline = time.monotonic() + 5
        while self.rules() and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertEqual(self.rules(), {})

    def test_a_change_waits_for_the_disk_one_limit_only(self):
        seen, real = [], context_scan.snapshot

        def snapshot(ctx, env, timeout=space_context.PROBE_S):
            seen.append(timeout)
            return real(ctx, env, timeout)
        same = space_context.same_folder

        def slow_same(*a, **kw):
            time.sleep(1.0)
            return same(*a, **kw)
        with mock.patch.object(context_scan, 'snapshot', snapshot), mock.patch.object(space_context, 'same_folder', slow_same):
            self.assertEqual(self.change(op='folder-add', path=self.repo)[0], 200)
        self.assertEqual(len(seen), 1)
        self.assertLess(seen[0], space_context.PROBE_S - 0.9, 'відповідь не починає другий ліміт')


class Privacy(Case):
    """Абсолютні шляхи тек і скілів не їдуть із машини: ні в публікацію, ні в спільні файли простору, ні в журнал. Інструкцій тут
    нема за рішенням: вони живуть у спільному AGENTS.md."""
    MARKS = (b'zz-private-repo',)

    def test_publication_and_shared_files_carry_nothing(self):
        self.fill()
        self.post('/api/agents-md', {'space': self.p_id})
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            st, d = self.post('/t/x/api/publish', {'build_only': True, 'it': 'it1'})
            self.start(sid='log')
        self.assertEqual((st, d.get('ok')), (200, True), d)
        seen = []
        roots = [self.p_path, os.path.join(self.home, 'deai-published')]
        for root in roots:
            for folder, dirs, files in os.walk(root):
                dirs[:] = [x for x in dirs if x != '.claude']          # локальний файл налаштувань: шляхи там і мають бути
                for name in files:
                    with open(os.path.join(folder, name), 'rb') as f:
                        data = f.read()
                    seen.append(os.path.join(folder, name))
                    for mark in self.MARKS:
                        self.assertNotIn(mark, data, os.path.join(folder, name))
        self.assertTrue([p for p in seen if p.endswith('.html')], 'публікація справді зібрана')
        self.assertTrue([p for p in seen if p.endswith('space.json')])
        for mark in self.MARKS:
            self.assertNotIn(mark.decode(), err.getvalue())

    def test_the_space_list_and_the_feedback_diagnostics_carry_nothing(self):
        self.fill()
        sp = next(s for s in spaces.read_registry()['spaces'] if s['id'] == self.p_id)
        diag = serve.feedback.build_diag({'space': sp, 'roots': [(self.p_path, '<space>')]})
        for text in (json.dumps(diag), self.get('/api/spaces')[1]):
            self.assertNotIn('zz-private-repo', text)


if __name__ == '__main__':
    unittest.main()
