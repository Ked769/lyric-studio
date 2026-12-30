"""Talks to a stand-in for Claude, to see what gets sent and how bad answers are handled. No account needed."""
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
sys.path.insert(0, ".")
seen, plan = [], []


class Fake(BaseHTTPRequestHandler):
    def do_POST(self):
        seen.append((dict(self.headers), json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
        status, body = plan.pop(0)
        body = json.dumps(body).encode()
        self.send_response(status); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def log_message(self, *a): pass


web = HTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=web.serve_forever, daemon=True).start()
os.environ.update(ANTHROPIC_BASE_URL=f"http://127.0.0.1:{web.server_port}", ANTHROPIC_API_KEY="not-a-real-key")
import chat


def message(text, stop="end_turn"):
    return 200, {"id": "msg_1", "type": "message", "role": "assistant", "model": chat.MODEL, "stop_reason": stop, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1},
                 "content": [{"type": "thinking", "thinking": "", "signature": "x"}, {"type": "text", "text": text}] if text is not None else []}


def error(status, kind, text): return status, {"type": "error", "error": {"type": kind, "message": text}}


good = json.dumps({"reply": "Done.", "changes": [{"do": "transitions", "on": False}]})
talk = [{"role": "assistant", "text": "stray"}, {"role": "user", "text": "hi"}, {"role": "assistant", "text": "Hello."}, {"role": "user", "text": "no transitions"}]
for name, answers in {
    "good": [message(good)], "refusal": [message(None, "refusal")], "cut off": [message(good[:30], "max_tokens")], "schema": [message(good, "schema_enforcement_failed")],
    "not json": [message("sure!")], "empty": [message(None)], "bad key": [error(401, "authentication_error", "invalid x-api-key")], "no credit": [error(400, "invalid_request_error", "Your credit balance is too low")],
    "busy": [error(529, "overloaded_error", "Overloaded")] * 2,
}.items():
    plan[:] = answers
    try: print(f"{name:10}", chat.ask(talk, {"title": "x"}, {"moods": ["sad"]}))
    except chat.ChatError as err: print(f"{name:10} ChatError: {err}")
head, body = seen[0]
print(head.get("anthropic-beta"), "|", {k: v for k, v in body.items() if k not in ("system", "messages", "output_config")}, "| effort", body["output_config"]["effort"])
print([(m["role"], m["content"] if isinstance(m["content"], str) else [b["text"][:40] for b in m["content"]]) for m in body["messages"]])
