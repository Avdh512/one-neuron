#!/usr/bin/env python3
"""Writes data/map.txt -- the hand-placed valley for One Neuron.

Legend: . grass   , dirt   ~ water   # rock   T tree   b bush
        W well    A altar  F fire    S shelter site   f fog
Blocked: T # ~ f b. Walkable: . , W A F S
Re-running produces the same map.
"""
import os
import random

W, H = 40, 30
rng = random.Random(7717)
m = [["." for _ in range(W)] for _ in range(H)]


def put(x, y, ch):
    if 0 <= x < W and 0 <= y < H:
        m[y][x] = ch


# south fog wall
for y in range(27, H):
    for x in range(W):
        put(x, y, "f")

# border trees (north), openings at the three wolf spawns
for x in range(W):
    put(x, 0, "T")
for y in range(1, 9):
    put(0, y, "T")
    put(W - 1, y, "T")

# north forest, with a cleared corridor down the middle and trails to the bushes
for y in range(1, 9):
    for x in range(1, W - 1):
        if 19 <= x <= 21:
            continue
        if rng.random() < 0.13:
            put(x, y, "T")

# forest trails (dirt), so every bush and the wolf gaps stay reachable
for x in range(4, 34):
    put(x, 9, ",")
for x, y0, y1 in ((6, 5, 9), (11, 4, 9), (16, 6, 9), (24, 5, 9), (29, 7, 9)):
    for y in range(y0, y1 + 1):
        put(x, y, ",")

# river down the east side, with a dirt bank
for y in range(5, 27):
    for x in range(34, 37):
        put(x, y, "~")
    put(33, y, ",")
    put(32, y, ".")

# west rock cluster
for x, y in ((2, 12), (3, 12), (2, 13), (3, 13), (4, 14), (2, 14),
             (2, 15), (3, 15), (4, 15), (2, 16), (3, 16), (2, 17),
             (3, 17), (5, 16), (6, 17)):
    put(x, y, "#")

# central plaza: a ragged oval, not a rectangle
for y in range(10, 22):
    for x in range(11, 30):
        dx = (x - 20) / 5.9
        dy = (y - 15.5) / 3.2
        edge = 1.0 + (rng.random() - 0.5) * 0.18
        if dx * dx + dy * dy <= edge:
            put(x, y, ",")

# paths out of the plaza
for y in range(9, 12):
    put(20, y, ",")
for x in range(7, 14):
    put(x, 15, ",")
for x in range(27, 34):
    put(x, 15, ",")
for y in range(19, 25):
    put(20, y, ",")

# bushes
for x, y in ((6, 4), (11, 3), (16, 5), (24, 4), (29, 6), (8, 10), (31, 10), (27, 22)):
    put(x, y, "b")

# a few scattered trees and rocks on the southern grass
for x, y in ((5, 20), (9, 23), (30, 20), (33, 25), (12, 25), (24, 25),
             (7, 25), (29, 16), (14, 22)):
    put(x, y, "T")
for x, y in ((6, 21), (31, 23), (10, 26)):
    put(x, y, "#")

# landmarks
put(20, 15, "F")   # fire
put(16, 15, "W")   # well
put(24, 15, "A")   # altar
put(20, 18, "S")   # shelter site

# make sure the three spawn gaps are open
for x in (6, 20, 33):
    for y in (1, 2, 3):
        put(x, y, ".")

# clear the plaza surroundings
for y in range(10, 23):
    for x in range(12, 29):
        if m[y][x] == "T":
            m[y][x] = "," if 13 <= x <= 27 and 11 <= y <= 19 else "."

# villagers start around the fire
for x, y in ((19, 14), (21, 14), (19, 16), (21, 16), (20, 13), (20, 17)):
    put(x, y, ",")

BLOCKED = set("T#~fb")
start = (20, 15)
seen = {start}
stack = [start]
while stack:
    x, y = stack.pop()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and m[ny][nx] not in BLOCKED:
            seen.add((nx, ny))
            stack.append((nx, ny))

must = [(20, 15), (16, 15), (24, 15), (20, 18), (6, 5), (31, 9), (6, 1), (33, 1), (27, 21)]
for p in must:
    if p not in seen:
        raise SystemExit(f"map not connected at {p}")

rows = ["".join(r) for r in m]
for r in rows:
    assert len(r) == W, (len(r), r)
assert len(rows) == H

path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "map.txt")
with open(path, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(rows) + "\n")
print(f"wrote {path}: {W}x{H}, {len(seen)} walkable tiles")
print("\n".join(rows))
