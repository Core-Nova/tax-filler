"""Stand-in for the BFF (8080) and identity (8081) in the gateway test (scripts/vm-kong-e2e.sh).

Answers every request with 200 and a JSON body {port, method, path, headers}, so a test can see what the
gateway let through. Usage: python3 scripts/kong-stub-upstream.py 8080 8081
"""
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def handler_for(port):
    class Stub(BaseHTTPRequestHandler):
        def _answer(self):
            body = json.dumps(
                {
                    "port": port,
                    "method": self.command,
                    "path": self.path,
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        do_GET = do_POST = do_PUT = do_DELETE = _answer

        def log_message(self, *args):
            pass

    return Stub


if __name__ == "__main__":
    servers = [ThreadingHTTPServer(("0.0.0.0", int(p)), handler_for(int(p))) for p in sys.argv[1:]]
    for s in servers[1:]:
        threading.Thread(target=s.serve_forever, daemon=True).start()
    servers[0].serve_forever()
