"""Run the website with the Ask AI page: python web/server.py, then open http://localhost:8000

The Gemini key stays in this process and is never sent to the browser.
"""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from assistant import AssistantError, ask
from common import WEB

PORT = int(os.getenv("PORT", "8000"))
MAX_QUESTION = 500
MAX_BODY = 2_000_000


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/api/ask":
            return self.send_error(404)
        # Other websites open in the same browser must not be able to spend the key's quota.
        if self.headers.get("Host") not in (f"localhost:{PORT}", f"127.0.0.1:{PORT}") \
                or self.headers.get_content_type() != "application/json":
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= MAX_BODY:
                raise ValueError
            body = json.loads(self.rfile.read(size))
            question, history = body["question"].strip(), body.get("history", [])
            if not 0 < len(question) <= MAX_QUESTION or not isinstance(history, list):
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.reply(400, {"error": f"Ask a question of up to {MAX_QUESTION} characters."})
        try:
            self.reply(200, ask(question, history))
        except AssistantError as problem:
            self.reply(503, {"error": str(problem)})

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print(f"Open http://localhost:{PORT}" + ("" if os.getenv("GEMINI_API_KEY") else "  (Ask AI is off: no GEMINI_API_KEY in .env)"))
    ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=WEB)).serve_forever()
