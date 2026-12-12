# Testing evidence

This folder holds the Milestone 3 testing evidence. It is filled by one command, run on the laptop from the repository folder:

```bash
python scripts/run_all_checks.py
```

| File | What it shows |
|---|---|
| `summary.md` | one table with the outcome of every check, plus the machine it ran on |
| `tests.txt` | `pytest` output: valid images work; wrong file type, empty, corrupt, truncated, tiny, missing and oversized uploads get a message instead of a crash |
| `parity.txt` | the same 3 validation images give the same probabilities in the notebook and in the app, to 3 decimal places |
| `unseen.txt` | predictions for the images in `unseen/` (not from GTSRB) |
| `timing.txt` | time for one prediction on the laptop CPU (median of 100 runs after warm-up) |

Screenshots of the interface (an input and a result) are saved here as `screenshot_input.png` and `screenshot_result.png`.
