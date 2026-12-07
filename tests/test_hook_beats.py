"""Удар «працює» від ХУКІВ агента (0.44, нотатка 342fd36c): пігулка «Агент» показує «працює», поки агент у вікні самого дизайнера
працює над задачею. Хук `prompt` (у клієнта без нього — `start`) пише удар `in_progress` (джерело `hook`), Stop-хук (`/api/autosync`) —
`waiting` чи `done`. Удар хука агента зі Stop-хуком живе довше за удар мода (довгий хід без інструментів), але не вічно; удар несе
простір задачі. Сервер у процесі, тимчасові HOME/DEAI_HOME."""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_state_serve as st  # noqa: E402

serve = st.serve
T0 = 1_000_000.0


def rec(status='in_progress', task='demo', at=T0, **kw):
    return {'task': task, 'phase': 'dev', 'status': status, 'note': '', 'session': 's', 'at': at, **kw}


HOOK = {'source': 'hook', 'stop': True}


class HookTtl(unittest.TestCase):
    def test_hook_in_progress_outlives_the_mod_beat(self):
        gap = serve.CLAUDE_TTL['in_progress'] + 60
        self.assertIsNone(serve.claude_view({'s': rec()}, T0 + gap, 'demo')['state'])
        self.assertEqual(serve.claude_view({'s': rec(**HOOK)}, T0 + gap, 'demo')['state'], 'working')

    def test_hook_in_progress_still_expires(self):
        ttl = serve.CLAUDE_HOOK_TTL
        self.assertEqual(serve.claude_view({'s': rec(**HOOK)}, T0 + ttl - 1, 'demo')['state'], 'working')
        self.assertIsNone(serve.claude_view({'s': rec(**HOOK)}, T0 + ttl + 1, 'demo')['state'])

    def test_a_hook_without_a_stop_hook_keeps_the_short_ttl(self):
        gap = serve.CLAUDE_TTL['in_progress'] + 1                # Gemini, Devin, Cursor, Copilot: гасити нікому — 180 с
        self.assertIsNone(serve.claude_view({'s': rec(source='hook')}, T0 + gap, 'demo')['state'])

    def test_other_hook_statuses_keep_their_ttl(self):
        for status in ('done', 'waiting'):
            ttl = serve.CLAUDE_TTL[status]
            self.assertIsNone(serve.claude_view({'s': rec(status, **HOOK)}, T0 + ttl + 1, 'demo')['state'])

    def test_the_list_for_tabs_uses_the_same_ttl(self):
        gap = serve.CLAUDE_TTL['in_progress'] + 60
        self.assertEqual(serve.claude_views({'s': rec(**HOOK)}, T0 + gap), {'demo': {'state': 'working', 'age_s': gap}})


class SpaceScope(unittest.TestCase):
    """Той самий id задачі в двох просторах (`t1` — звичний): удар одного простору не світить задачу іншого (ревʼю 0.44, №2)."""

    def test_a_beat_of_another_space_does_not_count(self):
        beats = {'a': rec(task='t1', space='sp-a')}
        self.assertEqual(serve.claude_view(beats, T0, 't1', space='sp-a')['state'], 'working')
        self.assertIsNone(serve.claude_view(beats, T0, 't1', space='sp-b')['state'])

    def test_a_beat_without_a_space_counts_everywhere(self):
        beats = {'mod': rec(task='t1')}
        for sp in ('sp-a', 'sp-b', None):
            self.assertEqual(serve.claude_view(beats, T0, 't1', space=sp)['state'], 'working')

    def test_the_freshest_of_own_and_spaceless_wins(self):
        beats = {'a': rec('done', task='t1', space='sp-a', at=T0 + 5), 'mod': rec(task='t1', at=T0)}
        self.assertEqual(serve.claude_view(beats, T0 + 6, 't1', space='sp-a')['state'], 'done')
        self.assertEqual(serve.claude_view(beats, T0 + 6, 't1', space='sp-b')['state'], 'working')

    def test_the_tabs_list_splits_by_space(self):
        beats = {'a': rec(task='t1', space='sp-a'), 'b': rec('waiting', task='t1', space='sp-b', at=T0 + 1), 'mod': rec(task='LIGA-1')}
        self.assertEqual(serve.claude_views(beats, T0 + 2), {'LIGA-1': {'state': 'working', 'age_s': 2}})
        self.assertEqual(serve.claude_views_by_space(beats, T0 + 2),
                         {'sp-a': {'t1': {'state': 'working', 'age_s': 2}}, 'sp-b': {'t1': {'state': 'waiting', 'age_s': 1}}})

    def test_stale_spaces_drop_out_of_the_list(self):
        beats = {'a': rec(task='t1', space='sp-a')}
        self.assertEqual(serve.claude_views_by_space(beats, T0 + serve.CLAUDE_TTL['in_progress'] + 1), {})

    def test_stop_clients_match_the_hooks_we_install(self):
        import agent_clients
        with_stop = {a.id for a in agent_clients.AGENTS
                     if any(getattr(h, 'event', None) == 'Stop' for f in a.files for h in f.records)}
        self.assertEqual(with_stop, set(serve.agent_state.STOP_CLIENTS))


class Beats(st.StateCase):
    def setUp(self):
        super().setUp()
        with serve.CLAUDE_LOCK:
            serve.CLAUDE_BEATS.clear()
        self.addCleanup(serve.CLAUDE_BEATS.clear)

    def beats(self):
        with serve.CLAUDE_LOCK:
            return dict(serve.CLAUDE_BEATS)

    def status(self, task='x'):
        return serve.claude_view(self.beats(), __import__('time').time(), task)

    def stop(self, **body):
        s, out = self.post('/api/autosync', dict({'cwd': self.p_path, 'session_id': 's-1'}, **body))
        self.assertEqual(s, 200, out)

    def test_prompt_records_a_working_beat_for_the_current_task(self):
        self.ctx(session_id='s-1')
        (b,) = self.beats().values()
        self.assertEqual((b['task'], b['status'], b['phase'], b['source'], b['session'], b['space'], b['stop']),
                         ('x', 'in_progress', 'dev', 'hook', 's-1', self.p_id, True))
        self.assertEqual(self.status()['state'], 'working')

    def test_start_alone_is_not_work_for_a_client_with_a_prompt_hook(self):
        for client in ('claude', 'codex', 'gemini', 'devin'):
            self.hook(client, 'start', {'session_id': f's-{client}'})      # відкрили вікно агента — ще не робота (ревʼю 0.44, №1)
        self.assertEqual(self.beats(), {})

    def test_a_prompt_client_without_a_stop_hook_gets_the_short_ttl(self):
        self.hook('gemini', 'prompt', {'session_id': 'g1'})
        (b,) = self.beats().values()
        self.assertNotIn('stop', b)
        self.assertEqual(serve._beat_ttl(b), serve.CLAUDE_TTL['in_progress'])

    def test_the_island_reads_only_its_own_space(self):
        self.ctx(session_id='s-1')
        self.assertEqual(serve.claude_view(self.beats(), __import__('time').time(), 'x', space=self.e_id)['state'], None)
        s, out = self.jget('/api/claude-statuses')
        self.assertEqual(s, 200)
        self.assertEqual(out['tasks'], {})
        self.assertEqual({sp: {k: v['state'] for k, v in m.items()} for sp, m in out['spaces'].items()}, {self.p_id: {'x': 'working'}})

    def test_the_open_tab_task_wins_over_the_current_one(self):
        self.assertEqual(self.view(task='gone'), (204, ''))
        self.ctx()
        (b,) = self.beats().values()
        self.assertEqual(b['task'], 'gone')

    def test_no_task_no_beat(self):
        s, _ = self.hook('claude', 'prompt', {'session_id': 's-e'}, space=self.e_id)
        self.assertEqual(s, 200)
        self.assertEqual(self.beats(), {})

    def test_a_hook_without_a_session_still_records(self):
        self.hook('claude', 'prompt', {'prompt': 'hi'})
        self.assertEqual(self.status()['state'], 'working')

    def test_a_start_only_client_records_on_start(self):
        self.hook('cursor', 'start', {'sessionId': 'c1'})        # старт — записує (у Cursor лише він), але без довгого TTL
        self.assertEqual(self.status()['state'], 'working')
        (b,) = self.beats().values()
        self.assertNotIn('stop', b)

    def test_stop_ends_the_beat_with_done(self):
        self.ctx(session_id='s-1')
        self.stop()
        self.assertEqual(self.status()['state'], 'done')
        self.assertEqual(len(self.beats()), 1)               # той самий ключ: удар переписано, а не додано

    def test_stop_with_an_agent_question_open_is_waiting(self):
        pins = [{'id': 'p1', 'status': 'open', 'text': 'q', 'replies': [{'text': 'Which one?', 'agent': True}]}]
        with open(os.path.join(self.x_dir, '.dc-local-comments.json'), 'w', encoding='utf-8') as f:
            json.dump(pins, f)
        self.addCleanup(os.remove, os.path.join(self.x_dir, '.dc-local-comments.json'))
        self.ctx(session_id='s-1')
        self.stop()
        self.assertEqual(self.status()['state'], 'waiting')

    def test_a_resolved_or_human_last_reply_is_not_waiting(self):
        pins = [{'id': 'p1', 'status': 'resolved', 'replies': [{'text': 'a', 'agent': True}]},
                {'id': 'p2', 'status': 'open', 'replies': [{'text': 'a', 'agent': True}, {'text': 'ok'}]}]
        with open(os.path.join(self.x_dir, '.dc-local-comments.json'), 'w', encoding='utf-8') as f:
            json.dump(pins, f)
        self.addCleanup(os.remove, os.path.join(self.x_dir, '.dc-local-comments.json'))
        self.stop()
        self.assertEqual(self.status()['state'], 'done')

    def test_stop_outside_any_space_records_nothing(self):
        s, _ = self.post('/api/autosync', {'cwd': '/nonexistent/elsewhere', 'session_id': 's-1'})
        self.assertEqual(s, 200)
        self.assertEqual(self.beats(), {})

    def test_the_mod_beat_stays_spaceless(self):
        s, out = self.post('/api/claude-status', {'task': 'x', 'phase': 'design', 'status': 'in_progress', 'session': 'mod-1'})
        self.assertEqual((s, out), (200, {'ok': True}))
        self.assertNotIn('source', self.beats()['mod-1'])
        self.assertNotIn('space', self.beats()['mod-1'])

    def test_the_mcp_heartbeat_carries_the_space_of_its_task(self):
        s, out = self.post('/api/claude-status', {'task': 'x', 'phase': 'design', 'status': 'in_progress', 'session': 'mcp-1'},
                           headers={'X-Canvas-Task': 'x'})
        self.assertEqual((s, out), (200, {'ok': True}))
        self.assertEqual(self.beats()['mcp-1']['space'], self.p_id)

    def test_the_task_prefix_names_the_space_too(self):
        s, out = self.post('/t/x/api/claude-status', {'task': 'x', 'phase': 'design', 'status': 'in_progress', 'session': 'pre-1'})
        self.assertEqual((s, out), (200, {'ok': True}))
        self.assertEqual(self.beats()['pre-1']['space'], self.p_id)

    def test_the_cap_of_50_holds_for_hook_beats(self):
        for i in range(60):
            self.hook('claude', 'prompt', {'session_id': f's-{i}'})
        self.assertLessEqual(len(self.beats()), 50)


if __name__ == '__main__':
    unittest.main()
