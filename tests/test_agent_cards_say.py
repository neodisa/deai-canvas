"""`cards/say`: слова дизайнера картці — одна операція сервера (запис репліки, відкриття коментаря, віддача). Контракт — «26.12, 05:50»."""
import json
import os
import sys
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_hub as th  # noqa: E402
import test_agent_http as hh  # noqa: E402
import test_agent_cards_hub as ch  # noqa: E402
import agent_batch  # noqa: E402
import agent_cards  # noqa: E402
import agent_counts  # noqa: E402
import agent_hub  # noqa: E402

setUpModule, tearDownModule = hh.setUpModule, hh.tearDownModule

A = 'local:c-1'
ID, ID2 = 'say-00000001', 'say-00000002'


class Base(ch.Base):
    """Піни — справжній файл задачі: заглушка канваса читає й пише його тим самим кодом, що й канвас."""

    def hub_with_file(self, pins=None, way=None, scenario='turn_text', **kw):
        hub = self.make(scenario, **kw)
        host, self.fail_writes = self.host, 0
        if way:
            host.ways['s'] = way
        self.task = {'dir': host.task_dir('s', 't')}
        self.path = os.path.join(self.task['dir'], agent_counts.LOCAL_FILE)
        self.put(pins if pins is not None else [self.one()])
        host.read_pins = lambda space, task: agent_counts.read_local(self.task)
        host.read_pins_checked = lambda space, task: None if getattr(host, 'unreadable', False) else agent_counts.read_local_checked(self.task)

        def edit(space, task, change):
            if self.fail_writes:
                self.fail_writes -= 1
                raise OSError('disk')
            return agent_counts.edit_local(self.task, change)
        host.edit_pins = edit
        return hub

    @staticmethod
    def one(**more):
        return dict({'id': 'c-1', 'text': 'fix', 'status': 'open', 'replies': [], 'meta': {'seq': 1}}, **more)

    def put(self, data):
        with open(self.path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)

    def saved(self):
        with open(self.path, encoding='utf-8') as f:
            return json.load(f)

    def texts(self):
        return [(r.get('id'), r['text']) for r in self.saved()[0].get('replies', [])]

    def say(self, text='ще трохи', say_id=ID, card=A, author='Оля', **kw):
        return self.hub.say('s', 't', card, text, say_id, author, **kw)


class Say(Base):
    def test_a_question_in_the_thread_is_answered_with_a_reply_and_the_card_goes(self):
        self.hub_with_file([self.one(replies=[{'id': 'q', 'text': 'який?', 'agent': True}])])
        out = self.say()
        self.assertEqual((out['said'], [t['card'] for t in out['turns']]), ('reply', [A]))
        reply = self.saved()[0]['replies'][-1]
        self.assertEqual((reply['id'], reply['text'], reply['author'], sorted(reply)), (ID, 'ще трохи', 'Оля', ['author', 'id', 'text', 'ts']))
        self.assertRegex(reply['ts'], r'^\d\d\.\d\d\.\d{4} \d\d:\d\d$')
        with open(self.path, encoding='utf-8') as f:
            self.assertIn('\n {\n  "id"', f.read())                   # indent=1, як у канваса
        self.assertEqual(self.rows()[A].get('typed') or [], [])

    def test_an_open_card_gets_a_note_and_nothing_in_the_thread(self):
        self.hub_with_file()
        out = self.say()
        self.assertEqual((out['said'], len(out['turns']), self.texts()), ('note', 1, []))
        self.assertTrue(self.all_over())

    def test_outside_always_writes_a_reply_and_hands_over(self):
        self.hub_with_file(way='outside')
        out = self.say()
        self.assertEqual((out['said'], out['handed'], self.texts()), ('reply', [A], [(ID, 'ще трохи')]))

    def test_a_resolved_comment_is_reopened_in_both_cases_with_all_its_fields(self):
        closed = dict(status='resolved', resolvedV=3, resolveReason='done', resolvedAt=5, meta={'seq': 1, 'resolvedAt': 7})
        for way, said in ((None, 'note'), ('outside', 'reply')):
            self.hub_with_file([self.one(**closed)], way=way)
            self.assertEqual(self.say()['said'], said)
            pin = self.saved()[0]
            self.assertEqual((pin['status'], pin['resolvedV'], pin['resolveReason'], pin['meta'], 'resolvedAt' in pin), ('open', None, None, {'seq': 1}, False), way)

    def test_refused_before_writing_leaves_the_file_as_it_was(self):
        def refused(code, pins=None, way=None, prepare=None, **kw):
            self.hub_with_file(pins or [self.one(status='resolved')], way=way)
            if prepare:
                prepare()
            before = open(self.path, 'rb').read()
            self.refused(lambda: self.say(**kw), code)
            self.assertEqual(open(self.path, 'rb').read(), before, code)
        refused('bad-card', card='c-1')
        refused('bad-request', say_id='short')
        refused('bad-request', say_id='з пробілом ні')
        refused('bad-request', text='  \n ')
        refused('note-too-long', text='n' * 20001)
        refused('bad-config', mode='root')
        refused('no-card', card='local:ghost')
        refused('updating', prepare=lambda: setattr(self.hub, '_updating', True))
        refused('runtime-not-ready', way='inside', prepare=lambda: setattr(self.runtime, 'ready', False))
        refused('pins-unreadable', prepare=lambda: setattr(self.host, 'unreadable', True))

    def test_room_for_the_words_is_checked_before_the_comment_is_reopened(self):
        self.hub_with_file()
        self.say('a' * 15000)
        self.assertTrue(self.all_over())
        self.put([self.one(status='resolved')])
        with mock.patch.object(self.hub.index, 'cards', return_value={A: {'typed': ['a' * 15000]}}):
            self.refused(lambda: self.say('b' * 6000, ID2), 'note-too-long')
        self.assertEqual(self.saved()[0]['status'], 'resolved')

    def test_odd_files(self):
        self.hub_with_file()
        self.put({'not': 'a list'})
        self.refused(self.say, 'pins-unreadable')
        self.hub_with_file([{'id': 'c-1', 'text': 'fix', 'status': 'open'}, 7], way='outside')
        self.say()
        self.assertEqual((self.texts(), self.saved()[1]), ([(ID, 'ще трохи')], 7))
        self.hub_with_file([self.one(replies=[{'text': 'стара', 'agent': True}, 'junk'])], way='outside')
        self.say()
        self.assertEqual([r if isinstance(r, str) else r['text'] for r in self.saved()[0]['replies']], ['стара', 'junk', 'ще трохи'])

    def test_the_same_id_again_writes_nothing_after_each_failure(self):
        # запис не вдався: нічого не віддано, повтор пише один раз
        self.hub_with_file(way='outside')
        self.fail_writes = 1
        self.refused(self.say, 'pin-unsaved')
        self.assertEqual((self.texts(), self.store().handed()), ([], []))
        self.say()
        self.assertEqual(self.texts(), [(ID, 'ще трохи')])
        # віддача впала після запису: повтор не пише вдруге, а віддає
        self.hub_with_file(way='outside')
        with mock.patch.object(self.hub, 'send_cards', side_effect=agent_hub.HubError('way-changed')):
            self.refused(self.say, 'way-changed')
        out = self.say()
        self.assertEqual((out['said'], out['handed'], self.texts()), ('reply', [A], [(ID, 'ще трохи')]))
        # усе вдалось, відповідь загубилась: повтор
        self.assertEqual(self.texts() + [self.say()['said']], [(ID, 'ще трохи'), 'reply'])

    def test_a_repeated_note_is_not_given_to_the_agent_twice(self):
        self.hub_with_file()
        first = self.say()
        with mock.patch.object(self.hub, 'send_cards') as send:
            self.assertEqual(self.say(), first)
        send.assert_not_called()

    def test_a_note_the_card_did_not_take_is_not_remembered(self):
        self.hub_with_file()
        refused = {'turns': [], 'handed': [], 'skipped': {A: 'busy'}, 'kept': {}}
        with mock.patch.object(self.hub, 'send_cards', return_value=refused):
            self.assertEqual(self.say()['skipped'], {A: 'busy'})
        out = self.say()
        self.assertEqual(([t['card'] for t in out['turns']], out['skipped']), ([A], {}))

    def test_a_repeated_reply_does_not_hand_the_card_over_again(self):
        for way in (None, 'outside'):
            self.hub_with_file([self.one(replies=[{'id': 'q', 'text': '?', 'agent': True}])], way=way)
            first = self.say()
            with mock.patch.object(self.hub, 'send_cards') as send:
                self.assertEqual(self.say(), first)
            send.assert_not_called()

    def test_a_card_finished_meanwhile_is_not_started_a_second_time(self):
        self.hub_with_file([self.one(replies=[{'id': 'q', 'text': '?', 'agent': True}])])
        first = self.say()
        turn = first['turns'][0]['id']
        self.assertTrue(th.wait_for(lambda: self.turn_state('s', 't', turn) not in ('queued', 'running')))
        before = len(self.hub.store(self.task['dir']).snapshot()['turns'])
        self.assertEqual(self.say(), first)
        self.assertEqual(len(self.hub.store(self.task['dir']).snapshot()['turns']), before)

    def test_after_a_restart_a_reply_already_in_the_thread_is_a_success_while_the_card_is_on_its_way(self):
        written = [{'id': ID, 'text': 'ще трохи'}]
        self.hub_with_file([self.one(replies=list(written))], scenario='long_perm')
        self.working(A)
        out = self.say()
        self.assertEqual((out['said'], out['skipped'], self.texts()), ('reply', {}, [(ID, 'ще трохи')]))
        self.hub_with_file(way='outside')
        self.say()
        self.hub._say_done.clear()                                    # рестарт: памʼяті нема
        self.assertEqual(self.say()['skipped'], {})

    def test_a_new_reply_to_a_card_on_its_way_still_says_it_was_not_handed_over_again(self):
        self.hub_with_file(way='outside')
        self.say()
        self.assertEqual(self.say(say_id=ID2)['skipped'], {A: 'handed'})

    def closed(self):
        d = self.saved()
        d[0]['status'] = 'resolved'
        self.put(d)

    def test_a_retry_reopens_the_comment_closed_after_the_reply_was_written(self):
        self.hub_with_file([self.one(replies=[{'id': 'q', 'text': '?', 'agent': True}])])
        with mock.patch.object(self.hub, 'send_cards', side_effect=agent_hub.HubError('way-changed')):
            self.refused(self.say, 'way-changed')
        self.closed()
        out = self.say()
        self.assertEqual((out['said'], [t['card'] for t in out['turns']], self.saved()[0]['status'], self.texts()[1:]), ('reply', [A], 'open', [(ID, 'ще трохи')]))

    def test_unreadable_cards_outside_are_refused_before_writing(self):
        self.hub_with_file([self.one(status='resolved')], way='outside')
        with open(os.path.join(self.task['dir'], agent_cards.CARDS_FILE), 'w', encoding='utf-8') as f:
            f.write('{broken')
        self.refused(self.say, 'cards-unreadable')
        self.assertEqual((self.saved()[0]['status'], self.texts()), ('resolved', []))

    def test_a_way_changed_after_the_decision_says_so(self):
        for first, then in ((None, 'outside'), ('outside', 'inside')):
            self.hub_with_file(way=first)
            real = self.hub.send_cards

            def late(*a, **kw):
                self.host.ways['s'] = then
                return real(*a, **kw)
            with mock.patch.object(self.hub, 'send_cards', side_effect=late):
                self.refused(self.say, 'way-changed')

    def test_one_card_does_not_wait_behind_another(self):
        self.hub_with_file()
        gate, started = threading.Event(), threading.Event()

        def read(space, task):
            started.set()
            gate.wait(5)
            return ([{'id': 't-1', 'text': 'x', 'status': 'open'}], True)
        self.host.read_team = read

        def team():
            try:
                self.say(card='team:t-1', say_id=ID2)
            except agent_hub.HubError:
                pass
        other = threading.Thread(target=team)
        other.start()
        self.assertTrue(started.wait(5))
        done = threading.Thread(target=self.say)
        done.start()
        done.join(2)
        waited = done.is_alive()
        gate.set()
        other.join(10)
        done.join(10)
        self.assertFalse(waited)

    def test_a_lone_surrogate_is_replaced(self):
        for way in (None, 'outside'):
            self.hub_with_file(way=way)
            self.say('a\ud800b', author='x\udfff')
            if way:
                self.assertEqual((self.saved()[0]['replies'][-1]['text'], self.saved()[0]['replies'][-1]['author']), ('a\ufffdb', 'x\ufffd'))
            else:
                self.assertEqual(self.rows()[A]['typed'], ['a\ufffdb'])
        self.hub_with_file()
        self.hub.send_cards('s', 't', [A], note='c\udc00')
        self.assertEqual(self.rows()[A]['typed'], ['c\ufffd'])

    def test_the_same_id_with_other_words_is_refused(self):
        self.hub_with_file()
        self.say('first')
        self.refused(lambda: self.say('second'), 'bad-request')
        self.assertEqual(self.rows()[A]['typed'], ['first'])
        self.hub_with_file(way='outside')
        self.say('first')
        self.hub._say_done.clear()
        self.closed()
        self.refused(lambda: self.say('second'), 'bad-request')
        self.assertEqual((self.saved()[0]['status'], self.texts()), ('resolved', [(ID, 'first')]))

    def test_a_team_card_is_remembered(self):
        self.hub_with_file()
        taken = {'turns': [{'card': 'team:t-1'}], 'handed': [], 'skipped': {}, 'kept': {}}
        with mock.patch.object(self.hub, 'send_cards', return_value=taken) as send:
            self.assertEqual(self.say(card='team:t-1'), self.say(card='team:t-1'))
        self.assertEqual((send.call_count, self.texts()), (1, []))

    def test_a_comment_gone_between_read_and_write_hands_nothing_over(self):
        self.hub_with_file()
        real = self.host.edit_pins

        def edit(space, task, change):
            self.put([])
            return real(space, task, change)
        self.host.edit_pins = edit
        with mock.patch.object(self.hub, 'send_cards') as send:
            self.refused(self.say, 'no-card')
        send.assert_not_called()

    def test_a_file_broken_between_read_and_write_is_unreadable(self):
        self.hub_with_file()

        def edit(space, task, change):
            raise ValueError('broken')
        self.host.edit_pins = edit
        self.refused(self.say, 'pins-unreadable')

    def test_the_memory_is_bounded(self):
        self.hub_with_file()
        taken = {'skipped': {}}
        for n in range(agent_hub.SAID_KEPT + 5):
            self.hub._said_once('s', 't', A, f'say-{n:08d}', 'x', taken)
        self.assertEqual(len(self.hub._say_done), agent_hub.SAID_KEPT)

    def test_the_same_word_typed_twice_is_written_twice(self):
        self.hub_with_file(way='outside')
        self.say('ні')
        self.say('ні', ID2)
        self.assertEqual(self.texts(), [(ID, 'ні'), (ID2, 'ні')])

    def test_two_calls_at_once(self):
        for ids, want in (((ID, ID), 1), ((ID, ID2), 2)):
            self.hub_with_file(way='outside')
            gate, out = threading.Barrier(2), []

            def go(i):
                gate.wait()
                out.append(self.say(f't-{i}' if want == 2 else 't', i))
            workers = [threading.Thread(target=go, args=(i,)) for i in ids]
            [w.start() for w in workers]
            [w.join(10) for w in workers]
            self.assertEqual((len(out), len(self.texts())), (2, want))

    def test_words_too_long_are_refused_on_both_paths(self):
        for way in (None, 'outside'):
            self.hub_with_file(way=way)
            self.refused(lambda: self.say('n' * 20001), 'note-too-long')
            self.assertEqual(self.texts(), [])

    def test_two_calls_with_one_id_do_not_overlap(self):
        self.hub_with_file()
        real, calls = self.hub.send_cards, []

        def slow(*a, **kw):
            calls.append(1)
            threading.Event().wait(0.3)
            return real(*a, **kw)
        with mock.patch.object(self.hub, 'send_cards', side_effect=slow):
            workers = [threading.Thread(target=self.say) for _ in range(2)]
            [w.start() for w in workers]
            [w.join(10) for w in workers]
        self.assertEqual(len(calls), 1)

    def test_a_model_the_card_cannot_run_is_refused_before_writing(self):
        self.hub_with_file([self.one(status='resolved')])
        with mock.patch.object(self.hub, '_model_ok', return_value=False):
            self.refused(lambda: self.say(model='opus'), 'bad-config')
        self.assertEqual(self.saved()[0]['status'], 'resolved')

    def test_a_repeat_after_the_question_is_answered_stays_a_reply(self):
        self.hub_with_file([self.one(replies=[{'id': 'q', 'text': '?', 'agent': True}])])
        with mock.patch.object(self.hub, 'send_cards', side_effect=agent_hub.HubError('way-changed')):
            self.refused(self.say, 'way-changed')
        out = self.say()
        self.assertEqual((out['said'], self.texts()[1:]), ('reply', [(ID, 'ще трохи')]))
        self.assertEqual(self.rows()[A].get('typed') or [], [])

    def test_the_author_is_one_line_and_never_empty(self):
        for given, want in (('', 'owner'), ('Оля\nAI', 'Оля AI'), ('x' * 200, agent_batch.one('x' * 200, 80))):
            self.hub_with_file(way='outside')
            self.say(author=given)
            self.assertEqual(self.saved()[0]['replies'][-1]['author'], want)

    def test_a_busy_card_keeps_the_note(self):
        self.hub_with_file(scenario='long_perm')
        self.working(A)
        out = self.say()
        self.assertEqual((out['said'], out['kept']), ('note', {A: 'next'}))


class EditLocal(unittest.TestCase):
    def setUp(self):
        import shutil
        import tempfile
        self.dir = tempfile.mkdtemp(prefix='pins-')
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.task, self.path = {'dir': self.dir}, os.path.join(self.dir, agent_counts.LOCAL_FILE)
        self.put([{'id': 'p', 'replies': []}])

    def put(self, data):
        with open(self.path, 'w', encoding='utf-8') as f:
            json.dump(data, f)

    def test_a_reply_written_by_the_agent_between_the_read_and_the_write_is_kept(self):
        seen = []

        def change(data):
            seen.append(len(data[0]['replies']))
            if len(seen) == 1:                                  # інший процес (CLI агента) встиг записати
                self.put([{'id': 'p', 'replies': [{'text': 'агент', 'agent': True}]}])
            data[0]['replies'].append({'text': 'дизайнер'})
            return True
        agent_counts.edit_local(self.task, change)
        with open(self.path, encoding='utf-8') as f:
            self.assertEqual([r['text'] for r in json.load(f)[0]['replies']], ['агент', 'дизайнер'])
        self.assertEqual(seen, [0, 1])

    def test_nothing_to_change_writes_nothing_and_a_file_that_keeps_moving_is_an_error(self):
        before = os.stat(self.path).st_mtime_ns
        agent_counts.edit_local(self.task, lambda data: False)
        self.assertEqual(os.stat(self.path).st_mtime_ns, before)
        n = []

        def moving(data):
            n.append(1)
            self.put([{'id': 'p', 'n': len(n)}])
            return True
        with self.assertRaises(OSError):
            agent_counts.edit_local(self.task, moving)

    def test_not_a_list_is_an_error(self):
        self.put({})
        with self.assertRaises(ValueError):
            agent_counts.edit_local(self.task, lambda data: True)


class Lock(unittest.TestCase):
    def test_two_edits_do_not_overlap_and_a_post_waits_for_an_edit(self):
        import shutil
        import tempfile
        folder = tempfile.mkdtemp(prefix='pins-')
        self.addCleanup(shutil.rmtree, folder, True)
        with open(os.path.join(folder, agent_counts.LOCAL_FILE), 'w', encoding='utf-8') as f:
            json.dump([], f)
        inside, gate = threading.Event(), threading.Event()

        def first(data):
            inside.set()
            gate.wait(5)
            data.append(1)
            return True
        entered = []
        a = threading.Thread(target=lambda: agent_counts.edit_local({'dir': folder}, first))
        a.start()
        self.assertTrue(inside.wait(5))
        b = threading.Thread(target=lambda: agent_counts.edit_local({'dir': folder}, lambda d: entered.append(1) or d.append(2) or True))
        b.start()
        b.join(0.3)
        early = list(entered)
        gate.set()
        a.join(5)
        b.join(5)
        with open(os.path.join(folder, agent_counts.LOCAL_FILE), encoding='utf-8') as f:
            self.assertEqual((early, json.load(f)), ([], [1, 2]))


class Host(unittest.TestCase):
    def test_edit_pins_without_a_task_is_not_written(self):
        import agent_host
        host = agent_host.CanvasHost.__new__(agent_host.CanvasHost)
        host.task = lambda space, task: None
        with self.assertRaises(OSError):
            host.edit_pins('s', 't', lambda data: True)


class Route(hh.Http):
    def test_the_pins_file_says_its_revision_and_a_stale_post_writes_nothing(self):
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        url = '/t/a/api/local-comments'
        self.addCleanup(lambda: os.path.exists(path) and os.remove(path))
        if os.path.exists(path):
            os.remove(path)
        st, d = self.call('GET', url)
        self.assertEqual((st, d), (200, {'comments': [], 'rev': ''}))
        st, d = self.call('POST', url, {'comments': [{'id': 'a'}], 'rev': ''})
        self.assertEqual(st, 200)
        rev = self.call('GET', url)[1]['rev']
        self.assertTrue(rev)
        st, d = self.call('POST', url, {'comments': [{'id': 'b'}], 'rev': ''})
        self.assertEqual((st, d['error']), (409, 'stale'))
        self.assertEqual(self.call('GET', url)[1], {'comments': [{'id': 'a'}], 'rev': rev})
        self.assertEqual(self.call('POST', url, {'comments': [{'id': 'b'}], 'rev': rev})[0], 200)
        self.assertEqual(self.call('POST', url, {'comments': [{'id': 'c'}]})[0], 200)
        self.assertEqual(self.call('GET', url)[1]['comments'], [{'id': 'c'}])

    def test_a_pins_file_that_does_not_parse_is_empty_with_a_revision_a_post_may_replace(self):
        path, url = os.path.join(self.a_dir, '.dc-local-comments.json'), '/t/a/api/local-comments'
        with open(path, 'w', encoding='utf-8') as f:
            f.write('{broken')
        self.addCleanup(os.remove, path)
        st, d = self.call('GET', url)
        self.assertEqual((st, d['comments']), (200, []))
        self.assertTrue(d['rev'])
        self.assertEqual(self.call('POST', url, {'comments': [{'id': 'a'}], 'rev': d['rev']})[0], 200)
        self.assertEqual(self.call('GET', url)[1]['comments'], [{'id': 'a'}])

    def test_a_post_waits_for_the_write_lock(self):
        from atomic_io import WRITE_LOCK
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        self.addCleanup(lambda: os.path.exists(path) and os.remove(path))
        done = []
        with WRITE_LOCK:
            worker = threading.Thread(target=lambda: done.append(self.call('POST', '/t/a/api/local-comments', {'comments': []})[0]))
            worker.start()
            worker.join(0.5)
            early = list(done)
        worker.join(10)
        self.assertEqual((early, done), ([], [200]))

    def test_an_id_of_65_characters_and_an_unsaved_file_over_the_wire(self):
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'c-1', 'text': 'fix', 'status': 'open', 'replies': [{'id': 'q', 'text': '?', 'agent': True}], 'meta': {'seq': 1}}], f)
        self.addCleanup(os.remove, path)
        say = '/t/a/api/agent/cards/say'
        st, d = self.call('POST', say, {'card': 'local:c-1', 'text': 'x', 'id': 'i' * 65})
        self.assertEqual((st, d['error']), (400, 'bad-request'))
        with mock.patch.object(agent_counts, 'edit_local', side_effect=OSError('disk')):
            st, d = self.call('POST', say, {'card': 'local:c-1', 'text': 'x', 'id': ID})
        self.assertIn((st, d['error']), [(503, 'pin-unsaved'), (503, 'runtime-not-ready')])

    def test_say_over_the_wire(self):
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'c-1', 'text': 'fix', 'status': 'resolved', 'replies': [{'id': 'q', 'text': '?', 'agent': True}], 'meta': {'seq': 1}}], f)
        self.addCleanup(os.remove, path)
        st, d = self.call('POST', '/t/a/api/agent/cards/say', {'card': 'local:c-1', 'text': 'n' * 20001, 'id': ID2})
        self.assertEqual((st, d['error']), (400, 'note-too-long'))
        st, d = self.call('POST', '/t/a/api/agent/cards/say', {'card': 'local:c-1', 'text': 'так', 'id': ID, 'author': 'Оля'})
        self.assertEqual((st, d['said'], 'turns' in d), (200, 'note', True))
        with open(path, encoding='utf-8') as f:
            self.assertEqual(json.load(f)[0]['status'], 'open')


if __name__ == '__main__':
    unittest.main()
