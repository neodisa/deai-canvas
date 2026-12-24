"""Дані кільця контексту (C1): після стиснення старе число недійсне, після зміни моделі — старий розмір вікна, нульовий `usage` нічого не стирає."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_events  # noqa: E402
import agent_runner  # noqa: E402


class Ring(unittest.TestCase):
    def setUp(self):
        self.out = []
        self.n = agent_events.Normaliser(self.out.append, '/tmp/task', timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home='/nonexistent')

    def init(self, model):
        self.n.feed('line', {'type': 'system', 'subtype': 'init', 'model': model, 'slash_commands': [], 'tools': []})

    def said(self, tokens):
        self.n.feed('line', {'type': 'assistant', 'message': {'content': [], 'usage': {'input_tokens': tokens}}})

    def usage(self, size=None):
        o = {'type': 'result', 'subtype': 'success'}
        if size:
            o['modelUsage'] = {'contextWindow': size}
        self.n.feed('line', o)
        u = [e for e in self.out if e['type'] == 'usage'][-1]
        return u['used'], u['size']

    def test_after_a_compaction_the_old_count_is_gone_until_the_stream_brings_one(self):
        self.said(150000)
        self.assertEqual(self.usage(200000), (150000, 200000))
        self.n.feed('line', {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'manual', 'pre_tokens': 150000}})
        self.assertEqual(self.usage(), (None, 200000))
        self.said(30000)
        self.assertEqual(self.usage(), (30000, 200000))

    def test_another_model_means_another_window(self):
        self.init('claude-sonnet-x')
        self.said(1000)
        self.assertEqual(self.usage(200000), (1000, 200000))
        self.init('claude-sonnet-x')
        self.assertEqual(self.usage(), (1000, 200000))
        self.init('claude-opus-x')
        self.assertEqual(self.usage(), (1000, None))

    def test_the_first_model_named_drops_a_window_measured_without_it(self):
        self.said(1000)
        self.assertEqual(self.usage(200000), (1000, 200000))
        self.init('claude-haiku-x')
        self.assertEqual(self.usage(), (1000, None))

    def test_a_subagent_on_a_bigger_window_does_not_widen_the_ring(self):
        def result(models):
            self.n.feed('line', agent_runner.clean_line({'type': 'result', 'subtype': 'success', 'modelUsage': {m: {'contextWindow': w} for m, w in models.items()}}))
            return [e for e in self.out if e['type'] == 'usage'][-1]['size']
        self.init('claude-main')
        self.said(1000)
        self.assertEqual(result({'claude-main': 200000, 'claude-sub': 1000000}), 200000)
        self.assertEqual(result({'claude-a': 300000, 'claude-b': 400000}), 400000)      # моделі чату нема в переліку: найбільше

    def test_a_usage_of_zeros_is_not_an_empty_context(self):
        self.said(1000)
        self.said(0)
        self.assertEqual(self.usage(200000), (1000, 200000))


if __name__ == '__main__':
    unittest.main()
