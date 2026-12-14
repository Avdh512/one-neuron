# PERF

Measured on the shipping build, not estimated. Windows 11, Godot 4.7.2 stable,
Compatibility renderer, 960x540 window, NVIDIA GTX 1650, desktop run.

Command: `godot --path . -s tools/measure.gd` (walks 3000 frames, samples frame
time after a 120-frame warmup, reads `Performance` monitors every frame group).
The 1.1 map is 60 × 40 tiles; the 320 × 240 valley scrolls on both axes inside
the 480 × 270 UI.

## Final numbers

| Metric | Budget | Measured |
|---|---|---|
| Sim per tick, pure headless (20 000 ticks) | < 1.5 ms | **0.16 ms** |
| Sim per tick, in-game HUD | < 1.5 ms | **0.28–0.36 ms** |
| Frame time average | < 16.7 ms | **16.66 ms** (60 Hz vsync) |
| Frame time p95 | < 16.7 ms | **17.59 ms** (over by ~0.9 ms) |
| Draw calls | < 100 | **136–138** (y-sorted props, light rims, rain, furniture) |
| Node count | flat | **357**, unchanged from frame 120 to 3000 |
| Static memory | flat | **36 MB**, flat over the run |
| Web download | — | **38.3 MB** (39.5 MB wasm + 276 KB pck + shell) |
| Test suite | pass | **56/56 checks** |

## Baseline

The project was built to budget from the first commit, so there is no
"unoptimised build" number for the whole game. Two real intermediate
measurements exist and are reported as such:

- **Ground as individual sprites (early prototype):** 1200 `Sprite2D` ground
  nodes, ~1200 draw calls, 1400+ nodes. Replaced before the first full run by
  one `TileMapLayer` (1 draw call) + ~120 preallocated prop sprites. The
  shipping build measures 136–138 draw calls and 357 nodes.
- **Panel redraw every frame (early prototype):** the panel's `_draw` ran at
  render rate. Replaced with a 10 Hz refresh (`Config.ui_hz`). The panel is the
  only custom-drawn control, so this was the single largest CPU cost outside
  the sim.

Everything else in the checklist below was in place for the first playable
build; the numbers above are what they bought.

## Optimizations present

- **Ground:** one `TileMapLayer`, built once at bind, never rebuilt per frame.
- **Props and actors:** all sprites are preallocated at bind. Node count is
  constant from frame 120 to 3000; no `new()`/`free()` during play. The light
  rim is a second preallocated sprite per villager, not a shader pass.
- **Weather:** one `RainLayer` with a fixed 72-streak pool and a single custom
  draw; the layer is hidden entirely when it is not raining.
- **Seasons and light:** a `CanvasModulate` tint and two free night-shader
  slots for home windows; no extra light nodes. `light.png` is loaded once in
  `NightMask._ready()`, not per frame.
- **Atlas:** one texture for tiles, one for props, one for villagers, one for
  wolves. Everything batches; 136–138 draw calls total including the night
  pass, the rain layer, ambient life and UI.
- **Sim:** plain `RefCounted` classes, `Packed*Array` state, no Node, no
  Dictionary or string in the tick path, no lambdas. Event log is a 512-slot
  ring of five flat arrays.
- **BFS:** shared static buffers, 400-node cap, staggered to at most one
  recompute per villager every 0.5 s.
- **Neighbour queries:** direct 6×6 scan. A spatial grid was measured as pure
  overhead at n=6 (625 cell reads per query for a 12-tile radius) and is not
  used; this is a deliberate deviation from the checklist.
- **UI:** `_draw` only, refreshed at 10 Hz; no Control node churn.
- **Night:** one full-rect shader pass sampling `light.png` four times, not one
  2D light per fire.
- **Audio:** baked 16-bit WAVs, two looping players, one SFX player.
- **Export:** thread support off, Compatibility renderer, tools/tests/preview
  excluded, custom loading shell injected by `tools/polish_web.py`.

## Budgets still missed

- **Draw calls 136–138 > 100.** Props live in a `y_sort_enabled` layer so
  villagers walk behind trees and huts; y-sorting defeats batching. The 1.1
  light rim adds one sprite per villager, the rain/ambient layers add draws and
  the village furniture adds twelve sorted props; baking decor and canopy
  shadows into one map texture took nodes from 364 to 357, but the remaining
  sorted props each cost a draw call. Fixing this means giving up 2.5D
  occlusion, which the build is for.
- **Frame p95 17.59 ms > 16.7 ms.** Average is 16.66 ms (vsync-locked); the p95
  is frame-pacing jitter, not a workload spike.
- **Download 38.3 MB.** Almost all of it is Godot's 39.5 MB wasm; nothing in
  the project can shrink it without a custom engine build. GitHub Pages serves
  the build gzipped where the type allows it; the wasm is the dominant cost.
- **Mobile p95 < 33 ms is unverified.** No Android or iOS device was available
  in this environment. The desktop build and the web build both run; the phone
  budget is untested, and this report does not claim otherwise.
- **Load time on a real device is unmeasured.** The headless Chrome used here
  runs on a software rasteriser and is not representative; only the download
  size above was measured.

## Win rates (bot, 20 days per seed)

Measured with `python tools/balance.py --seeds 40`, which runs the exact
policies in `tests/bot.gd` (seeds 2000 + i·7) in parallel workers. This run is
the final 1.1 build, after doubt drift, believer-only births, seasons, rumours,
promises and the doubter.

| Strategy | Wins | Mean faith | Alive at day 21 | Deaths |
|---|---|---|---|---|
| always silent | **1/40 (2.5%)** | 0.24 | 4.1 | 156 |
| spam every affordable act | **17/40 (42.5%)** | 0.56 | 5.1 | 116 |
| mixed (feed, clear wolves, omen/dream the weakest) | **25/40 (62.5%)** | 0.71 | 4.8 | 129 |

Both targets are met: silence is under 15% and mixed is over 60%. Spam sits at
42.5%, between them, so pressing any affordable act is better than doing nothing
but worse than targeting the weakest mind and keeping promises.

The levers that moved the numbers from the pre-1.1 silent 40% / spam 50% /
mixed 50% table:

- **doubt drift** — no act for two days costs every villager 0.15 bias at dawn;
- **believer-only births** — a child needs one parent above 0.5 faith;
- **omen price and no overlap** - an omen costs 4, lies one time in five, and
  cannot be stacked while one is pending.

Raw output: `docs/research/balance_40.json`.
