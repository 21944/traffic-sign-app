"""Parity check: do the notebook and the application give the same probabilities?

Sends each image in parity/inputs/ through the real Flask route (/api/predict),
compares the returned probabilities with parity/notebook_probs.json (written by
the Colab export cell) and reports agreement to 3 decimal places.

    python scripts/parity_check.py            # through Flask test client (no server needed)
    python scripts/parity_check.py --url http://127.0.0.1:5000   # against a running server
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

DECIMALS = 3


def app_probabilities(image_path: Path, url: str | None):
    if url:
        import requests
        with open(image_path, "rb") as f:
            r = requests.post(f"{url.rstrip('/')}/api/predict", files={"image": (image_path.name, f)})
        r.raise_for_status()
        return r.json()["probabilities"]
    from app import create_app
    global _client
    if "_client" not in globals():
        _client = create_app().test_client()
    with open(image_path, "rb") as f:
        r = _client.post("/api/predict", data={"image": (f, image_path.name)}, content_type="multipart/form-data")
    assert r.status_code == 200, r.get_json()
    return r.get_json()["probabilities"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", help="base URL of a running app; default uses the Flask test client")
    args = parser.parse_args()

    reference = json.loads((ROOT / "parity" / "notebook_probs.json").read_text())
    all_ok = True
    print(f"{'Image':<28}{'True':>5}  {'Class':>5} {'Notebook':>9} {'App':>9} {'|diff|':>9}  Match@{DECIMALS}dp")
    print("-" * 82)
    for fname, ref in reference.items():
        nb = ref["probabilities"]
        app = app_probabilities(ROOT / "parity" / "inputs" / fname, args.url)
        max_diff = max(abs(a - b) for a, b in zip(nb, app))
        all_match = all(round(a, DECIMALS) == round(b, DECIMALS) for a, b in zip(nb, app))
        all_ok &= all_match
        top3 = sorted(range(len(nb)), key=lambda c: -nb[c])[:3]
        for rank, c in enumerate(top3):
            name = fname if rank == 0 else ""
            true = str(ref["true_class"]) if rank == 0 else ""
            print(f"{name:<28}{true:>5}  {c:>5} {nb[c]:>9.4f} {app[c]:>9.4f} {abs(nb[c]-app[c]):>9.2e}  "
                  f"{'yes' if round(nb[c], DECIMALS) == round(app[c], DECIMALS) else 'NO'}")
        print(f"{'':<28}all 43 classes: max |diff| = {max_diff:.2e}, all equal to {DECIMALS} dp: {'yes' if all_match else 'NO'}")
        print("-" * 82)
    print("PARITY PASSED" if all_ok else "PARITY FAILED")
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
