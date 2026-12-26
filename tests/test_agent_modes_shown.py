"""Показаний режим — не суворіший і не інший, ніж той, з яким піде хід: `held` у рядку чату, вибір віддачі одразу в рядку, хід не стартує з незастосованим."""
import contextlib
import os
import signal
import sys
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from test_agent_hub import wait_for  # noqa: E402
import test_agent_cards_hub as ch  # noqa: E402
import agent_hub  # noqa: E402

A, B = ch.A, ch.B


class Base(ch.Base):
    def hub_with_pins(self, scenario='turn_text', **kw):
        hub = super().hub_with_pins(scenario, **kw)

        def edit(space, task, change):                   # `say` пише репліку у файл пінів
            return change(self.host.pins)
        self.host.edit_pins = edit
        self.host.read_pins_checked = lambda space, task: self.host.pins
        return hub

    def over(self):
        """Дозволити все, що спитають, доки ходи не скінчаться."""
        def step():
            for t in self.turns():
                if t['state'] == 'running':
                    chat = self.chat_of('s', 't', t['chat'])
                    for ask in chat.pending():
                        with contextlib.suppress(KeyError, agent_hub.HubError):
                            self.hub.answer_permission('s', 't', t['chat'], ask['request'], 'allow_once')
            return all(t['state'] not in ('queued', 'running') for t in self.turns()) and self.hub.busy() == 0
        self.assertTrue(wait_for(step))

    def runs(self):
        """`(режим, модель, зусилля)` процесу, якому пішло кожне повідомлення, по порядку."""
        out, last = [], None
        for m in self.log_lines():
            if m['kind'] == 'argv' and '--permission-mode' in m['msg']:
                argv = m['msg']
                last = tuple(argv[argv.index(n) + 1] if n in argv else None for n in ('--permission-mode', '--model', '--effort'))
            if m['kind'] == 'user':
                out.append(last)
        return out

    def chat_id(self, card):
        return self.hub.index.cards('s', 't')[card]['id']

    def card_row(self, card):
        return self.hub.card_chat('s', 't', card)

    def listed(self, chat_id):
        return next(r for r in self.hub.chats('s', 't') if r['id'] == chat_id)

    def card_chat_obj(self, card):
        return self.chat_of('s', 't', self.chat_id(card))

    def allow(self, chat_id):
        chat = self.chat_of('s', 't', chat_id)
        self.assertTrue(wait_for(chat.pending))
        self.hub.answer_permission('s', 't', chat_id, chat.pending()[0]['request'], 'allow_once')

    def next_run(self, seen):
        self.assertTrue(wait_for(lambda: len(self.runs()) > seen))
        return self.runs()[-1]

    def chat_at_work(self):
        hub = self.hub_with_pins('perm_write', log=True)
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'mode', 'acceptEdits')
        hub.send('s', 't', 'one', cid)
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't', cid).state == 'waiting'))
        return hub, cid


class Held(Base):
    def test_every_answer_with_a_row_says_what_waits_for_the_end_of_the_turn(self):
        hub, cid = self.chat_at_work()
        self.assertEqual(self.listed(cid)['held'], {})
        hub.config('s', 't', cid, 'mode', 'plan')
        hub.config('s', 't', cid, 'model', 'sonnet')
        hub.config('s', 't', cid, 'effort', 'high')
        want = {'mode': 'plan', 'model': 'sonnet', 'effort': 'high'}
        for row in (self.listed(cid), hub.open_chat('s', 't', cid)):
            self.assertEqual((row['mode'], row['model'], row['effort'], row['held']), ('plan', 'sonnet', 'high', want))
        self.allow(cid)
        self.assertTrue(wait_for(lambda: hub.busy() == 0 and self.listed(cid)['held'] == {}))
        self.assertEqual(self.listed(cid)['mode'], 'plan')

    def test_a_card_row_carries_held_too_and_a_new_chat_has_it_empty(self):
        hub = self.hub_with_pins('long_perm')
        self.assertEqual(hub.new_chat('s', 't')['held'], {})
        self.working(A)
        hub.config('s', 't', self.chat_id(A), 'mode', 'plan')
        self.assertEqual(self.card_row(A)['held'], {'mode': 'plan'})

    def test_after_a_dead_process_nothing_waits(self):
        hub, cid = self.chat_at_work()
        hub.config('s', 't', cid, 'mode', 'plan')
        chat = self.chat_of('s', 't', cid)
        os.kill(chat._stream.proc.pid, signal.SIGKILL)
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual((self.listed(cid)['mode'], self.listed(cid)['held']), ('plan', {}))


class Handover(Base):
    def behind(self, **choice):
        """A працює й чекає дозволу; B уже йшла з `plan` і тепер у черзі за нею."""
        hub = self.hub_with_pins('perm_write', log=True)
        hub.send_cards('s', 't', [B], mode='plan')
        self.over()
        hub.send_cards('s', 't', [A])
        self.assertTrue(wait_for(lambda: self.card_chat_obj(A).pending()))
        hub.send_cards('s', 't', [B], **choice)
        return hub

    def test_the_row_takes_the_choice_at_the_handover(self):
        self.behind(mode='acceptEdits', model='sonnet', effort='high')
        row = self.card_row(B)
        self.assertEqual((row['mode'], row['model'], row['effort'], row['held']), ('acceptEdits', 'sonnet', 'high', {}))

    def test_words_that_join_a_queued_turn_bring_their_choice_to_the_row(self):
        hub = self.behind(mode='acceptEdits')
        out = hub.say('s', 't', B, 'w', 'say-0000001', mode='manual')
        self.assertEqual(out['kept'], {B: 'joined'})
        self.assertEqual(self.card_row(B)['mode'], 'manual')
        seen = len(self.runs())
        self.allow(self.chat_id(A))
        self.assertEqual(self.next_run(seen)[0], 'manual')

    def test_a_plain_send_of_a_queued_card_changes_the_queued_turn(self):
        hub = self.behind(mode='plan')
        out = hub.send_cards('s', 't', [B], mode='acceptEdits', model='sonnet')
        self.assertEqual((out['turns'], out['skipped']), ([], {B: 'busy'}))
        self.assertEqual((self.card_row(B)['mode'], self.card_row(B)['model']), ('acceptEdits', 'sonnet'))
        seen = len(self.runs())
        self.allow(self.chat_id(A))
        self.assertEqual(self.next_run(seen)[:2], ('acceptEdits', 'sonnet'))

    def test_a_card_taken_off_the_queue_keeps_the_choice(self):
        hub = self.behind(mode='acceptEdits')
        self.assertEqual(hub.cancel_card('s', 't', B), [B])
        self.assertEqual(self.card_row(B)['mode'], 'acceptEdits')

    def test_a_plain_send_of_a_card_at_work_is_for_its_next_turn(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A)
        was = self.card_row(A)['mode']
        other = 'plan' if was != 'plan' else 'manual'
        self.assertEqual(hub.send_cards('s', 't', [A], mode=other)['skipped'], {A: 'busy'})
        self.assertEqual((self.card_row(A)['mode'], self.card_row(A)['held']), (other, {'mode': other}))


class TeamMode(Base):
    team_hub = ch.TeamList.team_hub

    def test_auto_on_a_team_card_is_shown_as_it_will_run(self):
        hub = self.team_hub(ch.team_pin())
        hub.send_cards('s', 't', [ch.T1], mode='auto')
        self.assertEqual(self.card_row(ch.T1)['mode'], 'acceptEdits')
        self.assertTrue(self.all_over())
        self.assertEqual(self.card_row(ch.T1)['mode'], 'acceptEdits', 'і після старту')
        hub.config('s', 't', self.chat_id(ch.T1), 'mode', 'auto')
        self.assertEqual(self.card_row(ch.T1)['mode'], 'acceptEdits')


class Unapplied(Base):
    def done_card(self):
        hub = self.hub_with_pins('two_turns', log=True)
        hub.send_cards('s', 't', [A], mode='acceptEdits')
        self.assertTrue(self.all_over())
        return hub, self.card_chat_obj(A)

    def test_a_choice_held_while_another_call_starts_the_process_is_in_the_turn(self):
        hub, chat = self.done_card()
        hub._joined(chat.close('closed'))
        spawn, apply_held = chat._spawn, chat._apply_held
        go, late, spawning = threading.Event(), threading.Event(), threading.Event()
        self.addCleanup(go.set)
        self.addCleanup(late.set)

        def slow_spawn(*a):
            spawning.set()
            go.wait(10)
            return spawn(*a)

        def slow_apply(held):            # лише відкриття чужим викликом: хід картки тим часом уже бачить чат вільним
            if threading.current_thread().name.startswith('agent-open-'):
                late.wait(10)
            return apply_held(held)

        chat._spawn, chat._apply_held = slow_spawn, slow_apply
        hub.open_chat('s', 't', self.chat_id(A))
        self.assertTrue(spawning.wait(5))
        seen = len(self.runs())
        hub.send_cards('s', 't', [A], mode='plan')
        self.assertTrue(wait_for(lambda: self.card_row(A)['mode'] == 'plan'))
        go.set()
        self.assertEqual(self.next_run(seen)[0], 'plan')

    def test_a_turn_never_takes_a_process_started_with_another_choice(self):
        hub, chat = self.done_card()
        chat._restart_if_changed = lambda: None          # зупинка застарілого процесу ще не дійшла, а хід уже стартує
        hub.config('s', 't', self.chat_id(A), 'mode', 'plan')
        seen = len(self.runs())
        hub.say('s', 't', A, 'x', 'say-0000002')
        self.assertEqual(self.next_run(seen)[0], 'plan')


class Effort(Base):
    class Models:
        def close(self):
            pass

        def view(self, fresh=False):
            return {'state': 'ready', 'list': [{'value': 'haiku', 'id': 'claude-haiku', 'efforts': []},
                                               {'value': 'sonnet', 'id': 'claude-sonnet', 'efforts': ['low', 'high']}]}

    def test_an_effort_the_model_has_not_is_not_shown(self):
        hub = self.hub_with_pins('two_turns', log=True)
        hub.models = self.Models()
        hub.send_cards('s', 't', [A], model='haiku', effort='high')
        self.assertTrue(self.all_over())
        self.assertEqual(self.runs()[-1][1:], ('haiku', None))
        self.assertEqual(self.card_row(A)['effort'], None)
        self.assertEqual(hub.open_chat('s', 't', self.chat_id(A))['effort'], None)
        hub.config('s', 't', self.chat_id(A), 'model', 'sonnet')
        self.assertEqual(self.card_row(A)['effort'], 'high', 'модель, яка його має: вибране знову діє')

    def test_a_held_effort_the_model_has_not_is_not_shown(self):
        hub = self.hub_with_pins('long_perm')
        hub.models = self.Models()
        self.working(A)
        hub.config('s', 't', self.chat_id(A), 'model', 'haiku')
        hub.config('s', 't', self.chat_id(A), 'effort', 'high')
        row = self.card_row(A)
        self.assertEqual((row['effort'], row['held']), (None, {'model': 'haiku'}))

    def test_an_effort_the_model_has_stays(self):
        hub = self.hub_with_pins('two_turns')
        hub.models = self.Models()
        hub.send_cards('s', 't', [A], model='sonnet', effort='high')
        self.assertTrue(self.all_over())
        self.assertEqual(self.card_row(A)['effort'], 'high')


if __name__ == '__main__':
    unittest.main()
