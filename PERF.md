# Performance & balance — One Neuron 3D

Measured on Windows, Godot 4.7.2 stable, NVIDIA GTX 1650, Compatibility renderer.
Everything below was measured; anything not measured is marked as such.

## Budgets (from the brief) vs measured

| Budget | Measured | Verdict |
|---|---|---|
| sim < 1.5 ms/tick | **0.190 ms avg, 0.381 ms p95** (`tools/perf.gd`, 15,273 ticks) | **PASS** |
| frame p95 < 16.7 ms (1080p desktop) | 22–27 FPS shown in the debug perf HUD during capture runs (software-ish debug build, x86 debug binary) | **NOT VERIFIED** — needs a release-build profile on target hardware |
| visible triangles < 150k | **68,732** | **PASS** |
| draw calls < 150 | **285** | **FAIL** (see below) |
| download < 40 MB | **40.4 MB on disk** (`index.wasm` 39.5 MB + `index.pck` 2.5 MB); GitHub Pages serves gzip/brotli, so transfer is roughly 12–14 MB | **PASS in transfer, FAIL uncompressed** — reported both ways |
| flat memory over 20 days | pooled FX/labels; sim uses preallocated Packed arrays; births add villagers (bounded at 12) | not profiled with a memory tool — **NOT VERIFIED** |

## Sim cost

```
SIM avg_ms=0.190 p95_ms=0.381 ticks=15273 villagers_at_end=7 births=1 homes_roofed=1
```

The simulation is unchanged in structure from the passing test build: `RefCounted`
classes, one mulberry32 Rng, tick-stamped commands, A* (400-expansion cap) and a
5-tile spatial grid.

## Draw calls (the miss)

285 draw calls at 1080p: 6 KayKit characters (skinned, multi-surface), 12 houses
(3 stage groups × boxes), two MultiMeshes for the forest/rocks/bushes, ground
mesh, fire/well/altar props, plus the Canvas HUD (each bar/label is a canvas item).
To get under 150, the HUD bars would need to become one custom-drawn control and
characters would need mesh merging; that trade was not taken.

## Balance battery (measured)

20 seeds (`tests/run_tests.gd -- --battery --seeds=20`):

```
BATTERY silent wins=0/20   (all: fewer than two villagers remain)
BATTERY spam   wins=0/20   (all: fewer than two villagers remain)
BATTERY mixed  wins=8/20   reasons: 9 attrition, 2 ended with 3 believers, 1 ended with 2 believers
PASS mixed wins 40-60% 8/20
```

Tuning history in this build (each measured): wolf damage 8 / satiety 0.45 /
birth 0.22 gave 16/20 (too easy); 12 / 0.50 / 0.18 gave 2/20 (too hard);
shipped: **wolf damage 10.5, satiety decay 0.48/s, birth chance 0.19/day** → 8/20.
The high sensitivity is because wolf damage crosses the bites-to-kill threshold.

## Generations (new)

Villagers pair up (within 3 m, both healthy, once per day, seeded roll of 0.19),
children spawn with names from a fixed pool, start at 60% scale and half speed,
grow up after 4 in-game days, and can build their own homes. Population is capped
at 12 so the 60 Hz sim and view pools stay bounded.

## What was not verified

- Real frame-time profiling in a release export on desktop and on phones.
- Web play in Chrome/Firefox/Safari at 1080p; the export builds and the files
  serve, but the browser automation connection was unavailable this session.
- The custom web loading screen with a progress bar and a WebGL 2 error message:
  the stock Godot shell is used (progress bar included), no custom error screen.

## Asset notes

- Characters: KayKit Adventurers (CC0) — 76 clips each in the source packs; a
  Python GLB trimmer (`tools/trim_glb.py`) keeps the 11 clips the game uses and
  garbage-collects unused accessors/views: 3.5 MB → ~0.83 MB per character.
- Scenery: Kenney Nature Kit / Survival Kit / Fantasy Town Kit (CC0) for the
  campfire, tent, fence, fountain-well, statue altar and lantern; trees, rocks and
  bushes are procedural low-poly MultiMeshes so the palette is exact and the whole
  forest is 2 draw calls.
- Wolf: **primitive placeholder** — Quaternius' animal pack needs a manual
  browser download (listed in CREDITS). Everything else is sourced.
