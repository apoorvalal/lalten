from collections import Counter
from random import Random
from typing import Literal, get_args

from pydantic import BaseModel

from .generator import FLATS, SHARPS, Generator, player_url


Form = Literal["AABA", "AB", "ABA", "ABAB", "AABB", "ABAC", "ABACA", "ABACABA", "ABCBA", "ABCD"]
FORMS = get_args(Form)
Harmony = Literal["model", "coltrane", "bird"]


class PracticeTrack(BaseModel):
    form_id: Form
    harmony: Harmony
    centers: list[str]
    section_moods: dict[str, str]
    seed: int
    key: str | None
    mode: str | None
    genre: str | None
    mood_a: str | None
    mood_b: str | None
    temperature: float | None
    top_p: float | None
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


def arrange_section(generator: Generator, degrees: list[str], key: str, mode: str):
    _, voices, _ = generator.arrange(degrees, key, mode)
    chords, tones = [], []
    for token in degrees:
        offset, quality = token.split(":")
        chord, notes = chart_chord(key, int(offset), quality, generator.intervals[quality])
        chords.append(chord)
        tones.append(notes)
    return chords, voices, tones


def coltrane_changes(rng: Random, size: int, mode: str):
    """Yield (center offset, chord offset within that center, quality) for one loop."""
    tonic = ("m7", "m6", "m9") if mode == "minor" else ("maj7", "6", "maj9")
    pairs = size // 2
    for pair in range(pairs):
        shift = -4 * pair % 12
        last = pair == pairs - 1
        # Reverse the last third when a straight cycle would repeat the opening
        # key across the loop seam. An odd-length chart closes with ii–V–I.
        if last and shift == 0:
            shift = 8
        if last and size % 2:
            yield shift, 2, "m7b5" if mode == "minor" else "m7"
        yield shift, 7, rng.choice(("7", "7b9", "7#9", "13"))
        yield shift, 0, rng.choice(tonic)


def challenge_chart(generator: Generator, harmony: Harmony, rng: Random, size: int, key: str, mode: str):
    degrees, centers, chords, tones = [], [], [], []
    tonic = (FLATS if key in FLATS else SHARPS).index(key)
    if harmony == "coltrane":
        changes = coltrane_changes(rng, size, mode)
    else:
        qualities = tuple(generator.intervals)
        changes = ((0, rng.randrange(12), rng.choice(qualities)) for _ in range(size))
    for shift, relative, quality in changes:
        center = key if shift == 0 else FLATS[(tonic + shift) % 12]
        if harmony == "coltrane":
            centers.append(center)
        chord, notes = chart_chord(center, relative, quality, generator.intervals[quality])
        degrees.append(f"{(shift + relative) % 12}:{quality}")
        chords.append(chord)
        tones.append(notes)
    _, voices, _ = generator.arrange(degrees, key, mode)
    return chords, voices, tones, centers


def make_practice(generator: Generator, seed: int, locked_key: str | None,
                  form_id: Form | Literal["random"] = "AABA", tempo: int | None = None, *,
                  mode: str | None = None, mood: str | None = None,
                  genre: str | None = None, length: int | None = None,
                  harmony: Harmony = "model") -> PracticeTrack:
    if form_id == "random":
        form_id = Random(seed).choice(FORMS)
    rng = Random(seed)
    drawn_key = rng.choice("C Db D Eb E F F# G Ab A Bb B".split())
    key = locked_key or drawn_key
    drawn_mode = rng.choice(("major", "minor"))
    drawn_genre = rng.choice(("any", "electronic", "soul", "jazz", "alternative", "pop"))
    mood_a = rng.choice(("dreamy", "romantic", "nostalgic", "melancholic"))
    mood_b = rng.choice([m for m in ("tense", "uplifting", "jazz", "dreamy", "epic") if m != mood_a])
    drawn_bars = rng.choice((4, 8))
    mode = mode or ("major" if harmony == "coltrane" else drawn_mode)
    genre = genre or drawn_genre
    bars = length or drawn_bars
    drawn_bpm = rng.choice((56, 60, 64, 68, 72, 76, 80, 84))
    bpm = tempo if tempo is not None else drawn_bpm
    temperature = rng.choice((0.72, 0.84, 0.96, 1.08))
    top_p = rng.choice((0.85, 0.9, 0.95, 0.98))
    counts, seen = Counter(form_id), Counter()
    form = []
    for letter in form_id:
        seen[letter] += 1
        form.append(f"{letter}{seen[letter]}" if counts[letter] > 1 else letter)
    section_moods, centers = {}, []
    if harmony == "model":
        sampling = {"temperature": temperature, "top_p": top_p}
        moods = {"A": mood_a, "B": mood_b}
        sections = {}
        starts = set()
        for letter in dict.fromkeys(form_id):
            if letter not in moods:
                moods[letter] = rng.choice([m for m in ("dreamy", "romantic", "tense", "epic", "nostalgic", "uplifting")
                                            if m not in moods.values()])
            degrees = generator.sample(mode, mood or moods[letter], genre, bars, rng.getrandbits(32),
                                       avoid_first_roots=starts, **sampling)
            starts.add(degrees[0].split(":")[0])
            sections[letter] = arrange_section(generator, degrees, key, mode)
        chords, voicings, tones = [], [], []
        for letter in form_id:
            names, voices, notes = sections[letter]
            chords.extend(names)
            voicings.extend(voices)
            tones.extend(notes)
        section_moods = {letter: mood or drawn for letter, drawn in moods.items()}
    else:
        if harmony == "bird":
            key = "C"  # Reference for MIDI offsets only. Bird has no tonic.
        chords, voicings, tones, centers = challenge_chart(generator, harmony, rng, bars * len(form), key, mode)

    chart, lines = [], []
    for i, label in enumerate(form):
        start, end = i * bars, (i + 1) * bars
        chart.append("// " + label + " | " + " | ".join(chords[start:end]))
        lines.append("  " + " ".join("[" + ",".join(map(str, v)) + "]" for v in voicings[start:end]))
    title = "Bird" if harmony == "bird" else f"{key} {mode}"
    code = "\n".join([f"// RoboEno | {title} | 4/4 | seed {seed}", *chart,
                      f"setcpm({bpm} / 4)", "note(`<", *lines, ">`)",
                      '  .s("triangle").attack(.55).release(1.4)',
                      '  .lpf(sine.range(450, 1400).slow(7)).room(.2).gain(.23)'])
    modeled = harmony == "model"
    return PracticeTrack(form_id=form_id, harmony=harmony, centers=centers, section_moods=section_moods,
                         seed=seed, key=None if harmony == "bird" else key, mode=None if harmony == "bird" else mode,
                         genre=genre if modeled else None, mood_a=section_moods.get("A"), mood_b=section_moods.get("B"),
                         temperature=temperature if modeled else None, top_p=top_p if modeled else None,
                         bpm=bpm, section_bars=bars, form=form, chords=chords, voicings=voicings, tones=tones,
                         strudel=code, play_url=player_url(code))
