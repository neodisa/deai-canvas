"""Журнал подій чату (`app/agent_journal.py`): запис, відтворення, ліміт, видалення."""
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_journal as aj  # noqa: E402

CHAT, CHAT2 = 'a-0123456789ab', 'a-ba9876543210'            # той вигляд id, який дає `ChatIndex.create`


def mode(path):
    return stat.S_IMODE(os.stat(path).st_mode)


class J(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp(prefix='journal-')
        self.addCleanup(shutil.rmtree, self.home, True)
        self.j = aj.Journal(self.home)

    def test_kept_events_come_back_in_order_without_the_ring_fields(self):
        for ev in ({'type': 'user', 'text': 'hi', 'seq': 1, 'chat': CHAT}, {'type': 'text', 'text': 'yo', 'seq': 2}, {'type': 'turn', 'phase': 'end', 'seq': 3}):
            self.assertTrue(self.j.append(CHAT, ev))
        self.assertEqual(self.j.replay(CHAT), [{'type': 'user', 'text': 'hi'}, {'type': 'text', 'text': 'yo'}, {'type': 'turn', 'phase': 'end'}])

    def test_live_only_events_are_not_written(self):
        for typ in ('state', 'permission', 'permission.done', 'ask', 'ask.done', 'history', 'closed', 'commands'):
            self.assertFalse(self.j.append(CHAT, {'type': typ}), typ)
        self.assertEqual(self.j.replay(CHAT), [])
        self.assertFalse(os.path.exists(self.j.path(CHAT)))

    def test_a_replayed_event_is_not_written_a_second_time(self):
        self.assertFalse(self.j.append(CHAT, {'type': 'text', 'text': 'x', 'replay': True}))

    def test_a_damaged_line_is_skipped_and_the_rest_survives(self):
        self.j.append(CHAT, {'type': 'text', 'text': 'one'})
        with open(self.j.path(CHAT), 'a', encoding='utf-8') as f:
            f.write('{"type": "text", "te\n[1,2]\n{"type":"evil"}\n')
        self.j.append(CHAT, {'type': 'text', 'text': 'two'})
        self.assertEqual([e['text'] for e in self.j.replay(CHAT)], ['one', 'two'])

    def test_the_cap_drops_the_oldest_events_and_keeps_the_newest(self):
        j = aj.Journal(self.home, cap=4000)
        for i in range(200):
            j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})
        size = os.path.getsize(j.path(CHAT))
        self.assertLessEqual(size, 4000)
        got = [e['text'] for e in j.replay(CHAT)]
        self.assertTrue(got[-1].startswith('event-199-'))
        self.assertNotIn('event-000-' + 'x' * 30, got)
        self.assertEqual(got, sorted(got), 'порядок збережено')

    def test_a_chat_id_cannot_leave_the_journal_folder(self):
        for bad in ('../x', 'a/b', '', 'a' * 65, None, 'a b'):
            with self.assertRaises(ValueError, msg=repr(bad)):
                self.j.path(bad)

    def test_only_the_shape_of_a_real_chat_id_is_a_journal_name(self):
        """Те саме правило, що в `agent_store` і `Chat`: `a-` і дванадцять малих hex-цифр; будь-яке інше «безпечне» імʼя — відмова."""
        for bad in ('a-1', 'b-0123456789ab', 'a-0123456789AB', 'a-0123456789abc', 'a-0123456789a', 'journal', 'a_0123456789ab', 'a-0123456789ab\n'):
            with self.assertRaises(ValueError, msg=repr(bad)):
                self.j.path(bad)
        self.assertTrue(self.j.path(CHAT).endswith(f'journal-{CHAT}.jsonl'))

    def test_delete_removes_the_file_and_is_quiet_when_there_is_none(self):
        self.j.append(CHAT, {'type': 'text', 'text': 'x'})
        self.j.delete(CHAT)
        self.assertFalse(os.path.exists(self.j.path(CHAT)))
        self.j.delete(CHAT)
        self.j.delete('a-000000000000')

    def test_chats_do_not_share_a_file(self):
        self.j.append(CHAT, {'type': 'text', 'text': 'one'})
        self.j.append(CHAT2, {'type': 'text', 'text': 'two'})
        self.assertEqual([e['text'] for e in self.j.replay(CHAT2)], ['two'])

    def test_a_new_journal_is_private_even_under_a_loose_umask(self):
        old = os.umask(0o022)
        try:
            self.assertTrue(self.j.append(CHAT, {'type': 'text', 'text': 'x'}))
        finally:
            os.umask(old)
        self.assertEqual((mode(self.j.path(CHAT)), mode(self.j.dir)), (0o600, 0o700))

    def test_an_existing_loose_folder_becomes_private_on_the_first_write(self):
        os.makedirs(self.j.dir)
        os.chmod(self.j.dir, 0o755)
        self.assertTrue(self.j.append(CHAT, {'type': 'text', 'text': 'x'}))
        self.assertEqual(mode(self.j.dir), 0o700)

    def test_a_compacted_journal_is_private_and_leaves_no_temp_file(self):
        j = aj.Journal(self.home, cap=4000)
        old = os.umask(0o022)
        try:
            for i in range(200):
                j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})
        finally:
            os.umask(old)
        self.assertLess(os.path.getsize(j.path(CHAT)), 4000)            # ущільнення справді було
        self.assertEqual(mode(j.path(CHAT)), 0o600)
        self.assertFalse(os.path.exists(j.path(CHAT) + '.tmp'))

    def test_a_disk_failure_is_not_an_exception(self):
        open(os.path.join(self.home, 'agent'), 'w').close()            # на місці каталогу — файл
        self.assertFalse(self.j.append(CHAT, {'type': 'text', 'text': 'x'}))

    def fill(self, j, n=200):
        for i in range(n):
            j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})

    def test_compaction_leaves_at_most_three_quarters_of_the_cap(self):
        j = aj.Journal(self.home, cap=4000)
        prev = 0
        for i in range(200):
            j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})
            size = os.path.getsize(j.path(CHAT))
            if size < prev:
                self.assertLessEqual(size, 4000 * 3 // 4)
                return
            prev = size
        self.fail('no compaction happened')

    def test_an_existing_loose_journal_becomes_private_on_append(self):
        os.makedirs(self.j.dir)
        with open(self.j.path(CHAT), 'w') as f:
            f.write('{"type":"text","text":"old"}\n')
        os.chmod(self.j.path(CHAT), 0o644)
        self.assertTrue(self.j.append(CHAT, {'type': 'text', 'text': 'new'}))
        self.assertEqual(mode(self.j.path(CHAT)), 0o600)
        self.assertEqual([e['text'] for e in self.j.replay(CHAT)], ['old', 'new'])

    def test_a_loose_stale_temp_file_does_not_make_the_compacted_journal_loose(self):
        j = aj.Journal(self.home, cap=4000)
        os.makedirs(j.dir)
        with open(j.path(CHAT) + '.tmp', 'w') as f:
            f.write('stale')
        os.chmod(j.path(CHAT) + '.tmp', 0o644)
        prev = 0
        for i in range(200):                                     # до ПЕРШОГО ущільнення: наступні створили б свіжий `.tmp`
            j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})
            size = os.path.getsize(j.path(CHAT))
            if size < prev:
                break
            prev = size
        self.assertLess(size, prev, 'ущільнення було')
        self.assertEqual(mode(j.path(CHAT)), 0o600)
        self.assertFalse(os.path.exists(j.path(CHAT) + '.tmp'))

    def test_a_filesystem_that_ignores_the_create_mode_still_gives_a_private_compacted_file(self):
        j = aj.Journal(self.home, cap=4000)
        real = os.open

        def loose(path, flags, mode=0o777, **kw):
            fd = real(path, flags, mode, **kw)
            if str(path).endswith('.tmp'):
                os.fchmod(fd, 0o644)
            return fd
        prev = 0
        with mock.patch.object(aj.os, 'open', loose):
            for i in range(200):                                 # до ПЕРШОГО ущільнення: наступний запис і так виставив би `0600`
                j.append(CHAT, {'type': 'text', 'text': f'event-{i:03d}-' + 'x' * 30})
                size = os.path.getsize(j.path(CHAT))
                if size < prev:
                    break
                prev = size
        self.assertLess(size, prev, 'ущільнення було')
        self.assertEqual(mode(j.path(CHAT)), 0o600)

    def test_a_temp_file_that_cannot_be_cleared_stops_the_compaction_and_loses_nothing(self):
        j = aj.Journal(self.home, cap=4000)
        self.fill(j, 80)
        before = j.replay(CHAT)
        tmp = j.path(CHAT) + '.tmp'
        with open(tmp, 'w') as f:
            f.write('stale')
        with mock.patch.object(aj.os, 'remove', lambda p: None):
            written = [j.append(CHAT, {'type': 'text', 'text': f'more-{i:03d}-' + 'x' * 30}) for i in range(40)]
        self.assertTrue(all(written), 'подія записана, навіть коли ущільнення не вдалось')
        self.assertEqual(open(tmp).read(), 'stale')
        self.assertEqual(j.replay(CHAT)[:len(before)], before)
        self.assertGreater(os.path.getsize(j.path(CHAT)), 4000)

    def test_a_symlinked_journal_is_not_followed(self):
        os.makedirs(self.j.dir)
        outside = os.path.join(self.home, 'outside.txt')
        with open(outside, 'w') as f:
            f.write('keep\n')
        os.symlink(outside, self.j.path(CHAT))
        self.assertFalse(self.j.append(CHAT, {'type': 'text', 'text': 'x'}))
        self.assertEqual(open(outside).read(), 'keep\n')

    def test_a_symlinked_temp_file_is_not_written_through(self):
        j = aj.Journal(self.home, cap=4000)
        os.makedirs(j.dir)
        outside = os.path.join(self.home, 'outside.txt')
        with open(outside, 'w') as f:
            f.write('keep\n')
        os.symlink(outside, j.path(CHAT) + '.tmp')
        self.fill(j)
        self.assertEqual(open(outside).read(), 'keep\n')
        self.assertLessEqual(os.path.getsize(j.path(CHAT)), 4000)

    def test_a_bad_event_is_refused_and_the_journal_goes_on(self):
        self.assertFalse(self.j.append(CHAT, {'type': 'text', 'text': {1, 2}}))
        self.assertFalse(self.j.append(CHAT, {'type': 'usage', 'cost': {'amount': float('nan')}}))
        self.assertFalse(self.j.append(CHAT, {'type': 'usage', 'used': float('inf')}))
        self.assertTrue(self.j.append(CHAT, {'type': 'text', 'text': 'ok'}))
        self.assertEqual([e['text'] for e in self.j.replay(CHAT)], ['ok'])

    def test_a_torn_last_line_is_dropped_and_the_next_event_survives(self):
        self.j.append(CHAT, {'type': 'text', 'text': 'one'})
        with open(self.j.path(CHAT), 'a', encoding='utf-8') as f:
            f.write('{"type":"text","te')                  # обрив запису: без переносу рядка
        self.assertTrue(self.j.append(CHAT, {'type': 'text', 'text': 'two'}))
        self.assertEqual([e['text'] for e in self.j.replay(CHAT)], ['one', 'two'])


if __name__ == '__main__':
    unittest.main()
