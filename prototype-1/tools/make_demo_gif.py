#!/usr/bin/env python3
"""Assemble build/demo_frames/*.png into docs/demo.gif at 30 fps.

    godot --path . -s tools/capture_demo.gd
    python tools/make_demo_gif.py
"""
from __future__ import annotations

import glob
import os
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FRAMES = ROOT / "build" / "demo_frames"
OUT = ROOT / "docs" / "demo.gif"
SCALE = 2          # 480x270 native -> 960x540
FPS = 30
COLOURS = 64
TRANSPARENT = 64   # one slot above the global palette


def main() -> int:
    paths = sorted(glob.glob(str(FRAMES / "*.png")))
    if not paths:
        raise SystemExit(f"no frames in {FRAMES}; run tools/capture_demo.gd first")

    frames = []
    for path in paths:
        im = Image.open(path).convert("RGB")
        frames.append(im.resize((im.width * SCALE, im.height * SCALE),
                                Image.Resampling.NEAREST))

    # Build one palette from a montage of the clip, then use it everywhere.
    samples = frames[::15][:12]
    cols = 4
    rows = (len(samples) + cols - 1) // cols
    montage = Image.new("RGB", (cols * 240, rows * 135), (13, 11, 20))
    for i, im in enumerate(samples):
        montage.paste(im.resize((240, 135), Image.Resampling.NEAREST),
                      ((i % cols) * 240, (i // cols) * 135))
    palette = montage.quantize(colors=COLOURS, method=Image.Quantize.MEDIANCUT,
                               dither=Image.Dither.NONE)
    palette_bytes = palette.getpalette()[:COLOURS * 3] + [255, 0, 255]

    # GIF is one flat image per frame; keep only pixels that changed. Static
    # terrain and UI cost a few bytes, and unchanged pixels reveal the frame
    # below, which cuts a 10.8 MB full-frame GIF to about 4.5 MB.
    paletted = []
    previous = None
    for im in frames:
        index = np.asarray(im.quantize(palette=palette, dither=Image.Dither.NONE),
                           dtype=np.uint8)
        if previous is not None:
            current = np.asarray(im, dtype=np.uint8)
            index = index.copy()
            index[~np.any(current != previous, axis=2)] = TRANSPARENT
        frame = Image.fromarray(index, mode="P")
        frame.putpalette(palette_bytes)
        paletted.append(frame)
        previous = np.asarray(im, dtype=np.uint8)

    # GIF delays are centiseconds. 30 + 30 + 40 ms averages exactly 30 fps.
    durations = [30, 30, 40] * (len(paletted) // 3) + [30] * (len(paletted) % 3)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    paletted[0].save(
        OUT,
        save_all=True,
        append_images=paletted[1:],
        duration=durations,
        loop=0,
        optimize=False,
        disposal=1,
        transparency=TRANSPARENT,
    )
    print(f"wrote {OUT}  {frames[0].width}x{frames[0].height}  "
          f"{len(frames)} frames  {FPS} fps  "
          f"{os.path.getsize(OUT) // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
