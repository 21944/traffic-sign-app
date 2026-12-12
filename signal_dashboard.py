"""Flask blueprint for the Traffic Signal Testing Dashboard (one page at /signal).

Routes
  GET  /signal                    the dashboard page
  GET  /api/signal/state?since=N  current light, countdown, stats and new log events
  POST /api/signal/start          start the automatic test
  POST /api/signal/stop           stop and return the final report
  POST /api/signal/reset          reset the simulation
  POST /api/signal/manual         body {"light": "RED" | "YELLOW" | "GREEN"}
"""
from flask import Blueprint, current_app, jsonify, render_template, request

from signal_controller import SignalController, SignalError

signal_bp = Blueprint("signal", __name__)


def controller() -> SignalController:
    ext = current_app.extensions
    if "signal_controller" not in ext:
        ext["signal_controller"] = SignalController()
    return ext["signal_controller"]


@signal_bp.errorhandler(SignalError)
def _signal_error(err):
    return jsonify({"error": str(err)}), err.status


@signal_bp.get("/signal")
def dashboard():
    return render_template("signal.html")


@signal_bp.get("/api/signal/state")
def state():
    try:
        since = int(request.args.get("since", 0))
    except ValueError:
        raise SignalError("'since' must be an integer.")
    return jsonify(controller().state(since))


@signal_bp.post("/api/signal/start")
def start():
    controller().start()
    return jsonify({"ok": True})


@signal_bp.post("/api/signal/stop")
def stop():
    return jsonify({"ok": True, "report": controller().stop()})


@signal_bp.post("/api/signal/reset")
def reset():
    controller().reset()
    return jsonify({"ok": True})


@signal_bp.post("/api/signal/manual")
def manual():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise SignalError("Send JSON like {\"light\": \"GREEN\"}.")
    controller().manual(body.get("light"))
    return jsonify({"ok": True})
