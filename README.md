# Weather-Robust Traffic Sign Recognition — Web Application

Deep Learning Applications · Milestone 3 · Venkateswaramma Cherukumalli (A00104996)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/21944/traffic-sign-app?quickstart=1)

Click the button to run the app in your browser, with nothing to install. The Codespace installs the packages (a few minutes the first time), starts the app by itself and opens it in a new tab. If the tab does not open, use the **Ports** tab → port 5000 → globe icon.

A small Flask application that serves the fine-tuned **ResNet-18** traffic-sign classifier trained in Milestone 2 on the German Traffic Sign Recognition Benchmark (GTSRB, 43 classes). Everything happens on one page: upload a cropped image of a sign to get the predicted class, its confidence and the top 5 classes, set the confidence threshold with a slider, and see the model tests (parity, unseen signs, invalid input, CPU timing), which run automatically when the page opens.

> **Research prototype.** It classifies one already-cropped image of a German traffic sign into one of 43 classes. It always answers with one of those classes, even for images that are not signs, and it must not be used for real driving decisions.

![Design](docs/architecture.svg)

## Repository layout

| Path | What lives there |
|---|---|
| `app.py` | Flask routes only (HTTP in, JSON out). No PyTorch code. |
| `inference.py` | Input validation, preprocessing identical to the notebook's `eval_transform`, model loading and prediction. |
| `templates/dashboard.html`, `static/dashboard.*`, `static/scene.js` | The single-page interface (HTML, CSS, JavaScript) and the animated weather scene in its header. |
| `model/` | Artefacts exported from Colab: `resnet18_gtsrb.pt` (weights), `config.json`, `labels.json`. |
| `parity/` | Three validation images and the notebook's probabilities for them (`notebook_probs.json`). |
| `unseen/` | Images that are **not** from GTSRB, used to test the app on new inputs. |
| `scripts/` | `run_all_checks.py` (runs everything below and saves it in `results/`), `parity_check.py`, `time_inference.py`, `run_unseen.py`. |
| `tests/` | `pytest` tests for valid and invalid inputs. |
| `notebooks/` | `Milestone3_Export.ipynb`: Colab notebook that re-creates the selected Milestone 2 model (same split, seed and settings) and exports the artefacts. The Milestone 2 notebook itself is unchanged. |
| `results/` | Testing evidence written by `scripts/run_all_checks.py` (tests, parity, unseen inputs, CPU timing, summary) and the interface screenshots. |
| `Start Traffic Sign App.bat`, `start_app.ps1`, `stop_app.ps1`, `Stop Traffic Sign App.bat` | Windows one-click launcher: first run creates `.venv` and installs packages, then starts the app and opens the browser. |
| `.devcontainer/` | GitHub Codespaces setup, so the app can be run in the browser without installing anything. |
| `evaluation.py`, `dashboard.py` | The four test suites (no Flask code) and the routes for the page and the test API. |

## 1. Export the model from Colab (once)

1. Open `notebooks/Milestone3_Export.ipynb` in Colab: [open in Colab](https://colab.research.google.com/github/21944/traffic-sign-app/blob/main/notebooks/Milestone3_Export.ipynb), then select **Runtime → Change runtime type → T4 GPU**.
2. Run **Runtime → Run all** (about 5 minutes). It downloads `milestone3_export.zip`.
3. Unzip it into this repository so that `model/` and `parity/` are filled in.

## 2. How to run it

Requires Python 3.10 or newer.

**Windows, one click:** double-click `Start Traffic Sign App.bat`. The first run creates `.venv` and installs the packages (a few minutes); after that it starts in seconds and opens the browser. Double-click `Stop Traffic Sign App.bat` to stop it.

**GitHub Codespaces (no installation):** click **Open in GitHub Codespaces** at the top of this page. The app starts automatically (`.devcontainer/devcontainer.json` runs `python app.py` each time you open the Codespace) and the page opens on port 5000. If a tab does not open, use **Ports → 5000 → globe icon**.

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

## The application page

Opening **http://127.0.0.1:5000** shows the whole application on one dark-theme page:

- **Live status:** the header shows whether the server is online and its response time, checked every 5 seconds.
- **Classify a sign:** drop in or browse for a cropped sign image. The predicted class, confidence, decision (Confident or Uncertain) and top 5 classes appear immediately. Invalid files are rejected with a message.
- **Confidence threshold slider (0.50–0.99, default 0.70):** predictions below it are marked **Uncertain**. Moving it instantly updates the current result, the recent predictions, the test table, the confidence chart (dashed line) and the report.
- **Recent predictions:** the last 20 images classified in this session.
- **Model tests:** these run automatically when the page opens, and can be re-run as a group or one at a time.
  - **Parity:** the 3 images in `parity/inputs/`; the app's 43 probabilities must equal the notebook's (`parity/notebook_probs.json`) to 3 decimal places.
  - **Unseen signs:** every image in `unseen/` (not from GTSRB); the expected class for each is in `unseen/expected.json`.
  - **Invalid input:** wrong file type, empty file, corrupt image, 4×4 px image and a file with no extension must each be rejected with a message, never a crash.
  - **CPU timing:** 50 predictions; the median must be under 1000 ms.
- **Results:** a test table with thumbnails, confidence and CPU-time charts, a PASS/FAIL report you can export as JSON, and an activity log.

Routes: `GET /` (the page), `POST /api/predict`, `GET /health`, `GET /api/dashboard/info`, `POST /api/dashboard/run/<parity|unseen|invalid|timing>`. The old addresses `/dashboard` and `/signal` redirect to `/`. Tests: `python -m pytest -v`.

## JSON API

```bash
curl -F "image=@parity/inputs/<one-of-the-parity-images>.png" http://127.0.0.1:5000/api/predict
```
Returns `class_id`, `label`, `confidence`, `low_confidence`, `top_k`, all 43 `probabilities` and `inference_ms`. Invalid input returns HTTP 400 (or 413 for files over 5 MB) with an `error` message.

## Data and references

GTSRB: Stallkamp, J. et al. (2011). The German Traffic Sign Recognition Benchmark: A multi-class classification competition. IJCNN. The dataset itself is not included in this repository.
