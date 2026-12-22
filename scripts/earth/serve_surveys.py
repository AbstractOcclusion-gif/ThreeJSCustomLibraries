"""Loopback-only test server. Pass the built HTML and up to eight survey paths.
The exact same surveys.json can be used on a static HTTPS host supporting ranges.
"""

import argparse
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("html", type=Path)
    parser.add_argument("packs", type=Path, nargs="+")
    parser.add_argument("--port", type=int, default=5185)
    parser.add_argument("--manifest", type=Path)
    args = parser.parse_args()
    files = {f.name: f for f in args.packs}
    if (
        not 1 <= len(files) <= 8
        or len(files) != len(args.packs)
        or not all(re.fullmatch(r"[A-Za-z0-9_-]+\.earthpack", n) for n in files)
    ):
        parser.error("Use 1 to 8 distinct simple earthpack filenames")
    body = json.dumps(
        [
            dict(name=n, size=f.stat().st_size, version=sha256(f.read_bytes()).hexdigest())
            for n, f in files.items()
        ]
    ).encode()
    if args.manifest:
        args.manifest.write_bytes(body)
        return

    class SurveyServer(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path[1:]
            if not path or path == "surveys.json":
                data = body if path else args.html.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/json" if path else "text/html;charset=utf-8")
            elif path in files:
                f = files[path]
                size = f.stat().st_size
                req = re.fullmatch(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
                if not req or not 0 <= int(req[1]) <= int(req[2]) < size:
                    return self.send_error(416)
                i, j = map(int, req.groups())
                with f.open("rb") as stream:
                    stream.seek(i)
                    data = stream.read(j - i + 1)
                self.send_response(206)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {i}-{j}/{size}")
                self.send_header("Content-Type", "application/octet-stream")
            else:
                return self.send_error(404)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    ThreadingHTTPServer(("127.0.0.1", args.port), SurveyServer).serve_forever()


if __name__ == "__main__":
    main()
