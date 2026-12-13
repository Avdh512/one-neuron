# One Neuron

> Branches: [`2.5d`](https://github.com/Avdh512/one-neuron/tree/2.5d) (this build) · [`3d`](https://github.com/Avdh512/one-neuron/tree/3d) (full 3D rebuild)

**A fake god with a miracle budget. Six villagers. Each mind is one artificial neuron whose output is their faith in you.**

Play: **https://one-neuron-2-5d.surge.sh** (this 2.5D build) · **https://one-neuron-3d.surge.sh** (the 3D build) · [source](https://github.com/Avdh512/one-neuron)

![One Neuron](docs/screenshot.png)

| | |
|---|---|
| ![Title](docs/title.png) | ![Pause](docs/pause.png) |
| ![Night](docs/night.png) | ![Rename](docs/rename.png) |
| ![1920](docs/screenshot_1920.png) | |

Survive twenty days in a cold valley at the edge of dusk. Faith makes your
villagers obedient and useless; survival makes them capable and skeptical.
You have six acts and thirty points of presence. Spend them well.

## Controls

| Input | Action |
|---|---|
| `1`–`6` or click | Pick an act (omen, dream, small miracle, great miracle, punish, silence) |
| Click / tap a villager | Target the act |
| `Tab` | Cycle the selected villager |
| `Space` | Pause |
| Pause → `RENAME FOLK` | Rename any living villager |
| `Esc` / right-click | Cancel targeting, or pause |
| `P` | Performance HUD |
| `M` | Mute |
| `F` | Reduce flashing |
| Touch | Tap act → tap target → tap again to confirm |

Mouse, keyboard and touch all reach everything; nothing is hover-only and no
state is signalled by colour alone (disabled acts are hatched and say why).

## The game

- A day is 45 s (dawn, dusk, night). Survive 20 days — about 15 minutes.
- **Win** on day 20 with at least 4 living villagers above 0.5 faith.
- **Lose** with fewer than 2 alive, or mean faith under 0.05 after day 1.
- Every villager has a name, a face and a home of their own. They pick a free
  plot near the fire and raise it themselves, three stages, two wood at a time.
  A finished home shelters its owner and is where the next generation starts.
- Children are born at dawn when a finished home has two fed, calm adults. The
  child takes a new random name, inherits both parents' weights with a small
  mutation, and carries the next generation number.
- Wolves hunt at night (1–3, more after day 10). The fire keeps them back.
- The shelter has three build stages and protects whoever is inside.
- Rain and fever arrive on seeded rolls. Miracles pick whichever effect is useful.

| Key | Act | Cost | Effect |
|---|---|---|---|
| 1 | Omen | 2 | A glyph and one fixed phrase; resolves in 15 s, 1-in-5 chance to be false |
| 2 | Dream | 3 | Applies overnight; the target wakes with charisma 1.0 |
| 3 | Small miracle | 5 | Relights the fire, stops the rain, or fills the nets with food |
| 4 | Great miracle | 12 | Kills a wolf, breaks a fever, or fills the altar with food |
| 5 | Punish | 8 | Blights the store, wounds a villager, or dries the well |
| 6 | Silence | 0 | Nothing. Often the best move. |

## How the neuron works

Each villager carries one neuron. Its input is their situation, its output is
their faith, and every divine act teaches it whether that act was true.

```
z    = b + Σ w[i]·x[i]          i = 0..7
y    = 1 / (1 + exp(-z))        # faith
err  = target - y
w[i] += LR · err · x[i]
b    += LR · err
```

| i | Feature | Value |
|---|---|---|
| 0 | fear | fear / 100 |
| 1 | hunger | (100 − satiety) / 100 |
| 2 | recent miracle | 1 for 20 s after witnessing one |
| 3 | omen fulfilled | 1 true, 0 false, 0.5 pending/none |
| 4 | peer faith | mean faith of others within 12 tiles |
| 5 | trust | trust in the highest-faith other villager |
| 6 | loneliness | 1 − (neighbours within 15 tiles / 3), clamped |
| 7 | charisma | charisma of the last villager who spoke about you |

Weights and bias start in [−0.5, 0.5]; `BIAS_OFFSET` is added to the bias so
faith has to be earned. Weights are always clamped to [−3, 3]. `LR = 0.06`,
at most one update per villager every 2 s, and the strongest pending event wins
(measured as |target − y| at the moment of the act). The input vector is
snapshotted when the act happens, so a failed omen is learned with the
features that were present when it was believed.

**Targets:** omen true 1, false 0 · dream 1 (half LR) · small miracle 1 ·
great miracle 1 (double LR) · punish 0 · witnessing a death while praying 0 ·
surviving a wolf attack while praying 1 · silence: no update.

Nothing about the villagers' stories is scripted. The starving convert who
prays instead of eating, the faith cascade, the lasting skeptic and the
accidental prophet all fall out of those eight numbers.

## Balance

Every tunable number lives in `data/config.tres` (class `Config`). The current
values are the ones that passed the bot runs below. Highlights:

- day 45 s · 20 days · win at 4 believers above 0.5
- presence 10 start / 30 max / +1 every 4 s
- needs drain: satiety 0.7/s, energy 0.5/s, warmth 1.2/s at night away from fire
- wolves 1–2 a night (2–3 after day 10), 18 damage, 1.5 s cooldown
- learning rate 0.06, clamp 3, one update per 2 s

## Build

Requires **Godot 4.7.2 stable (standard build, not .NET)**.

```
godot --headless --editor --quit     # first import
godot --path .                        # run desktop
godot --headless -s tests/run_tests.gd
godot --headless -s tests/bot.gd      # 50 seeds x 3 strategies
```

Web export uses `export_presets.cfg` (Web, no thread support, Compatibility):

```
godot --headless --export-release "Web" build/web/index.html
```

`.github/workflows/deploy.yml` runs the tests, exports and deploys to Pages on
every push to `main`.

## Tests

`tests/run_tests.gd` checks, headless:

- same seed → identical 900-tick state hash
- same seed + same command list → identical hash
- weights and bias stay inside [−3, 3]
- a failed omen lowers y for identical x
- a witnessed miracle raises y
- a starving, terrified believer chooses prayer over food (40/40 trials)
- berries/wood never go negative, the shelter never exceeds 3 stages
- no NaN after 50 s, day rollover works, presence stays capped

## Measured win rates

Bot: `tests/bot.gd`, 50 seeds per strategy, 20 days each, same policies that
ship in the test file.

| Strategy | Wins (50 seeds) |
|---|---|
| always silent | 20/50 (40%) |
| spam every affordable act | 25/50 (50%) |
| mixed (feed, clear wolves, omen/dream the weakest) | 25/50 (50%) |

Mixed now hits the 40–60% band. Silent and spam do not: homes and births made
the valley self-sufficient, so doing nothing still wins 40% of runs. `PERF.md`
records the numbers, why they moved, and the next levers.

## Assumptions and deviations

- **2.5D presentation.** The world is still a 40×30 grid of 8 px tiles, but
  trees, rocks, wells, altars, shelters, the fire and corpses are upright
  props with height, front faces and baked shadows, rendered in a y-sorted
  layer with the villagers and wolves. That is the "2.5D" the owner asked for.
  `assets/props.png` and `assets/shadow.png` were added for it.
- **Health regenerates** slowly (0.6/s) when a villager is fed and warm. The
  spec has no healing at all, which made 20 days unwinnable once wolves landed
  a single bite. This is the largest gameplay addition.
- **Eating has an urgency bonus** below satiety 22. The literal score table
  makes `gather` (0.8·hunger + 0.2) strictly better than `eat` (hunger²), so
  villagers would gather forever and starve next to a full store. The bonus
  is a feasibility nudge, not a different formula.
- **Gathering stops when the shared store is full** (10 berries, 9 wood while
  the shelter is unfinished). Same reason: otherwise gather is always chosen.
- **Trust starts at 0 and charisma at 0–0.45**, not 0.5/1.0. The spec fixes
  neither; starting high made silent runs win on a random draw alone.
- **Omen success is rolled when it is cast** (seeded), not when it resolves,
  so the same seed and commands always match.
- `bias_offset` ships at **−1.0** instead of −0.8 after tuning; the comment in
  `Config` records the spec value.
- The shelter is one tile and protects within 1.6 tiles. A 3×3 building does
  not fit the 320×240 map layout.
- The panel shows the selected villager's portrait, action, faith, home and
  generation instead of three event lines; the log shows 5 lines (6 expanded)
  rather than 5→8, because the portrait and generation row live in the same
  160×270 panel.
- **Named villagers, personal homes and births** override Prompt 2's "no named
  characters, no scripted drama". The owner asked for names, autonomous homes
  and future generations after the first build; they are still emergent, not
  scripted — the sim only offers the actions, villagers choose them.
- Needs drain at 0.7 satiety/s and 0.5 energy/s (the spec says 0.9/0.6) and a
  wolf bite is 18 (the spec says 25). These three numbers were the difference
  between a 4 % and a 35 % win rate for a competent player; they are the first
  place to retune.
- Presence also grows from offerings (+1) and praying believers above 0.5
  faith (+0.03/s each), as the design implies but does not number.
- The title/end screens and pause menu are built in code with the theme; the
  required `.tscn` files exist and hold their scripts.
- `assets/preview.png` was rebuilt as a designed sheet (headings, labelled
  strips, 2.5D props section) rather than a plain contact sheet.

## Font, engine, licence

- Silkscreen by Jason Kottke, SIL Open Font License 1.1 (`assets/font/OFL.txt`).
- Godot Engine 4.7.2, MIT.
- Code and art in this repository: MIT (`LICENSE`).
