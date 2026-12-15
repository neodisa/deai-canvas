"""Що знайдено на машині для розділу «Режим агента» (A5, спека A3a): хуки ваших і просторових налаштувань, плагіни з хуками, скіли; ознака
«Канвас»; межі читання; жодного запису. Усе читається з тимчасової домівки: справжній `~/.claude` не чіпається."""
import builtins
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_discover as ab  # noqa: E402

PORT = 4999


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(data if isinstance(data, str) else json.dumps(data))
    return path


def skill(root, name, body):
    return put(os.path.join(root, name, 'SKILL.md'), body)


def hook(cmd, matcher=None):
    g = {'hooks': [{'type': 'command', 'command': cmd}]}
    if matcher is not None:
        g['matcher'] = matcher
    return g


class Machine(unittest.TestCase):
    """Тимчасова «машина»: домівка з `.claude`, простір із `.claude` проєкту."""

    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix='behaviour-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.home = os.path.join(self.tmp, 'home')
        self.space = os.path.join(self.tmp, 'work', 'studio')
        os.makedirs(self.space)
        self.cl = os.path.join(self.home, '.claude')
        self.pl = os.path.join(self.cl, 'plugins')

    def settings(self, data, where='user'):
        path = {'user': os.path.join(self.cl, 'settings.json'), 'project': os.path.join(self.space, '.claude', 'settings.json'),
                'local': os.path.join(self.space, '.claude', 'settings.local.json')}[where]
        return put(path, data)

    def plugin(self, pid, hooks=None, manifest=None, skills=None, installed=True, version='1.0.0'):
        name, _, market = pid.partition('@')
        root = os.path.join(self.pl, 'cache', market, name, version)
        os.makedirs(root, exist_ok=True)
        if manifest is not False:
            put(os.path.join(root, '.claude-plugin', 'plugin.json'), manifest if manifest is not None else {'name': name})
        if hooks is not None:
            put(os.path.join(root, 'hooks', 'hooks.json'), {'hooks': hooks})
        for sk, body in (skills or {}).items():
            skill(os.path.join(root, 'skills'), sk, body)
        if installed:
            reg = os.path.join(self.pl, 'installed_plugins.json')
            cur = {'version': 2, 'plugins': {}}
            if os.path.exists(reg):
                with open(reg, encoding='utf-8') as f:
                    cur = json.load(f)
            cur['plugins'][pid] = [{'scope': 'user', 'installPath': root, 'version': version}]
            put(reg, cur)
        return root

    def found(self, port=PORT, space=...):
        return ab.discover(self.home, self.space if space is ... else space, port)


class Hooks(Machine):
    def test_hooks_come_from_user_project_and_local_settings_in_that_order(self):
        self.settings({'hooks': {'Stop': [hook('echo user', '')], 'SessionStart': [hook('echo start')]}})
        self.settings({'hooks': {'UserPromptSubmit': [hook('echo project', 'Bash')]}}, 'project')
        self.settings({'hooks': {'PreToolUse': [hook('echo local')]}}, 'local')
        got = [(h['source'], h['event'], h['matcher'], h['command']) for h in self.found()['hooks']]
        self.assertEqual(got, [('user', 'Stop', '', 'echo user'), ('user', 'SessionStart', '', 'echo start'),
                               ('project', 'UserPromptSubmit', 'Bash', 'echo project'), ('local', 'PreToolUse', '', 'echo local')])

    def test_nothing_on_the_machine_is_an_empty_answer_not_an_error(self):
        self.assertEqual(self.found(), {'hooks': [], 'plugins': [], 'skills': []})
        self.assertEqual(ab.discover(os.path.join(self.tmp, 'nowhere'), None, PORT), {'hooks': [], 'plugins': [], 'skills': []})

    def test_a_space_without_a_usable_path_reads_only_the_users_settings(self):
        self.settings({'hooks': {'Stop': [hook('echo user')]}})
        self.settings({'hooks': {'Stop': [hook('echo project')]}}, 'project')
        put(os.path.join(self.tmp, 'relative', 'dir', '.claude', 'settings.json'), {'hooks': {'Stop': [hook('echo relative')]}})
        was = os.getcwd()
        os.chdir(self.tmp)                                    # відносний шлях простору не читається відносно робочої теки процесу
        self.addCleanup(os.chdir, was)
        for sp in (None, '', 'relative/dir', 7):
            self.assertEqual([h['source'] for h in self.found(space=sp)['hooks']], ['user'], repr(sp))

    def test_garbage_settings_are_skipped_without_losing_the_rest(self):
        put(os.path.join(self.cl, 'settings.json'), '{not json')
        self.settings({'hooks': {'Stop': [hook('echo project')]}}, 'project')
        self.settings({'hooks': 'nope'}, 'local')
        self.assertEqual([h['command'] for h in self.found()['hooks']], ['echo project'])
        for bad in ({'hooks': {'Stop': 'x'}}, {'hooks': {'Stop': [7, {'hooks': 3}, {'hooks': [4, {'type': 'command'}]}]}}, {'hooks': []}, [], 3):
            self.settings(bad)
            self.assertEqual([h['source'] for h in self.found()['hooks'] if h['source'] == 'user'], [], repr(bad))

    def test_other_hook_types_are_listed_by_their_type_and_never_marked_canvas(self):
        self.settings({'hooks': {'Stop': [{'hooks': [{'type': 'prompt', 'prompt': 'http://localhost:4999/api/autosync'}]}]}})
        (h,) = self.found()['hooks']
        self.assertEqual((h['command'], h['canvas']), ('[prompt]', False))

    def test_strings_are_cleaned_and_capped(self):
        self.settings({'hooks': {'E' * 90: [hook('x‮' + 'y' * 900, 'm' * 400)], 'Stop\n': [hook('ok')]}})
        hooks = self.found()['hooks']
        self.assertEqual(len(hooks), 2)
        self.assertEqual(hooks[0]['event'], 'E' * 39 + '…')
        self.assertEqual(len(hooks[0]['command']), ab.CMD_MAX)
        self.assertNotIn('‮', hooks[0]['command'])
        self.assertEqual(len(hooks[0]['matcher']), ab.FIELD_MAX)
        self.assertEqual(hooks[1]['event'], 'Stop')

    def test_the_number_of_hooks_is_capped(self):
        self.settings({'hooks': {'Stop': [hook('c%d' % i) for i in range(ab.HOOKS_MAX + 50)]}})
        self.assertEqual(len(self.found()['hooks']), ab.HOOKS_MAX)

    def test_a_file_over_the_size_cap_is_ignored(self):
        path = self.settings({'hooks': {'Stop': [hook('echo big')]}})
        with open(path, 'a', encoding='utf-8') as f:
            f.write(' ' * (ab.FILE_MAX + 1))
        self.assertEqual(self.found()['hooks'], [])

    def test_a_deeply_nested_settings_file_does_not_lose_the_hooks_of_the_other_files(self):
        deep = '[' * 100000 + ']' * 100000                                    # у межах `FILE_MAX`, але глибина валить розбір (`RecursionError`)
        self.assertLess(len(deep), ab.FILE_MAX)
        put(os.path.join(self.cl, 'settings.json'), deep)
        self.settings({'hooks': {'Stop': [hook('echo project')]}}, 'project')
        self.assertEqual([h['command'] for h in self.found()['hooks']], ['echo project'])

    def test_a_file_that_fails_while_its_hooks_are_listed_does_not_lose_the_others(self):
        self.settings({'hooks': {'Stop': [hook('echo user')]}})
        self.settings({'hooks': {'Stop': [hook('echo project')]}}, 'project')
        real = ab._hooks_of

        def flaky(settings, source, out, canvas=None):
            if source == 'user':
                raise RuntimeError('boom')
            return real(settings, source, out, canvas)
        with mock.patch.object(ab, '_hooks_of', side_effect=flaky) as seen:
            self.assertEqual([h['command'] for h in self.found()['hooks']], ['echo project'])
        self.assertGreaterEqual(seen.call_count, 2, 'збійний файл справді був спробуваний')

    def test_only_a_regular_file_within_the_cap_is_read(self):
        fifo = os.path.join(self.tmp, 'pipe')
        os.mkfifo(fifo)                                       # канал не відкривається взагалі: читання зависло б
        self.assertIsNone(ab._regular(fifo, 10))
        self.assertIsNone(ab._regular(os.path.join(self.tmp, 'nowhere'), 10))
        self.assertIsNone(ab._regular(self.tmp, 10))
        small = put(os.path.join(self.tmp, 'small'), 'abc')
        self.assertEqual(ab._regular(small, 10), 3)
        self.assertIsNone(ab._regular(small, 2))


class CanvasMark(Machine):
    def mark(self, cmd, port=PORT):
        self.settings({'hooks': {'Stop': [hook(cmd)]}})
        return self.found(port)['hooks'][0]['canvas']

    def test_the_canvas_port_on_a_local_host_marks_the_hook(self):
        for cmd in ('curl -s http://localhost:4999/anything', 'curl http://127.0.0.1:4999/x', 'curl -g "http://[::1]:4999/x"',
                    'wget localhost:4999'):
            self.assertTrue(self.mark(cmd), cmd)

    def test_another_port_or_a_longer_number_does_not(self):
        for cmd in ('curl http://localhost:9999/x', 'curl http://localhost:49999/x', 'curl http://localhost:499/x', 'curl http://example.com:4999/x',
                    'echo 4999', 'python3 build.py'):
            self.assertFalse(self.mark(cmd), cmd)

    def test_the_canvas_api_paths_mark_the_hook(self):
        for cmd in ('curl -X POST $URL/api/autosync', 'curl "$BASE/api/agent-state/claude/stop/studio"', 'curl $B/api/claude-status'):
            self.assertTrue(self.mark(cmd), cmd)

    def test_every_listed_canvas_path_is_a_real_route_of_the_server(self):
        with open(os.path.join(ROOT, 'app', 'serve.py'), encoding='utf-8') as f:
            src = f.read()
        for p in ab.CANVAS_PATHS:
            self.assertTrue(("'%s" % p) in src or ('"%s' % p) in src, p)

    def test_the_script_a_command_names_is_read(self):
        script = put(os.path.join(self.home, 'tools', 'sync.py'), 'import urllib.request\nurllib.request.urlopen("http://localhost:4999/x")\n')
        self.assertTrue(self.mark('python3 "%s"' % script))
        put(script, 'print("nothing here")\n')
        self.assertFalse(self.mark('python3 "%s"' % script))

    def test_home_and_project_placeholders_in_the_command_are_expanded(self):
        put(os.path.join(self.home, 'tools', 'a.sh'), 'curl localhost:4999\n')
        put(os.path.join(self.space, 'hooks', 'b.sh'), 'curl localhost:4999\n')
        for cmd in ('sh $HOME/tools/a.sh', 'sh "${HOME}/tools/a.sh"', 'sh ~/tools/a.sh', 'sh "$CLAUDE_PROJECT_DIR/hooks/b.sh"'):
            self.assertTrue(self.mark(cmd), cmd)

    def test_a_script_over_the_size_cap_or_a_missing_one_is_not_read(self):
        big = put(os.path.join(self.home, 'tools', 'big.py'), '# localhost:4999\n' + ' ' * ab.SCRIPT_MAX)
        self.assertFalse(self.mark('python3 %s' % big))
        self.assertFalse(self.mark('python3 %s' % os.path.join(self.home, 'tools', 'missing.py')))

    def test_only_the_first_three_script_paths_of_a_command_are_read(self):
        scripts = [put(os.path.join(self.home, 'tools', 's%d.py' % i), 'curl localhost:4999\n' if i == 3 else 'pass\n') for i in range(4)]
        self.assertFalse(self.mark('python3 ' + ' '.join(scripts)))
        self.assertTrue(self.mark('python3 ' + ' '.join(reversed(scripts))))

    def test_a_script_outside_the_home_and_the_space_is_never_opened(self):
        elsewhere = put(os.path.join(self.tmp, 'elsewhere', 'x.py'), 'curl localhost:4999\n')
        with mock.patch.object(ab, '_read_head') as read:
            self.assertFalse(self.mark('python3 %s' % elsewhere))
            link = os.path.join(self.home, 'tools', 'link.py')
            os.makedirs(os.path.dirname(link), exist_ok=True)
            os.symlink(elsewhere, link)                                       # посилання з домівки назовні — теж «назовні»
            self.assertFalse(self.mark('python3 %s' % link))
        read.assert_not_called()

    def test_only_script_like_files_are_read(self):
        put(os.path.join(self.home, 'tools', 'data.txt'), 'localhost:4999')
        self.assertFalse(self.mark('cat %s' % os.path.join(self.home, 'tools', 'data.txt')))

    def test_the_mark_is_generic_no_name_of_a_team_or_skill_is_in_the_module(self):
        with open(os.path.join(ROOT, 'app', 'agent_discover.py'), encoding='utf-8') as f:
            src = f.read().lower()
        for word in ('liga', 'ліга', 'dev-pipeline', 'pipeline', 'united', 'canvas_autosync'):
            self.assertNotIn(word, src, word)

    def test_no_mark_when_the_port_is_unknown_and_no_path_matches(self):
        self.assertFalse(self.mark('curl http://localhost:4999/x', port=None))


class Plugins(Machine):
    def test_enabled_installed_plugins_with_hooks_are_listed_with_their_events(self):
        self.settings({'enabledPlugins': {'p1@mk': True, 'p2@mk': False, 'p3@mk': True, 'gone@mk': True}})
        self.plugin('p1@mk', hooks={'Stop': [hook('x')], 'PreToolUse': [hook('y')], 'Empty': []})
        self.plugin('p2@mk', hooks={'Stop': [hook('x')]})
        self.plugin('p3@mk')                                  # без хуків: у списку його нема
        self.assertEqual(self.found()['plugins'], [{'id': 'p1@mk', 'events': ['PreToolUse', 'Stop']}])

    def test_an_install_without_the_registry_is_found_in_the_cache_layout_newest_version_first(self):
        self.settings({'enabledPlugins': {'p1@mk': True}})
        old = self.plugin('p1@mk', hooks={'Old': [hook('x')]}, installed=False, version='9.0.0')       # імʼя «більше», але версія старша за часом
        os.utime(old, (1, 1))
        self.plugin('p1@mk', hooks={'New': [hook('x')]}, installed=False, version='10.0.0')
        self.assertEqual(self.found()['plugins'], [{'id': 'p1@mk', 'events': ['New']}])

    def test_the_plugin_registry_is_read_once_per_discovery_not_once_per_plugin(self):
        for n in ('one', 'two', 'three'):
            self.plugin('%s@mk' % n, hooks={'Stop': [hook('echo')]})
        self.settings({'enabledPlugins': {'one@mk': True, 'two@mk': True, 'three@mk': True}})
        real = ab._read_json
        reg = os.path.join(self.pl, 'installed_plugins.json')
        with mock.patch.object(ab, '_read_json', side_effect=real) as spy:
            self.assertEqual(len(self.found()['plugins']), 3)
        self.assertEqual([c.args[0] for c in spy.call_args_list].count(reg), 1)

    def test_one_plugin_that_fails_is_skipped_and_the_others_are_listed(self):
        self.plugin('good@mk', hooks={'Stop': [hook('echo')]})
        self.plugin('bad@mk', hooks={'Stop': [hook('echo')]})
        self.settings({'enabledPlugins': {'good@mk': True, 'bad@mk': True}})
        real = ab._install_path

        def flaky(home, pid, inst):
            if pid == 'bad@mk':
                raise OSError('vanished')
            return real(home, pid, inst)
        with mock.patch.object(ab, '_install_path', side_effect=flaky) as seen:
            self.assertEqual([p['id'] for p in self.found()['plugins']], ['good@mk'])
        self.assertEqual(seen.call_count, 2, 'збійний плагін справді був спробуваний')

    def test_a_plugin_whose_hooks_cannot_be_read_does_not_hide_the_other_plugins(self):
        self.plugin('good@mk', hooks={'Stop': [hook('echo')]})
        self.plugin('bad@mk', hooks={'Stop': [hook('echo')]})
        self.settings({'enabledPlugins': {'good@mk': True, 'bad@mk': True}})
        real = ab._plugin_hook_sources

        def flaky(path):
            if os.sep + 'bad' + os.sep in path:
                raise RuntimeError('boom')
            return real(path)
        with mock.patch.object(ab, '_plugin_hook_sources', side_effect=flaky) as seen:
            self.assertEqual([p['id'] for p in self.found()['plugins']], ['good@mk'])
        self.assertEqual(seen.call_count, 2)

    def test_the_registry_path_outside_the_plugins_folder_is_not_followed(self):
        self.settings({'enabledPlugins': {'p1@mk': True}})
        outside = os.path.join(self.tmp, 'elsewhere')
        put(os.path.join(outside, 'hooks', 'hooks.json'), {'hooks': {'Stop': [hook('x')]}})
        put(os.path.join(self.pl, 'installed_plugins.json'), {'version': 2, 'plugins': {'p1@mk': [{'installPath': outside}]}})
        self.assertEqual(self.found()['plugins'], [])

    def test_a_cache_folder_that_is_a_link_out_of_the_plugins_folder_is_not_followed(self):
        self.settings({'enabledPlugins': {'p1@mk': True}})
        outside = os.path.join(self.tmp, 'elsewhere')
        put(os.path.join(outside, 'hooks', 'hooks.json'), {'hooks': {'Stop': [hook('x')]}})
        os.makedirs(os.path.join(self.pl, 'cache', 'mk', 'p1'))
        os.symlink(outside, os.path.join(self.pl, 'cache', 'mk', 'p1', '1.0.0'))
        self.assertEqual(self.found()['plugins'], [])

    def test_a_dotted_part_of_the_id_never_walks_out_of_the_cache_layout(self):
        self.settings({'enabledPlugins': {'a@..': True}})
        os.makedirs(os.path.join(self.pl, 'cache'))
        put(os.path.join(self.pl, 'a', '1.0.0', 'hooks', 'hooks.json'), {'hooks': {'Stop': [hook('x')]}})     # `cache/../a` — тека поруч із кешем
        self.assertEqual(self.found()['plugins'], [])

    def test_a_broken_entry_in_the_cache_does_not_hide_the_plugin(self):
        self.settings({'enabledPlugins': {'p1@mk': True}})
        self.plugin('p1@mk', hooks={'Stop': [hook('x')]}, skills={'s': '---\ndescription: d\n---\n'}, installed=False)
        base = os.path.join(self.pl, 'cache', 'mk', 'p1')
        os.symlink('loop', os.path.join(base, 'loop'))                         # посилання саме на себе: `is_dir()` і `stat()` кидають `OSError`
        got = self.found()
        self.assertEqual(got['plugins'], [{'id': 'p1@mk', 'events': ['Stop']}])
        self.assertEqual([x['name'] for x in got['skills']], ['p1:s'])

    def test_the_modification_time_of_an_entry_that_cannot_be_read_is_zero(self):
        class Gone:
            def stat(self):
                raise OSError('vanished')
        self.assertEqual(ab._mtime(Gone()), 0.0)

    def test_hooks_declared_in_the_manifest_count_inline_or_by_a_relative_path(self):
        self.settings({'enabledPlugins': {'a@mk': True, 'b@mk': True, 'c@mk': True}})
        self.plugin('a@mk', manifest={'name': 'a', 'hooks': {'Stop': [hook('x')]}})
        root_b = self.plugin('b@mk', manifest={'name': 'b', 'hooks': './extra/h.json'})
        put(os.path.join(root_b, 'extra', 'h.json'), {'hooks': {'SessionStart': [hook('x')]}})
        self.plugin('c@mk', manifest={'name': 'c', 'hooks': '../../../../../../../outside.json'})
        put(os.path.join(self.tmp, 'outside.json'), {'hooks': {'Evil': [hook('x')]}})
        self.assertEqual(self.found()['plugins'], [{'id': 'a@mk', 'events': ['Stop']}, {'id': 'b@mk', 'events': ['SessionStart']}])

    def test_a_plugin_enabled_only_in_the_space_settings_counts_and_local_false_wins(self):
        self.settings({'enabledPlugins': {'p1@mk': True, 'p2@mk': True}})
        self.settings({'enabledPlugins': {'p3@mk': True}}, 'project')
        self.settings({'enabledPlugins': {'p2@mk': False}}, 'local')
        for n in ('p1', 'p2', 'p3'):
            self.plugin(n + '@mk', hooks={'Stop': [hook('x')]})
        self.assertEqual([p['id'] for p in self.found()['plugins']], ['p1@mk', 'p3@mk'])

    def test_odd_plugin_ids_and_values_are_ignored_even_when_something_is_installed_there(self):
        odd = {'../x@mk': True, 'a b@mk': True, 'p@mk': 'yes', 'q@mk': [True]}
        self.settings({'enabledPlugins': dict(odd, **{'7': True})})
        reg = {'version': 2, 'plugins': {}}
        for i, pid in enumerate(odd):
            root = os.path.join(self.pl, 'cache', 'mk', 'odd%d' % i, '1.0.0')
            put(os.path.join(root, 'hooks', 'hooks.json'), {'hooks': {'Stop': [hook('x')]}})
            put(os.path.join(root, '.claude-plugin', 'plugin.json'), {'name': 'odd%d' % i})
            reg['plugins'][pid] = [{'installPath': root}]
        put(os.path.join(self.pl, 'installed_plugins.json'), reg)
        self.assertEqual(self.found()['plugins'], [])

    def test_the_number_of_plugins_is_capped(self):
        ids = {'p%d@mk' % i: True for i in range(ab.PLUGINS_MAX + 5)}
        self.settings({'enabledPlugins': ids})
        for pid in ids:
            self.plugin(pid, hooks={'Stop': [hook('x')]}, installed=False)
        self.assertEqual(len(self.found()['plugins']), ab.PLUGINS_MAX)


class Skills(Machine):
    def test_one_broken_skill_folder_does_not_lose_the_other_skills(self):
        skill(os.path.join(self.cl, 'skills'), 'good', '---\ndescription: ok\n---\n')
        skill(os.path.join(self.cl, 'skills'), 'bad', '---\ndescription: boom\n---\n')
        real = ab._frontmatter

        def flaky(text):
            if 'boom' in text:
                raise RuntimeError('boom')
            return real(text)
        with mock.patch.object(ab, '_frontmatter', side_effect=flaky) as seen:
            self.assertEqual([s['name'] for s in self.found()['skills']], ['good'])
        self.assertEqual(seen.call_count, 2, 'збійна тека справді була спробувана')

    def test_an_entry_whose_is_dir_fails_is_not_a_directory(self):
        class Gone:
            def is_dir(self):
                raise OSError('vanished')
        self.assertIs(ab._is_dir(Gone()), False)

    def test_a_folder_that_vanishes_while_listing_is_skipped_not_fatal(self):
        skill(os.path.join(self.cl, 'skills'), 'good', '---\ndescription: ok\n---\n')
        os.makedirs(os.path.join(self.cl, 'skills', 'ghost'))
        real = os.scandir

        class Ghost:                                                       # запис, що зник між переліком і читанням: `is_dir()` кидає
            name = 'ghost'
            path = os.path.join(self.cl, 'skills', 'ghost')

            def is_dir(self):
                raise OSError('vanished')

        class Listing:
            def __init__(self, it):
                self.it = it

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                self.it.close()

            def __iter__(self):
                for e in self.it:
                    yield Ghost() if e.name == 'ghost' else e
        with mock.patch.object(os, 'scandir', side_effect=lambda p: Listing(real(p))):
            self.assertEqual([s['name'] for s in self.found()['skills']], ['good'])

    def test_a_skill_file_over_the_size_cap_is_not_a_skill_and_one_at_the_cap_is(self):
        root = os.path.join(self.cl, 'skills')
        for name in ('over', 'exact'):
            put(os.path.join(root, name, 'SKILL.md'), '---\ndescription: d\n---\n')
        cap = 10 * 1024 * 1024                                                                   # межа названа тут числом: тест не дивиться на сталу модуля, тож зміна самої сталої його червонить
        os.truncate(os.path.join(root, 'over', 'SKILL.md'), cap + 1)                             # розріджений файл: місця на диску майже не займає
        os.truncate(os.path.join(root, 'exact', 'SKILL.md'), cap)
        self.assertEqual([s['name'] for s in self.found()['skills']], ['exact'])
        with mock.patch.object(ab, 'SKILL_FILE_MAX', 50):
            put(os.path.join(root, 'small', 'SKILL.md'), '---\ndescription: d\n---\n')
            put(os.path.join(root, 'big', 'SKILL.md'), '---\ndescription: d\n---\n' + 'x' * 100)
            self.assertEqual(sorted(s['name'] for s in self.found()['skills']), ['small'])

    def test_a_huge_folder_is_looked_at_only_up_to_the_scan_bound(self):
        for i in range(8):
            skill(os.path.join(self.cl, 'skills'), 's%d' % i, '---\ndescription: d\n---\n')
        with mock.patch.object(ab, 'SCAN_MAX', 3):
            self.assertEqual(len(self.found()['skills']), 3)

    def test_user_skills_and_enabled_plugin_skills_with_their_sources(self):
        skill(os.path.join(self.cl, 'skills'), 'beta', '---\nname: beta\ndescription: Beta does things\n---\nbody')
        skill(os.path.join(self.cl, 'skills'), 'alpha', '---\ndescription: "Alpha one"\n---\n')
        self.settings({'enabledPlugins': {'p1@mk': True, 'off@mk': False}})
        self.plugin('p1@mk', skills={'writing': '---\nname: writing\ndescription: Plugin skill\n---\n'})
        self.plugin('off@mk', skills={'hidden': '---\ndescription: x\n---\n'})
        got = [(s['name'], s['source'], s['desc']) for s in self.found()['skills']]
        self.assertEqual(got, [('alpha', 'user', 'Alpha one'), ('beta', 'user', 'Beta does things'), ('p1:writing', 'plugin:p1', 'Plugin skill')])

    def test_the_plugin_name_comes_from_the_manifest_and_falls_back_to_the_id(self):
        self.settings({'enabledPlugins': {'long-id@mk': True, 'bare@mk': True}})
        self.plugin('long-id@mk', manifest={'name': 'short'}, skills={'s': '---\ndescription: d\n---\n'})
        self.plugin('bare@mk', manifest=False, skills={'t': '---\ndescription: d\n---\n'})
        self.assertEqual(sorted(s['name'] for s in self.found()['skills']), ['bare:t', 'short:s'])

    def test_block_scalar_descriptions_and_the_frontmatter_name_win_over_the_folder_name(self):
        skill(os.path.join(self.cl, 'skills'), 'folder', '---\nname: real-name\ndescription: >\n  First line\n  second line\nother: x\n---\n')
        (s,) = self.found()['skills']
        self.assertEqual((s['name'], s['desc']), ('real-name', 'First line second line'))

    def test_the_first_of_two_equal_keys_wins(self):
        skill(os.path.join(self.cl, 'skills'), 'folder', '---\nname: first\nname: second\ndescription: one\ndescription: two\n---\n')
        (s,) = self.found()['skills']
        self.assertEqual((s['name'], s['desc']), ('first', 'one'))

    def test_a_folder_without_skill_md_or_with_a_bad_name_is_skipped(self):
        root = os.path.join(self.cl, 'skills')
        put(os.path.join(root, 'plain', 'README.md'), 'x')
        skill(root, 'bad name', '---\ndescription: d\n---\n')
        skill(root, 'fine', 'no frontmatter at all')
        os.makedirs(os.path.join(root, 'empty'))
        put(os.path.join(root, 'file.md'), 'x')
        self.assertEqual([(s['name'], s['desc']) for s in self.found()['skills']], [('fine', '')])

    def test_a_frontmatter_name_that_is_not_a_valid_name_falls_back_to_the_folder(self):
        skill(os.path.join(self.cl, 'skills'), 'folder', '---\nname: not valid!\ndescription: d\n---\n')
        self.assertEqual([s['name'] for s in self.found()['skills']], ['folder'])

    def test_descriptions_are_cleaned_and_capped_and_only_the_head_of_the_file_is_read(self):
        skill(os.path.join(self.cl, 'skills'), 'a', '---\ndescription: ' + 'x‮' * 400 + '\n---\n')
        (s,) = self.found()['skills']
        self.assertEqual(len(s['desc']), ab.DESC_MAX)
        self.assertNotIn('‮', s['desc'])
        skill(os.path.join(self.cl, 'skills'), 'late', '---\nname: late\n' + 'pad: x\n' * 2000 + 'description: never read\n---\n')
        late = next(s for s in self.found()['skills'] if s['name'] == 'late')
        self.assertEqual(late['desc'], '')

    def test_two_folders_claiming_one_name_give_one_skill(self):
        root = os.path.join(self.cl, 'skills')
        skill(root, 'one', '---\nname: same\ndescription: first\n---\n')
        skill(root, 'two', '---\nname: same\ndescription: second\n---\n')
        self.assertEqual([(s['name'], s['desc']) for s in self.found()['skills']], [('same', 'first')])

    def test_the_number_of_skills_is_capped_and_repeats_are_dropped(self):
        root = os.path.join(self.cl, 'skills')
        for i in range(ab.SKILLS_FOUND_MAX + 30):
            skill(root, 's%04d' % i, '---\ndescription: d\n---\n')
        self.assertEqual(len(self.found()['skills']), ab.SKILLS_FOUND_MAX)
        self.assertEqual(len({s['name'] for s in self.found()['skills']}), ab.SKILLS_FOUND_MAX)

    def test_the_number_of_skill_folders_one_search_opens_is_bounded_even_when_they_add_nothing(self):
        for pid in ('p1@mk', 'p2@mk'):
            self.plugin(pid, skills={'f%02d' % i: '---\nname: dup\n---\n' for i in range(10)})       # усі десять — те саме імʼя: у список іде одне
        self.settings({'enabledPlugins': {'p1@mk': True, 'p2@mk': True}})
        real = ab._read_head
        with mock.patch.object(ab, 'SKILLS_READ_MAX', 5), mock.patch.object(ab, '_read_head', side_effect=real) as seen:
            got = self.found()['skills']
        self.assertEqual(seen.call_count, 5)
        self.assertEqual([x['name'] for x in got], ['p1:dup'], 'що знайдено до межі, лишається в списку')

    def test_a_root_is_not_even_scanned_once_the_limit_is_spent(self):
        for i in range(3):
            skill(os.path.join(self.cl, 'skills'), 'u%d' % i, '---\ndescription: d\n---\n')
        self.plugin('p1@mk', skills={'x': '---\ndescription: d\n---\n'})
        self.settings({'enabledPlugins': {'p1@mk': True}})
        scanned = []
        real = os.scandir

        def spy(path, *a, **k):
            scanned.append(str(path))
            return real(path, *a, **k)
        with mock.patch.object(ab, 'SKILLS_READ_MAX', 3), mock.patch.object(ab.os, 'scandir', side_effect=spy):
            got = self.found()['skills']
        self.assertEqual([x['name'] for x in got], ['u0', 'u1', 'u2'])
        self.assertFalse([p for p in scanned if os.sep + 'p1' + os.sep in p and p.endswith('skills')], scanned)

    def test_the_read_limit_lies_between_the_found_cap_and_five_thousand(self):
        self.assertGreater(ab.SKILLS_READ_MAX, ab.SKILLS_FOUND_MAX)
        self.assertLessEqual(ab.SKILLS_READ_MAX, 5000)


class ReadOnly(Machine):
    def seed(self):
        self.settings({'hooks': {'Stop': [hook('python3 "$HOME/t/x.py"')]}, 'enabledPlugins': {'p1@mk': True}})
        self.settings({'hooks': {'Stop': [hook('echo p')]}}, 'project')
        put(os.path.join(self.home, 't', 'x.py'), 'localhost:4999')
        skill(os.path.join(self.cl, 'skills'), 'a', '---\ndescription: d\n---\n')
        self.plugin('p1@mk', hooks={'Stop': [hook('x')]}, skills={'s': '---\ndescription: d\n---\n'})

    def snapshot(self):
        out = {}
        for base, dirs, files in os.walk(self.tmp):
            for n in dirs + files:
                p = os.path.join(base, n)
                st = os.lstat(p)
                out[p] = (st.st_mtime_ns, st.st_size, stat.S_IMODE(st.st_mode))
        return out

    def test_discovery_changes_nothing_on_disk(self):
        self.seed()
        before = self.snapshot()
        self.assertTrue(self.found()['hooks'])
        self.assertEqual(self.snapshot(), before)

    def test_discovery_never_opens_a_file_for_writing_or_changes_the_tree(self):
        self.seed()
        real_open = builtins.open

        def guarded(file, mode='r', *a, **k):
            if any(c in str(mode) for c in 'wax+'):
                raise AssertionError('write open: %r %r' % (file, mode))
            return real_open(file, mode, *a, **k)
        patches = [mock.patch.object(builtins, 'open', guarded)]
        for name in ('mkdir', 'makedirs', 'remove', 'unlink', 'rename', 'replace', 'rmdir', 'chmod', 'utime', 'symlink', 'link', 'truncate', 'mkfifo'):
            patches.append(mock.patch.object(os, name, side_effect=AssertionError('os.%s called' % name)))
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.assertTrue(self.found()['skills'])

    def test_discovery_reads_the_home_it_is_given_not_the_process_home(self):
        self.seed()
        other = tempfile.mkdtemp(prefix='behaviour-other-')
        self.addCleanup(shutil.rmtree, other, True)
        with mock.patch.dict(os.environ, {'HOME': other}):
            self.assertTrue(self.found()['hooks'])
            self.assertEqual(ab.discover(other, self.space, PORT)['skills'], [])


if __name__ == '__main__':
    unittest.main()
