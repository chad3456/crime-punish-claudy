#!/usr/bin/env python3
"""Static server for the studio pages + /fetch endpoint that resolves
YouTube / X (Twitter) / Instagram / TikTok links to a local mp4 via yt-dlp,
so halftone.html can stylize them.

Usage:
    python3 serve.py [port]          # default port 8000

Then open http://localhost:8000/halftone.html

The /fetch endpoint needs yt-dlp on PATH:  pip install yt-dlp
Downloads are cached in .cache-media/ (gitignored).
"""
import hashlib
import http.server
import shutil
import socketserver
import subprocess
import sys
import urllib.parse
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
CACHE = Path(__file__).parent / ".cache-media"


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_HEAD(self):
        if self.path.startswith("/fetch"):
            # Resolve (download if needed) so HEAD reports real availability.
            path = self._resolve()
            if path:
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.end_headers()
            return
        super().do_HEAD()

    def do_GET(self):
        if self.path.startswith("/fetch"):
            path = self._resolve()
            if not path:
                return
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(path.stat().st_size))
            self.send_header("Accept-Ranges", "bytes")
            self.end_headers()
            with open(path, "rb") as f:
                shutil.copyfileobj(f, self.wfile)
            return
        super().do_GET()

    def _resolve(self):
        """Download the requested URL via yt-dlp (cached). Returns Path or
        None after sending an error response."""
        query = urllib.parse.urlparse(self.path).query
        url = urllib.parse.parse_qs(query).get("url", [None])[0]
        if not url:
            self.send_error(400, "Missing url parameter")
            return None
        if shutil.which("yt-dlp") is None:
            self.send_error(501, "yt-dlp not installed (pip install yt-dlp)")
            return None

        CACHE.mkdir(exist_ok=True)
        key = hashlib.sha1(url.encode()).hexdigest()[:16]
        out = CACHE / f"{key}.mp4"
        if out.exists() and out.stat().st_size > 0:
            return out

        print(f"[fetch] downloading {url}")
        result = subprocess.run(
            [
                "yt-dlp",
                "-f", "mp4[height<=720]/best[height<=720]/best",
                "--merge-output-format", "mp4",
                "--no-playlist",
                "-o", str(out),
                url,
            ],
            capture_output=True,
            text=True,
            timeout=300,
        )
        if result.returncode != 0 or not out.exists():
            print(result.stderr[-2000:])
            self.send_error(502, "yt-dlp failed; is the link public?")
            return None
        return out


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("", PORT), Handler) as httpd:
        print(f"Serving on http://localhost:{PORT}  (halftone: /halftone.html)")
        httpd.serve_forever()
