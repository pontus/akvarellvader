# Serves preview/ (render.html) and saves the PNGs it PUTs.
# Usage: python3 tools/render_server.py <raw-png-dir> <preview-dir>, then open http://localhost:8765/render.html
import http.server, sys, functools, re
OUT, ROOT = sys.argv[1], sys.argv[2]
class H(http.server.SimpleHTTPRequestHandler):
    def do_PUT(self):
        name = self.path.lstrip('/')
        if not re.fullmatch(r'[a-z0-9_]+\.png', name):
            self.send_response(400); self.end_headers(); return
        n = int(self.headers['Content-Length'])
        open(OUT + '/' + name, 'wb').write(self.rfile.read(n))
        self.send_response(200); self.end_headers(); self.wfile.write(b'ok')
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(H, directory=ROOT)).serve_forever()
