#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT

bash scripts/fetch-model.sh
uv lock --check
uv build --wheel --out-dir "$stage/wheel"
uv export --locked --no-dev --no-emit-project --output-file "$stage/requirements.txt" > /dev/null
uv pip install --python 3.12 --target "$stage/site" --require-hashes -r "$stage/requirements.txt"
uv pip install --python 3.12 --target "$stage/site" --no-deps "$stage"/wheel/*.whl

platform_tag=$(uv run --no-project --python 3.12 python -c 'import sysconfig; print(sysconfig.get_platform())')
archive="chordo-ft-cp312-${platform_tag}.pyz"
uvx --python 3.12 --from shiv==1.0.8 shiv --site-packages "$stage/site" \
    --entry-point chordo_ft:main --python '/usr/bin/env python3.12' \
    --reproducible --compressed --output-file "$stage/$archive"
mkdir -p dist
mv "$stage"/wheel/*.whl "$stage/$archive" dist/
echo "Built dist/$archive"
