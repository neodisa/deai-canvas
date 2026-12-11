"""Реєстр очікувань і секрет мосту дозволів (`app/agent_bridge.py`)."""
import os
import sys
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_bridge as ab  # noqa: E402

DENY = {'behavior': 'deny', 'message': 'stopped'}


class WaitsTest(unittest.TestCase):
    def test_create_wait_answer(self):
        w = ab.Waits()
        item = w.open('permission', {'x': 1}, DENY)
        box = {}
        t = threading.Thread(target=lambda: box.update(b=item.wait(5)))
        t.start()
        self.assertEqual([p.key for p in w.pending()], [item.key])
        self.assertIs(w.get(item.key, 'permission'), item)
        self.assertIsNone(w.get(item.key, 'ask'))
        self.assertTrue(w.answer(item.key, {'behavior': 'allow'}))
        t.join(5)
        self.assertEqual(box['b'], {'behavior': 'allow'})
        self.assertEqual(w.pending(), [])
        self.assertFalse(w.answer(item.key, {'behavior': 'allow'}), 'відповісти двічі не можна')

    def test_keys_are_unique(self):
        w = ab.Waits()
        self.assertEqual(len({w.open('permission', {}, DENY).key for _ in range(5)}), 5)

    def test_cancel_answers_every_open_ask_with_the_denial(self):
        w = ab.Waits()
        items = [w.open('permission', {}, DENY), w.open('ask', {}, DENY)]
        out = []
        threads = [threading.Thread(target=lambda i=i: out.append(i.wait(5))) for i in items]
        for t in threads:
            t.start()
        got = w.cancel_all(DENY)
        for t in threads:
            t.join(5)
        self.assertEqual((len(got), out), (2, [DENY, DENY]))
        self.assertEqual(w.pending(), [])

    def test_wait_has_no_timeout_of_its_own(self):
        w = ab.Waits()
        item = w.open('permission', {}, DENY)
        self.assertIsNone(item.wait(0.05))               # тайм-аут виклику (лише в тестах); сам запит лишається відкритим
        self.assertEqual(len(w.pending()), 1)

    def test_a_wait_without_a_limit_outlasts_a_slow_designer(self):
        w = ab.Waits()
        item = w.open('permission', {}, DENY)
        box = {}
        t = threading.Thread(target=lambda: box.update(b=item.wait()))
        t.start()
        threading.Timer(0.4, w.answer, (item.key, {'behavior': 'allow'})).start()
        t.join(5)
        self.assertEqual(box.get('b'), {'behavior': 'allow'})

    def test_a_closed_registry_answers_new_asks_at_once_until_it_is_reopened(self):
        w = ab.Waits()
        w.cancel_all(DENY, close=True)
        item = w.open('permission', {}, DENY)
        self.assertEqual(item.wait(0.05), DENY)
        self.assertEqual(w.pending(), [])
        w.reopen()
        self.assertIsNone(w.open('permission', {}, DENY).wait(0.01))


class SecretTest(unittest.TestCase):
    def test_new_check_revoke(self):
        s = ab.Secret()
        self.assertFalse(s.check('x'))
        a = s.new()
        self.assertGreaterEqual(len(a), 32)
        self.assertTrue(s.check(a))
        for bad in (None, '', a[:-1], a + 'x', 5, a.upper()):
            self.assertFalse(s.check(bad), bad)
        b = s.new()
        self.assertNotEqual(a, b)
        self.assertFalse(s.check(a))
        s.revoke()
        self.assertFalse(s.check(b))

    def test_a_non_ascii_guess_is_refused_not_an_exception(self):
        s = ab.Secret()
        s.new()
        self.assertFalse(s.check('хибний'))


if __name__ == '__main__':
    unittest.main()
