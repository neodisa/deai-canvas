"""«Стискати автоматично» (C1): наш `--settings` несе лише вимкнення, налаштування належить розмові, власні налаштування дизайнера лише читаються."""
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_discover  # noqa: E402
import agent_events  # noqa: E402
import agent_host  # noqa: E402
import agent_routes  # noqa: E402
import agent_store  # noqa: E402
import agent_stream  # noqa: E402
import test_agent_hub as th  # noqa: E402
import scenarios  # noqa: E402

OFF = '{"disableAllHooks":true,"autoCompactEnabled":false}'


def flags(**kw):
    return agent_stream.build_flags(mode='plan', mcp_config='/tmp/x.json', **kw)


def settings_of(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == '--settings']


class Flags(unittest.TestCase):
    def test_one_settings_flag_carries_only_what_is_switched_off(self):
        self.assertEqual(settings_of(flags()), [agent_stream.HOOKS_OFF])                       # як було: байт у байт
        self.assertEqual(settings_of(flags(auto_compact=False)), [OFF])
        self.assertEqual(settings_of(flags(hooks_off=False, auto_compact=False)), ['{"autoCompactEnabled":false}'])
        self.assertEqual(settings_of(flags(hooks_off=False)), [])                              # увімкнено: НІЧОГО, вирішує налаштування дизайнера


class Store(unittest.TestCase):
    def test_a_conversation_and_the_default_keep_the_choice(self):
        with tempfile.TemporaryDirectory(prefix='comp-') as home:
            ix, d = agent_store.ChatIndex(home), agent_store.Defaults(home)
            row = ix.create('s', 't', 'claude', mode='plan')
            self.assertEqual(row['autoCompact'], 'on')
            self.assertEqual(ix.update(row['id'], autoCompact='off')['autoCompact'], 'off')
            self.assertEqual(ix.update(row['id'], autoCompact='maybe')['autoCompact'], 'off')
            self.assertEqual(ix.create('s', 't', 'claude', mode='plan', auto_compact='off')['autoCompact'], 'off')
            d.set_option('claude', 'autoCompact', 'off')
            self.assertEqual(d.get()['providers']['claude'], {'autoCompact': 'off'})
            with self.assertRaises(ValueError):
                d.set_option('claude', 'autoCompact', 'maybe')
            with open(os.path.join(home, 'agent.json'), 'w') as f:
                json.dump({'providers': {'claude': {'autoCompact': 'sometimes'}}}, f)
            self.assertEqual(d.get()['providers'], {'claude': {}})


class Own(unittest.TestCase):
    """Власні налаштування дизайнера в тимчасовій домівці й теці простору: лише читання."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='own-')
        self.addCleanup(tmp.cleanup)
        self.home = os.path.join(tmp.name, 'home')
        self.space = os.path.join(tmp.name, 'space')

    def put(self, root, data, name='settings.json'):
        os.makedirs(os.path.join(root, '.claude'), exist_ok=True)
        path = os.path.join(root, '.claude', name)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(data if isinstance(data, str) else json.dumps(data))
        return path

    def off(self):
        return agent_discover.compaction_off(self.home, self.space)

    def test_off_is_what_the_last_file_that_says_anything_says(self):
        self.assertFalse(self.off())
        self.put(self.home, '{ broken')
        self.assertFalse(self.off())
        path = self.put(self.home, {'autoCompactEnabled': False})
        self.assertTrue(self.off())
        before = open(path, 'rb').read()
        self.put(self.space, {'autoCompactEnabled': True})
        self.assertFalse(self.off())
        self.put(self.space, {'autoCompactEnabled': False}, 'settings.local.json')
        self.assertTrue(self.off())
        self.put(self.space, {'autoCompactEnabled': 'no'}, 'settings.local.json')      # не булеве: нічого не сказано
        self.assertFalse(self.off())
        self.assertEqual(open(path, 'rb').read(), before)

    def test_the_variable_in_their_settings_also_switches_it_off(self):
        self.put(self.home, {'env': {'DISABLE_AUTO_COMPACT': '1'}})
        self.put(self.space, {'autoCompactEnabled': True})
        self.assertTrue(self.off())

    def test_the_host_reads_the_space_of_the_task(self):
        self.put(self.home, {'autoCompactEnabled': False})
        host = agent_host.CanvasHost(port=8765, deai='/opt/deai', beat=lambda *a, **k: None, sync=lambda *a: None)
        host._user_home = lambda: self.home
        host._space_path = lambda space: self.space
        self.assertTrue(host.compaction_off('s'))


class Conversation(th.Base):
    def argvs(self):
        return [scenarios.without_standing_rule(ln['msg']) for ln in self.log_lines() if ln['kind'] == 'argv']

    def turn(self, hub, text, cid=None):
        t = hub.send('s', 't', text, cid)
        self.assertTrue(self.finished('s', 't', t['id']))

    def test_the_choice_applies_from_the_next_turn_and_becomes_the_default(self):
        hub = self.make('turn_text')
        self.turn(hub, 'one')
        cid = hub.current_chat('s', 't')
        self.assertFalse(agent_routes.post(hub, self.runtime, 's', 't', 'config', {'chat': cid, 'configId': 'autoCompact', 'value': 'off'})[1]['held'])
        self.turn(hub, 'two', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [OFF])
        self.assertEqual(hub.index.get(cid)['autoCompact'], 'off')
        other = hub.new_chat('s', 't')
        self.assertEqual(other['autoCompact'], 'off')
        self.assertEqual(hub.chats('s', 't')[0]['autoCompact'], 'off')
        said = [ev for ev in hub._entry('s', 't', cid).ring.since(0) if ev['type'] == 'config']
        self.assertEqual(said[-1]['autoCompact'], 'off')
        hub.config('s', 't', cid, 'autoCompact', 'on')
        self.turn(hub, 'three', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [agent_stream.HOOKS_OFF])

    def test_the_conversation_keeps_its_own_choice_after_a_restart(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'autoCompact', 'off')
        hub.defaults.set_option('claude', 'autoCompact', 'on')       # умовчання потім повернули: розмови це не чіпає
        hub.shutdown()
        self.hub = again = th.agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                                            defaults=agent_store.Defaults(self.home), tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(again.shutdown)
        self.turn(again, 'after restart', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [OFF])

    def test_a_value_that_is_not_on_or_off_is_refused(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        with self.assertRaises(th.agent_hub.HubError):
            hub.config('s', 't', cid, 'autoCompact', 'maybe')
        self.assertEqual(hub.index.get(cid)['autoCompact'], 'on')

    def test_a_change_during_a_turn_waits_for_its_end(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        cid = hub.current_chat('s', 't')
        self.assertTrue(hub.config('s', 't', cid, 'autoCompact', 'off'))
        chat = self.chat_of('s', 't', cid)
        self.assertEqual(chat.held, {'autoCompact': 'off'})
        hub.cancel('s', 't')

    def test_the_chats_reply_says_when_their_own_settings_already_switch_it_off(self):
        hub = self.make('turn_text')
        ask = lambda: agent_routes.get(hub, self.runtime, 's', 't', 'chats')[1]['ownCompactOff']
        self.assertFalse(ask())                                  # хост без такого читання: не вигадуємо
        self.host.compaction_off = lambda space: True
        self.assertTrue(ask())
        self.host.compaction_off = lambda space: 1 / 0
        self.assertFalse(ask())


class Events(unittest.TestCase):
    def test_config_carries_the_choice(self):
        out = []
        n = agent_events.Normaliser(out.append, '/tmp/task', timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home='/nonexistent')
        n.feed('config', {'sessionId': 's', 'mode': 'plan', 'model': 'm', 'effort': None, 'autoCompact': 'off', 'held': {}, 'pending': {}})
        self.assertEqual(out[0]['autoCompact'], 'off')


if __name__ == '__main__':
    unittest.main()
