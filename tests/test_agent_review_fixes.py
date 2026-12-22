"""Прогалини, які знайшло холодне ревʼю B3b: кожен тест тут ловить мутацію, що виживала."""
import types
import unittest

from tests.test_agent_hub import Base

import agent_context as ac
import agent_runner


class LastBatch(Base):
    def test_a_command_turn_does_not_become_the_last_batch(self):
        hub = self.make('turn_text')
        message = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', message['id']))
        command = hub.send('s', 't', '/context')
        self.assertTrue(self.finished('s', 't', command['id']))
        self.assertEqual(hub.batch_view('s', 't')['last']['id'], message['id'], 'галочки попередньої пачки лишаються')


class CommandNote(unittest.TestCase):
    def note(self, text, **over):
        chat = types.SimpleNamespace(_turn={'done': False, 'command': 'compact', 'said': False}, rate=None)
        return agent_runner.Chat._command_note(chat, dict({'type': 'result', 'is_error': True, 'result': text}, **over))

    def test_an_auth_limit_or_billing_failure_has_its_card_and_no_second_message(self):
        for text in ('Invalid API key · Please run /login', 'Claude usage limit reached', 'Your credit balance is too low'):
            self.assertIsNone(self.note(text), text)

    def test_any_other_answer_of_a_silent_command_is_shown(self):
        self.assertEqual(self.note('Not enough messages to compact.', is_error=False), 'Not enough messages to compact.')
        self.assertEqual(self.note('something broke'), 'something broke')


class Snapshot(unittest.TestCase):
    def test_a_self_closing_tag_that_is_not_void_is_closed_at_once(self):
        self.assertEqual(ac.clean_html('<div/><p>x</p>'), '<div></div><p>x</p>')
        for tag in ('iframe', 'script', 'textarea'):
            self.assertIn('<p>kept</p>', ac.clean_html(f'<{tag}/><p>kept</p>'), tag)

    def test_a_newline_never_stays_in_a_selector_a_label_or_a_page(self):
        got = ac.parse([{'selector': 'div >\n  a\u2028b', 'label': 'x\ny', 'page': 'it1\n/ z', 'html': ''}])[0]
        self.assertEqual((got['selector'], got['label'], got['page']), ('div >   a b', 'x y', 'it1 / z'))


if __name__ == '__main__':
    unittest.main()
