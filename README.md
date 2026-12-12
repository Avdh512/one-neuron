# One Neuron 3D

A fake god with a miracle budget. Six named villagers, one artificial neuron each — its output is their faith in you. They gather, build their own houses, marry, have named children, and the children grow up and build too. Keep at least 4 believers alive on day 20.

![Gameplay](screenshots/game_1080.png)

## Controls

| Input | Action |
|---|---|
| `1`–`6` | Omen (2), Dream (3), Small miracle (5), Great miracle (12), Punish (8), Silence (0) |
| Click / tap | Aim the chosen act at a villager or tile (touch: tap once to mark, tap again to confirm) |
| `Esc` / right-click | Cancel aiming |
| `Tab` | Cycle villagers |
| `Space` | Pause |
| `P` | Perf HUD |

A day is 45 s; 20 days ≈ 15 minutes.

## The valley

- **Fire** in the centre, **well** west of it, **altar** east. Forest and berries north, river east, rocks west, impassable fog south.
- Every villager has a name (Mira, Tomas, Ilsa, Bram, Sena, Corin) and raises **their own house** in three stages — frame, walls, roof — from wood they gather. A roofed house is shelter at night.
- **Generations:** two healthy adults who stay close may have a child. Children are named from a pool (Ada, Pell, Rune…), start small and slow, grow up, and then build homes of their own. Population is capped at 12.
- Night brings wolves (more after day 10). A lit fire within 3 m keeps them back; a roofed house protects its owner.

## How the neuron works

Each villager's faith is the output of exactly one neuron:

```
z = b + sum(w[i]*x[i]);  y = 1/(1+exp(-z))     # y = faith
error = target - y;      w[i] += 0.06*error*x[i];  b += 0.06*error
```

Features (0..1): fear/100, (100−satiety)/100, recent miracle, last omen (true 1 / false 0 / pending 0.5), mean faith of others within 12 m, trust in the highest-faith other, loneliness, charisma of the last villager who spoke of you.

Weights start in [−0.5, 0.5] with `b −= 0.8` so faith must be earned, and are clamped to [−3, 3]. At most one update per villager per 2 s, learned from the feature snapshot taken when the act happened. Targets: true omen 1, false omen 0, dream 1 (half rate), small miracle 1, great miracle 1 (double rate), punish 0, death after praying 0, surviving a wolf while praying 1. Silence teaches nothing.

Nothing is scripted: converts, cascades, skeptics and accidental prophets are the arithmetic.

## Build / run

Godot **4.7.2 stable** (standard, not .NET), Compatibility renderer.

```sh
godot --headless --path . --import
godot --headless --path . -s tests/run_tests.gd                  # unit + determinism
godot --headless --path . -s tests/run_tests.gd -- --battery      # 50-seed bot battery
godot --headless --path . -s tools/perf.gd                        # sim timing
godot --path .                                                    # play
godot --headless --path . --export-release "Web" build/index.html
python tools/make_assets.py      # rebuild tiles/villagers/wolf from committed CC0 sources
python tools/trim_glb.py in.glb out.glb   # strip unused clips from a character GLB
```

## Measured numbers

See `PERF.md`. Summary: sim 0.190 ms avg / 0.381 ms p95, 68.7k triangles,
285 draw calls (over the 150 budget), mixed bot strategy wins 8/20.

## Layout

- `sim/` — deterministic core (rng, neuron, world, villager, god, systems, sim, config); runs headless
- `view/world_3d.gd` — 3D presentation: KayKit characters with animation clips, procedural low-poly forest, homes, fire light, divine FX
- `ui/` — top status bar, right neuron panel, bottom act bar, event log, menus (one Theme)
- `assets/models/` — KayKit characters + Kenney props (CC0), `assets/font/` Silkscreen (OFL)
- `tests/run_tests.gd` — unit tests + bot battery
- `tools/` — asset generation, GLB trimmer, model copy, perf

## Assumptions and deviations

- **Wolf is a primitive placeholder**: Quaternius' animated animals need a manual browser download; see `CREDITS.md` for the exact folder to drop it in.
- **KayKit Forest** was not on GitHub and its itch download needs a click, so trees are procedural low-poly and props come from Kenney (allowed by the brief for props).
- Trees/rocks/bushes are procedural rather than Kenney models: their GLB materials rendered washed-out under this palette, and procedural MultiMeshes give exact colours in 2 draw calls.
- KayKit ships 5 base characters; the sixth villager reuses the mage silhouette with a muted tint.
- Simulation difficulty values (decay, wolf damage, birth chance) were tuned with the battery until the mixed strategy sat in the 40–60% band; score formulas, the neuron, learning rule and costs are unchanged from the brief.
- Web loading page: stock Godot shell (progress bar included), no custom WebGL 2 error screen yet.
- `world_3d.gd` interpolates villager positions toward the last sim tick; other actors snap.
