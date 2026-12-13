"""Flask blueprint: the single-page application for Weather-Robust Traffic Sign Recognition.

  GET  /                             the application: classify images and run the tests
  GET  /api/dashboard/info           model details and test-input counts
  POST /api/dashboard/run/<suite>    run parity | unseen | invalid | timing
  GET  /dashboard, /signal           old addresses, redirect to /

Single predictions use POST /api/predict (app.py).
"""
from flask import Blueprint, current_app, jsonify, redirect, render_template, url_for

import evaluation

dashboard_bp = Blueprint("dashboard", __name__)


@dashboard_bp.get("/")
def page():
    return render_template("dashboard.html", cfg=current_app.config["CLASSIFIER"].config,
                           purpose=current_app.config.get("PURPOSE", ""))


@dashboard_bp.get("/dashboard")
@dashboard_bp.get("/signal")
def old_address():
    return redirect(url_for("dashboard.page"))


@dashboard_bp.get("/api/dashboard/info")
def info():
    clf = current_app.config["CLASSIFIER"]
    unseen = [p for p in evaluation.UNSEEN_DIR.iterdir()
              if p.is_file() and p.suffix.lower() not in {".md", ".json"}]
    parity = list((evaluation.PARITY_DIR / "inputs").glob("*.png"))
    return jsonify({
        "config": clf.config,
        "labels": clf.labels,
        "counts": {"parity": len(parity), "unseen": len(unseen),
                   "invalid": len(evaluation.INVALID_INPUTS), "timing": 1},
    })


@dashboard_bp.post("/api/dashboard/run/<suite>")
def run(suite):
    if suite not in evaluation.SUITES:
        return jsonify({"error": f"Unknown test suite '{suite}'. Use one of: {', '.join(evaluation.SUITES)}."}), 404
    try:
        return jsonify(evaluation.run_suite(suite, current_app.config["CLASSIFIER"]))
    except FileNotFoundError as err:
        return jsonify({"error": f"Test input missing: {err}"}), 500
