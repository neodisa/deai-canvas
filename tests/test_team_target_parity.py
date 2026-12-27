"""Кому піде відповідь чи закриття за id: вікно (`app/agent-team-cards.js` `targetOf`) і сервер (`bin/inbox.py` `find_target`) мусять сказати те саме —
інакше дизайнер бачив би одного адресата, а писалось би іншому."""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
spec = importlib.util.spec_from_file_location('deai_inbox_parity', os.path.join(ROOT, 'bin', 'inbox.py'))
inbox = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inbox)
NODE = shutil.which('node')
with open(os.path.join(ROOT, 'tests', 'fixtures', 'team-target.json'), encoding='utf-8') as f:
    CASES = json.load(f)


def server(raw):
    kind, found = inbox.find_target(raw.strip().lower(), CASES['local'], lambda: CASES['team'])
    return [{'local': 'local', 'project': 'team'}[kind], found['id']] if kind in ('local', 'project') else None


@unittest.skipUnless(NODE, 'node недоступний')
class Targets(unittest.TestCase):
    def test_the_window_names_the_same_target_as_the_server(self):
        code = ("import('./app/agent-team-cards.js').then(m=>{const c=JSON.parse(process.argv[1]);"
                "console.log(JSON.stringify(c.ids.map(id=>{const x=m.targetOf(id,c);return x.comment?[x.kind,x.comment.id]:null})))})")
        out = subprocess.run([NODE, '--input-type=module', '-e', code, json.dumps(CASES)], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(out.returncode, 0, out.stderr)
        window = dict(zip(CASES['ids'], json.loads(out.stdout)))
        self.assertEqual(window, {raw: server(raw) for raw in CASES['ids']})
        self.assertIn(['local', 'both-111'], window.values())
        self.assertIn(['team', 'ABCDEF-1'], window.values())


if __name__ == '__main__':
    unittest.main()
