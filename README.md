# One Neuron

A fake god with a miracle budget. Six villagers, one artificial neuron each — its output is their faith in you. Keep at least 4 of them alive and believing for 20 days.

![Gameplay](screenshots/game_960.png)

![Asset sheet](screenshots/assets_preview.png)

**Play:** after the first push to `main` with GitHub Pages enabled, the Web build deploys automatically (see `.github/workflows/deploy.yml`): `https://<your-github-name>.github.io/<repo-name>/` — replace with the real Pages URL after the first deploy.

## Controls

| Input | Action |
|---|---|
| `1`–`6` | Select a god act: Omen (2), Dream (3), Small miracle (5), Great miracle (12), Punish (8), Silence (0) |
| Click / tap | Aim the selected act at a villager or tile (touch: tap once to mark, tap again to confirm) |
| `Esc` / right-click | Cancel aiming |
| `Tab` | Cycle the selected villager |
| `Space` | Pause |
| `P` | Performance HUD |

Win: on day 20, at least 4 living villagers have faith > 0.5. Lose: fewer than 2 alive, or mean faith < 0.05 after day 1. A day is 45 seconds; a full run is about 15 minutes.

## How the neuron works

Each villager's faith is the output `y` of a single artificial neuron:

```
z = b + sum(w[i] * x[i])     # i = 0..7
y = 1 / (1 + exp(-z))        # faith
```

| i | feature | value |
|---|---|---|
| 0 | fear | fear / 100 |
| 1 | hunger | (100 − satiety) / 100 |
| 2 | recent_miracle | 1 for 20 s after a witnessed miracle |
| 3 | omen_fulfilled | 1 true / 0 false / 0.5 pending or none |
| 4 | peer_faith | mean faith of others within 12 tiles |
| 5 | trust | faith of the current highest-faith other |
| 6 | loneliness | clamp(1 − neighbours within 15 tiles / 3) |
| 7 | charisma | charisma of the last villager who spoke about you |

Weights start in [−0.5, 0.5] with `BIAS_OFFSET = −0.8` added to the bias, so faith must be earned. Learning (at most once per villager per 2 s, queued strongest event, learning from the feature snapshot stored at the moment of the act):

```
error = target − y
w[i] += LR * error * x[i]    # LR = 0.06, weights clamped to [-3, 3]
b    += LR * error
```

Targets: omen true 1 / false 0, dream 1 (half LR), small miracle 1, great miracle 1 (double LR), punish 0, seeing a death after praying 0, surviving a wolf attack while praying 1. Silence teaches nothing — often the best move.

Villagers choose among eat/drink/sleep/warm/gather/build/pray/offer/follow/comfort/mourn/flee every 1.5 s by scoring the acts with their needs and faith `y` (faithful villagers pray instead of building or fleeing; a starving terrified believer can choose prayer over food). Nothing is scripted per-villager: converts, cascades, skeptics and accidental prophets all emerge from the same rule.

## Build / run

Requires Godot **4.7.2 stable** (standard build, not .NET), Compatibility renderer.

```sh
# regenerate all art/audio deterministically (Python 3 + Pillow)
python tools/make_assets.py
python tools/make_map.py

# import, then run the tests headless
godot --headless --path . --import
godot --headless --path . -s tests/run_tests.gd          # unit + determinism tests
godot --headless --path . -s tests/run_tests.gd -- --battery   # 50-seed bot battery (slow)
godot --headless --path . -s tools/perf.gd               # sim timing

# play
godot --path .

# web export (Thread Support off; see export_presets.cfg)
godot --headless --path . --export-release "Web" build/index.html
```

## Difficulty values (shipped `data/config.tres` → `sim/config.gd`)

Tuned with the headless bot battery until the mixed strategy landed in the 40–60% win band while "always silent" and "spam miracles" rarely win (see `PERF.md` for the measured rates). Spec-fixed rules (neuron, LR, costs, win/lose, scores) were kept; the values below are the difficulty knobs that were tuned:

- satiety decay 0.45/s, energy decay 0.75/s awake, warmth decay 0.9/s at night, fear decay 1.2/s when safe
- starve/freeze health loss 2/s per unmet need; wolf damage 8/bite, 1.5 s cooldown, wolf speed 1.8 tiles/s
- walk 2.4 tiles/s, flee 3.8 tiles/s; berry regrow 20 s; rain 25%/day (15 s), fever 15%/day (20 s)
- praying believer (faith > 0.5) grants +1 Presence every 2.5 s; offer +1 (per spec)
- wolves: 1/night, +1 chance at day ≥5 (25%), another at day >10 (30%), max 3

## Project layout

- `sim/` — deterministic simulation (plain `RefCounted`, runs headless): `rng` (mulberry32), `neuron`, `world`, `villager`, `god`, `systems`, `sim`, `config`
- `view/` — `world_view` (static + dynamic TileMapLayers), `villager_view` (pooled sprites), `fx_pool`, `night` (one light-texture pass)
- `ui/` — `hud`, `panel` (the neuron panel), `action_bar`, `menus`, `theme_factory`, `weight_bar`
- `data/` — `config.tres`, `map.txt` (40×30), `theme.tres`
- `assets/` — generated art/audio/font + `MANIFEST.md` + `preview.png` (excluded from export)
- `tests/run_tests.gd` — headless tests and the bot battery
- `PERF.md` — measured performance, budgets and honest misses

## Assumptions and deviations

See the final section of `PERF.md` and the commit history. Highlights: eat uses the shared store from anywhere (the spec gives eat no location, unlike drink/warm/pray); pathfinding is A* capped at 400 expansions rather than plain BFS (plain BFS expands >1000 nodes on cross-map trips and silently failed them); a fresh corpse frightens for 10 s, an old one settles fear at 35; the two `npx` design-skill installers were not run in the project root (their principles were applied to critique instead — see `CREDITS.md`).
