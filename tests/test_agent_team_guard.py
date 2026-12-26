"""Охорона командної картки: команді без «так» дизайнера не йде нічого. Замість модуля коментарів — пастка: усе, крім читань, рахується записом."""
import ast
import contextlib
import importlib
import io
import json
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for _d in ('app', 'bin', 'tests'):
    sys.path.insert(0, os.path.join(ROOT, _d))

import test_agent_cards_hub as ch  # noqa: E402
import test_mcp_tools as base_tools  # noqa: E402
import deai_modules as dm  # noqa: E402
import mcp_tools as mt  # noqa: E402
import serve  # noqa: E402

READS = {'list', 'recent', 'client_config', 'check'}
WRITES = {'resolve', 'reply'}
TEAM_ID = 'tttttttt-1111'
RUNNER = {'DEAI_AGENT_RUNNER': '1'}                     # будь-яка розмова канваса
FLAG = dict(RUNNER, DEAI_TEAM_READONLY='1')              # розмова командної картки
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

    def test_outside_the_canvas_the_writes_pass_as_before(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop('DEAI_AGENT_RUNNER', None)
            self.pc.reply({}, 't', TEAM_ID, 'x')
            self.pc.resolve({}, 't', TEAM_ID, 'r' * 3000)
        self.assertEqual(self.trap.writes(), ['reply', 'resolve'])

    def test_in_a_conversation_a_write_passes_only_when_the_call_says_team(self):
        with mock.patch.dict(os.environ, RUNNER):
            for call in (lambda: self.pc.reply({}, 't', TEAM_ID, 'x'), lambda: self.pc.resolve({}, 't', TEAM_ID, 'r'),
                         lambda: self.pc.reply({}, 't', TEAM_ID, 'x', team=1)):
                with self.assertRaises(dm.ModuleError) as c:
                    call()
                self.assertIn('call again with team: true, the designer will be asked', c.exception.message)
            self.assertEqual(self.trap.writes(), [])
            self.pc.reply({}, 't', TEAM_ID, 'x', team=True)
            self.pc.resolve({}, 't', TEAM_ID, 'r', team=True)
            with self.assertRaises(dm.ModuleError) as c:
                self.pc.reply({}, 't', TEAM_ID, 'w' * 2001, team=True)
            self.assertIn('2000', c.exception.message)
        self.assertEqual(self.trap.writes(), ['reply', 'resolve'])

    def test_a_team_card_is_refused_whatever_the_call_says(self):
        with mock.patch.dict(os.environ, FLAG):
            self.refused(lambda: self.pc.reply({}, 't', TEAM_ID, 'x', team=True))
        self.assertEqual(self.trap.calls, [])

    def test_every_function_of_the_role_is_known_as_a_read_or_a_write(self):
        role = set(dm.ROLE_FUNCTIONS['comments']) | set(dm.ROLE_OPTIONAL_FUNCTIONS['comments'])
        self.assertEqual(role - READS, WRITES, 'нова функція ролі: читання це чи запис — і чи пускають її двері')
        self.assertLessEqual(set(serve.TEAM_READS), READS)


def arguments(schema, team=None):
    """Набори аргументів інструмента за його ж схемою: id команди в кожному полі id, кожне значення кожного вибору."""
    base, choices = {}, []
    for name, spec in (schema.get('properties') or {}).items():
        if name in ('id', 'card', 'prefix'):
            base[name] = TEAM_ID
        elif name == 'ids':
            base[name] = [TEAM_ID]
        elif name == 'task':
            base[name] = 'x'
        elif name == 'team':
            if team is not None:
                base[name] = team
        elif 'enum' in spec:
            choices.append((name, spec['enum']))
        elif spec.get('type') == 'string':
            base[name] = 'text'
        elif name == 'seconds':
            base[name] = 1                                 # `comment_wait` поза канвасом інакше чекав би 50 с
    out = [base]
    for name, values in choices:
        out = [dict(a, **{name: v}) for a in out for v in values]
    return out


class Canvas:
    def call(self, method, path, body=None, task=None, timeout=None, raw=False):
        return 200, {}


class EveryTool(base_tools.Live):
    """Кожен інструмент, який сам називає сервер `deai`, у середовищі розмови канваса."""

    def setUp(self):
        super().setUp()
        self.trap = Trap(self)
        patch = mock.patch.dict(os.environ)
        patch.start()
        self.addCleanup(patch.stop)
        for k in FLAG:
            os.environ.pop(k, None)

    def in_env(self, env):
        os.environ.update(env)
        return mt.Tools(Canvas(), lambda: importlib.import_module('inbox'), space=self.p_id, env=dict(env))

    def run_all(self, env, team=None):
        tools, said = self.in_env(env), []
        for tool in mt.tool_list():
            for args in arguments(tool['inputSchema'], team):
                try:
                    res, _err = self.call(tool['name'], tools=tools, **args)
                    said.append((tool['name'], res['text']))
                except Exception as e:  # noqa: BLE001 — канвас-заглушка відповідає порожнім: збій тут не запис
                    said.append((tool['name'], type(e).__name__))
        return said

    def local_pins(self, *pins):
        ib = importlib.import_module('inbox')
        _tid, task = ib.resolve_task('x')
        ib.spaces.clear_request_space()
        path = os.path.join(task['dir'], '.dc-local-comments.json')
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(list(pins), fh)
        return path

    def test_no_tool_writes_in_a_conversation_without_the_word(self):
        said = self.run_all(RUNNER)
        self.assertEqual({n for n, _ in said}, {t['name'] for t in mt.tool_list()})
        self.assertEqual(self.trap.writes(), [])
        self.assertIn('list', self.trap.calls, 'інструменти справді дійшли до модуля')
        self.assertIn('call again with team: true', ' '.join(t for _n, t in said))

    def test_no_tool_writes_from_a_team_card_even_with_the_word(self):
        for team in (None, True):
            self.run_all(FLAG, team)
        self.assertEqual(self.trap.writes(), [])

    def test_the_harness_does_see_a_write_where_one_is_allowed(self):
        self.run_all(RUNNER, True)
        self.assertLessEqual(WRITES, set(self.trap.writes()))
        del self.trap.calls[:]
        os.environ.pop('DEAI_AGENT_RUNNER')
        self.run_all({})                                   # зовнішній агент: жодної нової вимоги
        self.assertLessEqual(WRITES, set(self.trap.writes()))

    def test_flow_edit_takes_flow_edits_only(self):
        for env in (RUNNER, {}):
            tools = self.in_env(env)
            for action in ('take', 'resolve', 'reply'):
                res, err = self.call('flow_edit', tools=tools, task='x', id=TEAM_ID, action=action, text='words')
                self.assertTrue(err, action)
                self.assertIn('flow edit id', res['text'])
        self.assertEqual(self.trap.calls, [])

    def test_a_closed_local_pin_that_prefixes_a_team_id_opens_nothing(self):
        self.local_pins({'id': TEAM_ID[:8], 'status': 'resolved', 'text': 'alias'})
        tools = self.in_env(RUNNER)
        self.call('comment_reply', tools=tools, task='x', id=TEAM_ID[:8], text='words')
        self.call('comment_resolve', tools=tools, task='x', ids=[TEAM_ID[:8]], reason='done')
        self.assertEqual(self.trap.writes(), [])

    def test_a_mixed_call_does_the_local_pin_and_says_what_it_did_not(self):
        path = self.local_pins({'id': 'aaaaaaaa-1111', 'status': 'open', 'text': 'l'})
        tools = self.in_env(RUNNER)
        res, err = self.call('comment_resolve', tools=tools, task='x', ids=['aaaaaaaa-1111', TEAM_ID], reason='done')
        self.assertTrue(err)
        self.assertIn('✓ aaaaaaaa', res['text'])
        self.assertIn('call again with team: true', res['text'])
        self.assertEqual(self.trap.writes(), [])
        with open(path, encoding='utf-8') as fh:
            self.assertEqual(json.load(fh)[0]['status'], 'resolved')

    def test_with_the_word_the_approved_call_writes(self):
        self.call('comment_resolve', tools=self.in_env(RUNNER), task='x', ids=[TEAM_ID], reason='done', team=True)
        self.assertEqual(self.trap.writes(), ['resolve'])

    def test_the_shell_cli_meets_the_same_door(self):
        ib = importlib.import_module('inbox')
        os.environ.update(RUNNER)
        for argv in (['--task', 'x', 'resolve', TEAM_ID, '--reason=r'], ['--task', 'x', 'reply', TEAM_ID, '--text=t']):
            with contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()):
                ib.main(argv)
            ib.spaces.clear_request_space()
        self.assertEqual(self.trap.writes(), [])
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            ib.main(['--task', 'x', 'resolve', TEAM_ID, '--reason=r', '--team'])     # слова з оболонки не сказати

    def test_the_comments_of_a_team_conversation_name_no_authors(self):
        res, err = self.call('comments', tools=self.in_env(FLAG), task='x', all=True)
        self.assertFalse(err, res['text'])
        self.assertEqual([c['id'] for c in res['data']['comments']], [TEAM_ID])
        self.assertNotIn('Person', res['text'])
        os.environ.pop('DEAI_TEAM_READONLY')
        res, _ = self.call('comments', tools=self.in_env({}), task='x', all=True)
        self.assertIn('Person Name', res['text'])


for _name in [n for n in dir(base_tools.Live) if n.startswith('test_')]:
    setattr(EveryTool, _name, None)


#: Кожен виклик у модуль ролі, чия функція пише в тред чи не названа прямо. Новий рядок тут — нове місце запису: чи пускають його двері.
KNOWN = {('app/deai_modules.py', '_call_limited', 'fn', '<var>'), ('app/deai_modules.py', '_resolve_fn', 'fn', '<var>'), ('app/deai_modules.py', 'call_tool', 'fn', '<var>'),
         ('app/serve.py', 'ProjectComments._module', 'call', '<var>'), ('app/serve.py', 'ProjectComments.reply', '_module', 'reply'),
         ('app/serve.py', 'ProjectComments.reply', 'fn', 'reply'), ('app/serve.py', 'ProjectComments.resolve', '_module', 'resolve'),
         ('app/serve.py', '_vcs_call', 'call', '<var>'), ('app/serve.py', 'notify_call', 'call', '<var>'),     # інші ролі: vcs і notify
         ('bin/inbox.py', 'cmd_reply', 'fn', 'reply'),                                                          # лише питає, чи функція є
         ('bin/registry.py', 'main', 'fn', '<var>')}                                                            # argparse, не модуль


def calls_into_modules(source, name):
    """`{(файл, функція, чим кличе, яку функцію)}` — і на рівні модуля, і в `async`, і методи."""
    tree = ast.parse(source)
    aliases = {a.asname or a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names if a.name == 'deai_modules'} | {'deai_modules'}
    bare = {a.asname or a.name for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module == 'deai_modules' for a in n.names if a.name == 'call'}
    out = set()

    def walk(node, where):
        for child in ast.iter_child_nodes(node):
            inner = f'{where}.{child.name}'.lstrip('.') if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) else where
            if isinstance(child, ast.Call):
                f, at = child.func, None
                if isinstance(f, ast.Attribute) and f.attr == 'call' and isinstance(f.value, ast.Name) and f.value.id in aliases or isinstance(f, ast.Name) and f.id in bare:
                    at = 1
                elif isinstance(f, ast.Attribute) and f.attr in ('fn', '_module'):
                    at = 0
                if at is not None:
                    arg = child.args[at] if len(child.args) > at else None
                    word = arg.value if isinstance(arg, ast.Constant) and isinstance(arg.value, str) else '<var>'
                    if word in WRITES or word == '<var>':
                        out.add((name, where, f.attr if isinstance(f, ast.Attribute) else 'call', word))
            walk(child, inner)
    walk(tree, '')
    return out


class CardLife(ch.Base):
    """Командна картка крізь вузол агента: замість модуля коментарів — та сама пастка, читає справжній `ProjectComments`."""

    def life(self, scenario='turn_text'):
        hub = self.hub_with_pins(scenario, log=True)
        with mock.patch.object(serve.spaces, 'layer_on', return_value=False):
            pc = serve.ProjectComments({'id': 's'})
        self.host.read_team = lambda space, task: (list(pc.pins({}, task)), True)
        return hub

    def over(self):
        self.assertTrue(self.all_over())

    def test_a_team_card_reads_and_never_writes(self):
        trap, card = Trap(self), f'team:{TEAM_ID}'
        for scenario, state in (('turn_text', 'done'), ('crash', 'failed'), ('limit_error', 'failed'), ('long_perm', 'cancelled')):
            hub = self.life(scenario)
            hub.send_cards('s', 't', [card])
            if scenario == 'long_perm':
                self.assertTrue(ch.wait_for(lambda: hub.asks()))
                hub.tick()
                hub.cancel_card('s', 't', card)
            self.over()
            self.assertEqual(self.turns()[-1]['state'], state, scenario)
            hub.cards_view('s', 't')
            hub.tick()
        hub = self.life('long_perm')
        hub.send_cards('s', 't', [card])
        self.assertTrue(ch.wait_for(lambda: hub.asks()))
        hub.shutdown()                                             # рестарт канваса посеред ходу
        self.over()
        hub = self.life()
        hub.send_cards('s', 't', [card])
        self.over()
        hub.delete_chat('s', 't', hub.card_chat('s', 't', card)['id'], card_too=True)
        hub.send_cards('s', 't', [card])
        self.over()
        hub.forget_task('s', 't')
        self.assertEqual(trap.writes(), [])
        self.assertIn('list', trap.calls)


for _name in [n for n in dir(ch.Base) if n.startswith('test_')]:
    setattr(CardLife, _name, None)


def team_words(source, name):
    """`{(файл, функція, кого кличуть)}` — кожне місце, що передає чи ставить слово `team` на шляху відповіді й закриття."""
    out = set()

    def walk(node, where):
        for child in ast.iter_child_nodes(node):
            inner = f'{where}.{child.name}'.lstrip('.') if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) else where
            if isinstance(child, ast.Call):
                callee = getattr(child.func, 'attr', getattr(child.func, 'id', None))
                splat = any(k.arg is None and any(isinstance(n, ast.Constant) and n.value == 'team' for n in ast.walk(k.value)) for k in child.keywords)
                said = splat or any(k.arg == 'team' for k in child.keywords) or callee in ('main', '_main') and len(child.args) > 1 and name.endswith('inbox.py')
                if callee in ('reply', 'resolve', '_module', 'main', '_main', '_inbox_run', 'team_door', 'cmd_reply', 'cmd_resolve') and said:
                    out.add((name, where, callee))
            if isinstance(child, ast.Assign) and any(isinstance(t, ast.Attribute) and t.attr == 'team' and not (isinstance(t.value, ast.Name) and t.value.id == 'self')
                                                     for t in child.targets):
                out.add((name, where, '='))
            walk(child, inner)
    walk(ast.parse(source), '')
    return out


#: Єдиний шлях слова: інструмент `deai` → `inbox` → `ProjectComments` → двері.
WORD_PATH = {('app/mcp_tools.py', 'Tools.t_comment_reply', '_inbox_run'), ('app/mcp_tools.py', 'Tools.t_comment_resolve', '_inbox_run'),
             ('app/mcp_tools.py', 'Tools._inbox_run', 'main'), ('bin/inbox.py', 'main', '_main'), ('bin/inbox.py', '_main', '='),
             ('bin/inbox.py', 'cmd_reply', 'reply'), ('bin/inbox.py', 'cmd_resolve', 'resolve'),
             ('app/serve.py', 'ProjectComments.reply', '_module'), ('app/serve.py', 'ProjectComments.resolve', '_module')}


class OneDoor(unittest.TestCase):
    """Нове місце, що пише в модуль коментарів, мусить бути помічене."""

    def sources(self):
        for base, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in ('tests', 'node_modules') and not d.startswith('.')]
            for f in sorted(files):
                if f.endswith('.py'):
                    with open(os.path.join(base, f), encoding='utf-8') as fh:
                        yield os.path.relpath(os.path.join(base, f), ROOT), fh.read()

    def test_every_call_that_writes_or_hides_its_name_is_known(self):
        found = set()
        for name, source in self.sources():
            found |= calls_into_modules(source, name)
        self.assertEqual(found, KNOWN)

    def test_the_word_team_travels_one_way_only(self):
        found = set()
        for name, source in self.sources():
            found |= team_words(source, name)
        self.assertEqual(found, WORD_PATH)

    def test_a_planted_caller_that_says_team_is_seen(self):
        for planted in ("def f(pc, t):\n    pc.reply(t, 'x', 'i', 'w', team=True)\n", "def f(pc, a):\n    pc.resolve(*a, **{'team': True})\n",
                        "import inbox\ninbox.main(['reply'], team=True)\n", "def f(a):\n    a.team = True\n"):
            self.assertTrue(team_words(planted, 'app/x.py') - WORD_PATH, planted)

    def test_the_planted_writes_of_the_review_are_seen(self):
        for planted in ("def f(space):\n    prov, _ = comments_provider(space)\n    deai_modules.call(prov, 'reply', {}, 'c', 'i', 't')\n",
                        "import deai_modules as dm\ndm.call(PROV, 'resolve', {}, 'c', 'i', 'r')\n",
                        "from deai_modules import call\nasync def f(p):\n    call(p, 'reply', {})\n",
                        "def f(p, name):\n    p.fn(name)({})\n"):
            self.assertTrue(calls_into_modules(planted, 'app/x.py') - KNOWN, planted)


if __name__ == '__main__':
    unittest.main()
