#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../src/chordo_ft/assets"

model=model_quantized.onnx
revision=403638cb3da538df18e9a2ee1c3362f1d62a6649
digest=865d3a5b20a50469bd680d5d62f790e8e41a93606b225d4e1208a501ddf06249
url="https://huggingface.co/ckeen302/chordcraft-chord-transformer/resolve/$revision/onnx/$model"

verify() {
    printf '%s  %s\n' "$digest" "$1" | sha256sum --check --status
}

if [[ -f $model ]] && verify "$model"; then
    exit 0
fi

download=$(mktemp "${model}.XXXXXXXX.tmp")
trap 'rm -f -- "$download"' EXIT
curl --fail --location --retry 3 --silent --show-error --output "$download" "$url"
if ! verify "$download"; then
    echo "ChordCraft model checksum mismatch. Check the download and retry." >&2
    exit 1
fi
chmod 644 "$download"
mv -f -- "$download" "$model"
