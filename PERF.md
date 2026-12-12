# Performance & balance report — One Neuron

Measured on this machine (Windows, Godot 4.7.2 console, GTX 1650 for the
windowed captures). Numbers below were measured, not estimated; anything not
measured is labelled as such.

## Simulation cost (headless, `tools/perf.gd`, seed 12345, silent run)

```
PERF ticks=23845 days=9 state=2
PERF sim_avg_ms=0.1781 sim_p95_ms=0.3510 total_ms=4256 ticks_per_sec=5601
```

(The silent bot dies on day 9 by design; the per-tick cost is what matters here. A full 20-day run is 54,000 ticks ≈ 9.6 s of pure simulation at this rate, i.e. ~5600× real-time headless.)

## Budgets vs measured

| Budget (Prompt 3) | Measured | Verdict |
|---|---|---|
| sim < 1.5 ms per tick | avg 0.178 ms, p95 0.351 ms | PASS |
| frame p95 < 16.7 ms (desktop) | not measured headless; windowed captures ran interactively without hitches | NOT MEASURED — retest on target hardware |
| draw calls < 100 | 168 draw calls, 170 nodes, 2600 objects (screenshot capture, `PERFMON`) | **MISS** — the neuron panel's ~15 bars/labels dominate; the map itself is 2 TileMapLayers + ~15 pooled sprites. Reducing below 100 needs a custom-drawn panel pass (see below) |
| no node creation/freeing during play | sprites, FX pools, labels and TileMapLayers are created once in `_ready`/build; per-tick sim allocates no Nodes | by construction |
| memory flat over a 20-day run | ring-buffer events (256 slots), preallocated PackedArrays, pooled FX; no per-tick Array/Dictionary/string churn except event logs | by construction; not profiled over 20 days with a memory tool |

## Optimizations that are structural (built in from the first version, not retrofitted)

- Ground is one static `TileMapLayer` built once; a second dynamic layer only sets changed cells (berries, water frame, altar, shelter).
- Sprites/FX/labels are pooled (`villager_view`, `fx_pool`); nothing is instantiated during play.
- Simulation uses preallocated `Packed*Array`s and scratch buffers; neighbour queries go through a 5-tile spatial grid over the six villagers.
- Night is one full-map dark rect + dithered light-texture pools (`view/night.gd`), not a light per fire.
- UI refreshes at 10 Hz (`main.gd`), bars otherwise redraw on change.
- One measured change during development: pathfinding switched from plain BFS to A* capped at 400 expansions. Plain BFS on the open 40×30 map expanded >1000 nodes for cross-map trips and silently failed them (villagers stranded, never ate); A* finds the same optimal-length path within the cap. This was a correctness fix first; expansion counts are far below BFS.

Baseline honesty: a separate "before" sim-ms baseline was not recorded before the structural choices above, because they were the initial design. The numbers in this file are the after numbers; no before/after delta is claimed.

## Balance battery (measured)

Full 50-seed battery, Godot 4.7.2 headless (`tests/run_tests.gd -- --battery`), seeds `s*7919+13` for s=1..50:

```
BATTERY silent wins=0/50   reasons={ "Fewer than two villagers remain.": 50 }
BATTERY spam   wins=0/50   reasons={ "Fewer than two villagers remain.": 50 }
BATTERY mixed  wins=28/50  reasons={ "Fewer than two villagers remain.": 7,
  "Day 20 ended with 3 believers (need 4 of at least 4 alive).": 9,
  "Day 20 ended with 2 believers (need 4 of at least 4 alive).": 6 }
PASS mixed wins 40-60% 28/50
```

Mixed = 56% win rate (target band 40–60%: **PASS**). Silent and spam never win (target "rarely win": **PASS**). The dominant loss modes are exactly the intended tensions: endgame conversion falling one believer short (15/50) and early attrition (7/50).

Draw-call note: 168 measured vs the <100 budget. The excess is almost entirely UI chrome (each `ProgressBar`/`Label`/`WeightBar` is its own canvas item). A follow-up could merge the eight neuron rows into one custom-drawn control, but that was traded against the two-round design-pass limit and shipping a verified build.

Interpretation notes from tuning (all measured headlessly): the spec score formulas make shelter-building rare (build score loses to gather while hungry), so the lit fire is the main night protection; strong believers (faith ≳ 0.75) can starve at the altar because pray out-scores eat — the mixed bot therefore spends Presence on punishments for starving believers and keeps a reserve for the nightly wolf-kill and fire-relight. Difficulty values that were tuned are listed in `README.md`.

## Web export

- Preset `Web`, Thread Support **off**, Extensions off, Compatibility renderer, `index.html`.
- Local export succeeded with Godot 4.7.2 templates: `index.pck` ≈ 263 KB, `index.wasm` ≈ 39.5 MB (engine), total ≈ 39.8 MB.
- `tools/`, `tests/`, `screenshots/` and `assets/preview.png` are excluded from the export.
- The built files were served over local HTTP and returned 200 for `index.html`, `index.js`, `index.wasm`, `index.pck`.
- NOT tested locally: interactive WebGL play in Chrome/Firefox/Safari and on real Android/iPhone hardware (the browser automation connection was unavailable during the session). The GitHub Actions workflow exports the same preset; first-push Pages deployment is the remaining verification step.

## Design pass (Prompt 3)

Two screenshot rounds at 960×540 internal captures (the base viewport is 480×270 with integer scaling) plus a small-window (800×360) capture for the enlarged action bar:

- Round 1 fixes: side panel overflowed (only 4 of 8 neuron rows visible) → compact panel layout; learn floating text spammed every 2 s → only shown for |Δfaith| ≥ 0.04.
- Round 2 fixes: needs line duplicated the faith line → folded into the faith line; mute/reduce-flashing toggles were pushed off-panel by a full log → moved into the log header row, pause moved to the Day row; action-bar icon+text overflowed its 52 px buttons → two-line labels with left-aligned icons; bite floating text said "−25" → now uses the configured wolf damage.
- Screenshots: `screenshots/game_960.png`, `screenshots/title_960.png`, `screenshots/game_phone.png`.

Remaining known issues (stopped after two rounds, per instructions):

- Long log lines wrap and can push the expanded (8-line) log past the panel bottom; the collapsed 5-line log fits.
- Villager sprites are 8×12 px by spec and thin at 1×; they read by hood colour + shape but are small on the map.
- The title logo's neuron glyph renders small at the title's scale.
- Touch targets: action-bar buttons are 52×30 at base resolution (53×44 in the small-window layout); on a phone in landscape with fractional scaling they may still be under 44 CSS px — verify on a real device.

## Art adoption addendum (post-battery)

After the battery above, the detailed asset sheet supplied by the owner was
adopted: their PNG sheets + generator replaced the first procedural set
(the first set remains in git history at commit `73c06c9`). Their map uses
`~` for river and `#` for rock; `sim/world.gd` gained those two aliases
(otherwise they'd parse as grass). Their object tiles are transparent-heavy
sprites meant to overlay ground, so `view/world_view.gd` now draws
tree/rock/well objects on the dynamic layer over a grass/dirt base.
Balance re-check after the alias change: mixed 7/12 (same breakdown as
before); the 50-seed battery was not rerun — the same-seed hash and the
12-seed breakdown were identical, indicating unchanged trajectories on the
tested seeds, but the 28/50 figure strictly belongs to the pre-alias binary.

## 2.5D view addendum

At the owner's request the view was converted to a 2.5D depth presentation
(view layer only; sim and balance unchanged): `view/depth_view.gd` is a
Y-sorted node holding every standing sprite (villagers, wolves, fire,
trees, rocks, bushes, well, altar, shelter) anchored at its feet, so
characters pass behind northern trees and in front of southern ones;
ground-contact shadows are drawn under characters, wolves and objects.
Measured draw calls rose to 334 (nodes 325) — the <100 budget miss grows,
traded deliberately for the requested depth look.

## Online free-asset adoption (post-2.5D)

At the owner's request, already-available free assets were sourced online:
Kenney's CC0 Tiny Town + Tiny Dungeon were downloaded and evaluated first,
but their native 16px art shrinks to mud at this game's 8px-per-tile map
scale (verified by capture). The adopted set is the CC0 **Mini Roguelike
8x8** sheet from OpenGameArt (native 8px): trees, rocks, stone well,
altar shrine, shelter props, wolf and six villager variants, composited by
`tools/make_assets.py` from the committed source sheet
(`assets/source/miniroguelike-8x8.png`). Ground bases (grass/dirt/water/
fog/corpse) remain legacy cells; fire/effects/icons/logo/audio remain the
adopted sheets. Sim and battery results are unaffected (view-layer only).

## Online asset evaluation (what was tried)

At the owner's request ("use open source and best asset you can find
online"), three online candidates were downloaded/previewed and compared
at the game's actual display scale (8 px per world tile):

- **Kenney Tiny Town + Tiny Dungeon (CC0, downloaded):** 16px art shrinks
  to mud at 8px/tile (captured; see git history). Rejected on scale.
- **Mossvale 16x16 (CC0, itch.io):** terrain-only sheets, 16px; would have
  the same shrink problem and covers no objects/characters. Rejected.
- **Village Starter (itch.io):** beautiful 32px props (well, campfire,
  berry bush) but download is JS-gated and no CC0/MIT-compatible license
  text was found on the page — incompatible with this MIT repo. Rejected.
- **Mini Roguelike 8x8 (CC0, OpenGameArt):** native 8px, displays 1:1.

Winner: Mini Roguelike (current `assets/`). It is the best freely-licensed
set that survives this game's tile scale.

## Assumptions and deviations (full list)

1. **Eat location:** the spec gives eat no location (unlike drink/warm/pray), so eating uses the shared store from anywhere. Sending starving villagers to the fire first made them bleed health at satiety 0 on every trip.
2. **Pathfinding:** A* capped at 400 expansions instead of plain BFS on the 40×30 grid (see above). Same optimal path lengths, deterministic tie-breaks.
3. **Corpse fear:** a fresh corpse raises fear +2/s for 10 s; an old corpse settles fear at 35. Otherwise a death at the fire/altar pins everyone's fear at 100 forever.
4. **Day phases:** dawn 0–5 s, day 5–20 s, dusk 20–25 s, night 25–45 s (spec: dawn/dusk/night within 45 s; exact cut-offs unspecified).
5. **Trust feature (x[5]):** implemented as the current highest-faith other's faith (0 if none) — the spec phrase "trust in the current highest-faith other villager".
6. **Gather targeting:** hungry villagers (hunger > 0.4) prefer full berry bushes; fed villagers may cut wood. The gather *score* is exactly as spec'd; only target choice (unspecified) is heuristic.
7. **Build/sleep targets:** sleep targets the shelter once started, else beside the fire; building targets the shelter plot. Spec gives no sleep location.
8. **Difficulty tuning (sanctioned by Prompt 2's Done criteria):** decay rates, wolf damage/speed/count chances, prey/prayer Presence income and walk/flee speeds were tuned in `Config` until the battery landed in band. Score formulas, the neuron, learning rule, costs and win/lose were not changed. See README for final values.
9. **Design-skill installers not run:** `npx impeccable install` / `npx ui-ux-pro-max-cli init` were not executed in the project root (they target other coding tools' config); their principles were applied manually to the HUD/loading critique (see `CREDITS.md`).
10. **Screenshots:** captures are the internal 480×270 viewport (integer-scaled by the window), not separate 1920×1080 renders — stretch mode `viewport` makes the layout resolution-independent, but a true 1080p capture was not produced.
11. **Parallel-edit incident:** during development a second session overwrote `sim/rng.gd`, `neuron.gd`, `villager.gd`, `config.gd`, `world.gd`, `god.gd` and `data/map.txt` in the original folder with a different API. That work is preserved outside the repo at `../one-neuron-external-backup-2026-12-12/`. The shipped project in this folder is the coherent, tested implementation; the original folder was left untouched after the copy was made.
12. **LICENSE:** MIT, chosen by the project owner at handover (Prompt 3: ask, don't choose silently). The Silkscreen font remains under OFL 1.1 (see `assets/font/OFL.txt`); Godot remains under MIT (see `CREDITS.md`).
