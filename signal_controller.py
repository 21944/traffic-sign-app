"""Traffic signal state machine and test validator (no Flask code).

Sequence: RED -> GREEN -> YELLOW -> RED, with RED 10 s, GREEN 10 s, YELLOW 3 s.
The controller is driven by a clock function, so the same code runs live in the
dashboard and instantly in the tests (with a fake clock).

Every transition is recorded as a test case with three checks:
  * sequence  - the new light is the legal successor of the old one
  * duration  - an automatic phase lasted its configured time (+/- tolerance)
  * response  - the controller switched within RESPONSE_LIMIT_MS of the due time
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

SEQUENCE = ["RED", "GREEN", "YELLOW"]
DURATIONS = {"RED": 10.0, "GREEN": 10.0, "YELLOW": 3.0}
NEXT = {"RED": "GREEN", "GREEN": "YELLOW", "YELLOW": "RED"}
DURATION_TOLERANCE_S = 0.25
RESPONSE_LIMIT_MS = 1000.0
MAX_LOG = 300


class SignalError(Exception):
    """A request the controller refuses; the message is shown to the user; status is the HTTP code."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


@dataclass
class TestCase:
    id: int
    time: float
    source: str            # "auto" or "manual"
    from_light: str | None
    to_light: str
    expected: str | None
    duration: float | None
    response_ms: float | None
    checks: dict = field(default_factory=dict)

    @property
    def passed(self) -> bool:
        return all(c["passed"] for c in self.checks.values())

    def as_dict(self) -> dict:
        return {
            "id": self.id, "time": self.time, "source": self.source,
            "from": self.from_light, "to": self.to_light, "expected": self.expected,
            "duration": None if self.duration is None else round(self.duration, 2),
            "response_ms": None if self.response_ms is None else round(self.response_ms, 1),
            "checks": self.checks, "passed": self.passed,
        }


class SignalController:
    def __init__(self, clock=time.time):
        self.clock = clock
        self.lock = threading.Lock()
        self.reset()

    # ------------------------------------------------------------------ state
    def reset(self):
        with getattr(self, "lock", threading.Lock()):
            self.mode = "idle"          # idle | auto | manual
            self.light = "RED"
            self.phase_start = self.clock()
            self.cycles = 0
            self.cases: list[TestCase] = []
            self.events: list[dict] = []
            self.next_id = 1
            self._event("system", "Simulation reset. Signal set to RED, waiting for a test to start.")

    def _event(self, kind, message, case=None):
        self.events.append({"id": self.next_id, "time": self.clock(), "kind": kind,
                            "light": self.light, "message": message,
                            "case": case.as_dict() if case else None})
        self.next_id += 1
        del self.events[:-MAX_LOG]

    def _record(self, source, new_light, duration, response_ms, at):
        expected = NEXT[self.light]
        checks = {"sequence": {"passed": new_light == expected,
                               "detail": f"{self.light} -> {new_light} (expected {expected})"}}
        if source == "auto":
            ok = abs(duration - DURATIONS[self.light]) <= DURATION_TOLERANCE_S
            checks["duration"] = {"passed": ok, "detail": f"{self.light} lasted {duration:.2f} s (configured {DURATIONS[self.light]:.0f} s)"}
            checks["response"] = {"passed": response_ms <= RESPONSE_LIMIT_MS, "detail": f"switched {response_ms:.0f} ms after due time (limit {RESPONSE_LIMIT_MS:.0f} ms)"}
        case = TestCase(len(self.cases) + 1, at, source, self.light, new_light, expected, duration, response_ms, checks)
        self.cases.append(case)
        old = self.light
        if old == "YELLOW" and new_light == "RED" and source == "auto":
            self.cycles += 1
        self.light, self.phase_start = new_light, at
        verdict = "PASS" if case.passed else "FAIL"
        self._event("transition", f"{source.upper()} {old} -> {new_light}: {verdict}", case)

    def tick(self):
        """Advance automatic phases that are due (called on every request)."""
        with self.lock:
            if self.mode != "auto":
                return
            now = self.clock()
            while now - self.phase_start >= DURATIONS[self.light]:
                due = self.phase_start + DURATIONS[self.light]
                self._record("auto", NEXT[self.light], due - self.phase_start, (now - due) * 1000, due)

    # --------------------------------------------------------------- commands
    def start(self):
        with self.lock:
            if self.mode == "auto":
                raise SignalError("The automatic test is already running.", 409)
            self.mode, self.phase_start = "auto", self.clock()
            self._event("system", f"Automatic test started at {self.light}.")

    def stop(self):
        with self.lock:
            if self.mode == "idle":
                raise SignalError("Nothing is running.", 409)
            self.mode = "idle"
            self._event("system", "Test stopped. Final report generated.")
            return self.report()

    def manual(self, light: str):
        light = (light or "").upper()
        if light not in DURATIONS:
            raise SignalError(f"Unknown light '{light}'. Use RED, YELLOW or GREEN.", 400)
        with self.lock:
            if self.mode == "auto":
                raise SignalError("Manual control is locked while the automatic test runs. Stop the test first.", 409)
            if light == self.light:
                raise SignalError(f"The signal is already {light}.", 409)
            self.mode = "manual"
            self._record("manual", light, None, None, self.clock())

    # ------------------------------------------------------------------ views
    def remaining(self) -> float | None:
        if self.mode != "auto":
            return None
        return max(0.0, DURATIONS[self.light] - (self.clock() - self.phase_start))

    def report(self) -> dict:
        total = len(self.cases)
        passed = sum(c.passed for c in self.cases)
        responses = [c.response_ms for c in self.cases if c.response_ms is not None]
        check_totals = {}
        for c in self.cases:
            for name, chk in c.checks.items():
                t = check_totals.setdefault(name, {"passed": 0, "failed": 0})
                t["passed" if chk["passed"] else "failed"] += 1
        return {
            "total": total, "passed": passed, "failed": total - passed, "cycles": self.cycles,
            "pass_rate": round(100 * passed / total, 1) if total else None,
            "avg_response_ms": round(sum(responses) / len(responses), 1) if responses else None,
            "checks": check_totals,
            "verdict": "NO TESTS" if total == 0 else ("PASS" if passed == total else "FAIL"),
            "failures": [c.as_dict() for c in self.cases if not c.passed][-10:],
        }

    def state(self, since: int = 0) -> dict:
        self.tick()
        with self.lock:
            rem = self.remaining()
            return {
                "mode": self.mode, "light": self.light,
                "remaining": None if rem is None else round(rem, 2),
                "durations": DURATIONS, "sequence": SEQUENCE,
                "stats": self.report(),
                "response_series": [c.response_ms for c in self.cases if c.response_ms is not None][-30:],
                "events": [e for e in self.events if e["id"] > since],
                "server_time": self.clock(),
            }
