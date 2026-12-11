"""Журнал подій чату (`app/agent_journal.py`): запис, відтворення, ліміт, видалення."""
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest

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


if __name__ == '__main__':
    unittest.main()
