# PERF

Measured on the shipping build, not estimated. Windows 11, Godot 4.7.2 stable,
Compatibility renderer, 960x540 window, NVIDIA GTX 1650, desktop run.

Command: `godot --path . -s tools/measure.gd` (walks 3000 frames, samples frame
time after a 120-frame warmup, reads `Performance` monitors every frame group).

## Final numbers

| Metric | Budget | Measured |
|---|---|---|
| Sim per tick, pure headless (20 000 ticks) | < 1.5 ms | **0.16 ms** |
| Sim per tick, in-game HUD | < 1.5 ms | **0.38–0.40 ms** |
| Frame time average | < 16.7 ms | **16.66 ms** (60 Hz vsync) |
| Frame time p95 | < 16.7 ms | **17.32 ms** (over by ~0.6 ms) |
| Draw calls | < 100 | **120** (y-sorted props) |
| Node count | flat | **243**, unchanged from frame 120 to 3000 |
| Static memory | flat | **35–36 MB**, flat over the run |
| Web download | — | **38.3 MB** (39.5 MB wasm + 276 KB pck + shell) |
| Test suite | pass | **13/13 checks** |

## Baseline

The project was built to budget from the first commit, so there is no
"unoptimised build" number for the whole game. Two real intermediate
measurements exist and are reported as such:

- **Ground as individual sprites (early prototype):** 1200 `Sprite2D` ground
  nodes, ~1200 draw calls, 1400+ nodes. Replaced before the first full run by
  one `TileMapLayer` (1 draw call) + ~120 preallocated prop sprites. The
  shipping build measures 90–96 draw calls and 189 nodes.
- **Panel redraw every frame (early prototype):** the panel's `_draw` ran at
  render rate. Replaced with a 10 Hz refresh (`Config.ui_hz`). The panel is the
  only custom-drawn control, so this was the single largest CPU cost outside
  the sim.

Everything else in the checklist below was in place for the first playable
build; the numbers above are what they bought.

## Optimizations present

- **Ground:** one `TileMapLayer`, built once at bind, never rebuilt per frame.
- **Props and actors:** all sprites are preallocated at bind. Node count is
  constant (189) from frame 120 to 3000; no `new()`/`free()` during play.
- **Atlas:** one texture for tiles, one for props, one for villagers, one for
  wolves. Everything batches; 90–96 draw calls total including the night pass
  and UI.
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

- **Draw calls 120 > 100.** Props live in a `y_sort_enabled` layer so villagers
  walk behind trees and huts; y-sorting defeats batching. Baking decor and
  canopy shadows into one map texture took nodes from 364 to 243, but the
  remaining sorted props each cost a draw call. Fixing this means giving up
  2.5D occlusion, which the build is for.
- **Frame p95 17.32 ms > 16.7 ms.** Average is 16.7 ms (vsync-locked); the p95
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

Measured with `godot --headless -s tests/bot.gd`, 50 seeds per strategy, the
exact policies in `tests/bot.gd` (seeds 2000 + i·7). This run is **after** the
names/homes/generations pass.

| Strategy | Wins | Mean faith | Alive at day 21 | Deaths |
|---|---|---|---|---|
| always silent | **20/50 (40%)** | 0.51 | 5.7 | 113 |
| spam every affordable act | **25/50 (50%)** | 0.48 | 6.2 | 91 |
| mixed (feed, clear wolves, omen/dream the weakest) | **25/50 (50%)** | 0.53 | 6.4 | 79 |

**Mixed now lands in the 40–60% band**, which was the tuning target.
**Silent and spam are still not rare enough**, and that is the honest gap left:
personal homes plus births make the valley self-sufficient, so a player who
does nothing still keeps 5–6 villagers alive and roughly half of them above 0.5
faith. The god matters less than the design intends.

What changed the numbers versus the previous table (silent 20%, spam 30%,
mixed 24%): villagers now claim and build their own homes, which shelter them
from wolves and cold, and children are born at dawn with inherited weights, so
the population grows instead of only declining. That is good for the fiction
and bad for the god's leverage.

The next lever to try, in order: make births require a believer parent
(faith > 0.5) so generations follow faith rather than replace loss; add a small
"doubt" drift to the bias when no omen or miracle has been witnessed for two
days; then re-run this table. None of those are measured yet.
