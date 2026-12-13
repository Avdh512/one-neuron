# Performance & balance — One Neuron 3D

Measured on Windows 11, Godot 4.7.2 stable (Compatibility renderer), NVIDIA GTX 1650.
Everything here was measured; anything unmeasured is labelled as such.

## Budgets vs measured

| Budget | Measured | Verdict |
|---|---|---|
| sim < 1.5 ms/tick | **0.190 ms avg / 0.381 ms p95** (`tools/perf.gd`) | **PASS** |
| triangles < 150k | typical **55–70k**, peak **162,517** with the full village + houses at night | PASS typical, **FAIL at peak** |
| draw calls < 150 | **285–401** (rises with built houses) | **FAIL** — reported, not hidden |
| download < 40 MB | 40.4 MB on disk; ~12–14 MB over the wire (gzip) | PASS in transfer, FAIL uncompressed |
| frame p95 < 16.7 ms | not profiled in a release build | **NOT VERIFIED** |
| memory flat over 20 days | pooled FX, bounded population (12) | not profiled with a memory tool |

## Web verification (real browser, headless Chrome + SwiftShader)

- `https://one-neuron-3d.surge.sh` loads, the custom shell shows **TAP TO START**,
  the engine boots on click, WebGL 2 is reported, PLAY enters the valley.
- Console after start/paly: **0 errors**.
- Screenshots from the live site: `screenshots/live_3d_game.png` (day 1) and
  `screenshots/live_c.png` (day 1 dusk: three house frames + one roofed house, log
  showing "Tomas raises the frame of their house"). Zero console errors.

### Bug found only by testing the deployed build

`data/map.txt` is not a Godot *resource*, so the `all_resources` export filter
silently dropped it. The web build fell back to an empty grass map — no forest,
rocks, berries or landmarks. Desktop looked fine because it reads the file from
the project directory. Fixed with `include_filter="data/map.txt"` in
`export_presets.cfg`; the scenery also got explicit `custom_aabb` because a
stale MultiMesh AABB could cull the entire forest on WebGL.

## Draw-call note (the miss)

285 calls: 6 KayKit characters (skinned, several surfaces each), ~10 house
stage meshes across visible stages, three MultiMeshes for forest/rocks/bushes,
ground + plate, fire/well/altar props, plus the Canvas HUD (each bar and label
is a canvas item). Getting under 150 needs the HUD bars merged into one custom
control and house stages batched into MultiMeshes.

## Balance battery

20 seeds (`tests/run_tests.gd -- --battery --seeds=20`):

```
BATTERY silent wins=0/20
BATTERY spam   wins=0/20
BATTERY mixed  wins=8/20   (40% — inside the 40-60% band)
```

Tuning measured this session: wolf 8 / satiety 0.45 / birth 0.22 → 16/20 (too
easy); wolf 12 / satiety 0.50 / birth 0.18 → 2/20 (too hard); shipped
**wolf 10.5, satiety 0.48, birth 0.19** → 8/20.

## Assets

- Characters: KayKit Adventurers (CC0). Source packs carry 76 clips each; a
  Python GLB trimmer (`tools/trim_glb.py`) keeps 11 clips and garbage-collects
  unused accessors/buffer views: **3.5 MB → ~0.83 MB** per character.
- Props: Kenney Nature/Survival/Fantasy Town (CC0) — campfire, tent, fence,
  fountain-well, statue altar, lantern.
- Forest, rocks and bushes are procedural MultiMeshes (exact palette, 3 draws).
- Wolf: primitive placeholder — Quaternius needs a manual browser download.

## Not verified

- Real frame-time p95 in a release build on desktop and phones.
- Safari and real iOS/Android devices.
- The 2.5D branch's live build beyond HTTP 200 checks.
