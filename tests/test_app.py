"""Tests for the Flask application: valid input works, invalid input gets a message, never a crash.

    python -m pytest -v
"""
import io
import sys
from pathlib import Path

import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def png_bytes(size=(48, 48), colour=(200, 30, 30)):
    buf = io.BytesIO()
    Image.new("RGB", size, colour).save(buf, format="PNG")
    return buf.getvalue()


def post(client, data, filename, route="/api/predict"):
    return client.post(route, data={"image": (io.BytesIO(data), filename)}, content_type="multipart/form-data")


# ---------- valid input ----------
def test_health(client):
    assert client.get("/health").get_json()["status"] == "ok"


def test_index_page_loads(client):
    r = client.get("/")
    assert r.status_code == 200
    assert b"What this system is for" in r.data


def test_valid_image_returns_prediction(client):
    r = post(client, png_bytes(), "sign.png")
    assert r.status_code == 200
    body = r.get_json()
    assert 0 <= body["class_id"] < 43
    assert 0.0 <= body["confidence"] <= 1.0
    assert len(body["probabilities"]) == 43
    assert abs(sum(body["probabilities"]) - 1.0) < 1e-4
    assert body["top_k"][0]["class_id"] == body["class_id"]


def test_rgba_and_greyscale_images_are_accepted(client):
    for mode in ("RGBA", "L"):
        buf = io.BytesIO()
        Image.new(mode, (40, 40)).save(buf, format="PNG")
        assert post(client, buf.getvalue(), f"sign_{mode}.png").status_code == 200


def test_html_result_page_shows_prediction_and_purpose(client):
    r = post(client, png_bytes(), "sign.png", route="/predict")
    assert r.status_code == 200
    assert b"Confidence" in r.data and b"What this system is for" in r.data


# ---------- invalid input: message, not crash ----------
@pytest.mark.parametrize("data, filename, expected", [
    (b"hello, I am a text file", "notes.txt", "not supported"),
    (b"%PDF-1.4 fake", "document.pdf", "not supported"),
    (b"", "empty.png", "empty"),
    (b"this is not really a png", "fake.png", "could not be read"),
    (png_bytes()[:60], "truncated.png", "could not be read"),
    (png_bytes(size=(4, 4)), "tiny.png", "too small"),
    (png_bytes(), "noextension", "no extension"),
])
def test_invalid_inputs_return_400_with_message(client, data, filename, expected):
    r = post(client, data, filename)
    assert r.status_code == 400
    assert expected in r.get_json()["error"]


def test_no_file_selected(client):
    r = client.post("/api/predict", data={}, content_type="multipart/form-data")
    assert r.status_code == 400
    assert "No file" in r.get_json()["error"]


def test_invalid_input_on_html_route_shows_message(client):
    r = post(client, b"plain text", "notes.txt", route="/predict")
    assert r.status_code == 400
    assert b"Could not classify this file" in r.data


def test_oversized_upload_returns_413(client):
    r = post(client, b"0" * (6 * 1024 * 1024), "huge.png")
    assert r.status_code == 413
    assert "larger than" in r.get_json()["error"]
