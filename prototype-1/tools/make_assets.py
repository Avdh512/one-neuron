#!/usr/bin/env python3
"""One Neuron -- deterministic asset generator.

Everything in assets/ is produced by this file. Fixed seeds everywhere:
re-running produces byte-identical PNGs and WAVs.

    python tools/make_assets.py

Style: cold valley at dusk. Hard pixels, no AA, no gradients, alpha is 0 or 255.
Palette is exactly the 16 colours below. #39d0d8 is DIVINE and only allowed in
omen / miracle / altar-active / divine-icon assets (asserted at the end).
"""
from __future__ import annotations

import math
import os
import random
import struct
import sys
import wave
from array import array

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
AUDIO = os.path.join(ASSETS, "audio")

SEED = 20261212

# ---------------------------------------------------------------- palette ---
PAL = [
    "#0d0b14",  # 0  outline / night
    "#2a2438",  # 1  deep shadow
    "#4a4458",  # 2  stone dark
    "#7d7a86",  # 3  stone light
    "#d9d4c7",  # 4  bone / UI text
    "#2f4a32",  # 5  grass dark
    "#4f7042",  # 6  grass
    "#8a9a52",  # 7  grass light
    "#5a3d2b",  # 8  wood / dirt dark
    "#8c6240",  # 9  dirt
    "#c59a6a",  # 10 skin / rope
    "#24405c",  # 11 water deep
    "#3f6f8f",  # 12 water
    "#a83a32",  # 13 blood / berries / punish
    "#e8913a",  # 14 fire
    "#39d0d8",  # 15 DIVINE ONLY
]


def rgba(h: str):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)


C = [rgba(h) for h in PAL]
(
    OUTLINE, SHADOW, STONE_D, STONE_L, BONE,
    GRASS_D, GRASS, GRASS_L, WOOD, DIRT,
    SKIN, WATER_D, WATER, BLOOD, FIRE, DIVINE,
) = C
CLEAR = (0, 0, 0, 0)
DIVINE_RGB = DIVINE[:3]


# ----------------------------------------------------------------- canvas ---
class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.img = Image.new("RGBA", (w, h), CLEAR)

    def px(self, x, y, col):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.img.putpixel((int(x), int(y)), col)

    def rect(self, x, y, w, h, col):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                self.px(xx, yy, col)

    def line(self, x0, y0, x1, y1, col):
        dx, dy = abs(x1 - x0), abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx - dy
        while True:
            self.px(x0, y0, col)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x0 += sx
            if e2 < dx:
                err += dx
                y0 += sy

    def blit(self, other, ox=0, oy=0):
        for y in range(other.h):
            for x in range(other.w):
                p = other.img.getpixel((x, y))
                if p[3]:
                    self.px(ox + x, oy + y, p)

    def outline(self, col=OUTLINE):
        """1 px dark outline around every opaque pixel, inside canvas."""
        src = self.img.load()
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if src[x, y][3]:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < self.w and 0 <= ny < self.h and src[nx, ny][3]:
                        add.append((x, y))
                        break
        for x, y in add:
            self.img.putpixel((x, y), col)

    def crop_alpha(self):
        return self.img


def sheet(cols, rows, fw, fh):
    return Image.new("RGBA", (cols * fw, rows * fh), CLEAR)


def paste_cell(img, cell, cols, fw, fh, index):
    cx, cy = index % cols, index // cols
    for y in range(fh):
        for x in range(fw):
            p = cell.img.getpixel((x, y))
            if p[3]:
                img.putpixel((cx * fw + x, cy * fh + y), p)


# ------------------------------------------------------------- tiles (8x8) ---
# ------------------------------------------------------------ ground polish ---
# 8x8 ground with soft, ragged transitions. The lower rows of tiles.png hold
# one variant per 4-bit neighbour mask so grass, dirt and water never meet in a
# hard 90 degree seam.

def grass_tile(rng, flowers=False):
    c = Canvas(8, 8)
    c.rect(0, 0, 8, 8, GRASS)
    # sparse, clustered detail reads as texture, not static
    for _ in range(3):
        x, y = rng.randrange(8), rng.randrange(8)
        c.px(x, y, GRASS_D)
    if rng.random() < 0.6:
        x, y = rng.randrange(1, 7), rng.randrange(2, 7)
        c.px(x, y, GRASS_L)
        c.px(x, y - 1, GRASS_D)
        if rng.random() < 0.5:
            c.px(x + 1, y - 1, GRASS_L)
    if flowers:
        for _ in range(2):
            x, y = rng.randrange(1, 7), rng.randrange(1, 7)
            c.px(x, y, BONE)
            c.px(x, y + 1, GRASS_D)
    return c


def dirt_tile(rng):
    c = Canvas(8, 8)
    c.rect(0, 0, 8, 8, DIRT)
    for _ in range(6):
        x, y = rng.randrange(8), rng.randrange(8)
        c.px(x, y, WOOD if rng.random() < 0.6 else SKIN)
    for _ in range(2):
        c.px(rng.randrange(8), rng.randrange(8), SHADOW)
    return c


SIDES = ((0, -1), (1, 0), (0, 1), (-1, 0))  # N E S W


def _edge_pixels(side, depth, i):
    if side == 0:
        return i, depth - 1
    if side == 1:
        return 7 - (depth - 1), i
    if side == 2:
        return i, 7 - (depth - 1)
    return depth - 1, i


def ground_edge(rng, mask, kind, phase=0):
    """kind 0: dirt tile with grass creeping in. kind 1: water with a bank."""
    c = Canvas(8, 8)
    if kind == 0:
        c.rect(0, 0, 8, 8, DIRT)
        for _ in range(5):
            c.px(rng.randrange(8), rng.randrange(8), WOOD)
        for side in range(4):
            if not (mask & (1 << side)):
                continue
            for i in range(8):
                if rng.random() < 0.22:
                    continue
                x, y = _edge_pixels(side, 1, i)
                c.px(x, y, GRASS_D)
                if rng.random() < 0.45:
                    x, y = _edge_pixels(side, 2, i)
                    c.px(x, y, GRASS)
    else:
        c.rect(0, 0, 8, 8, WATER)
        c.rect(0, 0, 8, 1, WATER_D)
        for x, y, w in ((1, 2, 3), (5, 4, 2), (2, 6, 2)):
            x = (x + phase) % 8
            for i in range(w):
                c.px((x + i) % 8, y, WATER_D)
        for side in range(4):
            if not (mask & (1 << side)):
                continue
            for i in range(8):
                x, y = _edge_pixels(side, 1, i)
                c.px(x, y, WATER_D)
                if rng.random() < 0.55:
                    c.px(x, y, SHADOW if kind else WATER_D)
                if rng.random() < 0.35:
                    x2, y2 = _edge_pixels(side, 2, i)
                    c.px(x2, y2, WATER)
    return c


def water_tile(phase):
    c = Canvas(8, 8)
    c.rect(0, 0, 8, 8, WATER)
    c.rect(0, 0, 8, 1, WATER_D)
    c.rect(0, 7, 8, 1, WATER_D)
    crests = [(1, 2, 3), (5, 4, 2), (2, 6, 2), (6, 1, 2)]
    for x, y, w in crests:
        x = (x + phase) % 8
        for i in range(w):
            c.px((x + i) % 8, y, WATER_D)
            c.px((x + i) % 8, y + 1, WATER_D if i else WATER)
    return c


def rock_tile(rng, big):
    c = Canvas(8, 8)
    if big:
        c.rect(1, 3, 6, 5, STONE_D)
        c.rect(2, 2, 4, 2, STONE_L)
        c.rect(2, 2, 2, 1, BONE if rng.random() < 0.5 else STONE_L)
        c.rect(1, 7, 6, 1, SHADOW)
        c.px(6, 4, STONE_L)
        c.px(3, 5, SHADOW)
        c.px(5, 6, SHADOW)
    else:
        c.rect(2, 4, 4, 4, STONE_D)
        c.rect(3, 3, 3, 1, STONE_L)
        c.rect(2, 7, 4, 1, SHADOW)
        c.px(4, 5, STONE_L)
    c.outline()
    return c


def tree_tile(rng, variant):
    c = Canvas(8, 8)
    c.rect(3, 6, 2, 2, WOOD)
    c.px(3, 7, SHADOW)
    if variant == 0:
        c.rect(1, 1, 6, 5, GRASS_D)
        c.rect(1, 2, 2, 3, GRASS)
        c.rect(2, 1, 3, 2, GRASS)
        c.rect(5, 3, 2, 2, SHADOW)
        c.px(3, 3, GRASS_L)
        c.px(5, 2, GRASS_L)
    else:
        c.rect(0, 2, 5, 4, GRASS_D)
        c.rect(2, 0, 5, 4, GRASS_D)
        c.rect(2, 2, 2, 2, GRASS)
        c.px(4, 1, GRASS_L)
        c.rect(5, 4, 2, 2, SHADOW)
        c.px(1, 4, GRASS)
    c.outline()
    return c


def bush_tile(berries):
    c = Canvas(8, 8)
    c.rect(1, 3, 6, 4, GRASS_D)
    c.rect(2, 2, 4, 1, GRASS_D)
    c.px(2, 3, GRASS)
    c.px(4, 2, GRASS)
    c.px(6, 5, SHADOW)
    c.px(1, 5, GRASS)
    if berries:
        for x, y in ((2, 3), (5, 3), (3, 5), (5, 6), (6, 4)):
            c.px(x, y, BLOOD)
            c.px(x, y - 1, BLOOD)
    c.outline()
    return c


def well_tile():
    c = Canvas(8, 8)
    c.rect(1, 3, 6, 4, STONE_L)
    c.rect(1, 6, 6, 1, STONE_D)
    c.rect(2, 4, 4, 2, WATER_D)
    c.px(3, 4, WATER)
    c.rect(2, 2, 4, 1, WOOD)
    c.rect(2, 1, 1, 1, WOOD)
    c.rect(5, 1, 1, 1, WOOD)
    c.px(3, 7, SHADOW)
    c.outline()
    return c


def altar_tile(active):
    c = Canvas(8, 8)
    c.rect(1, 4, 6, 3, STONE_L)
    c.rect(1, 6, 6, 1, STONE_D)
    c.rect(2, 3, 4, 1, BONE)
    c.rect(2, 2, 1, 1, STONE_L)
    c.rect(5, 2, 1, 1, STONE_L)
    if active:
        c.px(3, 1, DIVINE)
        c.px(4, 1, DIVINE)
        c.px(2, 2, DIVINE)
        c.px(5, 2, DIVINE)
        c.px(3, 2, DIVINE)
        c.px(4, 2, DIVINE)
        c.px(3, 3, DIVINE)
        c.px(4, 3, DIVINE)
    else:
        c.rect(3, 2, 1, 1, STONE_D)
        c.rect(4, 2, 1, 1, STONE_D)
        c.px(3, 3, STONE_L)
        c.px(4, 3, STONE_L)
    c.outline()
    return c


def fog_tile(phase):
    c = Canvas(8, 8)
    c.rect(0, 0, 8, 8, SHADOW)
    for y in range(8):
        for x in range(8):
            if ((x + phase * 2 + (y % 3) * 2) % 7) in (0, 1) and y % 2 == 0:
                c.px(x, y, STONE_D)
    for x, y in ((1, 1), (5, 3), (3, 6), (6, 6)):
        c.px(x, y, STONE_D)
    c.px(2, 4, STONE_L)
    c.px(7, 2, STONE_D)
    return c


def shelter_tile(stage):
    c = Canvas(8, 8)
    if stage == 0:
        c.rect(1, 4, 1, 4, WOOD)
        c.rect(6, 4, 1, 4, WOOD)
        c.rect(1, 4, 6, 1, WOOD)
        c.px(2, 7, DIRT)
        c.px(5, 7, DIRT)
    elif stage == 1:
        c.rect(1, 3, 1, 5, WOOD)
        c.rect(6, 3, 1, 5, WOOD)
        c.rect(1, 3, 6, 1, WOOD)
        c.rect(2, 5, 4, 1, DIRT)
        c.rect(2, 6, 4, 2, SHADOW)
        c.px(2, 4, SKIN)
        c.px(5, 4, SKIN)
    else:
        c.rect(0, 4, 8, 1, WOOD)
        c.rect(1, 3, 6, 1, WOOD)
        c.rect(2, 2, 4, 1, WOOD)
        c.rect(1, 5, 6, 3, SHADOW)
        c.rect(2, 5, 1, 2, WOOD)
        c.rect(5, 5, 1, 2, WOOD)
        c.rect(3, 5, 2, 3, WOOD)
        c.px(3, 6, OUTLINE)
        c.px(4, 6, OUTLINE)
        c.px(3, 7, OUTLINE)
        c.px(4, 7, OUTLINE)
        c.px(2, 4, SKIN)
        c.px(5, 4, SKIN)
    c.outline()
    return c


def corpse_tile(rng):
    c = Canvas(8, 8)
    c.rect(1, 5, 6, 2, SHADOW)
    c.rect(1, 4, 6, 1, BONE)
    c.px(1, 5, BONE)
    c.px(6, 5, BONE)
    c.px(2, 6, BONE)
    c.px(5, 6, BONE)
    for _ in range(4):
        c.px(rng.randrange(1, 7), 6 + rng.randrange(2), BLOOD)
    c.outline()
    return c


def build_tiles():
    rng = random.Random(SEED + 1)
    cells = []
    cells += [grass_tile(rng), grass_tile(rng), grass_tile(rng)]
    cells += [dirt_tile(rng), dirt_tile(rng)]
    cells += [water_tile(0), water_tile(3)]
    cells += [rock_tile(rng, True), rock_tile(rng, False)]
    cells += [tree_tile(rng, 0), tree_tile(rng, 1)]
    cells += [bush_tile(True), bush_tile(False)]
    cells += [well_tile()]
    cells += [altar_tile(False), altar_tile(True)]
    cells += [fog_tile(0), fog_tile(1)]
    cells += [shelter_tile(0), shelter_tile(1), shelter_tile(2)]
    cells += [corpse_tile(rng)]
    cells += [grass_tile(rng, True), Canvas(8, 8)]
    for m in range(16):
        cells.append(ground_edge(random.Random(SEED + 300 + m), m, 0))
    for m in range(16):
        cells.append(ground_edge(random.Random(SEED + 400 + m), m, 1, 0))
    for m in range(16):
        cells.append(ground_edge(random.Random(SEED + 400 + m), m, 1, 4))
    img = sheet(8, 9, 8, 8)
    for i, cell in enumerate(cells):
        paste_cell(img, cell, 8, 8, 8, i)
    return img


# --------------------------------------------------------------- decoration ---
def build_decor():
    """16x16 cells, flat ground detail with no outline."""
    cell = 16
    items = []

    def base():
        return Canvas(cell, cell)

    c = base()
    c.rect(6, 10, 4, 1, GRASS_D)
    for x, y in ((6, 8), (8, 7), (9, 9), (7, 9)):
        c.px(x, y, GRASS_L)
    items.append(c)

    c = base()
    c.rect(7, 10, 1, 3, GRASS_D)
    c.px(7, 9, BONE)
    c.px(6, 9, BONE)
    c.px(8, 9, BONE)
    c.px(7, 8, BONE)
    c.px(10, 11, GRASS_L)
    items.append(c)

    c = base()
    for x, y in ((4, 11), (5, 11), (4, 12), (9, 9), (10, 10)):
        c.px(x, y, STONE_L if (x + y) % 3 else STONE_D)
    items.append(c)

    c = base()
    c.rect(6, 9, 3, 1, BLOOD)
    c.rect(7, 7, 1, 2, BONE)
    c.px(6, 10, BONE)
    c.px(8, 10, BONE)
    items.append(c)

    c = base()
    c.px(5, 9, WOOD)
    c.px(6, 9, WOOD)
    c.px(5, 10, WOOD)
    c.rect(5, 11, 3, 2, WOOD)
    c.px(8, 12, SHADOW)
    items.append(c)

    c = base()
    for x, y in ((4, 8), (10, 12), (6, 13), (11, 7)):
        c.px(x, y, GRASS_L if (x + y) % 2 else GRASS_D)
    items.append(c)

    c = base()
    c.rect(5, 10, 5, 1, BONE)
    c.px(5, 9, BONE)
    c.px(9, 9, BONE)
    c.px(7, 11, SHADOW)
    items.append(c)

    c = base()
    c.rect(6, 9, 2, 4, WATER_D)
    c.px(6, 8, WATER)
    c.px(7, 8, WATER)
    items.append(c)

    c = base()
    for x, h in ((5, 9), (6, 11), (7, 8), (8, 10), (9, 7)):
        for y in range(14 - h, 14):
            c.px(x, y, GRASS_D if y % 3 else GRASS)
        c.px(x, 14 - h, GRASS_L)
    c.rect(4, 14, 7, 1, SHADOW)
    items.append(c)

    c = base()
    c.rect(6, 10, 5, 2, GRASS_D)
    c.rect(7, 9, 3, 1, GRASS)
    c.px(9, 11, WATER_D)
    c.px(8, 10, GRASS_L)
    c.px(7, 11, BONE)
    items.append(c)

    return items


def build_decor_sheet(items):
    img = sheet(4, 3, 16, 16)
    for i, cell in enumerate(items):
        paste_cell(img, cell, 4, 16, 16, i)
    return img


# ---------------------------------------------------------------- overlays ---
BAYER = [
    [0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5],
]


def build_vignette(w, h, strength=0.42, tint=OUTLINE):
    img = Image.new("RGBA", (w, h), CLEAR)
    cx, cy = (w - 1) * 0.5, (h - 1) * 0.5
    max_d = (cx * cx + cy * cy) ** 0.5
    for y in range(h):
        for x in range(w):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / max_d
            v = (d - 0.42) / 0.58
            if v <= 0.0:
                continue
            v = min(1.0, v) ** 1.35 * strength + strength * 0.25
            if v * 16.0 > BAYER[x % 4][y % 4]:
                img.putpixel((x, y), tint)
    return img


def build_title_bg(w=480, h=270):
    img = Image.new("RGBA", (w, h), SHADOW)
    rng = random.Random(SEED + 808)
    # a faint neural web
    nodes = []
    for _ in range(7):
        nodes.append((rng.randrange(30, w - 30), rng.randrange(30, h - 30)))
    for i, (x0, y0) in enumerate(nodes):
        for j in range(i + 1, len(nodes)):
            x1, y1 = nodes[j]
            if (x0 - x1) ** 2 + (y0 - y1) ** 2 > 150 ** 2:
                continue
            steps = max(abs(x1 - x0), abs(y1 - y0))
            for k in range(steps):
                if (k + i + j) % 3 == 0:
                    continue
                x = x0 + int((x1 - x0) * k / max(1, steps))
                y = y0 + int((y1 - y0) * k / max(1, steps))
                if 0 <= x < w and 0 <= y < h:
                    img.putpixel((x, y), OUTLINE)
    for (x, y) in nodes:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if 0 <= x + dx < w and 0 <= y + dy < h:
                    img.putpixel((x + dx, y + dy), STONE_D if (dx + dy) % 2 else OUTLINE)
    # a horizon line and stars
    for x in range(w):
        img.putpixel((x, 205), OUTLINE)
    for _ in range(24):
        x, y = rng.randrange(w), rng.randrange(10, 190)
        img.putpixel((x, y), STONE_D if rng.random() < 0.5 else OUTLINE)
    vig = build_vignette(w, h, 0.5)
    img.alpha_composite(vig)
    return img


def build_smoke():
    img = sheet(3, 1, 8, 8)
    for f in range(3):
        c = Canvas(8, 8)
        rng = random.Random(SEED + 900 + f)
        for k in range(3):
            px = 2 + k * 2 + (f % 2)
            py = 5 - k * 2 - f
            for dx in range(-1, 2):
                for dy in range(-1, 2):
                    if abs(dx) + abs(dy) <= 1:
                        c.px(px + dx, py + dy, STONE_L if (dx + dy + f) % 2 else STONE_D)
        paste_cell(img, c, 3, 8, 8, f)
    return img


def build_canopy_shadow():
    img = Image.new("RGBA", (32, 16), CLEAR)
    cx, cy = 15.5, 7.5
    for y in range(16):
        for x in range(32):
            d = ((x - cx) / 15.0) ** 2 + ((y - cy) / 7.0) ** 2
            if d <= 1.0 and (x * 3 + y) % 4 == 0:
                img.putpixel((x, y), SHADOW)
    for y in range(6, 10):
        for x in range(11, 21):
            if (x + y) % 4 == 0:
                img.putpixel((x, y), SHADOW)
    return img


# ----------------------------------------------------------- villagers 8x12 ---
ROBES = [BLOOD, WATER, BONE, DIRT, FIRE, STONE_D]
POSES = ["walk0", "walk1", "walk2", "walk3", "idle0", "idle1",
         "pray0", "pray1", "sleep", "eat", "flee0", "flee1", "dead",
         "gather0", "build0", "comfort0"]


def villager(seed, variant, pose):
    """8x12, 3/4 top-down. Standing poses keep their feet on row 11."""
    rng = random.Random(SEED * 131 + seed * 17 + variant * 7 + POSES.index(pose))
    robe = ROBES[variant]
    robe_light = [BONE, WATER, BONE, SKIN, BONE, STONE_L][variant]
    robe_dark = SHADOW
    hair = [WOOD, SHADOW, BLOOD, BONE, WOOD, SHADOW][variant]
    sash = [BONE, FIRE, WATER, WATER, BONE, BONE][variant]
    skin = SKIN
    c = Canvas(8, 12)

    # ---------------------------------------------------------- lying poses
    if pose in ("dead", "sleep"):
        c.rect(0, 8, 5, 3, robe)
        c.rect(0, 10, 5, 1, robe_dark)
        c.px(0, 8, robe_light)
        c.rect(5, 7, 2, 3, skin)          # head on the ground
        c.px(5, 7, hair)
        c.px(6, 7, hair)
        if pose == "dead":
            c.px(5, 8, OUTLINE)
            c.px(6, 8, OUTLINE)
            c.px(1, 11, BLOOD)
            c.px(2, 11, BLOOD)
            c.px(1, 6, BONE)
        else:
            c.px(6, 9, OUTLINE)           # closed eye
        c.outline()
        return c

    kneeling = pose.startswith("pray")
    f = 0
    if pose.startswith("walk") or pose.startswith("flee") or kneeling:
        f = int(pose[-1])

    head_y = 2 if kneeling else 1
    body_y = 7 if kneeling else 6

    # legs -- standing only, feet always on row 11
    if not kneeling:
        legs = [(2, 4), (1, 4), (2, 5), (2, 4)]
        if pose.startswith("flee"):
            legs = [(0, 5), (0, 6)]
        ll, lr = legs[min(f, len(legs) - 1)]
        c.rect(ll, 10, 1, 2, robe_dark)
        c.rect(lr, 10, 1, 2, robe_dark)
        c.px(ll, 11, WOOD)
        c.px(lr, 11, WOOD)

    # robe
    c.rect(2, body_y, 4, 3, robe)
    c.rect(2, body_y, 1, 3, robe_light)
    c.rect(5, body_y, 1, 3, robe_dark)
    c.rect(1, body_y + 3, 6, 1, robe)
    c.px(1, body_y + 3, robe_light)
    c.px(5, body_y + 3, robe_dark)
    c.px(6, body_y + 3, robe_dark)
    if kneeling:
        c.rect(1, body_y + 4, 6, 1, robe_dark)   # knees on the ground

    # a bright sash: the strongest read at 1x, different on every variant
    for i in range(1, 5):
        c.px(1 + i, body_y + 1 + (i % 2), sash)
    c.px(1, body_y, sash)
    c.px(5, body_y, sash)

    # arms
    swing = [0, -1, 0, 1][f] if pose.startswith("walk") else 0
    if pose == "eat":
        c.rect(1, body_y + 1, 1, 3, robe)
        c.rect(6, body_y + 1, 1, 2, robe)
        c.px(6, 5, skin)                  # forearm to the chin
        c.px(5, 5, skin)                  # hand
        c.px(6, 6, BLOOD)                 # berry
    elif pose == "gather0":
        c.rect(1, body_y + 1, 1, 2, robe)
        c.rect(6, body_y + 1, 1, 2, robe)
        c.px(2, body_y + 4, skin)
        c.px(5, body_y + 4, skin)
        c.rect(2, body_y + 5, 4, 2, WOOD)  # basket
        c.px(3, body_y + 5, GRASS_L)
        c.px(4, body_y + 5, GRASS_L)
    elif pose == "build0":
        c.rect(1, body_y + 1, 1, 3, robe)
        c.rect(6, body_y, 1, 2, robe)
        c.px(7, body_y - 1, WOOD)          # raised hammer
        c.px(7, body_y - 2, STONE_L)
        c.px(7, body_y + 2, skin)
    elif pose == "comfort0":
        c.rect(0, body_y + 1, 1, 2, robe)  # arms open
        c.rect(7, body_y + 1, 1, 2, robe)
        c.px(0, body_y + 3, skin)
        c.px(7, body_y + 3, skin)
        c.px(3, body_y + 3, BONE)
        c.px(4, body_y + 3, BONE)
    elif kneeling:
        c.rect(1, body_y, 1, 3, robe)
        c.rect(6, body_y, 1, 3, robe)
        c.px(2, body_y, skin)
        c.px(3, body_y + (1 if f else 0), skin)   # clasped hands
        c.px(4, body_y + (1 if f else 0), skin)
        c.px(5, body_y, skin)
    elif pose.startswith("flee"):
        c.rect(0, body_y + 1, 1, 2, robe)  # arms swept back
        c.rect(7, body_y + 1, 1, 2, robe)
        c.px(0, body_y + 3, skin)
        c.px(7, body_y + 3, skin)
    else:
        c.rect(1 + swing, body_y + 1, 1, 3, robe)
        c.rect(6 - swing, body_y + 1, 1, 3, robe)
        c.px(1 + swing, body_y + 3, skin)
        c.px(6 - swing, body_y + 3, skin)

    # head: 6 wide, 5 tall
    c.rect(1, head_y, 6, 5, skin)

    # headwear per variant -- silhouette is the tell
    if variant == 0:      # round hood with a hanging front flap
        c.rect(1, head_y, 6, 2, robe)
        c.rect(1, head_y + 2, 1, 4, robe)
        c.rect(6, head_y + 2, 1, 4, robe)
        c.px(1, head_y + 6, robe)
        c.px(2, head_y, robe_light)
        c.px(3, head_y, robe_light)
        c.px(2, head_y + 1, robe_light)
    elif variant == 1:    # tall pointed hood
        c.px(3, head_y - 1, robe)
        c.px(4, head_y - 1, robe)
        c.rect(2, head_y, 4, 1, robe)
        c.px(1, head_y + 1, robe)
        c.px(6, head_y + 1, robe)
        c.px(1, head_y + 2, robe)
        c.px(6, head_y + 2, robe)
        c.px(6, head_y + 4, robe)
        c.px(2, head_y, robe_light)
        c.px(5, head_y, robe_light)
    elif variant == 2:    # long red hair with a bone headband
        c.rect(1, head_y, 6, 2, hair)
        c.rect(1, head_y + 2, 1, 5, hair)
        c.rect(6, head_y + 2, 1, 5, hair)
        c.px(1, head_y + 7, hair)
        c.px(6, head_y + 7, hair)
        c.rect(1, head_y + 2, 6, 1, BONE)
        c.px(2, head_y + 1, hair)
        c.px(3, head_y, hair)
    elif variant == 3:    # bald with a beard
        c.px(2, head_y, BONE)
        c.px(3, head_y, BONE)
        c.px(2, head_y + 1, BONE)
        c.rect(2, head_y + 4, 4, 1, BONE)          # beard
        c.px(1, head_y + 4, BONE)
        c.px(6, head_y + 4, BONE)
        c.px(1, head_y + 1, hair)
        c.px(6, head_y + 1, hair)
    elif variant == 4:    # wide brim hat with a fire band
        c.rect(1, head_y + 1, 6, 1, WOOD)          # brim
        c.rect(2, head_y, 4, 1, WOOD)              # crown
        c.rect(2, head_y - 1, 4, 1, WOOD)          # tall crown
        c.rect(3, head_y - 1, 2, 1, FIRE)
        c.rect(2, head_y + 1, 4, 1, FIRE)          # band
        c.px(1, head_y + 3, hair)
        c.px(6, head_y + 3, hair)
        c.px(2, head_y + 2, skin)
    else:                 # cap with a side brim and a bone feather
        c.rect(2, head_y, 4, 1, STONE_D)
        c.px(5, head_y + 1, STONE_D)
        c.px(6, head_y + 1, STONE_D)
        c.px(1, head_y + 1, hair)
        c.px(1, head_y + 2, hair)
        c.px(2, head_y, STONE_L)
        c.px(6, head_y - 1, BONE)
        c.px(7, head_y - 2, BONE)

    # face: eyes on row +3, mouth on row +4
    if kneeling:
        c.px(3, head_y + 4, OUTLINE)               # eyes lowered
        c.px(5, head_y + 4, OUTLINE)
    elif pose.startswith("flee"):
        c.px(3, head_y + 3, OUTLINE)
        c.px(5, head_y + 3, OUTLINE)
        c.px(4, head_y + 4, BONE)                  # open mouth
    else:
        c.px(3, head_y + 3, OUTLINE)
        c.px(5, head_y + 3, OUTLINE)
        c.px(4, head_y + 4, OUTLINE if variant == 3 else SHADOW)
    c.outline()
    return c


def build_villagers():
    img = sheet(len(POSES), 6, 8, 12)
    for v in range(6):
        for f, pose in enumerate(POSES):
            cell = villager(0, v, pose)
            cx, cy = f * 8, v * 12
            for y in range(12):
                for x in range(8):
                    p = cell.img.getpixel((x, y))
                    if p[3]:
                        img.putpixel((cx + x, cy + y), p)
    return img


# ------------------------------------------------------------------- wolf ---
def wolf(pose):
    c = Canvas(12, 8)
    body_y = 2
    if pose == "dead":
        c.rect(2, 4, 7, 2, STONE_D)      # body on its side
        c.rect(8, 3, 2, 3, STONE_D)      # head
        c.px(10, 3, STONE_D)
        c.px(9, 4, BLOOD)                # x eye
        c.px(9, 5, BLOOD)
        c.rect(2, 6, 1, 2, STONE_D)      # stiff legs up
        c.rect(5, 6, 1, 2, STONE_D)
        c.px(3, 7, BLOOD)
        c.px(6, 7, BLOOD)
        c.px(4, 2, STONE_D)              # tail
        c.outline()
        return c

    legs = [(2, 5, 3), (1, 6, 3), (3, 4, 3), (2, 5, 3)]
    if pose.startswith("walk"):
        f = int(pose[-1])
        lf, rf, body_y = legs[f]
        body_y = 2 + (1 if f in (1, 3) else 0)
        c.rect(lf, 6, 1, 1, SHADOW)
        c.rect(rf, 6, 1, 1, SHADOW)
        c.rect(lf + 2, 6, 1, 1, SHADOW)
        c.rect(rf + 2, 6, 1, 1, SHADOW)
    else:
        c.rect(2, 6, 1, 1, SHADOW)
        c.rect(5, 6, 1, 1, SHADOW)
        c.rect(9, 6, 1, 1, SHADOW)
        c.rect(7, 6, 1, 1, SHADOW)
    # tail
    c.px(1, body_y + 1, STONE_D)
    c.px(2, body_y + 1, STONE_D)
    c.px(1, body_y, STONE_D)
    # body
    c.rect(3, body_y, 6, 3, STONE_D)
    c.rect(3, body_y, 1, 3, STONE_D)
    c.px(4, body_y - 1, STONE_L)         # shoulder highlight
    c.rect(3, body_y + 2, 6, 1, SHADOW)
    # head
    c.rect(8, body_y - 1, 3, 3, STONE_D)
    c.px(10, body_y, STONE_D)            # snout
    c.px(8, body_y - 2, STONE_D)         # ear
    c.px(10, body_y - 2, STONE_D)        # ear
    c.px(8, body_y - 1, STONE_L)         # brow light
    if pose.startswith("attack"):
        f = int(pose[-1])
        c.rect(7, body_y, 1, 3, STONE_D)
        c.rect(5, body_y + 3, 1, 2, STONE_D)   # lunging foreleg
        c.rect(9, body_y + 3, 1, 2, STONE_D)
        if f == 1:
            c.px(11, body_y + 1, BLOOD)        # open mouth
            c.px(11, body_y + 2, BONE)
            c.px(5, body_y + 4, BLOOD)
        c.px(9, body_y, BLOOD)                 # eye
    else:
        c.px(9, body_y - 1, BLOOD)             # eye
        c.px(10, body_y + 1, BONE)             # tooth
    c.outline()
    return c


def build_wolf():
    poses = ["walk0", "walk1", "walk2", "walk3", "attack0", "attack1", "dead"]
    img = sheet(len(poses), 1, 12, 8)
    for i, p in enumerate(poses):
        paste_cell(img, wolf(p), len(poses), 12, 8, i)
    return img


# ------------------------------------------------------------------- fire ---
def fire_frame(f, lit=True):
    c = Canvas(8, 12)
    c.rect(1, 9, 6, 2, WOOD)
    c.rect(1, 11, 6, 1, WOOD)
    c.px(2, 9, DIRT)
    c.px(4, 9, DIRT)
    if lit:
        c.px(2, 10, BLOOD)
        c.px(6, 10, BLOOD)
        tips = [(4, 2), (3, 1), (5, 1), (4, 2)]
        tx = tips[f][0]
        ty = tips[f][1]
        c.rect(2, 6, 4, 3, FIRE)
        c.rect(3, 4, 2, 4, FIRE)
        c.px(tx, ty, FIRE)
        c.px(3, 5, FIRE)
        c.rect(3, 7, 2, 2, BONE)
        c.px(4, 8, BONE)
        c.px(2, 8, FIRE)
        c.px(5, 7, FIRE)
        c.px(6, 8, BLOOD)
        if f % 2 == 0:
            c.px(1, 7, FIRE)
        else:
            c.px(6, 6, FIRE)
    else:
        c.rect(2, 8, 4, 1, SHADOW)
        c.px(3, 7, SHADOW)
        c.px(4, 6, SHADOW)
        c.px(4, 5, STONE_D)
        c.px(3, 10, SHADOW)
    c.outline()
    return c


def build_fire():
    img = sheet(5, 1, 8, 12)
    for i in range(4):
        paste_cell(img, fire_frame(i, True), 5, 8, 12, i)
    paste_cell(img, fire_frame(0, False), 5, 8, 12, 4)
    return img


# ------------------------------------------------------------ omen / fx ---
def omen_frame(f):
    c = Canvas(8, 8)
    cx = cy = 3.5
    ring = [(3, 0), (5, 0), (6, 2), (6, 5), (5, 7), (3, 7), (1, 5), (0, 2)]
    for i, (x, y) in enumerate(ring):
        if (i + f) % 2 == 0:
            c.px(x, y, DIVINE)
    # three arms rotating around the pupil
    a0 = f * math.pi / 3
    for arm in range(3):
        a = a0 + arm * math.tau / 3
        for r in (1, 2, 3):
            c.px(round(cx + math.cos(a) * r), round(cy + math.sin(a) * r), DIVINE)
    c.px(3, 3, BONE)
    c.px(4, 4, BONE)
    return c


def build_omen():
    img = sheet(6, 1, 8, 8)
    for i in range(6):
        paste_cell(img, omen_frame(i), 6, 8, 8, i)
    return img


def miracle_frame(f):
    c = Canvas(16, 16)
    cx = cy = 7.5
    if f < 6:
        r = 1.2 + f * 1.0
        for y in range(16):
            for x in range(16):
                d = math.hypot(x - cx, y - cy)
                if abs(d - r) < 0.55:
                    c.px(x, y, DIVINE)
                elif abs(d - r) < 1.2 and (x + y + f) % 2 == 0:
                    c.px(x, y, DIVINE)
        for k in range(1, f + 2):
            for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
                x = round(cx + dx * k)
                y = round(cy + dy * k)
                if f >= 2 and (x + y) % 2 == 0:
                    c.px(x, y, DIVINE)
        if f >= 1:
            c.px(7, 7, BONE)
            c.px(8, 8, BONE)
        if f >= 3:
            c.px(7, 8, DIVINE)
            c.px(8, 7, DIVINE)
    else:
        rng = random.Random(SEED + 300 + f)
        for _ in range(10):
            a = rng.random() * math.tau
            rr = 3 + rng.random() * 5
            c.px(round(cx + math.cos(a) * rr), round(cy + math.sin(a) * rr),
                 DIVINE if rng.random() < 0.8 else BONE)
    return c


def build_miracle():
    img = sheet(8, 1, 16, 16)
    for i in range(8):
        paste_cell(img, miracle_frame(i), 8, 16, 16, i)
    return img


def punish_frame(f):
    c = Canvas(16, 16)
    cx, cy = 8, 8
    if f < 4:
        rng = random.Random(SEED + 40 + f)
        for _ in range(14 + f * 8):
            a = rng.random() * math.tau
            rr = rng.random() * (2 + f * 1.7)
            x = round(cx - 0.5 + math.cos(a) * rr)
            y = round(cy - 0.5 + math.sin(a) * rr)
            c.px(x, y, BLOOD if (x + y) % 4 else OUTLINE)
        # hard dark core with a red rim
        c.rect(6, 6, 4, 4, OUTLINE)
        c.rect(7, 7, 2, 2, BLOOD)
        for _ in range(3 + f):
            x = rng.randrange(1, 15)
            y = rng.randrange(1, 15)
            c.px(x, y, BLOOD)
            c.px(x, y + 1, BLOOD if (x % 2) else OUTLINE)
    else:
        rng = random.Random(SEED + 55 + f)
        for _ in range(9):
            c.px(rng.randrange(1, 15), rng.randrange(1, 15), BLOOD)
        c.px(7, 8, BLOOD)
        c.px(8, 7, BLOOD)
    return c


def build_punish():
    img = sheet(6, 1, 16, 16)
    for i in range(6):
        paste_cell(img, punish_frame(i), 6, 16, 16, i)
    return img


# ------------------------------------------------------------------ icons ---
def icon_omen():
    c = Canvas(16, 16)
    for i in range(6):
        x = (3, 8, 12, 8, 4, 8)[i]
    c.rect(4, 2, 8, 1, DIVINE)
    c.rect(2, 4, 1, 8, DIVINE)
    c.rect(13, 4, 1, 8, DIVINE)
    c.rect(4, 13, 8, 1, DIVINE)
    c.rect(5, 5, 6, 1, DIVINE)
    c.rect(5, 10, 6, 1, DIVINE)
    c.rect(5, 5, 1, 6, DIVINE)
    c.rect(10, 5, 1, 6, DIVINE)
    c.px(5, 5, BONE)
    c.px(10, 5, BONE)
    return c


def icon_dream():
    c = Canvas(16, 16)
    # crescent moon
    c.rect(4, 2, 5, 1, BONE)
    c.rect(3, 3, 2, 4, BONE)
    c.rect(3, 7, 3, 3, BONE)
    c.rect(4, 10, 3, 1, BONE)
    c.rect(7, 9, 3, 1, BONE)
    c.px(11, 3, BONE)
    c.px(12, 2, BONE)
    c.px(12, 4, BONE)
    c.px(13, 3, BONE)
    c.px(10, 6, BONE)
    c.rect(9, 11, 1, 2, GRASS_L)
    c.px(8, 12, GRASS_L)
    return c


def icon_small():
    c = Canvas(16, 16)
    c.rect(6, 2, 4, 12, DIVINE)
    c.rect(2, 6, 12, 4, DIVINE)
    c.rect(6, 6, 4, 4, BONE)
    c.px(6, 2, BONE)
    c.px(9, 13, BONE)
    return c


def icon_great():
    c = Canvas(16, 16)
    c.rect(5, 1, 6, 14, DIVINE)
    c.rect(1, 5, 14, 6, DIVINE)
    c.rect(4, 4, 8, 8, DIVINE)
    c.rect(5, 5, 6, 6, BONE)
    c.rect(6, 6, 4, 4, DIVINE)
    c.px(1, 1, DIVINE)
    c.px(14, 1, DIVINE)
    c.px(1, 14, DIVINE)
    c.px(14, 14, DIVINE)
    return c


def icon_punish():
    c = Canvas(16, 16)
    c.rect(7, 2, 2, 5, BLOOD)
    c.rect(3, 5, 3, 2, BLOOD)
    c.rect(10, 5, 3, 2, BLOOD)
    c.rect(7, 7, 2, 7, BLOOD)
    c.rect(3, 9, 3, 2, BLOOD)
    c.rect(10, 9, 3, 2, BLOOD)
    c.px(6, 8, OUTLINE)
    c.px(9, 8, OUTLINE)
    return c


def icon_silence():
    c = Canvas(16, 16)
    # a mouth with a line through it, drawn in bone
    c.rect(3, 5, 1, 6, BONE)
    c.rect(4, 4, 1, 1, BONE)
    c.rect(4, 11, 1, 1, BONE)
    c.rect(5, 3, 6, 1, BONE)
    c.rect(5, 12, 6, 1, BONE)
    c.rect(11, 4, 1, 1, BONE)
    c.rect(11, 11, 1, 1, BONE)
    c.rect(12, 5, 1, 6, BONE)
    c.rect(2, 7, 12, 2, BLOOD)
    return c


def build_icons():
    makers = [icon_omen, icon_dream, icon_small, icon_great, icon_punish, icon_silence]
    img = sheet(len(makers), 2, 16, 16)
    for i, mk in enumerate(makers):
        normal = mk()
        paste_cell(img, normal, len(makers), 16, 16, i)
        # disabled: same silhouette, flat stone on a dark plate
        dis = Canvas(16, 16)
        dis.rect(1, 1, 14, 14, SHADOW)
        for y in range(16):
            for x in range(16):
                p = normal.img.getpixel((x, y))
                if p[3] and not (x in (0, 15) or y in (0, 15)):
                    dis.px(x, y, STONE_D)
        paste_cell(img, dis, len(makers), 16, 16, len(makers) + i)
    return img


# --------------------------------------------------------------- ui panel ---
def build_ui_panel():
    """24x120: panel bg, then button normal/hover/pressed/disabled."""
    img = Image.new("RGBA", (24, 120), CLEAR)
    rng = random.Random(SEED + 7)

    def plate(y, fill, top, bot, border, inner=True, density=29):
        for yy in range(24):
            for xx in range(24):
                col = fill
                if xx in (0, 23) or yy in (0, 23):
                    col = border
                elif yy == 1 or xx == 1:
                    col = top
                elif yy == 22 or xx == 22:
                    col = bot
                img.putpixel((xx, y + yy), col)
        if inner and density < 40:
            for yy in range(2, 22):
                for xx in range(2, 22):
                    if (xx * 7 + yy * 13 + y) % density == 0:
                        img.putpixel((xx, y + yy), bot)

    plate(0, SHADOW, STONE_D, OUTLINE, OUTLINE, inner=False)
    plate(24, STONE_D, STONE_L, SHADOW, OUTLINE, inner=False)     # normal
    plate(48, STONE_L, BONE, STONE_D, OUTLINE)                    # hover
    plate(72, SHADOW, STONE_D, OUTLINE, OUTLINE)                  # pressed
    plate(96, SHADOW, SHADOW, SHADOW, STONE_D, inner=False)       # disabled
    # disabled hatch
    for yy in range(98, 118, 2):
        for xx in range(2, 22):
            img.putpixel((xx, yy), SHADOW)
    return img


# -------------------------------------------------------------- light.png ---
def build_light():
    img = Image.new("RGBA", (64, 64), CLEAR)
    cx = cy = 31.5
    for y in range(64):
        for x in range(64):
            dx, dy = x - cx, y - cy
            d = math.hypot(dx, dy) / 31.5
            if d <= 0.18:
                img.putpixel((x, y), BONE)
            elif d <= 0.38:
                img.putpixel((x, y), BONE)
            elif d <= 0.58:
                if (x % 2 == 0 and y % 2 == 0):
                    img.putpixel((x, y), BONE)
            elif d <= 0.76:
                if (x % 2 == 0 and y % 2 == 0) and (x + y) % 4 == 0:
                    img.putpixel((x, y), BONE)
            elif d <= 0.92:
                if (x % 4 == 0 and y % 4 == 0) and ((x // 4 + y // 4) % 2 == 0):
                    img.putpixel((x, y), BONE)
    return img


# ---------------------------------------------------------------- lettering ---
FONT5 = {
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "N": ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    " ": ["00000"] * 7,
    "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
}


def draw_text_img(img, text, x, y, col=BONE, shadow=True):
    cx = x
    for ch in text:
        rows = FONT5.get(ch, FONT5[" "])
        for ry, row in enumerate(rows):
            for rx, bit in enumerate(row):
                if bit == "1":
                    if shadow and 0 <= cx + rx < img.width and 0 <= y + ry + 1 < img.height:
                        img.putpixel((cx + rx, y + ry + 1), OUTLINE)
                    if 0 <= cx + rx < img.width and 0 <= y + ry < img.height:
                        img.putpixel((cx + rx, y + ry), col)
        cx += len(rows[0]) + 1


def draw_text(c, text, x, y, scale, col, shadow=True):
    cx = x
    for ch in text:
        rows = FONT5.get(ch, FONT5[" "])
        for ry, row in enumerate(rows):
            for rx, bit in enumerate(row):
                if bit == "1":
                    if shadow:
                        c.rect(cx + rx * scale, y + (ry + 1) * scale, scale, scale, OUTLINE)
                    c.rect(cx + rx * scale, y + ry * scale, scale, scale, col)
        cx += (len(rows[0]) + 1) * scale


def build_logo():
    c = Canvas(160, 32)
    # neuron at the left: soma + dendrites (kept non-divine: this is a wordmark)
    c.rect(9, 13, 7, 7, STONE_L)
    c.rect(11, 15, 3, 3, BONE)
    for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0), (-1, -1), (1, -1), (-1, 1), (1, 1)):
        c.line(12, 16, 12 + dx * 9, 16 + dy * 9, STONE_L)
    c.px(3, 7, BONE)
    c.px(21, 7, BONE)
    c.px(3, 25, BONE)
    c.px(21, 25, BONE)
    c.rect(9, 13, 7, 1, BONE)
    draw_text(c, "ONE", 34, 2, 2, BONE)
    draw_text(c, "NEURON", 34, 17, 2, GRASS_L)
    return c.img


def build_app_icon():
    img = Image.new("RGBA", (512, 512), OUTLINE)
    # sky bands
    for i, col in enumerate((OUTLINE, SHADOW)):
        img.paste(col, (0, i * 40, 512, (i + 1) * 40))
    # stars
    rng = random.Random(SEED + 99)
    for _ in range(40):
        x, y = rng.randrange(8, 504), rng.randrange(8, 300)
        img.putpixel((x, y), BONE if rng.random() < 0.5 else STONE_D)
    # hills
    for y in range(300, 512):
        for x in range(512):
            h = 300 + int(46 * math.sin(x / 96.0) + 22 * math.sin(x / 41.0))
            if y > h:
                img.putpixel((x, y), STONE_D if y < h + 40 else SHADOW)
    # valley floor
    for y in range(400, 512):
        for x in range(512):
            if img.getpixel((x, y))[3] and y > 410:
                img.putpixel((x, y), GRASS_D if y < 460 else GRASS)
    # one glowing neuron, added last so it reads on top
    cx, cy = 256, 220
    for r in range(120, 0, -12):
        for a in range(0, 360, 2):
            x = round(cx + math.cos(a * math.pi / 180) * r)
            y = round(cy + math.sin(a * math.pi / 180) * r)
            if (x + y) % 2 == 0 and r > 70:
                img.putpixel((x, y), DIVINE if r < 55 else (DIVINE if (x // 3) % 2 else OUTLINE))
    for a in range(0, 360, 30):
        x0 = round(cx + math.cos(a * math.pi / 180) * 26)
        y0 = round(cy + math.sin(a * math.pi / 180) * 26)
        x1 = round(cx + math.cos(a * math.pi / 180) * 104)
        y1 = round(cy + math.sin(a * math.pi / 180) * 104)
        for t in range(0, 100, 2):
            x = round(x0 + (x1 - x0) * t / 100)
            y = round(y0 + (y1 - y0) * t / 100)
            for dx, dy in ((0, 0), (1, 0), (0, 1)):
                img.putpixel((x + dx, y + dy), DIVINE)
        for k in range(3):
            img.putpixel((x1 + (k % 2), y1 - k), BONE)
    for y in range(cy - 26, cy + 26):
        for x in range(cx - 26, cx + 26):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 26 ** 2:
                img.putpixel((x, y), DIVINE)
    for y in range(cy - 14, cy + 14):
        for x in range(cx - 14, cx + 14):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 14 ** 2:
                img.putpixel((x, y), BONE)
    return img


# ---------------------------------------------------------------- props 2.5d ---
# Upright 2.5D props: every object has height, a lighter top face, a darker
# front face and a baked shadow. Cells are 24x28, art sits on the bottom edge.

PROP_W, PROP_H = 24, 28


def _ellipse(c, cx, cy, rx, ry, col):
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            if dx * dx + dy * dy <= 1.0:
                c.px(x, y, col)


def _shadow(c, cx, cy, rx, ry):
    for y in range(int(cy - ry), int(cy + ry) + 1):
        for x in range(int(cx - rx), int(cx + rx) + 1):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            if dx * dx + dy * dy <= 1.0 and (x + y) % 2 == 0:
                c.px(x, y, SHADOW)
    for y in range(int(cy - ry // 2), int(cy + ry // 2) + 1):
        for x in range(int(cx - rx // 2), int(cx + rx // 2) + 1):
            if (x + y) % 3 != 0:
                c.px(x, y, SHADOW)


def prop_tree(seed, variant):
    rng = random.Random(seed)
    c = Canvas(PROP_W, PROP_H)
    # trunk with a front face
    c.rect(11, 17, 3, 9, WOOD)
    c.rect(13, 17, 1, 9, STONE_D)
    c.px(10, 25, WOOD)
    c.px(14, 25, WOOD)
    c.px(11, 24, DIRT)
    cx, cy = 12 + (1 if variant else -1), 10
    rx, ry = (8.6, 8.8) if variant == 0 else (7.6, 8.2)
    _ellipse(c, cx, cy, rx, ry, GRASS_D)
    _ellipse(c, cx - 1.5, cy - 2.0, rx * 0.72, ry * 0.68, GRASS)
    _ellipse(c, cx - 2.5, cy - 3.0, rx * 0.42, ry * 0.36, GRASS_L)
    for _ in range(8):
        x = rng.randrange(int(cx - rx + 2), int(cx + rx - 1))
        y = rng.randrange(int(cy - ry + 2), int(cy + ry - 1))
        if c.img.getpixel((x, y))[3]:
            c.px(x, y, GRASS_L if rng.random() < 0.6 else GRASS_D)
    for y in range(int(cy + ry * 0.4), int(cy + ry)):
        for x in range(24):
            p = c.img.getpixel((x, y))
            if p[3] and p[:3] == GRASS_D[:3] and (x + y) % 3 == 0:
                c.px(x, y, SHADOW)
    c.outline()
    _shadow(c, 12, 26, 10, 2)
    return c


def prop_rock(seed, big):
    c = Canvas(PROP_W, PROP_H)
    rng = random.Random(seed)
    wd = 16 if big else 12
    x0 = 12 - wd // 2
    top = 16 if big else 18
    c.rect(x0, top + 3, wd, 6, STONE_D)          # front face
    c.rect(x0 + 1, top, wd - 3, 4, STONE_L)      # top face
    c.rect(x0 + 2, top - 1, wd - 7, 2, BONE)
    c.rect(x0, top + 8, wd, 1, SHADOW)
    c.px(x0 + 2, top + 5, STONE_L)
    c.px(x0 + wd - 2, top + 4, SHADOW)
    c.outline()
    _shadow(c, 12, 26, wd // 2 + 1, 2)
    return c


def prop_bush(seed, full):
    rng = random.Random(seed)
    c = Canvas(PROP_W, PROP_H)
    _ellipse(c, 12, 21, 8, 5, GRASS_D)
    _ellipse(c, 11, 19, 5, 3, GRASS)
    _ellipse(c, 10, 18, 3, 2, GRASS_L)
    c.rect(4, 25, 16, 1, SHADOW)
    for _ in range(6):
        x = rng.randrange(6, 19)
        y = rng.randrange(17, 24)
        if c.img.getpixel((x, y))[3]:
            c.px(x, y, GRASS_L if rng.random() < 0.5 else GRASS_D)
    c.outline()
    if full:
        for x, y in ((7, 20), (15, 19), (11, 24), (17, 22), (9, 17)):
            c.px(x, y, BLOOD)
            c.px(x, y - 1, BLOOD)
    _shadow(c, 12, 26, 9, 2)
    return c


def prop_well():
    c = Canvas(PROP_W, PROP_H)
    c.rect(4, 18, 16, 5, STONE_D)                 # front face
    c.rect(3, 15, 18, 4, STONE_L)                 # rim
    c.rect(6, 16, 12, 3, WATER_D)                 # water
    c.px(8, 16, WATER)
    c.px(12, 17, WATER)
    c.rect(4, 6, 2, 10, WOOD)                     # posts
    c.rect(18, 6, 2, 10, WOOD)
    c.rect(3, 5, 18, 2, WOOD)                     # beam
    c.px(4, 5, DIRT)
    c.px(5, 4, WOOD)
    c.px(18, 4, WOOD)
    c.rect(11, 9, 2, 4, WOOD)                     # rope
    c.px(12, 13, BONE)                            # bucket
    c.px(13, 13, BONE)
    c.rect(3, 23, 18, 1, OUTLINE)
    c.outline()
    _shadow(c, 12, 26, 10, 2)
    return c


def prop_altar(active):
    c = Canvas(PROP_W, PROP_H)
    c.rect(6, 21, 12, 3, STONE_D)                 # plinth
    c.rect(5, 18, 14, 3, STONE_L)                 # slab
    c.rect(4, 17, 16, 2, BONE)                    # top surface
    c.px(6, 17, STONE_L)
    c.px(17, 18, STONE_D)
    c.rect(6, 23, 12, 1, OUTLINE)
    c.outline()
    if active:
        for dx, dy in ((-3, 0), (3, 0), (0, -3), (0, 3), (-2, -2), (2, -2), (-2, 2), (2, 2)):
            c.px(12 + dx, 13 + dy, DIVINE)
        c.px(12, 13, BONE)
        c.px(12, 12, DIVINE)
    else:
        c.rect(9, 15, 6, 1, STONE_D)
        c.rect(10, 14, 4, 1, STONE_L)
    _shadow(c, 12, 26, 9, 2)
    return c


def prop_shelter(stage):
    c = Canvas(PROP_W, PROP_H)
    if stage == 0:
        c.rect(4, 12, 2, 13, WOOD)
        c.rect(18, 12, 2, 13, WOOD)
        c.rect(4, 12, 16, 1, WOOD)
        c.rect(6, 19, 12, 1, DIRT)
        c.px(4, 12, DIRT)
        c.px(19, 12, DIRT)
        c.outline()
    elif stage == 1:
        c.rect(3, 10, 2, 15, WOOD)
        c.rect(19, 10, 2, 15, WOOD)
        c.rect(3, 10, 18, 2, WOOD)
        c.rect(5, 12, 14, 3, DIRT)
        c.rect(5, 15, 14, 2, WOOD)
        c.rect(6, 17, 12, 7, SHADOW)
        c.rect(9, 20, 6, 4, WOOD)
        c.px(3, 10, DIRT)
        c.outline()
    else:
        c.rect(2, 15, 20, 2, WOOD)               # eaves
        c.rect(4, 12, 16, 3, WOOD)
        c.rect(6, 10, 12, 2, WOOD)
        c.rect(9, 8, 6, 2, WOOD)
        c.rect(3, 17, 18, 8, SHADOW)             # front wall
        c.rect(4, 17, 16, 1, STONE_D)
        c.rect(9, 19, 6, 6, WOOD)                # door
        c.rect(10, 20, 1, 4, OUTLINE)
        c.rect(14, 20, 1, 4, OUTLINE)
        c.rect(6, 18, 2, 2, BONE)                # windows
        c.rect(16, 18, 2, 2, BONE)
        c.px(2, 15, DIRT)
        c.px(21, 15, DIRT)
        c.outline()
    _shadow(c, 12, 26, 11, 2)
    return c


def prop_corpse():
    c = Canvas(PROP_W, PROP_H)
    c.rect(4, 22, 14, 3, STONE_D)
    c.rect(4, 24, 14, 1, SHADOW)
    c.rect(17, 21, 3, 3, BONE)
    c.px(19, 22, OUTLINE)
    c.px(8, 22, BLOOD)
    c.px(11, 23, BLOOD)
    c.px(6, 25, BLOOD)
    c.outline()
    _shadow(c, 12, 26, 8, 2)
    return c


def prop_fire(frame, lit=True):
    c = Canvas(PROP_W, PROP_H)
    c.rect(5, 23, 14, 3, WOOD)
    c.rect(5, 25, 14, 1, WOOD)
    c.px(7, 23, DIRT)
    c.px(15, 23, DIRT)
    if lit:
        c.px(6, 24, BLOOD)
        c.px(17, 24, BLOOD)
        tx = [0, -1, 1, 0][frame]
        c.rect(8, 17, 8, 6, FIRE)
        c.rect(9, 13, 6, 5, FIRE)
        c.rect(10, 10, 4, 4, FIRE)
        c.rect(11, 8 + (1 if frame % 2 else 0), 2, 3, FIRE)
        c.px(12 + tx, 7, FIRE)
        c.rect(10, 18, 4, 3, BONE)
        c.px(11, 16, BONE)
        c.rect(9, 20, 6, 2, FIRE)
        c.px(8, 21, BLOOD)
        c.px(16, 20, BLOOD)
        c.px(9 + (frame % 3), 11, BONE)
    else:
        c.rect(7, 21, 10, 2, SHADOW)
        c.px(9, 20, SHADOW)
        c.px(12, 19, STONE_D)
        c.px(12, 18, SHADOW)
        c.px(8, 24, SHADOW)
    c.outline()
    _shadow(c, 12, 26, 9, 2)
    return c


def prop_home(stage):
    c = Canvas(PROP_W, PROP_H)
    if stage == 0:
        c.rect(6, 14, 2, 12, WOOD)
        c.rect(16, 14, 2, 12, WOOD)
        c.rect(6, 14, 12, 2, WOOD)
        c.rect(5, 24, 14, 2, DIRT)
        c.px(5, 26, SHADOW)
        c.px(18, 26, SHADOW)
        c.outline()
    elif stage == 1:
        c.rect(5, 12, 2, 14, WOOD)
        c.rect(17, 12, 2, 14, WOOD)
        c.rect(5, 12, 14, 2, WOOD)
        c.rect(7, 14, 10, 12, DIRT)
        for y in (16, 19, 22):
            c.rect(7, y, 10, 1, WOOD)
        c.rect(9, 20, 6, 6, SHADOW)
        c.rect(11, 21, 2, 5, WOOD)
        c.px(5, 12, DIRT)
        c.outline()
    else:
        c.rect(4, 13, 16, 2, WOOD)
        c.rect(6, 10, 12, 3, WOOD)
        c.rect(8, 8, 8, 2, WOOD)
        c.rect(5, 15, 14, 9, SHADOW)
        c.rect(6, 15, 12, 1, STONE_D)
        c.rect(8, 18, 8, 6, WOOD)
        c.rect(10, 19, 1, 5, OUTLINE)
        c.rect(13, 19, 1, 5, OUTLINE)
        c.rect(7, 16, 2, 2, BONE)
        c.rect(15, 16, 2, 2, BONE)
        c.rect(16, 6, 2, 4, STONE_D)
        c.px(17, 6, SHADOW)
        c.px(17, 5, SHADOW)
        c.px(17, 4, SHADOW)
        c.px(4, 13, DIRT)
        c.px(19, 13, DIRT)
        c.outline()
    _shadow(c, 12, 26, 10, 2)
    return c


def prop_obelisk():
    c = Canvas(PROP_W, PROP_H)
    # stepped base
    c.rect(8, 23, 8, 3, STONE_D)
    c.rect(9, 22, 6, 1, STONE_L)
    # tapered pillar
    c.rect(9, 8, 6, 14, STONE_D)
    c.rect(10, 7, 4, 1, STONE_D)
    c.rect(11, 3, 2, 4, STONE_D)
    c.rect(9, 8, 1, 14, STONE_L)
    c.rect(12, 9, 1, 12, SHADOW)
    # rune and cap
    c.rect(11, 12, 2, 5, BONE)
    c.rect(10, 14, 4, 1, BONE)
    c.rect(10, 3, 4, 1, STONE_L)
    c.px(11, 2, STONE_L)
    c.outline()
    _shadow(c, 12, 25, 10, 2)
    return c


def prop_lantern():
    c = Canvas(PROP_W, PROP_H)
    c.rect(11, 10, 2, 16, WOOD)
    c.rect(8, 6, 8, 6, STONE_D)
    c.rect(9, 7, 6, 4, SHADOW)
    c.rect(10, 7, 4, 4, FIRE)
    c.px(10, 8, BONE)
    c.rect(7, 6, 10, 1, STONE_L)
    c.px(12, 5, STONE_L)
    c.outline()
    _shadow(c, 12, 25, 8, 2)
    return c


def prop_bench():
    c = Canvas(PROP_W, PROP_H)
    c.rect(5, 17, 14, 2, WOOD)
    c.rect(5, 15, 14, 1, DIRT)
    c.rect(5, 19, 2, 5, WOOD)
    c.rect(17, 19, 2, 5, WOOD)
    c.rect(6, 15, 1, 2, WOOD)
    c.rect(17, 15, 1, 2, WOOD)
    c.outline()
    _shadow(c, 12, 24, 12, 2)
    return c


def prop_fence():
    c = Canvas(PROP_W, PROP_H)
    for x in (4, 11, 18):
        c.rect(x, 15, 2, 9, WOOD)
        c.px(x, 14, DIRT)
    c.rect(4, 17, 16, 1, DIRT)
    c.rect(4, 20, 16, 1, DIRT)
    c.outline()
    _shadow(c, 12, 24, 16, 2)
    return c


def prop_planter():
    c = Canvas(PROP_W, PROP_H)
    c.rect(7, 19, 10, 5, WOOD)
    c.rect(8, 19, 8, 1, DIRT)
    c.rect(8, 20, 8, 2, DIRT)
    for x, col in ((9, GRASS_L), (12, FIRE), (15, BONE), (10, BONE), (14, GRASS_L)):
        c.px(x, 18, col)
        c.px(x, 17, col)
    c.outline()
    _shadow(c, 12, 24, 10, 2)
    return c


def build_props():
    cells = [
        prop_tree(SEED + 60, 0), prop_tree(SEED + 61, 1),
        prop_rock(SEED + 62, True), prop_rock(SEED + 63, False),
        prop_bush(SEED + 64, True), prop_bush(SEED + 65, False),
        prop_well(), prop_altar(False),
        prop_altar(True), prop_shelter(0), prop_shelter(1), prop_shelter(2),
        prop_corpse(),
        Canvas(PROP_W, PROP_H), Canvas(PROP_W, PROP_H), Canvas(PROP_W, PROP_H),
        prop_fire(0, True), prop_fire(1, True), prop_fire(2, True), prop_fire(3, True),
        prop_fire(0, False), Canvas(PROP_W, PROP_H), Canvas(PROP_W, PROP_H),
        prop_home(0), prop_home(1), prop_home(2), prop_home(2),
        prop_obelisk(),
        prop_lantern(), prop_bench(), prop_fence(), prop_planter(),
    ]
    img = sheet(8, 4, PROP_W, PROP_H)
    for i, cell in enumerate(cells):
        paste_cell(img, cell, 8, PROP_W, PROP_H, i)
    return img


def build_shadow():
    img = Image.new("RGBA", (12, 5), CLEAR)
    for y in range(5):
        for x in range(12):
            if ((x - 5.5) / 5.8) ** 2 + ((y - 2.2) / 1.9) ** 2 <= 1.0 and (x + y) % 2 == 0:
                img.putpixel((x, y), SHADOW)
    for x in range(3, 9):
        for y in range(2, 4):
            if (x + y) % 3 != 0:
                img.putpixel((x, y), SHADOW)
    return img


# ------------------------------------------------------------------ audio ---
SR = 22050


def write_wav(name, samples):
    os.makedirs(AUDIO, exist_ok=True)
    data = array("h", (int(max(-1.0, min(1.0, s)) * 32600) for s in samples))
    path = os.path.join(AUDIO, name + ".wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def loopify(samples, fade=0.25):
    """Crossfade tail into head so the file loops without a click."""
    n = len(samples)
    f = int(SR * fade)
    out = list(samples[: n - f])
    for i in range(f):
        t = i / f
        out[i] = samples[n - f + i] * (1 - t) + samples[i] * t
    return out


def synth_wind():
    rng = random.Random(SEED + 200)
    n = SR * 4
    raw = [rng.uniform(-1, 1) for _ in range(n + 1)]
    # three cascaded one-pole lowpasses -> a soft, dark wind bed
    lp = 0.0
    out = []
    for i in range(n + 1):
        for _ in range(3):
            lp += (raw[i] - lp) * 0.012
        gust = 0.55 + 0.45 * math.sin(math.tau * i / n * 2 - 0.7)
        gust *= 0.7 + 0.3 * math.sin(math.tau * i / n * 5 + 1.1)
        out.append(lp * 9.0 * gust)
    return loopify(out[:n])


def synth_fire():
    rng = random.Random(SEED + 201)
    n = SR * 3
    out = []
    lp = 0.0
    for i in range(n):
        white = rng.uniform(-1, 1)
        lp += (white - lp) * 0.06
        out.append(lp * 0.35)
    # crackles
    for _ in range(60):
        start = rng.randrange(n - 4000)
        amp = rng.uniform(0.2, 0.7)
        length = rng.randrange(40, 300)
        for j in range(length):
            k = j / length
            out[start + j] += rng.uniform(-1, 1) * amp * math.exp(-k * 7)
    return loopify(out)


def synth_bell():
    rng = random.Random(SEED + 202)
    n = int(SR * 2.6)
    partials = [(1.0, 0.55, 1.6), (2.01, 0.28, 2.4), (2.99, 0.15, 3.2), (4.2, 0.08, 4.0)]
    base = 392.0
    out = []
    for i in range(n):
        t = i / SR
        s = 0.0
        for ratio, amp, decay in partials:
            s += math.sin(math.tau * base * ratio * t) * amp * math.exp(-t * decay)
        s *= math.exp(-t * 1.1)
        s += rng.uniform(-1, 1) * 0.004 * math.exp(-t * 30)
        out.append(s * 0.7)
    return out


def synth_howl():
    rng = random.Random(SEED + 203)
    n = int(SR * 2.4)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / n
        if t < 0.15:
            env = t / 0.15
        elif t > 0.75:
            env = max(0.0, 1 - (t - 0.75) / 0.25)
        else:
            env = 1.0
        f = 190 + 210 * math.sin(math.pi * min(1.0, t * 1.15)) + 6 * math.sin(math.tau * 6 * i / SR)
        phase += math.tau * f / SR
        s = math.sin(phase) * 0.6 + math.sin(phase * 2) * 0.18 + math.sin(phase * 0.5) * 0.1
        s += rng.uniform(-1, 1) * 0.02
        out.append(s * env * 0.65)
    return out


def synth_death():
    rng = random.Random(SEED + 204)
    n = int(SR * 1.3)
    out = []
    phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / n
        f = 130 * (1 - 0.55 * t)
        phase += math.tau * f / SR
        s = math.sin(phase) * 0.5 + math.sin(phase * 0.5) * 0.3
        lp += (rng.uniform(-1, 1) - lp) * 0.02
        s += lp * 1.2 * (1 - t)
        out.append(s * math.exp(-t * 3.2) * 0.7)
    return out


def synth_click():
    n = int(SR * 0.07)
    out = []
    for i in range(n):
        t = i / SR
        s = math.sin(math.tau * 1180 * t) * 0.4 * math.exp(-t * 90)
        s += math.sin(math.tau * 2200 * t) * 0.2 * math.exp(-t * 140)
        out.append(s)
    return out


def build_audio():
    write_wav("wind_loop", synth_wind())
    write_wav("fire_loop", synth_fire())
    write_wav("bell", synth_bell())
    write_wav("howl", synth_howl())
    write_wav("death", synth_death())
    write_wav("ui_click", synth_click())


# ------------------------------------------------------------------ checks ---
ALLOWED_DIVINE = {
    "omen.png": "full",
    "miracle.png": "full",
    "icons.png": "full",
    "icon_512.png": "full",  # the app icon is a divine icon asset
    "tiles.png": [((15 % 8) * 8, (15 // 8) * 8, 8, 8)],  # altar active only
    "props.png": [((8 % 8) * 24, (8 // 8) * 28, 24, 28)],  # 2.5d altar, active
}


def assert_palette_and_divine(name, img):
    px = img.load()
    palette = {rgba(h)[:3] for h in PAL}
    allowed = ALLOWED_DIVINE.get(name, None)
    for y in range(img.height):
        for x in range(img.width):
            p = px[x, y]
            if p[3] == 0:
                continue
            if p[3] != 255:
                raise AssertionError(f"{name}: partial alpha at {x},{y}")
            if p[:3] not in palette:
                raise AssertionError(f"{name}: off-palette {p[:3]} at {x},{y}")
            if p[:3] == DIVINE_RGB:
                if allowed is None:
                    raise AssertionError(f"{name}: DIVINE used outside divine assets at {x},{y}")
                if isinstance(allowed, list):
                    if not any(rx <= x < rx + rw and ry <= y < ry + rh
                               for rx, ry, rw, rh in allowed):
                        raise AssertionError(f"{name}: DIVINE outside allowed region at {x},{y}")


# ---------------------------------------------------------------- manifest ---
TILE_ORDER = [
    "grass_a", "grass_b", "grass_c", "dirt_a", "dirt_b",
    "water_0", "water_1", "rock_big", "rock_small", "tree_pine", "tree_round",
    "bush_full", "bush_empty", "well", "altar_idle", "altar_active",
    "fog_0", "fog_1", "shelter_0", "shelter_1", "shelter_2", "corpse",
    "grass_flower", "blank",
]

MANIFEST = """# One Neuron -- asset manifest

Every file here is generated by `tools/make_assets.py` (Python 3 + Pillow,
seed {seed}). Re-running produces identical bytes. Palette: 16 colours, hard
pixels, no anti-aliasing, alpha is 0 or 255. `#39d0d8` is divine-only and is
asserted by the generator.

## Sprites
| File | Frame | Frames | Order |
|---|---|---|---|
| `tiles.png` | 8x8 | 24 (8x3) | {tiles} |
| `villagers.png` | 8x12 | 16x6 | walk 0-3, idle 0-1, pray 0-1, sleep, eat, flee 0-1, dead, gather, build, comfort |
| `wolf.png` | 12x8 | 7 | walk 0-3, attack 0-1, dead |
| `fire.png` | 8x12 | 5 | lit 0-3, unlit |
| `omen.png` | 8x8 | 6 | rotating glyph 0-5 |
| `miracle.png` | 16x16 | 8 | burst 0-7 |
| `punish.png` | 16x16 | 6 | blight 0-5 |
| `icons.png` | 16x16 | 6x2 | omen, dream, small miracle, great miracle, punish, silence; row 0 normal, row 1 disabled |
| `ui_panel.png` | 24x24 | 5 (24x120) | panel bg, button normal, hover, pressed, disabled |
| `light.png` | 64x64 | 1 | dithered stepped circle for the night mask |
| `logo.png` | 160x32 | 1 | title wordmark |
| `icon_512.png` | 512x512 | 1 | app icon (divine asset) |
| `props.png` | 24x28 | 32 (8x4) | 2.5D upright props: tree a/b, rock a/b, bush full/empty, well, altar idle/active, shelter 0-2, corpse, fire lit 0-3, fire unlit, personal home 0-2, obelisk, lantern, bench, fence, planter |
| `tiles.png` rows 3-8 | 8x8 | 48 | ground transitions, one per 4-bit neighbour mask: 16 dirt-with-grass, 32 water-with-bank (two animation phases) |
| `decor.png` | 16x16 | 10 (4x3) | flat ground detail: tuft, flower, pebbles, mushroom, stump, leaves, bones, puddle, reeds, lily pad |
| `smoke.png` | 8x8 | 3 | chimney smoke above finished homes |
| `canopy_shadow.png` | 32x16 | 1 | soft dithered shadow under tree canopies |
| `vignette.png` | 320x240 | 1 | dithered corner darkening for the valley |
| `title_bg.png` | 480x270 | 1 | title screen background (neural web, horizon, stars) |
| `shadow.png` | 12x5 | 1 | baked ground shadow under characters |

Villager rows are variants V0..V5, told apart by hood/hair silhouette as well
as robe colour. Feet sit on row 11 in every standing frame.

## Audio (`audio/`, 16-bit mono, 22050 Hz)
| File | Length | Use |
|---|---|---|
| `wind_loop.wav` | 4.0 s | seamless ambience |
| `fire_loop.wav` | 3.0 s | seamless campfire |
| `bell.wav` | 2.6 s | divine acts |
| `howl.wav` | 2.4 s | wolf |
| `death.wav` | 1.3 s | villager death |
| `ui_click.wav` | 0.07 s | UI |

## Font
`font/Silkscreen-Regular.ttf`, Silkscreen by Jason Kottke, SIL Open Font
License 1.1 (`font/OFL.txt`, fetched unmodified from google/fonts).

## Preview
`preview.png` is the designed contact sheet (sections, labels, 2.5D props).
`preview_readability.png` shows every sprite at readable scale on grass and on
the night background, which is the readability check for Prompt 1.
"""


def tiled_bg(w, h, base, dark, light, seed):
    rng = random.Random(seed)
    bg = Image.new("RGBA", (w, h), base)
    for y in range(0, h, 4):
        for x in range(0, w, 4):
            if rng.random() < 0.35:
                bg.putpixel((x, y), dark)
            if rng.random() < 0.12:
                bg.putpixel((x + 1, y + 1), light)
    return bg


FONT7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    "J": ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
    ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
    "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
    ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
    "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
    "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
    "x": ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
    "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def pixel_text(img, text, x, y, scale=1, col=BONE, shadow=False):
    """Hard-edged bitmap text: every pixel is a full palette colour."""
    cx = x
    for ch in text:
        glyph = FONT7.get(ch.upper(), FONT7.get(ch, FONT7[" "]))
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit != "1":
                    continue
                px = cx + rx * scale
                py = y + ry * scale
                for sy in range(scale):
                    for sx in range(scale):
                        if shadow and 0 <= px + sx < img.width and 0 <= py + sy + scale < img.height:
                            img.putpixel((px + sx, py + sy + scale), OUTLINE)
                        if 0 <= px + sx < img.width and 0 <= py + sy < img.height:
                            img.putpixel((px + sx, py + sy), col)
        cx += 6 * scale


def text_width(text, scale=1):
    return max(0, len(text) * 6 * scale - scale)


def fill_rect(img, x, y, w, h, col):
    for yy in range(int(y), int(y + h)):
        for xx in range(int(x), int(x + w)):
            if 0 <= xx < img.width and 0 <= yy < img.height:
                img.putpixel((xx, yy), col)


def panel(img, x, y, w, h, title, accent=None):
    accent = accent if accent is not None else GRASS_D
    fill_rect(img, x, y, w, h, SHADOW)
    border = STONE_D
    fill_rect(img, x, y, w, 1, border)
    fill_rect(img, x, y + h - 1, w, 1, border)
    fill_rect(img, x, y, 1, h, border)
    fill_rect(img, x + w - 1, y, 1, h, border)
    fill_rect(img, x + 1, y + 1, w - 2, 18, accent)
    pixel_text(img, title, x + 7, y + 5, 1, BONE)
    return y + 24


def paste_at_scale(img, src, cell, cols, fw, fh, ox, oy, scale, gap=2, row=0, col=0):
    frame = src.crop((col * fw, row * fh, col * fw + fw, row * fh + fh))
    big = frame.resize((fw * scale, fh * scale), Image.Resampling.NEAREST)
    x = ox + col * (fw * scale + gap)
    y = oy
    img.paste(big, (x, y), big)


def draw_sheet(img, sheet_img, ox, oy, fw, fh, scale, cols, rows, gap=2, labels=None):
    sx = fw * scale + gap
    sy = fh * scale + gap
    for r in range(rows):
        for c in range(cols):
            frame = sheet_img.crop((c * fw, r * fh, c * fw + fw, r * fh + fh))
            big = frame.resize((fw * scale, fh * scale), Image.Resampling.NEAREST)
            img.paste(big, (ox + c * sx, oy + r * sy), big)
    return ox + cols * sx, oy + rows * sy


def build_preview(files):
    W, H = 1400, 1290
    img = Image.new("RGBA", (W, H), OUTLINE)
    pad = 24

    # ---------------------------------------------------------------- header
    logo = files["logo.png"]
    logobig = logo.resize((logo.width * 3, logo.height * 3), Image.Resampling.NEAREST)
    img.paste(logobig, (pad, 20), logobig)
    pixel_text(img, "ASSETS PREVIEW: ONE NEURON", W - pad - text_width("ASSETS PREVIEW: ONE NEURON", 3), 34, 3, BONE)
    sub = "(SEE ASSETS/MANIFEST.MD | ALL SPRITES SCALED UP 6X)"
    pixel_text(img, sub, W - pad - text_width(sub, 1), 84, 1, STONE_L)
    sub2 = "16 COLOUR PALETTE | HARD PIXELS ONLY | #39D0D8 IS DIVINE"
    pixel_text(img, sub2, W - pad - text_width(sub2, 1), 96, 1, STONE_D)
    fill_rect(img, pad, 126, W - pad * 2, 1, STONE_D)

    # --------------------------------------------------------- environment
    cx, cy = pad, 138
    cw = W - pad * 2
    y = panel(img, cx, cy, cw, 122, "ENVIRONMENT_TILES (8X8)  -  22 SPRITES, 24 CELL SHEET")
    tiles = files["tiles.png"]
    n = 22
    scale = 6
    gap = 2
    total_w = n * (8 * scale + gap)
    ox = cx + (cw - total_w) // 2
    for i in range(n):
        c = i % 8
        r = i // 8
        frame = tiles.crop((c * 8, r * 8, c * 8 + 8, r * 8 + 8))
        big = frame.resize((8 * scale, 8 * scale), Image.Resampling.NEAREST)
        img.paste(big, (ox + i * (8 * scale + gap), y + 2), big)
    pixel_text(img, "GRASS  DIRT  WATER  ROCK  TREE  BUSH  WELL  ALTAR  FOG  SHELTER  CORPSE",
               cx + 10, cy + 100, 1, STONE_L)

    # ----------------------------------------------------------- villagers
    vx, vy = pad, 274
    vw = 700
    vy_content = panel(img, vx, vy, vw, 514, "VILLAGERS.PNG  -  6 UNIQUE CHARACTERS (ANIMATION STRIPS)")
    v = files["villagers.png"]
    cell = 8
    scale = 6
    gap = 3
    groups = [("WALK", 0, 4), ("IDLE", 4, 2), ("PRAY", 6, 2), ("SLEEP", 8, 1),
              ("EAT", 9, 1), ("FLEE", 10, 2), ("DEAD", 12, 1)]
    ox = vx + 16
    oy = vy_content + 12
    col_w = cell * scale + 1
    group_gap = 6
    xs = {}
    cx = ox
    for name, start, count in groups:
        for i in range(count):
            xs[start + i] = cx
            cx += col_w
        cx += group_gap - 1
    strip_h = 6 * (12 * scale + 2)
    for name, start, count in groups:
        gx = xs[start]
        gw = (count - 1) * col_w + cell * scale
        pixel_text(img, name, gx + (gw - text_width(name)) // 2, oy, 1, GRASS_L)
        fill_rect(img, gx - 2, oy + 10, 1, strip_h, STONE_D)
    for r in range(6):
        for c in range(13):
            frame = v.crop((c * 8, r * 12, c * 8 + 8, r * 12 + 12))
            big = frame.resize((8 * scale, 12 * scale), Image.Resampling.NEAREST)
            img.paste(big, (xs[c], oy + 18 + r * (12 * scale + 2)), big)
    fill_rect(img, xs[12] + cell * scale + 2, oy + 10, 1, strip_h, STONE_D)
    pixel_text(img, "HOOD, HAIR AND ROBE COLOUR TELL THEM APART - FEET SIT ON ROW 11",
               vx + 14, vy + 500, 1, STONE_L)

    # ---------------------------------------------------- effects (right col)
    ex, ey = 736, 274
    ew = W - pad - ex
    ey_c = panel(img, ex, ey, ew, 268, "SUPERNATURAL EFFECTS  -  DIVINE CYAN")
    rows = [
        ("OMEN.PNG  8X8  X6", files["omen.png"], 8, 8, 6, 6),
        ("MIRACLE.PNG  16X16  X4", files["miracle.png"], 16, 16, 4, 8),
        ("PUNISH.PNG  16X16  X4", files["punish.png"], 16, 16, 4, 6),
    ]
    ry = ey_c + 6
    for label, sheet_img, fw, fh, scale, cols in rows:
        pixel_text(img, label, ex + 12, ry, 1, STONE_L)
        sx = ex + 12
        for c in range(cols):
            frame = sheet_img.crop((c * fw, 0, c * fw + fw, fh))
            big = frame.resize((fw * scale, fh * scale), Image.Resampling.NEAREST)
            img.paste(big, (sx + c * (fw * scale + 4), ry + 12), big)
        ry += fh * scale + 22

    # ---------------------------------------------------------------- icons
    iy = 544
    iy_c = panel(img, ex, iy, ew, 170, "GAME_ICONS (16X16)  -  NORMAL / DISABLED")
    icons = files["icons.png"]
    scale = 5
    gap = 6
    for row in range(2):
        pixel_text(img, "NORMAL" if row == 0 else "DISABLED", ex + 12, iy_c + 12 + row * 52, 1, STONE_L)
        for c in range(6):
            frame = icons.crop((c * 16, row * 16, c * 16 + 16, row * 16 + 16))
            big = frame.resize((16 * scale, 16 * scale), Image.Resampling.NEAREST)
            img.paste(big, (ex + 78 + c * (16 * scale + gap), iy_c + 4 + row * 52), big)

    # ------------------------------------------------------------- wolf/fire
    wy = 726
    wy_c = panel(img, ex, wy, ew, 200, "WOLF.PNG (12X8)  -  FIRE.PNG (8X12)")
    wolf = files["wolf.png"]
    scale = 5
    wgroups = [("WALK", 0, 4), ("ATTACK", 4, 2), ("DEAD", 6, 1)]
    ox = ex + 12
    for name, start, count in wgroups:
        gw = count * (12 * scale + gap) - gap
        pixel_text(img, name, ox + start * (12 * scale + gap) + (gw - text_width(name)) // 2, wy_c, 1, GRASS_L)
        fill_rect(img, ox + start * (12 * scale + gap) - 1, wy_c + 10, 1, 8 * scale, STONE_D)
    for c in range(7):
        frame = wolf.crop((c * 12, 0, c * 12 + 12, 8))
        big = frame.resize((12 * scale, 8 * scale), Image.Resampling.NEAREST)
        img.paste(big, (ox + c * (12 * scale + gap), wy_c + 14), big)
    fire = files["fire.png"]
    pixel_text(img, "FIRE.PNG  4 LIT + 1 UNLIT", ex + 12, wy_c + 66, 1, GRASS_L)
    for c in range(5):
        frame = fire.crop((c * 8, 0, c * 8 + 8, 12))
        big = frame.resize((8 * scale, 12 * scale), Image.Resampling.NEAREST)
        img.paste(big, (ex + 12 + c * (8 * scale + gap), wy_c + 78), big)

    # --------------------------------------------------------- logo panel
    ly = 800
    ly_c = panel(img, pad, ly, 700, 112, "LOGO (HAND-PLACED PIXEL ART)")
    lb = logo.resize((logo.width * 2, logo.height * 2), Image.Resampling.NEAREST)
    img.paste(lb, (pad + 24, ly_c + 6), lb)
    pixel_text(img, "160X32 ACTUAL SIZE - ONE NEURON", pad + 24, ly + 92, 1, STONE_L)

    # ------------------------------------------------------------ bottom row
    by = 940
    # ui panel
    ux = pad
    uw = 700
    uy_c = panel(img, ux, by, uw, 190, "UI_PANEL.PNG  -  24X24 NINE-PATCH + BUTTON STATES")
    panel_img = files["ui_panel.png"]
    labels = ["PANEL", "NORMAL", "HOVER", "PRESSED", "DISABLED"]
    for i in range(5):
        frame = panel_img.crop((0, i * 24, 24, i * 24 + 24))
        big = frame.resize((24 * 4, 24 * 4), Image.Resampling.NEAREST)
        px = ux + 16 + i * 136
        img.paste(big, (px, uy_c + 4), big)
        pixel_text(img, labels[i], px, uy_c + 106, 1, STONE_L)
    pixel_text(img, "3 PX TEXTURE MARGINS, 1 PX BORDERS", ux + 16, by + 168, 1, STONE_D)

    # light
    lx = 740
    lw = 280
    lyc = panel(img, lx, by, lw, 190, "LIGHT.PNG (64X64)")
    light = files["light.png"]
    lbig = light.resize((128, 128), Image.Resampling.NEAREST)
    img.paste(lbig, (lx + (lw - 128) // 2, lyc + 4), lbig)
    pixel_text(img, "DITHERED RINGS - 0 OR 255 ALPHA", lx + 12, by + 168, 1, STONE_D)

    # icon
    ix = 1036
    iw = W - pad - ix
    iyc = panel(img, ix, by, iw, 190, "ICON_512.PNG")
    icon = files["icon_512.png"]
    ibig = icon.resize((150, 150), Image.Resampling.NEAREST)
    img.paste(ibig, (ix + (iw - 150) // 2, iyc - 2), ibig)

    # -------------------------------------------------------- 2.5d props
    py = 1140
    py_c = panel(img, pad, py, W - pad * 2, 130, "2.5D PROPS (24X28)  -  UPRIGHT OBJECTS WITH HEIGHT, FRONT FACES AND BAKED SHADOWS")
    props_img = files["props.png"]
    scale = 3
    for i in range(16):
        c = i % 8
        r = i // 8
        frame = props_img.crop((c * 24, r * 28, c * 24 + 24, r * 28 + 28))
        big = frame.resize((24 * scale, 28 * scale), Image.Resampling.NEAREST)
        img.paste(big, (pad + 20 + i * (24 * scale + 4), py_c + 2), big)
    pixel_text(img, "TREE  ROCK  BUSH  WELL  ALTAR  SHELTER  CORPSE  FIRE",
               pad + 20, py + 116, 1, STONE_L)

    path = os.path.join(ASSETS, "preview.png")
    img.save(path)
    return img


def build_readability(files):
    """Prompt 1 check: every sprite at readable scale on grass and at night."""
    items = [
        ("villagers", 4), ("wolf", 4), ("fire", 4), ("omen", 4),
        ("miracle", 3), ("punish", 3), ("icons", 3), ("props", 2), ("tiles", 2),
    ]
    col_w = 440
    rows = []
    for name, scale in items:
        img = files[name + ".png"]
        big = img.resize((img.width * scale, img.height * scale), Image.Resampling.NEAREST)
        rows.append(big)
    height = sum(r.height for r in rows) + 10 * len(rows) + 28
    out = Image.new("RGBA", (col_w * 2 + 36, height), OUTLINE)

    def bg(w, h, base, dark, light, seed):
        rng = random.Random(seed)
        im = Image.new("RGBA", (w, h), base)
        for y in range(0, h, 3):
            for x in range(0, w, 3):
                if rng.random() < 0.4:
                    im.putpixel((x, y), dark)
                elif rng.random() < 0.15 and x + 1 < w and y + 1 < h:
                    im.putpixel((x + 1, y + 1), light)
        return im

    out.paste(bg(col_w + 12, height, GRASS, GRASS_D, GRASS_L, SEED + 1), (0, 0))
    out.paste(bg(col_w + 12, height, SHADOW, OUTLINE, STONE_D, SEED + 2), (col_w + 24, 0))
    for col in range(2):
        y = 8
        x = 6 + col * (col_w + 24)
        for big in rows:
            if big.width > col_w:
                shrunk = big.resize((col_w, int(big.height * col_w / big.width)), Image.Resampling.NEAREST)
            else:
                shrunk = big
            out.paste(shrunk, (x, y), shrunk)
            y += shrunk.height + 10
    out.save(os.path.join(ASSETS, "preview_readability.png"))
    return out


def build_villager_preview():
    """Six variants, every pose, at 10x -- for silhouette checks."""
    poses = POSES
    scale = 10
    cw, ch = 8 * scale + 6, 12 * scale + 6
    out = Image.new("RGBA", (cw * len(poses), ch * 6), OUTLINE)
    for v in range(6):
        for f, pose in enumerate(poses):
            cell = villager(0, v, pose)
            big = cell.img.resize((cell.w * scale, cell.h * scale), Image.Resampling.NEAREST)
            out.paste(big, (f * cw, v * ch), big)
    out.save(os.path.join(ASSETS, "preview_villagers.png"))
    return out


def main():
    os.makedirs(ASSETS, exist_ok=True)
    os.makedirs(AUDIO, exist_ok=True)

    tiles = build_tiles()
    villagers = build_villagers()
    wolf_img = build_wolf()
    fire = build_fire()
    omen = build_omen()
    miracle = build_miracle()
    punish = build_punish()
    icons = build_icons()
    panel = build_ui_panel()
    light = build_light()
    logo = build_logo()
    app_icon = build_app_icon()

    files = {
        "tiles.png": tiles,
        "villagers.png": villagers,
        "wolf.png": wolf_img,
        "fire.png": fire,
        "omen.png": omen,
        "miracle.png": miracle,
        "punish.png": punish,
        "icons.png": icons,
        "ui_panel.png": panel,
        "light.png": light,
        "logo.png": logo,
        "icon_512.png": app_icon,
        "props.png": build_props(),
        "shadow.png": build_shadow(),
        "decor.png": build_decor_sheet(build_decor()),
        "vignette.png": build_vignette(320, 240, 0.30),
        "title_bg.png": build_title_bg(),
        "canopy_shadow.png": build_canopy_shadow(),
        "smoke.png": build_smoke(),
    }
    for name, img in files.items():
        assert_palette_and_divine(name, img)
        img.save(os.path.join(ASSETS, name))

    build_audio()
    for wav in ("wind_loop", "fire_loop", "bell", "howl", "death", "ui_click"):
        p = os.path.join(AUDIO, wav + ".wav")
        if not os.path.exists(p):
            raise AssertionError("missing " + p)

    with open(os.path.join(ASSETS, "MANIFEST.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write(MANIFEST.format(seed=SEED, tiles=", ".join(f"{i}:{n}" for i, n in enumerate(TILE_ORDER))))

    build_preview(files)
    build_readability(files)
    build_villager_preview()
    print("assets written to", ASSETS)


if __name__ == "__main__":
    main()
