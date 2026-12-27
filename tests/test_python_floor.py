"""Охоронець найстаршого Python, який ми обіцяємо в README (3.9): код запускається й на ньому.

Тести звичайно йдуть на новішому Python, і рядок, якого 3.9 не розуміє, там не видно: анотація
`dict | None` у класі даних не давала серверу навіть стартувати на системному Python macOS.

1. Завжди: синтаксис кожного файлу читається за правилами 3.9, і жодна анотація, яку Python ОБЧИСЛЮЄ
   під час імпорту (поле класу, рівень модуля, підпис функції), не містить `X | Y`.
   Анотації локальних змінних не обчислюються, файл із `from __future__ import annotations` — теж.
2. Коли на машині є Python 3.9: кожен модуль `app/` справді імпортується ним (окремий процес, тимчасовий дім).
"""
import ast
import glob
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FLOOR = (3, 9)


def sources():
    out = []
    for top in ('app', 'bin', 'ops'):
        out += glob.glob(os.path.join(ROOT, top, '**', '*.py'), recursive=True)
    return sorted(p for p in out if 'node_modules' not in p.split(os.sep))


def _has_union(node):
    return any(isinstance(x, ast.BinOp) and isinstance(x.op, ast.BitOr) for x in ast.walk(node))


def evaluated_unions(tree):
    """Рядки анотацій із `X | Y`, які Python обчислює на імпорті."""
    if any(isinstance(n, ast.ImportFrom) and n.module == '__future__'
           and any(a.name == 'annotations' for a in n.names) for n in tree.body):
        return []
    found = []

    def visit(node, local):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                a = child.args
                every = [*a.posonlyargs, *a.args, *a.kwonlyargs, *(x for x in (a.vararg, a.kwarg) if x)]
                notes = [x.annotation for x in every if x.annotation] + ([child.returns] if child.returns else [])
                found.extend(n.lineno for n in notes if _has_union(n))
                visit(child, True)
            elif isinstance(child, ast.AnnAssign):
                if not local and _has_union(child.annotation):
                    found.append(child.lineno)
            else:
                visit(child, False if isinstance(child, ast.ClassDef) else local)

    visit(tree, False)
    return found


def floor_python():
    """Шлях до Python 3.9 на цій машині або `None`."""
    if sys.version_info[:2] == FLOOR:
        return sys.executable
    for path in (shutil.which('python3.9'), '/usr/bin/python3'):
        if not path or not os.path.exists(path):
            continue
        try:
            r = subprocess.run([path, '-c', 'import sys; print(sys.version_info[:2] == (3, 9))'],
                               capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.SubprocessError):
            continue
        if r.returncode == 0 and r.stdout.strip() == 'True':
            return path
    return None


class Floor(unittest.TestCase):
    def test_every_file_reads_by_the_rules_of_the_oldest_python(self):
        bad = []
        for path in sources():
            rel = os.path.relpath(path, ROOT)
            with open(path, encoding='utf-8') as f:
                text = f.read()
            try:
                tree = ast.parse(text, rel, feature_version=FLOOR)
            except SyntaxError as e:
                bad.append(f'{rel}:{e.lineno}: {e.msg}')
                continue
            bad += [f'{rel}:{n}: X | Y в анотації, яку обчислює імпорт' for n in evaluated_unions(tree)]
        self.assertEqual(bad, [])

    def test_the_check_sees_only_what_import_evaluates(self):
        def lines(text):
            return evaluated_unions(ast.parse(text))
        self.assertEqual(lines('class A:\n    x: dict | None = None\n'), [2])
        self.assertEqual(lines('x: int | str = 1\n'), [1])
        self.assertEqual(lines('def f(a: int | None, *b: int | str) -> int | None:\n    pass\n'), [1, 1, 1])
        self.assertEqual(lines('def f():\n    x: int | None = 1\n    class B:\n        y: int | None = 1\n'), [4])
        self.assertEqual(lines('from __future__ import annotations\nx: int | None = 1\n'), [])
        self.assertEqual(lines('x: "int | None" = 1\ny = 1 | 2\n'), [])

    def test_the_oldest_python_imports_every_module(self):
        python = floor_python()
        if not python:
            self.skipTest('на цій машині нема Python 3.9')
        names = sorted(os.path.basename(p)[:-3] for p in glob.glob(os.path.join(ROOT, 'app', '*.py'))
                       if not os.path.basename(p).startswith('test_'))
        self.assertIn('serve', names)
        code = ('import importlib, sys\n'
                'sys.path[:0] = sys.argv[1:3]\n'
                'for n in sys.argv[3:]:\n'
                '    try:\n'
                '        importlib.import_module(n)\n'
                '    except Exception as e:\n'
                '        print(n, type(e).__name__, e)\n')
        with tempfile.TemporaryDirectory() as home:
            env = {k: v for k, v in os.environ.items() if not k.startswith(('DEAI_', 'DC_', 'CLAUDE'))}
            env.update(HOME=home, PYTHONDONTWRITEBYTECODE='1')
            r = subprocess.run([python, '-B', '-c', code, os.path.join(ROOT, 'app'), os.path.join(ROOT, 'bin'), *names],
                               capture_output=True, text=True, timeout=120, env=env, cwd=home)
        self.assertEqual((r.returncode, r.stdout, r.stderr[-400:]), (0, '', ''))


if __name__ == '__main__':
    unittest.main()
