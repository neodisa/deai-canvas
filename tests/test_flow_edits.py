import copy, json, os, subprocess, sys, tempfile, threading, time, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import flow_edits as fe

FIXTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'flow-edit-landed.json')
C = chr                                                            # невидимі й сурогатні символи — лише через коди (літерали губляться в редакторах)
EMOJI = C(0x1F600)
PAIR = C(0xD83D) + C(0xDE00)                                       # пара сурогатів, складена вручну


def edit(n=1, status='new', **kw):
    e = {'id': f'fe_aaaa{n:02d}' if isinstance(n, int) and not isinstance(n, bool) and n < 100 else 'fe_aaaa99', 'n': n, 'kind': 'add-edge', 'flow': 'f', 'target': {'edge': {'from': 'a', 'to': 'b'}}, 'text': 't',
         'why': '', 'status': status, 'replies': [], 'by': 'owner', 'at': '2026-11-27T10:00:00Z', 'prev': None}
    e.update(kw)
    return e


def agent_reply(text='питання', rid='fr_ag0001'):
    return {'id': rid, 'author': 'AI', 'text': text, 'ts': '2026-11-27T10:05:00Z', 'agent': True}


def own_reply(text='відповідь', rid='fr_ow0001'):
    return {'id': rid, 'author': 'Я', 'text': text, 'ts': '2026-11-27T10:06:00Z'}


def code_of(fn, *a, **kw):
    with __import__('unittest').TestCase().assertRaises(fe.FlowEditError) as c:
        fn(*a, **kw)
    return c.exception


class OwnerWrite(unittest.TestCase):
    def test_new_edit_must_be_a_fresh_owner_edit(self):
        fe.validate_owner_write([], [edit()])
        for bad in ({'status': 'working'}, {'status': 'done'}, {'by': 'agent'}, {'replies': [own_reply()]}):
            with self.assertRaises(fe.FlowEditError, msg=str(bad)):
                fe.validate_owner_write([], [edit(**bad)])

    def test_add_screen_free_placement_record_without_an_edge_passes(self):
        # Т-Б21e (D8): `add-screen` без `from` — `target` без `edge`; сервер приймає запис і бачить його «приземленим», коли вузол є
        rec = edit(kind='add-screen', target={'node': 'n1', 'page': 'home', 'name': None}, prev={'shifted': []})
        fe.validate_owner_write([], [rec])
        raw = {'version': 3, 'flows': [{'id': 'f', 'nodes': [{'id': 'n1', 'page': 'home', 'pos': {'col': 3, 'row': 1}, 'draft': True}], 'edges': []}]}
        self.assertTrue(fe.landed(raw, rec, [rec]))
        self.assertFalse(fe.landed({'version': 3, 'flows': [{'id': 'f', 'nodes': [], 'edges': []}]}, rec, [rec]))

    def test_n_must_grow_and_ids_must_be_unique(self):
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([edit(5, 'working')], [edit(5, 'working'), edit(3)])
        fe.validate_owner_write([edit(5, 'working')], [edit(5, 'working'), edit(6)])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [edit(1), edit(2, id='fe_aaaa01')])
        with self.assertRaises(fe.FlowEditError):                                   # n унікальне
            fe.validate_owner_write([], [edit(1), {**edit(2), 'n': 1}])

    def test_owner_cannot_change_status_or_rewrite_the_record(self):
        old = [edit(1, 'working')]
        for new in ([{**old[0], 'status': 'done'}], [{**old[0], 'status': 'new'}], [{**old[0], 'text': 'інше'}], [{**old[0], 'target': {'node': 'x'}}],
                    [{**old[0], 'kind': 'note'}], [{**old[0], 'prev': {'x': 1}}], [{**old[0], 'flow': 'g'}], [{**old[0], 'at': 'x'}],
                    [{**old[0], 'by': 'agent'}], [{**old[0], 'n': 9}], [{**old[0], 'id': 'fe_zzzz01'}]):
            with self.assertRaises(fe.FlowEditError, msg=str(new)):
                fe.validate_owner_write(old, new)

    def test_status_change_is_bad_transition_other_rewrites_are_forbidden(self):
        old = [edit(1, 'working')]
        self.assertEqual(code_of(fe.validate_owner_write, old, [{**old[0], 'status': 'done'}]).code, 'bad-transition')
        self.assertEqual(code_of(fe.validate_owner_write, old, [{**old[0], 'text': 'x'}]).code, 'forbidden')
        self.assertEqual(code_of(fe.validate_owner_write, [edit(1, 'done')], []).code, 'forbidden')
        self.assertEqual(code_of(fe.validate_owner_write, [], [edit(extra=1)]).code, 'invalid')
        self.assertEqual(code_of(fe.validate_owner_write, [], [edit(status='working')]).code, 'bad-transition')

    def test_only_a_new_untaken_edit_may_be_deleted_and_only_it_may_get_a_why(self):
        fe.validate_owner_write([edit(1)], [])
        fe.validate_owner_write([edit(1)], [{**edit(1), 'why': 'бо так'}])
        for taken in (edit(1, 'working'), edit(1, 'done'), edit(1, replies=[agent_reply()])):
            with self.assertRaises(fe.FlowEditError, msg=str(taken)):
                fe.validate_owner_write([taken], [])
            with self.assertRaises(fe.FlowEditError, msg=str(taken)):
                fe.validate_owner_write([taken], [{**taken, 'why': 'пізно'}])
        # власна відповідь не робить запис «взятим»
        mine = edit(1, replies=[own_reply()])
        fe.validate_owner_write([mine], [])
        fe.validate_owner_write([mine], [{**mine, 'why': 'ще можна'}])

    def test_text_changes_only_on_an_untaken_note(self):
        note = edit(1, kind='note', target={'flow': 'f'})
        fe.validate_owner_write([note], [{**note, 'text': 'уточнене завдання'}])
        mine = edit(1, kind='note', target={'flow': 'f'}, replies=[own_reply()])
        fe.validate_owner_write([mine], [{**mine, 'text': 'ще можна'}])
        for taken in (edit(1, 'working', kind='note', target={'flow': 'f'}), edit(1, 'done', kind='note', target={'flow': 'f'}),
                      edit(1, kind='note', target={'flow': 'f'}, replies=[agent_reply()])):
            self.assertEqual(code_of(fe.validate_owner_write, [taken], [{**taken, 'text': 'пізно'}]).code, 'forbidden', str(taken))
        plain = edit(1)                                           # add-edge: текст пише застосунок, власник його не міняє
        self.assertEqual(code_of(fe.validate_owner_write, [plain], [{**plain, 'text': 'інше'}]).code, 'forbidden')

    def test_replies_are_append_only_and_owners_own(self):
        q = edit(1, replies=[agent_reply()])
        fe.validate_owner_write([q], [{**q, 'replies': [agent_reply(), own_reply()]}])
        for bad in ([own_reply()], [agent_reply('інше')], [agent_reply(), {**own_reply(), 'agent': True}], [agent_reply(), own_reply(' ')],
                    [agent_reply(), own_reply('x' * 4001)], [agent_reply(), own_reply(rid='fr_ag0001')], [],
                    [agent_reply(), own_reply(), own_reply(rid='fr_ow0002')][:1] + [own_reply(), own_reply()]):
            with self.assertRaises(fe.FlowEditError, msg=str(bad)):
                fe.validate_owner_write([q], [{**q, 'replies': bad}])
        # зміна старої відповіді в префіксі — навіть коли довжина росте
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([q], [{**q, 'replies': [{**agent_reply(), 'ts': 'x'}, own_reply()]}])
        # автор відповіді: рядок ≤ 200
        for bad_author in (5, '', 'a' * 201, None):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad_author)):
                fe.validate_owner_write([q], [{**q, 'replies': [agent_reply(), {**own_reply(), 'author': bad_author}]}])
        fe.validate_owner_write([q], [{**q, 'replies': [agent_reply(), {**own_reply(), 'author': 'a' * 200}]}])

    def test_reply_text_is_checked_after_a_js_trim(self):
        q = edit(1)

        def put(text):
            fe.validate_owner_write([q], [{**q, 'replies': [own_reply(text)]}])
        put('x')
        put('x' * 4000)
        for untrimmed in ('  x  ', ' x', 'x ', ' ' + 'x' * 4000 + ' ', C(0xFEFF) + 'x'):   # JS `addReply` зберігає ВЖЕ обрізаний текст
            with self.assertRaises(fe.FlowEditError, msg=repr(untrimmed)):
                put(untrimmed)
        put('x' * 4001 if False else 'x' * 4000)                                      # довжина — ПІСЛЯ trim (межа 4000)
        with self.assertRaises(fe.FlowEditError):
            put('x' * 4001)
        for blank in ('', ' ', C(0xFEFF), C(0xA0), C(0x2028), C(0x3000), '\t\n', ' ' + C(0xFEFF) + C(0xA0) + ' '):   # у JS це все trim забирає
            with self.assertRaises(fe.FlowEditError, msg=repr(blank)):
                put(blank)
        for not_ws in (C(0x85), C(0x1C), C(0x1F), C(0x180E), C(0x200B)):                # а це JS trim НЕ забирає (Python strip забрав би U+0085, U+001C-1F)
            put(not_ws)

    def test_reply_id_forms(self):
        q = edit(1)
        for ok in ('fr_ow0001', 'будь-який', 'x' * 64):
            fe.validate_owner_write([q], [{**q, 'replies': [own_reply(rid=ok)]}])
        for bad in ('', 'x' * 65, 5, None):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([q], [{**q, 'replies': [own_reply(rid=bad)]}])

    def test_lone_surrogate_and_oversized_text_are_refused(self):
        for bad in (edit(text='\ud800'), edit(text='x' * 2001), edit(why='y' * 4001), edit(target={'k': '\udc00'}), edit(target={'\ud800': 1}),
                    edit(flow='\ud800'), edit(prev={'a': ['\ud800']})):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([], [bad])
        fe.validate_owner_write([], [edit(text='x' * 2000, why='y' * 4000)])
        q = edit(1)
        with self.assertRaises(fe.FlowEditError):                                      # сурогат у відповіді
            fe.validate_owner_write([q], [{**q, 'replies': [own_reply('\ud800')]}])
        with self.assertRaises(fe.FlowEditError):                                      # …і в чужому полі відповіді
            fe.validate_owner_write([q], [{**q, 'replies': [{**own_reply(), 'author': '\ud800'}]}])

    def test_text_length_counts_utf16_units(self):
        fe.validate_owner_write([], [edit(text=EMOJI * 1000)])                  # 2000 одиниць
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [edit(text=EMOJI * 1001)])              # 2002 одиниці, але лише 1001 кодова точка
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [edit(why=EMOJI * 2001)])               # 4002 одиниці
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [edit(flow=EMOJI * 101)])               # 202 одиниці
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([edit(1)], [{**edit(1), 'replies': [own_reply(EMOJI * 2001)]}])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([edit(1)], [{**edit(1), 'replies': [{**own_reply(), 'author': EMOJI * 101}]}])
        self.assertEqual(fe.utf16_len('a\U0001F600'), 3)

    def test_ids_must_match_the_strict_pattern(self):
        for bad in ('fe_aaaa01\n', 'fe_abc', 'fe_' + 'a' * 13, 'FE_aaaa01', 'fx_aaaa01', '', 5, None, 'fe_aaaa0é'):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([], [edit(id=bad)])
        fe.validate_owner_write([], [edit(id='fe_abcd'), edit(2, id='fe_' + 'a1' * 6)])
        self.assertIsNone(fe.ID_RE.match('fe_aaaa\n'))
        self.assertIsNone(fe.REPLY_ID_RE.match('fr_aaaa\n'))

    def test_n_is_a_unique_integer_at_least_one_and_not_a_bool(self):
        for bad in (True, False, 0, -1, 1.5, '1', None, 1.0):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([], [edit(n=bad)])

    def test_kind_status_and_by_vocabulary(self):
        for kw in ({'kind': 'nope'}, {'kind': 5}, {'kind': ['note']}, {'status': 'sent'}, {'status': 'question'}, {'by': 5}):
            with self.assertRaises(fe.FlowEditError, msg=str(kw)):
                fe.validate_owner_write([], [edit(**kw)])
        for kind in fe.KINDS:
            fe.validate_owner_write([], [edit(kind=kind)])

    def test_list_and_record_shape(self):
        for bad in (None, {}, 'x', [None], [[]], ['x'], [5]):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([], bad)
        for key in sorted(fe.EDIT_KEYS):                                                # журнал — закритий формат: усі 12 ключів обовʼязкові
            e = edit()
            del e[key]
            with self.assertRaises(fe.FlowEditError, msg=key):
                fe.validate_owner_write([], [e])
        for bad in (None, 'x', {}, 5):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([], [edit(replies=bad)])
        for bad in (None, 'x', [None], [5], [{**own_reply(), 'agent': 'yes'}]):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)):
                fe.validate_owner_write([edit(1)], [{**edit(1), 'replies': [bad] if not isinstance(bad, list) else bad}])
        for k in ('id', 'author', 'text', 'ts'):                                        # обовʼязкові ключі відповіді
            r = own_reply()
            del r[k]
            with self.assertRaises(fe.FlowEditError, msg=k):
                fe.validate_owner_write([edit(1)], [{**edit(1), 'replies': [r]}])
        for bad in (5, None, ['x']):
            for k in ('text', 'ts'):
                with self.assertRaises(fe.FlowEditError, msg=(k, bad)):
                    fe.validate_owner_write([edit(1)], [{**edit(1), 'replies': [{**own_reply(), k: bad}]}])

    def test_caps_on_edits_replies_and_the_why_gate(self):
        many = [{**edit(1), 'id': f'fe_{i:06d}', 'n': i} for i in range(1, 2001)]
        fe.validate_owner_write([], many)
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], many + [{**edit(1), 'id': 'fe_x00001', 'n': 2001}])
        full = edit(1, replies=[agent_reply(rid=f'fr_a{i:05d}') for i in range(200)])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([full], [{**full, 'replies': full['replies'] + [own_reply()]}])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [edit(1, replies=[agent_reply(rid=f'fr_a{i:05d}') for i in range(201)])])

    def test_non_finite_numbers_are_refused(self):
        for v in (float('nan'), float('inf')):
            with self.assertRaises(fe.FlowEditError):
                fe.validate_owner_write([], [edit(target={'k': v})])

    def test_old_list_is_not_modified_and_junk_in_old_is_ignored(self):
        old = [edit(1, 'working'), 'сміття']
        snap = copy.deepcopy(old)
        fe.validate_owner_write(old, [edit(1, 'working'), edit(2)])
        self.assertEqual(old, snap)


class OwnerLockout(unittest.TestCase):
    """Ревʼю Т-Б6a, I-1: незмінені старі записи не перевіряються на форму; числа порівнюються як у JS."""

    def test_float_in_old_target_resent_as_int_plus_a_new_edit_is_accepted(self):
        old = [edit(1, target={'edge': {'from': 'a', 'to': 'b'}, 'cell': 1.0})]
        resent = copy.deepcopy(old)
        resent[0]['target']['cell'] = 1                                              # JS після JSON.parse/stringify
        fe.validate_owner_write(old, resent + [edit(2)])

    def test_integral_floats_and_negative_zero_equal_ints_everywhere_in_the_record(self):
        old = [edit(1, 'working', target={'a': [1.0, {'b': -0.0}], 'c': 2.5}, prev={'x': 3.0})]
        same = [edit(1, 'working', target={'a': [1, {'b': 0}], 'c': 2.5}, prev={'x': 3})]
        fe.validate_owner_write(old, same + [edit(2)])
        changed = [edit(1, 'working', target={'a': [1, {'b': 0}], 'c': 2.6}, prev={'x': 3})]
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write(old, changed)
        self.assertTrue(fe._same(True, True))
        self.assertFalse(fe._same(True, 1), 'bool ≠ 1 і після зведення чисел')
        self.assertFalse(fe._same(1, '1'))

    def test_old_record_with_an_extra_key_unchanged_is_accepted_changed_is_refused(self):
        odd = {**edit(1), 'agentNote': 'x'}
        fe.validate_owner_write([odd], [dict(odd), edit(2)])
        for bad in ({**odd, 'text': 'інше'}, {**odd, 'why': 'так', 'agentNote': 'y'}, {**odd, 'n': 9}):
            with self.assertRaises(fe.FlowEditError, msg=str(bad)):
                fe.validate_owner_write([odd], [bad])
        with self.assertRaises(fe.FlowEditError):                                    # новий запис із зайвим ключем — як і раніше
            fe.validate_owner_write([odd], [dict(odd), {**edit(2), 'extra': 1}])

    def test_old_reply_without_ts_unchanged_is_accepted_but_a_new_reply_needs_the_full_shape(self):
        bare = {'id': 'fr_ag0001', 'author': 'AI', 'text': 'питання', 'agent': True}
        q = edit(1, replies=[bare])
        fe.validate_owner_write([q], [dict(q), edit(2)])
        fe.validate_owner_write([q], [{**q, 'replies': [bare, own_reply()]}])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([q], [{**q, 'replies': [bare, {'id': 'fr_ow0001', 'author': 'Я', 'text': 'x'}]}])

    def test_unchanged_old_records_still_count_for_ids_n_deletion_and_growth(self):
        odd = {**edit(5), 'agentNote': 'x'}
        with self.assertRaises(fe.FlowEditError):                                    # n має зростати навіть над дивним старим записом
            fe.validate_owner_write([odd], [dict(odd), edit(4)])
        with self.assertRaises(fe.FlowEditError):                                    # дублікат id
            fe.validate_owner_write([odd], [dict(odd), dict(odd)])
        with self.assertRaises(fe.FlowEditError):                                    # дублікат n між незміненим і новим
            fe.validate_owner_write([odd], [dict(odd), {**edit(6), 'n': 5}])
        taken = {**edit(1, 'working'), 'agentNote': 'x'}
        with self.assertRaises(fe.FlowEditError):                                    # узятий дивний запис видалити не можна
            fe.validate_owner_write([taken], [])
        old_float_n = {**edit(1), 'n': 7.0}
        with self.assertRaises(fe.FlowEditError):                                    # n=7.0 у старому — це 7: новий n мусить бути більший
            fe.validate_owner_write([old_float_n], [dict(old_float_n), edit(7)])
        fe.validate_owner_write([old_float_n], [dict(old_float_n), {**edit(8), 'n': 8}])

    def test_a_lone_surrogate_in_an_unchanged_old_record_does_not_block(self):
        odd = edit(1, text=C(0xD800))                                                # json.loads приймає «\ud800»
        fe.validate_owner_write([odd], [dict(odd), edit(2)])
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [dict(odd)])


    def test_odd_old_elements_echoed_back_unchanged_do_not_block_the_owner(self):
        """Ревʼю Т-Б6b, F2: `null`, `5`, `{"id": 5}` у старому журналі (вада даних) — незмінені, якщо повернуті як є."""
        rec = edit(1)
        for odd in (None, 5, 'x', [1], {'id': 5}, {}, {'id': None, 'n': 1.0}):
            fe.validate_owner_write([odd, rec], [odd, rec, edit(2)])
            fe.validate_owner_write([rec, odd], [rec, odd])
        fe.validate_owner_write([None, 5, rec], [5, None, rec])                      # порядок не важливий
        fe.validate_owner_write([{'id': 5, 'n': 1.0}], [{'id': 5, 'n': 1}, edit(2)])    # числа — як у JS

    def test_a_changed_or_extra_odd_element_is_still_refused_and_deleting_one_is_free(self):
        rec = edit(1)
        for old, new in (([None, 5, rec], [None, 6, rec]), ([{'id': 5, 'n': 1}, rec], [{'id': 5, 'n': 2}, rec]),
                         ([None, 5, rec], [None, None, rec]), ([None, 5, rec], [rec, 'x'])):
            with self.assertRaises(fe.FlowEditError, msg=str(new)):
                fe.validate_owner_write(old, new)
        with self.assertRaises(fe.FlowEditError):                                    # новий «дивний» елемент без старого двійника
            fe.validate_owner_write([rec], [rec, None])
        with self.assertRaises(fe.FlowEditError):                                    # старий один, нових два однакових: другий — новий
            fe.validate_owner_write([None, rec], [None, None, rec])
        fe.validate_owner_write([None, 5, rec], [rec])                               # прибрати вадні елементи можна


class AgentDoneOnFullThread(unittest.TestCase):
    """Ревʼю Т-Б6a, I-2: `done` остаточний, тож закриває й повну гілку."""
    NOW = '2026-11-27T11:00:00Z'

    def full(self, status='working'):
        return edit(1, status, replies=[agent_reply(rid=f'fr_a{i:05d}') for i in range(200)])

    def test_done_with_text_is_accepted_beyond_the_cap_a_plain_reply_is_not(self):
        out = fe.apply_agent([self.full()], 'fe_aaaa01', 'done', 'зроблено', 'AI', self.NOW, 'fr_ag0009')[0]
        self.assertEqual((out['status'], len(out['replies']), out['replies'][-1]['text']), ('done', 201, 'зроблено'))
        for st in (None, 'working'):
            with self.assertRaises(fe.FlowEditError, msg=str(st)) as c:
                fe.apply_agent([self.full()], 'fe_aaaa01', st, 'ще', 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual(c.exception.code, 'too-many-replies')

    def test_done_without_text_on_a_full_thread_is_still_text_required(self):
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([self.full()], 'fe_aaaa01', 'done', None, 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual(c.exception.code, 'text-required')

    def test_a_closed_201_thread_stays_unchanged_for_the_owner_but_takes_no_more_replies(self):
        closed = fe.apply_agent([self.full()], 'fe_aaaa01', 'done', 'готово', 'AI', self.NOW, 'fr_ag0009')
        fe.validate_owner_write(closed, copy.deepcopy(closed) + [edit(2)])           # незмінений запис без перевірки форми
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write(closed, [{**closed[0], 'replies': closed[0]['replies'] + [own_reply()]}])

    def test_apply_agent_output_shares_nested_objects_with_its_input(self):      # задокументовано: викликач не має змінювати результат
        before = [edit(1), edit(2)]
        out = fe.apply_agent(before, 'fe_aaaa01', 'working', None, 'AI', self.NOW, 'fr_ag0009')
        self.assertIs(out[1], before[1])
        self.assertIn('РОЗДІЛЯЮТЬСЯ', fe.apply_agent.__doc__)


class LandedJsIntegers(unittest.TestCase):
    """Ревʼю Т-Б6a, мінор 1: «ціле» в `landed` — як `Number.isInteger` у JS (`2.0` після JSON.parse — це 2)."""

    def raw(self):
        return {'version': 3, 'flows': [{'id': 'f', 'title': 'Старе', 'nodes': [], 'edges': []}]}

    def test_later_value_edit_with_a_float_n_overlaps(self):
        e = {'kind': 'rename-flow', 'flow': 'f', 'n': 1, 'target': {'flow': 'f', 'next': 'Нове'}}
        for n_early, n_late, want in ((1, 2.0, True), (1.0, 2, True), (1.0, 2.0, True), (2.0, 2, False), (2.0, 2.0, False), (3.0, 2, False),
                                      (-0.0, 1, True), (0, -0.0, False), (1, 1.5, False), (1.5, 2, False), (1, float('inf'), False)):
            a, b = {**e, 'n': n_early}, {**e, 'n': n_late, 'target': {'flow': 'f', 'next': 'Ще'}}
            self.assertEqual(fe.landed(self.raw(), a, [a, b]), want, (n_early, n_late))

    def test_later_redirect_with_a_float_n_rescues_an_add_edge(self):
        raw = {'version': 3, 'flows': [{'id': 'f', 'title': 'T', 'nodes': [], 'edges': []}]}
        add = {'kind': 'add-edge', 'flow': 'f', 'n': 1.0, 'target': {'edge': {'from': 'a', 'to': 'b'}}}
        rd = lambda n: {'kind': 'redirect', 'flow': 'f', 'n': n, 'target': {'edge': {'from': 'a', 'to': 'b'}, 'end': 'to', 'to': {'node': 'c'}}}
        self.assertTrue(fe.landed(raw, add, [add, rd(2.0)]))
        self.assertTrue(fe.landed(raw, {**add, 'n': 1}, [add, rd(2.0)]))
        self.assertFalse(fe.landed(raw, add, [add, rd(1.0)]))
        self.assertFalse(fe.landed(raw, add, [add, rd(True)]))

    def test_js_int_helper(self):
        for ok in (0, 1, -3, 2.0, -0.0, 10 ** 20):
            self.assertTrue(fe._js_int(ok), repr(ok))
        for bad in (True, False, 1.5, float('nan'), float('inf'), '1', None, [1], {}):
            self.assertFalse(fe._js_int(bad), repr(bad))
        self.assertFalse(fe._is_int(2.0), 'валідація формату лишається суворою')



class AgentApply(unittest.TestCase):
    NOW = '2026-11-27T11:00:00Z'

    def test_allowed_transitions_and_reply_text(self):
        for old, new in (('new', 'working'), ('new', 'done'), ('working', 'working'), ('working', 'done')):
            out = fe.apply_agent([edit(1, old)], 'fe_aaaa01', new, 'зроблено' if new == 'done' else None, 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual(out[0]['status'], new, (old, new))

    def test_forbidden_transitions_are_409_with_current_status(self):
        for old in ('done', 'weird'):
            with self.assertRaises(fe.FlowEditError) as c:
                fe.apply_agent([edit(1, old)], 'fe_aaaa01', 'working', None, 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual((c.exception.code, c.exception.status), ('bad-transition', 409))
            self.assertIn(old, c.exception.message)
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([edit(1, 'done')], 'fe_aaaa01', 'done', 'ще раз', 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual(c.exception.status, 409)

    def test_agent_can_set_only_working_or_done(self):
        for bad in ('new', 'sent', '', 5, ['done'], True):
            with self.assertRaises(fe.FlowEditError, msg=repr(bad)) as c:
                fe.apply_agent([edit(1)], 'fe_aaaa01', bad, 'x', 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual((c.exception.code, c.exception.status), ('invalid', 400), repr(bad))

    def test_done_needs_text_empty_call_is_refused_unknown_id_is_404(self):
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([edit(1)], 'fe_aaaa01', 'done', ' ', 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual((c.exception.code, c.exception.status), ('text-required', 400))
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([edit(1)], 'fe_aaaa01', 'done', None, 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual(c.exception.code, 'text-required')
        for st, tx in ((None, None), (None, ''), (None, '  ' + C(0xFEFF) + ' ')):
            with self.assertRaises(fe.FlowEditError) as c:
                fe.apply_agent([edit(1)], 'fe_aaaa01', st, tx, 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual((c.exception.code, c.exception.status), ('empty', 400), (st, tx))
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([edit(1)], 'fe_zzzzzz', 'done', 'x', 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual((c.exception.code, c.exception.status), ('unknown-edit', 404))

    def test_working_without_text_adds_no_reply(self):
        out = fe.apply_agent([edit(1)], 'fe_aaaa01', 'working', None, 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual(out[0]['replies'], [])

    def test_text_without_status_is_a_question_in_the_thread_and_changes_nothing_else(self):
        before = edit(1, 'working', why='бо так')
        out = fe.apply_agent([before], 'fe_aaaa01', None, 'Прибрати й крок?', 'AI', self.NOW, 'fr_ag0009')[0]
        self.assertEqual(out['status'], 'working')
        self.assertEqual(out['replies'], [{'id': 'fr_ag0009', 'author': 'AI', 'text': 'Прибрати й крок?', 'ts': self.NOW, 'agent': True}])
        for k in ('id', 'n', 'kind', 'flow', 'target', 'text', 'why', 'by', 'at', 'prev'):
            self.assertEqual(out[k], before[k], k)
        done = fe.apply_agent([edit(1, 'done')], 'fe_aaaa01', None, 'ще слово', 'AI', self.NOW, 'fr_ag0009')[0]
        self.assertEqual(done['status'], 'done')                                        # відповідь без status статус не чіпає

    def test_inputs_are_not_mutated_and_other_edits_are_untouched(self):
        old = [edit(1), edit(2, 'working', replies=[agent_reply()])]
        snap = copy.deepcopy(old)
        out = fe.apply_agent(old, 'fe_aaaa01', 'done', 'зроблено', 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual(old, snap)
        self.assertEqual(out[1], snap[1])
        self.assertIsNot(out, old)

    def test_reply_text_is_trimmed_with_js_trim_and_capped(self):
        out = fe.apply_agent([edit(1)], 'fe_aaaa01', None, '  ' + C(0xFEFF) + 'хай  ', 'AI', self.NOW, 'fr_ag0009')[0]
        self.assertEqual(out['replies'][0]['text'], 'хай')
        fe.apply_agent([edit(1)], 'fe_aaaa01', None, 'x' * 4000, 'AI', self.NOW, 'fr_ag0009')
        for bad in ('x' * 4001, EMOJI * 2001):
            with self.assertRaises(fe.FlowEditError, msg=len(bad)) as c:
                fe.apply_agent([edit(1)], 'fe_aaaa01', 'done', bad, 'AI', self.NOW, 'fr_ag0009')
            self.assertEqual(c.exception.status, 400)
        fe.apply_agent([edit(1)], 'fe_aaaa01', None, '\u0085', 'AI', self.NOW, 'fr_ag0009')   # U+0085 — не пробіл у JS
        with self.assertRaises(fe.FlowEditError):
            fe.apply_agent([edit(1)], 'fe_aaaa01', None, '\ud800', 'AI', self.NOW, 'fr_ag0009')

    def test_author_rid_and_now_are_checked(self):
        for author in ('', 'a' * 201, 5, None):
            with self.assertRaises(fe.FlowEditError, msg=repr(author)):
                fe.apply_agent([edit(1)], 'fe_aaaa01', None, 'x', author, self.NOW, 'fr_ag0009')
        for rid in ('', 5, None, 'fr_ag0001'):
            with self.assertRaises(fe.FlowEditError, msg=repr(rid)):
                fe.apply_agent([edit(1, replies=[agent_reply()])], 'fe_aaaa01', None, 'x', 'AI', self.NOW, rid)
        with self.assertRaises(fe.FlowEditError):
            fe.apply_agent([edit(1)], 'fe_aaaa01', None, 'x', 'AI', 5, 'fr_ag0009')

    def test_thread_is_capped(self):
        full = edit(1, replies=[agent_reply(rid=f'fr_a{i:05d}') for i in range(200)])
        with self.assertRaises(fe.FlowEditError) as c:
            fe.apply_agent([full], 'fe_aaaa01', None, 'ще', 'AI', self.NOW, 'fr_ag0009')
        self.assertEqual((c.exception.code, c.exception.status), ('too-many-replies', 400))
        almost = edit(1, replies=[agent_reply(rid=f'fr_a{i:05d}') for i in range(199)])
        self.assertEqual(len(fe.apply_agent([almost], 'fe_aaaa01', None, 'ще', 'AI', self.NOW, 'fr_ag0009')[0]['replies']), 200)

    def test_bad_input_shapes(self):
        for old in (None, {}, 'x'):
            with self.assertRaises(fe.FlowEditError):
                fe.apply_agent(old, 'fe_aaaa01', 'done', 'x', 'AI', self.NOW, 'fr_ag0009')
        with self.assertRaises(fe.FlowEditError):                                       # запис без списку відповідей — не доповнюємо
            fe.apply_agent([{**edit(1), 'replies': None}], 'fe_aaaa01', 'done', 'x', 'AI', self.NOW, 'fr_ag0009')


class Landed(unittest.TestCase):
    """Точкові перевірки порту (повна звірка зі спільною фікстурою — у test_flow_edits_parity)."""
    RAW = {'version': 3, 'pages': {}, 'flows': [{'id': 'f', 'title': 'T', 'nodes': [{'id': 'a'}, {'id': 'b'}], 'edges': [{'from': 'a', 'to': 'b', 'label': 'L'}]}]}

    def test_note_always_lands_unknown_kind_and_junk_never(self):
        self.assertTrue(fe.landed(None, {'kind': 'note'}))
        self.assertTrue(fe.landed('ні', {'kind': 'note'}))
        for edit_, raw in ((None, self.RAW), ('x', self.RAW), ({'kind': 'нема'}, self.RAW), ({'kind': 'add-flow', 'target': {'flow': 'f'}}, None),
                           ({'kind': 'add-flow', 'target': {'flow': 'f'}}, {'version': 2, 'flows': []})):
            self.assertFalse(fe.landed(raw, edit_), repr((edit_, raw)))

    def test_bool_is_not_an_integer_for_n(self):
        raw = {'version': 3, 'flows': [{'id': 'f', 'title': 'Старе', 'nodes': [], 'edges': []}]}
        e = {'kind': 'rename-flow', 'flow': 'f', 'n': 1, 'target': {'flow': 'f', 'next': 'Нове'}}
        later = {'kind': 'rename-flow', 'flow': 'f', 'n': 2, 'target': {'flow': 'f', 'next': 'Ще'}}
        self.assertTrue(fe.landed(raw, e, [e, later]))
        self.assertFalse(fe.landed(raw, e, [e, {**later, 'n': True}]), 'n=True ≠ 1')
        self.assertFalse(fe.landed(raw, {**e, 'n': True}, [{**e, 'n': True}, {**later, 'n': 5}]))

    def test_strict_typing_in_comparisons(self):
        raw = {'version': 3, 'flows': [{'id': 'f', 'title': 'T', 'nodes': [{'id': 'a', 'label': 1}], 'edges': []}]}
        mk = lambda nxt: {'kind': 'relabel', 'flow': 'f', 'n': 1, 'target': {'node': 'a', 'field': 'label', 'next': nxt}}
        self.assertTrue(fe.landed(raw, mk(1)))
        self.assertTrue(fe.landed(raw, mk(1.0)))                                        # у JS 1 === 1.0
        self.assertFalse(fe.landed(raw, mk('1')))
        self.assertFalse(fe.landed(raw, mk(True)), 'True ≠ 1 (у Python True == 1)')

    def test_never_raises_on_twisted_data(self):
        weird = [None, 0, 1, True, '', 'x', [], {}, [None], {'a': None}, float('nan'), {'edge': []}, {'edge': {'from': [], 'to': {}}}, {'node': {}, 'state': []},
                 {'flow': [], 'end': {}}, {'edge': {'from': 'a', 'to': 'b', 'el': []}, 'end': 'to', 'to': {'node': [], 'state': {}}}]
        for kind in fe.KINDS:
            for tg in weird:
                for flow in weird[:6]:
                    for raw in (self.RAW, {'version': 3, 'flows': [None, 1, {'id': 'f', 'nodes': 5, 'edges': [None], 'states': {}}], 'pages': []}, {'version': 3, 'flows': weird, 'pages': weird}):
                        e = {'kind': kind, 'target': tg, 'flow': flow, 'n': 1}
                        later = {'kind': kind, 'target': tg, 'flow': flow, 'n': 2}
                        fe._landed(raw, e, [e, later, None, 5])                         # внутрішня функція без охоронця: має не падати сама
                        fe._landed(raw, e, 'не список')
                        fe.same_target(e, later)
                        fe.same_target(tg, flow)

    def test_the_public_function_has_a_safety_net(self):
        orig = fe._landed
        fe._landed = lambda *a, **k: 1 / 0
        try:
            self.assertFalse(fe.landed(self.RAW, {'kind': 'add-flow'}))
        finally:
            fe._landed = orig

    def test_is_taken_and_is_v3(self):
        self.assertFalse(fe.is_taken(edit(1)))
        self.assertFalse(fe.is_taken(edit(1, replies=[own_reply()])))
        for taken in (edit(1, 'working'), edit(1, 'done'), edit(1, replies=[agent_reply()]), edit(1, replies=None), {**edit(1), 'replies': 'x'}, None, 'x'):
            self.assertTrue(fe.is_taken(taken), repr(taken))
        self.assertTrue(fe.is_v3({'version': 3, 'flows': []}))
        for bad in (None, {}, {'version': 2, 'flows': []}, {'version': 3}, {'version': '3', 'flows': []}, {'version': True, 'flows': []}, []):
            self.assertFalse(fe.is_v3(bad), repr(bad))


class Shape(unittest.TestCase):
    """I-13: форма запису журналу — закрита."""
    def bad(self, **kw):
        with self.assertRaises(fe.FlowEditError, msg=','.join(kw)) as c:
            fe.validate_owner_write([], [edit(**kw)])
        self.assertEqual(c.exception.code, 'invalid')

    def test_target_and_prev_are_dict_or_null_and_capped(self):
        fe.validate_owner_write([], [edit(target=None, prev=None)])
        for v in ('рядок', ['a'], 5, True):
            self.bad(target=v)
            self.bad(prev=v)
        self.bad(target={'k': 'я' * 3000})                                   # 3000 символів ≈ 6000 байт UTF-8 > 4096
        fe.validate_owner_write([], [edit(target={'k': 'x' * 4000})])      # ≈ 4000 байт — у межах

    def test_byte_limit_is_exact_compact_utf8(self):
        fe.validate_owner_write([], [edit(target={'k': 'x' * 4088}, prev={'k': 'x' * 4088})])   # target: рівно 4096 байт
        self.bad(target={'k': 'x' * 4089})
        fe.validate_owner_write([], [edit(prev={'k': 'x' * 65528})])                             # prev: стеля 65536 (рішення контролера), target лишається 4096
        self.bad(prev={'k': 'x' * 65529})
        fe.validate_owner_write([], [edit(target={'k': 'я' * 2044})])                            # 2044·2 + 8 = 4096
        self.bad(target={'k': 'я' * 2045})
        fe.validate_owner_write([], [edit(prev={'k': 'я' * 32764})])                             # 32764·2 + 8 = 65536
        self.bad(prev={'k': 'я' * 32765})
        self.bad(target={'k': 'ю' * 1020 + 'x' * 2100 + 'яя'})                                    # пробіли в JSON не рахуємо: компактна форма
        self.assertEqual(fe.json_bytes({'a': [1, 2]}), len(b'{"a":[1,2]}'))
        self.assertEqual(fe.json_bytes({'k': 'я'}), len('{"k":"'.encode()) + 2 + 2, 'ensure_ascii=False: кирилиця — 2 байти, а не \\uXXXX')

    def test_json_bytes_encodes_lone_surrogates_as_the_replacement_char(self):
        base = len(b'{"k":""}')
        self.assertEqual(fe.json_bytes({'k': '\ud800'}), base + 3)        # JS TextEncoder: U+FFFD = 3 байти
        self.assertEqual(fe.json_bytes({'k': '\udfff'}), base + 3)
        self.assertEqual(fe.json_bytes({'k': PAIR}), base + 4)  # пара, складена вручну, - один символ (4 байти), як у JS
        self.assertEqual(fe.json_bytes({'k': EMOJI}), base + 4)
        self.assertEqual(fe.json_bytes({'k': '\ud83dx'}), base + 3 + 1)
        self.assertEqual(fe.json_bytes({'k': '\ude00\ud83d'}), base + 6)  # неправильний порядок — два одинаких

    def test_deeply_nested_target_is_invalid_not_a_crash(self):
        deep = cur = {}
        for _ in range(50000):
            cur['a'] = {}
            cur = cur['a']
        self.bad(target=deep)
        deep_l = [0]
        for _ in range(50000):
            deep_l = [deep_l]
        self.bad(target={'k': deep_l})

    def test_flow_and_at_are_capped_strings(self):
        self.bad(flow=5)
        self.bad(flow='f' * 201)
        self.bad(at=5)
        self.bad(at='2' * 41)
        fe.validate_owner_write([], [edit(flow='f' * 200, at='2026-11-27T10:00:00+01:00')])
        fe.validate_owner_write([], [edit(at='2' * 40)])

    def test_text_and_why_must_be_strings(self):
        self.bad(text=5)
        self.bad(text=None)
        self.bad(why=5)
        self.bad(why=None)

    def test_unknown_keys_are_invalid(self):
        self.bad(extra=1)
        e = edit()
        e['replies'] = []
        e2 = edit(2)
        e2['replies'] = []
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([], [e, {**e2, 'sent': True}])
        with self.assertRaises(fe.FlowEditError):                          # невідомий ключ у відповіді агента
            fe.validate_owner_write([edit(1, 'working', replies=[agent_reply()])], [edit(1, 'working', replies=[{**agent_reply(), 'choices': ['a']}])])
        with self.assertRaises(fe.FlowEditError):                          # …і у відповіді власника
            fe.validate_owner_write([edit(1)], [edit(1, replies=[{**own_reply(), 'x': 1}])])

class Survivors(unittest.TestCase):
    """Тести, додані після першого прогону мутацій (виживші мутанти)."""

    def test_flow_may_be_the_empty_string(self):                       # add-flow несе `parent ?? ""`, нотатка відновлення — flow ""
        fe.validate_owner_write([], [edit(flow='')])
        fe.validate_owner_write([], [edit(kind='add-flow', flow=''), edit(2, kind='note', flow='')])

    def test_changed_records_are_shape_checked_unchanged_old_ones_are_not(self):
        for bad in ({'status': 'sent'}, {'n': 0}, {'by': 5}):
            rec = {**edit(1), **bad}
            fe.validate_owner_write([rec], [dict(rec), edit(2)])                     # I-1: дивний старий запис не блокує власника
            with self.assertRaises(fe.FlowEditError, msg=str(bad)):                  # але нова чи змінена версія — перевіряється повністю
                fe.validate_owner_write([], [dict(rec)])

    def test_a_new_edit_cannot_reuse_the_n_of_a_deleted_one_in_the_same_write(self):
        with self.assertRaises(fe.FlowEditError):
            fe.validate_owner_write([edit(5)], [{**edit(6), 'n': 5}])
        fe.validate_owner_write([edit(5)], [{**edit(6), 'n': 6}])

    def test_garbage_old_and_text_are_flow_edit_errors_not_crashes(self):
        for old in (None, {}, 'x', 5):
            with self.assertRaises(fe.FlowEditError, msg=repr(old)):
                fe.validate_owner_write(old, [])
        with self.assertRaises(fe.FlowEditError):
            fe.apply_agent([edit(1)], 'fe_aaaa01', None, 5, 'AI', '2026-11-27T11:00:00Z', 'fr_ag0009')

    # equivalent mutants (за коментарем, не за тестом): `len(new_r) < len(old_r)` у перевірці префікса надлишкова (префікс-звірка його покриває);
    # `kind in KINDS` у `_landed` надлишкове (невідомий вид не збігається з жодною гілкою й `same_target` для нього False); `is_v3` рівність версії
    # (`==3` проти `_seq`) відрізняється лише для bool, а той не дорівнює 3; `_seq` для рядків — порівняння рядка з нерядком і так хибне;
    # `to is not None` у `redirect` — кінець `to` без `node` не збігається з ребром, бо `from`/`to` ребра — непорожні рядки;
    # `cur is not _UNDEF` у relabel — `_seq(_UNDEF, <норм. значення>)` завжди хибне; `after_redirect` не перевіряє `end` повторно: `same_target` уже відсіяв.


class SameTarget(unittest.TestCase):
    def rl(self, target, flow='f', n=1):
        return {'kind': 'relabel', 'flow': flow, 'n': n, 'target': target}

    def test_relabel_targets_by_entity_field_and_flow(self):
        e = {'from': 'a', 'to': 'b'}
        same = [
            (self.rl({'node': 'a', 'field': 'label'}), self.rl({'node': 'a', 'field': 'label'})),
            (self.rl({'node': 'a', 'state': 's', 'field': 'label'}), self.rl({'node': 'a', 'state': 's', 'field': 'label'})),
            (self.rl({'flow': 'g', 'field': 'label'}), self.rl({'flow': 'g', 'field': 'label'}, flow='other')),   # підпис флоу — за глобальним id
            (self.rl({'edge': e, 'field': 'label'}), self.rl({'edge': e, 'field': 'label'})),
            (self.rl({'edge': {**e, 'el': 1}, 'field': 'label'}), self.rl({'edge': {**e, 'el': 1.0}, 'field': 'label'})),   # у JS 1 і 1.0 — те саме
            (self.rl({'edge': {**e, 'el': ''}, 'field': 'label'}), self.rl({'edge': e, 'field': 'label'})),
            (self.rl({'edge': None, 'node': 'a', 'field': 'label'}), self.rl({'node': 'a', 'field': 'label'})),   # {edge: null} падає в гілку вузла
        ]
        for a, b in same:
            self.assertTrue(fe.same_target(a, b), a)
            self.assertTrue(fe.same_target(b, a), a)
        diff = [
            (self.rl({'node': 'a', 'field': 'label'}), self.rl({'node': 'a', 'field': 'question'})),
            (self.rl({'node': 'a', 'state': 's', 'field': 'label'}), self.rl({'node': 'a', 'state': 's', 'field': 'when'})),
            (self.rl({'flow': 'g', 'field': 'label'}), self.rl({'flow': 'g', 'field': 'kind'})),
            (self.rl({'edge': e, 'field': 'label'}), self.rl({'edge': e, 'field': 'kind'})),
            (self.rl({'edge': {**e, 'el': 'x'}, 'field': 'label'}), self.rl({'edge': {**e, 'el': 'y'}, 'field': 'label'})),
            (self.rl({'edge': {**e, 'el': 'x'}, 'field': 'label'}), self.rl({'edge': e, 'field': 'label'})),
            (self.rl({'edge': {**e, 'el': 1}, 'field': 'label'}), self.rl({'edge': {**e, 'el': True}, 'field': 'label'})),
            (self.rl({'node': 'a', 'field': 'label'}), self.rl({'node': 'a', 'field': 'label'}, flow='g')),       # інший флоу
            (self.rl({'node': 'a', 'state': 's', 'field': 'label'}), self.rl({'node': 'b', 'state': 's', 'field': 'label'})),
            (self.rl({'node': 'a', 'field': 'bogus'}), self.rl({'node': 'a', 'field': 'bogus'})),
            (self.rl({'node': None, 'field': 'label'}), self.rl({'node': None, 'field': 'label'})),
            (self.rl({'node': 'a', 'field': 'label'}, flow=''), self.rl({'node': 'a', 'field': 'label'}, flow='')),
        ]
        for a, b in diff:
            self.assertFalse(fe.same_target(a, b), (a, b))

    def test_only_value_kinds_overlap_and_kinds_must_agree(self):
        t = {'flow': 'g', 'edge': {'from': 'a', 'to': 'b'}, 'node': 'a'}
        for kind in fe.KINDS:
            if kind in ('relabel', 'rename-flow', 'move-flow', 'redirect'):
                continue
            self.assertFalse(fe.same_target({'kind': kind, 'flow': 'f', 'target': t}, {'kind': kind, 'flow': 'f', 'target': t}), kind)
        self.assertFalse(fe.same_target({'kind': 'rename-flow', 'target': {'flow': 'g'}}, {'kind': 'move-flow', 'target': {'flow': 'g'}}))
        self.assertTrue(fe.same_target({'kind': 'move-flow', 'target': {'flow': 'g'}}, {'kind': 'move-flow', 'target': {'flow': 'g'}}))
        self.assertFalse(fe.same_target({'kind': 'rename-flow', 'target': {}}, {'kind': 'rename-flow', 'target': {}}), 'відсутній id не збігається з відсутнім')
        for junk in (None, 5, 'x', [], {'kind': 'rename-flow'}):
            self.assertFalse(fe.same_target(junk, {'kind': 'rename-flow', 'target': {'flow': 'g'}}))
            self.assertFalse(fe.same_target({'kind': 'rename-flow', 'target': {'flow': 'g'}}, junk))

    def rd(self, edge, end, to, flow='f'):
        return {'kind': 'redirect', 'flow': flow, 'n': 1, 'target': {'edge': edge, 'end': end, 'to': to}}

    def test_redirect_targets(self):
        ab = {'from': 'a', 'to': 'b'}
        self.assertTrue(fe.same_target(self.rd(ab, 'to', {'node': 'c'}), self.rd(ab, 'to', {'node': 'd'})))
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c'}), self.rd(ab, 'from', {'node': 'c'})), 'інший кінець')
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c'}), self.rd(ab, 'to', {'node': 'c'}, flow='g')), 'інший флоу')
        self.assertFalse(fe.same_target(self.rd(ab, 'x', {'node': 'c'}), self.rd(ab, 'x', {'node': 'c'})), 'кінець поза from|to')
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c'}), self.rd({'from': 'z', 'to': 'b'}, 'to', {'node': 'c'})), 'інше ребро (from)')
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c'}), self.rd({'from': 'a', 'to': 'z'}, 'to', {'node': 'c'})), 'інше ребро (to)')
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c'}, flow=''), self.rd(ab, 'to', {'node': 'c'}, flow='')))
        # ребро ДО правки одного = ребро ПІСЛЯ правки іншого — в обидва боки (ланцюжок x → y)
        first = self.rd(ab, 'to', {'node': 'c'})
        second = self.rd({'from': 'a', 'to': 'c'}, 'to', {'node': 'd'})
        self.assertTrue(fe.same_target(first, second))
        self.assertTrue(fe.same_target(second, first))
        # для `to` `el` береться в «після»; для `from` — скидається
        e1 = {'from': 'a', 'to': 'b', 'el': 'e1'}
        self.assertTrue(fe.same_target(self.rd(e1, 'to', {'node': 'c'}), self.rd({'from': 'a', 'to': 'c', 'el': 'e1'}, 'to', {'node': 'd'})))
        self.assertTrue(fe.same_target(self.rd({'from': 'a', 'to': 'c', 'el': 'e1'}, 'to', {'node': 'd'}), self.rd(e1, 'to', {'node': 'c'})))
        self.assertTrue(fe.same_target(self.rd(e1, 'from', {'node': 'c'}), self.rd({'from': 'c', 'to': 'b'}, 'from', {'node': 'd'})))
        self.assertTrue(fe.same_target(self.rd({'from': 'c', 'to': 'b'}, 'from', {'node': 'd'}), self.rd(e1, 'from', {'node': 'c'})))
        # стан у кінці: `node#state`
        self.assertTrue(fe.same_target(self.rd(ab, 'to', {'node': 'c', 'state': 's'}), self.rd({'from': 'a', 'to': 'c#s'}, 'to', {'node': 'd'})))
        self.assertFalse(fe.same_target(self.rd(ab, 'to', {'node': 'c', 'state': 's'}), self.rd({'from': 'a', 'to': 'c'}, 'to', {'node': 'd'})))
        self.assertTrue(fe.same_target(self.rd(ab, 'to', {'node': 'c', 'state': ''}), self.rd({'from': 'a', 'to': 'c'}, 'to', {'node': 'd'})))

    def test_edge_eq_compares_from_to_and_el(self):
        # A.from == B.from ЛИШЕ через ребро після правки: x після = {from: c, to: b}; y.edge = {from: c, to: b}
        x = self.rd({'from': 'a', 'to': 'b'}, 'from', {'node': 'c'})
        self.assertTrue(fe.same_target(x, self.rd({'from': 'c', 'to': 'b'}, 'from', {'node': 'q'})))
        self.assertFalse(fe.same_target(x, self.rd({'from': 'k', 'to': 'b'}, 'from', {'node': 'q'})))
        self.assertFalse(fe.same_target(x, self.rd({'from': 'c', 'to': 'z'}, 'from', {'node': 'q'})))


class LandedRules(unittest.TestCase):
    """Правила `landed`, які не покриває фікстура (виживші мутанти)."""

    def raw(self, **fl):
        flow = {'id': 'f', 'title': 'T', 'nodes': [{'id': 'a'}, {'id': 'b'}], 'edges': [{'from': 'a', 'to': 'b', 'el': 'x'}]}
        flow.update(fl)
        return {'version': 3, 'flows': [flow], 'pages': {}}

    def test_edge_reference_semantics(self):
        raw = self.raw()
        mk = lambda ref, **kw: {'kind': 'add-edge', 'flow': 'f', 'n': 1, 'target': {'edge': ref}, **kw}
        # точний `el` (дзеркало JS `edgeIn`): ребро `a→b` має `el: 'x'`, тож посилання БЕЗ `el` (відсутній, `""`, `None`) його не знаходить
        self.assertFalse(fe.landed(raw, mk({'from': 'a', 'to': 'b'})))
        self.assertFalse(fe.landed(raw, mk({'from': 'a', 'to': 'b', 'el': ''})))
        self.assertFalse(fe.landed(raw, mk({'from': 'a', 'to': 'b', 'el': None})))
        self.assertTrue(fe.landed(raw, mk({'from': 'a', 'to': 'b', 'el': 'x'})))
        bare = self.raw(edges=[{'from': 'a', 'to': 'b'}])                    # ребро без `el`: тут посилання без `el` (усі три записи) знаходить
        for ref in ({'from': 'a', 'to': 'b'}, {'from': 'a', 'to': 'b', 'el': ''}, {'from': 'a', 'to': 'b', 'el': None}):
            self.assertTrue(fe.landed(bare, mk(ref)), ref)
        self.assertFalse(fe.landed(bare, mk({'from': 'a', 'to': 'b', 'el': 'x'})))
        self.assertTrue(fe.landed(self.raw(edges=[{'from': 'a', 'to': 'b', 'el': ''}]), mk({'from': 'a', 'to': 'b'})), 'el:"" ребра ≡ без el')
        self.assertFalse(fe.landed(raw, mk({'from': 'a', 'to': 'b', 'el': 'y'})))
        self.assertFalse(fe.landed(raw, mk({'from': 'z', 'to': 'b'})))
        self.assertFalse(fe.landed(raw, mk({'from': 'a', 'to': 'z'})))

    def test_later_redirect_needs_a_strictly_greater_n(self):
        raw = self.raw(edges=[])
        add = {'kind': 'add-edge', 'flow': 'f', 'n': 3, 'target': {'edge': {'from': 'a', 'to': 'b'}}}
        rd = lambda n: {'kind': 'redirect', 'flow': 'f', 'n': n, 'target': {'edge': {'from': 'a', 'to': 'b'}, 'end': 'to', 'to': {'node': 'c'}}}
        self.assertFalse(fe.landed(raw, add, [add, rd(3)]))
        self.assertFalse(fe.landed(raw, add, [add, rd(2)]))
        self.assertTrue(fe.landed(raw, add, [add, rd(4)]))

    def test_remove_edge_needs_a_flow_and_a_valid_edge_reference(self):
        raw = self.raw(edges=[])
        self.assertTrue(fe.landed(raw, {'kind': 'remove-edge', 'flow': 'f', 'target': {'edge': {'from': 'a', 'to': 'b'}}}))
        self.assertFalse(fe.landed(raw, {'kind': 'remove-edge', 'target': {'edge': {'from': 'a', 'to': 'b'}}}), 'без edit.flow')
        self.assertFalse(fe.landed(raw, {'kind': 'remove-edge', 'flow': 'f', 'target': {'edge': {'from': 'a'}}}))

    def both(self, raw, e, edits=()):
        a = fe._landed(raw, e, edits)                                   # без охоронця: KeyError тут не ховається
        self.assertIs(a, fe.landed(raw, e, edits))
        return a

    def test_anat_matches_layer_and_text_and_needs_all_three(self):
        raw = self.raw()
        raw['pages'] = {'p': {'anat': [{'layer': 'L1', 'text': 'T1'}, {'layer': 'L2', 'text': 'T2', 'removing': True}]}}
        mk = lambda **t: {'kind': 'anat', 'flow': 'f', 'target': {'page': 'p', **t}}
        self.assertTrue(self.both(raw, mk(layer='L1', text='T1')))
        self.assertFalse(self.both(raw, mk(layer='L2', text='T1')), 'інший шар, той самий текст')
        self.assertFalse(self.both(raw, mk(layer='L1', text='T2')), 'той самий шар, інший текст')
        self.assertFalse(self.both(raw, mk(layer='L1')), 'без text')
        self.assertFalse(self.both(raw, mk(text='T1')), 'без layer')
        self.assertFalse(self.both(raw, {'kind': 'anat', 'target': {'layer': 'L1', 'text': 'T1'}}), 'без page')
        self.assertTrue(self.both(raw, mk(layer='L2', text='T2', remove=True)))
        self.assertTrue(self.both(raw, mk(layer='L9', text='T9', remove=True)))

    def test_objects_compare_by_identity_not_by_value(self):
        raw = self.raw(nodes=[{'id': 'a', 'label': {'x': 1}}])
        e = {'kind': 'relabel', 'flow': 'f', 'n': 1, 'target': {'node': 'a', 'field': 'label', 'next': {'x': 1}}}
        self.assertFalse(fe.landed(raw, e), 'у JS {} !== {}')

    def test_non_list_edits_argument_is_ignored(self):
        raw = self.raw()
        e = {'kind': 'relabel', 'flow': 'f', 'n': 1, 'target': {'node': 'a', 'field': 'label', 'next': 'zzz'}}
        for edits in (5, None, {'a': 1}, 'x', 1.5):
            fe._landed(raw, e, edits)                                  # не падає
            self.assertFalse(fe.landed(raw, e, edits))
            self.assertFalse(fe.landed(raw, {'kind': 'add-edge', 'flow': 'f', 'n': 1, 'target': {'edge': {'from': 'a', 'to': 'q'}}}, edits))



class Read(unittest.TestCase):
    def test_missing_file_is_empty_with_empty_rev(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(fe.read(d), ([], '', None, None))

    def test_valid_file_gives_edits_rev_and_the_whole_doc(self):
        with tempfile.TemporaryDirectory() as d:
            doc = {'version': 1, 'edits': [edit(1)], 'agentNote': 'x'}
            raw = json.dumps(doc, ensure_ascii=False).encode('utf-8')
            with open(os.path.join(d, fe.FILE), 'wb') as f:
                f.write(raw)
            edits, rev, err, got = fe.read(d)
            self.assertEqual((edits, err, got), ([edit(1)], None, doc))
            import hashlib
            self.assertEqual(rev, hashlib.sha1(raw).hexdigest()[:16])

    def test_broken_files_give_error_and_a_rev_but_no_edits_and_no_paths(self):
        for raw in (b'{ not json', b'[]', b'"x"', b'{}', b'{"edits": {}}', b'{"edits": null}', b'\xff\xfe', b'{"edits": [], "x": NaN}', b'', b'\xef\xbb\xbf{"edits": []}'):
            with tempfile.TemporaryDirectory() as d:
                with open(os.path.join(d, fe.FILE), 'wb') as f:
                    f.write(raw)
                edits, rev, err, doc = fe.read(d)
                self.assertEqual((edits, doc), (None, None), raw)
                self.assertTrue(rev and isinstance(err, str) and err, raw)
                self.assertNotIn(d, err)

    def test_a_directory_in_place_of_the_file_is_an_error_not_a_crash(self):
        with tempfile.TemporaryDirectory() as d:
            os.mkdir(os.path.join(d, fe.FILE))
            edits, rev, err, doc = fe.read(d)
            self.assertEqual((edits, doc), (None, None))
            self.assertTrue(err)
            self.assertNotIn(d, err)
            self.assertEqual(rev, 'unreadable', "'' означає «файла нема» — з нечитним файлом їх не плутати")

    def test_missing_and_unreadable_have_different_revs(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(fe.read(d)[1], '')
            os.mkdir(os.path.join(d, fe.FILE))
            self.assertNotEqual(fe.read(d)[1], '')
            self.assertEqual(fe.read(d)[1], 'unreadable')


class Quarantine(unittest.TestCase):
    """Вихід із побитого журналу (`POST /api/flow-edits {reset: true, rev}`, серверна половина): файл відкладається, не видаляється."""

    def _put(self, d, raw):
        with open(os.path.join(d, fe.FILE), 'wb') as f:
            f.write(raw)
        return fe.read(d)[1]

    def test_a_broken_file_is_moved_not_deleted_to_a_dot_name_with_a_utc_stamp(self):
        with tempfile.TemporaryDirectory() as d:
            rev = self._put(d, b'{ not json')
            self.assertEqual(fe.quarantine(d, rev, now=time.gmtime(0)), ([], ''))
            self.assertFalse(os.path.exists(os.path.join(d, fe.FILE)))
            self.assertEqual(os.listdir(d), ['.flow-edits.broken-19700101T000000Z'])
            self.assertEqual(open(os.path.join(d, '.flow-edits.broken-19700101T000000Z'), 'rb').read(), b'{ not json', 'вміст цілий')
            self.assertEqual(fe.read(d), ([], '', None, None))

    def test_the_default_stamp_is_utc_whatever_the_machine_zone(self):
        import calendar
        with tempfile.TemporaryDirectory() as d:
            rev = self._put(d, b'{ not json')
            old_tz = os.environ.get('TZ')
            os.environ['TZ'] = 'Pacific/Kiritimati'                                  # UTC+14
            time.tzset()
            try:
                fe.quarantine(d, rev)
            finally:
                if old_tz is None:
                    os.environ.pop('TZ', None)
                else:
                    os.environ['TZ'] = old_tz
                time.tzset()
            name = os.listdir(d)[0]
            self.assertRegex(name, r'^\.flow-edits\.broken-\d{8}T\d{6}Z$')
            stamp = name[len(fe.BROKEN_PREFIX):]
            self.assertLess(abs(calendar.timegm(time.strptime(stamp, '%Y%m%dT%H%M%SZ')) - time.time()), 30, stamp)

    def test_a_name_collision_gets_a_suffix_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as d:
            for i, raw in enumerate((b'{ a', b'{ b', b'{ c')):
                self.assertEqual(fe.quarantine(d, self._put(d, raw), now=time.gmtime(0)), ([], ''))
            got = {n: open(os.path.join(d, n), 'rb').read() for n in os.listdir(d)}
            self.assertEqual(got, {'.flow-edits.broken-19700101T000000Z': b'{ a', '.flow-edits.broken-19700101T000000Z-2': b'{ b',
                                   '.flow-edits.broken-19700101T000000Z-3': b'{ c'})

    def test_refusals_not_broken_stale_unreadable_and_nothing_is_touched(self):
        with tempfile.TemporaryDirectory() as d:
            e = code_of(fe.quarantine, d, '')                                        # файла нема
            self.assertEqual((e.code, e.status), ('not-broken', 409))
            good = json.dumps({'version': 1, 'edits': []}).encode()
            rev = self._put(d, good)
            e = code_of(fe.quarantine, d, rev)                                       # читається — навіть з правильним rev
            self.assertEqual((e.code, e.status), ('not-broken', 409))
            self.assertEqual(open(os.path.join(d, fe.FILE), 'rb').read(), good)
            rev = self._put(d, b'{ broken')
            e = code_of(fe.quarantine, d, 'zzz')
            self.assertEqual((e.code, e.status, e.rev), ('stale', 409, rev))
            self.assertEqual(os.listdir(d), [fe.FILE])
        with tempfile.TemporaryDirectory() as d:
            os.mkdir(os.path.join(d, fe.FILE))                                       # помилка вводу-виводу: rev 'unreadable'
            e = code_of(fe.quarantine, d, 'unreadable')
            self.assertEqual((e.code, e.status), ('unreadable', 409))
            self.assertTrue(os.path.isdir(os.path.join(d, fe.FILE)))

    def test_check_order_is_unreadable_then_not_broken_then_stale(self):
        """T1 (ревʼю Т-Б6c): порядок відмов закріплений ПАРАМИ умов, а не лише кожною окремо."""
        with tempfile.TemporaryDirectory() as d:
            self._put(d, json.dumps({'version': 1, 'edits': []}).encode())           # читається, rev хибний → not-broken, а не stale
            e = code_of(fe.quarantine, d, 'wrong-rev')
            self.assertEqual((e.code, e.status), ('not-broken', 409))
        with tempfile.TemporaryDirectory() as d:
            os.mkdir(os.path.join(d, fe.FILE))                                       # нечитний, rev хибний → unreadable
            e = code_of(fe.quarantine, d, 'wrong-rev')
            self.assertEqual((e.code, e.status), ('unreadable', 409))

    def test_is_private_name_knows_the_journal_family_and_nothing_else(self):
        for n in (fe.FILE, fe.FILE + '.bak', fe.LOCK, '.flow-edits.broken-20261128T101500Z', '.flow-edits.broken-x-2'):
            self.assertTrue(fe.is_private_name(n), n)
        for n in ('flow.json', 'flow-edits-notes.html', 'index.html', '.flow-edits', 'flow-edits.json.old'):
            self.assertFalse(fe.is_private_name(n), n)


class Lock(unittest.TestCase):
    def test_lock_is_not_reentrant_in_one_process_and_fails_fast(self):
        with tempfile.TemporaryDirectory() as d:
            t0 = time.monotonic()
            with fe.edits_lock(d):
                with self.assertRaises(fe.FlowEditError) as c:
                    with fe.edits_lock(d):
                        pass
            self.assertEqual((c.exception.code, c.exception.status), ('lock-reentry', 500))
            self.assertLess(time.monotonic() - t0, 1.0, 'без 5-секундного очікування')
            with fe.edits_lock(d):                                         # після виходу лок знову доступний
                pass

    def test_reentry_is_detected_through_a_different_spelling_of_the_same_dir(self):
        with tempfile.TemporaryDirectory() as d:
            link = d + '-link'
            os.symlink(d, link)
            try:
                with fe.edits_lock(d):
                    with self.assertRaises(fe.FlowEditError) as c:
                        with fe.edits_lock(link):
                            pass
                    self.assertEqual(c.exception.code, 'lock-reentry')
            finally:
                os.remove(link)

    def test_failed_body_releases_the_lock_and_the_reentry_marker(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ZeroDivisionError):
                with fe.edits_lock(d):
                    1 / 0
            with fe.edits_lock(d):
                pass

    def test_different_dirs_do_not_conflict(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            with fe.edits_lock(a):
                with fe.edits_lock(b):
                    pass

    def test_missing_iteration_dir_is_not_created_by_the_lock(self):
        with tempfile.TemporaryDirectory() as d:
            ghost = os.path.join(d, 'it9')
            with self.assertRaises(fe.FlowEditError) as c:
                with fe.edits_lock(ghost):
                    pass
            self.assertEqual((c.exception.code, c.exception.status, os.path.exists(ghost)), ('not-found', 404, False))

    def test_the_dir_vanishing_between_the_check_and_the_open_is_not_found_without_paths(self):
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory() as d:
            ghost = os.path.join(d, 'secret-it')
            with mock.patch.object(fe.os.path, 'isdir', return_value=True):          # перевірка пройшла, а теки вже нема
                with self.assertRaises(fe.FlowEditError) as c:
                    with fe.edits_lock(ghost):
                        pass
            self.assertEqual((c.exception.code, c.exception.status), ('not-found', 404))
            self.assertNotIn(d, c.exception.message)
            self.assertNotIn('secret-it', c.exception.message)

    def test_other_os_errors_from_the_lock_file_are_io_500_without_paths(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            os.mkdir(os.path.join(d, fe.LOCK))                                       # тека замість файла замка → IsADirectoryError
            with self.assertRaises(fe.FlowEditError) as c:
                with fe.edits_lock(d):
                    pass
            self.assertEqual((c.exception.code, c.exception.status), ('io', 500))
            self.assertNotIn(d, c.exception.message)
            with tempfile.TemporaryDirectory() as d2:                                # після відмови маркер повторного входу не залишився
                with fe.edits_lock(d2):
                    pass

    def test_lock_file_is_the_dot_file_in_the_iteration_dir(self):
        with tempfile.TemporaryDirectory() as d:
            with fe.edits_lock(d):
                pass
            self.assertEqual(fe.LOCK, '.flow-edits.lock')
            self.assertTrue(os.path.isfile(os.path.join(d, '.flow-edits.lock')))

    def test_another_thread_waits_then_gets_the_lock(self):
        with tempfile.TemporaryDirectory() as d:
            got = []
            started = threading.Event()

            def other():
                started.set()
                with fe.edits_lock(d, timeout=3):
                    got.append(time.monotonic())
            with fe.edits_lock(d):
                t = threading.Thread(target=other)
                t.start()
                started.wait()
                time.sleep(0.15)
                self.assertEqual(got, [], 'поки лок утримано, інший потік чекає (а не отримує lock-reentry)')
                released = time.monotonic()
            t.join()
            self.assertEqual(len(got), 1)
            self.assertGreaterEqual(got[0], released)

    def test_a_held_lock_gives_busy_after_the_timeout(self):
        with tempfile.TemporaryDirectory() as d:
            res = []

            def other():
                try:
                    with fe.edits_lock(d, timeout=0.2):
                        res.append('got')
                except fe.FlowEditError as e:
                    res.append((e.code, e.status))
            with fe.edits_lock(d):
                t = threading.Thread(target=other)
                t0 = time.monotonic()
                t.start()
                t.join()
                self.assertGreaterEqual(time.monotonic() - t0, 0.19)
            self.assertEqual(res, [('busy', 503)])

    def test_default_timeout_is_the_module_constant_read_at_call_time(self):
        self.assertEqual(fe.LOCK_TIMEOUT, 5.0)
        with tempfile.TemporaryDirectory() as d:
            old = fe.LOCK_TIMEOUT
            fe.LOCK_TIMEOUT = 0.2
            try:
                res = []

                def other():
                    try:
                        with fe.edits_lock(d):
                            res.append('got')
                    except fe.FlowEditError as e:
                        res.append(e.code)
                with fe.edits_lock(d):
                    t = threading.Thread(target=other)
                    t0 = time.monotonic()
                    t.start()
                    t.join()
                    self.assertLess(time.monotonic() - t0, 2.0)
                self.assertEqual(res, ['busy'])
            finally:
                fe.LOCK_TIMEOUT = old

    def test_another_process_holding_the_lock_blocks_us(self):
        with tempfile.TemporaryDirectory() as d:
            code = ('import sys,time; sys.path.insert(0, sys.argv[1]); import flow_edits as fe\n'
                    'with fe.edits_lock(sys.argv[2]):\n    print("held", flush=True); time.sleep(3)\n')
            p = subprocess.Popen([sys.executable, '-B', '-c', code, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'), d],
                                 stdout=subprocess.PIPE, text=True)
            try:
                self.assertEqual(p.stdout.readline().strip(), 'held')
                with self.assertRaises(fe.FlowEditError) as c:
                    with fe.edits_lock(d, timeout=0.2):
                        pass
                self.assertEqual(c.exception.code, 'busy')
            finally:
                p.kill()
                p.wait()
                p.stdout.close()
            with fe.edits_lock(d, timeout=1):                              # процес помер — лок вільний
                pass


class Constants(unittest.TestCase):
    def test_vocabulary(self):
        self.assertEqual(len(fe.KINDS), 15)
        self.assertEqual(fe.STATUSES, ('new', 'working', 'done'))
        self.assertEqual(fe.FILE, 'flow-edits.json')
        self.assertEqual(fe.LIMITS, {'edits': 2000, 'text': 2000, 'why': 4000, 'reply': 4000, 'author': 200, 'replies': 200, 'flow': 200, 'at': 40,
                                      'target': 4096, 'prev': 65536})
        self.assertEqual(fe.EDIT_KEYS, {'id', 'n', 'kind', 'flow', 'target', 'text', 'why', 'status', 'replies', 'by', 'at', 'prev'})
        self.assertEqual(fe.REPLY_KEYS, {'id', 'author', 'text', 'ts', 'agent'})

    def test_error_carries_code_message_status(self):
        e = fe.FlowEditError('invalid', 'x', 400)
        self.assertEqual((e.code, e.message, e.status, str(e)), ('invalid', 'x', 400, 'x'))
        self.assertEqual(fe.FlowEditError('busy', 'm').status, 400)

    def test_js_trim_matches_the_js_whitespace_set(self):
        ws = ['\t', '\n', '\v', '\f', '\r', ' ', C(0xA0), C(0x1680), *map(chr, range(0x2000, 0x200b)), C(0x2028), C(0x2029), C(0x202F), C(0x205F), C(0x3000), C(0xFEFF)]
        for c in ws:
            self.assertEqual(fe.js_trim(c + 'x' + c), 'x', hex(ord(c)))
        for c in (C(0x85), C(0x1C), C(0x1D), C(0x1E), C(0x1F), C(0x180E), C(0x200B), C(0x2060), C(0)):
            self.assertEqual(fe.js_trim(c + 'x' + c), c + 'x' + c, hex(ord(c)))


if __name__ == '__main__':
    unittest.main()
