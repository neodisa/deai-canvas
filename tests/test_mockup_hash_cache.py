"""`mockup_hash`: відбиток макета не перечитує файли, поки не змінились (шлях, розмір, mtime_ns) — і `gitlab_status` з порожнім `it`
не хешує теку `iterations/` (T2, `docs/feedback/plans/2026-12-01-tab-switch-vcs.md`). Мережі й git тут нема."""
import hashlib
import os
import shutil
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import serve  # noqa: E402


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def reference(src_dir):
    """Відбиток без кешу, записаний незалежно від `serve`: md5 від (відносний шлях + md5 вмісту) по відсортованих файлах."""
    h = hashlib.md5()
    for f in serve._mockup_files(src_dir):
        h.update(os.path.relpath(f, src_dir).encode())
        with open(f, 'rb') as fh:
            h.update(hashlib.md5(fh.read()).hexdigest().encode())
    return h.hexdigest()


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix='mockup-hash-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        serve._hash_cache.clear()
        self.addCleanup(serve._hash_cache.clear)
        self.reads = []
        real = serve._file_hash

        def counting(path):
            self.reads.append(path)
            return real(path)
        p = mock.patch.object(serve, '_file_hash', counting)
        p.start()
        self.addCleanup(p.stop)

    def make(self, name='it1', files=None):
        d = os.path.join(self.tmp, name)
        for rel, text in (files or {'index.html': '<p>1</p>', 'a/b.css': 'x{}'}).items():
            write(os.path.join(d, rel), text)
        return d


class MockupHashCache(Base):
    def test_digest_is_byte_identical_to_the_uncached_one(self):
        d = self.make(files={'index.html': '<p>1</p>', 'a/b.css': 'x{}', 'a/c/d.js': 'let x', 'p.tmp': 'junk'})
        want = reference(d)
        self.assertEqual(serve.mockup_hash(d), want)
        self.assertEqual(serve.mockup_hash(d), want, 'і з кешу')
        self.assertEqual(serve._mockup_digest(d, serve._mockup_files(d)), want)

    def test_a_second_call_with_no_change_reads_no_file(self):
        d = self.make()
        first = serve.mockup_hash(d)
        n = len(self.reads)
        self.assertGreater(n, 0)
        self.assertEqual(serve.mockup_hash(d), first)
        self.assertEqual(len(self.reads), n, 'другий виклик не читав жодного файла')

    def test_a_content_change_with_a_new_size_or_mtime_recomputes(self):
        d = self.make()
        first = serve.mockup_hash(d)
        write(os.path.join(d, 'index.html'), '<p>12345</p>')                 # інший розмір
        n = len(self.reads)
        second = serve.mockup_hash(d)
        self.assertNotEqual(second, first)
        self.assertGreater(len(self.reads), n)
        self.assertEqual(second, reference(d))
        write(os.path.join(d, 'index.html'), '<p>abcde</p>')                 # той самий розмір, інший mtime
        st = os.stat(os.path.join(d, 'index.html'))
        os.utime(os.path.join(d, 'index.html'), ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000))
        self.assertEqual(serve.mockup_hash(d), reference(d))
        self.assertNotEqual(serve.mockup_hash(d), second)

    def test_adding_or_removing_a_file_recomputes(self):
        d = self.make()
        first = serve.mockup_hash(d)
        write(os.path.join(d, 'new.html'), 'n')
        added = serve.mockup_hash(d)
        self.assertNotEqual(added, first)
        self.assertEqual(added, reference(d))
        os.remove(os.path.join(d, 'new.html'))
        self.assertEqual(serve.mockup_hash(d), first)
        self.assertEqual(serve.mockup_hash(d), reference(d))

    def test_a_vanished_file_between_listing_and_stat_is_not_cached(self):
        d = self.make()
        real = os.stat

        def stat(p, *a, **k):
            if str(p).endswith('b.css'):
                raise FileNotFoundError(p)
            return real(p, *a, **k)
        with mock.patch.object(serve.os, 'stat', stat):
            serve.mockup_hash(d)
        self.assertEqual(len(serve._hash_cache), 0)

    def test_cache_false_neither_reads_nor_writes_the_cache(self):
        d = self.make()
        want = reference(d)
        self.assertEqual(serve.mockup_hash(d, cache=False), want)
        self.assertEqual(len(serve._hash_cache), 0, 'нічого не записано')
        serve.mockup_hash(d)
        n = len(self.reads)
        self.assertEqual(serve.mockup_hash(d, cache=False), want)
        self.assertGreater(len(self.reads), n, 'кеш не читається: файли прочитано знову')
        write(os.path.join(d, 'index.html'), '<p>changed!!</p>')
        self.assertEqual(serve.mockup_hash(d, cache=False), reference(d))

    def test_the_pull_path_hashes_its_throwaway_folder_uncached(self):
        with open(os.path.join(os.path.dirname(serve.__file__), 'serve.py'), encoding='utf-8') as f:
            src = f.read()
        self.assertIn("remote_hash = mockup_hash(src, cache=False)", src)

    def test_the_cache_is_lru_bounded_at_64(self):
        self.assertEqual(serve._HASH_CACHE_MAX, 64)
        dirs = [self.make(f'd{i}', {'f.txt': str(i)}) for i in range(serve._HASH_CACHE_MAX + 1)]
        for d in dirs[:64]:
            serve.mockup_hash(d)
        self.assertEqual(len(serve._hash_cache), 64)
        serve.mockup_hash(dirs[0])                       # d0 — найсвіжіший
        serve.mockup_hash(dirs[64])                      # витісняє найдавніший (d1), а не d0
        self.assertEqual(len(serve._hash_cache), 64)
        self.assertIn(os.path.realpath(dirs[0]), serve._hash_cache)
        self.assertNotIn(os.path.realpath(dirs[1]), serve._hash_cache)

    def test_nothing_is_written_to_disk(self):
        d = self.make()
        before = sorted(os.listdir(self.tmp)), sorted(os.listdir(d))
        serve.mockup_hash(d)
        self.assertEqual((sorted(os.listdir(self.tmp)), sorted(os.listdir(d))), before)


class EmptyIterationGuard(Base):
    """`gitlab_status` з порожнім `it`: `_iter_dir(task, '')` — це `<task>/iterations/`, і його відбиток не рахується.

    Мутація-свідок: у `dirty` (`gitlab_status`, `serve.py`) поміняти місцями складники `or` так, щоб `mockup_hash(src)` ішов
    ПЕРШИМ, — тест червоніє (відбиток `iterations/` обчислюється даремно)."""

    def test_an_empty_it_never_hashes_the_iterations_folder(self):
        task_dir = os.path.join(self.tmp, 'task')
        for it in ('it1', 'it2'):
            write(os.path.join(task_dir, 'iterations', it, 'index.html'), it)
        asked = []
        real = serve.mockup_hash

        def spy(d):
            asked.append(os.path.normpath(d))
            return real(d)
        st = {'behind': 0, 'behind_path': 0, 'unpushed': 0, 'on_remote': True, 'web': None, 'label': 'Git'}
        meta = {'gitlab': {}, 'iterations': [{'id': 'it1'}, {'id': 'it2'}]}
        with mock.patch.object(serve, 'mockup_hash', spy), mock.patch.object(serve, '_vcs_call', lambda *a, **k: st):
            out = serve.gitlab_status({'dir': task_dir}, {'path': 'p'}, meta, '', vcs=(None, None, False))
        self.assertTrue(out['configured'])
        self.assertNotIn(os.path.normpath(os.path.join(task_dir, 'iterations')), asked)
        self.assertTrue(out['dirty'])


class Timing(unittest.TestCase):
    """Не перевірка швидкості, а лічильник: прохід по `stat` не читає жодного файла (на відміну від повного відбитка)."""

    def test_the_signature_walk_reads_no_file(self):
        tmp = os.path.realpath(tempfile.mkdtemp(prefix='mockup-hash-'))
        self.addCleanup(shutil.rmtree, tmp, True)
        write(os.path.join(tmp, 'a', 'x.txt'), 'x' * 10)
        with mock.patch.object(serve, '_file_hash', side_effect=AssertionError('читання файла')):
            files = serve._mockup_files(tmp)
            self.assertTrue(serve._mockup_sig(tmp, files))


if __name__ == '__main__':
    unittest.main()
