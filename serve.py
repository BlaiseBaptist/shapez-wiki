#!/usr/bin/env python3
"""Static server for the generated wiki (safe to expose through Tailscale Funnel).

GET/HEAD only; no directory listings; no dotfiles; never follows paths outside the site
root; custom 404 page; conservative security headers.

Usage: serve.py [port=8748] [site root=build/site] [bind host=127.0.0.1]
"""
import http.server, os, socketserver, sys
from pathlib import Path

ARGS = sys.argv[1:]
PORT = int(ARGS[0]) if len(ARGS) > 0 else 8748
ROOT = Path(ARGS[1] if len(ARGS) > 1 else Path(__file__).parent / "build" / "site").resolve()
HOST = ARGS[2] if len(ARGS) > 2 else os.environ.get("BIND_HOST", "127.0.0.1")

HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "Permissions-Policy": "interest-cohort=()",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = "wiki"
    sys_version = ""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".svg": "image/svg+xml"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        for k, v in HEADERS.items():
            self.send_header(k, v)
        # versioned assets (?v=hash) can be cached for good
        if self.path.startswith("/assets/") and "?v=" in self.path:
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif self.path.startswith("/icons/"):
            self.send_header("Cache-Control", "public, max-age=3600")
        else:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def translate_path(self, path):
        p = Path(super().translate_path(path)).resolve()
        # stay inside the site root, refuse dotfiles anywhere in the path
        if (p != ROOT and ROOT not in p.parents) or any(part.startswith(".") for part in p.relative_to(ROOT).parts if p != ROOT):
            return str(ROOT / "__forbidden__")
        return str(p)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def send_error(self, code, message=None, explain=None):
        page = ROOT / "404.html"
        if code == 404 and page.is_file():
            body = page.read_bytes()
            self.send_response(404)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)

    def _refuse(self):
        self.send_response(405)
        self.send_header("Allow", "GET, HEAD")
        self.send_header("Content-Length", "0")
        self.end_headers()

    do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_CONNECT = do_TRACE = _refuse

    def log_message(self, fmt, *args):
        pass  # no access logs


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        # HTTPServer.server_bind does a reverse DNS lookup (getfqdn) that can stall startup.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


if __name__ == "__main__":
    with Server((HOST, PORT), Handler) as srv:
        srv.serve_forever()
