"""Draw the app icon: the same lily emblem as assets/logo.svg, rasterised.

Windows wants a .ico with several sizes baked in, and electron-builder will not
rasterise an SVG for us. Rather than add a converter, the emblem is redrawn
here with the same geometry — six tepals from the same bezier, six stamens, a
warm centre and a halo — at 4x and downsampled, which gives clean edges.

    python tools/make_icon.py        ->  assets/icon.ico, assets/icon.png
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

S = 1024  # working size; the real icon is this divided by 4
CENTER = (S // 2, S // 2)

SKY = (207, 233, 245)
SKY_TOP = (183, 221, 240)
PETAL_TIP = (232, 134, 160)
PETAL_MID = (250, 206, 219)
PETAL_BASE = (255, 255, 255)
BACK_TIP = (140, 186, 222)
BACK_BASE = (226, 240, 250)
PETAL_EDGE = (219, 163, 182, 255)
BACK_EDGE = (143, 182, 210, 255)
STAMEN = (201, 164, 106)
ANTHER = (201, 143, 63)
HEART = (255, 246, 205)
GLOW = (154, 215, 255)


def bezier(p0, p1, p2, p3, steps=48):
    """Sample a cubic curve — the tepal outline is the one from the logo."""
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        out.append((x, y))
    return out


def tepal_outline(scale):
    """One petal, base at (0, 0), tip upward. Same curve as the SVG's #tepal."""
    k = scale / 112.0
    # Wider than the logo's petal: at 16 pixels a slim tepal disappears.
    w = 1.45
    right = bezier((0, 0), (17 * k * w, -26 * k), (21 * k * w, -70 * k), (0, -112 * k))
    left = [(-x, y) for x, y in reversed(right)]
    return right + left


def gradient(size, top, bottom):
    """A vertical ramp, used to fill petals from tip to base."""
    w, h = size
    img = Image.new("RGB", size)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(h - 1, 1)
        d.line(
            [(0, y), (w, y)],
            fill=(
                round(top[0] + (bottom[0] - top[0]) * t),
                round(top[1] + (bottom[1] - top[1]) * t),
                round(top[2] + (bottom[2] - top[2]) * t),
            ),
        )
    return img


def petal_layer(scale, angle, tip, base, edge):
    """One tepal, coloured and rotated about its base at the canvas centre."""
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    pts = [(CENTER[0] + x, CENTER[1] + y) for x, y in tepal_outline(scale)]

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)

    fill = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # the ramp only needs to cover the petal's own height
    ramp = gradient((S, S), tip, base).convert("RGBA")
    top = CENTER[1] - scale
    ramp = ramp.crop((0, 0, S, S))
    fill.paste(ramp, (0, 0))
    layer.paste(fill, (0, 0), mask)

    outline = ImageDraw.Draw(layer)
    outline.line(pts + [pts[0]], fill=edge, width=max(2, S // 320), joint="curve")

    # gentle shading up the middle, so it reads as a curled petal not a leaf
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shade).line(
        [(CENTER[0], CENTER[1]), (CENTER[0], top + scale * 0.12)],
        fill=(255, 255, 255, 90),
        width=max(3, int(scale * 0.07)),
    )
    layer.alpha_composite(Image.composite(shade, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

    return layer.rotate(-angle, resample=Image.BICUBIC, center=CENTER)


def draw_bloom():
    bloom = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # halo
    halo = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    steps = 70
    for i in range(steps, 0, -1):
        r = S * 0.46 * (i / steps)
        a = int(120 * (1 - i / steps) ** 1.6)
        hd.ellipse(
            [CENTER[0] - r, CENTER[1] - r, CENTER[0] + r, CENTER[1] + r],
            fill=(*GLOW, a),
        )
    bloom.alpha_composite(halo)

    petal = S * 0.33
    for angle in (60, 180, 300):
        bloom.alpha_composite(petal_layer(petal * 0.92, angle, BACK_TIP, BACK_BASE, BACK_EDGE))
    for angle in (0, 120, 240):
        bloom.alpha_composite(petal_layer(petal, angle, PETAL_TIP, PETAL_MID, PETAL_EDGE))

    d = ImageDraw.Draw(bloom)

    # six stamens, curving out of the throat
    for angle, reach in ((-38, 0.46), (38, 0.46), (-14, 0.58), (14, 0.58), (-70, 0.4), (70, 0.4)):
        a = math.radians(angle - 90)
        length = petal * reach
        tip = (CENTER[0] + math.cos(a) * length, CENTER[1] + math.sin(a) * length)
        mid = (
            CENTER[0] + math.cos(a + 0.45) * length * 0.55,
            CENTER[1] + math.sin(a + 0.45) * length * 0.55,
        )
        curve = bezier(CENTER, mid, mid, tip, steps=24)
        d.line(curve, fill=(*STAMEN, 255), width=max(3, S // 180), joint="curve")

        # anther at the end, a small lozenge turned along the stamen
        rx, ry = petal * 0.055, petal * 0.032
        poly = []
        for i in range(18):
            th = (i / 18) * math.tau
            px, py = math.cos(th) * rx, math.sin(th) * ry
            poly.append((tip[0] + px * math.cos(a) - py * math.sin(a),
                         tip[1] + px * math.sin(a) + py * math.cos(a)))
        d.polygon(poly, fill=(*ANTHER, 255))

    r = petal * 0.085
    d.ellipse([CENTER[0] - r, CENTER[1] - r, CENTER[0] + r, CENTER[1] + r], fill=(*HEART, 255))
    r *= 0.5
    d.ellipse([CENTER[0] - r, CENTER[1] - r, CENTER[0] + r, CENTER[1] + r], fill=(255, 255, 255, 255))

    return bloom


def draw_icon():
    base = gradient((S, S), SKY_TOP, SKY).convert("RGBA")

    rounded = Image.new("L", (S, S), 0)
    ImageDraw.Draw(rounded).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)

    card = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    card.paste(base, (0, 0), rounded)

    # The bloom sits a little low, the way it does in the logo.
    bloom = draw_bloom()
    card.alpha_composite(bloom, (0, int(S * 0.07)))

    # one spark, top right
    d = ImageDraw.Draw(card)
    cx, cy, a, b = S * 0.76, S * 0.2, S * 0.012, S * 0.055
    d.polygon(
        [(cx, cy - b), (cx + a, cy - a), (cx + b, cy), (cx + a, cy + a),
         (cx, cy + b), (cx - a, cy + a), (cx - b, cy), (cx - a, cy - a)],
        fill=(255, 255, 255, 240),
    )

    # keep the rounded corners after compositing
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(card, (0, 0), rounded)
    return out


def main():
    ASSETS.mkdir(exist_ok=True)
    icon = draw_icon()

    png = icon.resize((512, 512), Image.LANCZOS)
    png.save(ASSETS / "icon.png")

    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    icon.resize((256, 256), Image.LANCZOS).save(ASSETS / "icon.ico", sizes=sizes)

    print(f"wrote {ASSETS / 'icon.ico'} and {ASSETS / 'icon.png'}")


if __name__ == "__main__":
    main()
