"""Слеш-команда справді команда (B3b): іде сама й рядком, пачка лишається, відповідь видно. Фальшивий `claude` знає документовану поведінку."""
import json
import os
import shutil
import tempfile
import types
import unittest
from unittest import mock

from tests.test_agent_hub import Base, pin, wait_for

import agent_batch
import agent_events as ev
import agent_hub
import agent_journal
import agent_runner as ar


class Names(unittest.TestCase):
    def test_only_an_allowed_command_at_the_very_start_is_a_command(self):
        self.assertEqual(ev.COMMANDS_ALLOWED, ('compact', 'context'), 'вікно стиснення пише в налаштування дизайнера: у переліку його нема')
        self.assertEqual(ar.SLASH_ALLOWED, ev.COMMANDS_ALLOWED)
        for text, want in (('/compact', 'compact'), ('/context', 'context'), ('/compact keep the colours', 'compact'), ('/compact\nmore', 'compact'),
                           ('/autocompact', None), ('/compactx', None), ('/co', None), ('/review', None), ('please /compact', None), ('//compact', None), ('', None), (None, None)):
            self.assertEqual(ev.command_of(text), want, repr(text))


class Store(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='cmd-')
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.store = agent_batch.BatchStore(self.dir)

    def test_a_command_takes_no_pins_and_the_batch_stays(self):
        self.store.add(['c-1'])
        t = self.store.queue('k', '  /compact keep colours  ')
        self.assertEqual((t['command'], t['pins'], t['text']), ('compact', [], '/compact keep colours'))
        self.assertEqual(self.store.snapshot()['pending'], ['c-1'])

    def test_a_command_never_merges_into_an_ordinary_queued_turn(self):
        a = self.store.queue('k', 'first')
        b = self.store.queue('k', '/compact')
        self.assertNotEqual(a['id'], b['id'])
        self.assertEqual([t['text'] for t in self.store.snapshot()['turns']], ['first', '/compact'])

    def test_an_ordinary_send_never_merges_into_a_queued_command_nor_past_it(self):
        self.store.queue('k', 'first')
        self.store.queue('k', '/compact')
        c = self.store.queue('k', 'second')
        self.assertNotIn('command', c)
        d = self.store.queue('k', 'third')
        self.assertEqual(c['id'], d['id'], 'за командою звичайні відправки знову зливаються між собою')
        self.assertEqual([t['text'] for t in self.store.snapshot()['turns']], ['first', '/compact', 'second\n\nthird'])

    def test_two_commands_are_two_turns(self):
        a, b = self.store.queue('k', '/context'), self.store.queue('k', '/context')
        self.assertNotEqual(a['id'], b['id'])

    def test_a_cancelled_command_says_it_was_a_command(self):
        self.store.queue('k', '/compact')
        self.assertEqual(self.store.cancel_queued().get('command'), 'compact')
        self.store.queue('k', 'plain')
        self.assertNotIn('command', self.store.cancel_queued())


class Lines(unittest.TestCase):
    def test_the_boundary_passes_with_trigger_and_size_only(self):
        line = {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'auto', 'pre_tokens': 9, 'preserved': 'PRIVATE-MARKER'}, 'session_id': 's'}
        self.assertEqual(ar.clean_line(line), {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'auto', 'pre_tokens': 9}})
        self.assertEqual(ar.clean_line({'type': 'system', 'subtype': 'compact_boundary'})['compact_metadata'], {})
        self.assertIsNone(ar.clean_line({'type': 'system', 'subtype': 'task_summary'}))

    def test_the_boundary_becomes_one_event_that_is_kept(self):
        out = []
        n = ev.Normaliser(out.append, '/tmp', timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home='/nonexistent')
        n.feed('line', {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'manual', 'pre_tokens': 154000}})
        n.feed('line', {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'SECRET', 'pre_tokens': 'x'}})
        self.assertEqual(out, [{'type': 'compacted', 'trigger': 'manual', 'preTokens': 154000}, {'type': 'compacted'}])
        self.assertIn('compacted', agent_journal.KEPT)


class NotOnTheList(unittest.TestCase):
    """Що робить CLI з рисою в списку блоків, невідомо: сервер бере гірший випадок, і такий текст ніколи не стоїть у блоці першим."""

    def test_a_text_that_starts_with_a_slash_gets_a_line_before_it(self):
        for text in ('/review', '  /autocompact 100', '\u00a0/x', '\u200b /x', '\x85/x', '\u2028/x', '/compactx'):
            first = agent_batch.build_prompt(text, [])[0]['text']
            self.assertTrue(first.startswith('Message from the designer:\n'), repr(text))
            self.assertIn('/', first.split('\n', 1)[1])
        self.assertEqual(agent_batch.build_prompt('keep /compact', [])[0]['text'], 'keep /compact')

    def test_the_command_is_decided_on_the_text_as_it_will_be_sent(self):
        d = tempfile.mkdtemp(prefix='cmd-')
        self.addCleanup(shutil.rmtree, d, True)
        t = agent_batch.BatchStore(d).queue('k', '\u200b /compact')
        self.assertEqual((t.get('command'), t['text']), ('compact', '/compact'))


class StoredCommand(Base):
    """Файл пачки лежить у теці задачі: позначці «команда» в ньому не віримо, поки з нею не згоден сам текст."""

    def test_a_stored_command_with_another_text_goes_out_as_an_ordinary_message(self):
        hub = self.make('turn_text')
        self.host.skills_line = lambda space: 'Use these skills: one.'
        e = types.SimpleNamespace(space='s', task='t')
        got = hub._prompt(e, {'text': '/autocompact 1', 'command': 'compact'}, [], 'blocks')
        self.assertEqual([b['text'] for b in got], ['Use these skills: one.', 'Message from the designer:\n/autocompact 1'])
        self.assertEqual(hub._prompt(e, {'text': 'hello', 'command': 'compact'}, [], 'blocks')[-1]['text'], 'hello')
        self.assertEqual(hub._prompt(e, {'text': '/context', 'command': 'compact'}, [], 'blocks')[-1]['text'], 'Message from the designer:\n/context')
        self.assertEqual(hub._prompt(e, {'text': '/compact now', 'command': 'compact'}, [], 'blocks'), '/compact now')


class Turns(Base):
    def sent(self):
        return [json.loads(e['msg'])['message']['content'] for e in self.log_lines() if e['kind'] == 'user']

    def events(self, cid):
        return self.hub.ring('s', 't', cid).since(0)

    def run_send(self, text):
        turn = self.hub.send('s', 't', text)
        self.assertTrue(self.finished('s', 't', turn['id']))
        return turn, self.events(self.hub.current_chat('s', 't'))

    def test_a_slash_off_the_list_cannot_run_and_the_chat_keeps_what_was_typed(self):
        self.make('turn_text', log=True)
        _turn, evs = self.run_send('/autocompact 100000')
        self.assertEqual(self.sent()[0][-1]['text'], 'Message from the designer:\n/autocompact 100000')
        self.assertEqual([e for e in self.log_lines() if e['kind'] == 'list-command'], [])
        self.assertEqual([e['text'] for e in evs if e['type'] == 'user'], ['/autocompact 100000'])

    def test_stop_all_takes_every_queued_turn_and_gives_the_texts_back_in_order(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        for text in ('a', '/compact', 'b', '/context keep', 'c'):
            hub.send('s', 't', text)
        back = hub.stop_all()
        self.assertEqual([(x['task'], x['text']) for x in back], [('t', 'a\nb\nc')])
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        turns = hub.store(self.host.task_dir('s', 't')).snapshot()['turns']
        self.assertEqual([x['text'] for x in turns if x['state'] in ('queued', 'running')], [])

    def test_deleting_a_task_takes_every_queued_turn_and_starts_nothing(self):
        hub = self.make('long_perm', log=True)
        self.running('s', 't')
        for text in ('a', '/compact', 'b'):
            hub.send('s', 't', text)
        self.assertTrue(hub.stop_task('s', 't', wait_s=8))
        self.assertFalse(wait_for(lambda: len([e for e in self.log_lines() if e['kind'] == 'user']) > 1, 1.0), 'ні один хід з черги не стартував')
        self.assertEqual(hub.busy(), 0)
        self.assertEqual(len([e for e in self.log_lines() if e['kind'] == 'argv']), 1, 'нового процесу не було')
        turns = hub.store(self.host.task_dir('s', 't')).snapshot()['turns']
        self.assertEqual([x['text'] for x in turns if x['state'] in ('queued', 'running')], [])

    def test_a_queue_that_never_empties_does_not_hang_the_stop(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        hub.send('s', 't', 'a')
        calls = []

        def stuck(space, task):
            calls.append(1)
            if len(calls) > 500:
                raise AssertionError('the drain has no bound')
            return {'text': 'x', 'pins': []}
        hub.cancel_queue = stuck
        with mock.patch.object(agent_hub, 'STOP_ALL_ROUNDS', 1):
            hub.stop_all()
        self.assertEqual(len(calls), agent_batch.TURNS_KEPT)

    def test_the_command_goes_alone_as_a_string_and_the_batch_stays(self):
        hub = self.make('turn_text', log=True)
        self.host.pins = [pin('c-1')]
        self.host.skills_line = lambda space: 'Use these skills: one.'
        store = hub.store(self.host.task_dir('s', 't'))
        store.add(['c-1'])
        turn, evs = self.run_send('/compact')
        self.assertEqual(self.sent(), ['/compact'], 'ні рядка навичок, ні пінів: вміст — сам рядок')
        self.assertEqual(store.snapshot()['pending'], ['c-1'])
        self.assertEqual(turn['pins'], [])
        self.assertEqual([e['trigger'] for e in evs if e['type'] == 'compacted'], ['manual'])
        self.assertEqual([e.get('command') for e in evs if e['type'] == 'user'], ['shrink'])
        self.assertEqual([e for e in evs if e['type'] == 'text'], [], 'межа є: тексту result не показуємо')
        self.assertEqual(hub.index.list('s', 't')[0].get('title') or '', '', 'команда не називає чат')

    def test_nothing_to_compact_shows_what_claude_said(self):
        self.make('compact_nothing', log=True)
        _turn, evs = self.run_send('/compact')
        self.assertEqual([e['text'] for e in evs if e['type'] == 'text'], ['Not enough messages to compact.'])
        self.assertEqual([e for e in evs if e['type'] == 'compacted'], [])

    def test_a_context_answer_is_shown_once(self):
        self.make('turn_text', log=True)
        _turn, evs = self.run_send('/context')
        self.assertEqual([e['text'] for e in evs if e['type'] == 'text'], ['## Context Usage'])

    def test_an_ordinary_turn_still_drops_the_result_text_and_keeps_its_blocks(self):
        self.make('handshake', log=True)
        self.host.skills_line = lambda space: 'Use these skills: one.'
        _turn, evs = self.run_send('please /compact this')
        self.assertIsInstance(self.sent()[0], list)
        self.assertEqual([e['text'] for e in evs if e['type'] == 'text'], ['Hello'])

    def test_an_ordinary_turn_without_words_shows_nothing_from_the_result(self):
        self.make('silent_turn', log=True)
        _turn, evs = self.run_send('go')
        self.assertEqual([e for e in evs if e['type'] == 'text'], [])

    def test_auto_compaction_in_an_ordinary_turn_draws_the_same_event(self):
        self.make('compact_auto', log=True)
        _turn, evs = self.run_send('go')
        self.assertEqual([e['trigger'] for e in evs if e['type'] == 'compacted'], ['auto'])
        self.assertEqual(''.join(e['text'] for e in evs if e['type'] == 'text'), 'BeforeAfter')

    def test_a_command_alone_does_not_open_the_empty_send(self):
        hub = self.make('compact_hold', log=True)
        t = hub.send('s', 't', '/compact')
        self.addCleanup(lambda: open(self.log + '.release', 'w').close())
        hub.send('s', 't', '/context')
        with self.assertRaises(Exception) as c:
            hub.send('s', 't', '')
        self.assertEqual(getattr(c.exception, 'code', None), 'empty', 'порожня відправка не «доливає» в команду')
        self.assertTrue(t['id'])

    def test_an_empty_send_behind_a_message_and_a_command_makes_no_empty_turn(self):
        hub = self.make('compact_hold', log=True)
        hub.send('s', 't', '/compact')
        self.addCleanup(lambda: open(self.log + '.release', 'w').close())
        hub.send('s', 't', 'a message')
        hub.send('s', 't', '/context')
        store = hub.store(hub._task_dir('s', 't'))
        before = [x['id'] for x in store.snapshot()['turns']]
        with self.assertRaises(Exception) as c:
            hub.send('s', 't', '')
        self.assertEqual(getattr(c.exception, 'code', None), 'empty', 'порожня відправка дивиться на ОСТАННІЙ хід черги')
        self.assertEqual([x['id'] for x in store.snapshot()['turns']], before)


if __name__ == '__main__':
    unittest.main()
