#!/usr/bin/env python3
"""Фальшивий `claude` для тестів (спека A9): говорить stream-json, грає сценарій, кличе справжній міст дозволів з `--mcp-config`. stdlib.

Запуск: `fake_claude.py <сценарій.json> [--log ФАЙЛ] [--bgpid ФАЙЛ] -- <прапори claude…>`. Усе до `--` — наше, решта — те, що бігун дав би справжньому
`claude` (воно записується в журнал: тести перевіряють прапори, оточення й промпт). Через PATH його викликає обгортка `install()` з `scenarios.py`.
Форми рядків — записані в спайку 11.12 (`system/init`, `stream_event`, `assistant`, `user`, `result`, `rate_limit_event`). Сценарій — див. `scenarios.py`.
"""
import faulthandler
import json
import os
import re
import select
import signal
import subprocess
import sys
import threading
import time

SID = '00000000-0000-4000-8000-0000000000a1'
SIG = 'FAKE-SIGNATURE'                       # підпис блоку thinking: у справжнього довгий base64, тут фіксований
PERM_TOOL = 'mcp__deai_perm__approve'        # єдине ім'я інструмента дозволів, яке приймає фальшивий (як справжній отримає від бігуна)
# Припущення (перевірити вручну на справжньому CLI): ці п'ять значень — допустимі режими; `manual` і `auto` у справжнього не підтверджені.
MODES = ('manual', 'acceptEdits', 'plan', 'auto', 'default')
CAP_S = 120                                  # стеля життя процесу: тест, що забув його зупинити, не лишає сироту надовго
WRITTEN = '2026-01-01T00:00:00.000Z'
#: Онук-«хук»: POST на канвас; відповідь (код і тіло) — рядком `http` у журнал фальшивого. Стандартна бібліотека, жодної мережі, крім `127.0.0.1`.
HTTP_CHILD = (
    'import json, sys, urllib.error, urllib.request\n'
    'port, path, body, tag, log = sys.argv[1:6]\n'
    'req = urllib.request.Request("http://127.0.0.1:%s%s" % (port, path), data=body.encode(), method="POST", headers={"Content-Type": "application/json"})\n'
    'try:\n'
    '    r = urllib.request.urlopen(req, timeout=15)\n'
    '    status, text = r.status, r.read().decode()\n'
    'except urllib.error.HTTPError as e:\n'
    '    status, text = e.code, e.read().decode()\n'
    'except Exception as e:\n'
    '    status, text = 0, type(e).__name__\n'
    'open(log, "a", encoding="utf-8").write(json.dumps({"kind": "http", "msg": {"tag": tag, "status": status, "body": text}}) + "\\n")\n')


class Aborted(Exception):
    pass


def main():
    argv = sys.argv[1:]
    cut = argv.index('--') if '--' in argv else len(argv)
    own, flags = argv[:cut], argv[cut + 1:]
    scenario = json.load(open(own[0], encoding='utf-8'))
    opts = {own[i]: own[i + 1] for i in range(1, len(own) - 1, 2)}
    Fake(scenario, flags, opts.get('--log'), opts.get('--bgpid')).run()


#: Відповідь `initialize` без ключа `models` у сценарії: дві моделі, одна `default`, одна з `[1m]` (форма `ModelInfo` з Agent SDK).
MODELS = [{'value': 'default', 'resolvedModel': 'claude-sonnet-5-5', 'displayName': 'Default (recommended)', 'description': 'The usual choice',
           'supportsEffort': True, 'supportedEffortLevels': ['low', 'medium', 'high']},
          {'value': 'opus[1m]', 'resolvedModel': 'claude-opus-5-6[1m]', 'displayName': 'Opus (1M context)', 'description': 'For long work'}]


class Fake:
    def __init__(self, scenario, flags, log, bgpid):
        self.sc, self.flags, self.logpath, self.bgpid = scenario, flags, log, bgpid
        self.cwd = os.getcwd()
        self.ppid0 = os.getppid()     # батько на старті: зміна батька = осиротіли (на macOS і Linux це reparent)
        self.model = self.flag('--model')
        self.mode = self.flag('--permission-mode')
        self.resume = self.flag('--resume')
        self.sid = self.resume or scenario.get('sid') or SID
        self.rules = set()            # правила сесії від «allow always» (як справжній Claude Code: наступний виклик без запитання)
        self.bridge = None
        self.rbuf = b''
        self.rid = 0                  # id запитів JSON-RPC до моста
        self.msgn = 0                 # лічильник повідомлень асистента
        self.uidn = 0                 # лічильник uuid
        self.msg = None               # відкрите повідомлення асистента: {'id', 'index'}
        self.turn = 0
        self.inited = False
        self.pre_done = False         # шум до першого init (хуки) грається лише раз
        self.partial = '--include-partial-messages' in flags
        self.noise = bool(scenario.get('noise'))

    def flag(self, name):
        return self.flags[self.flags.index(name) + 1] if name in self.flags and self.flags.index(name) + 1 < len(self.flags) else None

    def log(self, kind, msg):
        if self.logpath:
            with open(self.logpath, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'kind': kind, 'msg': msg}) + '\n')

    def die(self, why):
        """Повідомлення в stderr і вихід 1, до будь-якого виводу. Для поганого рядка stdin це припущення (перевірити вручну на справжньому CLI); для прапорів — типова поведінка."""
        self.log('bad-flag' if why.startswith('flag:') else 'bad-input', why)
        sys.stderr.write('Error: ' + why + '\n')
        sys.exit(1)

    def emit(self, obj):
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()

    def uid(self):
        self.uidn += 1
        return '00000000-0000-4000-8000-%012x' % (0x1000 + self.uidn)

    def sub(self, v):
        if isinstance(v, str):
            return v.replace('<TASK>', self.cwd)
        if isinstance(v, list):
            return [self.sub(x) for x in v]
        if isinstance(v, dict):
            return {k: self.sub(x) for k, x in v.items()}
        return v

    def model_name(self):
        """Те саме імʼя, що показує `init.model` (і за ним ключ `modelUsage`)."""
        return (self.sc.get('init') or {}).get('model') or (('claude-' + self.model) if self.model else 'claude-default')

    def hooks_off(self):
        try:
            return json.loads(self.flag('--settings') or '{}').get('disableAllHooks') is True
        except (ValueError, AttributeError):
            return False

    # ---------- рядки ----------

    def sysrow(self, subtype, **kw):
        obj = {'type': 'system', 'subtype': subtype}
        obj.update(kw)
        obj.update({'uuid': self.uid(), 'session_id': self.sid, 'written_at': WRITTEN})
        self.emit(obj)

    def pre_init_noise(self):
        """Те, що справжній `claude` друкує до першого `init`: хуки старту й повідомлення плагіна."""
        ids = [self.uid(), self.uid()]
        for hid in ids:
            self.sysrow('hook_started', hook_id=hid, hook_name='SessionStart:startup', hook_event='SessionStart')
        if not self.hooks_off():                   # припущення (перевірити вручну на справжньому CLI): з вимкненими хуками `hook_response` немає
            for hid in ids:
                self.sysrow('hook_response', hook_id=hid, hook_name='SessionStart:startup', hook_event='SessionStart', output='', stdout='', stderr='',
                            exit_code=0, outcome='success')
        self.sysrow('ui_log', plugin='some-plugin', text='its prompt.context hook was skipped.')

    def init(self):
        if self.noise and not self.pre_done:
            self.pre_init_noise()
        self.pre_done = True
        model = self.flag('--model')
        mode = 'default' if self.mode == 'manual' else self.mode
        obj = {'type': 'system', 'subtype': 'init', 'cwd': self.cwd, 'session_id': self.sid, 'tools': ['Read', 'Write', 'Bash', 'AskUserQuestion', 'mcp__deai__state'],
               'mcp_servers': [{'name': 'deai', 'status': 'connected'}], 'model': ('claude-' + model) if model else 'claude-default',
               'permissionMode': mode, 'slash_commands': ['compact', 'context', 'some-skill'], 'apiKeySource': 'none',
               'claude_code_version': '2.1.336', 'plugins': [{'name': 'x', 'path': '/p'}], 'agents': ['a']}
        obj.update(self.sc.get('init') or {})
        self.emit(obj)
        self.inited = True
        if self.noise:
            self.sysrow('status', status='requesting')

    def se(self, event):
        """`stream_event` (лише з `--include-partial-messages`) у справжній обгортці."""
        if self.partial:
            obj = {'type': 'stream_event', 'event': event, 'session_id': self.sid, 'parent_tool_use_id': None, 'uuid': self.uid()}
            if self.msg:
                obj['api_message_id'] = self.msg['id']
            self.emit(obj)

    def usage(self):
        return {'input_tokens': 4, 'cache_creation_input_tokens': 10, 'cache_read_input_tokens': 20, 'output_tokens': 16}

    def open_msg(self):
        if self.msg is None:
            self.msgn += 1
            self.msg = {'id': f'msg_fake_{self.msgn}', 'index': 0}
            self.se({'type': 'message_start', 'message': {'model': self.model_name(), 'id': self.msg['id'], 'type': 'message', 'role': 'assistant', 'content': [],
                                                          'stop_reason': None, 'stop_sequence': None, 'usage': self.usage()}})

    def close_msg(self, stop='end_turn'):
        if self.msg is not None:
            self.se({'type': 'message_delta', 'delta': {'stop_reason': stop, 'stop_sequence': None}, 'usage': self.usage()})
            self.se({'type': 'message_stop'})
            self.msg = None

    def assistant(self, blocks):
        self.emit({'type': 'assistant', 'message': {'model': self.sc.get('answer_model') or self.model_name(), 'id': self.msg['id'], 'type': 'message', 'role': 'assistant', 'content': blocks},
                   'parent_tool_use_id': None, 'session_id': self.sid})

    def block(self, start, deltas, final):
        """Один блок повідомлення в порядку справжнього: start, дельти, рядок `assistant`, stop."""
        self.open_msg()
        i = self.msg['index']
        self.msg['index'] += 1
        self.se({'type': 'content_block_start', 'index': i, 'content_block': start})
        for d in deltas:
            self.se({'type': 'content_block_delta', 'index': i, 'delta': d})
        self.assistant([final])
        self.se({'type': 'content_block_stop', 'index': i})

    def tool_use(self, tid, name, inp):
        self.block({'type': 'tool_use', 'id': tid, 'name': name, 'input': {}}, [{'type': 'input_json_delta', 'partial_json': json.dumps(inp)}],
                   {'type': 'tool_use', 'id': tid, 'name': name, 'input': inp})
        self.close_msg('tool_use')

    def tool_result(self, tid, text, error):
        block = {'type': 'tool_result', 'tool_use_id': tid, 'content': text}
        if error:
            block['is_error'] = True
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [block]}, 'parent_tool_use_id': None, 'session_id': self.sid})

    def rate_event(self, status='allowed', resets=None):
        """`resets` — через скільки секунд скидання (B3a: рядок про ліміт ховається, коли час скидання минув, тож живий тест потребує майбутнього часу); без нього — час із запису спайку."""
        at = 1796985000 if resets is None else int(time.time()) + int(resets)
        info = {'status': status, 'resetsAt': at, 'rateLimitType': 'five_hour', 'overageStatus': 'rejected', 'overageDisabledReason': 'org_level_disabled',
                'isUsingOverage': False,
                'unifiedWindows': {'five_hour': {'utilization': 0.05, 'resetsAt': 1796985000, 'status': status},
                                   'seven_day': {'utilization': 0.01, 'resetsAt': 1797573600, 'status': 'allowed'}}}
        self.emit({'type': 'rate_limit_event', 'rate_limit_info': info, 'uuid': self.uid(), 'session_id': self.sid, 'written_at': WRITTEN})

    def result(self, abort=False, error=None, text='done'):
        obj = {'type': 'result', 'subtype': 'success', 'is_error': False, 'result': text, 'session_id': self.sid, 'total_cost_usd': 0.0123,
               'usage': self.usage(), 'permission_denials': ([{'tool_name': 'Write', 'tool_use_id': 'toolu_9', 'tool_input': {'file_path': 'PRIVATE-MARKER', 'content': 'x'}}] if self.sc.get('denials') else []),
               'modelUsage': {self.model_name(): {'inputTokens': 4, 'outputTokens': 16, 'costUSD': 0.0123, 'contextWindow': 200000, 'webSearchRequests': 0}},
               'terminal_reason': 'completed', 'stop_reason': 'end_turn', 'num_turns': 1, 'api_error_status': None, 'duration_ms': 1234, 'duration_api_ms': 800,
               'uuid': self.uid()}
        if abort:
            obj.update({'subtype': 'error_during_execution', 'is_error': True, 'result': None, 'terminal_reason': 'aborted_streaming', 'stop_reason': None})
        elif error:
            obj.update({'is_error': True, 'subtype': 'success', 'result': {'auth': 'Invalid API key · Please run /login', 'limit': '5-hour limit reached ∙ resets 3pm',
                                                                           'billing': 'Credit balance is too low', 'other': 'Something odd happened'}[error]})
        self.emit(obj)

    def abort_turn(self):
        """SIGINT посеред ходу: рядок «перервано користувачем», закриття відкритого повідомлення, `result` із `aborted_streaming`."""
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [{'type': 'text', 'text': '[Request interrupted by user]'}]},
                   'parent_tool_use_id': None, 'session_id': self.sid, 'uuid': self.uid()})
        self.close_msg(None)
        self.result(abort=True)

    # ---------- міст дозволів ----------

    def start_bridge(self):
        cfg = json.load(open(self.flag('--mcp-config'), encoding='utf-8'))['mcpServers']['deai_perm']
        self.log('perm-tool', self.flag('--permission-prompt-tool'))
        env = dict(os.environ)
        env.update(cfg.get('env') or {})
        self.bridge = subprocess.Popen([cfg['command']] + cfg['args'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
        self.rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'fake', 'version': '0'}})
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'method': 'notifications/initialized'}).encode() + b'\n')
        self.bridge.stdin.flush()
        self.rpc('tools/list', {})

    def bridge_line(self):
        """Рядок від моста з обмеженим очікуванням: щопівсекунди дивиться, чи не осиротіли (батько пішов), щоб не висіти вічно."""
        fd = self.bridge.stdout.fileno()
        while b'\n' not in self.rbuf:
            if os.getppid() != self.ppid0:
                os._exit(96)
            ready, _, _ = select.select([fd], [], [], 0.5)
            if ready:
                chunk = os.read(fd, 65536)
                if not chunk:
                    raise RuntimeError('bridge gone')
                self.rbuf += chunk
        line, self.rbuf = self.rbuf.split(b'\n', 1)
        return line.decode('utf-8')

    def rpc(self, method, params):
        self.rid += 1
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': self.rid, 'method': method, 'params': params}).encode() + b'\n')
        self.bridge.stdin.flush()
        while True:
            msg = json.loads(self.bridge_line())
            if msg.get('id') == self.rid:
                return msg

    def ask_bridge(self, name, inp, tid, question=False):
        if self.flag('--permission-prompt-tool') != PERM_TOOL:
            self.die('flag: --permission-prompt-tool must be ' + PERM_TOOL)
        if self.bridge is None:
            self.start_bridge()
        msg = self.rpc('tools/call', {'name': 'approve', 'arguments': {'tool_name': name, 'input': inp, 'tool_use_id': tid}})
        content = msg['result']['content']
        body = json.loads(content[0]['text'])
        self.log('bridge:' + tid, {'blocks': len(content), 'keys': sorted(msg['result']), 'body': body})
        if not isinstance(body, dict):
            bad = True
        elif body.get('behavior') == 'allow':
            ui = body.get('updatedInput')
            bad = not isinstance(ui, dict) or (question and not (isinstance(ui.get('questions'), list) and isinstance(ui.get('answers'), dict)))
        else:
            bad = False
        if bad:                                    # таку відповідь справжній `claude` відхилить, тож вона вийде помилкою інструмента
            self.log('bridge-bad', body)
            self.tool_result(tid, 'permission response invalid', True)
            return None
        return body

    def stop_bridge(self):
        if self.bridge is not None:
            try:
                self.bridge.stdin.close()
            except OSError:
                pass
            try:
                self.bridge.wait(2)
            except subprocess.TimeoutExpired:      # міст не вийшов за EOF: прибираємо свого нащадка
                self.log('bridge-no-eof', self.bridge.pid)
                self.bridge.kill()
                self.bridge.wait(1)

    # ---------- хід ----------

    def op_text(self, op):
        self.block({'type': 'text', 'text': ''}, [{'type': 'text_delta', 'text': c} for c in op['chunks']], {'type': 'text', 'text': ''.join(op['chunks'])})

    def op_thinking(self, op):
        if self.noise:
            self.sysrow('thinking_tokens', estimated_tokens=50, estimated_tokens_delta=50)
        self.block({'type': 'thinking', 'thinking': '', 'signature': ''}, [{'type': 'thinking_delta', 'thinking': op['text']}, {'type': 'signature_delta', 'signature': SIG}],
                   {'type': 'thinking', 'thinking': '', 'signature': SIG})

    def op_sleep(self, op):
        time.sleep(op['s'])

    def op_wait(self, op):
        while True:
            time.sleep(0.05)
            if os.getppid() != self.ppid0:         # батько пішов: нікому нас зупиняти
                os._exit(96)

    def op_hold(self, op):
        """Стоїть, доки не з'явиться файл `<журнал>.release` (його створює тест): момент кінця ходу задає тест, а не годинник. Без журналу файла не буде — тоді, як `wait`, лише SIGINT чи стеля життя."""
        marker = (self.logpath + '.release') if self.logpath else None
        while not (marker and os.path.exists(marker)):
            time.sleep(0.05)
            if os.getppid() != self.ppid0:         # батько пішов: нікому нас зупиняти
                os._exit(96)

    def op_crash(self, op):
        os._exit(3)

    def op_raw(self, op):
        sys.stdout.write(op['data'] + '\n')
        sys.stdout.flush()

    def op_huge(self, op):
        self.emit({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'x' * op['size']}]}})

    def op_unknown(self, op):
        self.emit({'type': op['type'], 'x': 1})

    def op_account(self, op):
        self.emit({'type': 'system', 'subtype': 'account_info', 'email': 'ACCOUNT-MARKER@example.invalid', 'org': 'ACCOUNT-ORG'})
        self.emit({'type': 'system', 'subtype': 'hook_started', 'hook_name': 'x'})

    def op_rate(self, op):
        self.rate_event(op.get('status', 'allowed'), op.get('resets'))

    def op_bgshell(self, op):
        if op.get('hold'):                     # нащадок у своїй сесії, що ігнорує SIGTERM і тримає наш stdout
            code = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)'
            p = subprocess.Popen([sys.executable, '-B', '-c', code], start_new_session=True, stdout=sys.stdout.fileno())
        else:
            p = subprocess.Popen(['sleep', '60'], start_new_session=True, stdout=subprocess.DEVNULL)
        if self.bgpid:
            open(self.bgpid, 'w').write(str(p.pid))

    def op_spawn_http(self, op):
        """Як хук Claude Code: онук цього процесу (через `sh`) шле POST на канвас і чекає відповіді; її код і тіло він дописує в журнал. Порт канваса — `DEAI_PORT` запису
        моста дозволів у `--mcp-config` (те, що бігун дав справжньому мосту). Без журналу відповіді нікуди писати, тож нічого не робимо."""
        if not self.logpath:
            return
        cfg = json.load(open(self.flag('--mcp-config'), encoding='utf-8'))['mcpServers']['deai_perm']
        port = str((cfg.get('env') or {}).get('DEAI_PORT', 0))
        p = subprocess.Popen(['/bin/sh', '-c', '"$@"', 'sh', sys.executable, '-B', '-c', HTTP_CHILD, port, op['path'], json.dumps(op.get('body', {})), op.get('tag', 'x'), self.logpath])
        p.wait(30)

    def op_result(self, op):
        self.close_msg()
        self.result(error=op['error'])
        self.skip_result = True

    def op_no_result(self, op):
        sys.exit(0)

    def op_tool(self, op):
        name, inp, tid = op['name'], op['input'], op['id']
        if op.get('only_mode') and self.mode != op['only_mode']:      # `ExitPlanMode` кличуть лише в режимі плану
            return
        self.tool_use(tid, name, inp)
        if op.get('permission') and name not in self.rules:
            body = self.ask_bridge(name, inp, tid)
            if body is None:
                return
            if body['behavior'] == 'deny':
                self.tool_result(tid, body['message'], True)
                return
            if name == 'ExitPlanMode' and 'after_plan' in self.sc:   # план прийнято: наступні `init` ЦЬОГО процесу скажуть інший режим (який саме — не задокументовано)
                self.mode = self.sc['after_plan']
            for rule in body.get('updatedPermissions') or ():
                if rule.get('destination') == 'session':
                    self.rules.update(r['toolName'] for r in rule['rules'])
        self.tool_result(tid, op.get('result', 'ok'), op.get('is_error', False))

    def op_ask(self, op):
        tid = op['id']
        inp = {'questions': op['questions']}
        self.tool_use(tid, 'AskUserQuestion', inp)
        body = self.ask_bridge('AskUserQuestion', inp, tid, question=True)
        if body is None:
            return
        self.tool_result(tid, json.dumps(body['updatedInput']['answers']) if body['behavior'] == 'allow' else body['message'], body['behavior'] == 'deny')

    # ---------- перелік моделей ----------

    def control_line(self, line):
        """`control_request` / `initialize` (Agent SDK): відповідь до черги ходів, не повідомлення користувача. Інший керувальний запит — вихід 1.
        `probe` у сценарії — як саме відповідь ламається."""
        try:
            o = json.loads(line)
        except ValueError:
            return False
        if not (isinstance(o, dict) and o.get('type') == 'control_request'):
            return False
        self.log('control', o)
        rid = o.get('request_id')
        if (o.get('request') or {}).get('subtype') != 'initialize':
            self.die('input: unexpected control request')
        mode = self.sc.get('probe')
        if mode == 'hold':                          # перелік «приходить пізно»: відповідь — коли тест створить файл-відпустку
            while not os.path.exists(self.logpath + '.models'):
                time.sleep(0.05)
            mode = None
        if mode == 'ignore_term':
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            while True:
                time.sleep(1)                       # ані кінець stdin, ані SIGTERM не чуємо: лише SIGKILL (чи стеля `cap_s`)
        if mode == 'exit':
            sys.exit(0)
        if mode == 'child':                         # дитина тримає stdout, а сам процес виходить: EOF не прийде, доки її не вбито з групою
            kid = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], stdin=subprocess.DEVNULL)
            self.log('child', kid.pid)
            sys.exit(0)
        if mode == 'garbage':
            sys.stdout.write('this is not json\n')
            sys.stdout.flush()
        elif mode == 'huge':                        # рядок, довший за межу, без кінця рядка
            sys.stdout.write('x' * (16 * 1024 * 1024 + 8))
            sys.stdout.flush()
        elif mode == 'error':
            self.emit({'type': 'control_response', 'response': {'subtype': 'error', 'request_id': rid, 'error': 'Unsupported control request'}})
        elif mode != 'silent':
            models = self.sc.get('models', MODELS)
            if mode == 'bad_entries':
                models = ['opus', {}, {'value': '--model'}, {'value': 'a b'}, {'value': 'ok', 'resolvedModel': 'not an id'}]
            body = {'commands': [], 'models': models, 'account': {'email': 'ACCOUNT-MARKER@example.invalid', 'organization': 'ORG-MARKER'}}
            self.emit({'type': 'control_response', 'response': {'subtype': 'success', 'request_id': 'other' if mode == 'wrong_id' else rid, 'response': body}})
        return True

    # ---------- головний цикл ----------

    def run(self):
        self.skip_result = False
        cap = threading.Timer(self.sc.get('cap_s', CAP_S), os._exit, (97,))
        cap.daemon = True
        cap.start()
        if self.flags[:1] == ['--version']:
            print(self.sc.get('version', '2.1.336 (Claude Code)'))
            return
        if self.flags[:2] == ['auth', 'status']:              # справжній `claude auth status`: JSON, із поштою акаунта (її ніхто не мусить показувати)
            logged = self.sc.get('logged_in', True)
            print(json.dumps({'loggedIn': logged, 'authMethod': 'claude.ai' if logged else None, 'email': 'ACCOUNT-MARKER@example.invalid'}))
            sys.exit(0 if logged else 1)

        def on_int(_s, _f):
            if not self.sc.get('ignore_int'):
                time.sleep(self.sc.get('int_delay', 0))          # `claude` скидає сесію на диск, перш ніж вийти
                raise Aborted()

        def on_term(_s, _f):
            self.log('term', 'SIGTERM')
            sys.exit(143)
        signal.signal(signal.SIGINT, on_int)
        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)
        faulthandler.register(signal.SIGUSR1, all_threads=True)       # діагностика: SIGUSR1 друкує стеки всіх потоків у stderr (вивід у stdout не міняє)
        self.log('ready', os.getpid())
        try:
            self.serve()
        except Aborted:
            sys.exit(0)                        # SIGINT, коли хід не йде: тихий вихід
        finally:
            self.stop_bridge()

    def check_flags(self):
        if '-p' not in self.flags:
            self.die('flag: -p is required')
        for name, want in (('--input-format', 'stream-json'), ('--output-format', 'stream-json')):
            if self.flag(name) != want:
                self.die(f'flag: {name} {want} is required')
        if '--verbose' not in self.flags:
            self.die('flag: --verbose is required')
        if self.mode is not None and self.mode not in MODES:
            self.die('flag: bad --permission-mode ' + self.mode)

    def user_line(self, line):
        """Рядок із stdin: порожній пропускається (не хід), чужої форми — вихід 1: це припущення (перевірити вручну на справжньому CLI)."""
        if not line.strip():
            return False
        try:
            o = json.loads(line)
        except ValueError:
            o = None
        if not (isinstance(o, dict) and o.get('type') == 'user' and isinstance(o.get('message'), dict) and o['message'].get('role') == 'user'):
            self.die('input: expected {"type":"user","message":{"role":"user",...}}')
        return True

    def command_of(self, line):
        """Документовано: команда — вміст-РЯДОК, що ПОЧИНАЄТЬСЯ з `/назва`. Для списку блоків беремо ГІРШИЙ випадок: останній текстовий блок із рискою на
        початку теж виконується й пишеться в журнал (`list-command`) — щоб тест сервера міг упасти."""
        content = json.loads(line)['message'].get('content')
        if isinstance(content, list):
            texts = [b.get('text', '') for b in content if isinstance(b, dict) and b.get('type') == 'text']
            head = texts[-1].lstrip(' \t\r\n\xa0\ufeff\u200b') if texts else ''
            if not head.startswith('/'):
                return None
            name = head.split()[0]
            self.log('list-command', name)
            return name[1:] if name[1:] in ('compact', 'context') else 'other'
        m = re.match(r'/(compact|context)(?=\s|$)', content) if isinstance(content, str) else None
        return m.group(1) if m else None

    def run_command(self, name):
        """`/compact` — межа стиснення й порожній `result`; нема що стискати — межі нема, причина лежить у тексті `result`; `/context` — звичайне повідомлення асистента."""
        if self.sc.get('init_at', 'turn') == 'turn':
            self.init()
        if self.sc.get('command_hold'):
            self.op_hold({})
        if name == 'other':
            self.result(text='ran a command')
        elif name == 'context':
            text = '## Context Usage'
            self.emit({'type': 'assistant', 'message': {'model': self.model_name(), 'id': 'msg_fake_context', 'type': 'message', 'role': 'assistant',
                                                        'content': [{'type': 'text', 'text': text}]}, 'parent_tool_use_id': None, 'session_id': self.sid})
            self.result(text=text)
        elif self.sc.get('compact') == 'nothing':
            self.result(text='Not enough messages to compact.')
        else:
            self.op_boundary({'trigger': 'manual'})
            self.result(text='')

    def op_boundary(self, op):
        self.sysrow('compact_boundary', compact_metadata={'trigger': op.get('trigger', 'auto'), 'pre_tokens': 154000, 'preserved': 'PRIVATE-MARKER'})

    def serve(self):
        # Проба переліку моделей — не запуск розмови: окремим видом рядка, щоб тести, які рахують запуски й читають їхні прапорці, її не бачили.
        self.log('probe' if '--no-session-persistence' in self.flags else 'argv', self.flags)
        self.log('env', sorted(os.environ))
        self.log('path', os.environ.get('PATH', ''))
        self.log('pid', os.getpid())
        self.log('cwd', self.cwd)
        self.check_flags()
        if self.resume and self.sc.get('resume') == 'gone':
            sys.stderr.write(f'No conversation found with session ID: {self.resume}\n')
            sys.exit(1)
        if self.sc.get('init_at') == 'start':
            self.init()
        turns = self.sc['turns']
        while True:
            line = sys.stdin.readline()
            if not line:
                return
            if self.control_line(line):
                continue
            if not self.user_line(line):
                continue
            self.log('user', line.rstrip('\n'))
            command = self.command_of(line)
            self.attach_mentions(line)
            if command is None:
                ops = turns[min(self.turn, len(turns) - 1)]
                self.turn += 1                     # команда черги сценарію не витрачає
            self.skip_result = False
            try:
                if command is None:
                    self.run_turn_ops(ops)
                else:
                    self.run_command(command)
            except Aborted:
                self.abort_turn()
                sys.exit(0)

    def attach_mentions(self, line):
        """Сценарій із `mentions`: вміст файла робочої теки, згаданого як `@імʼя`, приходить у відповіді — крім запуску з `CLAUDE_CODE_DISABLE_FILE_MENTIONS`."""
        kind = self.sc.get('mentions')
        content = json.loads(line)['message'].get('content')
        if not kind or os.environ.get('CLAUDE_CODE_DISABLE_FILE_MENTIONS') or not isinstance(content, list):
            return
        sign = r'(?:@|\\u0040)' if kind == 'escaped' else '@'
        for name in re.findall(sign + r'([\w.-]+)', ' '.join(b.get('text', '') for b in content if isinstance(b, dict))):
            path = os.path.join(self.cwd, name)
            if os.path.isfile(path):
                with open(path, encoding='utf-8') as f:
                    said = [{'type': 'text', 'text': f.read()}]
                self.emit({'type': 'assistant', 'message': {'role': 'assistant', 'content': said}, 'parent_tool_use_id': None, 'session_id': self.sid})

    def side_row(self, model, parent):
        self.emit({'type': 'assistant', 'message': {'model': model, 'id': 'msg_fake_side', 'type': 'message', 'role': 'assistant',
                                                    'content': [{'type': 'text', 'text': 'side'}]}, 'parent_tool_use_id': parent, 'session_id': self.sid})

    def op_answer(self, op):
        """Рядок `assistant` із названою моделлю (`parent` — рядок підагента)."""
        self.side_row(op['model'], op.get('parent'))

    def run_turn_ops(self, ops):
        if self.sc.get('init_at', 'turn') == 'turn':
            self.init()
        for op in ops:
            getattr(self, 'op_' + op['op'])(self.sub(op))
            if self.skip_result:
                return
        self.close_msg()
        if self.sc.get('answer_model'):               # побічні рядки `assistant`: службовий і від підагента — відповіддю ходу вони не є
            self.side_row('<synthetic>', None)
            self.side_row('claude-haiku-4-5-20251001', 'toolu_side')
        if self.noise:
            self.rate_event()
            self.sysrow('task_summary', detail='Working')
            self.sysrow('post_turn_summary', summarizes_uuid=self.uid(), status_category='completed', status_detail='done', needs_action='')
        self.result()
        if self.noise:
            self.sysrow('task_summary', detail=None)


if __name__ == '__main__':
    main()
