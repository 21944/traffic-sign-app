"""Flask web application: browser -> Flask route -> inference module -> model.

Routes
  GET  /             upload form
  POST /predict      HTML result page (used by the browser form)
  POST /api/predict  JSON result (used by the parity check and tests)
  GET  /health       simple liveness check
  GET  /signal       Traffic Signal Testing Dashboard (routes in signal_dashboard.py)

This file only handles HTTP: reading the upload, calling inference.py and
rendering the response. It never touches PyTorch directly.
"""
from __future__ import annotations

import base64
import io
import os

from flask import Flask, jsonify, render_template, request

from inference import DEFAULT_MODEL_DIR, InvalidInputError, TrafficSignClassifier, load_image
from signal_dashboard import signal_bp

MAX_UPLOAD_MB = 5

PURPOSE_STATEMENT = (
    "Research prototype for a university project. It classifies a single, already-cropped "
    "image of a German traffic sign into one of the 43 GTSRB classes. It always answers with "
    "one of those 43 classes, even for images that are not traffic signs, and its accuracy "
    "drops on blurred, dark or noisy images. It must not be used for real driving decisions."
)


def create_app(model_dir=None) -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024
    classifier = TrafficSignClassifier(model_dir or os.environ.get("MODEL_DIR", DEFAULT_MODEL_DIR))
    app.config["CLASSIFIER"] = classifier
    app.register_blueprint(signal_bp)   # Traffic Signal Testing Dashboard at /signal

    def read_upload():
        """Return (PIL image, raw bytes) or raise InvalidInputError."""
        upload = request.files.get("image")
        if upload is None or upload.filename == "":
            raise InvalidInputError("No file was selected. Please choose an image of a traffic sign.")
        data = upload.read()
        return load_image(data, upload.filename), data

    @app.get("/")
    def index():
        return render_template("index.html", purpose=PURPOSE_STATEMENT, cfg=classifier.config)

    @app.post("/predict")
    def predict_page():
        try:
            image, _ = read_upload()
        except InvalidInputError as err:
            return render_template("index.html", purpose=PURPOSE_STATEMENT,
                                   cfg=classifier.config, error=str(err)), 400
        result = classifier.predict(image)
        preview = image.copy()
        preview.thumbnail((256, 256))
        buf = io.BytesIO()
        preview.save(buf, format="PNG")
        image_uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
        return render_template("result.html", result=result, image_uri=image_uri,
                               purpose=PURPOSE_STATEMENT, cfg=classifier.config)

    @app.post("/api/predict")
    def predict_api():
        try:
            image, _ = read_upload()
        except InvalidInputError as err:
            return jsonify({"error": str(err)}), 400
        return jsonify(classifier.predict(image))

    @app.get("/health")
    def health():
        return jsonify({"status": "ok", "model": classifier.config.get("model_name")})

    @app.errorhandler(413)
    def too_large(_err):
        message = f"The file is larger than {MAX_UPLOAD_MB} MB. Please upload a smaller image."
        if request.path.startswith("/api/"):
            return jsonify({"error": message}), 413
        return render_template("index.html", purpose=PURPOSE_STATEMENT,
                               cfg=classifier.config, error=message), 413

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
