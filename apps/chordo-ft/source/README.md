# RoboEno

RoboEno turns ChordCraft progressions into looping ambient backing tracks for improvisation. The service runs inference on CPU using the publisher's INT8 ONNX model. Both the model and its vocabulary ship inside the release.

## Run the release

Copy `dist/chordo-ft-cp312-linux-x86_64.pyz` to a Linux x86-64 host with CPython 3.12, glibc 2.28 or newer, and a writable home directory. Launch it with the host's Python. The archive unpacks its native libraries into `~/.shiv` on first use. Set `SHIV_ROOT` to use a different writable directory.

```sh
python3.12 chordo-ft-cp312-linux-x86_64.pyz --host 0.0.0.0 --port 8000
```

The service also reads `HOST` and `PORT`. It defaults to `127.0.0.1:8000`. Generation works offline. Opening a player link loads the public Strudel editor, where pressing **play** starts the sound.

## Play a backing track

Open [RoboEno](https://lalten.org/generativemusic/) and press **Count in & play**. Four clicks lead into one chord per bar in 4/4. Follow the current chord, its notes, and the upcoming change while you play. With ChordCraft harmony, repeating letters recall the same phrase. Each new section starts on a different root. The chart suggests a line into the first B section.

**Random track** draws a tonic, mode, moods, genre, sampling parameters, tempo, and four or eight bars per section. Choose a form or leave **Surprise me** selected to draw from AABA, AB, ABA, ABAB, AABB, ABAC, ABACA, ABACABA, ABCBA and ABCD. Set key, major/minor mode, mood, genre or 2–16 bars per section to keep those choices across draws. Selecting a mood conditions every section. **Vary by section** gives each letter its own mood. Editing a selector regenerates the current seed. The practice API accepts the same form codes or `form=random` and defaults to AABA for existing links.

Choose **Coltrane** for two-bar dominant–tonic cadences through major-third-related keys. The chart and live cue name the local tonic. Odd-length charts close with a three-bar ii–V–I. Choose **Bird** for an independent draw from 12 roots and 25 chord qualities every bar. In both drills the letters mark sections as the harmony keeps moving. The practice endpoint accepts `harmony=coltrane` or `harmony=bird` along with form, length, seed and tempo.

Tempo, reverb, voicing and octave doublings work live on both backing tracks and generated phrases. An edited tempo carries over to the next draw. **Pad + twin arps** layers two stereo eighth-note lines over a sustained chord on each downbeat. Turn **Pad / arp mix** left for more chord or right for more motion. New blends start at 60% pad and 40% arps. The **Reich knob** runs the right line up to 2% faster, drifting across bar lines and loop boundaries. Set drift to zero for unison or select **Sustained pad** for held chords. **Link to this track** recalls the score and sound settings. **Open in Strudel** exports the current arrangement.

```sh
curl 'http://127.0.0.1:8000/practice?seed=37&key=C'
```

For mobile background playback, tap **Screen-off loop**. The browser renders a local stereo WAV with the current voicings, tempo, metronome, reverb and arp mix. The native audio player loops it from bar one and exposes play/pause on supported lock screens. If autoplay is blocked, tap Play in the audio controls. Editing the arrangement prepares a new recording. With drift enabled, short charts repeat for at least a minute before the recording wraps and phase resets.

## Generate a phrase

In the [Harmony lab](https://lalten.org/generativemusic/#learn), listen to a single phrase and read its Roman numerals. Changing a control keeps the seed fixed for comparison. **New draw** changes the seed, and **Loop in studio** opens that exact phrase with the full playback controls. To retrieve a reproducible progression, its MIDI voicings, its Strudel code, and a player URL, call the JSON endpoint.

```sh
curl 'http://127.0.0.1:8000/generate?key=D&mode=minor&mood=dreamy&length=4&seed=42'
```

All three music endpoints accept an optional `bpm` from 20 to 180. Both `/generate` and `/play` take the same phrase controls. Choose 2–16 chords, a tonic, a mode, a mood, and an optional genre from the model's vocabulary. Omitting the seed samples a fresh phrase. The JSON response includes the chosen seed. `/health` becomes available after the model loads.

The [parallel-mode guide](https://lalten.org/generativemusic/#harmony) has playable scales and four-chord studies for all seven modes on C. The [comparison grid](https://lalten.org/generativemusic/#compare) generates four-chord phrases in C with a shared seed across major and minor inputs and up to ten mood settings. Each scale fit uses the pitches in the returned MIDI voicings.

## Run from source or rebuild

```sh
bash scripts/fetch-model.sh
uv run --locked --python 3.12 chordo-ft
```

The fetch script verifies the pinned INT8 export and downloads it when needed. The release build also runs this step. Run `bash scripts/build-release.sh` to build the Python wheel and a CPython 3.12 application archive for the build host's platform. The wheel can also be installed with `uv pip install dist/*.whl` in an active environment with compatible ONNX Runtime and NumPy wheels.

For a fine-tuning experiment, the following optional download includes the full-precision checkpoint at `models/chordcraft/model.safetensors`.

```sh
uvx --from huggingface-hub hf download ckeen302/chordcraft-chord-transformer --revision 403638cb3da538df18e9a2ee1c3362f1d62a6649 --local-dir models/chordcraft
```

The model and its training dataset use CC BY-NC 4.0. The weights are the publisher's original export. [Model card and attribution](src/chordo_ft/assets/NOTICE.md)
