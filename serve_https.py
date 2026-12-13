"""腦力存摺：本機 HTTPS 伺服器（自簽憑證），給手機測試分享、相機等需要 https 的功能。
用法：python3 serve_https.py   →  https://<這台電腦的區網位址>:8767
"""
import http.server, ssl, os, functools
ROOT = os.path.dirname(os.path.abspath(__file__))
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'app'))
srv = http.server.ThreadingHTTPServer(('0.0.0.0', 8767), handler)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(os.path.join(ROOT, '.certs', 'cert.pem'), os.path.join(ROOT, '.certs', 'key.pem'))
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
print('https://0.0.0.0:8767', flush=True)
srv.serve_forever()
