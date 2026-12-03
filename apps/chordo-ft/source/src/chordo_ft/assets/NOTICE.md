# Model and data credits

The bundled INT8 ONNX weights and vocabulary are unchanged exports of Caden Keen's ChordCraft chord transformer, revision `403638cb3da538df18e9a2ee1c3362f1d62a6649`. The full model card is included in this directory. The publisher licenses the model under Creative Commons Attribution-NonCommercial 4.0 International. [Original model](https://huggingface.co/ckeen302/chordcraft-chord-transformer/tree/403638cb3da538df18e9a2ee1c3362f1d62a6649) · [License](https://creativecommons.org/licenses/by-nc/4.0/)

ChordCraft was trained on Chordonomicon by Spyridon Kantarelis and colleagues, released under the same license. [Dataset](https://huggingface.co/datasets/ailsntua/Chordonomicon) · [Paper](https://arxiv.org/abs/2410.22046)

The chord interval table comes from ChordCraft's theory library. Its MIT license is included in `ChordCraft-LICENSE.txt`. This package adds CPU sampling, ambient voicing, and a Strudel arrangement. [Interval table](https://github.com/ckeen302/ChordCraft/blob/d15d60d4f494724e979086d75bd1c3303dc552cd/backend/chordcraft/theory/chords.py)
