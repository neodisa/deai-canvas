"""Картинки ходу «було / стало» (C2): файли задачі, відбитки ходу й рядок `picture` у розмові."""
import base64
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))

import agent_batch     # noqa: E402
import agent_hub       # noqa: E402
import agent_pictures  # noqa: E402
import agent_routes    # noqa: E402
from test_agent_hub import Base, wait_for  # noqa: E402

JPEG = b'\xff\xd8\xff' + b'0' * 40


def url(raw=JPEG):
    return 'data:image/jpeg;base64,' + base64.b64encode(raw).decode()


class FilesTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(prefix='pic-')
        self.addCleanup(shutil.rmtree, self.d, True)

    def put(self, turn, at, size=10, side='b'):
        name = f'chg-t-{turn:012x}-{side}.jpg'
        agent_pictures.save(self.d, name, b'\xff\xd8\xff' + b'x' * (size - 3))
        os.utime(os.path.join(self.d, '.dc-local-shots', name), (at, at))
        return name

    def left(self):
        return sorted(os.listdir(os.path.join(self.d, '.dc-local-shots')))

    def test_only_a_jpeg_data_url_of_a_sane_size_is_taken(self):
        self.assertEqual(agent_pictures.decode(url()), JPEG)
        for bad in (None, 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,@@', url(b'GIF89a' + b'0' * 9)):
            with self.assertRaisesRegex(ValueError, 'bad-request'):
                agent_pictures.decode(bad)
        with self.assertRaisesRegex(ValueError, 'too-large'):
            agent_pictures.decode(url(JPEG + b'0' * agent_pictures.FILE_MAX))
        with self.assertRaisesRegex(ValueError, 'too-large'):      # на один байт понад межу: довжина base64 такого ще не видає
            agent_pictures.decode(url(JPEG + b'0' * (agent_pictures.FILE_MAX - len(JPEG) + 1)))

    def test_only_its_own_names_are_written(self):
        for name in ('c-1.jpg', 'chg-t-000000000001-b.png', '../chg-t-000000000001-b.jpg', 'chg-x-b.jpg'):
            with self.assertRaisesRegex(ValueError, 'bad-request'):
                agent_pictures.save(self.d, name, JPEG)

    def test_a_folder_that_leads_outside_is_refused(self):
        other = tempfile.mkdtemp(prefix='pic-out-')
        self.addCleanup(shutil.rmtree, other, True)
        os.symlink(other, os.path.join(self.d, '.dc-local-shots'))
        with self.assertRaisesRegex(ValueError, 'bad-request'):
            agent_pictures.save(self.d, 'chg-t-000000000001-b.jpg', JPEG)
        self.assertEqual(os.listdir(other), [])

    def test_the_oldest_turns_go_first_whole_and_pin_pictures_stay(self):
        os.makedirs(os.path.join(self.d, '.dc-local-shots'))
        with open(os.path.join(self.d, '.dc-local-shots', 'c-1.jpg'), 'wb') as f:
            f.write(JPEG)
        for turn in (1, 2, 3):
            self.put(turn, 1000 + turn)
            self.put(turn, 1000 + turn, side='a0')
        agent_pictures.prune(self.d, keep=2)
        self.assertEqual(self.left(), ['c-1.jpg'] + [f'chg-t-{n:012x}-{s}.jpg' for n in (2, 3) for s in ('a0', 'b')])

    def test_leftovers_of_a_broken_write_go_after_an_hour(self):
        d = os.path.join(self.d, '.dc-local-shots')
        os.makedirs(d)
        now = time.time()
        for name, age in (('chg.old.tmp', 3700), ('chg.new.tmp', 60), ('other.tmp', 3700), ('chg.old.jpg', 3700)):
            with open(os.path.join(d, name), 'wb') as f:
                f.write(b'x')
            os.utime(os.path.join(d, name), (now - age, now - age))
        agent_pictures.prune(self.d)
        self.assertEqual(self.left(), ['chg.new.tmp', 'chg.old.jpg', 'other.tmp'])

    def test_turns_without_a_card_never_push_cards_out(self):
        for turn in (1, 2):
            self.put(turn, 1000 + turn)
            self.put(turn, 1000 + turn, side='a0')
        for turn in (3, 4, 5):                                             # ходи без картки: лише «було»
            self.put(turn, 1000 + turn)
        agent_pictures.prune(self.d, keep=2)
        self.assertEqual(len(self.left()), 7)                              # двоє з картками на місці, «було» без пари не рахуються в межу
        agent_pictures.prune(self.d, keep=2, pending={f't-{n:012x}' for n in (3, 4, 5)})      # і ті, що в роботі (вони йдуть перед картками), теж
        self.assertEqual(len(self.left()), 7)

    def test_under_the_byte_cap_a_finished_turn_without_a_card_goes_first_and_a_pending_one_stays(self):
        self.put(1, 1001, size=100)
        self.put(1, 1001, size=100, side='a0')
        self.put(2, 1002, size=100)                                        # закінчений без картки, новіший за картку
        self.put(3, 900, size=100)                                         # ще в роботі: найстаріший, але його «стало» попереду
        agent_pictures.prune(self.d, cap=350, pending={f't-{3:012x}'})
        self.assertEqual([n[:18] for n in self.left()], [f'chg-t-{1:012x}'] * 2 + [f'chg-t-{3:012x}'])

    def test_the_byte_cap_counts_both_pictures_of_a_turn(self):
        for turn in (1, 2, 3):
            self.put(turn, 1000 + turn, size=100)
            self.put(turn, 1000 + turn, size=100, side='a0')
        agent_pictures.prune(self.d, cap=450)
        self.assertEqual([n[:18] for n in self.left()], ['chg-t-000000000002'] * 2 + ['chg-t-000000000003'] * 2)

    def test_the_pairs_of_cards_are_outside_both_limits_and_have_their_own(self):
        for turn in (1, 2, 3, 4):
            self.put(turn, 1000 + turn, size=100)
            self.put(turn, 1000 + turn, size=100, side='a0')
        self.put(5, 1005, size=100)                                        # на картці, але пари ще нема: звичайні межі
        kept = {f't-{n:012x}' for n in (1, 2, 5)}
        agent_pictures.prune(self.d, keep=1, cap=350, kept=kept, kept_cap=500)
        self.assertEqual([n[:18] for n in self.left()], [f'chg-t-{n:012x}' for n in (1, 1, 2, 2, 4, 4, 5)])
        agent_pictures.prune(self.d, kept=kept, kept_cap=399)             # понад свою межу йде найстаріша пара карток
        self.assertEqual([n[:18] for n in self.left()], [f'chg-t-{n:012x}' for n in (2, 2, 4, 4, 5)])


class HubTest(Base):
    def turn(self, stamps=((1.5, 2.5),), pins=()):
        """Хід, що змінив ітерацію `v1`: відбиток хоста різний на старті й у кінці."""
        hub = self.make('turn_text')
        said = [stamps[0][0], stamps[0][1]]
        self.host.stamps = lambda space, task: {'v1': said.pop(0) if len(said) > 1 else said[0]}
        if pins:
            self.host.pins = [{'id': p, 'text': 'x'} for p in pins]
            hub.store(self.host.task_dir('s', 't')).add(list(pins))
        t = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t['id']))
        cid = hub.current_chat('s', 't')
        self.assertTrue(wait_for(lambda: any(ev.get('type') == 'turn' and ev.get('phase') == 'end' for ev in hub.journal.replay(cid))))
        return hub, cid, t['id']

    def held(self, tid):
        """«Було», зняте, поки хід ішов."""
        agent_pictures.save(self.host.task_dir('s', 't'), f'chg-{tid}-b.jpg', JPEG)

    META = {'it': 'v1', 'page': 'main', 'theme': '', 'width': 1280, 'before': 1.5, 'after': 2.5, 'pins': 2, 'total': 3, 'box': {'x': 0, 'y': 10, 'w': 320, 'h': 200}}

    def rows(self, hub, cid):
        return [ev for ev in hub.journal.replay(cid) if ev.get('type') == 'picture']

    def files(self):
        d = os.path.join(self.host.task_dir('s', 't'), '.dc-local-shots')
        return sorted(os.listdir(d)) if os.path.isdir(d) else []

    def refused(self, code, *args):
        with self.assertRaises(agent_hub.HubError) as got:
            self.hub.picture('s', 't', *args)
        self.assertEqual(got.exception.code, code)

    def test_a_space_context_and_a_picture_pair_live_in_one_turn(self):
        """Контекст простору (D2) і картинки ходу (C2) разом: відбитки є на обох кінцях ходу, картка лягає після його кінця, а зміна
        контексту між ходами (процес перезапускається) не заважає ні пізній картці, ні запамʼятованому про контекст."""
        def pack(path):
            snap = {'folders': [{'path': path, 'state': 'ok', 'claudeMd': None}], 'skills': [], 'pipeline': None}
            return {'snap': snap, 'folders': [path], 'answered': [path], 'held': [path], 'allow': [f'Read(/{path}/**)'], 'deny': []}
        hub = self.make('turn_text', log=True)
        now, stamp = [pack('/w/a')], [1.5]
        self.host.context = lambda space: now[0]
        self.host.stamps = lambda space, task: {'v1': stamp[0]}
        self.host.autosync = lambda space, task: stamp.__setitem__(0, stamp[0] + 1)     # хід щось змінив: відбиток у кінці інший
        first = hub.send('s', 't', 'go')['id']
        self.assertTrue(self.finished('s', 't', first))
        cid = hub.current_chat('s', 't')
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        told = hub.index.get(cid)['ctx']
        self.held(first)
        now[0] = pack('/w/b')
        second = hub.send('s', 't', 'again')['id']
        self.assertTrue(self.finished('s', 't', second))
        self.assertTrue(wait_for(lambda: hub.index.get(cid)['ctx'] != told))
        launches = [m['msg'] for m in self.log_lines() if m['kind'] == 'argv']
        self.assertEqual(['--resume' in a for a in launches], [False, True], 'другий хід — у новому процесі, з тією самою розмовою')
        hub.picture('s', 't', cid, first, 'after', url(), self.META)
        self.assertTrue(wait_for(lambda: self.rows(hub, cid)))
        seen = [(ev['type'], ev.get('phase'), ev.get('stamps'), ev.get('id') or ev.get('turn'))
                for ev in hub.journal.replay(cid) if ev.get('type') in ('turn', 'picture')]
        self.assertEqual(seen, [('turn', 'start', {'v1': 1.5}, first), ('turn', 'end', {'v1': 2.5}, first),
                                ('turn', 'start', {'v1': 2.5}, second), ('turn', 'end', {'v1': 3.5}, second),
                                ('picture', None, None, first)])

    def test_a_turn_that_waited_in_the_queue_while_the_context_changed(self):
        """Повідомлення, надіслане до зміни контексту, а почате після: хід дістає той контекст, що є на його старті, розмові про це
        кажуть і памʼятають, відбитки в нього свої, і картка лягає."""
        def pack(path):
            snap = {'folders': [{'path': path, 'state': 'ok', 'claudeMd': None}], 'skills': [], 'pipeline': None}
            return {'snap': snap, 'folders': [path], 'answered': [path], 'held': [path], 'allow': [f'Read(/{path}/**)'], 'deny': []}
        hub = self.make('turn_text', log=True)
        now, stamp, gate = [pack('/w/a')], [1.5], threading.Event()
        self.addCleanup(gate.set)
        self.host.context = lambda space: now[0]
        self.host.stamps = lambda space, task: {'v1': stamp[0]}

        def autosync(space, task):
            self.host.syncs.append((space, task))
            gate.wait(20)
            stamp[0] += 1
        self.host.autosync = autosync
        first = hub.send('s', 't', 'go')['id']
        self.assertTrue(wait_for(lambda: len(self.host.syncs) == 1))       # перший хід ще тримає задачу
        second = hub.send('s', 't', 'waits')
        self.assertEqual(second['state'], 'queued')
        cid = hub.current_chat('s', 't')
        now[0] = pack('/w/b')
        gate.set()
        second = second['id']
        self.assertTrue(self.finished('s', 't', second))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        launches = [m['msg'] for m in self.log_lines() if m['kind'] == 'argv']
        rules = [a[a.index('--settings') + 1] for a in launches]
        self.assertEqual(['Read(//w/a/**)' in r for r in rules], [True, False])
        self.assertEqual(['Read(//w/b/**)' in r for r in rules], [False, True])
        said = [m['msg'] for m in self.log_lines() if m['kind'] == 'user']
        self.assertIn('/w/b', said[-1], 'відновленій розмові про зміну кажуть повідомленням')
        self.assertIn('waits', said[-1])
        view = self.chat_of('s', 't').context_state()
        self.assertTrue(wait_for(lambda: hub.index.get(cid)['ctx'] == view['told'] == view['used']))
        hub.store(self.host.task_dir('s', 't'))
        self.held(second)
        hub.picture('s', 't', cid, second, 'after', url(), dict(self.META, before=2.5, after=3.5))
        self.assertEqual([r['turn'] for r in self.rows(hub, cid)], [second])

    def test_a_running_turn_is_pending_for_pruning(self):
        hub = self.make('long_perm')
        t = self.running('s', 't')
        cid = hub.current_chat('s', 't')
        seen = []
        with mock.patch.object(agent_pictures, 'prune', lambda d, **kw: seen.append(kw)):
            hub.picture('s', 't', cid, t['id'], 'before', url())
        self.assertEqual(seen, [{'pending': {t['id']}, 'kept': set()}])

    def test_the_last_finished_turn_of_each_conversation_is_pending_until_it_has_a_card(self):
        hub, cid, first = self.turn()
        second = hub.send('s', 't', 'again')['id']
        self.assertTrue(self.finished('s', 't', second))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        other = hub.new_chat('s', 't')['id']
        third = hub.send('s', 't', 'there', chat_id=other)['id']
        self.assertTrue(self.finished('s', 't', third))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        seen = []
        with mock.patch.object(agent_pictures, 'prune', lambda d, **kw: seen.append(kw)):
            self.held(first)
            hub.picture('s', 't', cid, first, 'after', url(), self.META)
        self.assertEqual(seen, [{'pending': {second, third}, 'kept': set()}])

    def test_the_turn_records_the_stamp_of_each_iteration_at_its_start_and_at_its_end(self):
        hub, cid, _tid = self.turn()
        self.assertEqual([(ev['phase'], ev['stamps']) for ev in hub.journal.replay(cid) if ev.get('type') == 'turn'], [('start', {'v1': 1.5}), ('end', {'v1': 2.5})])

    def test_a_true_pair_becomes_a_row_of_the_conversation(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        self.assertEqual(self.rows(hub, cid), [])
        hub.picture('s', 't', cid, tid, 'after', url(), dict(self.META, state='step=2', hash='#x'))
        row = self.rows(hub, cid)[0]
        self.assertEqual(row['task'], 't')
        self.assertEqual((row['state'], row['hash']), ('step=2', '#x'))
        self.assertEqual((row['turn'], row['before'], row['after'], row['pins'], row['total'], row['it']), (tid, f'chg-{tid}-b.jpg', f'chg-{tid}-a0.jpg', 2, 0, 'v1'))
        self.assertEqual(self.files(), [f'chg-{tid}-a0.jpg', f'chg-{tid}-b.jpg'])

    def test_one_picture_row_per_turn_a_second_after_is_refused(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        hub.picture('s', 't', cid, tid, 'after', url(), self.META)
        self.refused('stale', cid, tid, 'after', url(JPEG + b'again'), self.META)
        self.assertEqual([r['after'] for r in self.rows(hub, cid)], [f'chg-{tid}-a0.jpg'])
        self.assertEqual(self.files(), [f'chg-{tid}-a0.jpg', f'chg-{tid}-b.jpg'])

    def test_two_afters_at_once_make_one_row(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        save, got = agent_pictures.save, []

        def slow(*a):
            time.sleep(0.2)
            save(*a)

        def post():
            try:
                got.append(hub.picture('s', 't', cid, tid, 'after', url(), self.META))
            except agent_hub.HubError as ex:
                got.append(str(ex))

        with mock.patch.object(agent_pictures, 'save', slow):
            windows = [threading.Thread(target=post) for _ in range(2)]
            for w in windows:
                w.start()
            for w in windows:
                w.join(10)
        self.assertEqual((sorted(map(str, got)), len(self.rows(hub, cid))), (['stale', "{'stored': True}"], 1))

    def test_a_pair_from_other_content_makes_no_card(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        for wrong in ({'before': 1.0}, {'after': 2.6}, {'it': 'v2'}):
            self.refused('stale', cid, tid, 'after', url(), dict(self.META, **wrong))
        self.assertEqual(self.rows(hub, cid), [])

    def test_a_late_before_is_stored_and_the_stamps_still_decide_about_the_card(self):
        hub, cid, tid = self.turn()
        self.assertEqual(hub.picture('s', 't', cid, tid, 'before', url()), {'stored': True})
        self.refused('stale', cid, tid, 'after', url(), dict(self.META, before=2.5))
        self.assertEqual(hub.picture('s', 't', cid, tid, 'after', url(), self.META), {'stored': True})
        self.assertEqual(len(self.rows(hub, cid)), 1)
        self.refused('stale', cid, tid, 'before', url())

    def test_an_ended_turn_with_a_before_and_no_row_yet_stays_pending_for_pruning(self):
        hub, cid, tid = self.turn()
        hub.picture('s', 't', cid, tid, 'before', url())
        later = hub.send('s', 't', 'more')
        self.assertTrue(self.finished('s', 't', later['id']))
        task_dir = self.host.task_dir('s', 't')
        self.assertIn(tid, hub._pending(task_dir))
        hub.picture('s', 't', cid, tid, 'after', url(), self.META)
        self.assertNotIn(tid, hub._pending(task_dir))

    def test_a_turn_that_changed_nothing_in_the_iteration_makes_no_card(self):
        hub, cid, tid = self.turn(stamps=((2.5, 2.5),))
        self.held(tid)
        self.refused('stale', cid, tid, 'after', url(), dict(self.META, before=2.5))

    def test_after_without_before_and_bad_input_are_refused(self):
        hub, cid, tid = self.turn()
        self.refused('not-found', cid, tid, 'after', url(), self.META)
        self.refused('not-found', cid, 't-000000000000', 'before', url())
        self.refused('bad-request', cid, '../x', 'before', url())
        self.refused('bad-request', cid, tid, 'during', url())
        self.refused('bad-request', cid, tid, 'before', 'data:text/html;base64,AAAA')
        self.refused('bad-request', cid, tid, 'after', url(), dict(self.META, width='1280'))
        self.refused('no-chat', 'a-000000000000', tid, 'before', url())

    def test_a_row_added_after_a_restart_keeps_the_history_of_the_chat(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        hub.shutdown()
        again = agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=hub.index, defaults=hub.defaults, tick_s=3600, canvas_port=lambda: 0)
        self.addCleanup(again.shutdown)
        again.picture('s', 't', cid, tid, 'after', url(), self.META)
        types = [ev.get('type') for ev in again._entry('s', 't', cid).ring.since(0)]
        self.assertEqual((types[0], types[-1], 'user' in types), ('history', 'picture', True))

    def test_a_deleted_chat_takes_its_pictures(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        hub.delete_chat('s', 't', cid)
        self.assertEqual(self.files(), [])

    def deletable(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        return hub, cid

    def test_a_folder_that_vanishes_during_a_deletion_still_lets_the_chat_go(self):
        hub, cid = self.deletable()
        real, asked = self.host.task_dir, []
        self.host.task_dir = lambda space, task: None if asked else asked.append(1) or real(space, task)      # тека є лише на перше питання
        hub.delete_chat('s', 't', cid)
        self.host.task_dir = real
        self.assertIsNone(hub.index.get(cid))
        self.assertEqual(self.files(), [])

    def test_a_journal_torn_inside_a_letter_does_not_keep_the_chat_from_being_deleted(self):
        hub, cid = self.deletable()
        with open(hub.journal.path(cid), 'ab') as f:
            f.write('{"type":"text","text":"ї'.encode('utf-8')[:-1])
        self.assertIn('turn', [ev.get('type') for ev in hub.journal.replay(cid)])      # зіпсований рядок пропущено, решта на місці
        hub.delete_chat('s', 't', cid)
        self.assertIsNone(hub.index.get(cid))
        self.assertEqual(self.files(), [])                                             # ходи знайдено, їхні картинки прибрано

    def test_before_is_taken_until_the_turn_has_its_row(self):
        hub = self.make('long_perm')
        t = self.running('s', 't')
        cid = hub.current_chat('s', 't')
        self.assertEqual(hub.picture('s', 't', cid, t['id'], 'before', url()), {'stored': True})
        self.assertEqual(self.files(), [f"chg-{t['id']}-b.jpg"])
        hub.cancel('s', 't', cid)
        self.assertTrue(self.finished('s', 't', t['id']))
        self.assertTrue(wait_for(lambda: any(ev.get('type') == 'turn' and ev.get('phase') == 'end' for ev in hub.journal.replay(cid))))
        self.refused('stale', cid, t['id'], 'before', url(JPEG + b'new'))                 # «було» пишеться один раз: перше й лишається
        held = agent_pictures.path(self.host.task_dir('s', 't'), f"chg-{t['id']}-b.jpg")
        with open(held, 'rb') as f:
            self.assertEqual(f.read(), JPEG)
        os.remove(held)                                                                    # без файла відмовляє вже сам рядок картки
        hub.journal.append(cid, {'type': 'picture', 'turn': t['id']})
        self.refused('stale', cid, t['id'], 'before', url(JPEG + b'late'))
        # рядок картки без кінця ходу в журналі (обрізаний журнал) — теж відмова
        with open(hub.journal.path(cid), encoding='utf-8') as f:
            kept = [ln for ln in f if '"phase":"end"' not in ln]
        with open(hub.journal.path(cid), 'w', encoding='utf-8') as f:
            f.writelines(kept)
        self.refused('stale', cid, t['id'], 'before', url())

    def test_two_windows_posting_before_at_once_store_only_the_first(self):
        hub, cid, tid = self.turn()
        save, got = agent_pictures.save, []

        def slow(*a):
            time.sleep(0.2)
            save(*a)

        def post(raw):
            try:
                got.append(hub.picture('s', 't', cid, tid, 'before', url(raw)))
            except agent_hub.HubError as ex:
                got.append(str(ex))

        with mock.patch.object(agent_pictures, 'save', slow):
            windows = [threading.Thread(target=post, args=(JPEG + n,)) for n in (b'one', b'two')]
            for w in windows:
                w.start()
            for w in windows:
                w.join(10)
        self.assertEqual(sorted(map(str, got)), ['stale', "{'stored': True}"])

    def test_the_total_of_the_row_is_the_turns_own_count_of_pins_not_the_windows(self):
        hub, cid, tid = self.turn(pins=('c-1', 'c-2', 'c-3'))
        self.held(tid)
        hub.picture('s', 't', cid, tid, 'after', url(), dict(self.META, total=99))
        self.assertEqual(self.rows(hub, cid)[0]['total'], 3)

    def test_a_turn_that_moved_to_another_conversation_is_read_and_carded_where_it_is_now(self):
        """Вікно памʼятає розмову своєї відправки, а повідомлення з іншого вікна перенесло хід: відбитки й картка — за розмовою ходу."""
        hub, cid, tid = self.turn()
        remembered = hub.new_chat('s', 't')['id']
        self.assertEqual(hub.turn_stamps('s', 't', remembered, tid), {'start': {'v1': 1.5}, 'end': {'v1': 2.5}})
        self.held(tid)
        self.assertEqual(hub.picture('s', 't', remembered, tid, 'after', url(), self.META), {'stored': True})
        self.assertEqual((len(self.rows(hub, cid)), self.rows(hub, remembered)), (1, []))
        self.refused('stale', remembered, tid, 'after', url(), self.META)

    def test_a_turn_gone_from_the_store_takes_no_card(self):
        hub, cid, tid = self.turn()
        self.held(tid)
        with mock.patch.object(agent_batch.BatchStore, 'get', lambda store, t: None):
            self.refused('not-found', cid, tid, 'after', url(), self.META)

    def test_a_card_is_refused_when_the_conversation_the_turn_moved_to_is_being_deleted(self):
        hub, cid, tid = self.turn()
        remembered = hub.new_chat('s', 't')['id']
        self.held(tid)
        hub._entry('s', 't', cid).deleting = True
        self.refused('no-chat', remembered, tid, 'after', url(), self.META)

    def test_a_turn_gone_from_the_store_has_no_stamps_to_ask_for(self):
        hub, cid, tid = self.turn()
        with mock.patch.object(agent_batch.BatchStore, 'get', lambda store, t: None):
            with self.assertRaises(agent_hub.HubError) as got:
                hub.turn_stamps('s', 't', cid, tid)
        self.assertEqual(got.exception.code, 'not-found')

    def test_before_of_a_turn_is_refused_to_another_conversation(self):
        hub = self.make('long_perm')
        t = self.running('s', 't')
        other = hub.new_chat('s', 't')['id']
        self.refused('not-found', other, t['id'], 'before', url())
        self.assertEqual(self.files(), [])

    def test_a_conversation_that_is_being_deleted_takes_no_picture(self):
        hub, cid, tid = self.turn()
        hub._entry('s', 't', cid).deleting = True
        for side in ('before', 'after'):
            self.refused('no-chat', cid, tid, side, url(), self.META)
        self.assertEqual(self.files(), [])

    def test_a_new_card_prunes_the_oldest_one(self):
        hub, cid, tid = self.turn()
        d = self.host.task_dir('s', 't')
        for n in range(agent_pictures.TURNS_KEPT):
            for side in ('b', 'a0'):
                name = f'chg-t-{n:012x}-{side}.jpg'
                agent_pictures.save(d, name, JPEG)
                os.utime(os.path.join(d, '.dc-local-shots', name), (1000 + n, 1000 + n))
        self.held(tid)
        hub.picture('s', 't', cid, tid, 'after', url(), self.META)
        self.assertNotIn('chg-t-000000000000-a0.jpg', self.files())
        self.assertEqual(len(self.files()), agent_pictures.TURNS_KEPT * 2)

    def test_the_stamps_of_a_turn_are_read_from_the_journal_of_its_conversation(self):
        hub, cid, tid = self.turn()
        self.assertEqual(agent_routes.get_turn(hub, 's', 't', cid, tid), (200, {'start': {'v1': 1.5}, 'end': {'v1': 2.5}}))
        self.assertEqual(agent_routes.get_turn(hub, 's', 't', cid, 't-000000000000'), (404, {'error': 'not-found'}))
        self.assertEqual(agent_routes.get_turn(hub, 's', 't', cid, '../x')[0], 400)
        self.assertEqual(agent_routes.get_turn(hub, 's', 't', 'a-000000000000', tid)[0], 404)

    def test_the_route_hands_the_fields_to_the_hub(self):
        hub, cid, tid = self.turn()
        body = {'chat': cid, 'turn': tid, 'side': 'before', 'dataUrl': url()}
        self.assertEqual(agent_routes.post(hub, None, 's', 't', 'picture', body)[0], 200)         # «було» скінченого ходу без рядка `picture` беруть
        self.assertEqual(agent_routes.post(hub, None, 's', 't', 'picture', dict(body, side='after', meta=dict(self.META, after=9)))[0], 409)


class StampsTest(unittest.TestCase):
    def test_the_canvas_reads_one_stamp_per_iteration_the_same_as_the_tab_sees(self):
        import agent_host
        import serve
        d = tempfile.mkdtemp(prefix='pic-it-')
        self.addCleanup(shutil.rmtree, d, True)
        page = os.path.join(d, 'iterations', 'v1', 'main')
        os.makedirs(page)
        with open(os.path.join(page, 'index.html'), 'w') as f:
            f.write('x')
        os.utime(os.path.join(page, 'index.html'), (1234.5, 1234.5))
        os.makedirs(os.path.join(d, '.dc-local-shots'))
        self.assertEqual(serve._iteration_stamps(d), {'v1': 1234.5})
        host = agent_host.CanvasHost(port=0, deai=d, beat=lambda *a, **k: None, sync=lambda *a: None, stamps=serve._iteration_stamps)
        host.task_dir = lambda space, task: d if task == 't' else None
        self.assertEqual((host.stamps('s', 't'), host.stamps('s', 'x')), ({'v1': 1234.5}, {}))


if __name__ == '__main__':
    unittest.main()
