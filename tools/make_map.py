#!/usr/bin/env python3
"""Writes data/map.txt -- the hand-placed valley for One Neuron.

Legend: . grass   , dirt   ~ water   # rock   T tree   b bush
        W well    A altar  F fire    S shelter site   O obelisk   f fog
Blocked: T # ~ f b O. Walkable: . , W A F S
Re-running produces the same map.
"""
import os
import random

W, H = 60, 40
rng = random.Random(7717)
m = [["." for _ in range(W)] for _ in range(H)]


def put(x, y, ch):
    if 0 <= x < W and 0 <= y < H:
        m[y][x] = ch


# south fog wall
for y in range(37, H):
    for x in range(W):
        put(x, y, "f")

# border trees (north), openings at the three wolf spawns
for x in range(W):
    put(x, 0, "T")
for y in range(1, 12):
    put(0, y, "T")
    put(W - 1, y, "T")

# north forest, with a cleared corridor down the middle and trails to the bushes
for y in range(1, 12):
    for x in range(1, W - 1):
        if 29 <= x <= 31:
            continue
        if rng.random() < 0.13:
            put(x, y, "T")

# forest trails (dirt), so every bush and the wolf gaps stay reachable
for x in range(4, 53):
    put(x, 12, ",")
for x, y0, y1 in ((8, 6, 12), (15, 5, 12), (22, 7, 12), (38, 6, 12), (45, 8, 12)):
    for y in range(y0, y1 + 1):
        put(x, y, ",")

# river down the east side, with a dirt bank
for y in range(6, 36):
    for x in range(54, 57):
        put(x, y, "~")
    put(53, y, ",")
    put(52, y, ".")

# west rock cluster
for x, y in ((2, 16), (3, 16), (2, 17), (3, 17), (4, 18), (2, 18),
             (2, 19), (3, 19), (4, 19), (2, 20), (3, 20), (2, 21),
             (3, 21), (5, 20), (6, 21), (7, 18), (7, 22)):
    put(x, y, "#")

# central plaza: a ragged oval around the obelisk-to-fire axis
for y in range(14, 28):
    for x in range(18, 43):
        dx = (x - 30) / 8.4
        dy = (y - 20.5) / 4.1
        edge = 1.0 + (rng.random() - 0.5) * 0.18
        if dx * dx + dy * dy <= edge:
            put(x, y, ",")

# paths out of the plaza
for y in range(12, 16):
    put(30, y, ",")
for x in range(7, 23):
    put(x, 20, ",")
for x in range(38, 53):
    put(x, 20, ",")
for y in range(24, 33):
    put(30, y, ",")

# bushes, including four around the northern obelisk
for x, y in ((8, 5), (16, 4), (22, 6), (38, 5), (46, 7), (10, 13),
             (48, 13), (36, 29), (48, 30), (27, 12), (33, 12),
             (27, 16), (33, 16)):
    put(x, y, "b")

# a few scattered trees and rocks on the southern grass
for x, y in ((6, 27), (12, 30), (46, 28), (50, 33), (15, 34), (38, 34),
             (9, 34), (45, 22), (18, 30), (56, 16)):
    put(x, y, "T")
for x, y in ((7, 28), (48, 31), (13, 35), (52, 26), (36, 15), (37, 15),
             (36, 16), (22, 25)):
    put(x, y, "#")

# landmarks: fire in the plaza, obelisk north of it, a little far from the fire
put(28, 20, "F")   # fire
put(24, 20, "W")   # well
put(34, 20, "A")   # altar
put(30, 23, "S")   # shelter site
put(30, 12, "O")   # obelisk

# make sure the three spawn gaps are open
for x in (8, 30, 53):
    for y in (1, 2, 3):
        put(x, y, ".")

# clear the plaza surroundings
for y in range(13, 29):
    for x in range(19, 42):
        if m[y][x] == "T":
            m[y][x] = "," if 20 <= x <= 40 and 15 <= y <= 25 else "."

# villagers start around the fire
for x, y in ((27, 19), (29, 19), (27, 21), (29, 21), (28, 18), (28, 22)):
    put(x, y, ",")

BLOCKED = set("T#~fbO")
start = (28, 20)
seen = {start}
stack = [start]
while stack:
    x, y = stack.pop()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and m[ny][nx] not in BLOCKED:
            seen.add((nx, ny))
            stack.append((nx, ny))

must = [(28, 20), (24, 20), (34, 20), (30, 23), (30, 14), (30, 12),
        (8, 6), (48, 14), (8, 1), (53, 1), (36, 30)]
for p in must:
    if p not in seen and p not in ((30, 12),):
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
