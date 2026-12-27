"""«Хуки» і «Скіли» по HTTP (A5, спека A3a): маршрути `/api/agent/behaviour` з охоронцем і те, що справді доходить до фальшивого `claude` справжнього чату
(прапори процесу й рядки ходів). Сервер — у процесі тесту."""
import http.client
import json
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import serve  # noqa: E402
import spaces  # noqa: E402
import test_agent_http as ht  # noqa: E402  (модуль, не клас: його тести тут не збираються вдруге)
import scenarios  # noqa: E402  (теку `tests/fixtures/claude` у `sys.path` ставить `test_agent_http`)

setUpModule, tearDownModule = ht.setUpModule, ht.tearDownModule


def put(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text if isinstance(text, str) else json.dumps(text))


def tree(root):
    out = {}
    for base, dirs, files in os.walk(root):
        for n in dirs + files:
            st = os.lstat(os.path.join(base, n))
            out[os.path.join(base, n)] = (st.st_mtime_ns, st.st_size)
    return out


class Machine(ht.Http):
    def setUp(self):
        super().setUp()
        self.cl = os.path.join(self.home, '.claude')
        self.addCleanup(shutil.rmtree, self.cl, True)
        self.sid = self.legacy_id
        for sid in (self.legacy_id, self.p_id):                    # реєстр спільний для класу: кожен тест починає з типового вибору
            spaces.set_agent_behaviour(sid, hooks='off', skills=[])
            self.addCleanup(spaces.set_agent_behaviour, sid, 'off', [])

    def skill(self, name, desc='d'):
        put(os.path.join(self.cl, 'skills', name, 'SKILL.md'), '---\ndescription: %s\n---\n' % desc)

    def reg_text(self):
        with open(spaces.registry_path(), encoding='utf-8') as f:
            return f.read()

    def path(self, space=None):
        return '/api/agent/behaviour?space=' + (space or self.sid)


class Routes(Machine):
    def test_defaults_when_nothing_was_chosen(self):
        st, d = self.call('GET', self.path())
        self.assertEqual(st, 200)
        self.assertEqual((d['ok'], d['hooks'], d['skills']), (True, 'off', []))
        self.assertEqual(d['found'], {'hooks': [], 'plugins': [], 'skills': []})

    def cache_headers(self, method, path, body=None):
        """Усі заголовки `Cache-Control` відповіді (за кількістю їх має бути рівно один) і статус."""
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=10)
        self.addCleanup(conn.close)
        hdr = dict(self.hdr, **{'Content-Type': 'application/json'})
        conn.request(method, path, body=json.dumps(body or {}) if method == 'POST' else None, headers=hdr)
        r = conn.getresponse()
        r.read()
        return r.status, [v for k, v in r.getheaders() if k.lower() == 'cache-control']

    def test_the_answer_with_the_hook_commands_is_never_kept_by_the_browser(self):
        self.assertEqual(self.cache_headers('GET', self.path()), (200, ['no-store']))
        self.assertEqual(self.cache_headers('GET', '/api/agent/behaviour?space=nobody'), (404, ['no-store']))

    def test_the_post_answer_and_other_json_routes_keep_the_usual_cache_header(self):
        self.assertEqual(self.cache_headers('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'off'}), (200, ['no-cache']))
        self.assertEqual(self.cache_headers('GET', '/api/agent/runtime?busy=1'), (200, ['no-cache']))

    def test_found_lists_what_is_on_the_machine_and_marks_the_canvas_hook(self):
        self.skill('alpha', 'Alpha one')
        put(os.path.join(self.cl, 'settings.json'), {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'curl localhost:%d/api/x' % self.port}]},
                                                                      {'hooks': [{'type': 'command', 'command': 'echo other'}]}]}})
        d = self.call('GET', self.path())[1]
        self.assertEqual([(s['name'], s['source'], s['desc']) for s in d['found']['skills']], [('alpha', 'user', 'Alpha one')])
        self.assertEqual([(h['command'][:4], h['canvas']) for h in d['found']['hooks']], [('curl', True), ('echo', False)])

    def test_the_canvas_mark_knows_this_servers_port(self):
        put(os.path.join(self.cl, 'settings.json'), {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'curl localhost:%d/x' % (self.port + 1)}]}]}})
        self.assertFalse(self.call('GET', self.path())[1]['found']['hooks'][0]['canvas'])

    def test_post_changes_the_choice_and_get_reads_it_back(self):
        self.skill('alpha')
        self.skill('beta')
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'}), (200, {'ok': True, 'hooks': 'all', 'skills': []}))
        st, d = self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': ['beta', 'alpha']})
        self.assertEqual((st, d['hooks'], d['skills']), (200, 'all', ['beta', 'alpha']))
        d = self.call('GET', self.path())[1]
        self.assertEqual((d['hooks'], d['skills']), ('all', ['beta', 'alpha']))

    def test_the_choice_survives_a_restart_of_the_agent_node(self):
        self.skill('alpha')
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all', 'skills': ['alpha']})
        self._drop_hub()
        d = self.call('GET', self.path())[1]
        self.assertEqual((d['hooks'], d['skills']), ('all', ['alpha']))
        rec = next(s for s in json.loads(self.reg_text())['spaces'] if s['id'] == self.sid)
        self.assertEqual((rec['agentHooks'], rec['agentSkills']), ('all', ['alpha']))

    def test_each_space_has_its_own_choice(self):
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'})
        self.assertEqual(self.call('GET', self.path(self.p_id))[1]['hooks'], 'off')

    def test_an_empty_post_changes_nothing_and_answers_with_the_current_choice(self):
        before = self.reg_text()
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid})[1]['hooks'], 'off')
        self.assertEqual(self.reg_text(), before)

    def test_unknown_skill_and_bad_shapes_are_400_and_write_nothing(self):
        self.skill('alpha')
        before = self.reg_text()
        for body, code in (({'skills': ['nope']}, 'bad-skill'), ({'skills': 'alpha'}, 'bad-skill'), ({'skills': None}, 'bad-skill'), ({'skills': ['a b']}, 'bad-skill'),
                           ({'skills': [1]}, 'bad-skill'), ({'hooks': 'on'}, 'bad-hooks'), ({'hooks': None}, 'bad-hooks'), ({'hooks': 1}, 'bad-hooks'),
                           ({'hooks': 'all', 'skills': ['nope']}, 'bad-skill')):
            st, d = self.call('POST', '/api/agent/behaviour', dict(body, space=self.sid))
            self.assertEqual((st, d['error'], d['ok']), (400, code, False), body)
        self.assertEqual(self.reg_text(), before)

    def test_a_list_the_skills_line_cannot_hold_is_refused_as_full_and_writes_nothing(self):
        names = ['k%02d-' % i + 'y' * 60 for i in range(12)]
        for n in names:
            self.skill(n)
        before = self.reg_text()
        st, d = self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': names})
        self.assertEqual((st, d['error'], d['ok']), (400, 'skills-full', False))
        self.assertEqual(self.reg_text(), before)
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': names[:3]})[1]['skills'], names[:3])

    def test_the_choice_can_be_saved_while_an_update_is_being_applied(self):
        hub = serve._agent(self.port)
        hub.begin_update()                                  # свідомо: запис пише лише `spaces.json` і нічого не стартує, тож `updating` тут не відповідають
        self.addCleanup(hub.end_update)
        st, d = self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'})
        self.assertEqual((st, d['hooks']), (200, 'all'))

    def test_an_unknown_or_missing_space_is_404(self):
        for body in ({'space': 'ghost', 'hooks': 'all'}, {'hooks': 'all'}, {'space': 7, 'hooks': 'all'}):
            self.assertEqual(self.call('POST', '/api/agent/behaviour', body)[0:2][0], 404, body)
        st, d = self.call('GET', '/api/agent/behaviour?space=ghost')[0:2]
        self.assertEqual((st, d), (404, {'ok': False, 'error': 'not-found'}))
        self.assertEqual(self.call('GET', '/api/agent/behaviour')[0], 404)

    def test_the_guard_covers_both_methods(self):
        bare = {k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}
        self.assertEqual(self.call('GET', self.path(), None, bare), (403, {'ok': False, 'error': 'ui-token'}))
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'}, bare), (403, {'ok': False, 'error': 'ui-token'}))
        foreign = dict(self.hdr, Origin='http://evil.example')
        self.assertEqual(self.call('GET', self.path(), None, foreign)[1]['error'], 'foreign-origin')
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'}, foreign)[1]['error'], 'foreign-origin')
        nofetch = {k: v for k, v in self.hdr.items() if k != 'Sec-Fetch-Site'}
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'}, nofetch)[1]['error'], 'foreign-origin')
        self.assertEqual(self.call('GET', self.path())[1]['hooks'], 'off', 'жоден відхилений запит нічого не змінив')

    def test_it_is_a_registry_route_the_space_is_a_parameter_not_a_task_prefix(self):
        self.assertEqual(self.call('POST', '/t/a/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'})[0], 400)

    def test_reading_never_writes_the_designers_files(self):
        self.skill('alpha')
        put(os.path.join(self.cl, 'settings.json'), {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'echo x'}]}]}})
        before = tree(self.cl)
        self.call('GET', self.path())
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all', 'skills': ['alpha']})
        self.assertEqual(tree(self.cl), before)


class Chat(Machine):
    """Що справді доходить до фальшивого `claude` чату цього простору: прапори процесу (`argv`) і рядки ходів (`user`)."""

    def start(self):
        d = tempfile.mkdtemp(prefix='beh-log-')
        self.addCleanup(shutil.rmtree, d, True)
        self.log = os.path.join(d, 'fake.log')
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = json.dumps(scenarios.seam_argv(scenarios.write_scenario(d, 'turn_text'), self.log))
        self._drop_hub()                                   # новий вузол прочитає команду фальшивого `claude`; старий вимикається, а не губиться

    def rows(self, kind):
        try:
            with open(self.log, encoding='utf-8') as f:
                out = [json.loads(x)['msg'] for x in f if x.strip() and json.loads(x)['kind'] == kind]
                return [scenarios.without_standing_rule(a) for a in out] if kind == 'argv' else out
        except FileNotFoundError:
            return []

    def turn(self, text='go'):
        before = len(self.rows('user'))
        self.assertEqual(self.call('POST', '/t/a/api/agent/send', {'text': text})[0], 200)
        self.assertTrue(ht.wait_for(lambda: len(self.rows('user')) == before + 1))
        self.assertTrue(ht.wait_for(lambda: serve._AGENT.busy() == 0))

    def blocks(self, n):
        """Тексти блоків n-го рядка користувача, який дістав `claude`."""
        return [b['text'] for b in json.loads(self.rows('user')[n])['message']['content'] if b.get('type') == 'text']

    @staticmethod
    def flag(argv, name):
        return argv[argv.index(name) + 1] if name in argv else None

    def test_by_default_hooks_are_disabled_and_no_skills_line_is_sent(self):
        self.start()
        self.turn()
        (argv,) = self.rows('argv')
        self.assertEqual(self.flag(argv, '--settings'), '{"disableAllHooks":true}')
        self.assertEqual(self.blocks(0), ['go'])

    def test_all_hooks_and_a_skill_reach_the_new_chat_the_line_in_the_turn_and_not_in_the_system_prompt(self):
        self.skill('alpha')
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all', 'skills': ['alpha']})
        self.start()
        self.turn()
        (argv,) = self.rows('argv')
        self.assertNotIn('--settings', argv)
        self.assertNotIn('disableAllHooks', ' '.join(argv))
        self.assertEqual(self.blocks(0), ['Use these skills for this work: alpha.', 'go'], 'рядок скілів — перший блок ходу')
        system = self.flag(argv, '--append-system-prompt')
        self.assertIn('Deai Canvas agent mode', system)
        self.assertNotIn('Use these skills', system)

    def test_a_change_between_turns_reaches_the_open_chat_at_its_next_turn_without_a_restart(self):
        self.skill('alpha')
        self.skill('beta')
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': ['alpha']})
        self.start()
        self.turn('one')
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': ['beta', 'alpha']})
        self.turn('two')
        self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'skills': []})
        self.turn('three')
        self.assertEqual(self.blocks(0), ['Use these skills for this work: alpha.', 'one'])
        self.assertEqual(self.blocks(1), ['Use these skills for this work: beta, alpha.', 'two'])
        self.assertEqual(self.blocks(2), ['three'])
        self.assertEqual(len(self.rows('argv')), 1, 'процес не перезапускався: зміна лише скілів його не чіпає, хуки лишились такими, з якими він стартував')
        self.assertEqual(self.flag(self.rows('argv')[0], '--settings'), '{"disableAllHooks":true}')

    def test_a_change_of_hooks_over_http_reaches_the_open_chat_at_its_next_turn_in_both_directions(self):
        self.start()
        self.turn('one')
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'all'})[0], 200)
        self.turn('two')
        self.assertEqual(self.call('POST', '/api/agent/behaviour', {'space': self.sid, 'hooks': 'off'})[0], 200)
        self.turn('three')
        argvs = self.rows('argv')
        self.assertEqual(len(argvs), 3, 'кожна зміна хуків — новий процес на наступному ході')
        self.assertEqual([self.flag(a, '--settings') for a in argvs], ['{"disableAllHooks":true}', None, '{"disableAllHooks":true}'])
        self.assertEqual([self.flag(a, '--resume') is not None for a in argvs], [False, True, True], 'другий і третій процеси продовжують розмову')
        self.assertEqual(self.flag(argvs[1], '--resume'), self.flag(argvs[2], '--resume'))
        hub = serve._agent(self.port)
        events = hub.ring(self.sid, 'a', hub.current_chat(self.sid, 'a')).since(0)
        self.assertEqual([e for e in events if e['type'] == 'error'], [], 'зупинка заради нових прапорів не помилка')
