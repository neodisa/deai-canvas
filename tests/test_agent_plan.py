"""Режим плану: прийнятий план (`ExitPlanMode` дозволено) не лишає розмову мертвою на наступному повідомленні.

У який режим `claude` переходить після дозволу, не задокументовано, тож наступне повідомлення запускає процес наново з явним режимом і `--resume`."""
import os
import sys
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
sys.path.insert(0, HERE)
import agent_hub  # noqa: E402
import agent_store  # noqa: E402
import scenarios  # noqa: E402
import test_agent_cards_hub as tc  # noqa: E402
import test_agent_hub as th  # noqa: E402
import test_agent_runner as tr  # noqa: E402

A = 'local:c-1'
TEXT = {'op': 'text', 'chunks': ['ok']}


def exit_plan(tid='toolu_p'):
    return {'op': 'tool', 'id': tid, 'name': 'ExitPlanMode', 'input': {'plan': 'p'}, 'permission': True, 'result': 'ok', 'only_mode': 'plan'}


def plan(*ops, after='default'):
    """Кожен процес грає `ops` щоразу з початку; `ExitPlanMode` — лише поки він у режимі плану."""
    return {'after_plan': after, 'turns': [list(ops) or [exit_plan(), TEXT]]}


def flag(argv, name):
    return argv[argv.index(name) + 1] if name in argv else None


class Base(tc.Base):
    def argvs(self):
        return [m['msg'] for m in self.log_lines() if m['kind'] == 'argv']

    def modes(self):
        return [flag(a, '--permission-mode') for a in self.argvs()]

    def planning(self, scenario=None, **kw):
        """Розмова дизайнера в режимі плану; хід чекає на відповідь про план. → (hub, id чату, хід)."""
        hub = self.make(scenario or plan(), log=True, **kw)
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'mode', 'plan')
        turn = hub.send('s', 't', 'plan it')
        self.asked(cid)
        return hub, cid, turn

    def asked(self, cid, n=None):
        chat = lambda: self.chat_of('s', 't', cid)
        self.assertTrue(th.wait_for(lambda: chat().pending()), 'no card')
        return chat().pending()[0]['request']

    def answer(self, cid, kind='allow_once'):
        request = self.asked(cid)
        self.hub.answer_permission('s', 't', cid, request, kind)

    def row(self, cid):
        return next(r for r in self.hub.chats('s', 't') if r['id'] == cid)

    def done(self, turn):
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.assertEqual(self.turn_state('s', 't', turn['id']), 'done')

    def next_message(self, want, text='go on'):
        """Наступне повідомлення проходить, а його процес запущено з `want` і `--resume` тієї самої сесії."""
        n = len(self.argvs())
        self.done(self.hub.send('s', 't', text))
        self.assertEqual(len(self.argvs()), n + 1, 'the process was not started again')
        argv = self.argvs()[-1]
        self.assertEqual((flag(argv, '--permission-mode'), flag(argv, '--resume')), (want, scenarios.SID))


class Accepted(Base):
    def test_whatever_mode_claude_says_next_the_second_message_goes_through(self):
        for after in ('default', 'acceptEdits', 'plan'):
            with self.subTest(after=after):
                hub, cid, turn = self.planning(plan(after=after))
                self.answer(cid)
                self.done(turn)
                self.next_message('acceptEdits')
                self.assertEqual(self.row(cid)['mode'], 'acceptEdits')
                self.assertEqual(hub.defaults.get()['mode'], 'plan', 'the defaults of new chats do not change')

    def test_the_window_and_the_index_learn_it_at_once(self):
        hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'wait'}))
        self.answer(cid)
        self.assertEqual(self.row(cid)['mode'], 'acceptEdits')
        ring = hub.ring('s', 't', cid)
        configs = lambda: [e for e in ring.since(0) if e['type'] == 'config']
        self.assertTrue(th.wait_for(lambda: configs() and configs()[-1]['held'] == {'mode': 'acceptEdits'}), configs())

    def test_allow_and_then_stop(self):
        hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'wait'}))
        self.answer(cid)
        self.assertTrue(th.wait_for(lambda: self.chat_of('s', 't', cid).state == 'running'))
        hub.cancel('s', 't', cid)
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
        self.next_message('acceptEdits')

    def test_allow_and_then_the_canvas_restarts(self):
        hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'wait'}))
        self.answer(cid)
        hub.shutdown()
        self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
        self.hub = agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                                 defaults=agent_store.Defaults(self.home), tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(self.hub.shutdown)
        self.assertEqual(self.row(cid)['mode'], 'acceptEdits')
        self.done(self.hub.send('s', 't', 'go on', chat_id=cid))
        self.assertEqual((self.modes()[-1], flag(self.argvs()[-1], '--resume')), ('acceptEdits', scenarios.SID))

    def test_allow_with_a_second_message_already_queued(self):
        hub, cid, turn = self.planning()
        second = hub.send('s', 't', 'and then this')
        self.assertNotEqual(second['id'], turn['id'])
        self.answer(cid)
        self.done(turn)
        self.done(second)
        self.assertEqual(self.modes(), ['plan', 'acceptEdits'])

    def test_a_refused_plan_changes_nothing(self):
        hub, cid, turn = self.planning()
        self.answer(cid, 'reject_once')
        self.done(turn)
        self.assertEqual(self.row(cid)['mode'], 'plan')
        second = hub.send('s', 't', 'again')
        self.answer(cid, 'reject_once')
        self.done(second)
        self.assertEqual(self.modes(), ['plan'], 'the same process still plans')

    def test_another_allowed_tool_leaves_the_plan_mode(self):
        hub, cid, turn = self.planning(plan(scenarios.write_tool(tid='toolu_w'), TEXT))
        self.answer(cid)
        self.done(turn)
        self.assertEqual(self.row(cid)['mode'], 'plan')

    def test_an_exit_from_a_plan_in_a_chat_that_was_not_planning_changes_no_mode(self):
        """`claude`, запущений не в режимі плану: піднімати права чату нема за чим."""
        ask = dict(exit_plan(), only_mode=None)
        hub = self.make(plan(ask, TEXT), log=True)
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'mode', 'manual')
        turn = hub.send('s', 't', 'go')
        self.answer(cid)
        self.done(turn)
        self.assertEqual(self.row(cid)['mode'], 'manual')

    def test_a_choice_made_while_the_answer_is_being_written_wins(self):
        hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'hold'}))
        chat = self.chat_of('s', 't', cid)
        inside, real = threading.Event(), chat.answer_permission

        def slow(request, kind):
            mode = real(request, kind)
            inside.set()
            time.sleep(0.3)                              # режим ще не записано в індекс
            return mode
        chat.answer_permission = slow
        answer = threading.Thread(target=self.answer, args=(cid,), daemon=True)
        answer.start()
        self.assertTrue(inside.wait(10))
        hub.config('s', 't', cid, 'mode', 'manual')
        answer.join(10)
        self.assertEqual(self.row(cid)['mode'], 'manual')
        open(self.log + '.release', 'w').close()
        self.done(turn)

    def test_refused_then_allowed_in_one_turn(self):
        hub, cid, turn = self.planning(plan(exit_plan('toolu_1'), exit_plan('toolu_2'), TEXT))
        self.answer(cid, 'reject_once')
        self.assertTrue(th.wait_for(lambda: self.chat_of('s', 't', cid).pending()))
        self.assertEqual(self.row(cid)['mode'], 'plan')
        self.answer(cid)
        self.done(turn)
        self.next_message('acceptEdits')

    def test_the_choice_made_after_the_accept_wins(self):
        for mode in ('plan', 'manual', 'auto'):
            with self.subTest(mode=mode):
                hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'hold'}))
                self.answer(cid)
                hub.config('s', 't', cid, 'mode', mode)
                open(self.log + '.release', 'w').close()
                self.done(turn)
                os.remove(self.log + '.release')
                self.assertEqual(self.row(cid)['mode'], mode)
                self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
                self.next_message(mode)

    def test_the_choice_made_after_the_turn_wins_too(self):
        hub, cid, turn = self.planning()
        self.answer(cid)
        self.done(turn)
        hub.config('s', 't', cid, 'mode', 'plan')
        self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
        self.next_message('plan')

    def test_a_mode_chosen_while_the_plan_was_being_made_stays(self):
        hub, cid, turn = self.planning()
        hub.config('s', 't', cid, 'mode', 'auto')
        self.answer(cid)
        self.done(turn)
        self.assertEqual(self.row(cid)['mode'], 'auto')
        self.next_message('auto')

    def test_plan_chosen_while_the_plan_was_being_made_is_not_a_choice_to_keep_planning(self):
        hub, cid, turn = self.planning()
        hub.config('s', 't', cid, 'mode', 'plan')
        self.answer(cid)
        self.done(turn)
        self.next_message('acceptEdits')

    def test_always_counts_again_for_the_rest_of_the_turn(self):
        write = scenarios.write_tool(tid='toolu_w')
        for kind, cards in (('allow_once', 1), ('reject_once', 2)):
            with self.subTest(kind=kind):
                hub = self.make(plan(exit_plan(), write, TEXT), log=True)
                cid = hub.new_chat('s', 't')['id']
                hub.index.update(cid, always=['Write'])            # до першого `Chat`: він читає рядок один раз
                hub.config('s', 't', cid, 'mode', 'plan')
                turn = hub.send('s', 't', 'go')
                self.answer(cid, kind)
                if cards == 2:
                    self.answer(cid, 'allow_once')
                self.done(turn)
                asks = [e for e in hub.ring('s', 't', cid).since(0) if e['type'] == 'permission']
                self.assertEqual(len(asks), cards)

    def test_the_new_process_plans_no_more_than_it_was_told(self):
        """Після перезапуску з `plan` «Завжди» знову не діє."""
        write = scenarios.write_tool(tid='toolu_w')
        hub = self.make(plan(exit_plan(), TEXT), log=True)
        cid = hub.new_chat('s', 't')['id']
        hub.index.update(cid, always=['Write'])
        hub.config('s', 't', cid, 'mode', 'plan')
        turn = hub.send('s', 't', 'go')
        self.answer(cid)
        self.done(turn)
        hub.config('s', 't', cid, 'mode', 'plan')
        self.runtime.sc = scenarios.write_scenario(self.home, plan(write, TEXT))
        second = hub.send('s', 't', 'again')
        self.answer(cid)                                 # без картки запису `answer` тут не дочекався б
        self.done(second)


class AfterACrash(Base):
    """Процес упав до кінця ходу: відкладений режим прийнятого плану ще лежить. Пізніший вибір дизайнера все одно перемагає."""

    def crashed(self):
        hub, cid, turn = self.planning(plan(exit_plan(), {'op': 'crash'}))
        self.answer(cid)
        self.assertTrue(self.finished('s', 't', turn['id']))
        chat = self.chat_of('s', 't', cid)
        self.assertEqual((chat.state, chat.held), ('error', {'mode': 'acceptEdits'}))
        self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
        return hub, cid

    def test_a_mode_chosen_after_the_crash_wins(self):
        for mode in ('manual', 'plan'):
            with self.subTest(mode=mode):
                hub, cid = self.crashed()
                hub.config('s', 't', cid, 'mode', mode)
                self.done(hub.send('s', 't', 'go on', chat_id=cid))
                self.assertEqual((self.modes()[-1], self.row(cid)['mode']), (mode, mode))
                self.assertNotIn('acceptEdits', self.modes())
                os.remove(self.log)

    def test_the_other_settings_too(self):
        """Один рядок на всі ключі: відкладене значення того самого ключа пізніший вибір прибирає."""
        h = tr.Harness(self, plan(TEXT))
        for key, old, new in (('model', 'opus', 'sonnet'), ('effort', 'high', 'low'), ('autoCompact', 'off', 'on'), ('mode', 'acceptEdits', 'manual')):
            with self.subTest(key=key):
                h.chat.held = {key: old, 'other': 'kept'}
                h.chat.set_config(key, new)
                self.assertEqual(h.chat.held, {'other': 'kept'})
                self.assertEqual(h.chat._flags_for()[key], new)


class Card(Base):
    def test_a_hand_over_that_names_a_mode_wins_after_a_crash(self):
        hub = self.hub_with_pins(plan(exit_plan(), {'op': 'crash'}), log=True)
        cid = hub.send_cards('s', 't', [A], mode='plan')['turns'][0]['chat']
        self.answer(cid)
        self.assertTrue(self.all_over())
        self.assertEqual(self.chat_of('s', 't', cid).held, {'mode': 'acceptEdits'})
        self.runtime.sc = scenarios.write_scenario(self.home, plan(TEXT))
        hub.send_cards('s', 't', [A], mode='manual')
        self.assertTrue(self.all_over())
        self.assertEqual((self.modes(), self.rows()[A]['mode']), (['plan', 'manual'], 'manual'))

    def test_the_conversation_of_a_card_does_the_same_and_a_named_mode_still_wins(self):
        hub = self.hub_with_pins(plan(), log=True)
        before = hub.defaults.get()
        out = hub.send_cards('s', 't', [A], mode='plan')
        cid = out['turns'][0]['chat']
        self.answer(cid)
        self.assertTrue(self.all_over())
        self.assertEqual((self.rows()[A]['mode'], hub.defaults.get()), ('acceptEdits', before))
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        self.assertEqual(self.modes(), ['plan', 'acceptEdits'])
        hub.send_cards('s', 't', [A], mode='plan')
        self.answer(cid)
        self.assertTrue(self.all_over())
        self.assertEqual(self.modes(), ['plan', 'acceptEdits', 'plan'])


class Locks(unittest.TestCase):
    """`answer_permission` відповідає мосту під замком чату. Порядок один: замок чату → замок реєстру; у зворотний бік ніхто не йде."""

    def asked(self):
        h = tr.Harness(self, plan(exit_plan(), {'op': 'wait'}))
        h.chat.set_config('mode', 'plan')
        h.open()
        h.go('one')
        return h, tr.card(h)['request']

    def finish(self, threads):
        for t in threads:
            t.join(10)
        self.assertEqual([t.name for t in threads if t.is_alive()], [], 'deadlock')

    def answer(self, h, request, out):
        def go():
            try:
                out.append(h.chat.answer_permission(request, 'allow_once'))
            except KeyError:
                out.append('gone')
        return threading.Thread(target=go, name='answer', daemon=True)

    def test_stop_and_exit_while_the_answer_is_inside_the_chat_lock(self):
        """Відповідь уже тримає замок чату й іде на замок реєстру; «Стоп», вихід процесу й відмова всім (вона бере реєстр) приходять у ту саму мить."""
        h, request = self.asked()
        stream = h.chat._stream
        inside, real = threading.Event(), h.chat._bridge.answer

        def slow(key, body):
            if body.get('behavior') == 'allow':
                inside.set()
                time.sleep(0.3)
            return real(key, body)
        h.chat._bridge.answer = slow
        out = []
        answer = self.answer(h, request, out)
        answer.start()
        self.assertTrue(inside.wait(10))
        info = {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0}
        others = [threading.Thread(target=h.chat.cancel, name='stop', daemon=True), threading.Thread(target=h.chat._on_exit, args=(stream, info), name='exit', daemon=True),
                  threading.Thread(target=h.chat._deny_all, args=('no',), name='deny', daemon=True)]
        for t in others:
            t.start()
        self.finish([answer] + others)
        self.assertEqual(len(out), 1)
        stream.stop()

    def test_many_answers_against_stop(self):
        for i in range(15):
            h, request = self.asked()
            out = []
            threads = [self.answer(h, request, out), threading.Thread(target=h.chat.cancel, name='stop', daemon=True)]
            for t in threads[::1 if i % 2 else -1]:
                t.start()
            self.finish(threads)
            self.assertIn(out[0], ('acceptEdits', 'gone'))
            h._close()
            self.assertEqual(h.chat._bridge.pending(), [])


class Race(unittest.TestCase):
    def test_a_turn_that_starts_the_moment_the_chat_is_free_gets_the_new_mode(self):
        h = tr.Harness(self, plan())
        h.chat.set_config('mode', 'plan')
        h.open()
        h.go('one')
        card = tr.card(h)
        real = h.chat._apply_held

        def late():
            time.sleep(0.8)                              # «вільний» уже видно, а відкладене ще не застосоване
            real()
        h.chat._apply_held = late
        h.chat.answer_permission(card['request'], 'allow_once')
        self.assertTrue(tr.wait_for(lambda: h.chat.state == 'idle'))
        h.chat.run_turn('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.flag('--permission-mode'), 'acceptEdits')


if __name__ == '__main__':
    unittest.main()
