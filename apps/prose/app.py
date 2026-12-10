"""Synchronous gunicorn workers, accessible only via the local nginx proxy."""
import json
from model import score, InputError

def application(env, start):
    def reply(status, data):
        body=json.dumps(data,allow_nan=False).encode()
        start(status,[('Content-Type','application/json'),('Cache-Control','no-store'),
                      ('Content-Length',str(len(body)))])
        return [body]
    if env.get('PATH_INFO')!='/score':
        return reply('404 Not Found',{'error':'Unknown endpoint.'})
    if env.get('REQUEST_METHOD')!='POST':
        return reply('405 Method Not Allowed',{'error':'Use POST.'})
    if env.get('CONTENT_TYPE','').split(';')[0].strip()!='application/json':
        return reply('415 Unsupported Media Type',{'error':'Expected JSON.'})
    try:
        size=int(env.get('CONTENT_LENGTH') or '0')
        if not 0<size<=131072: raise InputError('Send a nonempty request up to 128 KiB.')
        data=json.loads(env['wsgi.input'].read(size))
        if not isinstance(data,dict) or not isinstance(data.get('text'),str):
            raise InputError('Supply a text string.')
        text=data['text']
        if len(text.encode('utf-8'))>65536:
            raise InputError('Choose a passage of at most 64 KiB.')
        return reply('200 OK', score(text, data.get('model','recht')))
    except InputError as e:
        return reply('422 Unprocessable Entity',{'error':str(e)})
    except (ValueError, UnicodeError, RecursionError):
        return reply('400 Bad Request',{'error':'Invalid text or JSON.'})
    except Exception:
        return reply('503 Service Unavailable',{'error':'Scoring is temporarily unavailable.'})
