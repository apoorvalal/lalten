# RoboEno on Lalten

RoboEno writes backing tracks for improvisation. Pick a key, set a tempo and play over a repeating form. The Hetzner server supplies the chord symbols and MIDI pitches. Your browser turns those pitches into a sustained pad, two arpeggios, or a blend of the three. The same chart can also open as editable Strudel code. [Backing tracks](https://lalten.org/generativemusic/) · [Harmony lab](https://lalten.org/generativemusic/#learn) · [How it runs](https://lalten.org/generativemusic/#how-it-runs)

## Follow one track from request to downbeat

Open the C-major AABA example below. The practice request fixes the key at C and the seed at 37. That seed draws eight-bar sections. ChordCraft generates eight chords for A and eight for B. The arranger plays A twice, B once, then the original A again. Sixteen model predictions fill a 32-bar chart. [Play the example at 48 BPM](https://lalten.org/generativemusic/?practice=37&key=C&bpm=48&texture=arps&reich=0.75&mix=40&reverb=35&voicing=open#player) · [Inspect the JSON](https://lalten.org/generativemusic/practice?key=C&seed=37)

1. Nginx receives the HTTPS request under `/generativemusic/` and forwards it to Uvicorn on the loopback interface. FastAPI loads the model once at startup and reuses that session.
2. The model sees tokens for mode, genre, mood and length, then the chords already generated in this section. It predicts a root in semitones above the tonic and a chord quality. The opening predictions here are `0:maj7` and `5:maj`. In C they become **Cmaj7 → F**. Ask for G with the same seed and they become **Gmaj7 → C**.
3. The arranger assigns a bass note to each root, then chooses upper notes close to pitches in the previous voicing. The response contains the whole chart, including section labels, chord tones and MIDI voicings. The browser has everything it needs to play through the next change.
4. **Count in & play** gives four clicks, then one chord per four-beat bar. The display follows the audio clock and shows the current chord, its tones and the upcoming change. **Link to this track** saves the inputs and mix in the URL. A saved track can be replayed with the same generator version.

## How the harmony is chosen

| Harmony menu | What generates the chart | What to listen for |
| --- | --- | --- |
| ChordCraft | The published 14.3-million-parameter decoder predicts a sequence of key-relative chords for each distinct section. A returning letter recalls its original phrase. | Carry one idea through two A sections. The suggested line beneath the chart connects a chord tone in A to a nearby note at the first B. |
| Coltrane | The arranger writes dominant–tonic pairs in centers a major third apart. The seed chooses chord colors. The last center can reverse direction to keep the loop turning. An odd-length chart closes with three bars of ii–V–I, or iiø–V–i in minor. | In the six-bar C study the centers are C, A♭ and E. Follow F → E, D♭ → C, then A → G♯. Each line resolves the seventh of a dominant to the third of the next tonic. [Play the study](https://lalten.org/generativemusic/?practice=37&key=C&harmony=coltrane&form=ABA&length=2&bpm=72#player) |
| Bird | Every bar draws a root and a quality independently from 12 roots and 25 qualities. The chart has no home key. | Read one bar ahead for common tones. Section letters mark your place while the harmony keeps changing. [Play a six-bar draw](https://lalten.org/generativemusic/?practice=37&harmony=bird&form=ABA&length=2&bpm=60#player) |

**Random track** picks a new seed. You can fix the harmony, form, key, mode, mood, genre, tempo and bars per section. **Keep selected key** holds the tonic across draws. In ChordCraft, **Vary by section** draws contrasting moods. Choosing a named mood applies it throughout. Length ranges from 2 to 16 bars per section, with 4 or 8 as the automatic choice. The ten forms are AB, ABA, AABA, ABAB, AABB, ABAC, ABACA, ABACABA, ABCBA and ABCD.

ChordCraft learned from Chordonomicon chord charts. Its vocabulary covers 300 root–quality combinations. The publisher derived mood labels from progression patterns and harmonic and genre rules. Inference uses the INT8 ONNX export on CPU. At each step the sampler masks immediate repetitions and repeated blocks, rescales the probabilities with temperature, and draws from the smallest group of candidates that reaches the top-p threshold. Practice tracks also give distinct sections different opening roots. Sampling parameters and the seed appear under **Arrangement & Strudel code**. [Model card](source/src/chordo_ft/assets/MODEL_CARD.md) · [Credits and licenses](source/src/chordo_ft/assets/NOTICE.md)

The Harmony lab lets a musician test what a setting does. The phrase generator holds the seed steady while you change a control. Transpose the phrase and the Roman numerals stay put. In the seven parallel-mode studies, C stays home and you hear the scale and its characteristic chords. The comparison grid feeds the same seed to major and minor inputs under different moods. A reported scale fit means that every sounding pitch belongs to that collection. A short phrase can fit several collections. [Phrase generator](https://lalten.org/generativemusic/#phrase-lab) · [Seven modes on C](https://lalten.org/generativemusic/#harmony) · [Model comparisons](https://lalten.org/generativemusic/#compare)

## Three ways to hear the score

**Live practice.** Web Audio schedules the pad on each downbeat. Close and open voicings and octave doublings alter the MIDI notes before synthesis. Each arp reads an eight-note pattern per bar. The left plays straight eighth notes, and the Reich knob runs the right one up to 2% faster. At +0.75% it gains 0.96 of an eighth note in 16 bars. The clocks carry across chart repeats. The mix starts at 60% pad and 40% arps when you turn on a new blend. Reverb, mix, tempo (20–180 BPM) and metronome can change as you play. Once the chart has loaded, live playback runs offline.

**Screen-off loop.** Tap the button and wait for playback before locking the phone. An `OfflineAudioContext` renders the selected voicings, pad, arps, stereo placement, reverb and optional click into a local stereo 16-bit WAV at 22,050 Hz. Rendering in chunks bounds the size of each working audio buffer. Overlapping the chunks preserves note releases and reverb tails. With drift enabled, a short chart plays enough passes to reach at least a minute before the recording repeats and the arps realign. The loop starts on bar one. Edits prepare a replacement recording.

The native HTML audio element owns the recording and its loop. Media Session provides a title, artwork and play/pause controls on supported lock screens. This is the same playback approach as Lalten Radio, with a local recording as the source. The phone can keep playing while the browser suspends the page’s JavaScript. If autoplay requires another gesture, tap Play on the native audio controls. Closing the loop releases its object URL. [Radio implementation](../../radio/main.py)

**Strudel.** The studio builds the pattern text from the current notes, tempo, room level, balance and drift. At 48 BPM, `setcpm(48 / 4)` gives one four-beat bar per cycle. With +0.75% drift, the right arp gets `.fast(1.0075)`. **Copy code** copies that text. **Open in Strudel** encodes it in the URL fragment and opens the Strudel editor. Strudel compiles and plays it in that tab. The count-in, metronome and moving chart belong to RoboEno. Ordinary playback makes no request to a Strudel compiler. [Strudel REPL](https://strudel.cc/technical-manual/repl/)

## Code map

Paths below are relative to this directory. The browser loads plain scripts in the order listed in `index.html`.

| File | Responsibility |
| --- | --- |
| [api.py](source/src/chordo_ft/api.py) | FastAPI routes and input validation, startup model session, HTML and static assets |
| [generator.py](source/src/chordo_ft/generator.py) | ONNX inference, constrained sampling, transposition, voice leading and the basic Strudel export |
| [practice.py](source/src/chordo_ft/practice.py) | Section assembly, seeded drills, chord spelling and chord-tone cues |
| [index.html](source/src/chordo_ft/web/index.html), [style.css](source/src/chordo_ft/web/style.css), [tabs.js](source/src/chordo_ft/web/tabs.js) | Studio, Harmony lab, guide, responsive layout, keyboard navigation and deep links |
| [music.js](source/src/chordo_ft/web/music.js), [practice.js](source/src/chordo_ft/web/practice.js) | Fetching a score, transport and lesson auditions, practice chart, cues and replay links |
| [sound.js](source/src/chordo_ft/web/sound.js), [background.js](source/src/chordo_ft/web/background.js) | Live scheduling, shared synthesis and mix, Strudel arrangement, offline render and native mobile player |
| [study.js](source/src/chordo_ft/web/study.js) | Modal examples, phrase lesson, matched draws and scale-fit analysis |
| [fetch-model.sh](source/scripts/fetch-model.sh), [build-release.sh](source/scripts/build-release.sh), [uv.lock](source/uv.lock) | Pinned model download, dependency versions, wheel and executable archive |
| [chordo-ft.service](chordo-ft.service), [nginx-location.conf](nginx-location.conf) | Production process, resource limits and public URL prefix |

When changing a JS or CSS asset, update its `?v=` in `index.html` to the first eight hexadecimal characters of the file’s SHA-256. This lets an existing browser session fetch the new player on reload.

## API and replay links

All routes below are GET requests relative to `https://lalten.org/generativemusic/`. The service keeps no per-track database. Omitting the seed draws a new unsigned 32-bit seed and returns it with the score. [Interactive API documentation](https://lalten.org/generativemusic/docs)

| Route | Use |
| --- | --- |
| `health` | Returns readiness, model identifier and CPU device after startup. |
| `generate` | One phrase. Accepts key, major/minor mode, mood, genre, length (2–16 chords), seed and BPM. Returns chord names, MIDI voicings, Strudel text and an editor URL. |
| `play` | Accepts the same phrase inputs and sends a 303 redirect to the Strudel editor. |
| `practice` | A complete chart. Accepts `harmony=model\|coltrane\|bird`, form (including `random`), bars per section via `length`, model controls, seed and BPM. Returns the ordered sections, one chord and voicing per bar, chord tones, and key centers for Coltrane. The API defaults to AABA. The studio opens with a random form. |

On the **player** URL, `?practice=37&key=C` recalls a backing track and `?seed=42` recalls a single phrase. A replay link also carries the chosen tempo and optional voicing, octaves, reverb, arp texture, drift, balance and metronome. On the **JSON** route the seed parameter is always `seed`. [Seed 37 backing chart](https://lalten.org/generativemusic/practice?seed=37&key=C) · [Seed 42 phrase](https://lalten.org/generativemusic/generate?seed=42)

## Restore the model and build from a fresh checkout

From the Lalten repository root on x86-64 Linux, use `uv`, Bash, curl and GNU sha256sum. Target CPython 3.12 for the production archive.

```sh
cd apps/chordo-ft/source
bash scripts/fetch-model.sh
uv run --locked --python 3.12 chordo-ft
```

Open `http://127.0.0.1:8000/`. The first command restores only the 15.1 MB runtime weight to `src/chordo_ft/assets/model_quantized.onnx`. It checks the existing file before downloading, verifies the pinned SHA-256 and moves the completed file into place. The model revision and expected digest live together in the fetch script. Git carries the vocabulary, chord interval table, model card and licenses. The training dataset, full-precision checkpoint, runtime weights, virtual environment and built archives stay outside version control. The model and dataset use CC BY-NC 4.0. [Upstream model revision](https://huggingface.co/ckeen302/chordcraft-chord-transformer/tree/403638cb3da538df18e9a2ee1c3362f1d62a6649) · [Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon)

To build the release from the same `source/` directory, stop the development server or choose another port for the archive.

```sh
bash scripts/build-release.sh
sha256sum dist/chordo-ft-cp312-linux-x86_64.pyz
python3.12 dist/chordo-ft-cp312-linux-x86_64.pyz --port 8001
```

The build verifies the model, checks the lockfile, builds the wheel and installs the locked libraries into a temporary directory. Shiv packs that directory, including ONNX Runtime, NumPy, the weights and the web assets, into the executable `.pyz`. The host supplies Python 3.12 and compatible system libraries. The archive extracts its native dependencies into a writable cache on first launch. A runner with a prepared archive can start and generate charts offline.

## Deploy, verify and roll back

The checkout on Hetzner is `/root/lalten`. The nginx site config includes this directory’s location file. The bare `/generativemusic` redirects to the trailing-slash URL, preserving the query string. Nginx strips the prefix when forwarding to `127.0.0.1:8763`. Uvicorn’s `--root-path /generativemusic` keeps the public OpenAPI links under that prefix.

Systemd starts one Uvicorn process as a dynamic user. Its mount namespace exposes this directory read-only at `/app`. The unit sets `SHIV_ENTRY_POINT` to Uvicorn and `SHIV_ROOT` to `/var/cache/chordo-ft`, the service’s private writable cache. The memory cap is 384 MiB, Uvicorn’s concurrency limit is 12, and inference uses the CPU provider with one intra-operation thread. The service restarts after failure. Changing the source tree takes effect when a new archive is installed and the unit restarts.

The deployed archive for this revision has SHA-256 `2a9d96207a049b2354a8496987894db3005175b2944c2e47eabe3aa7a4dc5f23`. For an app update, build on a compatible Linux machine and record the new archive checksum. Place the candidate at `source/dist/chordo-ft-cp312-linux-x86_64.pyz` on the runner and compare its checksum with the build machine’s output. From `/root/lalten/apps/chordo-ft`, use a staging directory on the same filesystem. Keep the previous archive there until the public checks pass.

```sh
stage=$(mktemp -d .release.XXXXXXXX)
install -m 0644 source/dist/chordo-ft-cp312-linux-x86_64.pyz "$stage/next.pyz"
sha256sum "$stage/next.pyz"
ln release.pyz "$stage/previous.pyz"
mv -f "$stage/next.pyz" release.pyz
systemctl restart chordo-ft
curl --retry 15 --retry-all-errors --retry-delay 1 -fsS http://127.0.0.1:8763/health
```

Check both inference and the public route. Seed 42 should return **Dm → F → B♭ → F**. In the six-bar Coltrane example the centers should be **C, C, A♭, A♭, E, E**. Open the studio and play a chart to check that the browser received the matching scripts. For a mobile change, also try **Screen-off loop**, pause and resume, and check the cue when returning to the page.

```sh
curl -fsS 'https://lalten.org/generativemusic/generate?seed=42'
curl -fsS 'https://lalten.org/generativemusic/practice?seed=37&key=C&form=ABA&length=2&harmony=coltrane'
systemctl status chordo-ft --no-pager
journalctl -u chordo-ft -n 50 --no-pager
```

If the release fails, run `mv -f "$stage/previous.pyz" release.pyz`, restart `chordo-ft` and repeat the checks. After a successful release, remove the temporary previous archive and its staging directory. An nginx edit needs `nginx -t` followed by a reload. A unit edit needs `systemctl daemon-reload` before the restart. Both configurations are maintained in the Lalten checkout. [Site operations guide](../../README.md)
