"""Exercise the WSGI route, known scores, and the walkthrough's arithmetic."""
from io import BytesIO
import json
import math
from pathlib import Path
import re
import unittest
from app import application

EXAMPLE = re.search(r"example\.onclick=.*?text\.value='([^']+)'", Path('page.html').read_text())[1]

def post(status=200, **data):
    body = json.dumps(data).encode()
    env = dict(PATH_INFO='/score', REQUEST_METHOD='POST', CONTENT_TYPE='application/json',
               CONTENT_LENGTH=str(len(body)), **{'wsgi.input': BytesIO(body)})
    received = []
    out = b''.join(application(env, lambda code, headers: received.append(int(code[:3]))))
    if received != [status]:
        raise AssertionError((received, out))
    return json.loads(out)

class Scoring(unittest.TestCase):
    def test_models(self):
        for model, expected in [('recht',.00130136), ('pooled',.80390034), ('experts',.88299438)]:
            r = post(text=EXAMPLE, model=model)
            self.assertEqual(r['model'], model)
            self.assertAlmostEqual(r['probability'], expected, delta=.00005)
            self.assertEqual(r['classification'],'Human prose')
            self.assertEqual((r['words'], r['tokens'], r['windows']), (51,58,1))
            t = r['trace']
            if model=='recht':
                self.assertNotIn('word_logit',t)
                s = t['neural_logit']
            elif model=='pooled':
                s = t['pooled_logit']
            else:
                self.assertEqual(r['genre'],'qa')
                self.assertAlmostEqual(r['weight'],.059431877,places=6)
                s = t['common'] + r['weight']*t['deviation']
            self.assertAlmostEqual(1/(1+math.exp(-s)),r['probability'],places=12)
            self.assertNotIn(EXAMPLE,json.dumps(r))

    def test_validation(self):
        for text in [' ', 'a '*8200, 'a'*65537]:
            post(422,text=text)
        post(422,text=EXAMPLE,model='unknown')
        post(422,text=3)

if __name__=='__main__':
    unittest.main()
