"""Classify every image in unseen/ (images NOT from GTSRB) and print a results table.

Put at least three of your own images in unseen/ (your own photos, or public-domain
sign images, cropped so the sign fills the frame). Name them by what they show,
e.g. stop_sign_photo.jpg, so the table is easy to read in the report.

    python scripts/run_unseen.py
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from inference import ALLOWED_EXTENSIONS, InvalidInputError, TrafficSignClassifier, load_image  # noqa: E402


def main():
    clf = TrafficSignClassifier()
    files = sorted(p for p in (ROOT / "unseen").iterdir() if p.is_file() and not p.name.startswith(".") and p.suffix.lower() not in {".md", ".json"})
    if not files:
        print("No files in unseen/. Add at least three images that are not from GTSRB.")
        return
    print(f"{'File':<34}{'Prediction':<42}{'Conf.':>7}  2nd choice")
    print("-" * 110)
    for p in files:
        try:
            r = clf.predict(load_image(p.read_bytes(), p.name), top_k=2)
        except InvalidInputError as err:
            print(f"{p.name:<34}REJECTED: {err}")
            continue
        second = r["top_k"][1]
        flag = "  (low confidence)" if r["low_confidence"] else ""
        prediction = f"{r['class_id']} {r['label']}"
        print(f"{p.name:<34}{prediction:<42}{r['confidence']:>7.3f}  "
              f"{second['class_id']} {second['label']} ({second['probability']:.3f}){flag}")


if __name__ == "__main__":
    main()
