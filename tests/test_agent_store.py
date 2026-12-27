"""Умовчання нових чатів і індекс чатів (`app/agent_store.py`)."""
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_store as st  # noqa: E402
import atomic_io  # noqa: E402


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
        calls = []

        def spy(path, data, *a, **k):
            calls.append(path)
            return atomic_io.atomic_write_json(path, data, *a, **k)
        with mock.patch.object(st, 'atomic_write_json', spy):
            st.Defaults(self.home).set_mode('auto')
            st.ChatIndex(self.home).create('s', 't', 'claude', mode='plan')
        self.assertEqual(len(calls), 2)                                  # обидва сховища пишуть лише через atomic_write_json
        self.assertEqual(sorted(os.listdir(self.home)), ['agent', 'agent.json'])
        self.assertEqual(os.listdir(os.path.join(self.home, 'agent')), ['chats.json'])

    def test_an_unhashable_mode_is_not_a_crash(self):
        for bad in ([], {}):
            with open(os.path.join(self.home, 'agent.json'), 'w') as f:
                json.dump({'mode': bad}, f)
            self.assertEqual(st.Defaults(self.home).get()['mode'], 'acceptEdits')
            with self.assertRaises(ValueError):
                st.Defaults(self.home).set_mode(bad)


class Index(Base):
    def test_chats_of_the_same_second_list_the_newest_first(self):
        ix = st.ChatIndex(self.home, clock=lambda: 100)
        ids = [ix.create('s1', 't1', 'claude', mode='plan')['id'] for _ in range(3)]
        self.assertEqual([r['id'] for r in ix.list('s1', 't1')], ids[::-1])

    def test_the_preview_keeps_enough_for_the_list_to_drop_the_markup_before_the_cut(self):
        ix = st.ChatIndex(self.home)
        cid = ix.create('s1', 't1', 'claude', mode='plan')['id']
        text = '## Result\n' + '**bold** ' * 30
        self.assertEqual(ix.update(cid, preview=text)['preview'], text)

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
        row = ix.update(a['id'], title='First line\nsecond', preview='p' * 600, sessionId='sess-1', bogus='x')
        self.assertEqual((row['title'], len(row['preview']), row['sessionId']), ('First line', st.PREVIEW_MAX, 'sess-1'))
        self.assertNotIn('bogus', row)

    def test_what_the_conversation_was_told_is_a_short_hex_or_nothing(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertNotIn('ctx', a)
        ix.update(a['id'], ctx='0123456789abcdef')
        self.assertEqual(st.ChatIndex(self.home).get(a['id'])['ctx'], '0123456789abcdef')
        for bad in ('', 'x' * 16, '0123', 5, None):
            ix.update(a['id'], ctx='0123456789abcdef')
            self.assertNotIn('ctx', ix.update(a['id'], ctx=bad), bad)

    def test_what_was_told_about_each_item_is_kept_whole_or_not_at_all(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        key, value = '0123456789abcdef', 'fedcba9876543210'
        for good in ({key: value}, {}, {f'{n:016x}': value for n in range(31)}):
            ix.update(a['id'], items=good)
            self.assertEqual(st.ChatIndex(self.home).get(a['id'])['items'], good)
        self.assertNotIn('items', ix.update(a['id'], items=None))
        for bad in ([key], 'x', {key: 'x'}, {'k': value}, {key: value, 'z' * 16: value}, {f'{n:016x}': value for n in range(32)}):
            ix.update(a['id'], items={key: value})
            with open(ix.path, encoding='utf-8') as f:
                raw = json.load(f)
            raw['chats'][0]['items'] = bad
            with open(ix.path, 'w', encoding='utf-8') as f:
                json.dump(raw, f)
            self.assertNotIn('items', st.ChatIndex(self.home).get(a['id']), bad)
            self.assertNotIn('items', ix.update(a['id'], items=bad), bad)

    def test_a_broken_ctx_written_into_the_index_by_hand_is_not_read(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        ix.update(a['id'], ctx='0123456789abcdef')
        for bad in ('x' * 16, '0123', 'A' * 16, '0' * 17, 5, ['0123456789abcdef']):
            with open(ix.path, encoding='utf-8') as f:
                raw = json.load(f)
            raw['chats'][0]['ctx'] = bad
            with open(ix.path, 'w', encoding='utf-8') as f:
                json.dump(raw, f)
            self.assertNotIn('ctx', st.ChatIndex(self.home).get(a['id']), bad)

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

    def _write_index(self, rows):
        ix = st.ChatIndex(self.home)
        os.makedirs(os.path.dirname(ix.path), exist_ok=True)
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        return ix

    def test_a_stored_title_keeps_only_its_first_line(self):
        ix = self._write_index([{'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'title': 'first\nsecond\nthird'}])
        self.assertEqual(ix.get('a-0000000000a1')['title'], 'first')
        ix = self._write_index([{'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'title': '\n\n  \nlast'}])
        self.assertEqual(ix.get('a-0000000000a1')['title'].strip(), 'last')

    def test_every_row_is_normalised_on_read_and_never_written_back_dirty(self):
        good = {'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'updatedAt': 50}
        bad = {'id': 'a-0000000000b1', 'space': 's', 'task': 't', 'provider': 'claude', 'updatedAt': 'x', 'createdAt': True, 'mode': 'bypassPermissions',
               'model': '--x', 'effort': 5, 'sessionId': '--print', 'always': 'Write', 'title': 7, 'preview': ['p'], 'bogus': 'y'}
        ix = self._write_index([good, bad, {'id': 'a-0000000000c1', 'space': ['x'], 'task': 't', 'provider': 'claude'}, {'id': 'a-0000000000d1', 'space': 's', 'task': 't'},
                                {'id': 5, 'space': 's', 'task': 't', 'provider': 'claude'}, 'junk', {'space': 's'}])
        self.assertEqual([r['id'] for r in ix.list('s', 't')], ['a-0000000000a1', 'a-0000000000b1'])                  # рядки без валідних space/task/provider/id відкинуті; сортування не падає
        row = ix.get('a-0000000000b1')
        self.assertEqual((row['updatedAt'], row['createdAt'], row['mode'], row['model'], row['effort'], row['sessionId'], row['always'], row['title'], row['preview']),
                         (0, 0, 'acceptEdits', None, None, None, [], '', ''))
        self.assertNotIn('bogus', row)
        self.assertEqual(ix.update('a-0000000000b1', preview='ok')['mode'], 'acceptEdits')
        with open(ix.path) as f:
            saved = json.load(f)['chats']
        self.assertEqual([r['id'] for r in saved], ['a-0000000000a1', 'a-0000000000b1'])
        self.assertTrue(all('bogus' not in r and r['mode'] in ('acceptEdits',) and r['model'] is None for r in saved))

    def test_create_validates_its_arguments(self):
        ix = st.ChatIndex(self.home)
        for kw in ({'space': ['s']}, {'task': 5}, {'provider': None}, {'mode': 'bypassPermissions'}, {'mode': []}, {'mode': {}}, {'mode': None},
                   {'model': '--x'}, {'effort': 'a b'}, {'model': 5}):
            args = {'space': 's', 'task': 't', 'provider': 'claude', 'mode': 'plan'}
            args.update(kw)
            with self.assertRaises(ValueError, msg=str(kw)):
                ix.create(args.pop('space'), args.pop('task'), args.pop('provider'), **args)
        self.assertEqual(ix.list('s', 't'), [])
        row = ix.create('s', 't', 'claude', mode='manual', model='sonnet', effort='high')
        self.assertEqual((row['mode'], row['model'], row['effort']), ('manual', 'sonnet', 'high'))

    def test_an_unhashable_mode_is_refused_by_update(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        for bad in ([], {}):
            self.assertEqual(ix.update(a['id'], mode=bad)['mode'], 'plan')          # як і будь-який чужий режим: поле пропущено

    def test_two_instances_on_one_home_lose_no_row(self):
        barrier = threading.Barrier(2)

        def work(n):
            ix = st.ChatIndex(self.home)
            barrier.wait()
            for _ in range(40):
                ix.create('s', 't%d' % n, 'claude', mode='plan')
        ts = [threading.Thread(target=work, args=(n,)) for n in (0, 1)]
        for t in ts:
            t.start()
        for t in ts:
            t.join()
        ix = st.ChatIndex(self.home)
        self.assertEqual((len(ix.list('s', 't0')), len(ix.list('s', 't1'))), (40, 40))

    def test_the_title_is_set_once(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(ix.update(a['id'], title='A')['title'], 'A')
        self.assertEqual(ix.update(a['id'], title='B')['title'], 'A')
        self.assertEqual(ix.update(a['id'], preview='p')['title'], 'A')

    def test_a_loose_existing_directory_is_tightened(self):
        os.makedirs(os.path.join(self.home, 'agent'))
        os.chmod(os.path.join(self.home, 'agent'), 0o755)
        st.ChatIndex(self.home).create('s', 't', 'claude', mode='plan')
        self.assertEqual(oct(os.stat(os.path.join(self.home, 'agent')).st_mode & 0o777), '0o700')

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

    def test_corrupt_file_is_shown_as_empty_and_never_written_over(self):
        ix = st.ChatIndex(self.home)
        os.makedirs(os.path.dirname(ix.path))
        with open(ix.path, 'w') as f:
            f.write('{not json')
        self.assertEqual(ix.list('s', 't'), [])
        with self.assertRaises(st.Unreadable):
            ix.create('s', 't', 'claude', mode='plan')
        with open(ix.path) as f:
            self.assertEqual(f.read(), '{not json')


class ChatIdShape(Base):
    def test_created_ids_match_the_shape_and_other_ids_are_dropped_on_read(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertTrue(st.CHAT_ID_RE.fullmatch(a['id']), a['id'])
        self.assertEqual(st.CHAT_ID_RE.pattern, 'a-[0-9a-f]{12}')
        rows = json.load(open(ix.path))['chats']
        for bad in ('../x', 'a-test', 'a-' + 'G' * 12, ''):
            rows.append(dict(a, id=bad))
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        self.assertEqual([r['id'] for r in ix.list('s', 't')], [a['id']])
        self.assertIsNone(ix.get('../x'))


class NeverAlways(Base):
    def test_the_plan_exit_is_cleaned_out_of_any_always_list(self):
        self.assertEqual(st.clean_always(['ExitPlanMode', 'Write', 'ExitPlanMode']), ['Write'])
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        rows = json.load(open(ix.path))['chats']
        rows[0]['always'] = ['ExitPlanMode', 'Bash']
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        self.assertEqual(ix.get(a['id'])['always'], ['Bash'])
        self.assertEqual(ix.update(a['id'], always=['ExitPlanMode', 'Edit'])['always'], ['Edit'])



class CardChats(Base):
    def make(self, card='local:c-1'):
        ix = st.ChatIndex(self.home)
        return ix, ix.create('s', 't', 'claude', mode='acceptEdits', card=card)

    def test_a_card_chat_is_not_in_the_list_of_chats(self):
        ix, row = self.make()
        chat = ix.create('s', 't', 'claude', mode='acceptEdits')
        other = ix.create('s', 'x', 'claude', mode='acceptEdits', card='local:c-1')
        self.assertEqual([r['id'] for r in ix.list('s', 't')], [chat['id']])
        self.assertEqual({k: r['id'] for k, r in ix.cards('s', 't').items()}, {'local:c-1': row['id']})
        self.assertEqual(ix.get(row['id'])['card'], 'local:c-1')
        self.assertNotIn('card', chat)
        self.assertEqual(ix.cards('s', 'x')['local:c-1']['id'], other['id'])

    def test_a_key_that_is_not_a_card_is_refused(self):
        for bad in ('c-1', 'flow:1', 'local:a b', 5):
            with self.assertRaises(ValueError):
                self.make(bad)

    def test_what_a_card_chat_remembers_is_checked(self):
        ix, row = self.make()
        last = {'turn': 't-1', 'result': 'back', 'reason': 'limit', 'words': 'w', 'at': 5}
        note = {'reason': 'auth', 'resetsAt': None, 'at': 5}
        ix.update(row['id'], seen=2, turns=1, last=last, note=note)
        got = ix.get(row['id'])
        self.assertEqual((got['seen'], got['turns'], got['last'], got['note']), (2, 1, last, note))
        ix.update(row['id'], note=None)
        self.assertNotIn('note', ix.get(row['id']))
        for bad in ({'seen': -1}, {'seen': True}, {'turns': '1'}, {'last': dict(last, result='x')}, {'last': dict(last, reason='x')},
                    {'last': dict(last, words='w' * 281)}, {'last': dict(last, extra=1)}, {'last': dict(last, turn=5)}, {'last': dict(last, at=-1)},
                    {'note': dict(note, reason='failed')}, {'note': dict(note, resetsAt='soon')}, {'note': dict(note, at=None)}):
            ix.update(row['id'], **bad)
            self.assertNotIn(next(iter(bad)), ix.get(row['id']), bad)

    def test_junk_written_into_a_card_row_is_dropped_on_read(self):
        ix, row = self.make()
        rows = ix._all()
        rows[0].update(seen=-1, turns='2', last={'turn': 't'}, note=5)
        ix._save(rows)
        self.assertEqual(set(ix.get(row['id'])) & {'seen', 'turns', 'last', 'note'}, set())

    def test_an_ordinary_chat_takes_none_of_it(self):
        ix = st.ChatIndex(self.home)
        chat = ix.create('s', 't', 'claude', mode='acceptEdits')
        got = ix.update(chat['id'], seen=1, turns=1, card='local:c-1')
        self.assertEqual(set(got) & {'card', 'seen', 'turns'}, set())
        self.assertEqual(set(ix.get(chat['id'])) & {'card', 'seen', 'turns'}, set())
        rows = ix._all()
        rows[0].update(seen=3)
        ix._save(rows)
        self.assertNotIn('seen', ix.get(chat['id']), 'чужий файл: без ключа картки її полів нема')


class ClearNotes(unittest.TestCase):
    def test_one_write_and_a_newer_note_stays(self):
        with tempfile.TemporaryDirectory() as home:
            index = st.ChatIndex(home)
            ids = [index.create('s', 't', 'claude', mode='plan', card=f'local:c-{i}')['id'] for i in range(3)]
            old, new = {'reason': 'limit', 'resetsAt': None, 'at': 1}, {'reason': 'auth', 'resetsAt': None, 'at': 2}
            for i in ids:
                index.update(i, note=old)
            index.update(ids[2], note=new)
            with mock.patch.object(index, '_save', wraps=index._save) as save:
                index.clear_notes({ids[0]: old, ids[1]: old, ids[2]: old})
                index.clear_notes({ids[0]: old})
            self.assertEqual(save.call_count, 1)
            self.assertEqual([index.get(i).get('note') for i in ids], [None, None, new])


class TypedWords(unittest.TestCase):
    def test_a_row_keeps_a_list_and_nothing_else(self):
        with tempfile.TemporaryDirectory() as home:
            index = st.ChatIndex(home)
            i = index.create('s', 't', 'claude', mode='plan', card='local:c-1')['id']
            for bad in ('words', [''], [5], ['a' * st.TYPED_MAX, 'b'], []):
                index.update(i, typed=['ok'])
                index.update(i, typed=bad)
                self.assertNotIn('typed', index.get(i), repr(bad)[:40])
            index.add_typed(i, 'a' * (st.TYPED_MAX - 2))
            index.add_typed(i, 'b')
            self.assertEqual([len(x) for x in index.get(i)['typed']], [st.TYPED_MAX - 2, 1])
            index.add_typed(i, 'c')                                   # понад межу: наявне лишається
            self.assertEqual([len(x) for x in index.get(i)['typed']], [st.TYPED_MAX - 2, 1])
            index.drop_typed(i, 1)
            self.assertEqual(index.get(i)['typed'], ['b'])
            index.drop_typed(i, 5)
            self.assertNotIn('typed', index.get(i))
            index.drop_typed(i, 1)
            index.add_typed('nope', 'x')
            index.drop_typed('nope', 1)


class AlwaysKept(unittest.TestCase):
    def test_tools_and_commands_have_their_own_room(self):
        names = [f'T{i}' for i in range(60)]
        commands = ['cmd:%064x' % i for i in range(210)]
        got = st.clean_always(commands + names)
        self.assertEqual((len([n for n in got if n.startswith('cmd:')]), len([n for n in got if n.startswith('T')])), (200, 50))


if __name__ == '__main__':
    unittest.main()
