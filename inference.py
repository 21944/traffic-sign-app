"""Inference module: everything between "image bytes" and "prediction".

It knows nothing about Flask. It loads the exported artefacts (weights,
config, labels), rebuilds ResNet-18, applies the SAME preprocessing as the
notebook's `eval_transform`, and returns probabilities. The Flask app, the
parity check and the timing script all call this one module, so there is a
single code path from input to prediction.
"""
from __future__ import annotations

import io
import json
import time
from pathlib import Path

import torch
import torch.nn as nn
from PIL import Image, UnidentifiedImageError
from torchvision import models, transforms

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent / "model"
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "ppm", "bmp", "webp"}
MIN_SIDE_PX = 8  # anything smaller cannot contain a recognisable sign


class InvalidInputError(ValueError):
    """Raised for input the model should not see. The message is shown to the user."""


def load_image(data: bytes, filename: str | None = None) -> Image.Image:
    """Validate raw upload bytes and return an RGB PIL image, or raise InvalidInputError."""
    if filename is not None:
        if "." not in filename:
            raise InvalidInputError("The file has no extension. Please upload a PNG, JPG, PPM, BMP or WEBP image.")
        ext = filename.rsplit(".", 1)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise InvalidInputError(
                f"'.{ext}' files are not supported. Please upload an image "
                f"({', '.join(sorted(ALLOWED_EXTENSIONS))})."
            )
    if not data:
        raise InvalidInputError("The uploaded file is empty. Please choose an image file.")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()  # detects truncated/corrupt files
        image = Image.open(io.BytesIO(data))
        image.load()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise InvalidInputError("The file could not be read as an image. It may be corrupt or not really an image.")
    if min(image.size) < MIN_SIDE_PX:
        raise InvalidInputError(f"The image is too small ({image.size[0]}×{image.size[1]} px). Please upload a larger crop.")
    # Same conversion as the notebook: Image.open(...).convert("RGB")
    return image.convert("RGB")


class TrafficSignClassifier:
    """Loads the exported model once and serves predictions on CPU."""

    def __init__(self, model_dir: str | Path = DEFAULT_MODEL_DIR, device: str = "cpu"):
        model_dir = Path(model_dir)
        config_path = model_dir / "config.json"
        if not config_path.exists():
            raise FileNotFoundError(
                f"No config.json in {model_dir}. Copy the files exported from Colab "
                "(resnet18_gtsrb.pt, config.json, labels.json) into the model/ folder."
            )
        self.config = json.loads(config_path.read_text())
        labels = json.loads((model_dir / self.config["labels_file"]).read_text())
        self.labels = [labels[str(i)] for i in range(self.config["num_classes"])]
        self.device = torch.device(device)

        # Rebuild the architecture exactly as in the notebook (make_resnet18), then
        # load the trained weights. weights=None: no ImageNet download needed.
        model = models.resnet18(weights=None)
        model.fc = nn.Linear(model.fc.in_features, self.config["num_classes"])
        state = torch.load(model_dir / self.config["weights_file"], map_location=self.device, weights_only=True)
        model.load_state_dict(state)
        self.model = model.to(self.device).eval()

        # Identical to the notebook's eval_transform (no augmentation).
        size = self.config["image_size"]
        self.transform = transforms.Compose([
            transforms.Resize((size, size), interpolation=transforms.InterpolationMode.BILINEAR),
            transforms.ToTensor(),
            transforms.Normalize(self.config["normalise_mean"], self.config["normalise_std"]),
        ])

    @torch.inference_mode()
    def probabilities(self, image: Image.Image) -> torch.Tensor:
        """Return a 1-D tensor of 43 softmax probabilities for one RGB image."""
        x = self.transform(image).unsqueeze(0).to(self.device)
        return torch.softmax(self.model(x), dim=1)[0].cpu()

    def predict(self, image: Image.Image, top_k: int = 5) -> dict:
        start = time.perf_counter()
        probs = self.probabilities(image)
        elapsed_ms = (time.perf_counter() - start) * 1000
        top_p, top_i = probs.topk(top_k)
        best_id, best_p = int(top_i[0]), float(top_p[0])
        return {
            "class_id": best_id,
            "label": self.labels[best_id],
            "confidence": best_p,
            "low_confidence": best_p < self.config.get("low_confidence_threshold", 0.70),
            "top_k": [
                {"class_id": int(i), "label": self.labels[int(i)], "probability": float(p)}
                for p, i in zip(top_p, top_i)
            ],
            "probabilities": [float(p) for p in probs],
            "inference_ms": round(elapsed_ms, 2),
        }
