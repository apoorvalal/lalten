# RoboEno

RoboEno turns ChordCraft progressions into looping ambient backing tracks for improvisation. The service runs inference on CPU using the publisher's INT8 ONNX model. Both the model and its vocabulary ship inside the release.

## Run the release

Copy `dist/chordo-ft-cp312-linux-x86_64.pyz` to a Linux x86-64 host with CPython 3.12, glibc 2.28 or newer, and a writable home directory. Launch it with the host's Python. The archive unpacks its native libraries into `~/.shiv` on first use. Set `SHIV_ROOT` to use a different writable directory.

```sh
python3.12 chordo-ft-cp312-linux-x86_64.pyz --host 0.0.0.0 --port 8000
```

The service also reads `HOST` and `PORT`. It defaults to `127.0.0.1:8000`. Generation works offline. Opening a player link loads the public Strudel editor, where pressing **play** starts the sound.

## Play a backing track

Open [RoboEno](https://lalten.org/generativemusic/) and press **Count in & play**. Four clicks lead into one chord per bar in 4/4. Follow the current chord, its notes, and the upcoming change while you play. The A phrase appears three times with the same voicings. B starts on a different root. The chart suggests a short line connecting the last chord of A2 to the bridge.

**Random AABA** draws a tonic, major or minor, two moods, genre, sampling temperature and top-p, tempo, and four or eight bars per section. Choose a key and leave **Keep selected key** checked to practice several forms in that key. Stop playback to change the tempo. **Link to this track** recalls the seed, key, and tempo. The arrangement panel contains the sampling settings and the Strudel score.

```sh
curl 'http://127.0.0.1:8000/practice?seed=37&key=C'
```

## Generate a phrase

Open [the music player](http://127.0.0.1:8000/) or [the API controls](http://127.0.0.1:8000/docs) on the machine running the service. The player draws each chord's pitches, plays the loop in the browser, and links to its Strudel arrangement. The deployed player is on [Lalten](https://lalten.org/generativemusic/). To retrieve a reproducible progression, its MIDI voicings, its Strudel code, and a player URL, call the JSON endpoint.

```sh
curl 'http://127.0.0.1:8000/generate?key=D&mode=minor&mood=dreamy&length=4&seed=42'
```

Both `/generate` and `/play` take the same controls. Choose 2–16 chords, a tonic, a mode, a mood, and an optional genre from the model's vocabulary. Omitting the seed samples a fresh phrase. The JSON response includes the chosen seed. `/health` becomes available after the model loads.

The [parallel-mode guide](https://lalten.org/generativemusic/#harmony) has playable scales and four-chord studies for all seven modes on C. The [comparison grid](https://lalten.org/generativemusic/#compare) generates four-chord phrases in C with a shared seed across major and minor inputs and up to ten mood settings. Each scale fit uses the pitches in the returned MIDI voicings.

## Run from source or rebuild

```sh
uv run --locked chordo-ft
```

Run `bash scripts/build-release.sh` to build the Python wheel and a CPython 3.12 application archive for the build host's platform. The wheel can also be installed with `uv pip install dist/*.whl` in an active environment with compatible ONNX Runtime and NumPy wheels.

The local full-precision checkpoint for fine-tuning lives in `models/chordcraft/model.safetensors`. To fetch the same snapshot again, run the following command.

```sh
uvx --from huggingface-hub hf download ckeen302/chordcraft-chord-transformer --revision 403638cb3da538df18e9a2ee1c3362f1d62a6649 --local-dir models/chordcraft
```

The model and its training dataset use CC BY-NC 4.0. The weights are the publisher's original export. [Model card and attribution](src/chordo_ft/assets/NOTICE.md)
