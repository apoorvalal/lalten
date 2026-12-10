# AI prose detector

[Score a passage](https://lalten.org/prose/) · [How scoring works](https://lalten.org/prose/#how-scoring-works) · [Preprint](https://lalten.org/quomodoc/docs/supervised-learning-for-ai-prose-detection)

The **Detector** tab estimates the probability of AI prose with one of three classifiers. **How scoring works** follows the same passage from the browser to the server and back. Score a passage, then switch tabs to inspect the intermediate values. The walkthrough reads the response already in memory. It makes no extra request.

## Follow a request

1. **Read the text.** In [page.html](page.html), `run.onclick` reads the string in the passage box and the model key. The button stays disabled for an empty passage. On a new request, the browser locks the input and selector until the response arrives. If the selected score already exists for the unchanged text, the browser uses it immediately.
2. **Send JSON.** The browser posts `{"text":"The train left at noon.","model":"pooled"}` to the same origin at `/prose/score`. [Nginx](prose-location.conf) terminates HTTPS and proxies that route to Gunicorn at `127.0.0.1:8796/score`. The scoring route has access logging disabled and strips cookies and authorization headers. The worker returns `Cache-Control: no-store`.
3. **Validate the request.** The WSGI function in [app.py](app.py) accepts a POST with JSON content type, up to 128 KiB of encoded request data and up to 64 KiB of UTF-8 text. The model defaults to `recht`. [model.py](model.py) rejects an unknown model, empty normalized text or more than 8,192 tokens including boundary tokens. The word counter in the editor simply counts runs of non-whitespace.
4. **Prepare inputs.** The stock path uses Wizard Boxer’s Unicode, quote, link, line-break and PDF whitespace cleanup. The regression paths retain the earlier cleanup used for their frozen embedding and apply the stock cleanup to the resulting text for both window classifiers. The genre classifier sees the submitted string and applies its own vocabulary rules. The full-passage embedding preserves numbers. The two window classifiers replace numeric expressions with zero.
5. **Run inference.** A worker evaluates the selected path below. It uses read-only, memory-mapped tensors, tiled attention and float32 arithmetic. Each distinct window is evaluated once per request. Repeated windows still count when the worker takes the second-highest value. No training or external inference service is involved.
6. **Return the decision.** The worker computes the probability, compares it with the full-precision cutoff and returns the prediction, counts and scalar intermediates. No submitted prose, token IDs or embedding vectors are included in the response. The browser rounds the percentage, draws the cutoff marker and populates the walkthrough. Input edits and **Clear** invalidate all the previous results.

## What each model computes

| Selector | JSON key | Probability cutoff |
|---|---|---:|
| Recht · Wizard Boxer v2 | `recht` | 0.5 |
| Pooled logit | `pooled` | 0.8847246753189422 |
| Genre experts | `experts` | 0.9347025403835747 |

The flag is **AI prose** when the probability is at least the cutoff. The app uses the original neural cutoff and two fixed regression cutoffs. The preprint also compares models by moving their cutoffs to a common false-positive budget. Those comparisons answer a different question from the fixed decision displayed here.

### Recht

The [upstream predictor](predict.py) supplies the cleanup and window boundaries. Use a single window through 380 words. Otherwise take 300 words per window with a stride of 250 and skip a final tail shorter than 80 words. The tuned network reads up to 512 tokens per window. Through 22 ModernBERT layers each token gets a 768-coordinate contextual representation. Mean pooling followed by the fitted linear head gives one logit per window. Let `K2` select the second-largest logit, or the sole logit if there is only one. With `n = K2(neural logits)`, the probability is `sigmoid(n) = 1 / (1 + exp(-n))`. This path stops here.

### Shared regression inputs

The word classifier uses lowercase single words and word pairs, plus case-sensitive character sequences of lengths three through five within padded word boundaries. The worker looks up inverse document frequencies and slopes in immutable SQLite. For a nonzero term count k it uses `(1 + log(k)) × idf`. It normalizes word and character blocks separately, computes their weighted sums and adds the intercept. Let `b = K2(word logits)`. The winning word and neural windows may differ.

Clip each logit to ±16.11809555096 and divide by ten to obtain B and N. A second, frozen ModernBERT-base reads the full passage, averages its final token vectors and divides the result by its Euclidean length to give z. Both regressions take `x = (1, B, N, z)`, a constant plus 770 predictors.

### Pooled logit

One coefficient vector serves all genres. [heads.py](heads.py) computes `sigmoid(x · pooled)`. The fitted coefficients include probability calibration. To fold an affine calibration `A s + b` into a linear predictor, multiply every coefficient by A and add b to the intercept. The pooled model was estimated on 20,439 texts with equal weight per text.

### Genre experts

The second regression jointly estimates common coefficients and five centered genre adjustments on 19,864 texts weighted equally by genre. This common coefficient vector differs from the separately fitted pooled logit.

- Replace mask markers with “number”, remove spacing before punctuation, discard digit and underscore runs, lowercase and retain words with at least two characters. Count words and adjacent pairs. [buckets.c](buckets.c) maps their UTF-8 bytes to 32,768 buckets using the absolute signed MurmurHash3 x86-32 value, seed zero. Divide the resulting count vector by its Euclidean length.
- Five one-versus-rest logistic regressions score Q&A, scientific writing, complaints, product descriptions and agency summaries. Divide each output by their sum. The largest normalized value q selects genre g. No genre label is supplied by the user.
- Set `a = clip((q − 0.50) / 0.35, 0, 1)`. Set a to zero when there are no usable words or the cosine similarity to the winning genre centroid lies below its training floor. Each floor is the fifth percentile of leave-one-out similarities.
- Return `sigmoid(common + a × deviation)`, where `common = x · shared` and `deviation = x · dev[g]`. The calibration slope and the centering across genres have already been applied to the coefficient arrays. Only the winning deviation needs a dot product.

Both regressions are computed together. The response also includes Recht when the normalized window input matches and its token limit is satisfied. Switching between returned models reuses this response. Switching from a Recht-only result to a regression requires another POST. The walkthrough identifies the original request even if the selected result came from that shared response.

## Inspect a result

```sh
curl -fsS https://lalten.org/prose/score \
  -H 'Content-Type: application/json' \
  --data '{"text":"The train left at noon.","model":"experts"}' | python3 -m json.tool
```

The top-level keys include `model`, `probability`, `classification`, `cutoff`, `words`, `tokens`, `windows` and `trace`. A regression response also includes a `scores` object keyed by model. For experts, `genre`, `confidence` and `weight` describe the gate. A nonzero confidence can still yield zero adjustment. The trace contains the neural logit and, when computed, the word logit, B, N, pooled logit, common logit, winning deviation and stock token count.

For the built-in train-station example, the worker sees 51 words, 58 tokens and a single window. The neural logit is approximately −6.643. The TF–IDF logit is −1.900. The pooled logit is 1.411, giving 80.39%. The experts choose Q&A with 52.08% confidence, so the adjustment receives 5.94% weight. The final logit is approximately `1.994 + 0.0594 × 0.456 = 2.021`. Its probability of 88.30% falls below the 93.47% cutoff, so the decision is human prose.

Malformed JSON returns 400, a wrong method 405, a wrong content type 415 and invalid input 422. Nginx can return 413 for an oversized body or 429 for a rate-limited request. The worker masks unexpected failures behind 503. The app keeps no database of requests.

## Build and run

Use Linux, Python 3.12, a C compiler and Node.js with npm. Run the commands from this directory. The deployed runtime pins are in [requirements.txt](requirements.txt). The separate asset conversion environment needs joblib and scikit-learn only for a first build from upstream.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
python3 -m venv .assets
.assets/bin/pip install joblib==1.6.0 scikit-learn==1.9.1
.assets/bin/python assets.py
sha256sum -c weights.sha256
cc -O3 -fPIC -shared -o buckets.so buckets.c
npm install --no-save --no-package-lock --ignore-scripts katex@0.16.11
node build.cjs
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 TOKENIZERS_PARALLELISM=false
.venv/bin/python test_app.py
.venv/bin/python preview.py
```

Open [the local app](http://127.0.0.1:18796/prose/). The preview binds to loopback. In a separate terminal, run `uv run --with playwright python browser_check.py` with Chrome installed at `/usr/bin/google-chrome`. Supply the public URL as an argument to test a deployment. The test sends the public example and a short synthetic sentence. It checks the tabs, all three model choices, result reuse and clearing stale values.

[build.cjs](build.cjs) renders KaTeX to MathML before deployment. The browser loads a single HTML file and needs no external scripts or fonts. Rebuild after editing [page.html](page.html). The compiled hash library, HTML, dependencies, and large assets are build products.

## Assets and provenance

Git contains the fitted regression and genre arrays in [weights/heads.npz](weights/heads.npz), about 1.7 MB. It contains the two calibrated coefficient vectors, five deviations, five classifiers and their centroids and floors, the TF–IDF intercept and the two cutoffs. NumPy loads numeric and string arrays with pickle disabled.

[assets.py](assets.py) restores the following files and verifies [weights.sha256](weights.sha256). Existing verified files are reused. Copying these four files from a known deployment also works. On a workstation with limited RAM, copy the prebuilt SQLite file to avoid materializing the full vocabulary in Python.

| Runtime file | Approximate size | Source |
|---|---:|---|
| base.safetensors | 571 MiB | [ModernBERT-base, pinned revision](https://huggingface.co/answerdotai/ModernBERT-base/tree/8949b909ec900327062f0ebf497f51aef5e6f0c8) |
| tokenizer.json | 2 MiB | Same revision |
| tuned.safetensors | 284 MiB | [Wizard Boxer v0.2.0](https://github.com/benjamin-recht/wizard-boxer/releases/tag/v0.2.0) |
| terms.sqlite | 82 MiB | Built from the same release’s verified TF–IDF joblib, 2,187,104 terms |

The build checks the SHA-256 of the upstream joblib **before** deserializing it. Only the SQLite export is used for serving. The downloaded joblib can be removed after conversion. [LICENSE](LICENSE), [NOTICE](NOTICE) and [Apache-2.0](Apache-2.0) cover upstream attribution and licensing.

## Lalten deployment

The source lives in `/root/lalten/apps/prose`. The service runs in `/opt/prose` under a dynamic systemd user. [prose.service](prose.service) describes the two synchronous workers, two BLAS threads per worker, 190% CPU quota, 1,152 MiB memory high watermark, 1,408 MiB hard limit and 300-second timeout. [prose-limits.conf](prose-limits.conf) defines the nginx zones in the HTTP context. [prose-location.conf](prose-location.conf) supplies the server routes. Only the HTML and POST route are public.

Build a separate candidate on the same filesystem as the live directory. Copy the reviewed Python sources, HTML, notices, metadata, manifest, nginx includes and small weights. Reuse the immutable assets by hard link after verification. Keep the virtual environment outside Git, compile the shared library on the target and check the manifest. Run the WSGI tests from the candidate with the production Python environment. Deploy the page and API together by exchanging directories, restart `prose.service` and check all three predictions on loopback and through the public page. Retain the previous directory for rollback. If a check fails, exchange the directories back and restart the service. A worker restart is required to load changed weights or Python code.
