"""Run every Milestone 3 check and save the evidence in results/.

    python scripts/run_all_checks.py

Writes
  results/tests.txt        pytest: valid and invalid inputs
  results/parity.txt       notebook vs app probabilities, to 3 decimal places
  results/unseen.txt       predictions for the images in unseen/
  results/timing.txt       time for one prediction on this machine's CPU
  results/summary.md       one table with the outcome of each check
"""
import datetime
import platform
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"

CHECKS = [
    ("tests", "Invalid and valid inputs (pytest)", [sys.executable, "-m", "pytest", "-v", "tests"]),
    ("parity", "Parity: notebook vs app", [sys.executable, "scripts/parity_check.py"]),
    ("unseen", "Unseen inputs (not from GTSRB)", [sys.executable, "scripts/run_unseen.py"]),
    ("timing", "CPU time for one prediction", [sys.executable, "scripts/time_inference.py"]),
]


def main():
    RESULTS.mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    rows = []
    for key, title, cmd in CHECKS:
        print(f"\n=== {title} ===")
        proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        output = proc.stdout + (("\n" + proc.stderr) if proc.stderr.strip() else "")
        print(output)
        header = f"# {title}\n# Command: {' '.join(Path(c).name if i == 0 else c for i, c in enumerate(cmd))}\n# Run: {stamp}\n\n"
        (RESULTS / f"{key}.txt").write_text(header + output, encoding="utf-8")
        rows.append((title, "passed" if proc.returncode == 0 else f"FAILED (exit code {proc.returncode})", f"{key}.txt"))

    lines = [
        "# Milestone 3 testing evidence",
        "",
        f"Run on {stamp} | {platform.system()} {platform.release()} | {platform.processor() or platform.machine()} | Python {platform.python_version()}",
        "",
        "| Check | Outcome | Full output |",
        "|---|---|---|",
    ] + [f"| {t} | {o} | [{f}]({f}) |" for t, o, f in rows]
    (RESULTS / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\nSaved results/summary.md and one .txt file per check.")
    sys.exit(0 if all(o == "passed" for _, o, _ in rows) else 1)


if __name__ == "__main__":
    main()
