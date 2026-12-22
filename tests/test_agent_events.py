"""Нормалізатор рядків stream-json, кільце й кадри SSE (`app/agent_events.py`)."""
import collections
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_events as ev  # noqa: E402
import agent_policy  # noqa: E402

TASK = os.path.realpath('/tmp')
NO_HOME = '/nonexistent/home-of-nobody'                  # домашня тека, якої в жодного шляху тестів немає
HOME_DIR = os.path.join(TASK, 'home-dir')                # «домашня тека» тестів шляхів: задача лежить НИЖЧЕ, як у житті
PROJ = os.path.join(HOME_DIR, 'Projects', 'site')


def norm(task=TASK, home=NO_HOME):
    out = []
    return ev.Normaliser(out.append, task, timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home=home), out


def delta(kind, text, mid='m1'):
    key = 'text' if kind == 'text_delta' else 'thinking'
    return ('line', {'type': 'stream_event', 'event': {'type': 'content_block_delta', 'index': 0, 'delta': {'type': kind, key: text}}, 'api_message_id': mid})


def assistant(*blocks, mid='m1', usage=None):
    m = {'id': mid, 'role': 'assistant', 'content': list(blocks)}
    if usage:
        m['usage'] = usage
    return ('line', {'type': 'assistant', 'message': m})


def tool_use(tid, name, **inp):
    return assistant({'type': 'tool_use', 'id': tid, 'name': name, 'input': inp})


def tool_result(tid, content, error=False):
    b = {'type': 'tool_result', 'tool_use_id': tid, 'content': content}
    if error:
        b['is_error'] = True
    return ('line', {'type': 'user', 'message': {'role': 'user', 'content': [b]}})


class Text(unittest.TestCase):
    def test_deltas_merge_until_another_event(self):
        n, out = norm()
        for c in ('He', 'llo ', 'world'):
            n.feed(*delta('text_delta', c))
        self.assertEqual(out, [])
        n.feed('state', {'state': 'idle'})
        self.assertEqual([(e['type'], e.get('text')) for e in out], [('text', 'Hello world'), ('state', None)])

    def test_a_new_message_id_starts_a_new_event(self):
        n, out = norm()
        n.feed(*delta('text_delta', 'a', 'm1'))
        n.feed(*delta('text_delta', 'b', 'm2'))
        n.flush()
        self.assertEqual([e['text'] for e in out], ['a', 'b'])

    def test_thinking_is_separate_and_long_text_flushes_by_size(self):
        n, out = norm()
        n.feed(*delta('thinking_delta', 'hmm'))
        n.feed(*delta('text_delta', 'x' * ev.TEXT_FLUSH_CHARS))
        self.assertEqual([e['type'] for e in out], ['thought', 'text'])

    def test_empty_thinking_deltas_make_no_event(self):
        n, out = norm()
        n.feed(*delta('thinking_delta', ''))
        n.flush()
        self.assertEqual(out, [])

    def test_the_full_assistant_block_after_deltas_is_not_shown_twice(self):
        n, out = norm()
        n.feed(*delta('text_delta', 'Hello'))
        n.feed(*assistant({'type': 'text', 'text': 'Hello'}))
        n.flush()
        self.assertEqual([e['text'] for e in out if e['type'] == 'text'], ['Hello'])

    def test_without_partial_messages_the_assistant_block_is_the_text(self):
        n, out = norm()
        n.feed(*assistant({'type': 'text', 'text': 'Whole'}))
        n.feed(*assistant({'type': 'thinking', 'thinking': 'Why', 'signature': 'S'}, mid='m2'))
        self.assertEqual([(e['type'], e['text']) for e in out], [('text', 'Whole'), ('thought', 'Why')])

    def test_the_second_message_after_a_streamed_one_is_shown(self):
        n, out = norm()
        n.feed(*delta('text_delta', 'A'))
        n.feed(*assistant({'type': 'text', 'text': 'A'}))
        n.feed(*assistant({'type': 'text', 'text': 'B'}, mid='m2'))
        n.flush()
        self.assertEqual([e['text'] for e in out if e['type'] == 'text'], ['A', 'B'])


class Tools(unittest.TestCase):
    def test_a_tool_has_a_kind_a_title_relative_paths_and_a_result(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Edit', file_path=TASK + '/a/index.html', old_string='SECRET-OLD', new_string='SECRET-NEW'))
        n.feed(*tool_result('t1', 'The file was updated'))
        self.assertEqual([(e['status'], e['kind'], e['title'], e['locations']) for e in out],
                         [('in_progress', 'edit', 'Edit a/index.html', ['a/index.html']), ('completed', 'edit', 'Edit a/index.html', ['a/index.html'])])
        self.assertNotIn('SECRET', json.dumps(out), 'старий і новий вміст файла в подію не йде')

    def test_a_path_outside_the_task_is_kept_as_is(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Read', file_path='/etc/hosts'))
        self.assertEqual(out[0]['locations'], ['/etc/hosts'])

    def test_kinds_by_tool_name(self):
        n, out = norm()
        for i, name in enumerate(('Read', 'Write', 'Bash', 'Grep', 'Glob', 'WebFetch', 'mcp__deai__state', 'Weird')):
            n.feed(*tool_use(f't{i}', name, command='ls\nrm -rf x', pattern='p', url='u'))
        self.assertEqual([e['kind'] for e in out], ['read', 'edit', 'execute', 'search', 'search', 'fetch', 'other', 'other'])
        self.assertEqual(out[2]['title'], 'ls', 'у підписі лише перший рядок команди')
        self.assertEqual(out[6]['title'], 'deai: state')

    def test_an_error_result_is_a_failure(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Bash', command='false'))
        n.feed(*tool_result('t1', 'exit 1', error=True))
        self.assertEqual(out[-1]['status'], 'failed')

    def test_a_refusal_of_the_designer_shows_as_stopped_not_error(self):
        n, out = norm()
        for tid, msg in (('a', agent_policy.DECLINE_MESSAGE), ('b', agent_policy.STOP_MESSAGE)):
            n.feed(*tool_use(tid, 'Write', file_path=TASK + '/x'))
            n.feed(*tool_result(tid, msg, error=True))
        self.assertEqual([e['status'] for e in out if e['status'] != 'in_progress'], ['stopped', 'stopped'])

    def test_result_blocks_may_be_a_list_of_text_blocks(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Bash', command='x'))
        n.feed(*tool_result('t1', [{'type': 'text', 'text': 'out-1 '}, {'type': 'image', 'source': {'data': 'AAAA'}}, {'type': 'text', 'text': 'out-2'}]))
        self.assertEqual(out[-1]['tail'], 'out-1 out-2')

    def test_toolsearch_and_the_pin_shots_folder_fold(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'ToolSearch', query='x'))
        n.feed(*tool_use('t2', 'Read', file_path=TASK + '/.dc-local-shots/c-1.jpg'))
        n.feed(*tool_use('t3', 'Read', file_path=TASK + '/index.html'))
        n.feed(*tool_use('t4', 'Edit', file_path=TASK + '/.dc-local-shots/c-1.jpg'))
        self.assertEqual([e['fold'] for e in out], [True, True, False, False])

    def test_base64_and_huge_output_are_cut(self):
        n, out = norm()
        for i, txt in enumerate(('data:image/png;base64,' + 'A' * 5000, 'x' * 200_000, '/9j/' + 'B' * 80, 'iVBORw0KGgo' + 'C' * 50)):
            n.feed(*tool_use(f't{i}', 'Bash', command='x'))
            n.feed(*tool_result(f't{i}', txt))
        self.assertEqual([e['tail'] for e in out if e['status'] == 'completed'], ['', '', '', ''])

    def test_tail_is_exactly_the_cap_and_comes_from_the_end(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Bash', command='x'))
        n.feed(*tool_result('t1', 'a' * 100 + 'b ' * ev.TAIL_MAX))
        tail = out[-1]['tail']
        self.assertEqual(len(tail), ev.TAIL_MAX)
        self.assertTrue(tail.endswith('b '))

    def test_the_tool_table_is_bounded(self):
        n, out = norm()
        for i in range(ev.TOOLS_MAX + 20):
            n.feed(*tool_use(f't{i}', 'Bash', command='x'))
        self.assertEqual(len(n._tools), ev.TOOLS_MAX)
        n.feed(*tool_result('t0', 'late'))
        self.assertEqual(len(out), ev.TOOLS_MAX + 20, 'результат витісненого виклику — без події')

    def test_a_result_for_an_unknown_call_is_ignored(self):
        n, out = norm()
        n.feed(*tool_result('ghost', 'x'))
        self.assertEqual(out, [])

    def test_todowrite_becomes_a_plan_with_thirty_entries_and_no_tool_card(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'TodoWrite', todos=[{'content': f'step {i}', 'status': 'pending'} for i in range(40)]))
        self.assertEqual([e['type'] for e in out], ['plan'])
        self.assertEqual(len(out[0]['entries']), ev.PLAN_MAX)

    def test_the_question_tool_has_no_card_of_its_own(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'AskUserQuestion', questions=[]))
        n.feed(*tool_result('t1', 'x'))
        self.assertEqual(out, [])

    def test_a_stopped_turn_marks_running_tools_as_stopped(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Bash', command='sleep 99'))
        n.feed('turn_end', {'stopReason': 'aborted_streaming', 'error': None, 'cancelled': True})
        self.assertEqual([(e['type'], e.get('status')) for e in out], [('tool', 'in_progress'), ('tool', 'stopped'), ('turn', None)])


class Session(unittest.TestCase):
    def test_init_gives_only_allowlisted_commands(self):
        n, out = norm()
        n.feed('line', {'type': 'system', 'subtype': 'init', 'slash_commands': ['ab-testing', 'compact', 'context'], 'tools': []})
        self.assertEqual(out, [{'type': 'commands', 'commands': [{'name': 'compact', 'description': '', 'hint': 'shrink'}, {'name': 'context', 'description': '', 'hint': 'usage'}]}])

    def test_the_opening_list_is_told_once_from_the_allowed_source_and_config_does_not_tell_it(self):
        """B3a: `tell_commands` (його кличе хаб на відкритті чату) дає перелік з `COMMANDS_ALLOWED` з ключами підказок; вдруге нічого; `config` його НЕ дає (новий чат `config` до першого ходу не шле)."""
        n, out = norm()
        n.feed('config', {'sessionId': 's', 'mode': 'plan', 'model': 'm', 'effort': None, 'held': {}, 'pending': {}})
        self.assertEqual([e['type'] for e in out], ['config'])
        self.assertTrue(n.tell_commands())
        self.assertFalse(n.tell_commands())
        cmds = [e for e in out if e['type'] == 'commands']
        self.assertEqual(cmds, [{'type': 'commands', 'commands': [{'name': c, 'description': '', 'hint': ev.COMMAND_HINTS[c]} for c in ev.COMMANDS_ALLOWED], 'opening': True}])

    def test_every_allowed_command_has_a_hint_key_and_nothing_else_does(self):
        self.assertEqual(set(ev.COMMAND_HINTS), set(ev.COMMANDS_ALLOWED), 'підказка — рівно до кожної дозволеної команди')
        self.assertEqual(len(set(ev.COMMAND_HINTS.values())), len(ev.COMMAND_HINTS), 'ключі підказок різні')

    def test_the_init_replaces_the_opening_list_and_is_not_followed_by_a_second_opening(self):
        n, out = norm()
        n.feed('line', {'type': 'system', 'subtype': 'init', 'slash_commands': ['compact', 'x'], 'tools': []})
        n.tell_commands()
        self.assertEqual([e['type'] for e in out].count('commands'), 1, 'після init відкривальний перелік не повторюється')
        self.assertEqual(out[0]['commands'], [{'name': 'compact', 'description': '', 'hint': 'shrink'}])

    def test_usage_comes_from_the_last_message_the_window_and_the_cost(self):
        n, out = norm()
        n.feed(*assistant({'type': 'text', 'text': 'x'}, usage={'input_tokens': 4, 'cache_creation_input_tokens': 10, 'cache_read_input_tokens': 20, 'output_tokens': 99}))
        n.feed('line', {'type': 'result', 'total_cost_usd': 0.0123, 'modelUsage': {'contextWindow': 200000}})
        self.assertEqual(out[-1], {'type': 'usage', 'used': 34, 'size': 200000, 'cost': {'amount': 0.0123, 'currency': 'USD'}})

    def test_message_start_usage_counts_too(self):
        n, out = norm()
        n.feed('line', {'type': 'stream_event', 'event': {'type': 'message_start', 'message': {'usage': {'input_tokens': 2, 'cache_creation_input_tokens': 55250, 'cache_read_input_tokens': 0}}}})
        n.feed('line', {'type': 'result'})
        self.assertEqual(out[-1]['used'], 55252)

    def test_a_rate_limit_event_makes_a_usage_event_with_the_rate_only(self):
        n, out = norm()
        n.feed('line', {'type': 'rate_limit_event', 'rate_limit_info': {'status': 'allowed', 'resetsAt': 5, 'rateLimitType': 'five_hour', 'unifiedWindows': {'x': 1}}})
        self.assertEqual(out, [{'type': 'usage', 'used': None, 'size': None, 'rate': {'status': 'allowed', 'resetsAt': 5, 'type': 'five_hour'}}])

    def test_unknown_lines_are_counted_and_ignored(self):
        n, out = norm()
        for obj in ({'type': 'brand_new'}, {'type': 'system', 'subtype': 'whatever'}, {}):
            n.feed('line', obj)
        n.feed('line', {'type': 'user', 'message': {'content': 'text only'}})
        self.assertEqual((out, n.unknown, n.drift), ([], 3, 0), 'невідомий тип — без події; звичайний текст користувача — не дрейф')

    def test_the_config_event_has_the_values_and_no_option_lists(self):
        n, out = norm()
        n.feed('config', {'sessionId': 's', 'mode': 'plan', 'model': 'm', 'effort': None, 'held': {'mode': 'auto'}, 'pending': {}, 'junk': 1})
        self.assertEqual(out, [{'type': 'config', 'sessionId': 's', 'model': 'm', 'mode': 'plan', 'effort': None, 'held': {'mode': 'auto'}, 'pending': {}, 'tools': []}])

    def test_the_init_line_adds_the_tool_names_to_a_repeated_config_event(self):
        n, out = norm()
        n.feed('config', {'sessionId': 's', 'mode': 'plan', 'model': 'm', 'effort': None, 'held': {}, 'pending': {}})
        n.feed('line', {'type': 'system', 'subtype': 'init', 'slash_commands': [], 'tools': ['mcp__deai__state', 'mcp__deai__comments', 'bad name', '', 5, '9bad', 'x' * 201]})
        configs = [e for e in out if e['type'] == 'config']
        self.assertEqual([c['tools'] for c in configs], [[], ['mcp__deai__state', 'mcp__deai__comments']], 'у перелік іде лише те, що схоже на імʼя інструмента')
        self.assertEqual({k: configs[1][k] for k in ('sessionId', 'mode', 'model')}, {'sessionId': 's', 'mode': 'plan', 'model': 'm'})

    def test_the_tool_list_is_capped(self):
        n, out = norm()
        n.feed('config', {'held': {}, 'pending': {}})
        n.feed('line', {'type': 'system', 'subtype': 'init', 'slash_commands': [], 'tools': [f'mcp__deai__t{i}' for i in range(ev.INIT_TOOLS_MAX + 50)]})
        self.assertEqual(len(out[-1]['tools']), ev.INIT_TOOLS_MAX)

    def test_an_init_line_before_any_config_event_makes_no_config_event(self):
        n, out = norm()
        n.feed('line', {'type': 'system', 'subtype': 'init', 'slash_commands': [], 'tools': ['mcp__deai__state']})
        self.assertEqual([e['type'] for e in out], ['commands'])

    def test_turn_end_carries_usage_cost_denials_and_the_window(self):
        n, out = norm()
        n.feed('permission', {'request': '3', 'what': 'edit'})
        n.feed('turn_end', {'stopReason': 'end_turn', 'error': None, 'cancelled': False, 'usage': {'output_tokens': 3}, 'cost': 0.5, 'denials': 1, 'contextWindow': 200000, 'id': 't-1'})
        self.assertEqual([e['type'] for e in out], ['permission', 'turn'])
        self.assertEqual({k: out[1][k] for k in ('stopReason', 'usage', 'cost', 'denials', 'contextWindow', 'id')},
                         {'stopReason': 'end_turn', 'usage': {'output_tokens': 3}, 'cost': 0.5, 'denials': 1, 'contextWindow': 200000, 'id': 't-1'})

    def test_state_error_closed_and_cards_pass_through_with_their_type(self):
        n, out = norm()
        for kind, p in (('state', {'state': 'idle'}), ('error', {'kind': 'auth', 'text': 'x'}), ('closed', {'reason': 'idle'}), ('ask.done', {'request': '1', 'outcome': 'answered'})):
            n.feed(kind, p)
        self.assertEqual([e['type'] for e in out], ['state', 'error', 'closed', 'ask.done'])


class Paths(unittest.TestCase):
    """Подія `tool` не несе ні абсолютного шляху, ні імені користувача: у задачі — відносно неї, під домашньою текою — з `~`."""

    def test_a_location_under_the_home_but_outside_the_task_shows_a_tilde(self):
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Read', file_path=HOME_DIR + '/Documents/notes.txt'))
        n.feed(*tool_use('t2', 'Read', file_path=PROJ + '/a/index.html'))
        n.feed(*tool_use('t3', 'Read', file_path='/etc/hosts'))
        n.feed(*tool_use('t4', 'Read', file_path=HOME_DIR + '2/other.txt'))                  # той самий початок, але ІНШЕ імʼя теки
        self.assertEqual([e['locations'] for e in out], [['~/Documents/notes.txt'], ['a/index.html'], ['/etc/hosts'], [HOME_DIR + '2/other.txt']])
        self.assertEqual(out[0]['title'], 'Read ~/Documents/notes.txt')

    def test_a_command_title_and_a_result_tail_hide_the_task_and_the_home(self):
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Bash', command=f'cat {HOME_DIR}/secret.env && ls {PROJ}/a && ls {PROJ}'))
        n.feed(*tool_result('t1', f'wrote {PROJ}/out.txt, {HOME_DIR}/x.log and {PROJ}'))
        self.assertEqual(out[0]['title'], 'cat ~/secret.env && ls a && ls .')
        self.assertEqual(out[-1]['tail'], 'wrote out.txt, ~/x.log and .')

    def test_a_neighbour_folder_and_a_longer_path_that_merely_contains_the_prefix_are_left_alone(self):
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Bash', command=f'ls {HOME_DIR}2/keep /mnt{HOME_DIR}/keep {PROJ}-copy/a'))
        self.assertEqual(out[0]['title'], f'ls {HOME_DIR}2/keep /mnt{HOME_DIR}/keep ~/Projects/site-copy/a', 'сусід задачі за префіксом — не «в задачі», а лише під домашньою текою')

    def test_the_real_write_result_line_names_the_file_not_the_path(self):
        """Рядок результату `Write` зі спайка (запис `r2`): шлях у ньому абсолютний."""
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Write', file_path=PROJ + '/allowed.txt', content='hello'))
        n.feed(*tool_result('t1', f'File created successfully at: {PROJ}/allowed.txt (file state is current in your context — no need to Read it back)'))
        self.assertEqual(out[-1]['tail'], 'File created successfully at: allowed.txt (file state is current in your context — no need to Read it back)')
        self.assertEqual(out[0]['title'], 'Write allowed.txt')

    def test_a_path_cut_by_the_start_of_the_tail_does_not_leak_its_end(self):
        """Хвіст — останні `TAIL_MAX` знаків; шлях, якого початок припав би на межу, ховається ДО обрізання (інакше лишився б хвіст імені теки)."""
        n, out = norm(PROJ, HOME_DIR)
        path = f'{HOME_DIR}/Documents/a.txt'
        n.feed(*tool_use('t1', 'Bash', command='x'))
        n.feed(*tool_result('t1', 'z' * 50 + ' ' + path + ' ' + 'y' * (ev.TAIL_MAX + 10 - len(path) - 1)))        # межа хвоста приходиться на 10-й знак шляху
        tail = out[-1]['tail']
        self.assertEqual(len(tail), ev.TAIL_MAX)
        self.assertIn('~/Documents/a.txt', tail)
        self.assertNotIn('dir', tail)

    def test_the_real_path_of_a_linked_task_is_hidden_too(self):
        base = os.path.realpath(tempfile.mkdtemp(prefix='ev-'))
        self.addCleanup(shutil.rmtree, base, True)
        real, link = os.path.join(base, 'real'), os.path.join(base, 'link')
        os.mkdir(real)
        os.symlink(real, link)
        n, out = norm(link, NO_HOME)
        n.feed(*tool_use('t1', 'Bash', command=f'ls {link}/a {real}/b'))
        self.assertEqual(out[0]['title'], 'ls a b')

    def linked(self):
        base = os.path.realpath(tempfile.mkdtemp(prefix='ev-'))
        self.addCleanup(shutil.rmtree, base, True)
        real, link = os.path.join(base, 'real-home'), os.path.join(base, 'link-home')
        os.makedirs(os.path.join(real, 'Documents'))
        os.symlink(real, link)
        return real, link

    def test_a_home_reached_through_a_symlink_is_hidden_whichever_way_the_path_is_written(self):
        real, link = self.linked()
        for home, path in ((link, real), (real, link), (link, link), (real, real)):
            n, out = norm(TASK, home)
            n.feed(*tool_use('t1', 'Read', file_path=path + '/Documents/notes.txt'))
            n.feed(*tool_use('t2', 'Bash', command=f'cat {path}/Documents/notes.txt'))
            self.assertEqual(out[0]['locations'], ['~/Documents/notes.txt'], (home, path))
            if (home, path) != (real, link):          # у ТЕКСТІ шлях симлінка, якого нормалізатор не знає (домашня тека задана справжньою), не вгадати; шлях інструмента (`locations`) звіряється за справжнім
                self.assertEqual(out[1]['title'], 'cat ~/Documents/notes.txt', (home, path))

    def test_a_path_in_the_task_is_relative_when_the_task_and_the_path_are_written_differently(self):
        base = os.path.realpath(tempfile.mkdtemp(prefix='ev-'))
        self.addCleanup(shutil.rmtree, base, True)
        real, link = os.path.join(base, 'real-task'), os.path.join(base, 'link-task')
        os.makedirs(os.path.join(real, 'a'))
        os.symlink(real, link)
        for task, path in ((real, link), (link, real), (real, real), (link, link)):
            n, out = norm(task, NO_HOME)
            n.feed(*tool_use('t1', 'Read', file_path=path + '/a/index.html'))
            self.assertEqual(out[0]['locations'], ['a/index.html'], (task, path))

    def test_a_file_url_in_a_command_or_a_result_is_hidden_too(self):
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Bash', command=f'open file://{PROJ}/a.html file://{HOME_DIR}/x.txt'))
        n.feed(*tool_result('t1', f'see file://{PROJ}/a.html and file://{HOME_DIR}/x.txt'))
        self.assertEqual(out[0]['title'], 'open file://a.html file://~/x.txt')
        self.assertEqual(out[-1]['tail'], 'see file://a.html and file://~/x.txt')

    def test_a_home_of_just_a_slash_hides_nothing(self):
        n, out = norm(PROJ, '/')
        n.feed(*tool_use('t1', 'Bash', command='ls /etc /usr'))
        n.feed(*tool_use('t2', 'Read', file_path='/etc/hosts'))
        self.assertEqual((out[0]['title'], out[1]['locations']), ('ls /etc /usr', ['/etc/hosts']))

    def test_the_home_directory_is_read_once_from_the_environment(self):
        with mock.patch.dict(os.environ, {'HOME': HOME_DIR}):
            out = []
            n = ev.Normaliser(out.append, PROJ, timer=lambda fn: type('T', (), {'cancel': lambda s: None})())
        with mock.patch.dict(os.environ, {'HOME': '/nonexistent/other'}):
            n.feed(*tool_use('t1', 'Read', file_path=HOME_DIR + '/Documents/notes.txt'))
        self.assertEqual(out[0]['locations'], ['~/Documents/notes.txt'])

    def test_a_moved_task_changes_what_is_relative(self):
        n, out = norm(PROJ, HOME_DIR)
        moved = os.path.join(HOME_DIR, 'Projects', 'renamed')
        n.set_task_dir(moved)
        n.feed(*tool_use('t1', 'Bash', command=f'ls {moved}/a {PROJ}/a'))
        n.feed(*tool_use('t2', 'Read', file_path=moved + '/b.html'))
        self.assertEqual(out[0]['title'], 'ls a ~/Projects/site/a')
        self.assertEqual(out[1]['locations'], ['b.html'])


class Drift(unittest.TestCase):
    """Відомий тип рядка без поля, яке нам потрібне (нова версія `claude`): пропуск, лік і одна картка `protocol` на чат; хід триває."""
    LINES = (('stream_event', {'type': 'stream_event'}), ('assistant', {'type': 'assistant'}), ('assistant-content', {'type': 'assistant', 'message': {'id': 'm'}}),
             ('user', {'type': 'user'}), ('rate-limit', {'type': 'rate_limit_event'}), ('init', {'type': 'system', 'subtype': 'init', 'tools': []}),
             ('init-tools', {'type': 'system', 'subtype': 'init', 'slash_commands': []}))

    def test_every_known_type_without_its_needed_field_is_skipped_counted_and_reported_once_without_claude_text(self):
        n, out = norm()
        for i, (name, obj) in enumerate(self.LINES, 1):
            with self.subTest(name):
                n.feed('line', obj)
                self.assertEqual((n.drift, n.unknown), (i, 0))
        self.assertEqual(out, [{'type': 'error', 'kind': 'protocol'}], 'одна подія на чат; у ній нічого від claude')

    def test_the_report_flushes_the_pending_text_first_and_the_turn_goes_on(self):
        n, out = norm()
        n.feed(*delta('text_delta', 'partial'))
        n.feed('line', {'type': 'stream_event'})
        n.feed(*tool_use('t1', 'Bash', command='ls'))
        n.feed('turn_end', {'stopReason': 'end_turn', 'error': None, 'cancelled': False})
        self.assertEqual([(e['type'], e.get('text') or e.get('title') or e.get('kind')) for e in out], [('text', 'partial'), ('error', 'protocol'), ('tool', 'ls'), ('turn', None)])

    def test_unknown_types_and_plain_user_text_are_never_a_drift(self):
        n, out = norm()
        n.feed('line', {'type': 'brand_new'})
        n.feed('line', {'type': 'user', 'message': {'content': 'text only'}})
        n.feed('line', {'type': 'stream_event', 'event': {'type': 'message_delta'}})
        n.feed('line', {'type': 'result'})
        self.assertEqual((n.drift, [e['type'] for e in out]), (0, ['usage']))


class Subagents(unittest.TestCase):
    def test_the_lines_of_a_subagent_make_no_text_thought_or_tool_events_and_the_parent_card_stays(self):
        n, out = norm()
        n.feed(*tool_use('P', 'Task', description='explore', prompt='SECRET-PROMPT'))
        n.feed('line', {'type': 'stream_event', 'parent_tool_use_id': 'P', 'api_message_id': 'in1', 'event': {'type': 'message_start', 'message': {'usage': {'input_tokens': 9000}}}})
        n.feed('line', dict(delta('text_delta', 'inner words')[1], parent_tool_use_id='P'))
        n.feed('line', {'type': 'assistant', 'parent_tool_use_id': 'P', 'message': {'id': 'in1', 'content': [
            {'type': 'text', 'text': 'inner text'}, {'type': 'thinking', 'thinking': 'inner thought'}, {'type': 'tool_use', 'id': 'Q', 'name': 'Read', 'input': {'file_path': TASK + '/x'}}]}})
        n.feed('line', {'type': 'user', 'parent_tool_use_id': 'P', 'message': {'content': [{'type': 'tool_result', 'tool_use_id': 'Q', 'content': 'inner result'}]}})
        n.feed('line', dict(tool_result('P', 'the answer')[1], parent_tool_use_id=None))           # результат самого `Task` — рядок батька (`null`)
        n.feed('line', {'type': 'result'})
        self.assertEqual([(e['type'], e.get('status'), e.get('title')) for e in out],
                         [('tool', 'in_progress', 'Task'), ('tool', 'completed', 'Task'), ('usage', None, None)])
        self.assertEqual(out[-1]['used'], None, 'токени підагента не рахуються як контекст чату')
        self.assertNotIn('inner', json.dumps(out))
        self.assertEqual(n.subagent, 4)

    def test_a_null_parent_is_an_ordinary_line(self):
        n, out = norm()
        n.feed('line', {'type': 'assistant', 'parent_tool_use_id': None, 'message': {'id': 'm', 'content': [{'type': 'text', 'text': 'hi'}]}})
        self.assertEqual(([e['text'] for e in out], n.subagent), (['hi'], 0))


class Order(unittest.TestCase):
    def test_the_timer_flush_cannot_be_overtaken_by_the_next_event(self):
        """Потік таймера забрав буфер і ще відправляє текст; інструмент із потоку читача не має потрапити в кільце раніше."""
        order, started = [], threading.Event()

        def emit(e):
            if e['type'] == 'text':
                started.set()
                time.sleep(0.15)                      # повільне кільце
            order.append(e['type'])
        n = ev.Normaliser(emit, TASK, timer=lambda fn: type('T', (), {'cancel': lambda s: None})())
        n.feed(*delta('text_delta', 'hello'))
        t = threading.Thread(target=n.flush)
        t.start()
        self.assertTrue(started.wait(2))
        n.feed(*tool_use('t1', 'Bash', command='x'))
        t.join()
        self.assertEqual(order, ['text', 'tool'])


class RingAndSse(unittest.TestCase):
    def test_seq_replay_and_overrun(self):
        r = ev.Ring('a-1', maxlen=3)
        for i in range(5):
            r.append({'type': 'x', 'n': i})
        self.assertEqual([e['seq'] for e in r.since(3)], [4, 5])
        self.assertEqual([e['seq'] for e in r.since(2)], [3, 4, 5])
        self.assertIsNone(r.since(1))                         # події 2 уже нема: клієнт мусить перезавантажитись
        self.assertEqual((r.head, r.last), (3, 5))

    def test_empty_ring_since_zero(self):
        self.assertEqual(ev.Ring('a').since(0), [])

    def test_since_returns_the_tail_in_order_and_nothing_past_the_end(self):
        r = ev.Ring('a', maxlen=3)
        for i in range(5):
            r.append({'type': 'x'})
        self.assertEqual([e['seq'] for e in r.since(4)], [5])
        self.assertEqual(r.since(5), [])
        self.assertEqual(r.since(9), [])

    def test_since_reads_only_the_tail_of_the_buffer(self):
        class Counting(collections.deque):
            seen = 0

            def __iter__(self):
                for x in super().__iter__():
                    Counting.seen += 1
                    yield x

            def __reversed__(self):
                for x in super().__reversed__():
                    Counting.seen += 1
                    yield x
        r = ev.Ring('a', maxlen=1000)
        for i in range(1000):
            r.append({'type': 'x'})
        r._dq = Counting(r._dq, maxlen=1000)
        self.assertEqual([e['seq'] for e in r.since(995)], [996, 997, 998, 999, 1000])
        self.assertLessEqual(Counting.seen, 6)

    def test_wait_wakes_on_append(self):
        import threading
        r = ev.Ring('a')
        threading.Timer(0.05, lambda: r.append({'type': 'x'})).start()
        self.assertTrue(r.wait(0, 2))
        self.assertFalse(r.wait(1, 0.05))

    def test_frame_has_id_event_and_one_line_of_data(self):
        e = ev.Ring('a').append({'type': 'text', 'text': 'line1\nline2'})
        f = ev.sse_frame(e).decode()
        self.assertTrue(f.startswith('id: 1\nevent: text\ndata: '))
        self.assertTrue(f.endswith('\n\n'))
        self.assertEqual(f.count('\n'), 4)
        self.assertEqual(json.loads(f.split('data: ', 1)[1])['text'], 'line1\nline2')


class RingCapacity(unittest.TestCase):
    def test_keeps_five_thousand_events(self):
        r = ev.Ring('a-1')
        for i in range(5000):
            r.append({'type': 'text', 'text': str(i)})
        self.assertEqual(len(r.since(0)), 5000)
        r.append({'type': 'text', 'text': 'x'})
        self.assertIsNone(r.since(0))
        self.assertEqual(len(r.since(1)), 5000)


class Hardening(unittest.TestCase):
    """Правки після ревʼю: підпис команди ріжеться ПІСЛЯ ховання шляхів, прилиплі прапорці й крапка, хвіст величезного виводу, скінченні числа, поля кадру, копія `results`."""

    def test_a_home_path_straddling_the_title_cut_leaks_no_prefix(self):
        for k in range(4):
            n, out = norm(PROJ, HOME_DIR)
            n.feed(*tool_use('t1', 'Bash', command='a' * (153 + k) + ' ' + HOME_DIR + '/z'))
            title = out[0]['title']
            self.assertFalse(any(HOME_DIR[:i] in title for i in range(4, len(HOME_DIR) + 1)), (k, title))
            self.assertIn('~/z', title)

    def test_a_flag_glued_to_a_path_and_a_final_dot_are_scrubbed(self):
        n, out = norm(PROJ, HOME_DIR)
        n.feed(*tool_use('t1', 'Bash', command=f'gcc -I{HOME_DIR}/inc -L{HOME_DIR}/lib -o{HOME_DIR}/out'))
        n.feed(*tool_use('t2', 'Bash', command=f'cd {HOME_DIR}.'))
        n.feed(*tool_use('t3', 'Bash', command=f'ls {HOME_DIR}.bak {HOME_DIR}/a.txt'))
        self.assertEqual([e['title'] for e in out], ['gcc -I~/inc -L~/lib -o~/out', 'cd ~.', f'ls {HOME_DIR}.bak ~/a.txt'])

    def test_the_tail_of_a_huge_output_is_its_real_end(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'Bash', command='x'))
        n.feed(*tool_result('t1', 'x ' * 60000 + 'THE-END'))
        self.assertTrue(out[-1]['tail'].endswith('THE-END'), out[-1]['tail'][-20:])

    def test_non_finite_numbers_never_reach_a_usage_event(self):
        n, out = norm()
        n._used, n._size = float('nan'), float('inf')
        n.feed('line', {'type': 'result', 'total_cost_usd': float('nan')})
        n.feed('line', {'type': 'result', 'total_cost_usd': float('inf')})
        self.assertEqual(out, [{'type': 'usage', 'used': None, 'size': None}] * 2)

    def test_a_non_finite_value_makes_no_frame(self):
        for bad in (float('nan'), float('inf'), float('-inf')):
            with self.assertRaises(ValueError):
                ev.sse_frame({'seq': 1, 'type': 'usage', 'cost': bad})

    def test_a_frame_needs_a_clean_type_and_an_integer_seq(self):
        for bad in ({'seq': 1, 'type': 'text\ndata: evil'}, {'seq': 1, 'type': 'Text'}, {'seq': 1, 'type': ''}, {'seq': 1, 'type': 'a' * 33},
                    {'seq': 1, 'type': 'x\n'}, {'seq': 1, 'type': 5}, {'seq': '1\nevent: x', 'type': 'text'}, {'seq': True, 'type': 'text'},
                    {'seq': 1.0, 'type': 'text'}, {'type': 'text'}, {'seq': 1}):
            with self.assertRaises(ValueError, msg=repr(bad)):
                ev.sse_frame(bad)
        for good in ('a' * 32, 'permission.done', 'ask.done', 'x'):
            self.assertTrue(ev.sse_frame({'seq': 1, 'type': good}).startswith(b'id: 1\n'))

    def test_the_turn_end_event_does_not_share_results_with_its_source(self):
        n, out = norm()
        src = {'c-1': 'done'}
        n.feed('turn_end', {'stopReason': 'end_turn', 'results': src})
        src['c-2'] = 'back'
        lst = [{'pin': 'c-1', 'r': 'done'}]
        n.feed('turn_end', {'stopReason': 'end_turn', 'results': lst})
        lst[0]['r'] = 'back'
        lst.append({'pin': 'c-9'})
        self.assertEqual(out[0]['results'], {'c-1': 'done'})
        self.assertEqual(out[1]['results'], [{'pin': 'c-1', 'r': 'done'}])


class FiniteNumbers(unittest.TestCase):
    """Число з рядка `claude`, що не є скінченним (`NaN`, `Infinity` дозволяє розбір JSON у Python), не доходить до події: поле відкидається, кадр SSE не падає."""
    NAN, INF = float('nan'), float('inf')

    def frame_ok(self, events):
        for e in events:
            ev.sse_frame(dict(e, seq=1))

    def test_a_rate_event_loses_only_its_non_finite_fields(self):
        n, out = norm()
        n.feed('line', {'type': 'rate_limit_event', 'rate_limit_info': {'status': 'allowed', 'resetsAt': self.NAN, 'rateLimitType': self.INF, 'utilization': self.INF}})
        n.feed('line', {'type': 'rate_limit_event', 'rate_limit_info': {'status': {'x': self.INF, 'y': 1}, 'resetsAt': 7, 'rateLimitType': 'five_hour'}})
        self.assertEqual([e['rate'] for e in out], [{'status': 'allowed'}, {'status': {'y': 1}, 'resetsAt': 7, 'type': 'five_hour'}])
        self.frame_ok(out)

    def test_a_turn_end_loses_non_finite_extras_and_keeps_the_rest(self):
        n, out = norm()
        n.feed('turn_end', {'stopReason': 'end_turn', 'error': None, 'cancelled': False, 'usage': {'output_tokens': self.NAN, 'input_tokens': 3, 'deep': [1, self.INF]},
                            'cost': self.NAN, 'denials': self.INF, 'contextWindow': -self.INF})
        e = out[0]
        self.assertEqual((e['usage'], 'cost' in e, 'denials' in e, 'contextWindow' in e, e['stopReason']), ({'input_tokens': 3, 'deep': [1]}, False, False, False, 'end_turn'))
        self.frame_ok(out)

    def test_cards_and_states_that_pass_through_are_cleaned(self):
        n, out = norm()
        n.feed('permission', {'request': '1', 'input': {'a': self.NAN, 'b': 'ok'}})
        n.feed('state', {'state': 'idle', 'x': [self.INF]})
        self.assertEqual((out[0]['input'], out[1]['x']), ({'b': 'ok'}, []))
        self.frame_ok(out)

    def test_a_config_event_is_cleaned(self):
        n, out = norm()
        n.feed('config', {'sessionId': 's', 'model': self.NAN, 'mode': 'plan', 'effort': None, 'held': {'a': self.INF, 'b': 1}, 'pending': {}})
        self.assertEqual((out[0]['held'], 'model' in out[0], out[0]['mode']), ({'b': 1}, False, 'plan'))
        self.frame_ok(out)

    def test_a_plan_entry_status_is_cleaned(self):
        n, out = norm()
        n.feed(*tool_use('t1', 'TodoWrite', todos=[{'content': 'a', 'status': self.NAN}, {'content': 'b', 'status': 'done'}]))
        self.assertEqual(out[0]['entries'], [{'content': 'a', 'status': None}, {'content': 'b', 'status': 'done'}])
        self.frame_ok(out)


class TaskDirLock(unittest.TestCase):
    def test_switching_the_task_dir_waits_for_a_feed_in_flight(self):
        n, out = norm()
        done = threading.Event()
        with n._lock:                                    # `feed` іншого потоку тримає замок нормалізатора
            th = threading.Thread(target=lambda: (n.set_task_dir(os.path.realpath('/var')), done.set()), daemon=True)
            th.start()
            self.assertFalse(done.wait(0.3), 'зміна теки не пролазить крізь замок')
        self.assertTrue(done.wait(5))
        self.assertEqual(n.task_dir, os.path.realpath('/var'))


if __name__ == '__main__':
    unittest.main()
