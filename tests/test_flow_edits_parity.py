"""Парність Python-дзеркала `flow_edits` із JS-моделлю `app/flow-edits-model.js` (Т-Б6a): константи й спільна фікстура `landed`."""
import json, os, shutil, subprocess, sys, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import flow_edits as fe

FIXTURE = os.path.join(ROOT, 'tests', 'fixtures', 'flow-edit-landed.json')
NODE = shutil.which('node')


def js_exports():
    code = ("import('./app/flow-edits-model.js').then(m=>console.log(JSON.stringify({KINDS:m.KINDS,STATUSES:m.STATUSES,AGENT_MOVES:m.AGENT_MOVES,"
            "PREV_MAX:m.PREV_MAX,TEXT_MAX:m.TEXT_MAX,REPLY_MAX:m.REPLY_MAX,WHY_MAX:m.WHY_MAX,AUTHOR_MAX:m.AUTHOR_MAX,JSON_MAX:m.JSON_MAX,"
            "FLOW_MAX:m.FLOW_MAX,AT_MAX:m.AT_MAX,REPLY_ID_MAX:m.REPLY_ID_MAX,REPLIES_MAX:m.REPLIES_MAX})))")
    out = subprocess.run([NODE, '--input-type=module', '-e', code], cwd=ROOT, capture_output=True, text=True, timeout=60)
    if out.returncode != 0:
        raise RuntimeError(out.stderr)
    return json.loads(out.stdout)


def norm(x):
    return json.loads(json.dumps(x))                                  # кортеж ≠ список


@unittest.skipUnless(NODE, 'node недоступний')
class Constants(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.js = js_exports()

    def test_vocabularies_match(self):
        self.assertEqual(norm(fe.KINDS), self.js['KINDS'])
        self.assertEqual(norm(fe.STATUSES), self.js['STATUSES'])
        self.assertEqual(norm(fe.AGENT_MOVES), self.js['AGENT_MOVES'])

    def test_limits_match(self):
        self.assertEqual(fe.LIMITS['text'], self.js['TEXT_MAX'])
        self.assertEqual(fe.LIMITS['reply'], self.js['REPLY_MAX'])
        self.assertEqual(fe.LIMITS['why'], self.js['WHY_MAX'])
        self.assertEqual(fe.LIMITS['author'], self.js['AUTHOR_MAX'])
        self.assertEqual(fe.LIMITS['target'], self.js['JSON_MAX'])

    def test_prev_limit_matches(self):
        # `prev` має стелю 65536 (`PREV_MAX`), `target` лишається 4096 (`JSON_MAX`). Після злиття доріжок експорт є завжди: жодних пропусків.
        self.assertEqual(self.js['PREV_MAX'], 65536)
        self.assertEqual(fe.LIMITS['prev'], self.js['PREV_MAX'])

    def test_flow_limit_matches(self):
        self.assertEqual(fe.LIMITS['flow'], self.js['FLOW_MAX'])

    def test_at_limit_matches(self):
        self.assertEqual(fe.LIMITS['at'], self.js['AT_MAX'])

    def test_reply_id_limit_matches(self):
        self.assertEqual(fe.REPLY_ID_MAX, self.js['REPLY_ID_MAX'])

    def test_replies_limit_matches(self):
        # Стеля гілки відповідей: JS тримає її в `addReply` (`REPLIES_MAX`), сервер — у `LIMITS['replies']`.
        self.assertEqual(fe.LIMITS['replies'], self.js['REPLIES_MAX'])

    # Лише Python (`LIMITS['edits']` = 2000 записів) JS-аналога не має: це не пропуск, а свідома відсутність.


class SharedFixture(unittest.TestCase):
    """Кожен випадок фікстури, згенерованої JS-моделлю, мусить дати те саме `expect` у Python. Розбіжність — вада порту, не фікстури."""

    @classmethod
    def setUpClass(cls):
        with open(FIXTURE, encoding='utf-8') as f:
            cls.cases = json.load(f)

    def test_fixture_size(self):
        self.assertEqual(len(self.cases), 288)                         # перегенеруйте: node tests/fixtures/gen-flow-edit-landed.mjs
        self.assertEqual(len({c['name'] for c in self.cases}), 288, 'імена унікальні')
        self.assertEqual({c['expect'] for c in self.cases}, {True, False})

    def test_every_case_agrees_with_the_js_model(self):
        bad = []
        for c in self.cases:
            got = fe.landed(c['raw'], c['edit'], c.get('edits', []))
            if got is not c['expect']:
                bad.append((c['name'], got, c['expect']))
        self.assertEqual(bad, [])

    def test_the_inner_function_agrees_too_so_the_safety_net_hides_nothing(self):
        bad = [c['name'] for c in self.cases if fe._landed(c['raw'], c['edit'], c.get('edits', [])) is not c['expect']]
        self.assertEqual(bad, [])

    def test_every_case_via_json_round_trip_is_stable(self):
        for c in self.cases:                                           # результат не залежить від того, що діди й копії тих самих даних — різні обʼєкти
            raw, ed, eds = json.loads(json.dumps(c['raw'])), json.loads(json.dumps(c['edit'])), json.loads(json.dumps(c.get('edits', [])))
            self.assertIs(fe.landed(raw, ed, eds), c['expect'], c['name'])


if __name__ == '__main__':
    unittest.main()
