"""Shared, memory-bounded CPU inference for the three prose detectors."""
from collections import Counter
from functools import lru_cache
import sqlite3, re, mmap
from heads import H, regressions
from pathlib import Path
import json
import math
import struct

import numpy as np
from scipy.special import ndtr, expit
from tokenizers import Tokenizer

from predict import VERSION_SPECS, _sha256, make_windows, normalize_text, resolve_threshold

HERE = Path(__file__).resolve().parent
ROOT = HERE / "weights"
release = VERSION_SPECS["v2"]["neural"]
meta_path = HERE / release["meta"][0]
weight_path = ROOT / "tuned.safetensors"
for path, expected in [(meta_path, release["meta"][2]), (weight_path, release["weights"][2])]:
    if _sha256(path) != expected:
        raise RuntimeError(f"Invalid v2 neural release file: {path.name}")

meta = json.loads(meta_path.read_text())
CUTOFF = resolve_threshold(meta, "fpr_0.001", None)
tok = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
tok.no_padding()
tok.no_truncation()
short = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
short.no_padding()
short.enable_truncation(max_length=meta["max_length"])

class Checkpoint:
    def __init__(self,filename,prefix):
        self.path=ROOT/filename
        with self.path.open('rb') as f:
            n,=struct.unpack('<Q',f.read(8))
            self.offset=n+8
            self.data=json.loads(f.read(n))
            self.mapping=mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)
        self.prefix=prefix
    def weight(self,key):
        if not key.startswith('head.'): key=self.prefix+key
        info=self.data[key]
        return np.ndarray(buffer=self.mapping,dtype={'F32':'<f4','F16':'<f2'}[info['dtype']],
                         offset=self.offset+info['data_offsets'][0],shape=tuple(info['shape']))

tuned = Checkpoint(weight_path.name, 'encoder.')

base = Checkpoint('base.safetensors','model.')
db=sqlite3.connect(f'file:{ROOT}/terms.sqlite?immutable=1',uri=True)
db.execute('PRAGMA cache_size=-4096')

def word_logit(text):
    words=re.findall(r'(?u)\b\w+\b',text.lower())
    word=Counter(words)
    word.update(a+' '+b for a,b in zip(words,words[1:]))
    char=Counter()
    for t in text.split():
        padded=' '+t+' '
        for size in range(3,min(5,len(padded))+1):
            char.update(padded[j:j+size] for j in range(len(padded)-size+1))
    value=float(H['lex'])
    for prefix,terms in [('w',word),('c',char)]:
        dot=norm=0.
        keys = [prefix+t for t in terms]
        for i in range(0,len(keys),400):
            chunk=keys[i:i+400]
            query="SELECT term,idf,slope FROM terms WHERE term IN ("+",".join("?"*len(chunk))+")"
            for key,idf,slope in db.execute(query,chunk):
                v=(1+math.log(terms[key[1:]]))*idf
                dot+=v*slope
                norm+=v*v
        if norm: value+=dot/math.sqrt(norm)
    return value

def norm(x,w):
    y=x-x.mean(1,keepdims=True)
    y/=np.sqrt(np.einsum('ij,ij->i',y,y)[:,None]/768+1e-5)
    y*=w
    return y

@lru_cache(maxsize=2)
def rotations(local):
    freq=1/np.power(10000. if local else 160000., np.arange(32,dtype='f')/32)
    phi=np.arange(8192,dtype='f')[:,None,None]*freq
    return np.cos(phi),np.sin(phi)

def attention(x,w,local):
    # Each head has 64 channels. RoPE rotates corresponding coordinates in the two halves.
    n=len(x)
    qkv=(x@w.T).reshape(n,3,12,64)
    cos,sin=rotations(local)
    for i in [0,1]:
        for start in range(0,n,256):
            rows=slice(start,min(n,start+256))
            a,b=qkv[rows,i,:,:32],qkv[rows,i,:,32:]
            c,s=cos[rows],sin[rows]
            a[:],b[:]=a*c-b*s,a*s+b*c
    q,k,v=qkv.transpose(1,2,0,3)
    out=np.empty((n,12,64),dtype='f')
    # Bound temporary attention storage within a window.
    block=128 if local else min(256,max(32,262144//n))
    for i in range(0,n,block):
        j=min(i+block,n)
        lo,hi=(max(0,i-64),min(n,j+64)) if local else (0,n)
        a=q[:,i:j]@k[:,lo:hi].transpose(0,2,1)
        a*=.125
        if local:
            outside=np.abs(np.arange(i,j)[:,None]-np.arange(lo,hi))>64
            a[:,outside]=-np.inf
        a-=a.max(-1,keepdims=True)
        np.exp(a,out=a)
        a/=a.sum(-1,keepdims=True)
        out[i:j]=(a@v[:,lo:hi]).transpose(1,0,2)
        del a
    return out.reshape(n,768)

def encode(net,ids):
    def get(key):
        return np.asarray(net.weight(key+'.weight'),dtype='f')
    x=net.weight('embeddings.tok_embeddings.weight')[ids].astype('f',copy=False)
    x=norm(x,get('embeddings.norm'))
    for layer in range(22):
        def w(name): return get(f'layers.{layer}.'+name)
        y=attention(norm(x,w('attn_norm')) if layer else x,w('attn.Wqkv'),layer%3!=0)
        x+=y@w('attn.Wo').T
        del y
        wi,wo,scale=w('mlp.Wi'),w('mlp.Wo'),w('mlp_norm')
        for i in range(0,len(x),256):
            part=x[i:i+256]
            h=norm(part,scale)@wi.T
            a,b=np.split(h,2,axis=1)
            part+=((a*ndtr(a))*b)@wo.T
        del wi,wo
    pooled=norm(x,get('final_norm')).mean(0)
    if net is base: return pooled/np.linalg.norm(pooled)
    return float((get('head')@pooled)[0]+net.weight('head.bias')[0])


def normalize_v1(t):
    t=t.replace('\r\n','\n').replace('\r','\n')
    t=re.sub(r'\[([^\]]+)\]\(_URL_\d+_\)',r'\1',t)
    t=re.sub(r'_URL_\d+_','',t).replace('``','"').replace("''",'"')
    t=t.translate(str.maketrans('‘’“”',"""''"""+'""'))
    return re.sub(r'\n{3,}','\n\n',t).strip()

class InputError(ValueError): pass

def windows(document):
    return [normalize_text(w,mask_digits=meta['mask_digits']) for _,_,w in make_windows(document)]

def k2(values):
    vals=sorted(values, reverse=True)
    return vals[min(1,len(vals)-1)]

def scaled(value):
    return max(-16.11809555096,min(16.11809555096,value))/10.

def result(prob,cutoff,**info):
    if not math.isfinite(prob):
        raise ArithmeticError('Nonfinite detector score')
    return dict(probability=float(prob), cutoff=float(cutoff),
                classification='AI prose' if prob>=cutoff else 'Human prose', **info)

def score(text, model='recht'):
    if model not in ('recht','pooled','experts'):
        raise InputError('Select Recht, pooled logit or genre experts.')
    raw = normalize_text(text)
    passage = raw if model=='recht' else normalize_v1(text)
    if not passage or not raw:
        raise InputError('Enter some prose to score.')
    ids = tok.encode(passage).ids
    if len(ids)>8192:
        raise InputError('This passage exceeds 8,192 tokens. Select a shorter excerpt.')
    doc = raw if model=='recht' else normalize_text(passage)
    if not doc:
        raise InputError('Enter some prose to score.')
    segments = windows(doc)
    stats = dict(words=len(doc.split()), tokens=len(ids), windows=len(segments))
    # Only memoize duplicate windows within the current request.
    logits = {w:encode(tuned,short.encode(w).ids) for w in dict.fromkeys(segments)}
    neural = k2(logits[w] for w in segments)
    # Retain scalars for the walkthrough, never the input or token vectors.
    trace = dict(neural_logit=neural)
    stats['trace'] = trace
    recht = result(expit(neural),CUTOFF)
    if model=='recht':
        return dict(**recht,**stats,model=model)
    lexical = {w:word_logit(w) for w in logits}
    bag = k2(lexical[w] for w in segments)
    z = encode(base,ids)
    trace.update(word_logit=bag, B=scaled(bag), N=scaled(neural))
    p,e,gate = regressions(text,np.r_[trace['B'],trace['N'],z],trace)
    scores = dict(pooled=result(p,H['cutoff'][0]),experts=result(e,H['cutoff'][1],**gate))
    if doc==raw:
        raw_tokens = len(ids) if raw==passage else len(tok.encode(raw).ids)
        if raw_tokens<=8192:
            trace['recht_tokens'] = raw_tokens
            scores['recht'] = recht
    return dict(**scores[model],**stats,model=model,scores=scores)
