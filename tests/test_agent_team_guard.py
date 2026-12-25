"""Охорона командної картки: команді без «так» дизайнера не йде нічого. Замість модуля коментарів — пастка: усе, крім читань, рахується записом."""
import ast
import glob
import importlib
import json
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for _d in ('app', 'bin', 'tests'):
    sys.path.insert(0, os.path.join(ROOT, _d))

import test_mcp_tools as base_tools  # noqa: E402
import deai_modules as dm  # noqa: E402
import mcp_tools as mt  # noqa: E402
import serve  # noqa: E402

READS = {'list', 'recent', 'client_config', 'check'}
WRITES = {'resolve', 'reply'}
TEAM_ID = 'tttttttt-1111'
FLAG = {'DEAI_TEAM_READONLY': '1'}
#: Функції, що ходять у модуль коментарів: двері, публікація (читає) і два маршрути сторінки (віддають їй налаштування для браузера).
ROUTED = {'_module', 'publish_comments', '_commented', '_comment_config'}
ROW = {'id': TEAM_ID, 'author': 'Person Name', 'text': 'x', 'status': 'open', 'meta': {'version': '1/main', 'assignee': 'claude'},
       'replies': [{'id': 'r-1', 'author': 'Other Person', 'text': 'y'}]}


class Trap:
    """Постачальник ролі `comments`, крізь якого видно кожен виклик модуля."""

    def __init__(self, tc):
        self.calls = []
        prov = mock.Mock(spec=dm.Module)
        prov.id, prov.origin = 'supabase-comments', 'builtin'
        prov.fn.return_value = lambda *a: None                    # необовʼязкові функції «є»

        def call(mod, fn, ctx, *args, **kw):
            self.calls.append(fn)
            return [dict(ROW)] if fn == 'list' else []
        for p in (mock.patch.object(serve, 'comments_provider', return_value=(prov, None)),
                  mock.patch.object(serve, 'comments_route', return_value=(prov, {}, lambda task, tid, internal=False: 'ch')),
                  mock.patch.object(dm, 'call', call), mock.patch.object(dm, 'comment_scheme_legacy', return_value=False),
                  mock.patch.object(dm, 'comment_channel_of', return_value='ch')):
            p.start()
            tc.addCleanup(p.stop)

    def writes(self):
        return [f for f in self.calls if f not in READS]


class Door(unittest.TestCase):
    """Єдині двері: `ProjectComments._module`."""

    def setUp(self):
        self.trap = Trap(self)
        with mock.patch.object(serve.spaces, 'layer_on', return_value=False):
            self.pc = serve.ProjectComments({'id': 's'})

    def refused(self, call):
        with self.assertRaises(dm.ModuleError) as c:
            call()
        self.assertIn('writes nothing to the team', c.exception.message)

    def test_under_the_flag_only_the_two_reads_pass(self):
        with mock.patch.dict(os.environ, FLAG):
            self.assertEqual([p['id'] for p in self.pc.pins({}, 't')], [TEAM_ID])
            self.pc.recent({}, 't')
            self.refused(lambda: self.pc.reply({}, 't', TEAM_ID, 'x'))
            self.refused(lambda: self.pc.resolve({}, 't', TEAM_ID, 'r'))
            self.refused(lambda: self.pc._module('a_function_added_later', {}, 't', False))
        self.assertEqual(self.trap.calls, ['list', 'recent'])

    def test_without_it_the_writes_pass(self):
        self.pc.reply({}, 't', TEAM_ID, 'x')
        self.pc.resolve({}, 't', TEAM_ID, 'r')
        self.assertEqual(self.trap.writes(), ['reply', 'resolve'])

    def test_every_function_of_the_role_is_known_as_a_read_or_a_write(self):
        role = set(dm.ROLE_FUNCTIONS['comments']) | set(dm.ROLE_OPTIONAL_FUNCTIONS['comments'])
        self.assertEqual(role - READS, WRITES, 'нова функція ролі: читання це чи запис — і чи пускають її двері')
        self.assertLessEqual(set(serve.TEAM_READS), READS)


def arguments(schema):
    """Набори аргументів інструмента за його ж схемою: id команди в кожному полі id, кожне значення кожного вибору."""
    base, choices = {}, []
    for name, spec in (schema.get('properties') or {}).items():
        if name in ('id', 'card'):
            base[name] = TEAM_ID
        elif name == 'ids':
            base[name] = [TEAM_ID]
        elif name == 'task':
            base[name] = 'x'
        elif 'enum' in spec:
            choices.append((name, spec['enum']))
        elif spec.get('type') == 'string':
            base[name] = 'text'
    out = [base]
    for name, values in choices:
        out = [dict(a, **{name: v}) for a in out for v in values]
    return out


class Canvas:
    def call(self, method, path, body=None, task=None, timeout=None, raw=False):
        return 200, {}


class EveryTool(base_tools.Live):
    """Кожен інструмент, який сам називає сервер `deai`, у середовищі розмови командної картки."""

    def setUp(self):
        super().setUp()
        self.trap = Trap(self)

    def run_all(self, env):
        tools = mt.Tools(Canvas(), lambda: importlib.import_module('inbox'), space=self.p_id, env=dict(env, DEAI_AGENT_RUNNER='1'))
        said = []
        with mock.patch.dict(os.environ, env):
            for tool in mt.tool_list():
                for args in arguments(tool['inputSchema']):
                    try:
                        res, _err = self.call(tool['name'], tools=tools, **args)
                        said.append((tool['name'], res['text']))
                    except Exception as e:  # noqa: BLE001 — канвас-заглушка відповідає порожнім: збій тут не запис
                        said.append((tool['name'], type(e).__name__))
        return said

    def test_no_tool_reaches_a_write(self):
        said = self.run_all(FLAG)
        self.assertEqual({n for n, _ in said}, {t['name'] for t in mt.tool_list()})
        self.assertEqual(self.trap.writes(), [])
        self.assertIn('list', self.trap.calls, 'інструменти справді дійшли до модуля')

    def test_the_harness_does_see_a_write_without_the_flag(self):
        self.run_all({})
        self.assertLessEqual(WRITES, set(self.trap.writes()))

    def test_the_comments_of_a_team_conversation_name_no_authors(self):
        tools = mt.Tools(Canvas(), lambda: importlib.import_module('inbox'), space=self.p_id, env=dict(FLAG))
        res, err = self.call('comments', tools=tools, task='x', all=True)
        self.assertFalse(err, res['text'])
        self.assertEqual([c['id'] for c in res['data']['comments']], [TEAM_ID])
        self.assertNotIn('Person', res['text'])
        res, _ = self.call('comments', task='x', all=True)
        self.assertIn('Person Name', res['text'])


for _name in [n for n in dir(base_tools.Live) if n.startswith('test_')]:
    setattr(EveryTool, _name, None)


class OneDoor(unittest.TestCase):
    """Нове місце, що ходить у модуль коментарів, мусить бути помічене: пишуть туди лише двері."""

    def functions(self):
        for path in sorted(glob.glob(os.path.join(ROOT, 'app', '*.py')) + glob.glob(os.path.join(ROOT, 'bin', '*.py'))):
            with open(path, encoding='utf-8') as fh:
                tree = ast.parse(fh.read())
            owner = {id(f): c.name for c in ast.walk(tree) if isinstance(c, ast.ClassDef) for f in c.body}
            for f in ast.walk(tree):
                if isinstance(f, ast.FunctionDef):
                    calls = [n for n in ast.walk(f) if isinstance(n, ast.Call)]
                    names = {getattr(n.func, 'attr', getattr(n.func, 'id', None)) for n in calls}
                    words = {a.value for n in calls for a in n.args if isinstance(a, ast.Constant) and isinstance(a.value, str)}
                    yield (os.path.basename(path), owner.get(id(f), ''), f.name), names, words

    def test_the_writing_functions_are_called_through_the_door_only(self):
        routed, inside = set(), set()
        for where, names, words in self.functions():
            if 'comments_route' in names:
                routed.add(where)
                if where[1] != 'ProjectComments':
                    self.assertFalse(words & WRITES, where)
            if '_module' in names:
                inside.add(where[1])
        self.assertEqual(inside, {'ProjectComments'})
        self.assertEqual({w[2] for w in routed}, ROUTED, 'нове місце з модулем коментарів: читає воно чи пише')


if __name__ == '__main__':
    unittest.main()
