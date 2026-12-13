<div align="center">

<h1>🧠 One Neuron 3D</h1>

<p><em>A fake god with a miracle budget.</em><br>
Six named villagers. Each mind is <strong>one artificial neuron</strong> whose output is their faith in you.<br>
They gather wood, raise their own houses, fall in love, have named children — and the children grow up and build too.</p>

<a href="https://one-neuron-3d.surge.sh">
  <img src="https://img.shields.io/badge/%E2%96%B6%20PLAY%203D-Surge-39d0d8?style=for-the-badge&logo=lightning&logoColor=white" height="40" alt="Play 3D">
</a>
<a href="https://one-neuron-2-5d.surge.sh">
  <img src="https://img.shields.io/badge/%E2%96%B6%20PLAY%202.5D-Surge-8a9a52?style=for-the-badge&logo=lightning&logoColor=white" height="40" alt="Play 2.5D">
</a>
<a href="https://github.com/Avdh512/one-neuron">
  <img src="https://img.shields.io/badge/SOURCE-GitHub-181717?style=for-the-badge&logo=github&logoColor=white" height="40" alt="Source">
</a>

<br>

<img src="https://readme-typing-svg.demolab.com?font=Space+Grotesk&weight=600&size=19&pause=1100&color=39D0D8&center=true&vCenter=true&width=560&lines=omen+%C2%B7+dream+%C2%B7+miracle+%C2%B7+silence;faith+is+the+output+of+one+neuron;villagers+build+their+own+homes;children+inherit+the+valley" alt="typing animation">

<br>

<img src="screenshots/game_live.png" width="860" alt="One Neuron 3D — villagers raising their houses">

<br><br>

<a href="https://one-neuron-3d.surge.sh"><b>Play 3D</b></a> &nbsp;·&nbsp;
<a href="https://one-neuron-2-5d.surge.sh"><b>Play 2.5D</b></a> &nbsp;·&nbsp;
<a href="https://github.com/Avdh512/one-neuron/tree/3d"><b>3D branch</b></a> &nbsp;·&nbsp;
<a href="https://github.com/Avdh512/one-neuron/tree/2.5d"><b>2.5D branch</b></a> &nbsp;·&nbsp;
<a href="CREDITS.md"><b>Credits</b></a> &nbsp;·&nbsp;
<a href="PERF.md"><b>Performance</b></a>

<br><br>

![License](https://img.shields.io/badge/license-MIT-2ea44f?style=for-the-badge)
![Godot](https://img.shields.io/badge/Godot-4.7.2-478cbf?style=for-the-badge&logo=godotengine&logoColor=white)
![Assets](https://img.shields.io/badge/assets-CC0%20KayKit%20%2B%20Kenney-brightgreen?style=for-the-badge)
![Tests](https://img.shields.io/badge/headless_tests-passing-2ea44f?style=for-the-badge)
![Sim](https://img.shields.io/badge/sim-0.19_ms%2Ftick-39d0d8?style=for-the-badge)

</div>

---

<div align="center">

> **“Faith is not scripted. It is the arithmetic of fear, hunger and a well-timed miracle.”**

</div>

---

## ✨ Features

- 🧠 **One neuron per villager** — `z = b + Σ w·x`, `y = sigmoid(z)`; eight features, weights clamped to ±3, learning from the feature snapshot taken when the act happened
- 🏠 **They build it themselves** — every villager raises their own house in three stages (frame → walls → roof) from wood they gather; a roof is real shelter at night
- 👨‍👩‍👧 **Generations** — healthy adults who stay close may have a child; children get names, start small and slow, grow up, and build houses of their own
- 🌗 **A living valley** — 45-second days, forest and berries north, river east, rocks west, wolves at night, rain that drowns the fire, fever, blight
- ✋ **Six god acts** — Omen, Dream, Small miracle, Great miracle, Punish, and Silence (free, and often correct)
- 🎭 **Nothing is scripted** — converts, faith cascades, lasting skeptics and accidental prophets all fall out of the same arithmetic
- 🎬 **Real 3D** — KayKit skeletons animated by state, a 3/4 camera, sun/moon that moves with the day, fog, a flickering fire light, cyan reserved for the divine
- 📊 **The neuron panel** — every selected villager shows all eight feature bars and their signed weights, live

## 🎮 Controls

| Key | Action |
|:---:|---|
| <kbd>1</kbd>–<kbd>6</kbd> | Omen · Dream · Small miracle · Great miracle · Punish · Silence |
| <kbd>Click</kbd> / <kbd>Tap</kbd> | aim the act at a villager or tile (touch: tap once to mark, twice to confirm) |
| <kbd>Esc</kbd> / right-click | cancel aiming |
| <kbd>Tab</kbd> | cycle the selected villager |
| <kbd>Space</kbd> | pause |
| <kbd>P</kbd> | performance HUD |

Win: at least **4 living villagers with faith > 0.5** on day 20. Lose: fewer than 2 alive, or mean faith under 0.05 after day 1. A day is 45 s — a run is about 15 minutes.

## 🧠 How the neuron works

```
z = b + sum(w[i] * x[i])        # i = 0..7
y = 1 / (1 + exp(-z))           # y = faith
error = target - y
w[i] += 0.06 * error * x[i]     # clamped to [-3, 3]
b    += 0.06 * error
```

| i | feature |
|:--:|---|
| 0 | fear / 100 |
| 1 | (100 − satiety) / 100 |
| 2 | recent miracle (1 for 20 s after a witnessed one) |
| 3 | last omen: true 1 · false 0 · pending or none 0.5 |
| 4 | mean faith of others within 12 m |
| 5 | trust in the highest-faith other villager |
| 6 | loneliness: `clamp(1 − neighbours within 15 m / 3, 0, 1)` |
| 7 | charisma of the last villager who spoke of you |

Weights start in [−0.5, 0.5] and `b` gets **−0.8**, so faith must be earned. At most one update per villager per 2 s, always learned from the snapshot captured at the moment of the act.

**Targets:** true omen 1 · false omen 0 · dream 1 (half rate) · small miracle 1 · great miracle 1 (double rate) · punish 0 · witnessing a death after praying 0 · surviving a wolf while praying 1 · silence teaches nothing.

## 🌱 Generations

```mermaid
flowchart LR
  A[🌾 gather wood] --> B[🏠 raise frame]
  B --> C[🧱 raise walls]
  C --> D[🛖 raise roof]
  D --> E[🛌 sleep sheltered]
  E --> F{two healthy adults<br/>stay close}
  F -- seeded roll --> G[👶 named child]
  G --> H[🌱 grows up in 4 days]
  H --> A
  style A fill:#20261c,stroke:#8a9a52,color:#d9d4c7
  style D fill:#2a1c16,stroke:#e8913a,color:#d9d4c7
  style G fill:#0e2b2c,stroke:#39d0d8,color:#d9d4c7
```

- Population is capped at **12**, so the 60 Hz simulation and the view pools stay bounded
- Children are 60% scale, move at 55% speed, and cannot build until they grow up
- Every name is drawn from a fixed pool — deterministic per seed

## 📊 Measured

| Metric | Value |
|---|---|
| Simulation | **0.190 ms** avg · **0.381 ms** p95 per tick (budget < 1.5 ms ✅) |
| Triangles | **68,738** (budget < 150k ✅) |
| Draw calls | **285** (budget < 150 ❌ — reported honestly) |
| Bot battery | mixed **8/20**, silent **0/20**, spam **0/20** (band 40–60% ✅) |
| Web export | 40.4 MB on disk (~12–14 MB over the wire gzipped) |

## 🚀 Quick start

```bash
git clone -b 3d https://github.com/Avdh512/one-neuron.git
cd one-neuron
godot --headless --path . --import          # Godot 4.7.2 stable
godot --headless --path . -s tests/run_tests.gd
godot --path .                              # play
```

Web export:

```bash
godot --headless --path . --export-release "Web" build/index.html
```

## 🗂 Layout

```
sim/     deterministic core — rng, neuron, world, villager, god, systems, sim, config
view/    3D presentation — KayKit characters, procedural forest, homes, fire light
ui/      1280→1920 UI — status bar, neuron panel, act bar, log, menus
assets/  CC0 models + generated sheets + Silkscreen font
tests/   headless unit tests + bot battery
tools/   asset generation, GLB trimmer, model copy, perf, web shell
```

---

## 🌍 Branches

| Branch | Look | Play |
|---|---|---|
| [`3d`](https://github.com/Avdh512/one-neuron/tree/3d) | full 3D valley, KayKit characters, 1920×1080 | **https://one-neuron-3d.surge.sh** |
| [`2.5d`](https://github.com/Avdh512/one-neuron/tree/2.5d) | Y-sorted pixel sprites, 480×270 | **https://one-neuron-2-5d.surge.sh** |
| `main` | default branch | untouched by this branch |

---

<div align="center">

**Characters** — [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) (CC0) ·
**Props** — [Kenney](https://kenney.nl/assets) (CC0) ·
**Font** — Silkscreen (OFL) ·
**Engine** — Godot 4.7.2

<br>

<a href="https://opencode.ai"><img src="https://img.shields.io/badge/Built_with-OpenCode-111111?style=for-the-badge&logo=terminal&logoColor=white" alt="OpenCode"></a>
<a href="https://deepseek.com"><img src="https://img.shields.io/badge/Model-DeepSeek_V4.1_Flash_1017-4D6BFE?style=for-the-badge&logo=openai&logoColor=white" alt="DeepSeek"></a>

<br><br>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:39D0D8,100:4A4458&height=90&section=footer" width="100%" alt="footer">

<sub>⭐ If the valley made you feel something, star the repo.</sub>

</div>
