"""Restore the large public assets. Run from the app directory, outside the server."""
from pathlib import Path
from tempfile import TemporaryDirectory
import shutil
import sqlite3
import urllib.request

from predict import VERSION_SPECS, _sha256

BASE = 'https://huggingface.co/answerdotai/ModernBERT-base/resolve/8949b909ec900327062f0ebf497f51aef5e6f0c8/'
V2 = VERSION_SPECS['v2']
WEIGHTS = Path('weights')
HASHES = {name: digest for digest, name in (line.split() for line in Path('weights.sha256').read_text().splitlines())}

def verify(path, digest):
    if _sha256(path) != digest:
        raise ValueError(f'Checksum mismatch for {path}')

def fetch(name, url, digest):
    path = WEIGHTS / name
    if not path.exists():
        with TemporaryDirectory(dir=WEIGHTS) as tmp:
            data = Path(tmp)/name
            print('Fetching', name, flush=True)
            with urllib.request.urlopen(url, timeout=120) as response, data.open('wb') as out:
                shutil.copyfileobj(response, out)
            verify(data, digest)
            data.replace(path)
    verify(path, digest)
    return path

def export_vocabulary():
    import joblib
    # joblib can execute code. Only load the SHA-256 pinned upstream artifact.
    checkpoint = fetch(*V2['bow']['weights'])
    bow = joblib.load(checkpoint)
    with TemporaryDirectory(dir=WEIGHTS) as tmp:
        path = Path(tmp)/'terms.sqlite'
        db = sqlite3.connect(path)
        try:
            db.executescript('PRAGMA journal_mode=off; PRAGMA synchronous=OFF; CREATE TABLE terms(term TEXT PRIMARY KEY, idf REAL, slope REAL) WITHOUT ROWID;')
            offset = 0
            for name, vectorizer in bow['features'].transformer_list:
                idf = vectorizer.idf_
                slopes = bow['clf'].coef_[0,offset:offset+len(idf)]
                db.executemany('INSERT INTO terms VALUES (?,?,?)',
                    ((name[0]+term, float(idf[i]), float(slopes[i]))
                     for term,i in sorted(vectorizer.vocabulary_.items())))
                offset += len(idf)
            if offset != 2187104 or offset != bow['clf'].coef_.size:
                raise ValueError('Unexpected vocabulary')
            db.commit()
        finally:
            db.close()
        verify(path, HASHES['weights/terms.sqlite'])
        path.replace(WEIGHTS/'terms.sqlite')

if __name__ == '__main__':
    for name,url in [('base.safetensors',BASE+'model.safetensors'),
                     ('tokenizer.json',BASE+'tokenizer.json'),
                     ('tuned.safetensors',V2['neural']['weights'][1])]:
        fetch(name, url, HASHES['weights/'+name])
    if not (WEIGHTS/'terms.sqlite').exists():
        export_vocabulary()
    for name,digest in HASHES.items():
        verify(Path(name),digest)
    print('All inference assets verified.')
