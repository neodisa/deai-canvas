"""`bin/deai-mcp.py` цілим процесом (план Б): stdout — лише рядки MCP, вихід на кінці вводу, канвас не запущено — інструмент так і
каже. Тимчасові HOME і DEAI_HOME; порт канваса — вільний (там нікого нема), не 8765."""
import importlib.util
import io
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, 'bin', 'deai-mcp.py')
MODERN = {'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}}


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def lines(*msgs):
    return ''.join((m if isinstance(m, str) else json.dumps(m)) + '\n' for m in msgs)


class Process(unittest.TestCase):
    def run_server(self, text, *args, **extra_env):
        home = tempfile.mkdtemp(prefix='deai-mcp-')
        env = dict(os.environ, HOME=home, DEAI_HOME=os.path.join(home, 'deai'), DEAI_PORT=str(free_port()), **extra_env)
        if 'DEAI_AGENT_RUNNER' not in extra_env:
            env.pop('DEAI_AGENT_RUNNER', None)                # прапор процесу-батька не просочується в сервер
        r = subprocess.run([sys.executable, '-B', SCRIPT, *args], input=text, capture_output=True, text=True, env=env,
                           cwd=home, timeout=60)
        return r

    def test_session(self):
        r = self.run_server(lines(
            {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {},
                                                                           'clientInfo': {'name': 't', 'version': '1'}}},
            {'jsonrpc': '2.0', 'method': 'notifications/initialized'},
            {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'},
            {'jsonrpc': '2.0', 'id': 3, 'method': 'tools/call', 'params': {'name': 'state', 'arguments': {}}},
            {'jsonrpc': '2.0', 'id': 4, 'method': 'server/discover', 'params': {'_meta': MODERN}},
            'not json'), '--space', 'p')
        self.assertEqual(r.returncode, 0, r.stderr)
        got = [json.loads(x) for x in r.stdout.splitlines()]
        self.assertEqual([g.get('id') for g in got], [1, 2, 3, 4, None])
        with open(os.path.join(ROOT, 'package.json'), encoding='utf-8') as fh:
            version = json.load(fh)['version']
        self.assertEqual(got[0]['result']['serverInfo'], {'name': 'deai', 'version': version})
        self.assertTrue(got[0]['result']['instructions'].startswith('Deai Canvas: '))
        self.assertEqual(len(got[1]['result']['tools']), 18)
        self.assertTrue(got[2]['result']['isError'])
        self.assertIn('(canvas-down)', got[2]['result']['content'][0]['text'])
        self.assertEqual(got[3]['result']['supportedVersions'], ['2026-07-28'])
        self.assertEqual(got[4]['error']['code'], -32700)

    def heartbeat(self, **env):
        r = self.run_server(lines(
            {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}},
            {'jsonrpc': '2.0', 'method': 'notifications/initialized'},
            {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/call',
             'params': {'name': 'heartbeat', 'arguments': {'task': 'x', 'status': 'in_progress', 'note': 'n'}}}), '--space', 'p', **env)
        self.assertEqual(r.returncode, 0, r.stderr)
        return [json.loads(x) for x in r.stdout.splitlines()][-1]['result']

    def test_the_runner_flag_of_the_process_environment_makes_the_heartbeat_a_noop(self):
        """Канвас дає СВОЄМУ агентові сервер `deai` із `DEAI_AGENT_RUNNER=1` (план A2): справжній процес сервера його читає, і удар нічого не шле (канвас тут навіть не запущено)."""
        flagged = self.heartbeat(DEAI_AGENT_RUNNER='1')
        self.assertFalse(flagged.get('isError'))
        self.assertIn('the canvas reports your state', flagged['content'][0]['text'])
        plain = self.heartbeat()
        self.assertTrue(plain['isError'], 'без прапора удар іде в канвас, якого нема')
        self.assertIn('(canvas-down)', plain['content'][0]['text'])

    def test_a_wait_does_not_hold_ping_and_is_silent_when_cancelled(self):
        """Справжній процес: виклик, що чекає (канвас не запущено — відповідь-помилка приходить одразу), і `ping` за ним."""
        r = self.run_server(lines(
            {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}},
            {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/call', 'params': {'name': 'comment_wait', 'arguments': {'task': 'x'}, '_meta': {'progressToken': 'p'}}},
            {'jsonrpc': '2.0', 'id': 3, 'method': 'ping'}), '--space', 'p')
        self.assertEqual(r.returncode, 0, r.stderr)
        got = {json.loads(x).get('id') for x in r.stdout.splitlines()}
        self.assertIn(3, got)
        self.assertLessEqual(got, {1, 2, 3})

    def variant(self, **env):
        """Інструкції й назви інструментів, які дістає клієнт від справжнього процесу."""
        r = self.run_server(lines(
            {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 't', 'version': '1'}}},
            {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'}), '--space', 'p', **env)
        self.assertEqual(r.returncode, 0, r.stderr)
        got = [json.loads(x)['result'] for x in r.stdout.splitlines()]
        return got[0]['instructions'], {t['name'] for t in got[1]['tools']}

    def test_the_instructions_name_only_tools_the_client_has(self):
        for env in ({}, {'DEAI_AGENT_RUNNER': '1'}):
            text, tools = self.variant(**env)
            named = set(re.findall(r'`([a-z_]+)`', text))
            self.assertEqual(named - tools - {'task', 'open'}, set(), env)      # `task`, `open` — аргументи, не інструменти
            self.assertNotIn('<!--', text, env)

    def test_the_canvas_agent_is_told_nothing_to_take_and_the_outside_one_everything(self):
        outside, _ = self.variant()
        canvas, _ = self.variant(DEAI_AGENT_RUNNER='1')
        for step in ('→ `comment_take` what was handed → edit', '; take it (`comment_take`) before you work on it.',
                     ', then `comment_take` them the same way.', '`comment_wait` gives one, already yours'):
            self.assertIn(step, outside)
        self.assertNotIn('take it', canvas)
        self.assertNotIn('wait for comments', canvas)
        for kept in ('Then `comments` / `flow_edits` → edit the page files', '- Asked here for open comments: `comments` with `open`.\n',
                     '- Take a flow edit (`flow_edit` take) before you build it', '- After you finish edits to an iteration'):
            self.assertIn(kept, canvas)

    def test_help_and_empty_input(self):
        self.assertEqual(self.run_server('').returncode, 0)
        r = self.run_server('', '--help')
        self.assertEqual(r.returncode, 0)
        self.assertIn('--space', r.stdout)


class StrayPrint(unittest.TestCase):
    def test_print_inside_a_tool_does_not_reach_the_channel(self):
        spec = importlib.util.spec_from_file_location('deai_mcp_script', SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.addCleanup(setattr, sys, 'stdout', sys.stdout)
        out, err = io.StringIO(), io.StringIO()

        def noisy(self, args):
            print('debug: noisy tool')
            return {'_text': 'ok'}
        with mock.patch.object(mod.mcp_tools.Tools, 't_state', noisy), mock.patch.object(sys, 'stderr', err):
            mod.main(['--space', 'p'], stdin=io.StringIO(lines(
                {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'state', 'arguments': {}, '_meta': MODERN}})),
                stdout=out)
        self.assertEqual([json.loads(x)['id'] for x in out.getvalue().splitlines()], [1])
        self.assertIn('debug: noisy tool', err.getvalue())


if __name__ == '__main__':
    unittest.main()


class Home(unittest.TestCase):
    def test_the_server_reads_canvas_json_where_the_canvas_writes_it(self):
        with open(SCRIPT, encoding='utf-8') as fh:
            self.assertIn('canvas_info.port(canvas_info.home())', fh.read())
