"""Зіпсований файл локальних пінів — «не прочитати», а не «пінів нема», і його байти не губляться при записі поверх."""
import glob
import hashlib
import json
import os
import stat
import subprocess
import sys
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_http as hh  # noqa: E402
import agent_counts  # noqa: E402
import serve  # noqa: E402

setUpModule, tearDownModule = hh.setUpModule, hh.tearDownModule

URL = '/t/a/api/local-comments'
BOM = b'\xef\xbb\xbf'
BROKEN = [b'[{"id": "one"}, {"id": "tw', b'{"id": "one"}', b'\xff\xfe[]', b'']


class Damaged(hh.Http):
    def setUp(self):
        super().setUp()
        self.path = os.path.join(self.a_dir, agent_counts.LOCAL_FILE)
        self._clean()
        self.addCleanup(self._clean)

    def _clean(self):
        for f in glob.glob(os.path.join(self.a_dir, '.dc-local-comments*')):
            os.rmdir(f) if os.path.isdir(f) else os.remove(f)

    def put(self, raw):
        with open(self.path, 'wb') as f:
            f.write(raw)

    def raw(self, path=None):
        with open(path or self.path, 'rb') as f:
            return f.read()

    def copies(self):
        return sorted(glob.glob(os.path.join(self.a_dir, '.dc-local-comments.broken-*')))

    def copy_path(self, raw):
        return os.path.join(self.a_dir, f'.dc-local-comments.broken-{hashlib.md5(raw).hexdigest()[:8]}.json')

    def test_a_damaged_file_is_unreadable_and_not_empty(self):
        for raw in BROKEN:
            self.put(raw)
            st, d = self.call('GET', URL)
            self.assertEqual((st >= 300, d.get('error'), 'comments' in d), (True, 'unreadable', False), raw)
            self.assertEqual(d['rev'], hashlib.md5(raw).hexdigest())
            self.assertEqual((self.raw(), self.copies()), (raw, []))

    def test_a_bom_is_no_damage_and_a_write_leaves_none(self):
        self.put(BOM + b'[{"id": "one"}]')
        st, d = self.call('GET', URL)
        self.assertEqual((st, d.get('comments')), (200, [{'id': 'one'}]))
        self.assertEqual(self.call('POST', URL, {'comments': [{'id': 'two'}], 'rev': d['rev']})[0], 200)
        self.assertEqual((self.raw()[:1], self.copies()), (b'[', []))

    def test_a_bom_is_read_and_not_written_back_by_the_readers_beside_the_server(self):
        self.put(BOM + b'[{"id": "one"}]')
        task = {'dir': self.a_dir}
        self.assertEqual(agent_counts.read_local_checked(task), [{'id': 'one'}])
        agent_counts.edit_local(task, lambda data: data.append({'id': 'two'}) or True)
        self.assertEqual(self.raw()[:1], b'[')
        self.assertEqual([p['id'] for p in agent_counts.read_local(task)], ['one', 'two'])

    def test_a_save_over_a_damaged_file_keeps_its_bytes_beside_it_once(self):
        raw = BROKEN[0]
        self.put(raw)
        os.chmod(self.path, 0o640)
        for i in (1, 2):
            self.put(raw)
            self.assertEqual(self.call('POST', URL, {'comments': [{'id': f'n{i}'}]})[0], 200)
        self.assertEqual(self.copies(), [self.copy_path(raw)])
        self.assertEqual(self.raw(self.copies()[0]), raw)
        self.assertEqual(stat.S_IMODE(os.stat(self.copies()[0]).st_mode), 0o640)
        self.assertEqual(json.loads(self.raw()), [{'id': 'n2'}])

    def test_a_read_names_the_kept_copies_and_a_repeat_of_the_same_bytes_is_news(self):
        self.put(b'[]')
        self.assertNotIn('broken', self.call('GET', URL)[1])
        marks = []
        for _ in (1, 2):
            self.put(BROKEN[0])
            self.call('POST', URL, {'comments': []})
            marks.append(self.call('GET', URL)[1]['broken'])
            time.sleep(0.02)
        self.assertEqual((len(marks[0]), len(marks[1])), (1, 1))
        self.assertNotEqual(marks[0], marks[1])

    def test_a_list_with_junk_is_served_as_it_is(self):
        self.put(b'[{"id": "one"}, null, 5]')
        self.assertEqual(self.call('GET', URL)[1]['comments'], [{'id': 'one'}, None, 5])

    def test_comments_nested_in_the_list_are_damage_and_are_kept(self):
        for raw in (b'[[{"id": "a"}, {"id": "b"}]]', b'[{"id": "a"}, [{"id": "b"}]]', b'[{"id": "a"}, "b"]', b'[[[]]]'):
            self._clean()
            self.put(raw)
            st, d = self.call('GET', URL)
            self.assertEqual((st, d.get('error')), (503, 'unreadable'), raw)
            self.assertIsNone(agent_counts.read_local_checked({'dir': self.a_dir}), raw)
            with self.assertRaises(ValueError):
                agent_counts.edit_local({'dir': self.a_dir}, lambda data: True)
            self.assertEqual(self.call('POST', URL, {'comments': [{'id': 'd'}], 'rev': d['rev']})[0], 200)
            self.assertEqual(self.raw(self.copy_path(raw)), raw)

    def test_junk_that_carries_no_words_leaves_the_comments_readable(self):
        self.put(b'[{"id": "a"}, null, 0, 7, false, true, "", []]')
        self.assertEqual(self.call('GET', URL)[0], 200)
        self.assertEqual(agent_counts.read_local_checked({'dir': self.a_dir}), [{'id': 'a'}])
        agent_counts.edit_local({'dir': self.a_dir}, lambda data: True)

    @unittest.skipIf(getattr(os, 'geteuid', lambda: 0)() == 0, 'root reads anything')
    def test_a_file_that_cannot_be_opened_is_unreadable_and_not_empty(self):
        self.put(b'[{"id": "one"}]')
        os.chmod(self.path, 0)
        self.addCleanup(os.chmod, self.path, 0o600)
        st, d = self.call('GET', URL)
        self.assertEqual((st, d), (503, {'error': 'unreadable', 'rev': ''}))

    def test_the_tab_badge_reads_a_file_with_a_bom(self):
        self.put(BOM + b'[{"id": "one", "replies": [{"id": "r1", "agent": true}]}]')
        self.assertEqual([x['id'] for x in serve.local_agent_news(self.path)], ['r1'])

    def test_the_copy_is_as_private_as_the_file(self):
        self.put(BROKEN[0])
        self.assertEqual(self.call('POST', URL, {'comments': []})[0], 200)
        name = os.path.basename(self.copy_path(BROKEN[0]))
        self.assertTrue(serve._is_tool_junk(name))                    # не в ітерацію, не в превʼю, не в публікацію
        if not os.path.isdir(os.path.join(self.a_dir, '.git')):
            subprocess.run(['git', 'init', '-q'], cwd=self.a_dir, check=True)
        ignored = subprocess.run(['git', '-c', 'core.excludesFile=/dev/null', 'check-ignore', '-q', name], cwd=self.a_dir)
        self.assertEqual(ignored.returncode, 0)

    def test_without_the_copy_the_save_is_refused_and_the_damaged_file_stays(self):
        raw = BROKEN[0]
        self.put(raw)
        os.mkdir(self.copy_path(raw))                                 # на місці копії — тека: записати нікуди
        st, d = self.call('POST', URL, {'comments': [{'id': 'new'}], 'rev': hashlib.md5(raw).hexdigest()})
        self.assertEqual((st >= 300, d.get('ok'), self.raw()), (True, False, raw))


if __name__ == '__main__':
    unittest.main()
