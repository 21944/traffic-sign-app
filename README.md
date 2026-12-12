# Weather-Robust Traffic Sign Recognition — Web Application

Deep Learning Applications · Milestone 3 · Venkateswaramma Cherukumalli (A00104996)

A small Flask application that serves the fine-tuned **ResNet-18** traffic-sign classifier trained in Milestone 2 on the German Traffic Sign Recognition Benchmark (GTSRB, 43 classes). Upload a cropped image of a sign, and the app returns the predicted class, its confidence, the top 5 classes and a statement of what the system is for.

> **Research prototype.** It classifies one already-cropped image of a German traffic sign into one of 43 classes. It always answers with one of those classes, even for images that are not signs, and it must not be used for real driving decisions.

![Design](docs/architecture.svg)

## Repository layout

| Path | What lives there |
|---|---|
| `app.py` | Flask routes only (HTTP in, HTML/JSON out). No PyTorch code. |
| `inference.py` | Input validation, preprocessing identical to the notebook's `eval_transform`, model loading and prediction. |
| `templates/`, `static/` | The web pages and their stylesheet. |
| `model/` | Artefacts exported from Colab: `resnet18_gtsrb.pt` (weights), `config.json`, `labels.json`. |
| `parity/` | Three validation images and the notebook's probabilities for them (`notebook_probs.json`). |
| `unseen/` | Images that are **not** from GTSRB, used to test the app on new inputs. |
| `scripts/` | `run_all_checks.py` (runs everything below and saves it in `results/`), `parity_check.py`, `time_inference.py`, `run_unseen.py`. |
| `tests/` | `pytest` tests for valid and invalid inputs. |
| `notebooks/` | `Milestone3_Export.ipynb`: Colab notebook that re-creates the selected Milestone 2 model (same split, seed and settings) and exports the artefacts. The Milestone 2 notebook itself is unchanged. |
| `results/` | Testing evidence written by `scripts/run_all_checks.py` (tests, parity, unseen inputs, CPU timing, summary) and the interface screenshots. |
| `Start Traffic Sign App.bat`, `start_app.ps1`, `stop_app.ps1`, `Stop Traffic Sign App.bat` | Windows one-click launcher: first run creates `.venv` and installs packages, then starts the app and opens the browser. |
| `.devcontainer/` | GitHub Codespaces setup, so the app can be run in the browser without installing anything. |
| `signal_controller.py`, `signal_dashboard.py`, `templates/signal.html`, `static/signal.*` | Traffic Signal Testing Dashboard (see below): state machine + test validator, Flask routes, and the single dark-theme page. |

## 1. Export the model from Colab (once)

1. Open `notebooks/Milestone3_Export.ipynb` in Colab: [open in Colab](https://colab.research.google.com/github/21944/traffic-sign-app/blob/main/notebooks/Milestone3_Export.ipynb), then select **Runtime → Change runtime type → T4 GPU**.
2. Run **Runtime → Run all** (about 5 minutes). It downloads `milestone3_export.zip`.
3. Unzip it into this repository so that `model/` and `parity/` are filled in.

## 2. How to run it

Requires Python 3.10 or newer.

**Windows, one click:** double-click `Start Traffic Sign App.bat`. The first run creates `.venv` and installs the packages (a few minutes); after that it starts in seconds and opens the browser. Double-click `Stop Traffic Sign App.bat` to stop it.

**GitHub Codespaces (no installation):** on the repository page choose **Code → Codespaces → Create codespace on main**, wait for the setup to finish, then run `python app.py` in the terminal and open the forwarded port 5000.

**Manual, any operating system:**

**macOS / Linux**
```bash
git clone https://github.com/21944/traffic-sign-app.git
cd traffic-sign-app
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

**Windows (PowerShell)**
```powershell
git clone https://github.com/21944/traffic-sign-app.git
cd traffic-sign-app
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

Then open **http://127.0.0.1:5000** in a browser.

## 3. Testing

One command runs every check and saves the evidence in `results/`:

```bash
python scripts/run_all_checks.py
```

Or run them one by one:

```bash
python -m pytest -v                 # valid and invalid inputs (wrong type, empty, corrupt, tiny, too large)
python scripts/parity_check.py      # notebook vs app probabilities on the same 3 images, to 3 decimal places
python scripts/run_unseen.py        # predictions for every image in unseen/
python scripts/time_inference.py    # time for one prediction on this machine's CPU
```

`parity_check.py` sends the images through the real `/api/predict` route. To check against a running server instead, start `python app.py` in one terminal and run `python scripts/parity_check.py --url http://127.0.0.1:5000` in another.

## Traffic Signal Testing Dashboard

A second, single-page tool in the same Flask app: **http://127.0.0.1:5000/signal** (started by the same `python app.py`).

- **Simulator:** a vertical traffic light cycling RED (10 s) → GREEN (10 s) → YELLOW (3 s) → RED, with a live countdown.
- **Controls:** Start, Stop and Reset; manual Red / Yellow / Green buttons, locked while the automatic test runs so manual and automatic control never conflict.
- **Testing:** every transition is a test case with three checks — correct sequence, correct duration (±0.25 s) and controller response time (≤ 1000 ms). Manual changes are checked too, so skipping YELLOW (GREEN → RED) is recorded as a failure.
- **Statistics, activity log and final report:** cycles, passed/failed tests, average response time, a colour-coded log with timestamps, and a PASS/FAIL report when the test is stopped.

The timing logic runs in Python (`signal_controller.py`); the page polls `GET /api/signal/state` and sends `POST /api/signal/start|stop|reset|manual`. Invalid requests return a JSON error (400) and conflicting ones (e.g. manual control during an automatic test) return 409. Tests: `python -m pytest tests/test_signal.py -v`.

## JSON API

```bash
curl -F "image=@parity/inputs/<one-of-the-parity-images>.png" http://127.0.0.1:5000/api/predict
```
Returns `class_id`, `label`, `confidence`, `low_confidence`, `top_k`, all 43 `probabilities` and `inference_ms`. Invalid input returns HTTP 400 (or 413 for files over 5 MB) with an `error` message.

## Data and references

GTSRB: Stallkamp, J. et al. (2011). The German Traffic Sign Recognition Benchmark: A multi-class classification competition. IJCNN. The dataset itself is not included in this repository.
