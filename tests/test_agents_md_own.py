"""«Ваше» AGENTS.md як поле «Інструкції» (D1): блок Deai і чужі байти цілі, відмови, гонки. Тимчасові теки."""
import os
import random
import stat
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agents_md  # noqa: E402

V = '0.44.0'


class Own(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = os.path.realpath(t.name)
        self.path = os.path.join(self.dir, 'AGENTS.md')
        self.block = agents_md.render_block(version=V)

    def put(self, data):
        with open(self.path, 'wb') as f:
            f.write(data.encode('utf-8') if isinstance(data, str) else data)

    def raw(self):
        with open(self.path, 'rb') as f:
            return f.read().decode('utf-8')

    def view(self):
        return agents_md.own_view(self.dir, version=V)

    def save(self, text, base=None):
        return agents_md.write_own(self.dir, text, self.view()['hash'] if base is None else base, version=V)

    def refused(self, code, text='Нове', base=None):
        before = os.lstat(self.path)
        with self.assertRaises(ValueError) as c:
            self.save(text, base)
        self.assertEqual(str(c.exception), code)
        self.assertEqual(os.lstat(self.path).st_mtime_ns, before.st_mtime_ns)

    def test_text_below_the_block(self):
        self.put(self.block + '\nМоє правило.\nДруге.\n')
        self.assertEqual(self.view()['text'], 'Моє правило.\nДруге.')
        out = self.save('Моє правило.\nТретє.')
        self.assertEqual(self.raw(), self.block + '\nМоє правило.\nТретє.\n')
        self.assertEqual(out['text'], 'Моє правило.\nТретє.')

    def test_text_above_stays_above(self):
        self.put('# Наш репозиторій\n\n' + self.block)
        self.assertEqual(self.view()['text'], '# Наш репозиторій')
        self.save('# Наш репозиторій\nЩе рядок')
        self.assertEqual(self.raw(), '# Наш репозиторій\nЩе рядок\n\n' + self.block)

    def test_both_sides_are_gathered_under_the_block_on_the_first_save(self):
        was = 'Зверху\n\n' + self.block + '\nЗнизу\n'
        self.put(was)
        self.assertEqual(self.view()['text'], 'Зверху\n\nЗнизу')
        self.save('Зверху\n\nЗнизу')
        self.assertEqual(self.raw(), was, 'без правки жоден байт не міняється')
        self.save('Зверху\n\nЗнизу!')
        self.assertEqual(self.raw(), self.block + '\nЗверху\n\nЗнизу!\n')

    def test_no_edit_writes_nothing(self):
        for was in (self.block, 'Лише моє\n\n\n', self.block + 'впритул', 'a\r\nb', '\ufeffМоє\n'):
            self.put(was)
            stamp = os.stat(self.path).st_mtime_ns
            self.save(self.view()['text'])
            self.assertEqual((self.raw(), os.stat(self.path).st_mtime_ns), (was, stamp), repr(was[-20:]))

    def test_a_file_without_a_block(self):
        self.put('Мій файл\n')
        self.save('Мій файл\nі рядок')
        self.assertEqual(self.raw(), 'Мій файл\nі рядок\n')

    def test_no_file_is_created_with_the_text_only(self):
        self.assertEqual((self.view()['exists'], self.view()['text']), (False, ''))
        self.save('')
        self.save('  \n')
        self.assertFalse(os.path.exists(self.path))
        self.save('Перше')
        self.assertEqual(self.raw(), 'Перше\n')
        agents_md.write(self.dir, version=V)          # «Підключити» згодом: блок згори, текст цілий
        self.assertEqual(self.raw(), self.block + '\nПерше\n')
        self.assertEqual(self.view()['text'], 'Перше')

    def test_an_emptied_field_keeps_the_file(self):
        self.put(self.block + '\nМоє\n')
        self.save('  \n')
        self.assertEqual(self.raw(), self.block)
        self.put('Моє\n')
        self.save('')
        self.assertEqual(self.raw(), '')

    def test_line_ends_and_bom_are_kept(self):
        block = self.block.replace('\n', '\r\n')
        self.put('\ufeff' + block + '\r\nодин\r\nдва\r\n')
        self.assertEqual(self.view()['text'], 'один\nдва')
        self.save('один\nтри')
        self.assertEqual(self.raw(), '\ufeff' + block + '\r\nодин\r\nтри\r\n')

    def test_a_broken_marker_is_ordinary_text(self):
        was = '<!-- deai:begin v0.1.0 -->\nбез кінця\n'
        self.put(was)
        self.assertEqual(self.view()['text'], was[:-1])
        self.save(was + 'ще')
        self.assertEqual(self.raw(), was + 'ще\n')

    def test_a_forgotten_begin_line_above_the_block_is_the_designers_text(self):
        stray = '<!-- deai:begin v0.1.0 -->\nМій рядок\n'
        self.put(stray + self.block + '\nЗнизу\n')
        view = self.view()
        self.assertEqual(view['text'], stray + '\nЗнизу')
        self.save(view['text'] + '\nще')
        self.assertEqual(self.view()['text'], stray + '\nЗнизу\nще')
        agents_md.write(self.dir, version=V)
        self.assertEqual(self.view()['text'], stray + '\nЗнизу\nще')
        old = self.block.replace('Deai Canvas space', 'Deai Canvas old space')
        for was, want in ((stray + self.block, stray + self.block), (stray + old, stray + self.block),
                          (stray.replace('\n', '\r') + old, stray.replace('\n', '\r') + self.block)):
            self.put(was)
            agents_md.write(self.dir, version=V)          # «Підключити» міняє лише блок
            self.assertEqual(self.raw(), want)

    def test_of_two_whole_blocks_the_first_is_ours(self):
        old = self.block.replace('Deai Canvas space', 'Deai Canvas old space')
        self.put(old + '\nмій\n' + old)
        agents_md.write(self.dir, version=V)
        self.assertEqual(self.raw(), self.block + '\nмій\n' + old)

    def test_typed_marker_lines_are_refused(self):
        marker = '<!-- deai:begin v0.1.0 -->\nx\n<!-- deai:end -->'
        self.put('Моє\n')
        self.refused('marker', marker)
        self.put('Зверху\n' + self.block)
        self.refused('marker', marker)

    def test_a_link_and_not_a_regular_file(self):
        target = os.path.join(self.dir, 'other.md')
        with open(target, 'w') as f:
            f.write('чуже\n')
        os.symlink(target, self.path)
        self.assertEqual((self.view()['readonly'], self.view()['text']), ('unreadable', ''))
        self.refused('unreadable', base='')
        with open(target) as f:
            self.assertEqual(f.read(), 'чуже\n')
        os.unlink(self.path)
        os.mkdir(self.path)
        self.assertEqual(self.view()['readonly'], 'unreadable')

    @unittest.skipIf(os.name == 'nt' or (hasattr(os, 'geteuid') and os.geteuid() == 0), 'права POSIX')
    def test_without_permission(self):
        self.put('Моє\n')
        os.chmod(self.path, 0o444)
        self.addCleanup(os.chmod, self.path, 0o644)
        self.assertEqual((self.view()['readonly'], self.view()['text']), ('unwritable', 'Моє'))
        self.refused('unwritable')
        os.chmod(self.path, 0)
        self.assertEqual(self.view()['readonly'], 'unreadable')

    @unittest.skipIf(os.name == 'nt', 'права POSIX')
    def test_the_mode_of_the_file_is_kept(self):
        self.put('Моє\n')
        os.chmod(self.path, 0o600)
        self.save('Інше')
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)

    def test_a_newer_block_and_other_bytes_are_read_only(self):
        self.put(self.block.replace(f'v{V}', 'v99.0.0') + '\nМоє\n')
        self.assertEqual((self.view()['readonly'], self.view()['text']), ('newer', 'Моє'))
        self.refused('newer')
        self.put(b'\xff\xfe bytes\n')
        self.assertEqual(self.view()['readonly'], 'not-utf8')
        self.refused('not-utf8')

    def test_too_much_text(self):
        self.put('я' * 40000 + '\n')       # 80 000 байт
        self.assertEqual((self.view()['readonly'], len(self.view()['text'])), ('too-big', 40000))
        self.refused('too-big')
        self.put('Моє\n')
        self.refused('too-big', 'x' * (agents_md.OWN_MAX + 1))
        self.refused('not-utf8', 'a\ud800b')

    def test_changed_outside(self):
        self.put(self.block + '\nМоє\n')
        base = self.view()['hash']
        self.put(self.block + '\nЧуже з git pull\n')
        self.refused('changed', base=base)
        self.assertIn('Чуже з git pull', self.raw())

    def test_an_updated_block_is_not_a_change_of_the_field(self):
        self.put(self.block.replace('Deai Canvas space', 'Deai Canvas old space') + '\nМоє\n')
        base = self.view()['hash']
        agents_md.write(self.dir, version=V)
        self.save('Моє і нове', base)
        self.assertEqual(self.raw(), self.block + '\nМоє і нове\n')

    def test_an_outside_change_between_reading_and_replacing(self):
        self.put('Моє\n')
        real = os.fsync

        def other(fd):
            self.put('Чуже\n')
            real(fd)
        with mock.patch('os.fsync', other):
            with self.assertRaises(ValueError) as c:
                self.save('Нове')
        self.assertEqual(str(c.exception), 'changed')
        self.assertEqual(self.raw(), 'Чуже\n')
        self.assertEqual(os.listdir(self.dir), ['AGENTS.md'])

    def test_a_save_while_connect_writes(self):
        self.put('<!-- deai:begin v0.1.0 -->\nстарий блок\n<!-- deai:end -->\n\nМоє\n')
        base = self.view()['hash']
        entered, real, seen = threading.Event(), agents_md._replace, []

        def slow(*args):
            if not entered.is_set():
                entered.set()
                time.sleep(0.3)
            return real(*args)

        def connect():
            try:
                agents_md.write(self.dir, version=V)
            except ValueError as e:
                seen.append(str(e))
        with mock.patch.object(agents_md, '_replace', slow):
            t = threading.Thread(target=connect)
            t.start()
            self.assertTrue(entered.wait(5))
            self.save('Моє нове', base)
            t.join(5)
        self.assertEqual(seen, [])
        self.assertEqual(self.raw(), self.block + '\nМоє нове\n')

    def test_every_line_nobody_edited_keeps_its_own_ending(self):
        for was, text, want in (
            ('# Rules\nline two\npasted\r\nline four\n', '# Rules\nline two\npasted\nline four!', '# Rules\nline two\npasted\r\nline four!\n'),
            ('a\r\nb\nc\nd\n', 'A\nb\nc\nd', 'A\nb\nc\nd\n'),
            ('a\nb\r\nc\n', 'a\nb\nnew\nc', 'a\nb\r\nnew\nc\n'),
            ('one\rtwo\n', 'one\ntwo\nthree', 'one\rtwo\nthree\n'),
            ('mine', 'mine!', 'mine!'),
            ('a\nmine', 'a!\nmine', 'a!\nmine'),
        ):
            self.put(was)
            self.save(text)
            self.assertEqual(self.raw(), want, repr(was))

    def test_a_lone_cr_is_not_rewritten_by_a_save_of_what_is_shown(self):
        for was in ('one\rtwo\n', 'x\r\r\ny\n', 'a\rb'):
            self.put(was)
            stamp = os.stat(self.path).st_mtime_ns
            self.save(self.view()['text'])
            self.assertEqual((self.raw(), os.stat(self.path).st_mtime_ns), (was, stamp), repr(was))

    def test_the_block_keeps_its_own_ending(self):
        crlf = self.block.replace('\n', '\r\n')
        self.put(crlf + '\nx\ny\nz\n')
        self.save('x\ny\nz!')
        self.assertEqual(self.raw(), crlf + '\nx\ny\nz!\n')
        self.put('a\r\n\n' + self.block + '\nx\ny\nz\n')
        self.save('a\n\nx\ny\nz!')
        self.assertIn(self.block, self.raw())
        self.put(crlf)
        self.save('x')
        self.assertEqual(self.raw(), crlf + '\r\nx\r\n', 'у тексту дизайнера кінців ще нема: беремо з блоку')
        self.put('a\n\n' + crlf)
        self.save('a!')
        self.assertEqual(self.raw(), 'a!\n\n' + crlf)

    def test_a_block_after_a_lone_cr_is_the_one_block(self):
        block_cr = self.block.replace('\n', '\r')
        for was in ('- item\r' + self.block, 'a\n- item\r' + self.block + 'b\n', 'мій\r' + block_cr + '\nb\r', 'мій\r' + block_cr):
            self.put(was)
            st = agents_md.status(self.dir, version=V)
            self.assertEqual((st['hasBlock'], st['outdated']), (True, False), repr(was[:20]))
            agents_md.write(self.dir, version=V)
            self.assertEqual(self.raw().count('<!-- deai:begin'), 1, 'другого блоку нема')
            self.put(was)
            view = self.view()
            self.assertNotIn('deai:', view['text'], repr(was[:20]))
            self.save(view['text'] + '\nще', view['hash'])
            got = self.raw()
            self.assertEqual(got.count('<!-- deai:begin'), 1)
            self.assertEqual(agents_md._parts(got)[1].rstrip('\r\n'), agents_md._parts(was)[1].rstrip('\r\n'))
            self.assertIn('ще', self.view()['text'])
        old = agents_md.render_block(version='0.1.0').replace('\n', '\r')
        self.put('мій\r' + old)
        self.assertEqual(agents_md.status(self.dir, version=V)['outdated'], False, 'старша версія з тим самим текстом не застаріла')
        self.put(block_cr + 'низ\rще\r')
        self.assertEqual(self.view()['text'], 'низ\nще', 'блок кінчається на своєму `\\r`, а не з кінцем файла')
        cr_end = self.block[:-1] + '\r'
        self.put(cr_end + 'a\nb\n')
        self.save('a\nb\nc')
        self.assertEqual(agents_md._parts(self.raw())[1], cr_end, 'байти блоку ті самі, порожній рядок під ним не зʼїдено')
        self.assertEqual(self.view()['text'], 'a\nb\nc')
        self.put('мій\r' + self.block)
        self.save('мій\nще')
        self.assertTrue(self.raw().startswith('мій\r'), 'кінець незміненого рядка лишається')

    def test_a_lone_cr_beside_the_block_never_takes_the_block_off_its_line(self):
        for above, text in (('a\na\n\ra\n', 'a\n\na'), ('a\nb\rc\n', 'a\nb'), ('a\r\nb\rc\n', 'a\nc'), ('a\rb\n', 'a\n\nb'), ('x\r\ny\r\n', 'x\n\ny')):
            self.put(above + self.block)
            self.save(text)
            self.assertTrue(agents_md.status(self.dir, version=V)['hasBlock'], repr((above, text, self.raw()[:20])))
            self.assertEqual(self.view()['text'].strip('\n'), text.strip('\n'), repr((above, text)))

    def test_random_edits_keep_the_block_and_give_back_what_was_typed(self):
        words = ['a', 'b', 'c', '', '  x', '# h', '- i']
        rnd = random.Random(7)
        with mock.patch('os.fsync'):
            for pool in (['\n', '\n', '\r\n'], ['\n', '\r', '\r\n'], ['\r', '\r', '\n']):
                for _ in range(1000):
                    def part():
                        s = ''.join(rnd.choice(words) + rnd.choice(pool) for _ in range(rnd.randrange(0, 5)))
                        return s.rstrip('\r\n') if s and rnd.random() < .3 else s

                    def above():
                        s = part()
                        return s if not s or s.endswith(('\n', '\r')) else s + '\n'
                    shape = rnd.choice(['below', 'above', 'both', 'none'])
                    block = self.block if rnd.random() < .7 else self.block.replace('\n', '\r\n')
                    was = {'below': lambda: block + part(), 'above': lambda: above() + block,
                           'both': lambda: above() + block + part(), 'none': part}[shape]()
                    self.put(was)
                    view = self.view()
                    lines = view['text'].split('\n') if view['text'] else []
                    for _ in range(rnd.randrange(1, 4)):
                        op = rnd.choice('ids')
                        if op == 'i' or not lines:
                            lines.insert(rnd.randrange(len(lines) + 1), rnd.choice(words + ['NEW']))
                        elif op == 'd':
                            del lines[rnd.randrange(len(lines))]
                        else:
                            lines.insert(rnd.randrange(len(lines)), lines.pop(rnd.randrange(len(lines))))
                    text = '\n'.join(lines)
                    self.save(text, view['hash'])
                    got = self.raw()
                    if shape != 'none':
                        kept = agents_md._parts(got)[1]
                        self.assertIsNotNone(kept, repr((was[:30], text)))
                        self.assertEqual(kept.rstrip('\r\n'), agents_md._parts(was)[1].rstrip('\r\n'), repr(text))
                    if text != view['text']:
                        self.assertEqual(self.view()['text'].strip('\n'), text.strip('\n'), repr((shape, was, got)).replace(self.block, '<B>'))

    def test_a_text_that_would_not_read_back_is_never_written(self):
        for bad in (lambda *a: ('lost ', ''), lambda *a: ('', '\nother\n'), lambda before, block, after, text: (text, after)):
            self.put(self.block + '\nМоє\n')
            with mock.patch.object(agents_md, '_compose', bad):
                self.refused('not-kept', 'Нове')
            self.assertEqual(self.raw(), self.block + '\nМоє\n')

    def test_a_bom_stays_first_when_connect_adds_the_block(self):
        self.put('\ufeffmine\n')
        base = self.view()['hash']
        agents_md.write(self.dir, version=V)
        self.assertEqual(self.raw(), '\ufeff' + self.block + '\nmine\n')
        self.assertTrue(agents_md.status(self.dir, version=V)['hasBlock'])
        stamp = os.stat(self.path).st_mtime_ns
        agents_md.write(self.dir, version=V)
        self.assertEqual(os.stat(self.path).st_mtime_ns, stamp, 'другого блоку нема')
        self.save('mine!', base)
        self.assertEqual(self.raw(), '\ufeff' + self.block + '\nmine!\n')

    def test_blank_lines_before_a_top_block_stay(self):
        self.put('\n\n' + self.block + '\nМоє\n')
        self.save('Моє!')
        self.assertEqual(self.raw(), '\n\n' + self.block + '\nМоє!\n')

    def test_a_change_at_any_step_of_a_save_is_kept_or_reported(self):
        theirs = self.block + '\nTEAM LINE\n'
        for step in ('read', 'fsync', 'chmod'):
            with self.subTest(step=step):
                self.put(self.block + '\nМоє\n')
                base = self.view()['hash']
                real_read, real_fsync, real_chmod, done = agents_md._read, os.fsync, os.chmod, []

                def change():
                    if not done:
                        done.append(1)
                        self.put(theirs)

                def read(d):
                    out = real_read(d)
                    change()
                    return out

                def fsync(fd):
                    change()
                    real_fsync(fd)

                def chmod(*a):
                    real_chmod(*a)
                    change()
                patch = {'read': mock.patch.object(agents_md, '_read', read), 'fsync': mock.patch('os.fsync', fsync),
                         'chmod': mock.patch('os.chmod', chmod)}[step]
                with patch:
                    try:
                        self.save('Нове', base)
                    except ValueError as e:
                        self.assertEqual(str(e), 'changed')
                self.assertTrue(done)
                self.assertEqual(self.raw(), theirs, 'чужу правку не затерто')

    def test_a_first_block_added_by_connect_is_not_a_change_of_the_field(self):
        for was in ('mine\n', 'mine', 'a\r\nb\r\n', '\nmine\n'):
            self.put(was)
            base = self.view()['hash']
            agents_md.write(self.dir, version=V)
            self.save(was.replace('\r\n', '\n').rstrip('\n') + '!', base)
            self.assertIn('!', self.raw(), repr(was))

    def test_text_moved_across_the_block_from_outside_is_a_change(self):
        self.put('A\n\n' + self.block + '\nB\n')
        base = self.view()['hash']
        self.put(self.block + '\nA\n\nB\n')
        self.assertEqual(self.view()['text'], 'A\n\nB')
        self.refused('changed', base=base)

    def test_a_marker_line_typed_by_the_designer_is_refused(self):
        for was in ('mine\n', 'top\n\n' + self.block, self.block + '\nmine\n'):
            for typed in ('<!-- deai:begin v9.9.9 -->', '<!-- deai:end -->', 'see <!-- deai:end --> here',
                          '<!-- deai:begin v99.0.0 -->\nmine\n<!-- deai:end -->'):
                with self.subTest(was=was[:8], typed=typed):
                    self.put(was)
                    self.refused('marker', 'x\n' + typed)


if __name__ == '__main__':
    unittest.main()
