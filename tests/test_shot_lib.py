"""Бібліотека знімка їде з Deai (не з CDN) і разом із ліцензією — і в канвас, і в опубліковане превʼю."""
import hashlib
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(*parts):
    with open(os.path.join(ROOT, *parts), 'rb') as f:
        return f.read()


class ShippedShotLibTest(unittest.TestCase):
    def test_the_vendored_library_is_the_known_build(self):
        self.assertEqual(hashlib.sha256(read('app', 'vendor', 'html2canvas.min.js')).hexdigest(),
                         'e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb')

    def test_its_licence_ships_with_it(self):
        text = read('app', 'vendor', 'html2canvas.LICENSE.txt').decode('utf-8')
        self.assertIn('MIT License', text)
        self.assertIn('Niklas von Hertzen', text)

    def test_the_layer_keeps_the_cdn_only_as_the_last_resort(self):
        src = read('commenter', 'src', 'comment-layer.js').decode('utf-8')
        self.assertIn('libSources(shotLibSrc(this.opts && this.opts.shotLib), SHOT_LIB, SHOT_CDN)', src)


if __name__ == '__main__':
    unittest.main()
