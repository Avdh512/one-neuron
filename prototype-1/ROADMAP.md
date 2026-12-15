# Roadmap status

This file tracks the detailed roadmap that produced the 1.1 build. It is a
working document, not a second README: the measured numbers live in
[`RESEARCH.md`](RESEARCH.md) and [`PERF.md`](PERF.md).

Legend: **done** · **partial** · **later**

## Ship blockers fixed

- **Map not packed:** `export_presets.cfg` now includes `data/map.txt`; the
  export check reports 161 trees and 13 bushes.
- **Regression guard:** CI runs `tools/check_pack.py` and a native
  `--main-pack` check (`tools/check_export.gd`) that fails when trees are empty.
- **Old saves:** saves carry `SAVE_VERSION` plus a rules-and-map fingerprint.
- **Continue freeze:** replay is chunked behind a loading bar.
- **Autosave:** every dawn.
- **Phone orientation:** no rotate gate; the game letterboxes in portrait and
  fills landscape.
- **Missing house sprites:** home frames were not in `props.png`; they are now
  at frames 24–26 and render in three stages.
- **Bigger valley + obelisk:** the map is 60 × 40 with a scrolling camera and a
  northern obelisk that periodically regrows nearby bushes; villagers pre-claim spaced houses and mine stone for the communal shelter.
- **Readable villagers:** distinct robe/hair colours, bright sashes, a larger
  sprite scale, a light rim and a working selection bracket.

## Phase 0 — Fix the learning

| # | Item | Status | Notes |
|---|---|---|---|
| 0.1 | Miracle witnesses snapshot `x[2] = 1` | **done** | `_witness_learn` refreshes features before queueing; covered by a test |
| 0.2 | True/false omens train `x[3] = 1/0` | **done** | `_update_omen` refreshes after the result and trust change; covered by a test |
| 0.3 | Rebalance silence vs active play | **done** | 40 seeds on the 60 × 40 map: silent 2.5 %, spam 42.5 %, mixed 62.5 %; config flags remain for experiments |
| 0.4 | Docs agree on tests, nodes, draw calls | **done** | README/PERF/RESEARCH reconciled after the final measurement |

## Phase 1 — Let players read minds

| # | Item | Status |
|---|---|---|
| 1.1 | “Why?” view: sorted `w[i]·x[i]` plus bias and z | **done** |
| 1.2 | Learning flash with old and new faith, changed weights highlighted | **done** |
| 1.3 | Faith graph, one value per villager per dawn | **done** |
| 1.4 | Eight-event memory per villager | **done** |
| 1.5 | Two weight columns side by side | **done** |
| 1.6 | End screen with faith chart, miracles, first believer, biggest skeptic | **done** |

## Phase 2 — Gameplay

| # | Item | Status |
|---|---|---|
| 2.1 | Learning by watching a spared praying villager | **done** |
| 2.2 | Rumours from a false omen | **done** |
| 2.3 | Promises: cast the matching miracle before the timer | **done** |
| 2.4 | The doubter arrives on day 8 | **done** |
| 2.5 | Four seasons of five days | **done** |
| 2.6 | Childhood, friends/rivals, titles, graves | **partial** — childhood and titles are in; friends/rivals and graves are later |

## Phase 3 — Graphics

| # | Item | Status |
|---|---|---|
| 3.1 | HUD fixes: action labels, wrapped log, help backing | **done** |
| 3.2 | Readable villagers: light rim, non-grass clothing, children, status icons | **done** |
| 3.3 | Animation: per-id gait, gather/build/comfort poses, tree sway | **done**; two-frame water is **done** |
| 3.4 | Rain, home window lights, dawn/dusk tint, winter tint | **done**; snow overlay and pale winter roofs are in |
| 3.5 | Cyan/red sparks, great-miracle shake, reduce-flashing respected | **done** |

## Phase 4 — Performance

| Item | Status |
|---|---|
| Real phone measurement | **later** — no device in this environment |
| Web served compressed | **later** — deployment configuration, not a code change |
| Smaller web build | **later** |
| Parallel balance bot | **done** — `tools/balance.py` |
| Draw calls / y-sorted props | measured; occlusion kept |
| Night shader loads `light.png` once | **done** |
| Redraw only on change | partial; panel and bar refresh at 10 Hz |

## Phase 5 — Modes, sound, saves

| Item | Status |
|---|---|
| 2× / 4× speed | **done** |
| Observer mode | **done** |
| Sandbox | **later** |
| Endless | **later** |
| Same-seed challenge | **done** — seed on the end screen and result |
| Save and resume | **done** — seed + command replay, hash-tested |
| Save versioning, autosave, chunked Continue | **done** — map/rules fingerprint, dawn autosave, loading bar |
| Phone landscape and tutorial | **done** — landscape orientation and an omen → Why tutorial; real-device test later |
| Sound: volume slider | **done** |
| Sound: new weather/animal layers | **partial** — existing wind, fire, bell, howl, death and click remain |

## Left for much later

Economy, currency, government, multiple settlements, modding, chunked
rendering and level of detail. They cost a lot and pull attention away from the
single neuron.
