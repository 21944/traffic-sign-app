"""Test suites for the Weather-Robust Traffic Sign Recognition app (no Flask code).

Each suite returns a list of case dictionaries that the dashboard shows and
the pytest suite checks:

  parity   app probabilities vs the notebook's (parity/notebook_probs.json), 3 dp
  unseen   images that are not from GTSRB (unseen/), expected class in expected.json
  invalid  bad uploads that must be rejected with a message, never a crash
  timing   CPU time for one prediction (preprocessing + forward pass + softmax)
"""
from __future__ import annotations

import base64
import io
import json
import statistics
import time
from pathlib import Path

from PIL import Image

from inference import InvalidInputError, TrafficSignClassifier, load_image

ROOT = Path(__file__).resolve().parent
PARITY_DIR = ROOT / "parity"
UNSEEN_DIR = ROOT / "unseen"
DECIMALS = 3
TIMING_LIMIT_MS = 1000  # one prediction must take under a second on CPU
SUITES = ("parity", "unseen", "invalid", "timing")


def thumbnail(image: Image.Image, size: int = 96) -> str:
    img = image.copy()
    img.thumbnail((size, size))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _case(name, passed, detail, **extra):
    return {"name": name, "passed": bool(passed), "detail": detail, **extra}


def run_parity(clf: TrafficSignClassifier) -> list[dict]:
    reference = json.loads((PARITY_DIR / "notebook_probs.json").read_text())
    cases = []
    for fname, ref in reference.items():
        path = PARITY_DIR / "inputs" / fname
        image = load_image(path.read_bytes(), fname)
        result = clf.predict(image)
        nb, app = ref["probabilities"], result["probabilities"]
        max_diff = max(abs(a - b) for a, b in zip(nb, app))
        equal = all(round(a, DECIMALS) == round(b, DECIMALS) for a, b in zip(nb, app))
        top = result["class_id"]
        cases.append(_case(
            fname, equal,
            f"Notebook {nb[top]:.4f} vs app {app[top]:.4f} for class {top}; "
            f"all 43 classes equal to {DECIMALS} dp: {'yes' if equal else 'NO'}",
            true_class=ref["true_class"], true_label=clf.labels[ref["true_class"]],
            predicted=top, label=result["label"], confidence=result["confidence"],
            notebook_prob=nb[top], app_prob=app[top], max_diff=max_diff,
            ms=result["inference_ms"], thumb=thumbnail(image)))
    return cases


def run_unseen(clf: TrafficSignClassifier) -> list[dict]:
    expected_file = UNSEEN_DIR / "expected.json"
    expected = json.loads(expected_file.read_text()) if expected_file.exists() else {}
    cases = []
    for path in sorted(p for p in UNSEEN_DIR.iterdir()
                       if p.is_file() and p.suffix.lower() not in {".md", ".json"} and not p.name.startswith(".")):
        image = load_image(path.read_bytes(), path.name)
        result = clf.predict(image)
        exp = expected.get(path.name)
        passed = result["class_id"] == exp if exp is not None else True
        detail = (f"Expected {exp} {clf.labels[exp]}" if exp is not None else "No expected class given")
        if result["low_confidence"]:
            detail += f"; low confidence (< {clf.config.get('low_confidence_threshold', 0.7):.2f})"
        second = result["top_k"][1]
        cases.append(_case(
            path.name, passed, detail,
            true_class=exp, true_label=clf.labels[exp] if exp is not None else None,
            predicted=result["class_id"], label=result["label"], confidence=result["confidence"],
            low_confidence=result["low_confidence"],
            second=f"{second['class_id']} {second['label']} ({second['probability']:.3f})",
            ms=result["inference_ms"], thumb=thumbnail(image)))
    return cases


def _png(size, colour=(200, 30, 30)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, colour).save(buf, format="PNG")
    return buf.getvalue()


INVALID_INPUTS = [
    ("notes.txt", b"this is a text file, not an image", "Wrong file type"),
    ("empty.png", b"", "Empty file"),
    ("corrupt.jpg", b"\xff\xd8\xff\xe0 definitely not a jpeg", "Corrupt image"),
    ("tiny.png", _png((4, 4)), "Image too small (4x4 px)"),
    ("no_extension", _png((48, 48)), "File without extension"),
]


def run_invalid(clf: TrafficSignClassifier) -> list[dict]:
    cases = []
    for fname, data, what in INVALID_INPUTS:
        try:
            load_image(data, fname)
            cases.append(_case(fname, False, f"{what}: accepted, but it should have been rejected", input=what))
        except InvalidInputError as err:
            cases.append(_case(fname, True, str(err), input=what, message=str(err)))
        except Exception as err:  # a crash is a failure
            cases.append(_case(fname, False, f"{what}: crashed with {type(err).__name__}", input=what))
    return cases


def run_timing(clf: TrafficSignClassifier, runs: int = 50) -> list[dict]:
    path = sorted((PARITY_DIR / "inputs").glob("*.png"))[0]
    image = load_image(path.read_bytes(), path.name)
    for _ in range(5):  # warm-up
        clf.probabilities(image)
    times = []
    for _ in range(runs):
        t = time.perf_counter()
        clf.probabilities(image)
        times.append((time.perf_counter() - t) * 1000)
    ordered = sorted(times)
    median = statistics.median(ordered)
    p95 = ordered[max(0, int(0.95 * len(ordered)) - 1)]
    return [_case(
        f"{runs} predictions on {path.name}", median < TIMING_LIMIT_MS,
        f"median {median:.1f} ms, mean {statistics.mean(times):.1f} ms, 95th pct {p95:.1f} ms "
        f"(limit {TIMING_LIMIT_MS} ms)",
        runs=runs, times_ms=[round(t, 2) for t in times], median_ms=round(median, 2),
        mean_ms=round(statistics.mean(times), 2), p95_ms=round(p95, 2), min_ms=round(ordered[0], 2))]


RUNNERS = {"parity": run_parity, "unseen": run_unseen, "invalid": run_invalid, "timing": run_timing}


def run_suite(name: str, clf: TrafficSignClassifier) -> dict:
    if name not in RUNNERS:
        raise KeyError(name)
    start = time.perf_counter()
    cases = RUNNERS[name](clf)
    return {
        "suite": name,
        "cases": cases,
        "passed": sum(c["passed"] for c in cases),
        "failed": sum(not c["passed"] for c in cases),
        "duration_ms": round((time.perf_counter() - start) * 1000, 1),
    }
