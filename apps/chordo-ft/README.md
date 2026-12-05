# RoboEno on Hetzner

The generator samples Caden Keen's quantized ChordCraft model on CPU and returns chord names, Strudel code, and a playable URL. The player opens with a backing track in one of ten forms for solo practice. The browser controls tempo, reverb, voicing, stereo arpeggio phasing and the balance between held chords and arpeggios. A seeded track includes a four-beat count-in in the browser, a chord chart, chord-tone cues, and a Strudel score. Open in Strudel loads the same voicings in the Strudel editor. [Web app](https://lalten.org/generativemusic/) · [How it runs](https://lalten.org/generativemusic/#how-it-runs) · [API controls](https://lalten.org/generativemusic/docs)

The self-contained CPython 3.12 x86-64 archive is at `/root/lalten/apps/chordo-ft/release.pyz`. Its SHA-256 is `ca0eb56c5947942c4c763e3b942c67f693ccc195fdbb5204edf0ef3abf7844d0`. The full uv project, interface, model credits, and rebuild script are in the adjacent `source/` directory. Run `bash scripts/build-release.sh` from that directory to rebuild. ChordCraft revision `403638cb3da538df18e9a2ee1c3362f1d62a6649` and the Chordonomicon training data use CC BY-NC 4.0. [Model and license](https://huggingface.co/ckeen302/chordcraft-chord-transformer)

## Operate

`chordo-ft.service` runs as a dynamic user on `127.0.0.1:8763`. Nginx includes the adjacent `nginx-location.conf` inside the HTTPS server block. The archive extracts its runtime into a private cache on first start. Inspect with `systemctl status chordo-ft` and `journalctl -u chordo-ft`.

```sh
curl -fsS https://lalten.org/generativemusic/health
curl -fsS 'https://lalten.org/generativemusic/practice?seed=37&key=C'
curl -fsS 'https://lalten.org/generativemusic/generate?key=D&mode=minor&mood=dreamy&length=4&seed=42'
```

For this release the seeded output is Dm, F, Bb, F. For another phrase, omit the seed. After an archive update restart the unit. When changing routes, run `nginx -t` before reloading Nginx.
