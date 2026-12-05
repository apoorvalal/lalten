from collections.abc import Collection
import base64
import json
from pathlib import Path
from urllib.parse import quote

import numpy as np
import onnxruntime as ort


ASSETS = Path(__file__).with_name("assets")
SHARPS = "C C# D D# E F F# G G# A A# B".split()
FLATS = "C Db D Eb E F Gb G Ab A Bb B".split()


class Generator:
    def __init__(self) -> None:
        self.tokens = json.loads((ASSETS / "vocab.json").read_text())["tokens"]
        self.ids = {token: i for i, token in enumerate(self.tokens)}
        self.intervals = json.loads((ASSETS / "intervals.json").read_text())
        self.chord_ids = np.array([
            i for i, token in enumerate(self.tokens) if token.split(":")[0].isdigit()
        ])
        self.roots = {i: self.tokens[i].split(":")[0] for i in self.chord_ids}
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        self.model = ort.InferenceSession(
            str(ASSETS / "model_quantized.onnx"), options, providers=["CPUExecutionProvider"]
        )

    def sample(self, mode: str, mood: str, genre: str, length: int, seed: int, *,
               temperature: float = 0.9, top_p: float = 0.95,
               avoid_first_root: str | None = None, avoid_first_roots: Collection[str] = ()) -> list[str]:
        excluded_roots = set(avoid_first_roots)
        if avoid_first_root is not None:
            excluded_roots.add(avoid_first_root)
        controls = ["<bos>", f"mode:{mode}", f"genre:{genre}", f"mood:{mood}", f"len:{length}"]
        ids = [self.ids[token] for token in controls]
        rng = np.random.default_rng(seed)
        for _ in range(length):
            inputs = np.array([ids], dtype=np.int64)
            logits = self.model.run(["logits"], {"input_ids": inputs})[0][0, -1]
            history = ids[len(controls):]
            blocked = {ids[-1]}
            if not history and excluded_roots:
                blocked.update(i for i, root in self.roots.items() if root in excluded_roots)
            # Mask the chord that would immediately repeat a complete block, e.g. ABAB.
            for width in range(2, (len(history) + 1) // 2 + 1):
                tail = history[-(2 * width - 1):]
                if tail[:width - 1] == tail[width:]:
                    blocked.add(tail[width - 1])
            if len(history) == length - 1:
                roots = {self.roots[i] for i in history}
                if len(roots) == 1:
                    blocked.update(i for i, root in self.roots.items() if root in roots)
            allowed = np.array([i for i in self.chord_ids if i not in blocked])
            scores = logits[allowed].astype(np.float64)
            weights = np.exp((scores - scores.max()) / temperature)
            # Keep the smallest set of chords carrying the requested probability mass.
            order = np.argsort(-weights)
            cumulative = np.cumsum(weights[order])
            count = np.searchsorted(cumulative, top_p * cumulative[-1]) + 1
            candidates = order[:count]
            mass = weights[candidates]
            ids.append(int(rng.choice(allowed[candidates], p=mass / mass.sum())))
        return [self.tokens[i] for i in ids[len(controls):]]

    def arrange(self, degrees: list[str], key: str, mode: str, *, bpm: int = 30) -> tuple[list[str], list[list[int]], str]:
        use_flats = "b" in key or key == "F" or (mode == "minor" and key in {"C", "D", "G"})
        names = FLATS if use_flats else SHARPS
        tonic = names.index(key)
        chords = []
        voicings = []
        previous = [66]
        for degree in degrees:
            offset, quality = degree.split(":")
            root = (tonic + int(offset)) % 12
            chords.append(names[root] + ("" if quality == "maj" else quality))
            bass = 43 + (root - 43) % 12
            upper = []
            for interval in self.intervals[quality][1:]:
                pitch = (root + interval) % 12
                candidates = range(60 + pitch, 85, 12)
                # Keep shared notes in place and move other voices by the shortest distance.
                nearest = min(candidates, key=lambda n: min(abs(n - old) for old in previous))
                upper.append(nearest)
            previous = sorted(upper)
            voicings.append([bass, *previous])
        pattern = " ".join("[" + ",".join(map(str, notes)) + "]" for notes in voicings)
        code = (
            f'setcpm({bpm} / 4)\nnote("<{pattern}>")\n'
            '  .s("triangle").attack(1).release(3)\n'
            '  .lpf(sine.range(450, 1400).slow(7)).room(.2).gain(.23)'
        )
        return chords, voicings, code


def player_url(code: str) -> str:
    encoded = base64.b64encode(code.encode()).decode("ascii")
    return "https://strudel.cc/#" + quote(encoded, safe="")
