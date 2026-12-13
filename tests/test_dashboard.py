"""Tests for the Testing Dashboard and the four test suites.

    python -m pytest tests/test_dashboard.py -v
"""
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def test_application_is_the_home_page(client):
    r = client.get("/")
    assert r.status_code == 200
    assert b"Weather-Robust Traffic Sign Recognition" in r.data and b'id="threshold"' in r.data


@pytest.mark.parametrize("old", ["/dashboard", "/signal"])
def test_old_addresses_redirect_home(client, old):
    r = client.get(old)
    assert r.status_code == 302 and r.headers["Location"].endswith("/")


def test_info(client):
    info = client.get("/api/dashboard/info").get_json()
    assert info["config"]["num_classes"] == 43 and len(info["labels"]) == 43
    assert info["counts"]["parity"] == 3 and info["counts"]["unseen"] >= 3 and info["counts"]["invalid"] >= 1


@pytest.mark.parametrize("suite", ["parity", "unseen", "invalid"])
def test_suite_passes(client, suite):
    r = client.post(f"/api/dashboard/run/{suite}")
    data = r.get_json()
    assert r.status_code == 200
    assert data["failed"] == 0, [c for c in data["cases"] if not c["passed"]]


def test_parity_to_three_decimals(client):
    cases = client.post("/api/dashboard/run/parity").get_json()["cases"]
    assert len(cases) == 3 and all(c["max_diff"] < 5e-4 for c in cases)


def test_invalid_inputs_get_messages(client):
    cases = client.post("/api/dashboard/run/invalid").get_json()["cases"]
    assert all(c["message"] for c in cases)


def test_timing(client):
    case = client.post("/api/dashboard/run/timing").get_json()["cases"][0]
    assert case["passed"] and len(case["times_ms"]) == case["runs"] and case["median_ms"] > 0


def test_unknown_suite(client):
    r = client.post("/api/dashboard/run/weather")
    assert r.status_code == 404 and "Unknown test suite" in r.get_json()["error"]
