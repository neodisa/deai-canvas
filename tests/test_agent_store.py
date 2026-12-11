"""Умовчання нових чатів і індекс чатів (`app/agent_store.py`)."""
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_store as st  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home, True)


class Defaults(Base):
    def test_first_value_on_a_new_machine_is_edits(self):
        self.assertEqual(st.Defaults(self.home).get(), {'version': 1, 'mode': 'acceptEdits', 'providers': {}})

    def test_mode_sticks_and_survives_a_new_instance(self):
        st.Defaults(self.home).set_mode('plan')
        self.assertEqual(st.Defaults(self.home).get()['mode'], 'plan')

    def test_bypass_and_junk_are_refused(self):
        d = st.Defaults(self.home)
        for bad in ('bypassPermissions', 'dontAsk', 'default', '', None, 'ask'):
            with self.assertRaises(ValueError):
                d.set_mode(bad)
        self.assertEqual(d.get()['mode'], 'acceptEdits')

    def test_manual_is_a_valid_mode_and_fast_is_not_an_option(self):
        d = st.Defaults(self.home)
        d.set_mode('manual')
        self.assertEqual(d.get()['mode'], 'manual')
        with self.assertRaises(ValueError):
            d.set_option('claude', 'fast', 'on')                      # швидкого режиму в стадії A нема (claude 2.1.336 не має прапора)
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'mode': 'plan', 'providers': {'claude': {'model': 'sonnet', 'fast': 'on'}}}, f)
        self.assertEqual(d.get()['providers'], {'claude': {'model': 'sonnet'}})

    def test_junk_in_the_file_falls_back_to_the_default(self):
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'mode': 'bypassPermissions', 'providers': {'claude': {'model': 5}, 'other': {'model': 'x'}}}, f)
        self.assertEqual(st.Defaults(self.home).get(), {'version': 1, 'mode': 'acceptEdits', 'providers': {'claude': {}}})

    def test_options_per_provider(self):
        d = st.Defaults(self.home)
        d.set_option('claude', 'model', 'sonnet')
        d.set_option('claude', 'effort', 'high')
        self.assertEqual(d.get()['providers'], {'claude': {'model': 'sonnet', 'effort': 'high'}})
        for args in (('nope', 'model', 'x'), ('claude', 'mode', 'x'), ('claude', 'model', ''), ('claude', 'model', 'x' * 81)):
            with self.assertRaises(ValueError):
                d.set_option(*args)

    def test_file_is_written_atomically_no_tmp_left(self):
        st.Defaults(self.home).set_mode('auto')
        self.assertEqual(os.listdir(self.home), ['agent.json'])


class Index(Base):
    def test_create_list_scope_and_order(self):
        t = iter(range(100, 200))
        ix = st.ChatIndex(self.home, clock=lambda: next(t))
        a = ix.create('s1', 't1', 'claude', mode='acceptEdits')
        b = ix.create('s1', 't1', 'claude', mode='plan')
        ix.create('s1', 't2', 'claude', mode='plan')
        ix.create('s2', 't1', 'claude', mode='plan')
        self.assertEqual([r['id'] for r in ix.list('s1', 't1')], [b['id'], a['id']])
        ix.update(a['id'], preview='x')
        self.assertEqual([r['id'] for r in ix.list('s1', 't1')], [a['id'], b['id']])         # свіжіший за updatedAt першим

    def test_title_is_first_line_and_preview_is_capped(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        row = ix.update(a['id'], title='First line\nsecond', preview='p' * 300, sessionId='sess-1', bogus='x')
        self.assertEqual((row['title'], len(row['preview']), row['sessionId']), ('First line', st.PREVIEW_MAX, 'sess-1'))
        self.assertNotIn('bogus', row)

    def test_a_value_that_would_become_a_flag_is_refused_everywhere(self):
        d = st.Defaults(self.home)
        for bad in ('--dangerously-skip-permissions', '-x', 'a b'):
            with self.assertRaises(ValueError, msg=bad):
                d.set_option('claude', 'model', bad)
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'providers': {'claude': {'model': '--x', 'effort': 'high'}}}, f)
        self.assertEqual(d.get()['providers'], {'claude': {'effort': 'high'}})
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        row = ix.update(a['id'], sessionId='--print', model='--x', effort='a b', mode='bypassPermissions')
        self.assertEqual((row['sessionId'], row['model'], row['effort'], row['mode']), (None, None, None, 'plan'))
        row = ix.update(a['id'], sessionId='s-1', model='sonnet', effort=None, mode='manual')
        self.assertEqual((row['sessionId'], row['model'], row['effort'], row['mode']), ('s-1', 'sonnet', None, 'manual'))

    def test_the_always_rules_are_kept_cleaned_and_capped(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(a['always'], [])
        row = ix.update(a['id'], always=['Write', 'mcp__deai__flow_edit', 'Write', '--x y', '', 5, 'a' * 201, None])
        self.assertEqual(row['always'], ['Write', 'mcp__deai__flow_edit'])
        row = ix.update(a['id'], always=[f'T{i}' for i in range(80)])
        self.assertEqual(len(row['always']), st.ALWAYS_MAX)
        self.assertEqual(ix.update(a['id'], always='Write')['always'], [])
        self.assertEqual(st.ChatIndex(self.home).get(a['id'])['always'], [])

    def test_delete_and_unknown(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertTrue(ix.delete(a['id']))
        self.assertFalse(ix.delete(a['id']))
        self.assertIsNone(ix.update('nope', title='x'))
        self.assertEqual(ix.list('s', 't'), [])

    def test_index_lives_outside_the_task_and_is_private(self):
        ix = st.ChatIndex(self.home)
        ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(ix.path, os.path.join(self.home, 'agent', 'chats.json'))
        self.assertEqual(oct(os.stat(os.path.dirname(ix.path)).st_mode & 0o777), '0o700')

    def test_corrupt_file_reads_as_empty(self):
        ix = st.ChatIndex(self.home)
        os.makedirs(os.path.dirname(ix.path))
        open(ix.path, 'w').write('{not json')
        self.assertEqual(ix.list('s', 't'), [])
        self.assertEqual(ix.create('s', 't', 'claude', mode='plan')['space'], 's')


if __name__ == '__main__':
    unittest.main()
