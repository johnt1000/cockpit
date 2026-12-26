"""Stands where the API would be, on this machine alone. Every response is made up, carries the headers of the quota and is streamed as slowly
as asked. rig.py starts it: it takes a port of its own, writes it on its first line, and notes each request in the file given to it.

What to answer comes in the last message of the person, in parts set apart by " ;; ":
  say hi                                        a short response
  limits {"five": [62, 2.5], "week": [45, 60]}  percent used and hours to the reset, in this response and the ones after it
  tokens 120000                                 the size of the conversation, from this response on
  cache                                         this response writes the conversation to the prompt cache, for an hour
  usage [[10, 5000, 30000, 200]]                 of each request of the turn: read for the first time, written to the cache, found in it, and
                                                 the output; from the end of the list on, all of the conversation is found
  slow 10                                       the seconds this response takes
  rate 400                                      about how many characters come in each quarter of a second of them
  call Bash {"command": "..."}                  a tool the response asks for; one part for each request of the turn
  fail                                          the request fails
  over 5h                                       the request is refused, that quota used up ("over 7d" for the weekly one)
  look slowly                                   what an agent is asked, to stay at work for a while
"""
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {'limits': None, 'tokens': 20_000, 'count': 0}
LOCK = threading.Lock()
LOG = open(sys.argv[1], 'a', buffering=1)
COMMAND = re.compile(r'^(say|limits|tokens|usage|slow|call|fail|over|look slowly)\b')


def texts(content):
    if isinstance(content, str):
        found = [content]
    else:
        found = [one.get('text', '') for one in content or [] if one.get('type') == 'text']
    # a long message is taken for a paste, and Claude Code writes around it
    return [re.sub(r'</?pasted_content\b[^>]*>', '', one) for one in found]


def asked(messages):
    """The command the turn goes by, and how many tools it has asked for since."""
    for i in range(len(messages) - 1, -1, -1):
        if messages[i].get('role') != 'user':
            continue
        found = [one.strip() for one in texts(messages[i].get('content')) if COMMAND.match(one.strip())]
        # Claude Code writes around what the script of a workflow asks of an agent
        found = found or ['look slowly' for one in texts(messages[i].get('content')) if re.search(r'^\s*look slowly\s*$', one, re.M)]
        # and a tool asked of an agent of a workflow is looked for line by line
        found = found or [line.strip() for one in texts(messages[i].get('content')) for line in one.splitlines() if line.strip().startswith('call ')]
        if found:
            later = [one.get('content') for one in messages[i + 1:] if one.get('role') == 'assistant']
            return found[-1], sum(1 for content in later if isinstance(content, list) and any(it.get('type') == 'tool_use' for it in content))
    return '', 0


def quota(limits):
    if not limits:
        return {}
    headers = {'anthropic-ratelimit-unified-status': 'allowed', 'anthropic-ratelimit-unified-representative-claim': 'five_hour'}
    for window, key in (('5h', 'five'), ('7d', 'week')):
        percent, hours = limits[key]
        headers[f'anthropic-ratelimit-unified-{window}-status'] = 'allowed'
        headers[f'anthropic-ratelimit-unified-{window}-utilization'] = str(percent / 100)
        headers[f'anthropic-ratelimit-unified-{window}-reset'] = str(round(time.time() + hours * 3600))
    headers['anthropic-ratelimit-unified-reset'] = headers['anthropic-ratelimit-unified-5h-reset']
    return headers


def refused(limits, window):
    headers = quota(limits)
    headers['anthropic-ratelimit-unified-status'] = 'rejected'
    headers['anthropic-ratelimit-unified-representative-claim'] = 'five_hour' if window == '5h' else 'seven_day'
    headers[f'anthropic-ratelimit-unified-{window}-status'] = 'rejected'
    headers['anthropic-ratelimit-unified-reset'] = headers[f'anthropic-ratelimit-unified-{window}-reset']
    return headers


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass

    def whole(self, status, body, headers=None):
        data = json.dumps(body).encode()
        self.send_response(status)
        for name, value in {'content-type': 'application/json', 'content-length': str(len(data)), **(headers or {})}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def error(self, status, kind, headers):
        self.whole(status, {'type': 'error', 'error': {'type': kind, 'message': 'made up to fail'}}, headers)

    def do_GET(self):
        self.whole(404, {})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get('content-length') or 0)) or b'{}')
        if 'count_tokens' in self.path:
            return self.whole(200, {'input_tokens': 100})
        if not self.path.startswith('/v1/messages'):
            return self.whole(404, {})
        command, step = asked(body.get('messages') or [])
        parts = command.split(' ;; ')
        given = {name: value for name, _, value in (part.partition(' ') for part in parts)}
        is_agent = command == 'look slowly'
        with LOCK:
            STATE['count'] += 1
            count = STATE['count']
            if 'limits' in given:
                STATE['limits'] = json.loads(given['limits'])
            if 'tokens' in given:
                STATE['tokens'] = int(given['tokens'])
            limits = STATE['limits']
            size = 9_000 if is_agent else STATE['tokens']
        # a request of the conversation itself comes with its tools
        LOG.write(f"{'main' if body.get('tools') else 'side'} {body.get('model')} {command[:60]}\n")
        calls = [part for part in parts if part.startswith('call ')]
        call = calls[step] if step < len(calls) else None
        if 'fail' in given:
            return self.error(400, 'invalid_request_error', quota(limits))
        if 'over' in given and call is None:
            return self.error(429, 'rate_limit_error', refused(limits, given['over']))
        usage = {'input_tokens': size, 'cache_creation_input_tokens': 0, 'cache_read_input_tokens': 0, 'output_tokens': 1}
        if 'cache' in given:
            usage.update(input_tokens=10, cache_creation_input_tokens=size, cache_creation={'ephemeral_5m_input_tokens': 0, 'ephemeral_1h_input_tokens': size})
        if 'usage' in given:
            told = json.loads(given['usage'])
            new, written, found, output = told[step] if step < len(told) else (10, 0, size, 10)
            usage = {'input_tokens': new, 'cache_creation_input_tokens': written, 'cache_read_input_tokens': found, 'output_tokens': 1}
            usage['cache_creation'] = {'ephemeral_5m_input_tokens': 0, 'ephemeral_1h_input_tokens': written}
        else:
            output = 10
        if call:
            _, name, args = call.split(' ', 2)
            block = {'type': 'tool_use', 'id': f'toolu_{count}', 'name': name, 'input': json.loads(args)}
        else:
            block = {'type': 'text', 'text': 'made up'}
        stop = 'tool_use' if call else 'end_turn'
        slow = 24.0 if is_agent else float(given.get('slow') or 0)
        message = {'id': f'msg_{count}', 'type': 'message', 'role': 'assistant', 'model': body.get('model'), 'stop_sequence': None}
        headers = {'request-id': f'req_{count}', **quota(limits)}
        if not body.get('stream'):
            time.sleep(slow)
            return self.whole(200, {**message, 'content': [block], 'stop_reason': stop, 'usage': {**usage, 'output_tokens': output}}, headers)
        self.send_response(200)
        for name, value in {'content-type': 'text/event-stream', 'transfer-encoding': 'chunked', **headers}.items():
            self.send_header(name, value)
        self.end_headers()

        def send(kind, **data):
            piece = f'event: {kind}\ndata: {json.dumps({"type": kind, **data})}\n\n'.encode()
            self.wfile.write(f'{len(piece):x}\r\n'.encode() + piece + b'\r\n')
            self.wfile.flush()

        try:
            send('message_start', message={**message, 'content': [], 'stop_reason': None, 'usage': usage})
            if call:
                send('content_block_start', index=0, content_block={**block, 'input': {}})
                time.sleep(slow)
                send('content_block_delta', index=0, delta={'type': 'input_json_delta', 'partial_json': json.dumps(block['input'])})
            else:
                send('content_block_start', index=0, content_block={'type': 'text', 'text': ''})
                pieces = max(1, int(slow * 4))
                text = (block['text'] + ' ') * max(1, int(given.get('rate') or 8) // 8)
                for _ in range(pieces):
                    send('content_block_delta', index=0, delta={'type': 'text_delta', 'text': text})
                    time.sleep(slow / pieces)
            send('content_block_stop', index=0)
            send('message_delta', delta={'stop_reason': stop, 'stop_sequence': None}, usage={'output_tokens': output})
            send('message_stop')
            self.wfile.write(b'0\r\n\r\n')
        except (BrokenPipeError, ConnectionResetError):
            # the turn was stopped, or the session closed
            pass


# rig.py holds the other end of this pipe: when the walk is gone, however it went, the server goes with it
threading.Thread(target=lambda: (sys.stdin.read(), os._exit(0)), daemon=True).start()
ThreadingHTTPServer.daemon_threads = True
server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
print(server.server_address[1], flush=True)
server.serve_forever()
