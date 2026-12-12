"""Draw four German-style traffic signs as unseen test inputs (not from GTSRB).
Run: python scripts/draw_unseen_signs.py  (writes the PNGs into unseen/)
Drawn at 4x and downsampled for smooth edges; a grey background like a cropped photo."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
OUT_DIR = Path(__file__).resolve().parents[1] / "unseen"
S, OUT = 4, 120
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
RED, WHITE, BLACK, BG = (200, 16, 30), (250, 250, 250), (20, 20, 20), (150, 160, 170)

def canvas():
    im = Image.new("RGB", (OUT * S, OUT * S), BG)
    return im, ImageDraw.Draw(im)

def save(im, name):
    im.resize((OUT, OUT), Image.LANCZOS).quantize(64).convert("RGB").save(OUT_DIR / name, optimize=True)

def text(d, s, size, fill, cy=None):
    f = ImageFont.truetype(FONT, size * S)
    w, h = d.textbbox((0, 0), s, font=f)[2:]
    c = OUT * S / 2
    d.text((c - w / 2, (cy or c) - h / 2 - size * S * 0.12), s, font=f, fill=fill)

c, r = OUT * S / 2, OUT * S * 0.44
# Stop (Zeichen 206): red octagon, white border, STOP
im, d = canvas()
oct_pts = lambda rad: [(c + rad * math.cos(math.radians(22.5 + 45 * k)), c + rad * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
d.polygon(oct_pts(r), fill=WHITE); d.polygon(oct_pts(r * 0.9), fill=RED); text(d, "STOP", 26, WHITE)
save(im, "stop_sign_drawn.png")
# Speed limit 50 (Zeichen 274-55): red ring, white disc, black 50
im, d = canvas()
d.ellipse([c - r, c - r, c + r, c + r], fill=RED); d.ellipse([c - r * 0.78, c - r * 0.78, c + r * 0.78, c + r * 0.78], fill=WHITE); text(d, "50", 44, BLACK)
save(im, "speed_limit_50_drawn.png")
# Give way (Zeichen 205): inverted triangle, red border, white inside
im, d = canvas()
tri = lambda k: [(c - r * k, c - r * 0.75 * k), (c + r * k, c - r * 0.75 * k), (c, c + r * 0.95 * k)]
d.polygon(tri(1.0), fill=RED); d.polygon([(x, y - r * 0.08) for x, y in tri(0.62)], fill=WHITE)
save(im, "give_way_drawn.png")
# No entry (Zeichen 267): red disc, white horizontal bar
im, d = canvas()
d.ellipse([c - r, c - r, c + r, c + r], fill=RED); d.rectangle([c - r * 0.72, c - r * 0.17, c + r * 0.72, c + r * 0.17], fill=WHITE)
save(im, "no_entry_drawn.png")
print("drawn")
