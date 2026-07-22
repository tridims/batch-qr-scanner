import functools
import http.server
import os
import sys


class CrossOriginIsolatedHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    out_dir = os.path.join(os.path.dirname(__file__), "..", "out")

    handler = functools.partial(CrossOriginIsolatedHandler, directory=out_dir)
    with http.server.ThreadingHTTPServer(("", port), handler) as httpd:
        print(f"Serving {out_dir} at http://localhost:{port} (cross-origin isolated)")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
