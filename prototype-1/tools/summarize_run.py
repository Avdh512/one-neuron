#!/usr/bin/env python3
"""Prints the playtest JSON and builds the demo GIF from its day screenshots.

    python tools/summarize_run.py build/play
"""
from __future__ import annotations

import glob
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")


def main() -> int:
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "build", "play")
    with open(os.path.join(src, "run.json"), encoding="utf-8") as f:
        run = json.load(f)
    print("seed", run["seed"], "won", run["won"], "over", run["over"])
    print("days", run["days"], "seconds", run["seconds"], "alive", run["alive"],
          "faithful", run["faithful"], "mean faith", run["mean_faith"])
    print("deaths", run["deaths"], "births", run["births"], "homes", run["homes_done"])
    print("casts", run["casts"])
    print("fps", run["fps_avg"], "p95", run["frame_p95_ms"], "sim", run["sim_ms"])
    print("timeline:")
    for row in run["timeline"]:
        print(" ", row)
    print("last log lines:")
    for line in run["log"]:
        print("  ", line)

    frames = sorted(glob.glob(os.path.join(src, "day_*.png")))
    if len(frames) >= 2:
        images = []
        for p in frames:
            im = Image.open(p).convert("RGB")
            im = im.resize((im.width * 2, im.height * 2), Image.NEAREST)
            images.append(im)
        gif = os.path.join(DOCS, "demo_days.gif")
        images[0].save(gif, save_all=True, append_images=images[1:],
                       duration=650, loop=0, optimize=True)
        print("wrote", gif, os.path.getsize(gif) // 1024, "KB,", len(images), "frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
