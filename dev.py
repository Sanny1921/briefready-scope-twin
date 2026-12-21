"""Local server: serves the built frontend and the API on one port.

Same shape as the deployed app, so what works here works there.
  python3 dev.py            # http://127.0.0.1:8000
"""
from __future__ import annotations

import os
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "api"))

import api.core as api_core  # noqa: E402

DIST = os.path.join(ROOT, "dist")


def ACTION_FOR_PATH(request) -> str:
    path = urllib.parse.urlparse(request.path).path.rstrip("/")
    return path.rsplit("/", 1)[-1]


class DevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST, **kwargs)

    def _is_api(self) -> bool:
        return urllib.parse.urlparse(self.path).path.startswith("/api/")

    def do_GET(self):  # noqa: N802
        if self._is_api():
            return api_core.route(self, ACTION_FOR_PATH(self))
        path = self.translate_path(self.path)
        if not os.path.exists(path) or os.path.isdir(path):
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):  # noqa: N802
        if self._is_api():
            return api_core.route(self, ACTION_FOR_PATH(self))
        self.send_error(404)

    def do_OPTIONS(self):  # noqa: N802
        return api_core.send_json(self, 204, {})

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    if not os.path.isdir(DIST):
        raise SystemExit("Build the frontend first: npm run build")
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), DevHandler)
    print("BriefReady on http://127.0.0.1:%d" % port)
    server.serve_forever()
