#!/usr/bin/env python3
"""Build assets/villagers_hd.png from the supplied villager sheet.

The source (tools/art_source/villagers_grid.jpg) is a 1344x756 sheet with
five pose columns -- front, profile, back, pray, run -- and six variant rows
in the same order as the old generated atlas.

The importer removes the flat background, resizes each pose to a 24x32 cell,
quantizes every pixel to the project's 16-colour palette, and lays out the
same 16 frames the view expects:

    walk 0-3, idle 0-1, pray 0-1, sleep, eat, flee 0-1, dead, gather,
    build, comfort

    python tools/import_villagers.py

The output is deterministic: same source in, same PNG out.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SRC = ROOT / "tools" / "art_source" / "villagers_grid.jpg"
DEFAULT_OUT = ROOT / "assets" / "villagers_hd.png"

CELL_W, CELL_H = 24, 32
COLS, ROWS = 16, 6

# Hand-measured bands of the supplied 1344x756 sheet. Five poses per row.
POSE_COLS = ((276, 353), (458, 530), (633, 710), (815, 887), (985, 1066))
VARIANT_ROWS = ((29, 133), (144, 253), (269, 373), (393, 491), (505, 612), (614, 733))

PALETTE = (
    "0d0b14", "2a2438", "4a4458", "7d7a86", "d9d4c7", "2f4a32",
    "4f7042", "8a9a52", "5a3d2b", "8c6240", "c59a6a", "24405c",
    "3f6f8f", "a83a32", "e8913a", "39d0d8",
)
BLOOD = (0xa8, 0x3a, 0x32)
DIVINE = (0x39, 0xd0, 0xd8)
KEY = (255, 0, 255)


def palette_image() -> Image.Image:
    pal = Image.new("P", (len(PALETTE), 1))
    for i, value in enumerate(PALETTE):
        pal.putpixel((i, 0), tuple(int(value[j:j + 2], 16) for j in (0, 2, 4)))
    return pal


def cut(sheet: Image.Image, box: tuple[int, int, int, int]) -> Image.Image:
    """Crop one pose and flood the flat background to transparency."""
    x0, y0, x1, y1 = box
    cell = sheet.crop((x0 - 2, y0 - 2, x1 + 3, y1 + 3)).convert("RGB")
    for xy in ((0, 0), (cell.width - 1, 0), (0, cell.height - 1),
               (cell.width - 1, cell.height - 1)):
        try:
            ImageDraw.floodfill(cell, xy, KEY, thresh=18)
        except ValueError:
            pass
    cell = cell.convert("RGBA")
    pixels = cell.load()
    for y in range(cell.height):
        for x in range(cell.width):
            if pixels[x, y][:3] == KEY:
                pixels[x, y] = (0, 0, 0, 0)
    return cell


def quantize(image: Image.Image, pal: Image.Image) -> Image.Image:
    alpha = image.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
    rgb = image.convert("RGB").quantize(palette=pal, dither=Image.Dither.NONE)
    rgb = rgb.convert("RGB")
    rgb.putalpha(alpha)
    return rgb


def fit(cell: Image.Image, pal: Image.Image) -> Image.Image:
    """Fit one pose into the cell, feet on the bottom row, hard alpha."""
    bounds = cell.getbbox()
    if bounds is None:
        return Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    body = cell.crop(bounds)
    scale = min((CELL_W - 1) / body.width, (CELL_H - 1) / body.height)
    body = body.resize(
        (max(1, round(body.width * scale)), max(1, round(body.height * scale))),
        Image.Resampling.LANCZOS,
    )
    body = quantize(body, pal)
    out = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    out.alpha_composite(body, ((CELL_W - body.width) // 2, CELL_H - body.height))
    return out


def lift(cell: Image.Image, dy: int) -> Image.Image:
    out = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    out.alpha_composite(cell, (0, dy))
    return out


def shift(cell: Image.Image, dx: int, dy: int) -> Image.Image:
    out = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    out.alpha_composite(cell, (dx, dy))
    return out


def dead(cell: Image.Image, pal: Image.Image) -> Image.Image:
    """A lying body with a small blood pool for the unused dead frame."""
    body = cell.rotate(-90, expand=True)
    bounds = body.getbbox()
    body = body.crop(bounds)
    scale = min((CELL_W - 2) / body.width, (CELL_H - 6) / body.height)
    body = body.resize(
        (max(1, round(body.width * scale)), max(1, round(body.height * scale))),
        Image.Resampling.LANCZOS,
    )
    body = quantize(body, pal)
    out = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    ImageDraw.Draw(out).ellipse((1, CELL_H - 5, CELL_W - 2, CELL_H - 1), fill=BLOOD)
    out.alpha_composite(body, ((CELL_W - body.width) // 2, CELL_H - body.height))
    return out


def frame_set(poses: dict[tuple[int, int], Image.Image], row: int,
              pal: Image.Image) -> list[Image.Image]:
    front = poses[(row, 0)]
    side = poses[(row, 1)]
    pray = poses[(row, 3)]
    run = poses[(row, 4)]
    return [
        shift(side, 0, 0), shift(side, 1, -1), shift(side, 0, 0), shift(side, -1, -1),
        front, lift(front, -1),
        pray, lift(pray, -1),
        pray,                       # sleep: kneeling; the view draws the Z
        front,                      # eat
        run, lift(run, -1),
        dead(side, pal),
        side, side, front,          # gather, build, comfort
    ]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    sheet = Image.open(args.source).convert("RGB")
    if sheet.size != (1344, 756):
        raise SystemExit(f"{args.source}: expected 1344x756, got {sheet.size[0]}x{sheet.size[1]}")

    pal = palette_image()
    poses = {
        (row, col): fit(cut(sheet, (x0, y0, x1, y1)), pal)
        for row, (y0, y1) in enumerate(VARIANT_ROWS)
        for col, (x0, x1) in enumerate(POSE_COLS)
    }

    atlas = Image.new("RGBA", (COLS * CELL_W, ROWS * CELL_H), (0, 0, 0, 0))
    for row in range(ROWS):
        frames = frame_set(poses, row, pal)
        if len(frames) != COLS:
            raise SystemExit(f"row {row}: expected {COLS} frames, got {len(frames)}")
        for col, frame in enumerate(frames):
            atlas.alpha_composite(frame, (col * CELL_W, row * CELL_H))

    colors = {c[1][:3] for c in atlas.getcolors(maxcolors=1 << 20) if c[1][3]}
    if len(colors) > len(PALETTE):
        raise SystemExit(f"palette leak: {len(colors)} colours")
    if DIVINE in colors:
        raise SystemExit("divine cyan leaked into the villager atlas")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(args.out)
    print(f"wrote {args.out}  {atlas.width}x{atlas.height}  "
          f"{COLS}x{ROWS} cells of {CELL_W}x{CELL_H}  "
          f"{len(colors)} colours")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
