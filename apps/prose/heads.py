"""Only numeric arrays and a fixed hash function are needed at inference."""
from pathlib import Path
import ctypes as ct
import re
import numpy as np
from scipy.special import expit

ROOT = Path(__file__).resolve().parent
with np.load(ROOT/"weights/heads.npz", allow_pickle=False) as data:
    H = dict(data)
_hash = ct.CDLL(str(ROOT/"buckets.so")).buckets
_hash.argtypes = [ct.c_char_p, ct.c_size_t, np.ctypeslib.ndpointer(dtype=np.uint32, ndim=1, flags="C_CONTIGUOUS")]
_hash.restype = None

def route(text):
    s = re.sub(r'\[(?:MASK|masked)\]', 'number', text, flags=re.I)
    s = ' '.join(re.sub(r'\s+([.,?!;:])', r'\1', s).split())
    words = re.findall(r'(?u)\b\w\w+\b', re.sub(r'[\d_]+', ' ', s).lower())
    if not words:
        return 0, 0., 0.
    terms = words + [a+' '+b for a,b in zip(words,words[1:])]
    raw = ('\0'.join(terms)+'\0').encode()
    idx = np.empty(len(terms),dtype=np.uint32)
    _hash(raw,len(raw),idx)
    idx,counts = np.unique(idx,return_counts=True)
    v = counts/np.linalg.norm(counts)
    p = expit(v@H['router'][idx]+H['bias'])
    k = int(p.argmax())
    q = float(p[k]/p.sum())
    a = min(1.,max(0.,(q-.5)/.35))
    if a and v@H['centers'][k,idx] < H['floors'][k]:
        a = 0.
    return k,q,a

def regressions(text, features, trace=None):
    x = np.r_[1.,features]
    k,q,a = route(text)
    pooled_logit = float(x@H['pooled'])
    common = float(x@H['shared'])
    deviation = float(x@H['dev'][k])
    pooled = float(expit(pooled_logit))
    expert = float(expit(common + a*deviation))
    if trace is not None:
        trace.update(pooled_logit=pooled_logit, common=common, deviation=deviation)
    return pooled,expert,dict(genre=str(H['names'][k]) if q else None,confidence=q,weight=a)
