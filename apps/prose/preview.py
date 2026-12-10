"""Serve the two app endpoints on loopback for local development."""
from pathlib import Path
from wsgiref.simple_server import make_server
from app import application

def preview(env, start):
    if env['PATH_INFO']=='/prose/':
        start('200 OK', [('Content-Type','text/html; charset=utf-8')])
        return [Path(__file__).with_name('index.html').read_bytes()]
    if env['PATH_INFO']=='/prose/score':
        return application(dict(env,PATH_INFO='/score'),start)
    start('404 Not Found', [('Content-Type','text/plain')])
    return [b'Not found']

if __name__=='__main__':
    with make_server('127.0.0.1',18796,preview) as server:
        print('http://127.0.0.1:18796/prose/',flush=True)
        server.serve_forever()
