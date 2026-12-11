#!/usr/bin/env python3
"""Фальшивий `claude` для тестів (спека A9): говорить stream-json, грає сценарій, кличе справжній міст дозволів з `--mcp-config`. stdlib.

Запуск: `fake_claude.py <сценарій.json> [--log ФАЙЛ] [--bgpid ФАЙЛ] -- <прапори claude…>`. Усе до `--` — наше, решта — те, що бігун дав би справжньому
`claude` (воно записується в журнал: тести перевіряють прапори, оточення й промпт). Через PATH його викликає обгортка `install()` з `scenarios.py`.
Форми рядків — записані в спайку 11.12 (`system/init`, `stream_event`, `assistant`, `user`, `result`, `rate_limit_event`). Сценарій — див. `scenarios.py`.
"""
import json
import os
import signal
import subprocess
import sys
import time

SID = '00000000-0000-4000-8000-0000000000a1'


class Aborted(Exception):
    pass


def main():
    argv = sys.argv[1:]
    cut = argv.index('--') if '--' in argv else len(argv)
    own, flags = argv[:cut], argv[cut + 1:]
    scenario = json.load(open(own[0], encoding='utf-8'))
    opts = {own[i]: own[i + 1] for i in range(1, len(own) - 1, 2)}
    Fake(scenario, flags, opts.get('--log'), opts.get('--bgpid')).run()


class Fake:
    def __init__(self, scenario, flags, log, bgpid):
        self.sc, self.flags, self.logpath, self.bgpid = scenario, flags, log, bgpid
        self.cwd = os.getcwd()
        self.model = self.flag('--model')
        self.mode = self.flag('--permission-mode')
        self.resume = self.flag('--resume')
        self.sid = self.resume or scenario.get('sid') or SID
        self.rules = set()            # правила сесії від «allow always» (як справжній Claude Code: наступний виклик без запитання)
        self.bridge = None
        self.mid = 0
        self.turn = 0
        self.inited = False
        self.partial = '--include-partial-messages' in flags

    def flag(self, name):
        return self.flags[self.flags.index(name) + 1] if name in self.flags and self.flags.index(name) + 1 < len(self.flags) else None

    def log(self, kind, msg):
        if self.logpath:
            with open(self.logpath, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'kind': kind, 'msg': msg}) + '\n')

    def emit(self, obj):
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()

    def sub(self, v):
        if isinstance(v, str):
            return v.replace('<TASK>', self.cwd)
        if isinstance(v, list):
            return [self.sub(x) for x in v]
        if isinstance(v, dict):
            return {k: self.sub(x) for k, x in v.items()}
        return v

    # ---------- рядки ----------

    def init(self):
        model = self.flag('--model')
        mode = 'default' if self.mode == 'manual' else self.mode
        obj = {'type': 'system', 'subtype': 'init', 'cwd': self.cwd, 'session_id': self.sid, 'tools': ['Read', 'Write', 'Bash', 'AskUserQuestion', 'mcp__deai__state'],
               'mcp_servers': [{'name': 'deai', 'status': 'connected'}], 'model': ('claude-' + model) if model else 'claude-default',
               'permissionMode': mode, 'slash_commands': ['compact', 'context', 'some-skill'], 'apiKeySource': 'none',
               'claude_code_version': '2.1.336', 'plugins': [{'name': 'x', 'path': '/p'}], 'agents': ['a']}
        obj.update(self.sc.get('init') or {})
        self.emit(obj)
        self.inited = True

    def assistant(self, blocks):
        self.mid += 1
        self.emit({'type': 'assistant', 'message': {'model': 'claude-x', 'id': f'msg_{self.mid}', 'role': 'assistant', 'content': blocks},
                   'parent_tool_use_id': None, 'session_id': self.sid})

    def delta(self, kind, key, text):
        if self.partial:
            self.emit({'type': 'stream_event', 'event': {'type': 'content_block_delta', 'index': 0, 'delta': {'type': kind, key: text}},
                       'session_id': self.sid, 'parent_tool_use_id': None})

    def tool_result(self, tid, text, error):
        block = {'type': 'tool_result', 'tool_use_id': tid, 'content': text}
        if error:
            block['is_error'] = True
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [block]}, 'parent_tool_use_id': None, 'session_id': self.sid})

    def result(self, abort=False, error=None, text='done'):
        usage = {'input_tokens': 4, 'cache_creation_input_tokens': 10, 'cache_read_input_tokens': 20, 'output_tokens': 16}
        obj = {'type': 'result', 'subtype': 'success', 'is_error': False, 'result': text, 'session_id': self.sid, 'total_cost_usd': 0.0123,
               'usage': usage, 'permission_denials': ([{'tool_name': 'Write', 'tool_use_id': 'toolu_9', 'tool_input': {'file_path': 'PRIVATE-MARKER', 'content': 'x'}}] if self.sc.get('denials') else []),
               'modelUsage': {'claude-default': {'inputTokens': 4, 'outputTokens': 16, 'costUSD': 0.0123, 'contextWindow': 200000, 'webSearchRequests': 0}}, 'terminal_reason': 'completed', 'stop_reason': 'end_turn', 'num_turns': 1}
        if abort:
            obj.update({'subtype': 'error_during_execution', 'is_error': True, 'terminal_reason': 'aborted_streaming', 'stop_reason': None})
        elif error:
            obj.update({'is_error': True, 'subtype': 'success', 'result': {'auth': 'Invalid API key · Please run /login', 'limit': '5-hour limit reached ∙ resets 3pm',
                                                                           'billing': 'Credit balance is too low', 'other': 'Something odd happened'}[error]})
        self.emit(obj)

    # ---------- міст дозволів ----------

    def start_bridge(self):
        cfg = json.load(open(self.flag('--mcp-config'), encoding='utf-8'))['mcpServers']['deai_perm']
        self.log('perm-tool', self.flag('--permission-prompt-tool'))
        env = dict(os.environ)
        env.update(cfg.get('env') or {})
        self.bridge = subprocess.Popen([cfg['command']] + cfg['args'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, bufsize=1)
        self.rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'fake', 'version': '0'}})
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'method': 'notifications/initialized'}) + '\n')
        self.bridge.stdin.flush()
        self.rpc('tools/list', {})

    def rpc(self, method, params):
        self.mid += 1
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': self.mid, 'method': method, 'params': params}) + '\n')
        self.bridge.stdin.flush()
        while True:
            line = self.bridge.stdout.readline()
            if not line:
                raise RuntimeError('bridge gone')
            msg = json.loads(line)
            if msg.get('id') == self.mid:
                return msg

    def ask_bridge(self, name, inp, tid):
        if self.bridge is None:
            self.start_bridge()
        msg = self.rpc('tools/call', {'name': 'approve', 'arguments': {'tool_name': name, 'input': inp, 'tool_use_id': tid}})
        content = msg['result']['content']
        self.log('bridge:' + tid, {'blocks': len(content), 'keys': sorted(msg['result']), 'body': json.loads(content[0]['text'])})
        return json.loads(content[0]['text'])

    # ---------- хід ----------

    def op_text(self, op):
        for c in op['chunks']:
            self.delta('text_delta', 'text', c)
        self.assistant([{'type': 'text', 'text': ''.join(op['chunks'])}])

    def op_thinking(self, op):
        self.delta('thinking_delta', 'thinking', op['text'])

    def op_sleep(self, op):
        time.sleep(op['s'])

    def op_wait(self, op):
        while True:
            time.sleep(0.05)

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
        self.emit({'type': 'rate_limit_event', 'rate_limit_info': {'status': op.get('status', 'allowed'), 'resetsAt': 1796985000, 'rateLimitType': 'five_hour'}})

    def op_bgshell(self, op):
        if op.get('hold'):                     # нащадок у своїй сесії, що ігнорує SIGTERM і тримає наш stdout
            code = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(300)'
            p = subprocess.Popen([sys.executable, '-B', '-c', code], start_new_session=True, stdout=sys.stdout.fileno())
        else:
            p = subprocess.Popen(['sleep', '300'], start_new_session=True, stdout=subprocess.DEVNULL)
        if self.bgpid:
            open(self.bgpid, 'w').write(str(p.pid))

    def op_result(self, op):
        self.result(error=op['error'])
        self.skip_result = True

    def op_no_result(self, op):
        sys.exit(0)

    def op_tool(self, op):
        name, inp, tid = op['name'], op['input'], op['id']
        self.assistant([{'type': 'tool_use', 'id': tid, 'name': name, 'input': inp}])
        if op.get('permission') and name not in self.rules:
            body = self.ask_bridge(name, inp, tid)
            if body['behavior'] == 'deny':
                self.tool_result(tid, body['message'], True)
                return
            for rule in body.get('updatedPermissions') or ():
                if rule.get('destination') == 'session':
                    self.rules.update(r['toolName'] for r in rule['rules'])
        self.tool_result(tid, op.get('result', 'ok'), op.get('is_error', False))

    def op_ask(self, op):
        tid = op['id']
        inp = {'questions': op['questions']}
        self.assistant([{'type': 'tool_use', 'id': tid, 'name': 'AskUserQuestion', 'input': inp}])
        body = self.ask_bridge('AskUserQuestion', inp, tid)
        self.tool_result(tid, json.dumps(body.get('updatedInput', {}).get('answers')) if body['behavior'] == 'allow' else body['message'], body['behavior'] == 'deny')

    # ---------- головний цикл ----------

    def run(self):
        self.skip_result = False
        if self.flags[:1] == ['--version']:
            print(self.sc.get('version', '2.1.336 (Claude Code)'))
            return
        if self.flags[:2] == ['auth', 'status']:              # справжній `claude auth status`: JSON, із поштою акаунта (її ніхто не мусить показувати)
            logged = self.sc.get('logged_in', True)
            print(json.dumps({'loggedIn': logged, 'authMethod': 'claude.ai' if logged else None, 'email': 'ACCOUNT-MARKER@example.invalid'}))
            sys.exit(0 if logged else 1)
        self.log('argv', self.flags)
        self.log('env', sorted(os.environ))
        self.log('path', os.environ.get('PATH', ''))
        self.log('pid', os.getpid())
        self.log('cwd', self.cwd)
        if self.resume and self.sc.get('resume') == 'gone':
            sys.stderr.write(f'No conversation found with session ID: {self.resume}\n')
            sys.exit(1)

        def on_int(_s, _f):
            if not self.sc.get('ignore_int'):
                time.sleep(self.sc.get('int_delay', 0))          # `claude` скидає сесію на диск, перш ніж вийти
                raise Aborted()

        def on_term(_s, _f):
            self.log('term', 'SIGTERM')
            sys.exit(143)
        signal.signal(signal.SIGINT, on_int)
        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)
        if self.sc.get('init_at') == 'start':
            self.init()
        turns = self.sc['turns']
        try:
            while True:
                line = sys.stdin.readline()
                if not line:
                    return
                self.log('user', line.rstrip('\n'))
                ops = turns[min(self.turn, len(turns) - 1)]
                self.turn += 1
                self.skip_result = False
                try:
                    self.run_turn_ops(ops)
                except Aborted:
                    self.result(abort=True)
                    sys.exit(0)
        except Aborted:
            sys.exit(0)                        # SIGINT, коли хід не йде: тихий вихід

    def run_turn_ops(self, ops):
        if self.sc.get('init_at', 'turn') == 'turn':
            self.init()
        for op in ops:
            getattr(self, 'op_' + op['op'])(self.sub(op))
            if self.skip_result:
                return
        self.result()


if __name__ == '__main__':
    main()
