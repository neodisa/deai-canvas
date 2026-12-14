"""Оболонка `/app/` і service worker: після першого візиту навігацію тягне `app/sw.js` (`fetch` запиту навігації) — заголовки приходять як `Sec-Fetch-Mode: navigate`
при `Sec-Fetch-Dest: empty`. Токен UI мусить лягти й туди (інакше кожне перезавантаження лишало б панель «Агент» без токена), а скрипт сторінки його й надалі не отримує."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_agent_http as base  # noqa: E402

# Модульні фікстури A2 (тека сценаріїв підробного `claude`, захист справжнього `~/.deai`) живуть у `test_agent_http`: без них `base.Http.setUp` падає на `scenario()`.
setUpModule = base.setUpModule
tearDownModule = base.tearDownModule


class ShellServiceWorker(base.Http):
    def test_navigation_fetched_by_the_service_worker_carries_the_token(self):
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Site': 'same-origin'})
        self.assertIn('<meta name="deai-ui"', html)
        self.assertEqual(r.getheader('Cache-Control'), 'no-store')
        self.assertEqual(r.getheader('X-Frame-Options'), 'DENY')

    def test_a_plain_document_navigation_still_carries_the_token(self):
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none'})
        self.assertIn('<meta name="deai-ui"', html)

    def test_page_scripts_and_curl_still_get_no_token(self):
        for h in ({}, {'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty'}, {'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Dest': 'empty'},
                  {'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script'}, {'Sec-Fetch-Mode': 'websocket'}):
            r, html = self.shell(headers=h)
            self.assertEqual(r.status, 200)
            self.assertNotIn('deai-ui', html, h)

    def test_a_navigation_into_a_frame_never_gets_the_token(self):
        """`Mode: navigate` сам по собі токена не дає: навігація, що веде в рамку (`iframe`, `frame`, `object`, `embed`), і навігація без `Dest` — ні."""
        for dest in ('iframe', 'frame', 'object', 'embed'):
            r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': dest, 'Sec-Fetch-Site': 'same-origin'})
            self.assertEqual(r.status, 200)
            self.assertNotIn('deai-ui', html, dest)
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate'})
        self.assertNotIn('deai-ui', html, 'навігація без `Dest`')


if __name__ == '__main__':
    unittest.main()
