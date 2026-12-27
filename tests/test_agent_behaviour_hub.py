"""«Прапори хуків» і живі процеси `claude` у вузлі агента (A5, спека A3a): що йде в `--settings`, коли вибір читається, мапа ЖИВИХ процесів для впізнавання
власного агента (будується щоразу), коди помилок вузла. Фальшивий `claude`, жодного справжнього."""
import os
import signal
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import agent_hub  # noqa: E402
import agent_routes  # noqa: E402
import own_agent  # noqa: E402
import test_agent_hub as base  # noqa: E402  (модуль, не клас: його тести тут не збираються вдруге)
import scenarios  # noqa: E402

SID = base.SID
OFF = '{"disableAllHooks":true}'


class Fail(ValueError):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


class Hooks(base.Base):
    def argvs(self):
        return [scenarios.without_standing_rule(m['msg']) for m in self.log_lines() if m['kind'] == 'argv']

    @staticmethod
    def settings(argv):
        return argv[argv.index('--settings') + 1] if '--settings' in argv else None

    def one_turn(self, hub):
        t = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t['id']))

    def test_a_host_without_the_setting_keeps_the_hooks_off(self):
        hub = self.make()
        self.one_turn(hub)
        self.assertEqual(self.settings(self.argvs()[0]), OFF)

    def test_all_hooks_in_the_space_sends_no_settings_flag_at_all(self):
        hub = self.make()
        asked = []
        self.host.hooks_off = lambda space: asked.append(space) or False
        self.one_turn(hub)
        (argv,) = self.argvs()
        self.assertNotIn('--settings', argv)
        self.assertNotIn('disableAllHooks', ' '.join(argv))
        self.assertTrue(asked)
        self.assertEqual(set(asked), {'s'}, 'питають лише про цей простір')

    def test_off_in_the_space_sends_disable_all_hooks(self):
        hub = self.make()
        self.host.hooks_off = lambda space: True
        self.one_turn(hub)
        self.assertEqual(self.settings(self.argvs()[0]), OFF)

    def test_a_setting_that_cannot_be_read_keeps_the_hooks_off(self):
        hub = self.make()

        asked = []

        def boom(space):
            asked.append(space)
            raise RuntimeError('x')
        self.host.hooks_off = boom
        self.one_turn(hub)
        self.assertTrue(asked, 'збійна функція справді була спробувана (інакше тест нічого не доводить)')
        self.assertEqual(set(asked), {'s'}, 'питають лише про цей простір')
        self.assertEqual(self.settings(self.argvs()[0]), OFF)

    def test_only_false_turns_the_hooks_on(self):
        hub = self.make()
        for v in (None, 0, '', 'all', [], 1, {}):
            self.host.hooks_off = lambda space, _v=v: _v
            self.assertIs(hub.hooks_off('s'), True, repr(v))
        self.host.hooks_off = lambda space: False
        self.assertIs(hub.hooks_off('s'), False)

    def test_an_open_chat_takes_the_change_at_its_next_process_start_with_resume(self):
        hub = self.make('turn_text')
        self.host.hooks_off = lambda space: True
        self.one_turn(hub)
        cid = hub.current_chat('s', 't')
        hub.close_chat('s', 't', cid)
        self.host.hooks_off = lambda space: False                  # дизайнер перемкнув «Усі», поки процес закрито
        hub.open_chat('s', 't', cid)
        self.assertTrue(base.wait_for(lambda: len(self.argvs()) == 2))
        first, second = self.argvs()
        self.assertEqual(self.settings(first), OFF)
        self.assertNotIn('--settings', second)
        self.assertEqual(second[second.index('--resume') + 1], SID)

    def test_an_idle_chat_takes_the_change_at_its_next_message_in_both_directions(self):
        hub = self.make('turn_text')
        self.host.hooks_off = lambda space: False
        self.one_turn(hub)
        chat = self.chat_of('s', 't')
        pid = chat.pid()
        self.assertTrue(pid)
        self.host.hooks_off = lambda space: True                   # дизайнер обрав «Вимкнені», а процес чату живий і простоює
        self.one_turn(hub)
        self.assertTrue(base.wait_for(lambda: chat.pid() != pid), 'старий процес зупинено')
        first, second = self.argvs()
        self.assertNotIn('--settings', first)
        self.assertEqual(self.settings(second), OFF)
        self.assertEqual(second[second.index('--resume') + 1], SID)
        evs = hub.ring('s', 't', hub.current_chat('s', 't')).since(0)
        self.assertEqual([e for e in evs if e['type'] == 'error'], [], 'зупинка заради нових прапорів не помилка')
        self.host.hooks_off = lambda space: False
        self.one_turn(hub)
        self.assertEqual(len(self.argvs()), 3)
        self.assertNotIn('--settings', self.argvs()[2])

    def test_a_running_turn_is_never_restarted_for_the_change(self):
        hub = self.make('long')
        self.host.hooks_off = lambda space: True
        t = hub.send('s', 't', 'go')
        self.assertTrue(base.wait_for(lambda: self.turn_state('s', 't', t['id']) == 'running'))
        chat = self.chat_of('s', 't')
        self.assertTrue(base.wait_for(lambda: chat.pid()))
        pid = chat.pid()
        self.host.hooks_off = lambda space: False
        self.assertEqual(chat.pid(), pid)
        self.assertTrue(base.wait_for(lambda: len(self.argvs()) == 1), 'процес записав свої прапори: старт не повторювався')     # лог фальшивого `claude` з'являється трохи пізніше за pid
        self.assertEqual(len(self.argvs()), 1)
        self.assertEqual(self.turn_state('s', 't', t['id']), 'running')
        hub.cancel('s', 't')


class Own(base.Base):
    def go(self, hub, task='t'):
        t = hub.send('s', task, 'go')
        self.assertTrue(base.wait_for(lambda: self.turn_state('s', task, t['id']) == 'running'))
        self.assertTrue(base.wait_for(lambda: self.chat_of('s', task).pid()))
        return t

    def test_a_live_claude_is_listed_with_its_task_and_the_run_state(self):
        hub = self.make('long')
        self.assertEqual(hub.own_agents(), {})
        self.go(hub)
        self.assertEqual(hub.own_agents(), {self.chat_of('s', 't').pid(): {'space': 's', 'task': 't', 'running': True}})
        hub.cancel('s', 't')

    def test_an_idle_live_claude_is_listed_as_not_running(self):
        hub = self.make('turn_text')
        t = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t['id']))
        self.assertEqual(list(hub.own_agents().values()), [{'space': 's', 'task': 't', 'running': False}])

    def test_a_closed_chat_is_not_listed(self):
        hub = self.make('turn_text')
        t = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t['id']))
        self.assertEqual(len(hub.own_agents()), 1)
        hub.close_chat('s', 't', hub.current_chat('s', 't'))
        self.assertEqual(hub.own_agents(), {})

    def test_two_tasks_give_two_entries_each_with_its_own_task(self):
        hub = self.make('turn_text')
        for task in ('t', 'u'):
            t = hub.send('s', task, 'go')
            self.assertTrue(self.finished('s', task, t['id']))
        self.assertEqual(sorted(v['task'] for v in hub.own_agents().values()), ['t', 'u'])

    def test_a_chat_that_is_not_started_yet_has_no_pid_and_no_entry(self):
        hub = self.make()
        hub.new_chat('s', 't')
        self.assertEqual(hub.own_agents(), {})
        self.assertIsNone(self.chat_of('s', 't').pid())


class Wiring(base.Base):
    """The map the server hands to `own_agent.identify` is built from the processes that are alive NOW: once the agent exits, a request that still
    arrives from a descendant of that pid (or from a process that got the pid reused) is not recognised."""

    @staticmethod
    def table(agent_pid):
        """`run` для `identify`: порт клієнта 50000 тримає процес 9999, чий батько — агент; решта — таблиця `ps`."""
        def run(argv):
            if argv[0] == 'lsof':
                return 'p9999\nn127.0.0.1:50000->127.0.0.1:4317\n'
            return '9999 %d\n%d 1\n' % (agent_pid, agent_pid)
        return run

    def test_after_the_agent_process_exits_the_same_pid_is_not_recognised(self):
        hub = self.make('long')
        t = hub.send('s', 't', 'go')
        self.assertTrue(base.wait_for(lambda: self.turn_state('s', 't', t['id']) == 'running'))
        chat = self.chat_of('s', 't')
        self.assertTrue(base.wait_for(lambda: chat.pid()))
        pid = chat.pid()
        run, peer = self.table(pid), ('127.0.0.1', 50000)
        self.assertEqual(own_agent.identify(peer, 4317, hub.own_agents(), run=run, platform='linux'), {'space': 's', 'task': 't', 'running': True})
        os.kill(pid, signal.SIGKILL)                                # процес, який запустив сам тест, — за його pid
        self.assertTrue(base.wait_for(lambda: chat.pid() is None))
        self.assertEqual(hub.own_agents(), {})
        self.assertIsNone(own_agent.identify(peer, 4317, hub.own_agents(), run=run, platform='linux'))


class Codes(base.Base):
    def test_node_errors_map_to_stable_codes_and_never_leak_text(self):
        hub = self.make()
        for raised, want in (('unknown-space', 'not-found'), ('bad-skill', 'bad-skill'), ('bad-hooks', 'bad-hooks'), ('skills-full', 'skills-full'), ('path /secret/x', 'not-found'), ('', 'not-found')):
            def boom(*a, _c=raised):
                raise Fail(_c)
            self.host.behaviour, self.host.set_behaviour = boom, boom
            for call in (lambda: hub.behaviour('s'), lambda: hub.set_behaviour('s', 'all', None)):
                with self.assertRaises(agent_hub.HubError) as c:
                    call()
                self.assertEqual((c.exception.code, c.exception.detail), (want, ''), raised)

    def test_the_answers_pass_through(self):
        hub = self.make()
        self.host.behaviour = lambda space: {'hooks': 'off', 'skills': [], 'found': {}}
        self.host.set_behaviour = lambda space, hooks, skills: {'hooks': hooks, 'skills': skills}
        self.assertEqual(hub.behaviour('s')['hooks'], 'off')
        self.assertEqual(hub.set_behaviour('s', 'all', ['a']), {'hooks': 'all', 'skills': ['a']})

    def test_the_http_codes_of_the_new_errors(self):
        self.assertEqual((agent_routes.CODES['bad-skill'], agent_routes.CODES['bad-hooks'], agent_routes.CODES['skills-full']), (400, 400, 400))


if __name__ == '__main__':
    unittest.main()
