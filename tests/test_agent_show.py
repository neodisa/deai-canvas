"""«Показати дизайнерові місце» (`app/agent_show.py`, план Б): перевірка прохання й памʼять «одне на простір, 10 хвилин»."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_show as ash  # noqa: E402


class Clean(unittest.TestCase):
    def test_minimal(self):
        self.assertEqual(ash.clean({'task': 'x', 'it': 'it2'}),
                         {'task': 'x', 'it': 'it2', 'page': None, 'comment': None, 'selector': None})

    def test_full(self):
        body = {'task': 'pay-card', 'it': 'it3', 'page': 'checkout', 'comment': 'a1b2c3d4', 'selector': 'main > .cta:nth-child(2)',
                'extra': 'ignored'}
        self.assertEqual(ash.clean(body), {k: body[k] for k in ('task', 'it', 'page', 'comment', 'selector')})

    def test_bad_fields(self):
        for body, field in (({'it': 'it1'}, 'task'), ({'task': 'x'}, 'it'), ({'task': '../x', 'it': 'it1'}, 'task'),
                            ({'task': 'x', 'it': 'it 1'}, 'it'), ({'task': 'x', 'it': 'it1', 'page': 'a/b'}, 'page'),
                            ({'task': 'x', 'it': 'it1', 'comment': 'a.b'}, 'comment'),
                            ({'task': 'x', 'it': 'it1', 'selector': ''}, 'selector'),
                            ({'task': 'x', 'it': 'it1', 'selector': 'a\u0007'}, 'selector'),
                            ({'task': 'x', 'it': 'it1', 'selector': 'a\n'}, 'selector'),
                            ({'task': 'x', 'it': 'it1', 'selector': 'a' * 301}, 'selector'),
                            ({'task': 'x', 'it': 'it1', 'selector': 5}, 'selector'), ({'task': 1, 'it': 'it1'}, 'task')):
            with self.subTest(body=body):
                with self.assertRaises(ash.BadShow) as cm:
                    ash.clean(body)
                self.assertEqual(str(cm.exception), field)


class Store(unittest.TestCase):
    def setUp(self):
        self.now = [100.0]
        self.store = ash.ShowStore(clock=lambda: self.now[0])

    def test_one_per_space(self):
        a = self.store.put('p', {'task': 'x', 'it': 'it1'})
        b = self.store.put('p', {'task': 'x', 'it': 'it2'})
        self.store.put('q', {'task': 'y', 'it': 'it1'})
        self.assertGreater(b, a)
        self.assertEqual(self.store.get('p'), {'task': 'x', 'it': 'it2', 'id': b})
        self.assertEqual(self.store.get('q')['task'], 'y')
        self.assertIsNone(self.store.get('none'))

    def test_expires(self):
        self.store.put('p', {'task': 'x', 'it': 'it1'})
        self.now[0] += ash.TTL_S
        self.assertIsNotNone(self.store.get('p'))
        self.now[0] += 1
        self.assertIsNone(self.store.get('p'))

    def test_get_is_a_copy(self):
        self.store.put('p', {'task': 'x', 'it': 'it1'})
        self.store.get('p')['task'] = 'changed'
        self.assertEqual(self.store.get('p')['task'], 'x')


if __name__ == '__main__':
    unittest.main()


class Restart(unittest.TestCase):
    def test_numbers_grow_across_a_restart(self):
        # Ревʼю плану Б: вкладка памʼятає показані номери; лічильник з 1 після перезапуску канваса мовчки глушив би нові прохання.
        before = ash.ShowStore(wall=lambda: 1000.0)
        old = [before.put('p', {'task': 'x', 'it': 'it1'}) for _ in range(3)]
        self.assertEqual(old, sorted(set(old)))
        after = ash.ShowStore(wall=lambda: 1005.0)
        self.assertGreater(after.put('p', {'task': 'x', 'it': 'it1'}), max(old))
        self.assertIsInstance(old[0], int)
