#!/usr/bin/env python3
"""Makes the light pictures for each painted room's shafts (src/game/windowLight.js draws them).

Everything comes out of the room's own painting, so the light keeps its glass colors and the
stone's ink lines. For each shaft traced in src/sim/data.js there are four pictures:
  glow  the painted window light on its own, added on top to make it brighter
  gold  the same light turned gold, for when Carre draws it in
  off   the bare gray stone, for when the Acolyte has put the light out
  rays  the light in the air, smeared back from the floor toward its window

Run from the repo root after changing a room's painting or its shafts:
  pip install pillow numpy opencv-python-headless && python3 scripts/window-light.py
"""
import json
import subprocess
import cv2
import numpy as np
from PIL import Image

PAD = 14          # floor pictures reach this far past the traced shape (trace pixels), for the soft edge
STEPS = 90        # copies in the smear that makes the rays
RAY_SCALE = 0.5   # rays are soft, so they are stored small
LUMA = np.array([0.3, 0.59, 0.11], np.float32)

rooms = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', '''
import { ARENAS } from "./src/sim/data.js";
const out = {};
for (const a of Object.values(ARENAS)) { if (a.art) { out[a.art] = { traceW: a.traceW, k: a.artScale, shafts: a.shafts }; } }
console.log(JSON.stringify(out));''']))


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def shape_mask(shape, size, soft):
    """1 inside the shape, easing to 0 across its edge."""
    m = np.zeros(size, np.uint8)
    cv2.fillPoly(m, [np.round(shape).astype(np.int32)], 255)
    return blur(m.astype(np.float32) / 255, soft)


def picture(rgb, alpha=None):
    a = np.full(rgb.shape[:2], 255.0) if alpha is None else alpha * 255
    return Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), 'RGBA')


index = {}
for art, room in rooms.items():
    img = np.asarray(Image.open(f'public/art/rooms/{art}_bg.jpg').convert('RGB')).astype(np.float32)
    s = img.shape[1] / room['traceW']          # picture pixels in one trace pixel
    frames = []
    for i, sh in enumerate(room['shafts']):
        poly = np.array([[q['x'], q['y']] for q in sh['shape']], np.float32) / room['k'] * s
        pad = int(PAD * s)
        x0, y0 = np.maximum(np.floor(poly.min(0)).astype(int) - pad, 0)
        x1, y1 = np.minimum(np.ceil(poly.max(0)).astype(int) + pad, [img.shape[1], img.shape[0]])
        cut = img[y0:y1, x0:x1]
        size = cut.shape[:2]
        local = poly - [x0, y0]
        luma = cut @ LUMA
        mask = shape_mask(local, size, 2.2 * s)
        if sh.get('roof'):
            # Daylight through broken stone: a ragged edge, and the bare floor lit up by it.
            rng = np.random.default_rng(4)
            rough = blur(rng.standard_normal(size).astype(np.float32), 5 * s)
            rough /= np.abs(rough).max()
            soft = shape_mask(local, size, 4 * s)
            mask = np.clip((soft - 0.5 + 0.8 * rough * soft * (1 - soft)) * 4 + 0.5, 0, 1)
            mask = blur(mask.astype(np.float32), 1.2 * s)
            # Even light on every stone, with the ink lines left dark.
            stone = np.clip(luma / 55, 0, 1) ** 1.5 * (60 + 0.5 * luma)
            light = stone[..., None] * np.array([1.0, 0.96, 0.84], np.float32) * mask[..., None]
        else:
            # Only what is brighter than the unlit stone counts as light, so the gaps stay dark.
            floor = np.percentile(luma[mask > 0.5], 12)
            span = np.percentile(luma[mask > 0.5], 90) - floor
            lit = np.clip((luma - floor) / span, 0, 1.15) if span > 20 else np.ones_like(luma)
            grey = luma[..., None]
            light = np.clip(grey + (cut - grey) * 2.1, 0, 255) * (0.12 + 0.88 * lit)[..., None] * mask[..., None]
        strength = light @ LUMA
        # Every shaft ends up equally bright, whatever the painter gave it, and short of white.
        top = lambda a: np.percentile(a.max(2)[mask > 0.5], 95)
        gold = strength[..., None] / np.percentile(strength[mask > 0.5], 95) * np.array([175, 116, 42] if sh.get('roof') else [215, 142, 52], np.float32)
        light *= (125 if sh.get('roof') else np.clip(205 - top(cut), 18, 95)) / top(light)
        # Bare stone: the same ink lines with the light pressed out of them.
        dim = np.where(luma > 34, 34 + (luma - 34) * 0.24, luma)
        off = dim[..., None] * np.array([1.0, 1.0, 1.08], np.float32)
        out = shape_mask(local, size, 4 * s) ** 0.7

        # Rays: many copies of the floor light on the line back to the window, fading as they climb.
        q = s * RAY_SCALE
        src = cv2.resize(blur(light, 1.5 * s), None, fx=RAY_SCALE, fy=RAY_SCALE, interpolation=cv2.INTER_AREA)
        dx, dy = sh['from'][0] * q, sh['from'][1] * q
        left, right = max(0, -dx), max(0, dx)
        w, h = int(src.shape[1] + left + right) + 2, int(src.shape[0] - dy) + 2
        acc = np.zeros((h, w, 3), np.float32)
        for n in range(STEPS):
            t = n / (STEPS - 1)
            fade = (1 - t) ** 1.3 * min(1, t * 6 + 0.25)
            move = np.array([[1, 0, left + dx * t], [0, 1, -dy + dy * t]], np.float32)
            acc += cv2.warpAffine(src, move, (w, h)) * fade
        rays = blur(acc, 1.2 * q)
        rays *= 105 / max(1, np.percentile(rays.max(2), 99.5))
        rays += np.random.default_rng(i).uniform(-0.7, 0.7, rays.shape[:2])[..., None]   # hides banding

        rx, ry = x0 / s - left / q, y0 / s + dy / q
        frames.append({
            'floor': {'x': x0 / s, 'y': y0 / s, 'w': size[1] / s, 'h': size[0] / s},
            'rays': {'x': rx, 'y': ry, 'w': w / q, 'h': h / q},
            'pics': {'glow': picture(light), 'gold': picture(gold), 'off': picture(off, out), 'rays': picture(rays)}
        })

    # Pack in rows, tallest first.
    cells = sorted(((i, n, p) for i, f in enumerate(frames) for n, p in f['pics'].items()), key=lambda c: -c[2].height)
    wide = max(1024, max(c[2].width for c in cells) + 4)
    x = y = row = 0
    at = {}
    for i, n, p in cells:
        if x + p.width + 2 > wide:
            x, y, row = 0, y + row, 0
        at[(i, n)] = (x, y)
        x += p.width + 2
        row = max(row, p.height + 2)
    sheet = Image.new('RGBA', (wide, y + row), (0, 0, 0, 0))
    for i, n, p in cells:
        sheet.paste(p, at[(i, n)])
    sheet.save(f'public/art/rooms/{art}_light.webp', quality=84, alpha_quality=90, method=6)
    r = lambda box: {k: round(v, 2) for k, v in box.items()}
    index[art] = [{'floor': r(f['floor']), 'rays': r(f['rays']),
                   'cells': {n: [*at[(i, n)], p.width, p.height] for n, p in f['pics'].items()}} for i, f in enumerate(frames)]
    print(art, sheet.size, len(frames), 'shafts')

with open('src/game/windowLight.json', 'w') as fh:
    fh.write('{\n' + ',\n'.join(f'  "{a}": [\n' + ',\n'.join('    ' + json.dumps(f) for f in v) + '\n  ]' for a, v in index.items()) + '\n}\n')
