#!/usr/bin/env python3
"""
Verbatim (clinical edition) artwork: app tile, installer icons, tray icons, favicons and the call prompt tile.
Drawn here so the mark stays exact at every size. Needs Pillow only.

    python3 scripts/clinical-icons.py

The mark is a "V" of two rounded strokes on a 100-unit canvas, the same geometry as Logo.tsx (VERBATIM_MARK).
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / 'build-clinical'
TRAY = ROOT / 'resources' / 'clinical'
PUBLIC = ROOT / 'src' / 'renderer' / 'public' / 'clinical'
ASSETS = ROOT / 'src' / 'renderer' / 'src' / 'assets' / 'clinical'

# eucalypt teal (styles.css :root.clinical)
TEAL_LIGHT = (26, 145, 137)
TEAL_DARK = (10, 84, 80)
TEAL = (14, 107, 103)
TEAL_ON_DARK = (95, 194, 184)
RECORDING = (229, 72, 77)
# the mark on the 100-unit canvas: left arm, point, right arm
V = [(24, 28), (50, 74), (76, 28)]
STROKE = 15


def mark(draw: ImageDraw.ImageDraw, box: tuple[float, float, float], fill, stroke=STROKE):
    """the V in a square at (x, y) of side s"""
    x, y, s = box
    pts = [(x + px * s / 100, y + py * s / 100) for px, py in V]
    w = stroke * s / 100
    draw.line(pts, fill=fill, width=round(w), joint='curve')
    r = w / 2
    for px, py in (pts[0], pts[2], pts[1]):
        draw.ellipse([px - r, py - r, px + r, py + r], fill=fill)


def tile(size: int) -> Image.Image:
    """the app icon: a rounded teal tile with a soft diagonal light, the white V; inset like the upstream tile"""
    k = 4
    S = size * k
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    inset = round(S * 0.085)
    side = S - 2 * inset
    grad = Image.new('RGBA', (side, side))
    gp = grad.load()
    for yy in range(side):
        for xx in range(side):
            t = (xx + yy) / (2 * side)
            gp[xx, yy] = tuple(round(TEAL_LIGHT[i] + (TEAL_DARK[i] - TEAL_LIGHT[i]) * t) for i in range(3)) + (255,)
    mask = Image.new('L', (side, side), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, side - 1, side - 1], radius=round(side * 0.225), fill=255)
    im.paste(grad, (inset, inset), mask)
    d = ImageDraw.Draw(im)
    pad = side * 0.1
    mark(d, (inset + pad, inset + pad * 1.04, side - 2 * pad), (255, 255, 255, 255), stroke=16)
    return im.resize((size, size), Image.LANCZOS)


def glyph(size: int, fill, dot=None) -> Image.Image:
    """the bare V (tray, favicon), with an optional recording dot at the bottom right"""
    k = 8
    S = size * k
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    mark(d, (-S * 0.06, -S * 0.02, S * 1.12), fill, stroke=17)
    if dot:
        r = S * 0.2
        cx, cy = S - r - S * 0.02, S - r - S * 0.02
        # a clear ring around the dot keeps it apart from the mark
        d.ellipse([cx - r * 1.35, cy - r * 1.35, cx + r * 1.35, cy + r * 1.35], fill=(0, 0, 0, 0))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=dot)
    return im.resize((size, size), Image.LANCZOS)


def main():
    for p in (BUILD / 'icons', TRAY, PUBLIC, ASSETS):
        p.mkdir(parents=True, exist_ok=True)
    big = tile(1024)
    big.save(BUILD / 'icon.png')
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        (big if s == 1024 else tile(s)).save(BUILD / 'icons' / f'{s}x{s}.png')
    big.save(BUILD / 'icon.icns')
    big.save(BUILD / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    tile(128).save(ASSETS / 'tile-128.png')
    tile(128).save(PUBLIC / 'prompt-icon-dark.png')
    glyph(64, TEAL + (255,)).save(PUBLIC / 'favicon.png')
    glyph(64, TEAL_ON_DARK + (255,)).save(PUBLIC / 'favicon-dark.png')
    for scale, suffix in ((1, ''), (2, '@2x')):
        glyph(16 * scale, TEAL + (255,)).save(TRAY / f'tray-color{suffix}.png')
        glyph(16 * scale, TEAL_ON_DARK + (255,)).save(TRAY / f'tray-color-dark{suffix}.png')
        glyph(16 * scale, TEAL + (255,), RECORDING + (255,)).save(TRAY / f'tray-recording{suffix}.png')
        glyph(16 * scale, TEAL_ON_DARK + (255,), RECORDING + (255,)).save(TRAY / f'tray-recording-dark{suffix}.png')
        # the Mac's menu bar uses a black template image
        glyph(22 * scale, (0, 0, 0, 255)).save(TRAY / f'tray{suffix}.png')
    print('ok: build-clinical/, resources/clinical/, renderer clinical assets')


if __name__ == '__main__':
    main()
