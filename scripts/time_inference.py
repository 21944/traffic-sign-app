"""Time one prediction on this machine's CPU.

Measures the full path a user waits for inside the inference module:
preprocessing (resize, tensor, normalise) + forward pass + softmax.
Model loading is timed separately because it happens once at start-up.

    python scripts/time_inference.py [image_path] [--runs 100]
"""
import argparse
import platform
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import torch  # noqa: E402
from PIL import Image  # noqa: E402

from inference import TrafficSignClassifier  # noqa: E402


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("image", nargs="?", help="image to time (default: first parity input)")
    parser.add_argument("--runs", type=int, default=100)
    args = parser.parse_args()

    image_path = Path(args.image) if args.image else sorted((ROOT / "parity" / "inputs").glob("*.png"))[0]
    image = Image.open(image_path).convert("RGB")

    t0 = time.perf_counter()
    clf = TrafficSignClassifier(device="cpu")
    load_s = time.perf_counter() - t0

    for _ in range(10):  # warm-up: first calls are slower (memory allocation, kernel selection)
        clf.probabilities(image)

    times = []
    for _ in range(args.runs):
        t = time.perf_counter()
        clf.probabilities(image)
        times.append((time.perf_counter() - t) * 1000)
    times.sort()

    print(f"Machine       : {platform.system()} {platform.release()} | {platform.processor() or platform.machine()}")
    print(f"Python/Torch  : {platform.python_version()} / {torch.__version__} | CPU threads: {torch.get_num_threads()}")
    print(f"Image         : {image_path.name} ({image.size[0]}x{image.size[1]} px)")
    print(f"Model load    : {load_s:.2f} s (once, at app start-up)")
    print(f"Prediction    : median {statistics.median(times):.1f} ms | mean {statistics.mean(times):.1f} ms | "
          f"95th pct {times[int(0.95 * len(times)) - 1]:.1f} ms | min {times[0]:.1f} ms  ({args.runs} runs)")


if __name__ == "__main__":
    main()
