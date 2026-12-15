"""Вибір «Хуки» і «Скіли» у записі простору `<DEAI_HOME>/spaces.json` (A5, спека A3a): поруч зі способом, перевірені значення, зіпсоване читається типовим,
переживає перезапуск, не їде в `space.json` (файл спільний із командою)."""
import json
import os
import sys
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import spaces  # noqa: E402
import spaces_guard  # noqa: E402
import test_spaces as base  # noqa: E402  (модуль, не клас: його тести тут не збираються вдруге)

_REAL = None


def setUpModule():
    global _REAL
    _REAL = spaces_guard.snapshot()


def tearDownModule():
    spaces_guard.assert_untouched(_REAL)


def rec(sid):
    with open(spaces.registry_path(), encoding='utf-8') as f:
        return next(s for s in json.load(f)['spaces'] if s['id'] == sid)


class Behaviour(base.Env):
    def setUp(self):
        super().setUp()
        os.environ['DEAI_HOME'] = self.deai            # явно: охоронець `test_serve` вимагає власного `DEAI_HOME` у кожному файлі, що пише простори (`Env` його вже ставить і відновлює)

    def make(self):
        return spaces.create_space('P', 'space-2', os.path.join(self.home, 'deai-work', 'p'))

    def test_the_default_is_hooks_off_and_no_skills(self):
        sid = self.make()
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'off', 'skills': []})
        self.assertEqual(spaces.agent_behaviour_of('ghost'), {'hooks': 'off', 'skills': []})

    def test_set_persists_next_to_the_way_in_the_registry_record(self):
        sid = self.make()
        spaces.set_way(sid, 'inside')
        got = spaces.set_agent_behaviour(sid, hooks='all', skills=['a', 'p:b'])
        self.assertEqual(got, {'hooks': 'all', 'skills': ['a', 'p:b']})
        r = rec(sid)
        self.assertEqual((r['way'], r['agentHooks'], r['agentSkills']), ('inside', 'all', ['a', 'p:b']))
        self.assertEqual(spaces.agent_behaviour_of(sid), got)

    def test_a_missing_field_stays_as_it_was(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        self.assertEqual(spaces.set_agent_behaviour(sid, skills=['b']), {'hooks': 'all', 'skills': ['b']})
        self.assertEqual(spaces.set_agent_behaviour(sid, hooks='off'), {'hooks': 'off', 'skills': ['b']})
        self.assertEqual(spaces.set_agent_behaviour(sid), {'hooks': 'off', 'skills': ['b']})

    def test_the_choice_survives_a_restart_of_the_process_state(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        spaces.clear_request_space()
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'all', 'skills': ['a']})

    def test_each_space_has_its_own_choice(self):
        a = self.make()
        b = spaces.create_space('Q', 'space-3', os.path.join(self.home, 'deai-work', 'q'))
        spaces.set_agent_behaviour(a, hooks='all', skills=['x'])
        self.assertEqual(spaces.agent_behaviour_of(b), {'hooks': 'off', 'skills': []})

    def test_bad_values_are_refused_and_write_nothing(self):
        sid = self.make()
        before = base._bytes(spaces.registry_path())
        for kw, code in (({'hooks': 'on'}, 'bad-hooks'), ({'hooks': ''}, 'bad-hooks'), ({'skills': 'a'}, 'bad-skill'), ({'skills': ['a b']}, 'bad-skill'),
                         ({'skills': [3]}, 'bad-skill'), ({'hooks': 'all', 'skills': ['bad name']}, 'bad-skill'),
                         ({'hooks': 'all', 'skills': ['k%02d-' % i + 'y' * 60 for i in range(12)]}, 'skills-full')):
            with self.assertRaises(spaces.InputError) as c:
                spaces.set_agent_behaviour(sid, **kw)
            self.assertEqual(c.exception.code, code, kw)
        self.assertEqual(base._bytes(spaces.registry_path()), before)

    def test_unknown_space_is_an_input_error(self):
        self.make()
        with self.assertRaises(spaces.InputError) as c:
            spaces.set_agent_behaviour('ghost', hooks='all')
        self.assertEqual(c.exception.code, 'unknown-space')

    def test_garbage_in_the_registry_reads_as_the_default(self):
        sid = self.make()
        reg = base._read(spaces.registry_path())
        r = next(s for s in reg['spaces'] if s['id'] == sid)
        r['agentHooks'], r['agentSkills'] = 'sometimes', 'not a list'
        base._write(spaces.registry_path(), reg)
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'off', 'skills': []})
        r['agentHooks'], r['agentSkills'] = 'all', ['ok', 7, 'bad name', 'ok']
        base._write(spaces.registry_path(), reg)
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'all', 'skills': ['ok']})

    def test_an_unreadable_registry_reads_as_the_default(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        with open(spaces.registry_path(), 'w', encoding='utf-8') as f:
            f.write('{not json')
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'off', 'skills': []})

    def test_with_the_layer_off_the_stored_choice_is_not_read(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        with mock.patch.object(spaces, 'layer_on', return_value=False):        # реєстр лежить на місці, але шар вимкнено: його не читають
            self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'off', 'skills': []})

    def test_an_unchanged_write_does_not_touch_the_file(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        before = os.stat(spaces.registry_path()).st_mtime_ns
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        self.assertEqual(os.stat(spaces.registry_path()).st_mtime_ns, before)

    def test_the_registry_still_reads_after_a_rename_of_the_space(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        spaces.update_space(sid, name='Renamed')
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'all', 'skills': ['a']})

    def test_nothing_goes_into_the_shared_space_json(self):
        sid = self.make()
        spaces.set_agent_behaviour(sid, hooks='all', skills=['a'])
        path = os.path.join(rec(sid)['path'], 'space.json')
        if os.path.exists(path):
            with open(path, encoding='utf-8') as f:
                text = f.read()
            self.assertNotIn('agentHooks', text)
            self.assertNotIn('agentSkills', text)

    def test_layer_off_reads_the_default_and_writes_nothing(self):
        sid = self.make()
        del os.environ['DEAI_HOME']                       # `DC_TASKS_FILE` без `DEAI_HOME` вимикає шар
        self.assertEqual(spaces.agent_behaviour_of(sid), {'hooks': 'off', 'skills': []})
        self.assertEqual(spaces.set_agent_behaviour(sid, hooks='all'), {'hooks': 'off', 'skills': []})


if __name__ == '__main__':
    unittest.main()
