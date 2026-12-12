"""Tests for the traffic signal controller and its API (fake clock: no waiting)."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from flask import Flask  # noqa: E402

from signal_controller import DURATIONS, SignalController, SignalError  # noqa: E402
from signal_dashboard import signal_bp  # noqa: E402


class FakeClock:
    def __init__(self):
        self.t = 1000.0
    def __call__(self):
        return self.t
    def advance(self, s):
        self.t += s


@pytest.fixture
def ctl():
    return SignalController(clock=FakeClock())


def test_full_cycle_red_green_yellow_red(ctl):
    ctl.start()
    seen = []
    for _ in range(int(sum(DURATIONS.values())) * 10 + 1):
        ctl.clock.advance(0.1)
        ctl.tick()
        if not seen or seen[-1] != ctl.light:
            seen.append(ctl.light)
    assert seen == ["RED", "GREEN", "YELLOW", "RED"]
    r = ctl.report()
    assert r["cycles"] == 1 and r["total"] == 3 and r["failed"] == 0 and r["verdict"] == "PASS"


def test_countdown_and_durations(ctl):
    ctl.start()
    ctl.clock.advance(4)
    assert ctl.state()["remaining"] == pytest.approx(6.0)
    ctl.clock.advance(6)            # RED done -> GREEN
    s = ctl.state()
    assert s["light"] == "GREEN" and s["remaining"] == pytest.approx(10.0)
    ctl.clock.advance(10)           # GREEN done -> YELLOW (3 s)
    assert ctl.state()["remaining"] == pytest.approx(3.0)


def test_slow_controller_fails_response_check(ctl):
    ctl.start()
    ctl.clock.advance(11.5)         # switch noticed 1.5 s late
    ctl.tick()
    case = ctl.cases[-1]
    assert case.checks["sequence"]["passed"] and case.checks["duration"]["passed"]
    assert not case.checks["response"]["passed"] and not case.passed


def test_invalid_manual_transition_is_recorded_as_failure(ctl):
    ctl.manual("GREEN")             # RED -> GREEN  valid
    ctl.manual("RED")               # GREEN -> RED  invalid (must go through YELLOW)
    assert [c.passed for c in ctl.cases] == [True, False]
    assert ctl.report()["verdict"] == "FAIL"


def test_manual_locked_while_auto_runs(ctl):
    ctl.start()
    with pytest.raises(SignalError) as e:
        ctl.manual("GREEN")
    assert e.value.status == 409


def test_stop_and_reset(ctl):
    ctl.start(); ctl.clock.advance(10); ctl.tick()
    report = ctl.stop()
    assert report["total"] == 1 and ctl.mode == "idle"
    ctl.reset()
    assert ctl.light == "RED" and ctl.report()["total"] == 0 and ctl.cycles == 0


@pytest.fixture
def client():
    app = Flask(__name__, template_folder=str(Path(__file__).resolve().parents[1] / "templates"))
    app.register_blueprint(signal_bp)
    return app.test_client()


def test_api_flow_and_errors(client):
    assert client.get("/signal").status_code == 200
    assert client.post("/api/signal/manual", json={"light": "PURPLE"}).status_code == 400
    assert client.post("/api/signal/manual", data="x").status_code == 400
    assert client.post("/api/signal/stop").status_code == 409
    assert client.post("/api/signal/start").status_code == 200
    assert client.post("/api/signal/start").status_code == 409
    assert client.post("/api/signal/manual", json={"light": "GREEN"}).status_code == 409
    s = client.get("/api/signal/state?since=0").get_json()
    assert s["mode"] == "auto" and s["light"] == "RED" and s["events"]
    assert client.get("/api/signal/state?since=abc").status_code == 400
    assert client.post("/api/signal/stop").get_json()["report"]["verdict"] in {"NO TESTS", "PASS", "FAIL"}
    assert client.post("/api/signal/reset").status_code == 200
