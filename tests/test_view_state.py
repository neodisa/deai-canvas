"""Звіт вкладки «що відкрито» (`app/view_state.py`, план А підключення агентів): поля, памʼять, «зараз» і «нещодавно»."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import view_state as vs  # noqa: E402

GOOD = {'tab': 'tab_0123456789', 'space': 'p', 'task': 'pay-card', 'it': 'it3', 'page': 'checkout', 'mode': 'layout', 'visible': True}


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


class Clean(unittest.TestCase):
    def test_good_report_keeps_only_known_fields(self):
        self.assertEqual(vs.clean(dict(GOOD, extra='x', text='prompt')), GOOD)

    def test_nulls_allowed_for_space_task_it_page(self):
        rep = dict(GOOD, space=None, task=None, it=None, page=None, mode='home')
        self.assertEqual(vs.clean(rep), rep)

    def test_bad_fields_are_named(self):
        bad = [('tab', 'short'), ('tab', 'x' * 65), ('tab', 'tab 0123456789'), ('space', 'Has Caps'), ('space', 5),
               ('task', '../x'), ('task', ''), ('it', 'it 1'), ('page', 'a/b'), ('page', 'x' * 129), ('mode', 'grid'),
               ('mode', None), ('visible', 'yes'), ('visible', 1)]
        for field, value in bad:
            with self.subTest(field=field, value=value):
                with self.assertRaises(vs.BadView) as cm:
                    vs.clean(dict(GOOD, **{field: value}))
                self.assertEqual(str(cm.exception), field)

    def test_not_an_object(self):
        with self.assertRaises(vs.BadView):
            vs.clean(['tab'])


class Store(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.s = vs.ViewStore(clock=self.clock)

    def rec(self, **kw):
        self.s.record(vs.clean(dict(GOOD, **kw)))

    def test_empty(self):
        self.assertIsNone(self.s.latest())

    def test_now_then_recent_then_forgotten(self):
        self.rec()
        rep, age, now = self.s.latest()
        self.assertEqual((rep['it'], age, now), ('it3', 0, True))
        self.clock.t += vs.NOW_S + 1
        self.assertEqual(self.s.latest()[2], False)
        self.clock.t += vs.RECENT_S
        self.assertIsNone(self.s.latest())

    def test_hidden_tab_is_never_now(self):
        self.rec(visible=False)
        self.assertEqual(self.s.latest()[2], False)

    def test_visible_tab_beats_fresher_hidden_one(self):
        self.rec(tab='tab_visible_1', it='it1')
        self.clock.t += 10
        self.rec(tab='tab_hidden__2', it='it2', visible=False)
        rep, _age, now = self.s.latest()
        self.assertEqual((rep['it'], now), ('it1', True))

    def test_newest_report_of_a_tab_replaces_the_old_one(self):
        self.rec(it='it1')
        self.clock.t += 5
        self.rec(it='it2')
        self.assertEqual(self.s.latest()[0]['it'], 'it2')

    def test_at_most_max_tabs(self):
        for i in range(vs.MAX_TABS + 5):
            self.rec(tab=f'tab_{i:010d}')
            self.clock.t += 1
        self.assertEqual(len(self.s._tabs), vs.MAX_TABS)
        self.assertNotIn('tab_0000000000', self.s._tabs)

    def test_latest_returns_a_copy(self):
        self.rec()
        self.s.latest()[0]['it'] = 'changed'
        self.assertEqual(self.s.latest()[0]['it'], 'it3')


if __name__ == '__main__':
    unittest.main()
