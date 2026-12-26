"""Модель, що відповіла (хід, рядок чату, картка), і перелік моделей на двох маршрутах із перевіркою вибору (план «cards, group 3», кроки 3–4)."""
import functools
import os
import sys
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
sys.path.insert(0, HERE)
import agent_models  # noqa: E402
import agent_routes  # noqa: E402
import agent_store  # noqa: E402
import scenarios  # noqa: E402
import test_agent_cards_hub as tc  # noqa: E402
import test_agent_hub as th  # noqa: E402
import test_agent_runner as tr  # noqa: E402

A, B = 'local:c-1', 'local:c-2'
OPUS, SONNET = 'claude-opus-5-6', 'claude-sonnet-5-5'
WHO = {'id': OPUS, 'name': 'Opus 5.6'}


def answer(model, parent=None):
    return {'op': 'answer', 'model': model, 'parent': parent}


class Base(tc.Base):
    def ends(self, cid):
        return [e for e in self.hub.ring('s', 't', cid).since(0) if e['type'] == 'turn' and e['phase'] == 'end']

    def say(self, text='go', cid=None):
        turn = self.hub.send('s', 't', text, chat_id=cid)
        self.assertTrue(self.finished('s', 't', turn['id']))
        return self.hub.store(self.host.task_dir('s', 't')).get(turn['id'])

    def chat_row(self):
        return self.hub.chats('s', 't')[0]

    def card(self, key=A):
        return next(c for c in self.hub.cards_view('s', 't')['cards'] if c['card'] == key)


class Answered(Base):
    def test_the_turn_its_end_and_the_chat_row_name_who_answered(self):
        self.make({'turns': [[{'op': 'text', 'chunks': ['hi']}]], 'answer_model': OPUS})
        turn = self.say()
        cid = self.chat_row()['id']
        self.assertEqual(turn['model'], OPUS)
        self.assertEqual(self.ends(cid)[-1]['model'], WHO)
        self.assertEqual(self.chat_row()['answered'], WHO)
        self.assertIsNone(self.chat_row()['model'], 'what the designer chose is another field')

    def test_the_last_main_answer_wins_and_side_rows_do_not_count(self):
        self.make({'turns': [[answer(SONNET), answer(OPUS), answer('claude-haiku-4-5', 'toolu_x'), answer('<synthetic>'), answer('not a model'), answer(5)]]})
        self.assertEqual(self.say()['model'], OPUS)

    def test_a_turn_nobody_answered_names_nobody_and_the_row_keeps_the_last(self):
        self.make({'turns': [[answer(OPUS)], []]})
        self.say('one')
        cid = self.chat_row()['id']
        turn = self.say('two')
        self.assertNotIn('model', turn)
        self.assertIsNone(self.ends(cid)[-1]['model'])
        self.assertEqual(self.chat_row()['answered'], WHO)

    def test_a_chat_never_answered(self):
        hub = self.make('turn_text')
        hub.new_chat('s', 't')
        self.assertIsNone(self.chat_row()['answered'])

    def test_a_card_says_who_is_answering_and_then_who_answered(self):
        self.hub_with_pins({'turns': [[answer(SONNET), {'op': 'hold'}], [{'op': 'hold'}], [answer(OPUS)]]}, log=True)
        out = self.hub.send_cards('s', 't', [A])
        self.assertTrue(th.wait_for(lambda: self.card()['model'] == {'id': SONNET, 'name': 'Sonnet 5.5'}), self.card())
        self.assertEqual(self.card()['state'], 'working')
        working = self.hub.cards_view('s', 't')['rev']
        open(self.log + '.release', 'w').close()
        self.assertTrue(self.all_over())
        self.assertEqual(self.card()['model']['id'], SONNET)
        self.assertNotEqual(self.hub.cards_view('s', 't')['rev'], working)
        self.assertEqual(self.rows()[A]['last']['model'], SONNET)
        self.assertEqual(agent_store.ChatIndex(self.home).cards('s', 't')[A]['last']['model'], SONNET)
        os.remove(self.log + '.release')
        self.hub.send_cards('s', 't', [A])                       # другий хід ще нічого не відповів
        self.assertTrue(th.wait_for(lambda: self.card()['state'] == 'working'))
        self.assertIsNone(self.card()['model'], 'while it works the card says only who is answering now')
        open(self.log + '.release', 'w').close()
        self.assertTrue(self.all_over())
        self.assertIsNone(self.card()['model'])
        self.assertNotIn('model', self.rows()[A]['last'])
        self.assertTrue(out['turns'])

    def test_a_turn_that_is_only_starting_names_nobody_from_the_turn_before(self):
        self.hub_with_pins({'turns': [[answer(SONNET)], [{'op': 'hold'}]]}, log=True)
        self.hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        real, held = self.hub._spawn, []                      # старт ходу тримаємо: саме між чергою й стартом картка вже «в роботі»
        self.hub._spawn = lambda fn, args, name: held.append((fn, args, name)) if name == 'agent-start' else real(fn, args, name)
        self.hub.send_cards('s', 't', [A])
        self.assertEqual((len(held), self.card()['state']), (1, 'working'))
        self.assertIsNone(self.card()['model'])
        self.hub._spawn = real
        real(*held[0])
        open(self.log + '.release', 'w').close()
        self.assertTrue(self.all_over())

    def test_a_queued_card_shows_who_answered_it_last(self):
        self.hub_with_pins({'turns': [[answer(OPUS)], [{'op': 'hold'}]]}, log=True)
        self.hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        self.hub.send_cards('s', 't', [B, A])                    # B тримає задачу, A чекає
        self.assertTrue(th.wait_for(lambda: self.card(B)['state'] == 'working'))
        self.assertEqual((self.card(A)['state'], self.card(A)['model']), ('queued', WHO))
        self.hub.cancel_card('s', 't')

    def test_the_model_is_of_the_turn_the_card_shows(self):
        """Картка показує хід чату чи зовнішнього агента — модель минулого ходу картки до нього не стосується."""
        hub = self.hub_with_pins({'turns': [[answer(OPUS)]]}, log=True)
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        self.assertEqual((self.card()['via'], self.card()['model']), ('card', WHO))
        self.runtime.sc = scenarios.write_scenario(self.home, {'turns': [[answer(SONNET)]]})
        cid = hub.new_chat('s', 't')['id']
        self.store().add(['c-1'])
        self.say('change it', cid)
        self.assertEqual((self.card()['via'], self.card()['model']), ('chat', {'id': SONNET, 'name': 'Sonnet 5.5'}))
        self.runtime.sc = scenarios.write_scenario(self.home, {'turns': [[]]})
        cid = hub.new_chat('s', 't')['id']
        self.store().add(['c-1'])
        self.say('once more', cid)                             # хід чату, в якому ніхто не відповів
        self.assertEqual((self.card()['via'], self.card()['model']), ('chat', None))

    def test_a_card_handed_or_taken_outside_names_no_model(self):
        hub = self.hub_with_pins({'turns': [[answer(OPUS)]]}, log=True)
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        self.host.ways['s'] = 'outside'
        hub.send_cards('s', 't', [A])
        self.assertEqual((self.card()['state'], self.card()['model']), ('handed', None))
        self.store().take(['c-1'], tc.holder('one'), self.host.pins)
        self.assertEqual((self.card()['state'], self.card()['model']), ('working', None))
        self.host.pins[0]['replies'] = [{'text': 'q?', 'agent': True}]
        self.assertEqual((self.card()['state'], self.card()['model']), ('waiting', None))

    def test_the_index_keeps_only_a_sound_name(self):
        self.make({'turns': [[answer(OPUS)]]})
        self.say()
        cid = self.chat_row()['id']
        last = {'turn': 't', 'result': 'back', 'reason': None, 'words': '', 'at': 1}
        for value, ok in ((OPUS, True), ('a b', False), ('--x', False), (5, False), (None, False)):
            self.assertEqual(agent_store._last_ok(dict(last, model=value)), ok, value)
            row = dict(agent_store.ChatIndex(self.home).get(cid), answered=value)        # рядок із диска не довіряється
            self.assertEqual('answered' in agent_store.ChatIndex._norm(row), ok, value)
        self.hub.index.update(cid, answered='a b')                                       # хибне не записується
        self.assertEqual(self.chat_row()['answered'], WHO)
        self.assertTrue(agent_store._last_ok(last))
        self.assertFalse(agent_store._last_ok(dict(last, extra=1)))
        self.assertFalse(agent_store._last_ok({k: v for k, v in last.items() if k != 'at'}))


class Listed(Base):
    """Хаб із переліком моделей (`models_of`)."""

    def listed(self, scenario=None, ready=True, **kw):
        sc = dict({'turns': [[{'op': 'text', 'chunks': ['ok']}]]}, **(scenario or {}))
        self.hub_with_pins(sc, log=True, models_of=functools.partial(agent_models.Models, check_s=0, timeout=30), **kw)
        ask = self.runtime.snapshot
        self.runtime.snapshot = lambda fresh=False: ask()                 # у справжнього `Runtime` є `fresh`, у цієї заглушки — ні
        if ready:
            self.settle()
        return self.hub

    def settle(self, fresh=False):
        self.hub.models_view(fresh)
        self.assertTrue(self.hub.models.wait(30))
        out = self.hub.models_view()
        self.assertTrue(self.hub.models.wait(30))
        return out

    def probes(self):
        return sum(1 for m in self.log_lines() if m['kind'] == 'control')

    def use(self, **sc):
        self.runtime.sc = scenarios.write_scenario(self.home, dict({'turns': [[]]}, **sc))

    def rev(self):
        self.hub.cards_view('s', 't')                            # перший погляд лише починає читати команду: `rev` беремо, коли воно лягло
        self.assertTrue(th.wait_for(lambda: not self.hub.team.busy('s', 't')))
        return self.hub.cards_view('s', 't')['rev']

    def get(self, path, **kw):
        status, body = agent_routes.get(self.hub, self.runtime, 's', 't', path, **kw)
        self.assertEqual(status, 200)
        return body


class Routes(Listed):
    def test_both_routes_carry_the_list(self):
        self.listed()
        for path in ('chats', 'cards'):
            got = self.get(path)['models']
            self.assertEqual((got['state'], [m['value'] for m in got['list']]), ('ready', ['default', 'opus[1m]']), path)

    def test_without_a_list_of_models_the_routes_say_so(self):
        self.make('turn_text')
        for path in ('chats', 'cards'):
            self.assertEqual(self.get(path)['models'], {'state': 'unavailable', 'list': []}, path)

    def test_the_list_enters_rev_and_a_probe_alone_does_not(self):
        self.listed()
        ready = self.rev()
        self.assertTrue(self.hub.models.wait(30))                # читання запустило перевірку: прохання «ще раз» посеред неї чекало б наступного читання
        self.use(probe='silent')
        self.hub.models_view(fresh=True)                         # проба йде й мовчить
        self.assertTrue(th.wait_for(lambda: self.probes() == 2))
        self.assertEqual((self.rev(), self.hub.models_view()['state']), (ready, 'ready'))
        self.hub.models.close()
        self.listed_again(models=[{'value': 'new'}])
        self.assertNotEqual(self.rev(), ready)

    def listed_again(self, **sc):
        self.use(**sc)
        self.hub.models = agent_models.Models(self.home, self.runtime, check_s=0, timeout=30)
        self.addCleanup(self.hub.models.close)
        self.settle(fresh=True)

    def test_a_retry_that_fails_again_does_not_change_rev(self):
        self.listed(ready=False)
        self.use(probe='error')
        self.assertEqual(self.settle()['state'], 'unavailable')
        failed = self.rev()
        self.assertEqual(self.settle(fresh=True)['state'], 'unavailable')
        self.assertEqual((self.probes(), self.rev()), (2, failed))

    def test_the_recheck_button_asks_claude_again(self):
        self.listed()
        self.get('runtime', fresh=True)
        self.assertTrue(self.hub.models.wait(30))
        self.assertEqual(self.probes(), 2)
        self.get('runtime')
        self.assertTrue(self.hub.models.wait(30))
        self.assertEqual(self.probes(), 2)

    def test_not_probed_while_the_canvas_updates(self):
        hub = self.listed(ready=False)
        hub._updating = True
        self.assertEqual(self.settle()['state'], 'pending')
        self.assertEqual(self.probes(), 0)
        hub._updating = False
        self.assertEqual(self.settle()['state'], 'ready')

    def test_shutdown_kills_a_live_probe(self):
        hub = self.listed({'probe': 'ignore_term'}, ready=False)
        hub.models_view()
        self.assertTrue(th.wait_for(lambda: self.probes() == 1))
        hub.shutdown()
        self.assertTrue(th.wait_for(lambda: not [t for t in threading.enumerate() if t.name == 'agent-models' and t.is_alive()]))
        hub.models_view(fresh=True)
        self.assertTrue(hub.models.wait(10))
        self.assertEqual(self.probes(), 1)


def entry(value, *levels):
    return {'value': value, 'resolvedModel': 'claude-' + value + '-5', 'displayName': value, 'description': '',
            **({'supportsEffort': True, 'supportedEffortLevels': list(levels)} if levels else {})}


LEVELS = [entry('sonnet', 'low', 'high'), entry('haiku', 'low'), entry('opus')]
WITH_DEFAULT = [entry('default', 'low'), entry('sonnet', 'low', 'high')]


class Level(Listed):
    """Рівень міркування, якого вибрана модель не має."""

    def argv(self):
        return [m['msg'] for m in self.log_lines() if m['kind'] == 'argv'][-1]

    def test_choosing_a_model_without_the_level_takes_it_back_to_the_default(self):
        hub = self.listed({'models': LEVELS})
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'sonnet')
        hub.config('s', 't', cid, 'effort', 'high')
        hub.config('s', 't', cid, 'model', 'opus')                 # рівнів модель не називає — не знаємо, лишаємо
        self.assertEqual(self.chat_row()['effort'], 'high')
        hub.config('s', 't', cid, 'model', 'haiku')
        self.assertEqual((self.chat_row()['model'], self.chat_row()['effort']), ('haiku', None))
        self.say(cid=cid)
        self.assertNotIn('--effort', self.argv())

    def test_no_model_chosen_takes_the_levels_of_the_default_entry(self):
        hub = self.listed({'models': WITH_DEFAULT})
        self.assertEqual((hub.level('', 'high'), hub.level(None, 'low'), hub.level('sonnet', 'high')), (None, 'low', 'high'))

    def test_a_kept_list_counts_as_known_in_any_state_and_an_empty_one_does_not(self):
        hub = self.listed({'models': LEVELS})
        kept = [{'value': 'haiku', 'id': None, 'efforts': ['low']}]
        for state in ('ready', 'pending', 'unavailable'):                # вікно ховає рівні за тим самим переліком, не дивлячись на стан
            hub.models_view = lambda fresh=False, state=state: {'state': state, 'list': kept}
            self.assertIsNone(hub.level('haiku', 'max'), state)
            hub.models_view = lambda fresh=False, state=state: {'state': state, 'list': []}
            self.assertEqual(hub.level('haiku', 'max'), 'max', state)

    def test_a_level_taken_back_is_gone_from_the_live_chat_too(self):
        hub = self.listed({'models': LEVELS})
        cid = hub.new_chat('s', 't')['id']
        for config, value in (('model', 'sonnet'), ('effort', 'high'), ('model', 'haiku'), ('model', 'sonnet')):
            hub.config('s', 't', cid, config, value)
        self.say(cid=cid)
        self.assertNotIn('--effort', self.argv())

    def test_dropping_the_level_forgets_what_waits_to_be_applied(self):
        hub = self.listed({'models': LEVELS})
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'sonnet')
        chat = hub._chat_of(hub._entry('s', 't', cid))
        chat._want['effort'] = chat.held['effort'] = chat.spec.effort = 'high'
        chat.drop_effort()
        self.assertEqual((chat.spec.effort, 'effort' in chat._want, 'effort' in chat.held), (None, False, False))

    def test_a_level_the_model_lacks_is_not_passed_on_and_a_known_one_is(self):
        hub = self.listed({'models': LEVELS})
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'model', 'haiku')
        hub.config('s', 't', cid, 'effort', 'high')               # вікно такого не пропонує, та маршрут — не вікно
        self.say(cid=cid)
        self.assertNotIn('--effort', self.argv())
        other = hub.new_chat('s', 't')['id']
        hub.config('s', 't', other, 'model', 'sonnet')
        hub.config('s', 't', other, 'effort', 'high')
        self.say(cid=other)
        argv = self.argv()
        self.assertEqual(argv[argv.index('--effort') + 1], 'high')

    def test_without_a_list_the_level_goes_as_chosen(self):
        hub = self.listed({'models': LEVELS}, ready=False)
        self.assertEqual(hub.level('haiku', 'high'), 'high')


class Choice(Listed):
    def config(self, cid, value):
        self.hub.config('s', 't', cid, 'model', value)

    def test_a_ready_list_refuses_what_is_not_in_it(self):
        hub = self.listed()
        cid = hub.new_chat('s', 't')['id']
        before = (self.chat_row()['model'], hub.defaults.get())
        for value in ('gpt-9', 'claude-opus-9'):
            self.refused(lambda v=value: self.config(cid, v), 'bad-config')
        self.assertEqual((self.chat_row()['model'], hub.defaults.get()), before)
        for value in ('opus[1m]', 'claude-sonnet-5-5', 'default', 'opus', 'fable', 'sonnet', 'haiku'):
            self.config(cid, value)
            self.assertEqual(self.chat_row()['model'], value)

    def test_what_is_already_stored_there_stays_allowed(self):
        hub = self.listed()
        cid = hub.new_chat('s', 't')['id']
        hub.index.update(cid, model='claude-old-1')
        self.config(cid, 'claude-old-1')
        self.assertEqual(self.chat_row()['model'], 'claude-old-1')

    def test_with_no_list_today_rule(self):
        hub = self.listed({'probe': 'error'})
        cid = hub.new_chat('s', 't')['id']
        self.config(cid, 'gpt-9')
        self.assertEqual(self.chat_row()['model'], 'gpt-9')
        self.refused(lambda: self.config(cid, 'a b'), 'bad-config')
        self.refused(lambda: self.config(cid, 5), 'bad-config')

    def test_a_value_of_another_type_is_refused_as_before(self):
        hub = self.listed()
        cid = hub.new_chat('s', 't')['id']
        self.refused(lambda: self.config(cid, ['opus']), 'bad-config')

    def test_the_mode_is_not_measured_by_the_list(self):
        hub = self.listed()
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'mode', 'plan')

    def test_cards_handed_over_with_a_model(self):
        hub = self.listed()
        self.refused(lambda: hub.send_cards('s', 't', [A, B], model='gpt-9'), 'bad-config')
        self.assertEqual(self.turns(), [])
        hub.send_cards('s', 't', [A], model='opus[1m]')
        self.assertTrue(self.all_over())
        self.assertEqual(self.rows()[A]['model'], 'opus[1m]')
        hub.index.update(self.rows()[A]['id'], model='claude-old-1')
        self.refused(lambda: hub.send_cards('s', 't', [A, B], model='claude-old-1'), 'bad-config')   # у другої картки його нема
        hub.send_cards('s', 't', [A], model='claude-old-1')
        self.assertTrue(self.all_over())

    def test_a_card_with_no_conversation_has_the_model_new_chats_take(self):
        hub = self.listed()
        hub.defaults.set_option('claude', 'model', 'claude-old-1')
        hub.send_cards('s', 't', [A], model='claude-old-1')
        self.assertTrue(self.all_over())

    def test_cards_for_an_outside_agent_carry_no_model(self):
        hub = self.listed()
        self.host.ways['s'] = 'outside'
        self.assertEqual(hub.send_cards('s', 't', [A], model='gpt-9')['turns'], [])


class Flags(unittest.TestCase):
    def run_with(self, value, **sc):
        h = tr.Harness(self, dict({'turns': [[{'op': 'text', 'chunks': ['ok']}]]}, **sc))
        h.open()
        h.chat.set_config('model', value)
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        return h

    def test_default_is_no_model_flag_and_is_remembered(self):
        h = self.run_with('default', init={'model': 'claude-opus-5-6'})     # `claude` називає справжню модель, не «default»
        self.assertIsNone(h.flag('--model'))
        self.assertEqual(h.spec.model, 'default')

    def test_a_value_with_a_window_is_confirmed_by_the_model_of_its_family(self):
        h = self.run_with('opus[1m]', init={'model': 'claude-opus-5-6[1m]'})
        self.assertEqual((h.flag('--model'), h.spec.model), ('opus[1m]', 'opus[1m]'))


if __name__ == '__main__':
    unittest.main()
