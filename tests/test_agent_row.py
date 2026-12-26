"""Рядок розмови — єдине джерело того, з чим стартує хід: іменовані приклади й машина станів (випадкові послідовності з насінням, `claude` у тій самій
нитці, без сну й без процесів)."""
import collections
import contextlib
import json
import os
import random
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_cards_hub as ch  # noqa: E402
import test_agent_hub as th  # noqa: E402
from test_agent_modes_shown import Base as Shown  # noqa: E402
import agent_batch  # noqa: E402
import agent_bridge  # noqa: E402
import agent_hub  # noqa: E402
import agent_policy  # noqa: E402
import agent_routes  # noqa: E402
import agent_runner  # noqa: E402
import agent_store  # noqa: E402
import agent_stream  # noqa: E402
import scenarios  # noqa: E402

A, B = ch.A, ch.B
KEYS = ('mode', 'model', 'effort')


class Named(Shown):
    def configs(self, chat):
        """Події `config`, які чат шле з цієї миті."""
        seen = []
        real = chat.sink
        chat.sink = lambda kind, payload: (seen.append(payload) if kind == 'config' else None, real(kind, payload))[1]
        return seen

    def test_the_window_is_told_of_a_choice_and_when_it_stops_waiting(self):
        hub = self.hub_with_pins('perm_write', log=True)
        cid = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'one', cid)
        chat = self.chat_of('s', 't', cid)
        self.assertTrue(wait_for(lambda: chat.state == 'waiting'))
        seen = self.configs(chat)
        hub.config('s', 't', cid, 'mode', 'plan')
        self.assertEqual(seen[-1]['held'], {'mode': 'plan'})
        self.over_chat(cid)
        self.assertTrue(wait_for(lambda: seen[-1]['held'] == {}), seen)
        self.assertEqual(seen[-1]['pending'], {'mode': 'plan'})

    def test_a_choice_in_an_idle_chat_does_not_wait_for_anything(self):
        hub = self.hub_with_pins('two_turns')
        cid = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'one', cid)
        chat = self.chat_of('s', 't', cid)
        self.assertTrue(wait_for(lambda: hub.busy() == 0 and chat.state == 'idle'))
        self.assertIsNotNone(chat._stream, 'процес живий')
        seen = self.configs(chat)
        hub.config('s', 't', cid, 'mode', 'plan')
        self.assertEqual((seen[0]['held'], seen[0]['pending']), ({}, {'mode': 'plan'}))

    def over_chat(self, cid):
        self.allow(cid)
        self.assertTrue(wait_for(lambda: self.hub.busy() == 0))

    def test_a_hand_over_that_could_not_be_queued_leaves_the_row_as_it_was(self):
        hub = self.hub_with_pins()
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        was = self.card_row(A)['mode']
        with mock.patch.object(agent_batch.BatchStore, '_save', side_effect=OSError('disk')):
            with self.assertRaises((OSError, agent_hub.HubError)):
                hub.send_cards('s', 't', [A], mode='plan', model='opus')
        self.assertEqual((self.card_row(A)['mode'], self.card_row(A)['model']), (was, None))

    def dropped(self, how):
        """B уже йшла з `acceptEdits`; A працює; B віддано з `plan`, потім знято з черги."""
        hub = self.hub_with_pins('perm_write', log=True)
        hub.send_cards('s', 't', [B], mode='acceptEdits')
        self.over()
        hub.send_cards('s', 't', [A])
        self.assertTrue(wait_for(lambda: self.card_chat_obj(A).pending()))
        hub.send_cards('s', 't', [B], mode='plan')
        hub.cancel_card('s', 't', B) if how == 'cancel' else hub._halt_cards('limit', None)
        self.assertEqual(self.card_row(B)['mode'], 'plan')
        self.over()
        seen = len(self.runs())
        hub.send_cards('s', 't', [B])
        self.assertEqual((self.next_run(seen)[0], self.card_row(B)['mode']), ('plan', 'plan'))

    def test_a_card_taken_off_the_queue_runs_next_with_what_its_row_says(self):
        self.dropped('cancel')

    def test_a_card_stopped_by_the_limit_runs_next_with_what_its_row_says(self):
        self.dropped('limit')

    def test_a_choice_survives_the_canvas_restart_of_a_queued_card(self):
        hub = self.hub_with_pins('perm_write', log=True)
        self.working(A)
        hub.send_cards('s', 't', [B], mode='plan')
        hub.shutdown()
        again = agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=agent_store.Defaults(self.home),
                              tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.hub = again
        self.addCleanup(again.shutdown)
        seen = len(self.runs())
        again.send_cards('s', 't', [B])
        self.assertEqual(self.next_run(seen)[0], 'plan')

    def test_the_config_event_hides_the_effort_the_model_has_not(self):
        hub = self.hub_with_pins('two_turns')
        hub.models = Models()
        seen = []
        hub.send_cards('s', 't', [A], model='sonnet', effort='high')
        self.assertTrue(self.all_over())
        chat = self.card_chat_obj(A)
        chat.sink = (lambda real: lambda k, p: (seen.append(p) if k == 'config' else None, real(k, p))[1])(chat.sink)
        hub.send_cards('s', 't', [A], model='haiku')
        self.assertTrue(self.all_over())
        self.assertTrue(seen)
        for event in seen:
            model = event['held'].get('model') or event['pending'].get('model') or event['model']
            if model == 'haiku':
                self.assertEqual((event['effort'], event['held'].get('effort'), event['pending'].get('effort')), (None, None, None), event)

    def test_every_card_takes_the_choice_of_one_send_in_one_write(self):
        hub = self.hub_with_pins('long_perm')
        self.host.pins = [th.pin('p-%d' % i) for i in range(20)]
        keys = ['local:p-%d' % i for i in range(20)]
        hub.send_cards('s', 't', keys)
        writes = []
        real = hub.index._save
        for n, options in enumerate(({'mode': 'plan'}, {'mode': 'manual'})):
            hub.index._save = lambda rows: (writes.append(1) if threading.current_thread() is threading.main_thread() else None, real(rows))[1]
            hub.send_cards('s', 't', keys, **options)                 # усі вже в черзі чи в роботі
            hub.index._save = real
            self.assertEqual({r['mode'] for r in hub.index.cards('s', 't').values()}, {options['mode']})
            self.assertEqual(len(writes), n + 1)

    def test_a_new_hand_over_writes_the_queue_marks_and_the_choice_together(self):
        hub = self.hub_with_pins()
        self.host.pins = [th.pin('p-%d' % i) for i in range(20)]
        keys = ['local:p-%d' % i for i in range(20)]
        hub._card_entries('s', 't', keys)
        hub._pump = lambda: None
        writes = []
        real = hub.index._save
        hub.index._save = lambda rows: (writes.append(1) if threading.current_thread() is threading.main_thread() else None, real(rows))[1]
        hub.send_cards('s', 't', keys, mode='plan')
        self.assertEqual((len(writes), {r['mode'] for r in hub.index.cards('s', 't').values()}), (1, {'plan'}))


class Stricter(Shown):
    """Суворіший вибір не губиться за відповіддю «ок»."""

    def garbage(self):
        """`chats.json` не читається; → як повернути, як було."""
        path = self.hub.index.path
        with open(path, 'rb') as f:
            was = f.read()
        with open(path, 'wb') as f:
            f.write(b'{not json')

        def back():
            with open(path, 'rb') as f:
                self.assertEqual(f.read(), b'{not json', 'поверх непрочитаного не пишемо')
            with open(path, 'wb') as f:
                f.write(was)
        return back

    def test_an_approved_plan_does_not_overwrite_the_mode_chosen_at_the_same_moment(self):
        sc = {'after_plan': 'acceptEdits', 'turns': [[{'op': 'tool', 'id': 'toolu_p', 'name': 'ExitPlanMode', 'input': {'plan': 'p'}, 'permission': True,
                                                      'only_mode': 'plan', 'result': 'ok'}, scenarios.text('done')]]}
        hub = self.hub_with_pins(sc, log=True)
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'mode', 'plan')
        hub.send('s', 't', 'one', cid)
        chat = self.chat_of('s', 't', cid)
        self.assertTrue(wait_for(chat.pending))
        real, others = agent_store._read, []
        answering = threading.current_thread()

        def read(path, default):
            got = real(path, default)
            self.meanwhile(answering, others, lambda: hub.config('s', 't', cid, 'mode', 'manual'))
            return got

        with mock.patch.object(agent_store, '_read', read), mock.patch.object(agent_store.ChatIndex, '_rows', self.watched(answering, others, hub, cid), create=True):
            hub.answer_permission('s', 't', cid, chat.pending()[0]['request'], 'allow_once')
        self.assertEqual(len(others), 1)
        others[0].join(5)
        self.assertEqual(hub.index.get(cid)['mode'], 'manual')

    @staticmethod
    def meanwhile(answering, others, call):
        """Одного разу, посеред читання рядка відповіддю на запит, інша вкладка вибирає режим."""
        if threading.current_thread() is answering and not others:
            others.append(threading.Thread(target=call, daemon=True))
            others[0].start()
            others[0].join(0.5)

    def watched(self, answering, others, hub, cid):
        real = getattr(agent_store.ChatIndex, '_rows', None)

        def rows(index):
            got = real(index)
            self.meanwhile(answering, others, lambda: hub.config('s', 't', cid, 'mode', 'manual'))
            return got
        return rows

    def full(self):
        return mock.patch.object(agent_store.ChatIndex, '_save', side_effect=OSError(28, 'No space left on device'))

    def test_a_choice_that_cannot_be_saved_is_refused_and_the_words_are_not_added(self):
        for how in ('send', 'next', 'joined'):
            with self.subTest(how=how):
                hub = self.hub_with_pins('perm_write', log=True)
                hub.send_cards('s', 't', [A], mode='acceptEdits')
                self.assertTrue(wait_for(lambda: self.card_chat_obj(A).pending()))
                if how != 'next':
                    hub.send_cards('s', 't', [B], mode='acceptEdits')
                card = A if how == 'next' else B
                with self.full():
                    with self.assertRaises(agent_hub.HubError) as refused:
                        hub.send_cards('s', 't', [card], mode='plan', note='' if how == 'send' else 'w')
                self.assertEqual(refused.exception.code, 'cards-unwritable')
                row = hub.index.cards('s', 't')[card]
                self.assertEqual((row['mode'], row.get('typed')), ('acceptEdits', None))
                hub.shutdown()

    def test_a_new_hand_over_that_cannot_be_saved_is_refused_the_same_way(self):
        hub = self.hub_with_pins()
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        with self.full():
            with self.assertRaises(agent_hub.HubError) as refused:
                hub.send_cards('s', 't', [A], mode='plan')
        self.assertEqual(refused.exception.code, 'cards-unwritable')
        self.assertEqual([t for t in self.turns() if t['state'] in ('queued', 'running')], [])

    def test_a_turn_whose_row_cannot_be_read_does_not_start(self):
        hub = self.hub_with_pins('perm_write', log=True)
        hub.send_cards('s', 't', [B], mode='plan')
        self.over()
        hub.send_cards('s', 't', [A])
        self.assertTrue(wait_for(lambda: self.card_chat_obj(A).pending()))
        hub.send_cards('s', 't', [B])
        ask = self.card_chat_obj(A).pending()[0]['request']
        cid, seen = self.chat_id(A), len(self.runs())
        chat = self.card_chat_obj(B)
        alive = chat.pid()
        self.assertIsNotNone(alive)
        entry, said = hub._entries[self.chat_id(B)], []
        put = entry.put
        entry.put = lambda event: (said.append(event['type']), put(event))[1]
        back = self.garbage()
        hub.answer_permission('s', 't', cid, ask, 'allow_once')
        self.assertTrue(wait_for(lambda: hub.busy() == 0 and all(t['state'] not in ('queued', 'running') for t in self.turns())))
        self.assertEqual(len(self.runs()), seen, 'жодного повідомлення: режим невідомий')
        self.assertEqual(self.turns()[-1]['state'], 'failed')
        self.assertNotIn('user', said, 'відмова до запуску: у розмові нічого не «відправлено»')
        self.assertEqual((chat.state, chat.pid()), ('idle', alive), 'відмова до запуску: живий процес не чіпали')
        back()
        self.assertEqual(self.card_row(B)['mode'], 'plan')
        hub.send_cards('s', 't', [B])
        self.assertTrue(wait_for(lambda: len(self.runs()) > seen))
        self.assertEqual(self.card_chat_obj(B)._used['mode'], 'plan')      # процес B живий з першого ходу: нового рядка запуску може не бути

    def test_a_row_that_stops_being_readable_after_the_first_look_is_not_guessed(self):
        hub = self.hub_with_pins('two_turns', log=True)
        real, back = hub._open, []

        def open_then_lose(e):                       # хід уже перевірив рядок, а процес ще не запущено
            back.append(self.garbage())
            return real(e)

        hub._open = open_then_lose
        cid = hub.new_chat('s', 't')['id']
        hub.send('s', 't', '/compact', cid)          # хід-команда до відправки нічого в рядок не пише: спинити його може лише читання
        self.assertTrue(wait_for(lambda: back and hub.busy() == 0))
        self.assertEqual(self.runs(), [], 'жодного повідомлення')
        back[0]()

    def test_nothing_says_ok_over_a_file_that_cannot_be_read(self):
        hub = self.hub_with_pins('long_perm')
        cid = hub.new_chat('s', 't')['id']
        hub._chat_of(hub._entry('s', 't', cid))
        self.working(A)
        back = self.garbage()
        with self.assertRaises((OSError, agent_hub.HubError)):
            hub.config('s', 't', cid, 'mode', 'plan')
        for card, note in ((A, 'w'), (B, '')):
            with self.assertRaises(agent_hub.HubError):
                hub.send_cards('s', 't', [card], mode='plan', note=note)
        for write in (lambda: hub.index.update(cid, mode='plan'), lambda: hub.index.add_typed(cid, 'w'), lambda: hub.index.swap(cid, 'mode', 'plan', 'manual')):
            with self.assertRaises(agent_store.Unreadable):
                write()
        back()

    def test_a_note_that_cannot_be_written_does_not_keep_the_other_cards_queued(self):
        hub = self.hub_with_pins('perm_write')
        self.host.pins = [th.pin('c-1'), th.pin('c-2'), th.pin('c-3')]
        self.working(A)
        hub.send_cards('s', 't', [B, 'local:c-3'])
        with self.full():
            hub._halt_cards('limit', None)
        self.assertEqual((hub._queue, [t['state'] for t in self.turns() if t['card'] != A]), ([], []), 'знята картка ходу в черзі не має')

    def test_the_batch_store_opens_after_a_restart_though_the_summary_cannot_be_written(self):
        hub = self.hub_with_pins('perm_write')
        self.working(A)
        task_dir = self.host.task_dir('s', 't')
        again = agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=agent_store.Defaults(self.home),
                              tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(again.shutdown)
        with self.full():
            self.assertIsNotNone(again.store(task_dir))
        hub.shutdown()

    def test_a_choice_made_while_the_process_is_being_spawned_is_shown_as_waiting(self):
        hub = self.hub_with_pins('perm_write', log=True)
        cid = hub.new_chat('s', 't')['id']
        real, seen = agent_stream.build_flags, []

        def flags(**kw):                     # прапори вже зібрані, потоку ще нема
            out = real(**kw)
            if not seen:
                hub.config('s', 't', cid, 'mode', 'plan')
                seen.append(next(r for r in hub.chats('s', 't') if r['id'] == cid)['held'])
            return out

        with mock.patch.object(agent_stream, 'build_flags', flags):
            hub.send('s', 't', 'one', cid)
            self.assertTrue(wait_for(lambda: seen))
        self.assertEqual(seen, [{'mode': 'plan'}])
        self.allow(cid)
        self.assertTrue(wait_for(lambda: hub.busy() == 0))


class Effort(Shown):
    """Скопійований типовий рівень міркування йде лише разом зі скопійованою типовою моделлю."""

    def defaults_of_sonnet(self):
        hub = self.hub_with_pins('two_turns', log=True)
        hub.defaults.set_option('claude', 'model', 'sonnet')
        hub.defaults.set_option('claude', 'effort', 'high')
        return hub

    def ran(self):
        self.assertTrue(wait_for(lambda: self.hub.busy() == 0 and self.runs()))
        return self.runs()[-1][1:]

    def test_a_new_card_sent_with_a_model_and_no_effort_has_none(self):
        hub = self.defaults_of_sonnet()
        hub.send_cards('s', 't', [A], model='opus')
        self.assertEqual(self.ran(), ('opus', None))
        self.assertIsNone(self.card_row(A)['effort'])

    def test_a_new_card_sent_without_a_model_takes_the_default_pair(self):
        hub = self.defaults_of_sonnet()
        hub.send_cards('s', 't', [A])
        self.assertEqual(self.ran(), ('sonnet', 'high'))

    def test_a_named_effort_goes_with_the_named_model(self):
        hub = self.defaults_of_sonnet()
        hub.send_cards('s', 't', [A], model='opus', effort='low')
        self.assertEqual(self.ran(), ('opus', 'low'))

    def test_a_model_chosen_in_the_menu_takes_only_the_level_it_has_not(self):
        hub = self.hub_with_pins('two_turns')
        hub.models = Models()                                  # `haiku` рівнів не має
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'sonnet')
        hub.config('s', 't', cid, 'effort', 'high')
        seen = []
        for model in ('opus', 'haiku', 'opus'):
            hub.config('s', 't', cid, 'model', model)
            seen.append(hub.index.get(cid)['effort'])
        self.assertEqual(seen, ['high', None, None])           # забраний рівень сам не вертається

    def test_the_same_model_chosen_again_keeps_the_effort(self):
        hub = self.defaults_of_sonnet()
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'sonnet')
        hub.send('s', 't', 'one', cid)
        self.assertEqual(self.ran(), ('sonnet', 'high'))

    def test_the_defaults_never_pair_an_effort_with_a_model_it_was_not_chosen_for(self):
        hub = self.defaults_of_sonnet()
        other = hub.new_chat('s', 't')['id']
        hub.config('s', 't', hub.new_chat('s', 't')['id'], 'model', 'opus')
        self.assertEqual((hub.new_chat_options()['model'], hub.new_chat_options()['effort']), ('opus', None))
        hub.config('s', 't', other, 'effort', 'low')                  # ця розмова — ще на sonnet
        self.assertEqual((hub.new_chat_options()['model'], hub.new_chat_options()['effort']), ('opus', None))


class ServerHoldsTheRule(Shown):
    """Нічого не стає вільнішим без слова дизайнера: ні віддачею з переліку, ні половиною записаного, ні новим чатом поверх непрочитаного."""

    def mode(self, card):
        return self.hub.index.cards('s', 't')[card]['mode']

    def card_with(self, mode, scenario='two_turns'):
        hub = self.hub_with_pins(scenario, log=True)
        hub.send_cards('s', 't', [A], mode=mode)
        self.assertTrue(self.all_over())
        return hub

    def writes(self):
        """Скільки разів записано `chats.json` цією ниткою."""
        seen, real = [], agent_store.ChatIndex._save

        def save(index, rows):
            if threading.current_thread() is threading.main_thread():
                seen.append(1)
            return real(index, rows)
        return seen, mock.patch.object(agent_store.ChatIndex, '_save', save)

    def failing_after(self, n):
        """`chats.json` пишеться `n` разів, далі — ні."""
        left, real = [n], agent_store.ChatIndex._save

        def save(index, rows):
            if left[0] <= 0:
                raise OSError(28, 'full')
            left[0] -= 1
            return real(index, rows)
        return mock.patch.object(agent_store.ChatIndex, '_save', save)

    def test_a_new_chat_is_refused_over_an_unreadable_file_and_nothing_is_overwritten(self):
        hub = self.card_with('plan')
        with open(hub.index.path, 'wb') as f:
            f.write(b'{not json')
        for call in (lambda: hub.new_chat('s', 't'), lambda: hub.send('s', 't', 'hi')):
            with self.assertRaises(agent_hub.HubError) as refused:
                call()
            self.assertEqual(refused.exception.code, 'cards-unreadable')
            with open(hub.index.path, 'rb') as f:
                self.assertEqual(f.read(), b'{not json')
        os.remove(hub.index.path)
        self.assertTrue(hub.new_chat('s', 't')['id'])                  # файла нема — порожньо, це гаразд

    def test_a_list_send_never_loosens_a_card(self):
        for own, footer, per, want in (('plan', 'acceptEdits', {}, 'plan'), ('manual', 'auto', {A: 'auto'}, 'manual'), ('acceptEdits', 'manual', {A: 'auto'}, 'manual'),
                                       ('auto', 'acceptEdits', {A: 'plan'}, 'plan'), ('plan', '', {}, 'plan')):
            with self.subTest(own=own, footer=footer, per=per):
                hub = self.card_with(own)
                hub.send_cards('s', 't', [A], mode=footer, modes=per)
                self.assertTrue(self.all_over())
                self.assertEqual(self.mode(A), want)
                hub.shutdown()

    def test_the_opened_card_decides_by_its_own_button(self):
        hub = self.card_with('plan')
        hub.send_cards('s', 't', [A], mode='acceptEdits')
        self.assertTrue(self.all_over())
        self.assertEqual(self.mode(A), 'acceptEdits')

    def test_a_card_with_no_conversation_takes_the_footer_of_a_list_send(self):
        hub = self.hub_with_pins('two_turns')
        hub.send_cards('s', 't', [A, B], mode='auto', modes={B: 'manual'})
        self.assertTrue(self.all_over())
        self.assertEqual((self.mode(A), self.mode(B)), ('auto', 'manual'))

    def test_the_card_row_is_read_under_the_lock_that_writes_it(self):
        hub = self.card_with('acceptEdits')
        real, done = hub._starts_now, []

        def chosen_meanwhile(key):                          # картки вже зібрані, рядок ще не записаний
            if not done:
                done.append(1)
                other = threading.Thread(target=hub.config, args=('s', 't', self.chat_id(A), 'mode', 'plan'), daemon=True)
                other.start()
                other.join(2)
            return real(key)

        hub._starts_now = chosen_meanwhile
        hub.send_cards('s', 't', [A], mode='acceptEdits', modes={})
        self.assertTrue(self.all_over())
        self.assertEqual(self.mode(A), 'plan')

    def test_modes_that_are_not_modes_are_refused(self):
        hub = self.hub_with_pins()
        for bad in ({A: []}, {A: {}}, {A: None}, {A: 3}, [], 'plan'):
            with self.subTest(bad=bad):
                with self.assertRaises(agent_hub.HubError) as refused:
                    hub.send_cards('s', 't', [A], modes=bad)
                self.assertEqual(refused.exception.code, 'bad-config')

    def test_the_choice_and_the_words_are_one_write(self):
        hub = self.hub_with_pins('perm_write')
        self.working(A)
        hub._card_entries('s', 't', [B])
        hub._pump = lambda: None
        for card in (B, A):                                  # нова черга зі словами; слова картці в роботі
            seen, patch = self.writes()
            with patch:
                hub.send_cards('s', 't', [card], mode='plan', note='w')
            row = hub.index.cards('s', 't')[card]
            self.assertEqual((len(seen), row['mode'], row['typed']), (1, 'plan', ['w']), card)

    def test_a_queue_that_cannot_be_saved_leaves_no_freer_row_even_when_nothing_can_be_undone(self):
        for asked in ('acceptEdits', 'auto'):
            with self.subTest(asked=asked):
                hub = self.card_with('plan')
                with self.failing_after(1), mock.patch.object(agent_batch.BatchStore, '_save', side_effect=OSError('disk')):
                    with self.assertRaises((OSError, agent_hub.HubError)):
                        hub.send_cards('s', 't', [A], mode=asked, note='w')
                self.assertEqual(self.mode(A), 'plan')
                hub.shutdown()

    def test_a_looser_choice_that_cannot_be_saved_queues_nothing(self):
        hub = self.card_with('plan')
        with self.failing_after(1):
            with self.assertRaises(agent_hub.HubError) as refused:
                hub.send_cards('s', 't', [A], mode='manual')
        self.assertEqual(refused.exception.code, 'cards-unwritable')
        self.assertEqual((self.mode(A), hub._queue, [t for t in self.turns() if t['state'] in ('queued', 'running')]), ('plan', [], []))

    def test_a_stricter_mode_chosen_between_the_two_writes_wins(self):
        hub = self.card_with('manual')
        real, done = agent_batch.BatchStore._save, []

        def save(store, doc):
            real(store, doc)
            if not done and any(t['state'] == 'queued' for t in doc['turns']):
                done.append(1)
                other = threading.Thread(target=hub.config, args=('s', 't', self.chat_id(A), 'mode', 'plan'), daemon=True)
                other.start()
                other.join(2)

        with mock.patch.object(agent_batch.BatchStore, '_save', save):
            hub.send_cards('s', 't', [A], mode='acceptEdits')
        self.assertTrue(self.all_over())
        self.assertEqual(self.mode(A), 'plan')

    def test_when_neither_the_choice_nor_the_queue_can_be_written_the_turn_runs_the_stricter_mode(self):
        hub = self.card_with('plan')
        real, left = agent_batch.BatchStore._save, [1]

        def once(store, doc):
            if not left[0]:
                raise OSError('disk')
            left[0] -= 1
            return real(store, doc)

        with self.failing_after(1), mock.patch.object(agent_batch.BatchStore, '_save', once):
            hub._pump = lambda: None
            turns = hub.send_cards('s', 't', [A], mode='auto')['turns']
        self.assertEqual((len(turns), [q['turn'] for q in hub._queue], self.mode(A)), (1, [turns[0]['id']], 'plan'))

    def test_undoing_a_hand_over_keeps_the_mode_chosen_meanwhile(self):
        hub = self.card_with('auto')

        def chosen_then_fails(store, doc):
            hub.index.update(self.chat_id(A), mode='plan')
            raise OSError('disk')

        with mock.patch.object(agent_batch.BatchStore, '_save', chosen_then_fails), self.assertRaises(OSError):
            hub.send_cards('s', 't', [A], mode='manual')
        self.assertEqual(self.mode(A), 'plan')

    def test_the_deferred_mode_is_not_written_over_a_later_choice(self):
        hub = self.card_with('manual')
        real = hub.index.loosen

        def chosen_first(later):
            hub.index.update(self.chat_id(A), mode='plan')
            return real(later)

        with mock.patch.object(hub.index, 'loosen', chosen_first):
            hub.send_cards('s', 't', [A], mode='auto')
        self.assertTrue(self.all_over())
        self.assertEqual(self.mode(A), 'plan')

    def test_config_over_a_file_that_cannot_be_written_answers_with_a_code(self):
        hub = self.hub_with_pins()
        hub.models = Models()
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'sonnet')
        hub.config('s', 't', cid, 'effort', 'high')
        for key, value in (('mode', 'plan'), ('model', 'haiku'), ('effort', 'low'), ('always', [])):
            with self.subTest(key=key):
                with mock.patch.object(agent_store.ChatIndex, '_save', side_effect=OSError(28, 'full')):
                    with self.assertRaises(agent_hub.HubError) as refused:
                        hub.config('s', 't', cid, key, value)
                self.assertEqual(refused.exception.code, 'cards-unwritable')


class SayFromTheList(Shown):
    """Слова з рядка переліку (`modes` названо, хоч `{}`) мають те саме правило, що й віддача з переліку."""

    mode, card_with = ServerHoldsTheRule.mode, ServerHoldsTheRule.card_with

    def say(self, **how):
        self.said = getattr(self, 'said', 0) + 1
        return self.hub.say('s', 't', A, 'w%d' % self.said, 'say-%07d' % self.said, **how)

    def test_words_from_a_list_row_never_loosen_the_card(self):
        for own, footer, per, want in (('plan', 'acceptEdits', {}, 'plan'), ('manual', 'auto', {A: 'auto'}, 'manual'), ('auto', 'acceptEdits', {A: 'plan'}, 'plan')):
            with self.subTest(own=own, footer=footer, per=per):
                hub = self.card_with(own)
                self.say(mode=footer, modes=per)
                self.assertTrue(self.all_over())
                self.assertEqual(self.mode(A), want)
                hub.shutdown()

    def test_words_from_the_opened_card_decide_by_its_button(self):
        self.card_with('plan')
        self.say(mode='acceptEdits')
        self.assertTrue(self.all_over())
        self.assertEqual(self.mode(A), 'acceptEdits')

    def test_words_joined_to_a_queued_card_keep_the_stricter_mode(self):
        hub = self.card_with('plan')
        hub._pump = lambda: None
        hub.send_cards('s', 't', [A])
        out = self.say(mode='auto', modes={})
        self.assertEqual((out['kept'], self.mode(A)), ({A: 'joined'}, 'plan'))

    def test_words_kept_for_a_working_card_keep_the_stricter_mode(self):
        hub = self.hub_with_pins('perm_write')
        self.working(A)
        hub.config('s', 't', self.chat_id(A), 'mode', 'plan')
        out = self.say(mode='auto', modes={})
        self.assertEqual((out['kept'], self.mode(A)), ({A: 'next'}, 'plan'))

    def test_modes_that_are_not_modes_refuse_the_words_before_anything_is_written(self):
        hub = self.hub_with_pins()
        before = json.dumps(hub.host.read_pins_checked('s', 't'))
        for bad in ({A: []}, {A: {}}, {B: 'plan'}, {A: 'bypassPermissions'}, [], 'plan'):
            with self.subTest(bad=bad):
                with self.assertRaises(agent_hub.HubError) as refused:
                    self.say(modes=bad)
                self.assertEqual(refused.exception.code, 'bad-config')
        self.assertEqual((json.dumps(hub.host.read_pins_checked('s', 't')), hub.index.cards('s', 't')), (before, {}))
        hub.set_way('s', 'outside')                        # тут слова стають реплікою нитки: відмова мусить бути до запису
        with self.assertRaises(agent_hub.HubError):
            self.say(modes={A: []})
        self.assertEqual(json.dumps(hub.host.read_pins_checked('s', 't')), before)

    def test_the_route_passes_modes_through(self):
        seen = {}

        class Hub:
            def say(self, *a, **k):
                seen.update(k)
                return {}

        for body, want in (({'modes': {}}, {}), ({}, None)):
            agent_routes._post(Hub(), None, 's', 't', 'cards/say', dict(body, card=A, text='x', id='say-0000001'))
            self.assertEqual(seen['modes'], want)


class DefaultsThatCannotBeWritten(Shown):
    def test_the_chats_own_choice_counts_and_the_answer_is_ok(self):
        hub = self.hub_with_pins()
        hub.models = Models()
        cid = hub.new_chat('s', 't')['id']
        for key, value in (('mode', 'plan'), ('model', 'sonnet'), ('effort', 'high'), ('model', 'haiku')):
            with self.subTest(key=key, value=value):
                with mock.patch.object(agent_store.Defaults, '_put', side_effect=OSError(28, 'full')):
                    self.assertFalse(hub.config('s', 't', cid, key, value))
                self.assertEqual(hub.index.get(cid)[key], value)


class Models:
    """`haiku` рівнів не має."""

    def close(self):
        pass

    def view(self, fresh=False):
        return {'state': 'ready', 'list': [{'value': 'haiku', 'id': 'claude-haiku', 'efforts': []},
                                           {'value': 'sonnet', 'id': 'claude-sonnet', 'efforts': ['low', 'high']},
                                           {'value': 'opus', 'id': 'claude-opus', 'efforts': ['low', 'high']}]}


from test_agent_hub import wait_for  # noqa: E402


# ---------- машина станів ----------

class Jobs:
    """Замість `threading` у хабі й runner: потік — це робота в черзі, яку виконує цей самий потік. `join` виконує її одразу."""

    def __init__(self):
        self.queue = collections.deque()
        shim = self

        class Thread:
            def __init__(self, target=None, args=(), name='', daemon=None):
                self.name, self._target, self._args, self.done, self._real = name, target, args, False, None
                if name == 'agent-maint':                       # чекає на подію вимкнення годинами: лише справжній
                    self._real = threading.Thread(target=target, args=args, name=name, daemon=True)

            def start(self):
                if self._real:
                    self._real.start()
                elif self.name != 'agent-snap':                  # знімки чекають кінця ходу: тут їх нікому робити
                    shim.queue.append(self)

            def run(self):
                if not self.done:
                    self.done = True
                    self._target(*self._args)

            def join(self, timeout=None):
                if self._real:
                    self._real.join(timeout)
                elif self in shim.queue:
                    shim.queue.remove(self)
                    self.run()

            def is_alive(self):
                return self._real.is_alive() if self._real else not self.done

        self.threading = mock.Mock(wraps=threading)
        self.threading.Thread = Thread

    def drain(self):
        for _ in range(10000):
            if not self.queue:
                return
            self.queue.popleft().run()
        raise AssertionError('jobs never end')


class Claude:
    """Замість `agent_stream.Stream`: відповідає `init` на кожне повідомлення; хід кінчає лише тест."""

    def __init__(self, world, argv, env, cwd, log, on_line, on_exit, **kw):
        self.world, self.argv, self.on_line, self.on_exit = world, argv, on_line, on_exit
        self.chat_id = kw['name'][len('agent-'):]
        flag = lambda n: argv[argv.index(n) + 1] if n in argv else None
        self.started = {'mode': flag('--permission-mode'), 'model': flag('--model'), 'effort': flag('--effort')}
        self.pid, self.stopping, self.resumed, self.named, self.up, self.saw_init = 1, False, False, False, False, False
        self.proc = mock.Mock()

    def start(self):
        self.up = True

    def alive(self):
        return self.up

    def send(self, line):
        self.world.sent(self)
        self.saw_init = True
        self.on_line({'type': 'system', 'subtype': 'init', 'session_id': 's-' + self.chat_id, 'permissionMode': agent_runner.MODE_INIT[self.started['mode']][0],
                      'model': 'claude-%s' % (self.started['model'] or 'sonnet')})

    def result(self, **extra):
        self.on_line(dict({'type': 'result', 'subtype': 'success', 'is_error': False, 'result': 'ok', 'session_id': 's-' + self.chat_id}, **extra))

    def exit(self, code):
        if self.up:
            self.up = False
            self.on_exit({'code': code, 'saw_init': self.saw_init, 'stopping': self.stopping})

    def interrupt(self):
        self.result(terminal_reason='aborted_streaming')
        self.exit(0)

    def stop(self):
        self.stopping = True
        self.exit(0)


class World:
    """Один хаб, дві картки й один чат задачі, та модель того, що дизайнер вибрав востаннє (`chose`: id розмови → режим, модель, зусилля)."""

    def __init__(self, tc, seed):
        self.tc, self.rng, self.jobs, self.trace = tc, random.Random(seed), Jobs(), []
        self.home = tempfile.mkdtemp(prefix='row-')
        self.host, self.runtime = th.Host(self.home), th.Runtime('turn_text', self.home)
        self.host.pins = [th.pin('c-1'), th.pin('c-2')]
        self.host.edit_pins = lambda s, t, change: change(self.host.pins)
        self.host.read_pins_checked = lambda s, t: self.host.pins
        self.chose, self.streams, self.said, self.starts = {}, {}, 0, 0
        self.fault, self.broken, self.hit = None, [], collections.Counter()
        self.patches = [mock.patch.object(agent_hub, 'threading', self.jobs.threading), mock.patch.object(agent_runner, 'threading', self.jobs.threading),
                        mock.patch.object(agent_stream, 'Stream', self.make_stream), mock.patch.object(agent_bridge.Waiting, 'wait', lambda w, timeout=None: w.body),
                        mock.patch.object(os, 'fsync', lambda fd: None)]
        for p in self.patches:
            p.start()
        self.open_hub()
        self.cid = self.hub.new_chat('s', 't')['id']
        self.chose[self.cid] = self.pick(self.hub.new_chat_options())
        self.jobs.drain()

    def open_hub(self):
        self.hub = agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=agent_store.Defaults(self.home),
                                 tick_s=3600, canvas_port=lambda: 1, grace_s=0.0, interrupt_wait_s=0.0)
        self.hub.models = Models()
        self.hub._sink = lambda e, kind, payload: self.jobs.queue.append(self.jobs.threading.Thread(target=self.sink, args=(self.hub, e, kind, payload)))

    def sink(self, hub, e, kind, payload):
        if not e.stopped:
            with contextlib.suppress(Exception):            # як робочий потік чату (`Hub._work`)
                hub._sink_now(e, kind, payload)
        elif kind == 'turn_end':
            hub._release_dropped(e)

    def close(self):
        try:
            self.hub.shutdown()
            self.jobs.drain()
        finally:
            for p in reversed(self.patches):
                p.stop()
            shutil.rmtree(self.home, True)

    def make_stream(self, *a, **kw):
        stream = Claude(self, *a, **kw)
        self.streams[stream.chat_id] = stream
        return stream

    @staticmethod
    def pick(row):
        return {k: row.get(k) for k in KEYS}

    def runs_as(self, chosen):
        """З чим `claude` мусить стартувати за цим вибором."""
        out = agent_runner.effective(chosen, False, self.hub.level)
        return {'mode': out['mode'], 'model': None if out['model'] == 'default' else out['model'], 'effort': out['effort']}

    def sent(self, stream):
        self.starts += 1                       # виняток тут проковтнув би runner: порушення перевіряє `check`
        if self.fault == 'read':
            self.broken.append('a message was sent while the row could not be read')
            return
        if stream.started != self.runs_as(self.chose[stream.chat_id]):
            self.broken.append('started %s != last choice %s' % (stream.started, self.chose[stream.chat_id]))
        if stream.started != self.runs_as(self.pick(self.hub.index.get(stream.chat_id))):
            self.broken.append('started %s != row' % stream.started)

    # --- кроки ---

    def convs(self):
        return {None: self.cid, **{k: r['id'] for k, r in self.hub.index.cards('s', 't').items()}}

    def options(self, chance=0.6):
        if self.rng.random() > chance:
            return {}
        out = {'mode': self.rng.choice(['manual', 'acceptEdits', 'plan', 'plan', 'auto'])}
        if self.rng.random() < 0.4:
            out['model'] = self.rng.choice(['sonnet', 'opus', 'haiku'])
        if self.rng.random() < 0.3:
            out['effort'] = self.rng.choice(['low', 'high'])
        return out

    @contextlib.contextmanager
    def faulted(self):
        """Крок під збоєм: `write` — `chats.json` не пишеться; `read` — не читається (і поверх нього ніхто не пише)."""
        if self.fault == 'write':
            with mock.patch.object(agent_store.ChatIndex, '_save', side_effect=OSError(28, 'full')):
                yield
        elif self.fault == 'read':
            path = self.hub.index.path
            with open(path, 'rb') as f:
                was = f.read()
            with open(path, 'wb') as f:
                f.write(b'{not json')
            yield
            with open(path, 'rb') as f:
                self.tc.assertEqual(f.read(), b'{not json', 'written over an unreadable file: %s' % self.trace)
            with open(path, 'wb') as f:
                f.write(was)
        else:
            yield

    def asked(self, call, cards, options, modes=None):
        """Віддача з вибором. Відповідь «ок» — вибір тепер у кожної названої картки (і тієї, що вже в черзі чи в роботі); відмова — ні в кого."""
        new = self.pick(self.hub.new_chat_options())
        had = set(self.chose)
        try:
            call()
        except agent_hub.HubError as ex:
            self.hit['refused ' + ex.code] += 1
            return
        self.tc.assertNotEqual(self.fault, 'read', 'ok over an unreadable row: %s' % self.trace)
        for card, cid in self.convs().items():
            if card:
                self.chose.setdefault(cid, dict(new))
                if card in cards:
                    was = self.chose[cid]['mode']
                    self.chose[cid].update(options)
                    if modes is not None:                        # віддача з переліку: суворіший із названого й того, що в картки є
                        named = [m for m in (options.get('mode'), modes.get(card)) if m]
                        mine = [was] if cid in had else []
                        self.chose[cid]['mode'] = min(named + mine, key=STRICT.index) if named else was
                        if cid in had:
                            self.tc.assertLessEqual(STRICT.index(self.pick(self.hub.index.get(cid))['mode']), STRICT.index(was), 'a list send made a row freer: %s' % self.trace)
                    if 'model' in options and 'effort' not in options:      # названа модель без рівня — рівень типовий для неї
                        self.chose[cid]['effort'] = None

    def step(self):
        convs = self.convs()
        self.fault = self.rng.choice([None] * 8 + ['write', 'read'])
        with self.faulted():
            self.act(convs)
            self.jobs.drain()
        self.fault = None

    def act(self, convs):
        rng, hub = self.rng, self.hub
        kinds = ['choose'] * 4 + ['card'] * 5 + ['list'] * 4 + ['all', 'say', 'say', 'chat', 'chat', 'take', 'stop', 'crash', 'limit', 'restart'] + ['end'] * 5
        planning = [c for c, s in self.streams.items() if s.up and s.started['mode'] == 'plan' and self.state(c) == 'running']
        kind = rng.choice(kinds + ['plan'] * (12 if planning else 0))
        card = rng.choice([A, B])
        self.trace.append('%s%s' % (kind, ' [%s fails]' % self.fault if self.fault else ''))
        if self.fault:
            self.hit[self.fault] += 1
        if kind == 'choose':
            cid = rng.choice(list(convs.values()))
            key = rng.choice(['mode', 'mode', 'model', 'effort'])
            value = rng.choice({'mode': ['manual', 'acceptEdits', 'plan'], 'model': ['sonnet', 'opus', 'haiku'], 'effort': ['low', 'high']}[key])
            self.trace[-1] += ' %s %s=%s' % (cid[-4:], key, value)
            stored = self.chose[cid]['effort']
            dropped = key == 'model' and stored and not hub.level(value, stored)
            before = dict(self.chose[cid])
            self.chose[cid][key] = value                        # до виклику: простий процес зупиняється всередині нього
            if dropped:
                self.chose[cid]['effort'] = None
            try:
                hub.config('s', 't', cid, key, value)
            except (agent_hub.HubError, OSError):
                self.tc.assertTrue(self.fault, 'refused without a fault: %s' % self.trace)
                self.chose[cid] = before
        elif kind in ('card', 'all'):
            cards, options = [card] if kind == 'card' else [A, B], self.options()
            self.trace[-1] += ' %s %s' % (cards, options)
            self.asked(lambda: hub.send_cards('s', 't', cards, **options), cards, options)
        elif kind == 'list':
            cards, options = rng.choice([[A], [B], [A, B]]), self.options()
            modes = {k: rng.choice(STRICT) for k in cards if rng.random() < 0.4}
            self.trace[-1] += ' %s %s %s' % (cards, options, modes)
            self.asked(lambda: hub.send_cards('s', 't', cards, modes=modes, **options), cards, options, modes)
        elif kind == 'say':
            options, self.said = self.options(), self.said + 1
            modes = None if rng.random() < 0.5 else {card: rng.choice(STRICT)} if rng.random() < 0.4 else {}
            self.trace[-1] += ' %s %s %s' % (card, options, modes)
            self.asked(lambda: hub.say('s', 't', card, 'w%d' % self.said, 'say-%07d' % self.said, modes=modes, **options), [card], options, modes)
        elif kind == 'chat':
            with contextlib.suppress(agent_hub.HubError):
                hub.send('s', 't', 'hi', self.cid)
        elif kind == 'take':
            self.trace[-1] += ' %s' % card
            hub.cancel_card('s', 't', card) if rng.random() < 0.7 else hub.cancel_queue('s', 't')
        elif kind == 'stop':
            hub.cancel_card('s', 't') if rng.random() < 0.5 else hub.cancel('s', 't')
        elif kind == 'crash':
            up = [s for s in self.streams.values() if s.up]
            if up:
                rng.choice(up).exit(1)
        elif kind == 'limit':
            hub._halt_cards('limit', None)
        elif kind == 'restart':
            hub.shutdown()
            self.jobs.drain()
            self.streams.clear()
            self.open_hub()
        elif kind == 'end':
            busy = [s for c, s in self.streams.items() if s.up and self.state(c) in ('running', 'waiting')]
            if busy:
                rng.choice(busy).result()
        elif kind == 'plan' and planning:
            self.plan(planning[0])

    def plan(self, cid):
        chat = self.hub._entries[cid].chat
        if not chat.pending():
            chat.bridge_ask(chat._secret._value, {'tool_name': 'ExitPlanMode', 'input': {'plan': 'p'}, 'tool_use_id': 'toolu_%d' % self.rng.randrange(10 ** 9)})
            self.jobs.drain()
        kind = self.rng.choice(['allow_once', 'reject_once'])
        self.trace[-1] += ' %s %s' % (cid[-4:], kind)
        if kind == 'allow_once' and self.chose[cid]['mode'] == 'plan' and not self.fault:
            self.chose[cid]['mode'] = agent_policy.DEFAULT_MODE
        self.hub.answer_permission('s', 't', cid, chat.pending()[0]['request'], kind)

    def state(self, cid):
        e = self.hub._entries.get(cid)
        return e.chat.state if e and e.chat else 'closed'

    def check(self):
        self.tc.assertEqual(self.broken, [], str(self.trace))
        rows = {r['id']: r for r in self.hub.index.list('s', 't')}
        rows.update({r['id']: r for r in self.hub.index.cards('s', 't').values()})
        for cid, chosen in self.chose.items():
            self.tc.assertEqual(self.pick(rows[cid]), chosen, 'row != last choice (%s): %s' % (cid[-4:], self.trace))
            stream = self.streams.get(cid)
            if stream and stream.up and self.state(cid) in ('running', 'waiting'):
                shown = self.hub._chat_row('s', 't', rows[cid], set())
                want = self.runs_as(chosen)
                for key in KEYS:
                    if want[key] != stream.started[key] and want[key] is not None:
                        self.tc.assertEqual(shown['held'].get(key), agent_runner.effective(chosen, False, self.hub.level)[key], 'held does not name %s: %s' % (key, self.trace))


STRICT = ('plan', 'manual', 'acceptEdits', 'auto')     # суворіший — раніше; своя копія: тест не бере порядок у коду, який перевіряє
SEEDS = range(int(os.environ.get('ROW_SEEDS_FROM', '0')), int(os.environ.get('ROW_SEEDS_TO', '2000')))
STEPS = 14


class StateMachine(unittest.TestCase):
    def test_random_sequences_never_start_with_anything_but_the_row(self):
        starts, hit = 0, collections.Counter()
        for seed in SEEDS:
            world = World(self, seed)
            try:
                for _ in range(STEPS):
                    world.step()
                    world.check()
                starts += world.starts
                hit.update(world.hit)
            except BaseException:
                print('\nFAILED seed %d (rerun: ROW_SEEDS_FROM=%d ROW_SEEDS_TO=%d)\n  %s' % (seed, seed, seed + 1, '\n  '.join(world.trace)), file=sys.stderr)
                raise
            finally:
                world.close()
        if len(SEEDS) > 100:
            self.assertGreater(starts, len(SEEDS), 'послідовності мусять справді запускати ходи')
            self.assertTrue(hit['write'] and hit['read'], 'збої мусять траплятись')
            print('\n%d sequences of %d steps, %d turns started, %s' % (len(SEEDS), STEPS, starts, dict(hit)), file=sys.stderr)


class PerCard(Shown):
    """«Віддати з переліку»: один запит, а режим у кожної картки свій (суворіший із двох рахує вікно)."""

    def test_one_send_gives_each_card_its_own_mode_and_the_list_says_it(self):
        hub = self.hub_with_pins('two_turns')
        hub.send_cards('s', 't', [A, B], mode='acceptEdits', modes={B: 'plan'})
        self.assertTrue(self.all_over())
        self.assertEqual((self.card_row(A)['mode'], self.card_row(B)['mode']), ('acceptEdits', 'plan'))
        view = {c['card']: c.get('mode') for c in hub.cards_view('s', 't')['cards']}
        self.assertEqual((view[A], view[B]), ('acceptEdits', 'plan'))
        for bad in ({B: 'bypassPermissions'}, {'local:zz': 'plan'}, ['plan'], {B: ''}):
            with self.assertRaises(agent_hub.HubError):
                hub.send_cards('s', 't', [A, B], modes=bad)


if __name__ == '__main__':
    unittest.main()
