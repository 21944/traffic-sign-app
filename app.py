"""Flask web application: browser -> Flask route -> inference module -> model.

Routes
  GET  /                           the application (one page: classify + test, see dashboard.py)
  POST /api/predict                JSON prediction for one uploaded image
  GET  /health                     liveness check (the page polls it for the live status)
  GET  /api/dashboard/info         model details and test-input counts
  POST /api/dashboard/run/<suite>  run the parity | unseen | invalid | timing tests

This file only handles HTTP: reading the upload, calling inference.py and
returning JSON. It never touches PyTorch directly.
"""
from __future__ import annotations

import os

from flask import Flask, jsonify, request

from dashboard import dashboard_bp
from inference import DEFAULT_MODEL_DIR, InvalidInputError, TrafficSignClassifier, load_image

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
    app.config["PURPOSE"] = PURPOSE_STATEMENT
    classifier = TrafficSignClassifier(model_dir or os.environ.get("MODEL_DIR", DEFAULT_MODEL_DIR))
    app.config["CLASSIFIER"] = classifier
    app.register_blueprint(dashboard_bp)   # the single page at /

    @app.post("/api/predict")
    def predict_api():
        upload = request.files.get("image")
        try:
            if upload is None or upload.filename == "":
                raise InvalidInputError("No file was selected. Please choose an image of a traffic sign.")
            image = load_image(upload.read(), upload.filename)
        except InvalidInputError as err:
            return jsonify({"error": str(err)}), 400
        return jsonify(classifier.predict(image))

    @app.get("/health")
    def health():
        return jsonify({"status": "ok", "model": classifier.config.get("model_name")})

    @app.errorhandler(413)
    def too_large(_err):
        return jsonify({"error": f"The file is larger than {MAX_UPLOAD_MB} MB. Please upload a smaller image."}), 413

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
