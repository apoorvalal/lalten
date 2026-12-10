#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = [
#     "numpy>=1.26",
#     "scikit-learn>=1.4",
#     "joblib>=1.3",
#     "torch>=2.3",
#     "transformers>=4.46",
#     "safetensors>=0.4",
# ]
# ///
"""Standalone Wizard Boxer AI text detector CLI.

Single-file detector that auto-downloads and caches trained weights from
GitHub Releases on first run (verified by SHA-256, stored in
`~/.cache/wizard-boxer/`):
  - Default (`--version v2`, `v0.2.0`):
      * `--model neural` (default): Full 22-layer fine-tuned ModernBERT-base
        (284 MiB fp16; loads via AutoConfig without downloading base weights).
      * `--model bow`: Word (1-2g) + char (3-5g) TF-IDF + L2 Logistic
        Regression (40 MB; fast CPU inference, zero PyTorch required with pip).
      * `--model both`: Run both models and print their 50/50 average.
  - Tutorial comparison (`--version v1`, `v0.1.0`):
      * Auto-caches the original `$16.53` v0.1.0 prototype weights from the
        `v0.1.0` GitHub Release for side-by-side comparison.

Long documents (>380 words) are automatically scored with overlapping 300-word
windows (never truncated at 512 tokens) using the `k2` paper rule by default.

Quickstart (zero manual setup with uv):
  uv run predict.py --file essay.txt
  uv run predict.py --file paper.txt --operating-point fpr_0.0001 --show-windows
  uv run predict.py --model bow --file essay.txt
  uv run predict.py --version v1 --file essay.txt
  pbpaste | uv run predict.py
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import unicodedata
import urllib.request
import zipfile
from pathlib import Path

MODEL_DIR = Path(__file__).resolve().parent / "model"
DEFAULT_CACHE_DIR = Path(os.environ.get("WIZARD_BOXER_CACHE", Path.home() / ".cache" / "wizard-boxer"))

RELEASE_BASE = "https://github.com/benjamin-recht/wizard-boxer/releases/download"

# Verified release artifacts for each model version.
VERSION_SPECS: dict[str, dict] = {
    "v2": {
        "tag": "v0.2.0",
        "full_neural_checkpoint": True,
        "neural": {
            "weights": (
                "v2_r2_ft.safetensors",
                f"{RELEASE_BASE}/v0.2.0/v2_r2_ft.safetensors",
                "a484f5aa9edda43c17921c9fd5df3982d89bde11a5f44f0b241ad15cd4b951aa",
            ),
            "meta": (
                "v2_r2_ft_meta.json",
                f"{RELEASE_BASE}/v0.2.0/v2_r2_ft_meta.json",
                "e29b9a0ed005e7ff799cae24b66d4d47c2dba3347f95a5fd6ab0104ccc2aaf15",
            ),
        },
        "bow": {
            "weights": (
                "v2_r2_bow.joblib",
                f"{RELEASE_BASE}/v0.2.0/v2_r2_bow.joblib",
                "6b005d008d539a3ca51c4c8db652148a0dad1bee3a52bfb5b12721a81172e74a",
            ),
            "meta": (
                "v2_r2_bow_meta.json",
                f"{RELEASE_BASE}/v0.2.0/v2_r2_bow_meta.json",
                "d901247acacfecf27dc9f9da70bbcb19b2c73a5ded23e7373f189b0ce9c7a353",
            ),
        },
    },
    "v1": {
        "tag": "v0.1.0",
        "full_neural_checkpoint": False,
        "zip_bundle": (
            "wizard-boxer-standalone.zip",
            f"{RELEASE_BASE}/v0.1.0/wizard-boxer-standalone.zip",
            "fb40b6c9f1e9ff355d6a200c384211b26a70d3e7ab925411e125fc0a24701a2a",
        ),
        "neural": {
            "weights": ("r1_ft_delta.safetensors", None, "cc787dccc4feec4330a68452d61c8b6a8cd15f0f2acf7553ee5c1574cb8ee2cc"),
            "meta": ("r1_ft_meta.json", None, "aa3b3729bdc3067703e4b314bdec36104dbd85df8896c5b85a0b56a827cad79d"),
        },
        "bow": {
            "weights": ("r1_bow.joblib", None, "041b594a3db37f36f9bb3d8479cfa36976fa8a6e6e008bdeb2b64c444712792c"),
            "meta": ("r1_bow_meta.json", None, "dc970b1554b5eef037797654d3c8543dbdee720c919674bc6b296ea868c3e143"),
        },
    },
}

_ELI5_LINK_RE = re.compile(r"\[([^\]]+)\]\(_URL_\d+_\)")
_ELI5_BARE_URL_RE = re.compile(r"_URL_\d+_")
_DIGITS_RE = re.compile(r"\d+(?:[.,]\d+)*")
_PDF_RUNON_RE = re.compile(r"([a-z])\.([A-Z][a-z])")


def normalize_text(text: str, mask_digits: bool = False) -> str:
    """Apply neutral formatting cleanup matching training-time preprocessing."""
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _ELI5_LINK_RE.sub(r"\1", text)
    text = _ELI5_BARE_URL_RE.sub("", text)
    text = _PDF_RUNON_RE.sub(r"\1. \2", text)
    text = text.replace("``", '"').replace("''", '"')
    text = text.replace("\u2018", "'").replace("\u2019", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    if mask_digits:
        text = _DIGITS_RE.sub("0", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def make_windows(
    text: str,
    window_words: int = 300,
    stride_words: int = 250,
    min_tail_words: int = 80,
) -> list[tuple[int, int, str]]:
    """Split long texts into overlapping word windows so multi-page docs are not truncated."""
    words = text.split()
    n = len(words)
    if n <= window_words + min_tail_words:
        return [(0, n, text)]
    windows: list[tuple[int, int, str]] = []
    start = 0
    while start < n:
        end = min(n, start + window_words)
        if windows and (end - start) < min_tail_words:
            break
        windows.append((start, end, " ".join(words[start:end])))
        if end == n:
            break
        start += stride_words
    return windows


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _download_verified(url: str, dest: Path, expected_sha256: str) -> Path:
    """Download a release file atomically into dest and verify its SHA-256."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "wizard-boxer-cli"})
    print(f"Downloading {dest.name} from GitHub Releases...", file=sys.stderr)
    with tempfile.NamedTemporaryFile(dir=dest.parent, prefix=f".{dest.name}.", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        with urllib.request.urlopen(req) as resp, tmp_path.open("wb") as out:
            total = int(resp.headers.get("Content-Length") or 0)
            done = 0
            last_pct = -1
            while True:
                buf = resp.read(1 << 20)
                if not buf:
                    break
                out.write(buf)
                done += len(buf)
                if total > 0:
                    pct = int(done * 100 / total)
                    if pct >= last_pct + 10 or pct == 100:
                        print(
                            f"\r  {dest.name}: {done / (1 << 20):.1f} / {total / (1 << 20):.1f} MiB ({pct}%)",
                            end="",
                            file=sys.stderr,
                            flush=True,
                        )
                        last_pct = pct
            if total > 0:
                print(file=sys.stderr)
        got = _sha256(tmp_path)
        if got != expected_sha256:
            raise RuntimeError(f"SHA-256 mismatch for {dest.name}: expected {expected_sha256}, got {got}")
        tmp_path.replace(dest)
        return dest
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def _ensure_zip_bundle(spec: dict, cache_dir: Path) -> None:
    """Download and extract a legacy zipped release bundle (v0.1.0) into cache_dir."""
    zip_name, zip_url, zip_sha = spec["zip_bundle"]
    wanted = {
        fname: sha
        for mkey in ("neural", "bow")
        for fname, _, sha in spec[mkey].values()
    }
    if all((cache_dir / f).exists() for f in wanted):
        return
    cache_dir.mkdir(parents=True, exist_ok=True)
    zip_path = _download_verified(zip_url, cache_dir / zip_name, zip_sha)
    try:
        with zipfile.ZipFile(zip_path) as zf:
            for member in zf.namelist():
                base = Path(member).name
                if base not in wanted or member.endswith("/"):
                    continue
                target = cache_dir / base
                with zf.open(member) as src, tempfile.NamedTemporaryFile(dir=cache_dir, delete=False) as tmp:
                    shutil.copyfileobj(src, tmp)
                    tmp_path = Path(tmp.name)
                try:
                    got = _sha256(tmp_path)
                    if got != wanted[base]:
                        raise RuntimeError(f"SHA-256 mismatch for extracted {base}: expected {wanted[base]}, got {got}")
                    tmp_path.replace(target)
                except Exception:
                    tmp_path.unlink(missing_ok=True)
                    raise
    finally:
        zip_path.unlink(missing_ok=True)


def resolve_asset(version: str, model_kind: str, asset_kind: str, cache_root: Path) -> Path:
    """Locate a model file locally or in cache, downloading from GitHub Releases if needed."""
    spec = VERSION_SPECS[version]
    fname, url, sha = spec[model_kind][asset_kind]
    ver_cache = cache_root / spec["tag"]

    for candidate in (MODEL_DIR / fname, ver_cache / fname):
        if candidate.exists():
            return candidate

    if "zip_bundle" in spec:
        _ensure_zip_bundle(spec, ver_cache)
        target = ver_cache / fname
        if not target.exists():
            raise SystemExit(f"Release archive did not contain expected file: {fname}")
        return target

    return _download_verified(url, ver_cache / fname, sha)


def score_bow(texts: list[str], version: str, cache_root: Path) -> tuple[list[float], dict]:
    """Score windows with the TF-IDF + L2 Logistic Regression pipeline."""
    import joblib

    meta_p = resolve_asset(version, "bow", "meta", cache_root)
    model_p = resolve_asset(version, "bow", "weights", cache_root)
    meta = json.loads(meta_p.read_text(encoding="utf-8"))
    mask = bool(meta.get("mask_digits", False))
    norm_texts = [normalize_text(t, mask_digits=mask) for t in texts]
    pipe = joblib.load(model_p)
    probs = [float(x) for x in pipe.predict_proba(norm_texts)[:, 1]]
    return probs, meta


def score_neural(texts: list[str], version: str, cache_root: Path, device_arg: str = "auto") -> tuple[list[float], dict]:
    """Score windows with ModernBERT-base + cached safetensors weights."""
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    import torch
    import torch.nn as nn
    from safetensors.torch import load_file
    from transformers import AutoConfig, AutoModel, AutoTokenizer
    from transformers.utils import logging as hf_logging

    hf_logging.set_verbosity_error()
    spec = VERSION_SPECS[version]
    meta_p = resolve_asset(version, "neural", "meta", cache_root)
    weights_p = resolve_asset(version, "neural", "weights", cache_root)
    meta = json.loads(meta_p.read_text(encoding="utf-8"))
    backbone = meta["backbone"]
    max_len = int(meta.get("max_length", 512))
    mask = bool(meta.get("mask_digits", False))
    norm_texts = [normalize_text(t, mask_digits=mask) for t in texts]

    if device_arg != "auto":
        device = torch.device(device_arg)
    elif torch.cuda.is_available():
        try:
            _ = (torch.zeros(1, device="cuda") + 1).item()
            device = torch.device("cuda")
        except Exception:
            device = torch.device("cpu")
    elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")

    full_ckpt = bool(spec["full_neural_checkpoint"])

    class BinaryTextDetector(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            if full_ckpt:
                # Full checkpoint includes all backbone weights; skip downloading base weights from HF.
                cfg = AutoConfig.from_pretrained(backbone)
                self.encoder = AutoModel.from_config(cfg)
            else:
                # Legacy v0.1.0 delta checkpoint overlays only the last 4 layers onto base weights.
                self.encoder = AutoModel.from_pretrained(backbone)
            self.dropout = nn.Dropout(0.1)
            self.head = nn.Linear(self.encoder.config.hidden_size, 1)

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
            out = self.encoder(input_ids=input_ids, attention_mask=attention_mask)
            m = attention_mask.unsqueeze(-1).type_as(out.last_hidden_state)
            pooled = (out.last_hidden_state * m).sum(dim=1) / m.sum(dim=1).clamp(min=1e-6)
            return self.head(self.dropout(pooled)).squeeze(-1)

    tokenizer = AutoTokenizer.from_pretrained(backbone)
    model = BinaryTextDetector()
    sd = {k: v.float() for k, v in load_file(str(weights_p)).items()}
    missing, unexpected = model.load_state_dict(sd, strict=full_ckpt)
    if unexpected or (full_ckpt and missing):
        raise RuntimeError(f"Checkpoint key mismatch: missing={missing}, unexpected={unexpected}")
    model = model.to(device).eval()

    use_amp = device.type in ("cuda", "mps")
    amp_dtype = torch.float16 if device.type == "cuda" else torch.bfloat16
    probs: list[float] = []
    with torch.no_grad():
        for i in range(0, len(norm_texts), 32):
            enc = tokenizer(norm_texts[i : i + 32], padding=True, truncation=True, max_length=max_len, return_tensors="pt")
            with torch.autocast(device_type=device.type, dtype=amp_dtype, enabled=use_amp):
                logits = model(enc["input_ids"].to(device), enc["attention_mask"].to(device))
            probs.extend(float(x) for x in torch.sigmoid(logits.float()).cpu().tolist())
    return probs, meta


def resolve_threshold(meta: dict, op_point: str, override: float | None) -> float:
    if override is not None:
        return override
    thrs = meta.get("thresholds") or {}
    if op_point in thrs:
        return float(thrs[op_point])
    if op_point == "fpr_0.0001":
        return max(0.90, float(thrs.get("fpr_0.001", 0.5)))
    return float(thrs.get("thr_0.5", 0.5))


def aggregate_windows(scores: list[float], thr: float, paper_rule: str) -> dict:
    s_sorted = sorted(scores, reverse=True)
    p_max = s_sorted[0]
    p_k2 = s_sorted[1] if len(s_sorted) >= 2 else s_sorted[0]
    p_mean = sum(scores) / len(scores)
    n_flagged = sum(1 for s in scores if s >= thr)

    if len(scores) == 1:
        p_doc = p_max
    elif paper_rule == "k2":
        p_doc = p_k2
    elif paper_rule == "max":
        p_doc = p_max
    else:
        p_doc = p_mean

    return {
        "p_ai": round(p_doc, 5),
        "p_max": round(p_max, 5),
        "p_k2": round(p_k2, 5),
        "p_mean": round(p_mean, 5),
        "n_windows": len(scores),
        "flagged_windows": n_flagged,
        "threshold": round(thr, 5),
        "verdict": "AI" if p_doc >= thr else "HUMAN",
    }


def read_input_text(file_path: Path | None, inline_text: str | None) -> str:
    if inline_text is not None:
        return inline_text
    if file_path is not None:
        return file_path.read_text(encoding="utf-8")
    if not sys.stdin.isatty():
        return sys.stdin.read()
    raise SystemExit("Provide input via --file PATH, --text '...', or stdin.")


def main() -> None:
    ap = argparse.ArgumentParser(description="Standalone Wizard Boxer AI text detector.")
    ap.add_argument("--version", choices=["v2", "v1"], default="v2", help="Model release version: v2 (default, v0.2.0) or v1 (legacy v0.1.0)")
    ap.add_argument("--model", choices=["neural", "bow", "both"], default="neural", help="Detector to run (default: neural)")
    ap.add_argument("--file", type=Path, default=None, help="Path to a UTF-8 text file to score")
    ap.add_argument("--text", type=str, default=None, help="Inline text string to score")
    ap.add_argument("--operating-point", choices=["fpr_0.0001", "fpr_0.001", "fpr_0.01", "thr_0.5"], default="fpr_0.001")
    ap.add_argument("--threshold", type=float, default=None, help="Manual probability threshold override")
    ap.add_argument("--window-words", type=int, default=300, help="Words per sliding window for long docs")
    ap.add_argument("--window-stride", type=int, default=250, help="Word stride between windows")
    ap.add_argument("--no-window", action="store_true", help="Disable sliding windows (single chunk)")
    ap.add_argument("--paper-rule", choices=["k2", "max", "mean"], default="k2",
                    help="Multi-window aggregation: k2 (2nd-highest window, default), max, or mean")
    ap.add_argument("--show-windows", action="store_true", help="Print per-window probabilities")
    ap.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR, help="Directory for cached release weights")
    ap.add_argument("--device", choices=["auto", "mps", "cuda", "cpu"], default="auto")
    ap.add_argument("--json", action="store_true", help="Output JSON")
    args = ap.parse_args()

    raw = read_input_text(args.file, args.text)
    base_text = normalize_text(raw, mask_digits=False)
    n_words = len(base_text.split())
    if n_words == 0:
        raise SystemExit("Input text is empty.")

    if args.no_window:
        win_tuples = [(0, n_words, base_text)]
    else:
        win_tuples = make_windows(base_text, window_words=args.window_words, stride_words=args.window_stride)
    win_texts = [w[2] for w in win_tuples]

    preds: dict[str, dict] = {}
    win_scores: dict[str, list[float]] = {}
    if args.model in ("neural", "both"):
        scores, meta = score_neural(win_texts, version=args.version, cache_root=args.cache_dir, device_arg=args.device)
        win_scores["neural"] = scores
        thr = resolve_threshold(meta, args.operating_point, args.threshold)
        preds["neural"] = aggregate_windows(scores, thr, args.paper_rule)
        if args.show_windows or args.json:
            preds["neural"]["windows"] = [
                {"start_word": s, "end_word": e, "p_ai": round(p, 5)} for (s, e, _), p in zip(win_tuples, scores)
            ]

    if args.model in ("bow", "both"):
        scores, meta = score_bow(win_texts, version=args.version, cache_root=args.cache_dir)
        win_scores["bow"] = scores
        thr = resolve_threshold(meta, args.operating_point, args.threshold)
        preds["bow"] = aggregate_windows(scores, thr, args.paper_rule)
        if args.show_windows or args.json:
            preds["bow"]["windows"] = [
                {"start_word": s, "end_word": e, "p_ai": round(p, 5)} for (s, e, _), p in zip(win_tuples, scores)
            ]

    if args.model == "both":
        ens_scores = [0.5 * (a + b) for a, b in zip(win_scores["neural"], win_scores["bow"])]
        ens_thr = args.threshold if args.threshold is not None else (0.90 if args.operating_point == "fpr_0.0001" else 0.5)
        preds["ensemble"] = aggregate_windows(ens_scores, ens_thr, args.paper_rule)

    if args.json:
        print(json.dumps({
            "version": args.version,
            "release": VERSION_SPECS[args.version]["tag"],
            "n_words": n_words,
            "n_windows": len(win_tuples),
            "paper_rule": args.paper_rule,
            "predictions": preds,
        }, indent=2))
        return

    win_note = f" ({len(win_tuples)} windows, rule={args.paper_rule})" if len(win_tuples) > 1 else ""
    print(f"Model: {args.version} ({VERSION_SPECS[args.version]['tag']}) | Words: {n_words}{win_note}")
    if n_words < 50:
        print("Warning: trained on passages of 50+ words; short snippets have higher variance.")
    for name, r in preds.items():
        extra = f"  [flagged {r['flagged_windows']}/{r['n_windows']}, max={r['p_max']:.4f}, mean={r['p_mean']:.4f}]" if r["n_windows"] > 1 else ""
        print(f"  [{name:8s}] P(AI) = {r['p_ai']:.4f}  -> {r['verdict']:5s}  (thr={r['threshold']:.4f}){extra}")
        if args.show_windows and r.get("windows"):
            for idx, w in enumerate(r["windows"], 1):
                mark = " *" if w["p_ai"] >= r["threshold"] else ""
                print(f"      win {idx:2d} (words {w['start_word']:4d}-{w['end_word']:4d}): P(AI) = {w['p_ai']:.4f}{mark}")


if __name__ == "__main__":
    main()
