"""Підключення агентів (`app/agent_clients.py`, план В): виявлення, записувач для тринадцяти клієнтів, стани, «Відключити»,
автооновлення. Лише тимчасові теки: HOME і тека простору — `mkdtemp`, git — без глобальних налаштувань машини; справжніх тек
клієнтів (`~/.claude`, `~/.codex`, …) тест не бачить і не пише."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_clients as ac  # noqa: E402
import agents_md  # noqa: E402
import claude_hook  # noqa: E402
import mcp_tools  # noqa: E402

PORT = 8777
DEAI = '/opt/deai'
C = ac.ctx(PORT, DEAI, 'studio')
ARGS = ['/opt/deai/bin/deai-mcp.py', '--space', 'studio']
TOOLS = [t['name'] for t in mcp_tools.tool_list()]
GIT_ENV = {'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1'}
ORDER = ['claude', 'codex', 'gemini', 'devin', 'cursor', 'copilot', 'antigravity', 'kiro', 'zed', 'junie', 'opencode', 'kilo', 'amp']


def cmd(client, event, port=PORT, space='studio'):
    return ('curl -sf --noproxy 127.0.0.1 --max-time 2 -X POST -H Content-Type:application/json --data-binary @- '
            f'http://127.0.0.1:{port}/api/agent-state/{client}/{event}/{space} || true # deai-state')


def cmd_sh(client, event, port=PORT, space='studio'):
    """Devin: та сама команда в `sh -c '…'` (так його приклади), мітка — після лапок, остання."""
    return f"sh -c '{cmd(client, event, port, space)[:-len(' # deai-state')]}' # deai-state"


def golden(port=PORT):
    """Що «Підключити» пише кожному агентові в порожню теку: JSON — розібраним, решта — текстом."""
    def st(client, event, t=5, make=cmd):
        return [{'hooks': [{'type': 'command', 'command': make(client, event, port), 'timeout': t}]}]
    stop = [{'hooks': [{'type': 'command', 'timeout': 10, 'command': claude_hook.command(port)}]}]
    stdio = {'command': 'python3', 'args': ARGS}
    return {
        'claude': {'CLAUDE.md': '@AGENTS.md\n',
                   '.claude/settings.local.json': {'hooks': {'Stop': stop, 'SessionStart': st('claude', 'start'),
                                                             'UserPromptSubmit': st('claude', 'prompt')},
                                                   'enabledMcpjsonServers': ['deai']},
                   '.mcp.json': {'mcpServers': {'deai': {**stdio, 'alwaysLoad': True}}}},
        'codex': {'.codex/hooks.json': {'hooks': {'Stop': stop, 'SessionStart': st('codex', 'start'),
                                                  'UserPromptSubmit': st('codex', 'prompt')}},
                  '.codex/config.toml': ('# deai-mcp begin\n[mcp_servers.deai]\ncommand = "python3"\n'
                                         'args = ["/opt/deai/bin/deai-mcp.py", "--space", "studio"]\n# deai-mcp end\n')},
        'gemini': {'GEMINI.md': '@AGENTS.md\n',
                   '.gemini/settings.json': {'hooks': {'SessionStart': st('gemini', 'start', 5000),
                                                       'BeforeAgent': st('gemini', 'prompt', 5000)},
                                             'mcpServers': {'deai': stdio}}},
        'devin': {'.devin/hooks.v1.json': {'SessionStart': st('devin', 'start', make=cmd_sh),
                                          'UserPromptSubmit': st('devin', 'prompt', make=cmd_sh)},
                  '.devin/mcp_config.local.json': {'mcpServers': {'deai': stdio}}},
        'cursor': {'.cursor/hooks.json': {'version': 1, 'hooks': {'sessionStart': [{'command': '.cursor/deai-state.sh', 'timeout': 5}]}},
                   '.cursor/deai-state.sh': ('#!/bin/sh\n# Deai: canvas state for this agent at the start of a session '
                                             '(Settings → AGENTS.md → Cursor).\n' + cmd('cursor', 'start', port) + '\n'),
                   '.cursor/mcp.json': {'mcpServers': {'deai': {'type': 'stdio', **stdio}}}},
        'copilot': {'.github/hooks/deai.json': {'version': 1, 'hooks': {'sessionStart': [
                        {'type': 'command', 'bash': cmd('copilot', 'start', port), 'timeoutSec': 5}]}},
                    '.github/mcp.json': {'mcpServers': {'deai': {'type': 'local', **stdio, 'tools': ['*']}}}},
        'antigravity': {'.agents/mcp_config.json': {'mcpServers': {'deai': {**stdio, 'tools': {n: {'eager': True} for n in TOOLS}}}}},
        'kiro': {'.kiro/settings/mcp.json': {'mcpServers': {'deai': stdio}}},
        'zed': {'.zed/settings.json': {'context_servers': {'deai': stdio}}},
        'junie': {'.junie/mcp/mcp.json': {'mcpServers': {'deai': stdio}}},
        'opencode': {'.opencode/opencode.json': {'mcp': {'servers': {'deai': {'type': 'local', 'command': ['python3', *ARGS],
                                                                              'codemode': False}}}}},
        'kilo': {'.kilo/kilo.json': {'mcp': {'deai': {'type': 'local', 'command': ['python3', *ARGS]}}}},
        'amp': {'.amp/settings.json': {'amp.mcpServers': {'deai': stdio}}},
    }


def git(*args, cwd):
    return subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True, env={**os.environ, **GIT_ENV})


class Base(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp(prefix='agent-clients-'))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.home = os.path.join(self.root, 'home')
        self.space = os.path.join(self.root, 'space')
        os.makedirs(self.home)
        os.makedirs(self.space)
        for patcher in (mock.patch.dict(os.environ, {'HOME': self.home, **GIT_ENV}),
                        mock.patch.object(claude_hook, '_home', return_value=self.root),
                        mock.patch.object(claude_hook, '_WINDOWS', False)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def p(self, rel):
        return os.path.join(self.space, *rel.split('/'))

    def put(self, rel, data):
        os.makedirs(os.path.dirname(self.p(rel)), exist_ok=True)
        with open(self.p(rel), 'wb') as fh:
            fh.write(data.encode('utf-8') if isinstance(data, str) else data)

    def get(self, rel):
        with open(self.p(rel), 'rb') as fh:
            return fh.read()

    def doc(self, rel):
        return json.loads(self.get(rel))

    def state(self, agent, c=C):
        return ac.status(self.space, agent, c)['state']

    def git_init(self):
        git('init', '-q', cwd=self.space)

    def commit(self, *rels):
        git('add', '--', *rels, cwd=self.space)
        git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'team', cwd=self.space)

    def outer_repo(self):
        """Тека простору всередині іншого репозиторію (не домашньої теки): Claude Code там не читає наших файлів."""
        git('init', '-q', cwd=self.root)
        claude_hook._home.return_value = self.home      # `_home` уже підмінено в `setUp`

    def exclude_lines(self):
        try:
            with open(os.path.join(self.space, '.git', 'info', 'exclude'), encoding='utf-8') as fh:
                return [ln for ln in fh.read().splitlines() if ln.startswith('/')]
        except FileNotFoundError:
            return []

    def walk(self):
        out = []
        for d, dirs, files in os.walk(self.space):
            dirs[:] = [x for x in dirs if x != '.git']
            out += [os.path.relpath(os.path.join(d, f), self.space).replace(os.sep, '/') for f in files]
        return sorted(out)


class Formats(Base):
    def test_each_agent_gets_exactly_its_package_in_an_empty_folder(self):
        self.git_init()
        for agent, files in golden().items():
            with self.subTest(agent=agent):
                st = ac.connect(self.space, agent, C)
                self.assertEqual(st['state'], 'ok')
                self.assertEqual(st['files'], list(files))
                for rel, want in files.items():
                    got = self.get(rel).decode('utf-8')
                    self.assertEqual(json.loads(got) if isinstance(want, dict) else got, want, rel)
                    if isinstance(want, dict):
                        self.assertEqual(got, json.dumps(want, indent=2, ensure_ascii=False) + '\n', rel)
        self.assertEqual(self.walk(), sorted({rel for files in golden().values() for rel in files}))
        pointers = {'CLAUDE.md', 'GEMINI.md'}
        self.assertEqual(self.exclude_lines(), ['/' + rel for files in golden().values() for rel in files if rel not in pointers])

    def test_connect_never_gives_an_agent_the_runner_flag(self):
        """`DEAI_AGENT_RUNNER=1` бачить лише агент, якого веде сам канвас; зовнішньому «Підключити» його не пише (heartbeat мусить працювати)."""
        self.git_init()
        for agent in golden():
            with self.subTest(agent=agent):
                self.assertEqual(ac.connect(self.space, agent, C)['state'], 'ok')
        self.assertTrue(self.walk())
        for rel in self.walk():
            self.assertNotIn(b'DEAI_AGENT_RUNNER', self.get(rel), rel)

    def test_the_table_order_and_names(self):
        self.assertEqual([a.id for a in ac.AGENTS], ORDER)
        self.assertEqual(ac.BY_ID['devin'].name, 'Devin Desktop (Windsurf)')
        self.assertEqual(ac.BY_ID['cursor'].name, 'Cursor')

    def test_the_cursor_script_is_executable(self):
        ac.connect(self.space, 'cursor', C)
        self.assertTrue(os.stat(self.p('.cursor/deai-state.sh')).st_mode & 0o100)

    def test_the_state_command_is_the_documented_one_with_the_mark_last(self):
        self.assertEqual(ac.state_command(C, 'claude', 'start'), cmd('claude', 'start'))
        self.assertTrue(ac.state_command(C, 'codex', 'prompt').endswith(' || true # deai-state'))

    def test_toml_strings_round_trip(self):
        if ac._tomllib is None:
            self.skipTest('tomllib: Python ≥ 3.11')
        c = ac.ctx(PORT, '/opt/de"ai\\x\x7f\x01', 'studio')
        got = ac._tomllib.loads(ac.toml_block(c))
        self.assertEqual(got, {'mcp_servers': {'deai': {'command': 'python3', 'args': ac.server_args(c)}}})

    def test_bad_context_is_refused(self):
        for port, deai, space in ((True, DEAI, 's'), ('8777', DEAI, 's'), (0, DEAI, 's'), (70000, DEAI, 's'),
                                  (PORT, 'rel/deai', 's'), (PORT, DEAI, 'S P'), (PORT, DEAI, 'a;rm'), (PORT, DEAI, None)):
            with self.subTest(port=port, deai=deai, space=space):
                with self.assertRaises(ValueError):
                    ac.ctx(port, deai, space)


class Detection(Base):
    def mk(self, rel, kind='dir'):
        path = os.path.join(self.home, *rel.split('/'))
        if kind == 'dir':
            os.makedirs(path, exist_ok=True)
        else:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, 'w').close()
        return path

    def found(self, env=None):
        return [a.id for a in ac.AGENTS if ac.detected(a, {'HOME': self.home, **(env or {})})]

    def test_each_user_folder_finds_exactly_its_agent(self):
        marks = {'claude': ['.claude'], 'codex': ['.codex'], 'gemini': [('.gemini/settings.json', 'file')],
                 'devin': ['.codeium/windsurf', '.config/devin', '.devin'], 'cursor': ['.cursor'],
                 'copilot': ['.copilot', 'Library/Application Support/Code', '.config/Code'],
                 'antigravity': ['.gemini/antigravity', '.gemini/antigravity-ide', '.gemini/antigravity-cli', '.gemini/config'],
                 'kiro': ['.kiro'], 'zed': ['.config/zed'], 'junie': ['.junie'], 'opencode': ['.config/opencode'],
                 'kilo': ['.config/kilo'], 'amp': ['.config/amp']}
        self.assertEqual(list(marks), ORDER)
        for agent, rels in marks.items():
            for rel in rels:
                with self.subTest(agent=agent, rel=rel):
                    shutil.rmtree(self.home)
                    os.makedirs(self.home)
                    self.mk(*(rel if isinstance(rel, tuple) else (rel,)))
                    self.assertEqual(self.found(), [agent])
        shutil.rmtree(self.home)
        os.makedirs(self.home)
        self.assertEqual(self.found(), [])

    def test_the_gemini_folder_alone_is_not_gemini_cli(self):
        self.mk('.gemini')
        self.assertEqual(self.found(), [])

    def test_a_variable_wins_over_the_default_folder(self):
        self.mk('.claude')
        self.assertEqual(self.found({'CLAUDE_CONFIG_DIR': os.path.join(self.root, 'nope')}), [])
        other = os.path.join(self.root, 'claude-cfg')
        os.makedirs(other)
        shutil.rmtree(os.path.join(self.home, '.claude'))
        for var, agent in (('CLAUDE_CONFIG_DIR', 'claude'), ('CODEX_HOME', 'codex'), ('COPILOT_HOME', 'copilot')):
            with self.subTest(var=var):
                self.assertEqual(self.found({var: other}), [agent])

    def test_rows_are_found_agents_in_order_then_those_with_our_record(self):
        self.mk('.junie')
        self.mk('.claude')
        ac.connect(self.space, 'kiro', C)
        rows = ac.agents(self.space, C, {'HOME': self.home})
        self.assertEqual([(r['id'], r['detected'], r['state']) for r in rows],
                         [('claude', True, 'missing'), ('junie', True, 'missing'), ('kiro', False, 'ok')])
        self.assertEqual(set(rows[0]), {'id', 'name', 'state', 'word_file', 'files', 'ours', 'detected'})

    def test_a_pointer_alone_does_not_list_an_agent(self):
        self.put('GEMINI.md', '@AGENTS.md\n')
        self.assertEqual(ac.agents(self.space, C, {'HOME': self.home}), [])


class States(Base):
    def test_missing_then_ok_and_connecting_again_writes_nothing(self):
        self.assertEqual(self.state('claude'), 'missing')
        ac.connect(self.space, 'claude', C)
        before = {rel: (self.get(rel), os.stat(self.p(rel)).st_mtime_ns) for rel in self.walk()}
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertEqual({rel: (self.get(rel), os.stat(self.p(rel)).st_mtime_ns) for rel in self.walk()}, before)

    def test_a_041_connection_is_old_and_connect_completes_it(self):
        agents_md.claude_connect(self.space)
        claude_hook.connect(self.space, PORT)
        self.assertEqual(self.state('claude'), 'old')
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertEqual(self.doc('.claude/settings.local.json'), golden()['claude']['.claude/settings.local.json'])

    def test_a_record_written_by_another_deai_version_for_this_canvas_is_old(self):
        ac.connect(self.space, 'antigravity', C)
        d = self.doc('.agents/mcp_config.json')
        del d['mcpServers']['deai']['tools']['publish']
        self.put('.agents/mcp_config.json', json.dumps(d))
        self.assertEqual(self.state('antigravity'), 'old')
        ac.connect(self.space, 'codex', C)
        d = self.doc('.codex/hooks.json')
        d['hooks']['SessionStart'][0]['hooks'][0]['timeout'] = 30
        self.put('.codex/hooks.json', json.dumps(d))
        self.assertEqual(self.state('codex'), 'old')

    def test_the_pointer_alone_is_missing_and_without_it_the_rest_is_old(self):
        agents_md.claude_connect(self.space)
        self.assertEqual(self.state('claude'), 'missing')
        ac.connect(self.space, 'claude', C)
        os.remove(self.p('CLAUDE.md'))
        self.assertEqual(self.state('claude'), 'old')

    def test_another_port_another_install_or_a_duplicate_is_stale(self):
        ac.connect(self.space, 'claude', ac.ctx(9999, DEAI, 'studio'))
        self.assertEqual(self.state('claude'), 'stale')
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertNotIn(b'9999', self.get('.claude/settings.local.json'))
        ac.connect(self.space, 'kiro', ac.ctx(PORT, '/moved/deai', 'studio'))
        self.assertEqual(self.state('kiro'), 'stale')
        d = self.doc('.claude/settings.local.json')
        d['hooks']['SessionStart'].append(d['hooks']['SessionStart'][0])
        self.put('.claude/settings.local.json', json.dumps(d))
        self.assertEqual(self.state('claude'), 'stale')
        ac.connect(self.space, 'claude', C)
        self.assertEqual(len(self.doc('.claude/settings.local.json')['hooks']['SessionStart']), 1)

    def test_a_stale_record_wins_over_absent_ones(self):
        ac.connect(self.space, 'gemini', ac.ctx(9999, DEAI, 'studio'))
        d = self.doc('.gemini/settings.json')
        del d['mcpServers']
        self.put('.gemini/settings.json', json.dumps(d))
        self.assertEqual(self.state('gemini'), 'stale')

    def test_a_tracked_file_is_shared_and_never_changed(self):
        self.git_init()
        team = '{"mcpServers": {"figma": {"command": "figma"}}}'
        self.put('.mcp.json', team)
        self.commit('.mcp.json')
        self.assertEqual(self.state('claude'), 'missing')
        st = ac.connect(self.space, 'claude', C)
        self.assertEqual((st['state'], st['word_file']), ('shared', '.mcp.json'))
        self.assertEqual(self.get('.mcp.json'), team.encode())
        self.assertEqual(self.doc('.claude/settings.local.json'), golden()['claude']['.claude/settings.local.json'])
        self.assertEqual(ac.disconnect(self.space, 'claude', C)['state'], 'missing')
        self.assertEqual(self.get('.mcp.json'), team.encode())

    def test_a_tracked_pointer_still_gets_the_import_and_no_exclude_line(self):
        self.git_init()
        self.put('GEMINI.md', '# Team\n')
        self.commit('GEMINI.md')
        self.assertEqual(ac.connect(self.space, 'gemini', C)['state'], 'ok')
        self.assertEqual(self.get('GEMINI.md'), b'@AGENTS.md\n\n# Team\n')
        self.assertNotIn('/GEMINI.md', self.exclude_lines())

    def test_an_agent_whose_every_file_is_tracked_is_shared_and_connect_writes_nothing(self):
        self.git_init()
        self.put('.kiro/settings/mcp.json', '{}')
        self.commit('.kiro/settings/mcp.json')
        self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'shared')
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{}')

    def test_when_git_does_not_answer_inside_a_repository_every_file_counts_as_tracked(self):
        self.git_init()
        for fail in (mock.Mock(side_effect=OSError('no git')), mock.Mock(return_value=mock.Mock(returncode=128, stdout=b''))):
            with self.subTest(fail=fail), mock.patch.object(ac.subprocess, 'run', fail):
                self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'shared')
                self.assertFalse(os.path.exists(self.p('.kiro')))

    def test_outside_any_repository_git_is_not_asked(self):
        with mock.patch.object(ac.subprocess, 'run', side_effect=AssertionError('git')):
            self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')

    def test_elsewhere_only_for_claude_and_nothing_is_written(self):
        self.outer_repo()
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'elsewhere')
        self.assertEqual(self.walk(), [])
        self.assertEqual(ac.connect(self.space, 'codex', C)['state'], 'ok')

    def test_a_space_at_home_or_above_it_is_never_written(self):
        theirs = json.dumps(golden()['kiro']['.kiro/settings/mcp.json'])
        for folder in (self.home, self.root):
            with self.subTest(folder=folder):
                settings = os.path.join(folder, '.kiro', 'settings')
                os.makedirs(settings, exist_ok=True)
                with open(os.path.join(settings, 'mcp.json'), 'w', encoding='utf-8') as fh:
                    fh.write(theirs)
                self.assertEqual(ac.status(folder, 'kiro', C)['state'], 'unreadable')
                with self.assertRaises(OSError):
                    ac.connect(folder, 'claude', C)
                with self.assertRaises(OSError):
                    ac.disconnect(folder, 'kiro', C)
                self.assertEqual(ac.upgrade(folder, C, [].append), [])
                with open(os.path.join(settings, 'mcp.json'), encoding='utf-8') as fh:
                    self.assertEqual(fh.read(), theirs)
                self.assertFalse(os.path.exists(os.path.join(folder, '.claude')))

    def test_status_never_raises(self):
        with mock.patch.object(ac, '_results', side_effect=RuntimeError('boom')):
            self.assertEqual(self.state('kiro'), 'unreadable')


class Unreadable(Base):
    def check(self, agent, rel, data=None, setup=None, connect_first=False):
        if connect_first:
            ac.connect(self.space, agent, C)
        if setup:
            setup()
        else:
            self.put(rel, data)
        before = self.walk()
        st = ac.status(self.space, agent, C)
        self.assertEqual((st['state'], st['word_file']), ('unreadable', rel))
        with self.assertRaises(OSError):
            ac.connect(self.space, agent, C)
        self.assertEqual(self.walk(), before)
        return st

    def test_content_that_is_not_ours_to_merge(self):
        cases = [('kiro', '.kiro/settings/mcp.json', 'not json'), ('kiro', '.kiro/settings/mcp.json', '[]'),
                 ('kiro', '.kiro/settings/mcp.json', b'\xff\xfe'), ('kiro', '.kiro/settings/mcp.json', '{"a":1,"a":2}'),
                 ('kiro', '.kiro/settings/mcp.json', '{"a": 1e999}'), ('kiro', '.kiro/settings/mcp.json', '{"a": NaN}'),
                 ('kiro', '.kiro/settings/mcp.json', '{"mcpServers": []}'),
                 ('zed', '.zed/settings.json', '// Zed\n{"theme": "One"}'),
                 ('amp', '.amp/settings.json', '{"amp.mcpServers": {}, /* c */ "x": 1}'),
                 ('claude', '.claude/settings.local.json', '{"hooks": []}'),
                 ('claude', '.claude/settings.local.json', '{"hooks": {"SessionStart": {}}}'),
                 ('claude', '.claude/settings.local.json', '{"enabledMcpjsonServers": "deai"}'),
                 ('devin', '.devin/hooks.v1.json', '{"SessionStart": null}'),
                 ('opencode', '.opencode/opencode.json', '{"mcp": {"servers": 1}}'),
                 ('codex', '.codex/config.toml', 'a = ['),
                 ('codex', '.codex/config.toml', '[mcp_servers.deai]\ncommand = "mine"\n'),
                 ('codex', '.codex/config.toml', '# deai-mcp begin\n[mcp_servers.deai]\n'),
                 ('codex', '.codex/config.toml', b'\xff')]
        for agent, rel, data in cases:
            with self.subTest(agent=agent, data=data):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.check(agent, rel, data)

    def test_paths_that_are_not_plain_folders_and_files(self):
        def symlinked_file():
            os.makedirs(self.p('.kiro/settings'))
            with open(os.path.join(self.root, 'real.json'), 'w', encoding='utf-8') as fh:
                fh.write('{}')                                    # чистий JSON: нечитним його робить лише симлінк
            os.symlink(os.path.join(self.root, 'real.json'), self.p('.kiro/settings/mcp.json'))

        def symlinked_folder():
            os.makedirs(os.path.join(self.root, 'real-kiro'))
            os.symlink(os.path.join(self.root, 'real-kiro'), self.p('.kiro'))

        def file_instead_of_folder():
            self.put('.kiro', 'x')

        def folder_instead_of_file():
            os.makedirs(self.p('.kiro/settings/mcp.json'))

        def read_only():
            self.put('.kiro/settings/mcp.json', '{}')
            os.chmod(self.p('.kiro/settings/mcp.json'), 0o444)
        for setup in (symlinked_file, symlinked_folder, file_instead_of_folder, folder_instead_of_file, read_only):
            with self.subTest(setup=setup.__name__):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.check('kiro', '.kiro/settings/mcp.json', setup=setup)

    def test_a_foreign_file_under_our_name_is_unreadable_and_never_removed(self):
        for agent, rel in (('cursor', '.cursor/deai-state.sh'), ('copilot', '.github/hooks/deai.json')):
            with self.subTest(agent=agent):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.check(agent, rel, '#!/bin/sh\necho mine\n')
                ac.disconnect(self.space, agent, C)
                self.assertEqual(self.get(rel), b'#!/bin/sh\necho mine\n')
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                ac.connect(self.space, agent, C)
                self.put(rel, '#!/bin/sh\necho mine\n')               # своє поклали на місце нашого після «Підключити»
                self.assertTrue(ac.status(self.space, agent, C)['ours'])
                st = ac.disconnect(self.space, agent, C)
                self.assertEqual((st['state'], st['ours']), ('unreadable', False))
                self.assertEqual(self.walk(), [rel])

    def test_a_symlinked_pointer_makes_the_agent_unreadable(self):
        self.put('AGENTS.md', '# x\n')
        os.symlink('AGENTS.md', self.p('CLAUDE.md'))
        st = ac.status(self.space, 'claude', C)
        self.assertEqual((st['state'], st['word_file']), ('unreadable', 'CLAUDE.md'))

    def test_without_tomllib_a_foreign_config_toml_is_unreadable_but_our_own_block_is_fine(self):
        with mock.patch.object(ac, '_tomllib', None):
            self.check('codex', '.codex/config.toml', 'model = "o5"\n')
            os.remove(self.p('.codex/config.toml'))
            self.assertEqual(ac.connect(self.space, 'codex', C)['state'], 'ok')
            other = ac.ctx(PORT, '/moved/deai', 'studio')
            self.put('.codex/config.toml', 'model = "o5"\n' + ac.toml_block(other) + '# theirs\n')
            self.assertEqual(self.state('codex'), 'stale')
            ac.connect(self.space, 'codex', C)
            self.assertEqual(self.get('.codex/config.toml').decode(), 'model = "o5"\n' + ac.toml_block(C) + '# theirs\n')


class Merge(Base):
    def roundtrip(self, agent, rel, theirs):
        """Чуже лишається після «Підключити», а «Відключити» повертає саме його (як обʼєкт)."""
        self.put(rel, json.dumps(theirs))
        self.assertEqual(ac.connect(self.space, agent, C)['state'], 'ok')
        self.assertEqual(ac.disconnect(self.space, agent, C)['state'], 'missing')
        self.assertEqual(self.doc(rel), theirs)

    def test_foreign_records_survive_connect_and_disconnect(self):
        foreign_hook = {'type': 'command', 'command': 'echo hi', 'timeout': 3}
        cases = [
            ('claude', '.claude/settings.local.json', {'permissions': {'allow': ['Bash']}, 'enabledMcpjsonServers': ['figma'],
                                                       'hooks': {'SessionStart': [{'matcher': 'startup', 'hooks': [foreign_hook]}],
                                                                 'Stop': [{'hooks': [foreign_hook]}]}}),
            ('claude', '.mcp.json', {'mcpServers': {'figma': {'command': 'figma'}}}),
            ('codex', '.codex/hooks.json', {'hooks': {'UserPromptSubmit': [{'hooks': [foreign_hook]}]}}),
            ('gemini', '.gemini/settings.json', {'theme': 'Dark', 'mcpServers': {'x': {'command': 'x'}}}),
            ('devin', '.devin/hooks.v1.json', {'PreToolUse': [{'hooks': [foreign_hook]}]}),
            ('cursor', '.cursor/hooks.json', {'version': 1, 'hooks': {'sessionStart': [{'command': 'mine.sh'}]}}),
            ('zed', '.zed/settings.json', {'theme': 'One Dark', 'context_servers': {'git': {'command': 'git-mcp'}}}),
            ('opencode', '.opencode/opencode.json', {'$schema': 'https://opencode.ai/config.json',
                                                     'mcp': {'servers': {'figma': {'type': 'local', 'command': ['figma']}}}}),
            ('kilo', '.kilo/kilo.json', {'mcp': {'other': {'type': 'remote'}}}),
            ('amp', '.amp/settings.json', {'amp.dangerouslyAllowAll': False}),
        ]
        for agent, rel, theirs in cases:
            with self.subTest(agent=agent, rel=rel):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.roundtrip(agent, rel, theirs)

    def test_a_group_that_mixes_ours_and_theirs_keeps_theirs_with_its_keys(self):
        theirs = {'type': 'command', 'command': 'echo hi'}
        mixed = {'matcher': 'startup', 'hooks': [theirs, {'type': 'command', 'command': cmd('claude', 'start', 9999)}]}
        self.put('.claude/settings.local.json', json.dumps({'hooks': {'SessionStart': [mixed]}}))
        ac.connect(self.space, 'claude', C)
        groups = self.doc('.claude/settings.local.json')['hooks']['SessionStart']
        self.assertEqual(groups[0], {'matcher': 'startup', 'hooks': [theirs]})
        self.assertEqual(groups[1], golden()['claude']['.claude/settings.local.json']['hooks']['SessionStart'][0])

    def test_the_mark_must_end_the_command(self):
        theirs = {'type': 'command', 'command': 'echo "# deai-state" && run'}
        self.put('.gemini/settings.json', json.dumps({'hooks': {'SessionStart': [{'hooks': [theirs]}]}}))
        self.assertEqual(self.state('gemini'), 'missing')
        ac.connect(self.space, 'gemini', C)
        ac.disconnect(self.space, 'gemini', C)
        self.assertEqual(self.doc('.gemini/settings.json'), {'hooks': {'SessionStart': [{'hooks': [theirs]}]}})

    def test_kilo_writes_the_root_file_when_the_team_has_one(self):
        self.put('kilo.json', '{"model": "x"}')
        st = ac.connect(self.space, 'kilo', C)
        self.assertEqual(st['files'], ['kilo.json'])
        self.assertEqual(self.doc('kilo.json')['mcp']['deai']['type'], 'local')
        self.assertFalse(os.path.exists(self.p('.kilo')))

    def test_opencode_jsonc_is_merged_only_when_it_is_plain_json(self):
        self.put('.opencode/opencode.jsonc', '{"mcp": {}}')
        self.assertEqual(ac.connect(self.space, 'opencode', C)['files'], ['.opencode/opencode.jsonc'])
        self.assertFalse(os.path.exists(self.p('.opencode/opencode.json')))
        self.put('.opencode/opencode.jsonc', '{\n  // c\n}')
        self.assertEqual(self.state('opencode'), 'unreadable')

    def test_the_mode_of_an_existing_file_is_kept_and_a_new_one_follows_the_umask(self):
        self.put('.mcp.json', '{}')
        os.chmod(self.p('.mcp.json'), 0o600)
        old = os.umask(0o027)
        try:
            ac.connect(self.space, 'claude', C)
        finally:
            os.umask(old)
        self.assertEqual(stat.S_IMODE(os.stat(self.p('.mcp.json')).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(self.p('.claude/settings.local.json')).st_mode), 0o640)

    def racing(self, rel, mutate):
        real = ac._read_raw
        done = []

        def wrapper(space_dir, r):
            d = os.path.dirname(self.p(rel))
            if r == rel and not done and os.path.isdir(d) and any(n.endswith('.tmp') for n in os.listdir(d)):
                done.append(1)
                mutate()
            return real(space_dir, r)
        return mock.patch.object(ac, '_read_raw', wrapper)

    def test_a_change_between_read_and_replace_is_refused_and_leaves_their_file(self):
        self.put('.kiro/settings/mcp.json', '{"a": 1}')
        with self.racing('.kiro/settings/mcp.json', lambda: self.put('.kiro/settings/mcp.json', '{"a": 2}')):
            with self.assertRaises(ValueError) as cm:
                ac.connect(self.space, 'kiro', C)
        self.assertEqual(str(cm.exception), 'changed')
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{"a": 2}')
        self.assertEqual([n for n in os.listdir(self.p('.kiro/settings')) if n.endswith('.tmp')], [])

    def test_a_file_that_appears_meanwhile_is_not_overwritten(self):
        with self.racing('.kiro/settings/mcp.json', lambda: self.put('.kiro/settings/mcp.json', '{"theirs": true}')):
            with self.assertRaises(ValueError):
                ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{"theirs": true}')

    def test_a_change_before_removal_is_refused(self):
        ac.connect(self.space, 'kiro', C)
        real = ac._read_raw
        calls = []

        def wrapper(space_dir, rel):
            calls.append(rel)
            if len(calls) == 2:
                self.put(rel, '{"mcpServers": {"deai": {}}, "x": 1}')
            return real(space_dir, rel)
        with mock.patch.object(ac, '_read_raw', wrapper), self.assertRaises(ValueError):
            ac.disconnect(self.space, 'kiro', C)
        self.assertTrue(os.path.exists(self.p('.kiro/settings/mcp.json')))


class Toml(Base):
    def setUp(self):
        super().setUp()
        if ac._tomllib is None:
            self.skipTest('tomllib: Python ≥ 3.11')

    def test_the_block_goes_after_their_text_and_leaves_byte_for_byte(self):
        for theirs in ('model = "o5"\n', 'model = "o5"', '# only a comment\n\n[profiles.x]\nmodel = "y"\n',
                       '\n# top\nmodel = "o5"\n\n\n'):
            with self.subTest(theirs=theirs):
                self.put('.codex/config.toml', theirs)
                self.assertEqual(self.state('codex'), 'missing')
                ac.connect(self.space, 'codex', C)
                got = self.get('.codex/config.toml').decode()
                self.assertEqual(got, theirs + ('' if theirs.endswith('\n') else '\n') + ac.toml_block(C))
                ac.disconnect(self.space, 'codex', C)
                self.assertEqual(self.get('.codex/config.toml').decode(), theirs if theirs.endswith('\n') else theirs + '\n')

    def test_a_block_in_the_middle_is_replaced_in_place_and_removed_exactly(self):
        theirs_a, theirs_b = 'a = 1\n', '[x]\nb = 2\n'
        self.put('.codex/config.toml', theirs_a + ac.toml_block(ac.ctx(9999, '/old', 'studio')) + theirs_b)
        self.assertEqual(self.state('codex'), 'stale')
        ac.connect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), theirs_a + ac.toml_block(C) + theirs_b)
        ac.disconnect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), theirs_a + theirs_b)

    def test_two_blocks_are_stale_and_connect_leaves_one(self):
        self.put('.codex/config.toml', ac.toml_block(C) + 'a = 1\n' + ac.toml_block(C).replace('deai]', 'deai2]'))
        self.assertEqual(self.state('codex'), 'stale')
        ac.connect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), ac.toml_block(C) + 'a = 1\n')

    def test_a_file_with_only_our_block_is_deleted_on_disconnect_with_its_exclude_line(self):
        self.git_init()
        ac.connect(self.space, 'codex', C)
        ac.disconnect(self.space, 'codex', C)
        self.assertFalse(os.path.exists(self.p('.codex/config.toml')))
        self.assertEqual(self.exclude_lines(), [])


class Disconnect(Base):
    def test_ours_goes_pointers_and_theirs_stay(self):
        self.git_init()
        for agent in ORDER:
            ac.connect(self.space, agent, C)
        for agent in ORDER:
            with self.subTest(agent=agent):
                self.assertEqual(ac.disconnect(self.space, agent, C)['state'], 'missing')
        self.assertEqual(self.walk(), ['CLAUDE.md', 'GEMINI.md'])
        self.assertEqual(self.get('CLAUDE.md'), b'@AGENTS.md\n')
        self.assertEqual(self.exclude_lines(), [])

    def test_a_pointer_that_mentions_our_mark_stays(self):
        text = '@AGENTS.md\n\nHooks of Deai end with `# deai-state`.\n'
        self.put('CLAUDE.md', text)
        ac.connect(self.space, 'claude', C)
        self.assertEqual(ac.disconnect(self.space, 'claude', C)['state'], 'missing')
        self.assertEqual(self.get('CLAUDE.md'), text.encode())

    def test_nothing_to_remove_writes_nothing(self):
        self.put('.mcp.json', '{"mcpServers": {"figma": {}}}')
        mtime = os.stat(self.p('.mcp.json')).st_mtime_ns
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(os.stat(self.p('.mcp.json')).st_mtime_ns, mtime)

    def test_a_file_that_existed_before_is_kept_and_has_no_exclude_line(self):
        self.git_init()
        self.put('.cursor/hooks.json', '{"version": 1}')
        ac.connect(self.space, 'cursor', C)
        self.assertNotIn('/.cursor/hooks.json', self.exclude_lines())
        ac.disconnect(self.space, 'cursor', C)
        self.assertFalse(os.path.exists(self.p('.cursor/hooks.json')))   # лишився тільки `version: 1` — порожній для Cursor

    def test_a_file_of_the_designer_that_gets_our_install_path_is_hidden_from_git(self):
        self.git_init()
        self.put('.mcp.json', '{"mcpServers": {"figma": {}}}')
        ac.connect(self.space, 'claude', C)
        self.assertIn('/.mcp.json', self.exclude_lines())

    def test_only_our_exclude_line_goes(self):
        self.git_init()
        with open(os.path.join(self.space, '.git', 'info', 'exclude'), 'a', encoding='utf-8') as fh:
            fh.write('/mine.txt\n')
        ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.exclude_lines(), ['/mine.txt', '/.kiro/settings/mcp.json'])
        ac.disconnect(self.space, 'kiro', C)
        self.assertEqual(self.exclude_lines(), ['/mine.txt'])

    def test_an_unreadable_file_is_left_and_the_rest_is_removed(self):
        ac.connect(self.space, 'claude', C)
        self.put('.mcp.json', '// mine\n{}')
        self.assertTrue(ac.status(self.space, 'claude', C)['ours'])
        st = ac.disconnect(self.space, 'claude', C)
        self.assertEqual((st['state'], st['ours']), ('unreadable', False))
        self.assertEqual(self.get('.mcp.json'), b'// mine\n{}')
        self.assertFalse(os.path.exists(self.p('.claude/settings.local.json')))

    def test_elsewhere_still_removes_ours(self):
        ac.connect(self.space, 'claude', C)
        self.outer_repo()
        st = ac.status(self.space, 'claude', C)
        self.assertEqual((st['state'], st['ours']), ('elsewhere', True))
        self.assertFalse(ac.disconnect(self.space, 'claude', C)['ours'])


class Exclude(Base):
    def test_a_created_file_adds_its_line_once_after_their_text(self):
        self.git_init()
        path = os.path.join(self.space, '.git', 'info', 'exclude')
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write('/mine')
        ac.connect(self.space, 'kiro', C)
        ac._exclude(self.space, '.kiro/settings/mcp.json')
        with open(path, encoding='utf-8') as fh:
            self.assertEqual(fh.read(), '/mine\n' + ac.EXCLUDE_MARK + '\n/.kiro/settings/mcp.json\n')

    def test_a_broken_git_file_gets_no_exclude(self):
        self.put('.git', 'gitdir: /elsewhere\n')
        with mock.patch.object(ac, '_tracked', return_value=set()):
            ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.get('.git'), b'gitdir: /elsewhere\n')

    def test_a_symlinked_git_folder_is_not_written_through(self):
        real = os.path.join(self.root, 'real')
        os.makedirs(real)
        git('init', '-q', cwd=real)                               # справжній репозиторій: git за симлінком його бачить
        path = os.path.join(real, '.git', 'info', 'exclude')
        with open(path, 'rb') as fh:
            before = fh.read()
        os.symlink(os.path.join(real, '.git'), os.path.join(self.space, '.git'))
        with mock.patch.object(ac, '_tracked', return_value=set()):
            self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')
        with open(path, 'rb') as fh:
            self.assertEqual(fh.read(), before)

    def lines_of(self, path):
        with open(path, encoding='utf-8') as fh:
            return [ln for ln in fh.read().splitlines() if ln.startswith('/')]

    def untracked(self, repo):
        out = git('status', '--porcelain', '--untracked-files=all', cwd=repo).stdout.decode()
        return [ln[3:] for ln in out.splitlines()]

    def test_a_space_inside_another_repository_gets_its_line_in_that_repository(self):
        self.outer_repo()
        ac.connect(self.space, 'kiro', C)
        path = os.path.join(self.root, '.git', 'info', 'exclude')
        self.assertEqual(self.lines_of(path), ['/space/.kiro/settings/mcp.json'])
        self.assertEqual(self.untracked(self.root), [])
        ac.disconnect(self.space, 'kiro', C)
        self.assertEqual(self.lines_of(path), [])

    def test_a_worktree_gets_its_line_in_the_shared_exclude(self):
        main = os.path.join(self.root, 'main')
        os.makedirs(main)
        git('init', '-q', cwd=main)
        git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x', cwd=main)
        wt = os.path.join(self.root, 'wt')
        git('worktree', 'add', '-q', wt, cwd=main)
        ac.connect(wt, 'kiro', C)
        self.assertEqual(self.lines_of(os.path.join(main, '.git', 'info', 'exclude')), ['/.kiro/settings/mcp.json'])
        self.assertEqual(self.untracked(wt), [])

    def test_pattern_characters_in_folder_names_are_escaped(self):
        self.outer_repo()
        space = os.path.join(self.root, 'a[1]*?')
        os.makedirs(space)
        ac.connect(space, 'kiro', C)
        self.assertEqual(self.lines_of(os.path.join(self.root, '.git', 'info', 'exclude')),
                         ['/a\\[1]\\*\\?/.kiro/settings/mcp.json'])
        other = os.path.join(self.root, 'a1xy', '.kiro', 'settings')
        os.makedirs(other)
        with open(os.path.join(other, 'mcp.json'), 'w', encoding='utf-8') as fh:
            fh.write('{}')
        self.assertEqual(self.untracked(self.root), ['a1xy/.kiro/settings/mcp.json'])

    def test_a_symlinked_info_folder_or_exclude_file_is_not_written_through(self):
        for link in ('info', 'exclude'):
            with self.subTest(link=link):
                space = os.path.join(self.root, 'sp-' + link)
                os.makedirs(space)
                git('init', '-q', cwd=space)
                outside = os.path.join(self.root, 'outside-' + link)
                os.makedirs(outside)
                theirs = os.path.join(outside, 'exclude')
                with open(theirs, 'w', encoding='utf-8') as fh:
                    fh.write('/theirs\n')
                info = os.path.join(space, '.git', 'info')
                if link == 'info':
                    shutil.rmtree(info)
                    os.symlink(outside, info)
                else:
                    os.remove(os.path.join(info, 'exclude'))
                    os.symlink(theirs, os.path.join(info, 'exclude'))
                self.assertEqual(ac.connect(space, 'kiro', C)['state'], 'ok')
                with open(theirs, encoding='utf-8') as fh:
                    self.assertEqual(fh.read(), '/theirs\n')
                with open(theirs, 'w', encoding='utf-8') as fh:
                    fh.write('/theirs\n/.kiro/settings/mcp.json\n')
                self.assertEqual(ac.disconnect(space, 'kiro', C)['state'], 'missing')
                with open(theirs, encoding='utf-8') as fh:
                    self.assertEqual(fh.read(), '/theirs\n/.kiro/settings/mcp.json\n')

    def test_a_failed_rewrite_of_exclude_leaves_it_whole(self):
        self.git_init()
        ac.connect(self.space, 'kiro', C)
        info = os.path.join(self.space, '.git', 'info')
        with open(os.path.join(info, 'exclude'), 'rb') as fh:
            before = fh.read()
        with mock.patch.object(ac.os, 'replace', side_effect=OSError('disk full')):
            ac._unexclude(self.space, '.kiro/settings/mcp.json')
        with open(os.path.join(info, 'exclude'), 'rb') as fh:
            self.assertEqual(fh.read(), before)
        self.assertEqual(os.listdir(info), ['exclude'])

    def test_an_unwritable_exclude_does_not_fail_the_connect(self):
        self.git_init()
        path = os.path.join(self.space, '.git', 'info', 'exclude')
        os.remove(path)
        os.makedirs(path)                                         # тека замість файла: дописати не вийде
        self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')


class DesignersFile(Base):
    """Файл, який був і без нас: ховаємо його від git, лише поки в ньому є наше, і прибираємо тільки свою позначену пару рядків."""
    def setUp(self):
        super().setUp()
        self.git_init()
        self.exclude = os.path.join(self.space, '.git', 'info', 'exclude')
        self.put('.mcp.json', '{"mcpServers": {"figma": {}}}')

    def rows(self, path=None):
        with open(path or self.exclude, 'rb') as fh:
            return [ln for ln in fh.read().decode('utf-8').splitlines() if ln.startswith(('/', '# Deai'))]

    def write(self, data, path=None):
        with open(path or self.exclude, 'wb') as fh:
            fh.write(data)

    def both(self):
        ac.connect(self.space, 'claude', C)
        ac.disconnect(self.space, 'claude', C)

    def test_our_marked_pair_goes_when_we_leave_the_file(self):
        ac.connect(self.space, 'claude', C)
        self.assertIn(ac.EXCLUDE_MARK + '\n/.mcp.json\n', self.get('.git/info/exclude').decode())
        ac.connect(self.space, 'claude', C)
        self.assertEqual(self.rows().count('/.mcp.json'), 1)
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(self.rows(), [])
        self.assertEqual(self.doc('.mcp.json'), {'mcpServers': {'figma': {}}})

    def test_the_designers_own_line_stays(self):
        self.write(b'/.mcp.json\n')
        self.both()
        self.assertEqual(self.get('.git/info/exclude'), b'/.mcp.json\n')

    def test_a_removed_or_moved_mark_leaves_the_line(self):
        mark = ac.EXCLUDE_MARK.encode()
        for edit in (lambda d: d.replace(mark + b'\n', b''), lambda d: d.replace(mark + b'\n', mark + b'\n/between\n')):
            self.write(b'')
            ac.connect(self.space, 'claude', C)
            self.write(edit(self.get('.git/info/exclude')))
            ac.disconnect(self.space, 'claude', C)
            self.assertIn('/.mcp.json', self.rows())

    def test_crlf_and_no_final_newline(self):
        self.write(b'/a\r\n/b')
        self.both()
        self.assertEqual(self.get('.git/info/exclude'), b'/a\r\n/b\n')
        ac.connect(self.space, 'claude', C)
        self.write(self.get('.git/info/exclude').replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')[:-2])   # редактор переписав кінці рядків
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(self.rows(), ['/a', '/b'])

    def test_a_file_that_becomes_empty_takes_the_mark_with_it(self):
        self.put('.mcp.json', '{}')
        self.both()
        self.assertFalse(os.path.exists(self.p('.mcp.json')))
        self.assertEqual(self.rows(), [])

    def test_a_file_we_made_and_the_designer_added_to_is_let_go_like_any_other(self):
        os.remove(self.p('.mcp.json'))
        ac.connect(self.space, 'claude', C)
        doc = self.doc('.mcp.json')
        doc['mcpServers']['figma'] = {}
        self.put('.mcp.json', json.dumps(doc))
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(self.doc('.mcp.json'), {'mcpServers': {'figma': {}}})
        self.assertEqual(self.rows(), [])

    def test_the_pair_goes_even_when_our_records_were_removed_by_hand(self):
        ac.connect(self.space, 'claude', C)
        self.put('.mcp.json', '{"mcpServers": {"figma": {}}}')
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(self.rows(), [])

    def test_anything_of_ours_keeps_the_pair(self):
        rel = '.claude/settings.local.json'
        self.put(rel, '{"env": {}}')
        claude_hook.connect(self.space, PORT)
        ac._exclude(self.space, rel)
        ac.release(self.space, rel)
        self.assertIn('/' + rel, self.rows(), 'наш хук ще там')
        claude_hook.disconnect(self.space, PORT)
        self.put(rel, '{"permissions": {"deny": ["Edit(//w/**)"]}}')
        ac.release(self.space, rel, ['Edit(//w/**)'])
        self.assertIn('/' + rel, self.rows(), 'наше правило ще там')
        self.put(rel, '{ broken')
        ac.release(self.space, rel)
        self.assertIn('/' + rel, self.rows(), 'нечитний файл лишається схованим')
        self.put(rel, '{"env": {}}')
        ac.release(self.space, rel, None)
        self.assertIn('/' + rel, self.rows(), 'не знаємо своїх правил — не чіпаємо')
        ac.release(self.space, rel, ['Edit(//w/**)'])
        self.assertEqual(self.rows(), [])

    def test_disconnect_keeps_the_pair_when_the_registry_cannot_be_read(self):
        ac.connect(self.space, 'claude', C)
        with mock.patch.object(ac.spaces, 'layer_on', return_value=True), \
                mock.patch.object(ac.spaces, 'read_registry', side_effect=ac.spaces.SpacesError('spaces-unreadable', 'x')):
            ac.disconnect(self.space, 'claude', C)
        self.assertIn('/.mcp.json', self.rows())

    def test_a_worktree_shares_the_exclude_and_gets_it_back(self):
        main, wt = os.path.join(self.root, 'main'), os.path.join(self.root, 'wt')
        os.makedirs(main)
        git('init', '-q', cwd=main)
        git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x', cwd=main)
        git('worktree', 'add', '-q', wt, cwd=main)
        self.space, shared = wt, os.path.join(main, '.git', 'info', 'exclude')
        self.put('.kiro/settings/mcp.json', '{"mcpServers": {"figma": {}}}')
        ac.connect(wt, 'kiro', C)
        self.assertEqual(self.rows(shared), [ac.EXCLUDE_MARK, '/.kiro/settings/mcp.json'])
        ac.disconnect(wt, 'kiro', C)
        self.assertEqual(self.rows(shared), [])

    def test_a_space_inside_a_bigger_repository(self):
        shutil.rmtree(os.path.join(self.space, '.git'))
        self.outer_repo()
        outer = os.path.join(self.root, '.git', 'info', 'exclude')
        self.put('.kiro/settings/mcp.json', '{"mcpServers": {"figma": {}}}')
        ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.rows(outer), [ac.EXCLUDE_MARK, '/space/.kiro/settings/mcp.json'])
        ac.disconnect(self.space, 'kiro', C)
        self.assertEqual(self.rows(outer), [])


class Upgrade(Base):
    def test_only_old_agents_are_completed(self):
        agents_md.claude_connect(self.space)
        claude_hook.connect(self.space, PORT)                     # 0.41: old
        ac.connect(self.space, 'kiro', ac.ctx(9999, '/moved', 'studio'))   # stale
        self.put('.zed/settings.json', '// c\n{}')               # unreadable
        log = []
        self.assertEqual(ac.upgrade(self.space, C, log.append), ['claude'])
        self.assertEqual(self.state('claude'), 'ok')
        self.assertEqual(self.state('kiro'), 'stale')
        self.assertEqual(self.state('codex'), 'missing')
        self.assertEqual(log, [])

    def test_the_start_never_writes_claude_md_or_gemini_md(self):
        ac.connect(self.space, 'claude', C)
        os.remove(self.p('CLAUDE.md'))                            # бракує лише вказівника: старт нічого не пише
        ac.connect(self.space, 'gemini', C)
        self.put('GEMINI.md', '# Ours, no import\n')
        d = self.doc('.gemini/settings.json')
        del d['mcpServers']
        self.put('.gemini/settings.json', json.dumps(d))          # і бракує запису сервера: старт дописує лише його
        log = []
        self.assertEqual(ac.upgrade(self.space, C, log.append), ['gemini'])
        self.assertFalse(os.path.exists(self.p('CLAUDE.md')))
        self.assertEqual(self.get('GEMINI.md'), b'# Ours, no import\n')
        self.assertEqual(self.doc('.gemini/settings.json'), golden()['gemini']['.gemini/settings.json'])
        self.assertEqual((self.state('claude'), self.state('gemini'), log), ('old', 'old', []))
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')     # кнопка — пише
        self.assertEqual(self.get('CLAUDE.md'), b'@AGENTS.md\n')

    def test_records_for_another_port_are_not_old(self):
        claude_hook.connect(self.space, PORT)
        self.assertEqual(ac.upgrade(self.space, ac.ctx(PORT + 1, DEAI, 'studio'), [].append), [])
        self.assertEqual(self.state('claude'), 'old')

    def test_one_failing_agent_does_not_stop_the_others(self):
        claude_hook.connect(self.space, PORT)
        ac.connect(self.space, 'codex', C)
        os.remove(self.p('.codex/config.toml'))
        log = []
        real = ac.connect

        def boom(space_dir, agent_id, c, **kw):
            if agent_id == 'claude':
                raise ValueError('changed')
            return real(space_dir, agent_id, c, **kw)
        with mock.patch.object(ac, 'connect', boom):
            self.assertEqual(ac.upgrade(self.space, C, log.append), ['codex'])
        self.assertEqual(log, ['agents: claude not upgraded in studio: ValueError'])

    def test_every_space_of_the_registry(self):
        other = os.path.join(self.root, 'other')
        os.makedirs(other)
        claude_hook.connect(self.space, PORT)
        claude_hook.connect(other, PORT)
        reg = {'spaces': [{'id': 'studio', 'path': self.space}, {'id': 'bad id', 'path': other},
                          {'id': 'gone', 'path': os.path.join(self.root, 'gone')}, {'id': 'other', 'path': other}]}
        log = []
        with mock.patch.object(ac.spaces, 'layer_on', return_value=True), \
                mock.patch.object(ac.spaces, 'read_registry', return_value=reg):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=log.append), {'studio': ['claude'], 'other': ['claude']})
        self.assertEqual(log, ["agents: skipped 'bad id': ValueError", 'agents: upgraded studio: claude, other: claude'])
        with open(os.path.join(other, '.claude', 'settings.local.json'), encoding='utf-8') as fh:
            self.assertIn('/api/agent-state/claude/start/other ', fh.read())

    def test_no_layer_or_a_broken_registry_writes_nothing(self):
        claude_hook.connect(self.space, PORT)
        with mock.patch.object(ac.spaces, 'layer_on', return_value=False):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=[].append), {})
        log = []
        with mock.patch.object(ac.spaces, 'layer_on', return_value=True), \
                mock.patch.object(ac.spaces, 'read_registry', side_effect=OSError('x')):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=log.append), {})
        self.assertEqual(log, ['agents: registry unreadable: OSError'])
        self.assertEqual(self.state('claude'), 'old')


if __name__ == '__main__':
    unittest.main()
