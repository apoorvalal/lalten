from random import Random

from pydantic import BaseModel

from .generator import FLATS, SHARPS, Generator, player_url


class PracticeTrack(BaseModel):
    seed: int
    key: str
    mode: str
    genre: str
    mood_a: str
    mood_b: str
    temperature: float
    top_p: float
    bpm: int
    section_bars: int
    form: list[str]
    chords: list[str]
    voicings: list[list[int]]
    tones: list[list[str]]
    strudel: str
    play_url: str


def spell_tones(chord: str, quality: str, intervals: list[int]) -> list[str]:
    letters = "CDEFGAB"
    natural = [0, 2, 4, 5, 7, 9, 11]
    letter = letters.index(chord[0])
    accidental = {"#": 1, "b": -1}.get(chord[1:2], 0)
    root = natural[letter] + accidental
    # A diminished seventh and a major sixth sound alike but use different letters.
    steps = {0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4,
             9: 6 if quality == "dim7" else 5, 10: 6, 11: 6, 12: 0,
             13: 1, 14: 1, 15: 1, 17: 3, 21: 5}
    tones = []
    for interval in intervals:
        idx = (letter + steps[interval]) % 7
        delta = (root + interval - natural[idx] + 6) % 12 - 6
        name = letters[idx] + ("♭" * -delta if delta < 0 else "♯" * delta)
        if name not in tones:
            tones.append(name)
    return tones


def chart_chord(key: str, offset: int, quality: str, intervals: list[int]) -> tuple[str, list[str]]:
    # Borrowed roots read as bIII, bVI, and bVII. A raised diminished root
    # conventionally leads up to the next scale degree (e.g. F#dim to G).
    degrees = (0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6)
    letters = "CDEFGAB"
    naturals = (0, 2, 4, 5, 7, 9, 11)
    tonic_letter = letters.index(key[0])
    tonic = naturals[tonic_letter] + key.count("#") - key.count("b")
    pitch = (tonic + offset) % 12
    degree = degrees[offset]
    if quality in ("dim", "dim7") and offset in (1, 3, 6, 8, 10):
        degree -= 1
    letter = (tonic_letter + degree) % 7
    alteration = (pitch - naturals[letter] + 6) % 12 - 6
    roots = []
    if abs(alteration) <= 1:
        roots.append(letters[letter] + {-1: "b", 0: "", 1: "#"}[alteration])
    roots.extend((FLATS[pitch], SHARPS[pitch]))
    # Retain the preferred scale-degree spelling unless it needs double
    # accidentals and an enharmonic spelling makes the chart easier to read.
    candidates = [(root, spell_tones(root, quality, intervals)) for root in dict.fromkeys(roots)]
    root, tones = candidates[0] if offset == 0 else min(
        candidates, key=lambda choice: sum(len(note) > 2 for note in choice[1])
    )
    return root + ("" if quality == "maj" else quality), tones


def make_practice(generator: Generator, seed: int, locked_key: str | None) -> PracticeTrack:
    rng = Random(seed)
    drawn_key = rng.choice("C Db D Eb E F F# G Ab A Bb B".split())
    key = locked_key or drawn_key
    mode = rng.choice(("major", "minor"))
    genre = rng.choice(("any", "electronic", "soul", "jazz", "alternative", "pop"))
    mood_a = rng.choice(("dreamy", "romantic", "nostalgic", "melancholic"))
    mood_b = rng.choice([m for m in ("tense", "uplifting", "jazz", "dreamy", "epic") if m != mood_a])
    bars = rng.choice((4, 8))
    bpm = rng.choice((56, 60, 64, 68, 72, 76, 80, 84))
    temperature = rng.choice((0.72, 0.84, 0.96, 1.08))
    top_p = rng.choice((0.85, 0.9, 0.95, 0.98))
    sampling = {"temperature": temperature, "top_p": top_p}
    a = generator.sample(mode, mood_a, genre, bars, rng.getrandbits(32), **sampling)
    b = generator.sample(mode, mood_b, genre, bars, rng.getrandbits(32),
                         avoid_first_root=a[0].split(":")[0], **sampling)

    sections = []
    for degrees in (a, b):
        _, voices, _ = generator.arrange(degrees, key, mode)
        chords, tones = [], []
        for token in degrees:
            offset, quality = token.split(":")
            chord, notes = chart_chord(key, int(offset), quality, generator.intervals[quality])
            chords.append(chord)
            tones.append(notes)
        sections.append((chords, voices, tones))
    form = ["A1", "A2", "B", "A3"]
    chords, voicings, tones, chart, lines = [], [], [], [], []
    for label in form:
        names, voices, notes = sections[1 if label == "B" else 0]
        chords.extend(names)
        voicings.extend(voices)
        tones.extend(notes)
        chart.append("// " + label + " | " + " | ".join(names))
        lines.append("  " + " ".join("[" + ",".join(map(str, v)) + "]" for v in voices))
    code = "\n".join([f"// RoboEno | {key} {mode} | 4/4 | seed {seed}", *chart,
                      f"setcpm({bpm} / 4)", "note(`<", *lines, ">`)",
                      '  .s("triangle").attack(.55).release(1.4)',
                      '  .lpf(sine.range(450, 1400).slow(7)).room(.75).gain(.23)'])
    return PracticeTrack(seed=seed, key=key, mode=mode, genre=genre, mood_a=mood_a, mood_b=mood_b,
                         temperature=temperature, top_p=top_p, bpm=bpm, section_bars=bars, form=form,
                         chords=chords, voicings=voicings, tones=tones, strudel=code, play_url=player_url(code))
