> **Prototype 1** — the original Godot 4.7.2 build of One Neuron (2.5D pixel art, twenty days, houses, children, wolves, seasons). It lives in this folder for reference. The current version is the browser game at the repository root; its README is [../README.md](../README.md).
>
> Play this build: **https://one-neuron-2-5d.surge.sh** · branch: [`2.5d`](https://github.com/Avdh512/one-neuron/tree/2.5d) · 3D rebuild: [`3d`](https://github.com/Avdh512/one-neuron/tree/3d) — **https://one-neuron-3d.surge.sh**

<div align="center">

<h1>🧠 One Neuron</h1>

<p><em>A fake god with a miracle budget.</em><br>
Six villagers (and their children), one artificial neuron each, twenty days in a cold valley.<br>
Their faith is the output — and you are the only thing that teaches it.</p>

<a href="https://avdh512.github.io/one-neuron/">
  <img src="https://img.shields.io/badge/%E2%96%B6%20PLAY%20NOW-GitHub%20Pages-39d0d8?style=for-the-badge&logo=github&logoColor=white" height="40" alt="Play now">
</a>
<a href="https://github.com/Avdh512/one-neuron/blob/main/RESEARCH.md">
  <img src="https://img.shields.io/badge/READ-THE%20STUDY-e8913a?style=for-the-badge&logo=readthedocs&logoColor=white" height="40" alt="Research">
</a>
<a href="https://one-neuron-2-5d.surge.sh">
  <img src="https://img.shields.io/badge/2.5D%20MIRROR-Surge-8a5cf6?style=for-the-badge&logo=lightning&logoColor=white" height="40" alt="2.5D mirror">
</a>
<a href="https://one-neuron-3d.surge.sh">
  <img src="https://img.shields.io/badge/3D%20BUILD-Surge-e8913a?style=for-the-badge&logo=lightning&logoColor=white" height="40" alt="3D build">
</a>
<a href="https://github.com/Avdh512/one-neuron">
  <img src="https://img.shields.io/badge/SOURCE-GitHub-181717?style=for-the-badge&logo=github&logoColor=white" height="40" alt="Source">
</a>

<br>

<img src="https://readme-typing-svg.demolab.com?font=Space+Grotesk&weight=600&size=19&pause=1100&color=D9D4C7&center=true&vCenter=true&width=620&lines=faith+is+learned%2C+not+given;every+villager+is+one+neuron;feed+them+or+be+believed;twenty+days+in+a+cold+valley" alt="typing animation">

<br>

<img src="docs/demo.gif" width="620" alt="One Neuron — a six-second, 30 fps clip of the valley">

<br>

<img src="docs/screenshot.png" width="620" alt="One Neuron — day five, the valley at dusk">

<br><br>

<a href="https://avdh512.github.io/one-neuron/"><b>Live 2.5D</b></a> &nbsp;·&nbsp;
<a href="https://one-neuron-2-5d.surge.sh"><b>Mirror</b></a> &nbsp;·&nbsp;
<a href="https://one-neuron-3d.surge.sh"><b>3D build</b></a> &nbsp;·&nbsp;
<a href="RESEARCH.md"><b>Research</b></a> &nbsp;·&nbsp;
<a href="PERF.md"><b>Performance</b></a> &nbsp;·&nbsp;
<a href="DESIGN.md"><b>Design pass</b></a> &nbsp;·&nbsp;
<a href="https://github.com/Avdh512/one-neuron"><b>Source</b></a>

<br><br>

![License](https://img.shields.io/badge/license-MIT-2ea44f?style=for-the-badge)
![Godot](https://img.shields.io/badge/Godot-4.7.2-478cbf?style=for-the-badge&logo=godotengine&logoColor=white)
![Tests](https://img.shields.io/badge/tests-52%2F52-39d0d8?style=for-the-badge)
![Deterministic](https://img.shields.io/badge/sim-deterministic-8a9a52?style=for-the-badge)
![Palette](https://img.shields.io/badge/palette-16%20colours-d9d4c7?style=for-the-badge)
![Stars](https://img.shields.io/github/stars/Avdh512/one-neuron?style=for-the-badge&color=39d0d8)

</div>

---

<div align="center">

> **“Faith is the output of a sigmoid you cannot see.”**

</div>

---

## ✨ Features

- 🧠 **One real neuron per villager** — eight inputs, eight weights, a bias, `y = σ(z)`. Faith is the output, not a number someone wrote
- 🔁 **Learning by witnessing** — true omens raise faith, failed omens lower it, great miracles teach twice as hard, silence teaches nothing and an absent god is slowly disbelieved
- 🔍 **Read the mind** — a *why?* view sorts `w[i]·x[i]` by influence, a learning flash shows every before/after, a dawn faith graph and an eight-event story belong to each villager, and two minds can be compared side by side
- 🎭 **Six acts, thirty presence** — omen, dream, small miracle, great miracle, punish and the best move, silence
- 🏠 **A village that lives** — named folk claim and build their own homes, smoke rises from finished chimneys, children are watchful for two days and then inherit weights, names and a title
- 🎭 **Rumours, promises and a doubter** — a false omen spreads distrust, an omen can demand a miracle before a timer, and a charismatic traveller arrives on day 8 with negative weights
- 🍂 **Four seasons** — spring regrowth, summer hunger, the autumn harvest and a colder, hungrier winter with more wolves, plus seasonal foliage, snow and ambient life
- 🏘 **A built village** — six homes are pre-claimed on spaced plots around the plaza; villagers gather wood, build them through three stages, and mine stone for the communal shelter
- 🪨 **Stone** — rocks are a real resource; the mine action fills the stone store and the final shelter stage consumes it
- 🗿 **A central obelisk** — a 60 × 40 valley with a two-axis camera and a humming stone north of the plaza that periodically wakes the bushes around it
- 🏠 **Homes that render** — the house sprites are in the atlas again, with construction and finished states
- 🐺 **Real pressure** — wolves at night, rain, fever, starvation, cold; faith makes them obedient and useless, survival makes them capable and skeptical
- 🌗 **A 2.5D valley** — y-sorted props with height and baked shadows, a light rim on every villager, rain, two-phase water, winter snow, warm home windows, a dithered night, one shader light pass, and a dawn-to-dusk tint
- 💾 **Runs that come back** — save and resume replays the seed plus the exact command list, and the save test asserts the same state hash
- ⏩ **Play at your pace** — 1×, 2× and 4× speed, observer mode, and the seed on every result
- 🔬 **Instrumented** — the 15-minute play study, telemetry and every figure are in [`RESEARCH.md`](RESEARCH.md)
- 🎯 **Deterministic** — same seed + same commands = the same state hash, tested; the simulation is plain `RefCounted` with no Node dependency
- 🖼 **16 colours, no gradients** — every pixel is one of sixteen hex values, and the generator asserts the divine cyan never leaks
- ⚡ **No addons, no backend** — Godot 4.7.2 standard build, Compatibility renderer, web-first

## 🎮 Controls

| Input | Action |
|:---:|---|
| <kbd>1</kbd>–<kbd>6</kbd> / click | Pick an act |
| <kbd>click</kbd> / <kbd>tap</kbd> a villager | Target it (tap twice on touch to confirm) |
| <kbd>Tab</kbd> | Cycle the selected villager |
| <kbd>W</kbd> / tap the portrait | Why? — sort the inputs by influence |
| <kbd>C</kbd> / tap <kbd>WHY</kbd> then <kbd>CMP</kbd> | Compare two villagers' weights |
| <kbd>Space</kbd> | Pause (speed, observer, save) |
| <kbd>−</kbd> / <kbd>=</kbd> | Speed 1× / 2× / 4× |
| <kbd>O</kbd> | Observer mode (actions off) |
| <kbd>Esc</kbd> / right-click | Cancel targeting, or pause |
| <kbd>P</kbd> | Performance HUD |
| <kbd>M</kbd> / <kbd>F</kbd> | Mute / reduce flashing |
| Pause → <kbd>RENAME FOLK</kbd> | Rename anyone |
| Pause → <kbd>SAVE RUN</kbd> | Resume from the title screen |

Everything works with mouse, keyboard or touch; nothing is hover-only, and no state is carried by colour alone.

## ⚡ The six acts

| Key | Act | Cost | What it does |
|:---:|:---|:---:|:---|
| <kbd>1</kbd> | Omen | 4 | A glyph and a fixed phrase; resolves in 15 s, 1 in 5 lies |
| <kbd>2</kbd> | Dream | 3 | Applies overnight; the target wakes with charisma 1.0 |
| <kbd>3</kbd> | Small miracle | 5 | Relights the fire, stops the rain, or fills the nets |
| <kbd>4</kbd> | Great miracle | 12 | Kills a wolf, breaks a fever, or fills the altar |
| <kbd>5</kbd> | Punish | 8 | Blights the store, wounds someone, or dries the well |
| <kbd>6</kbd> | Silence | 0 | Nothing. Often the best move — but an absent god is slowly disbelieved. |

An omen sometimes carries a **promise**: cast the named small or great miracle before the timer fades. A kept promise teaches the valley harder; a broken one teaches it the other way.

## 💾 Saving

Pause → <kbd>SAVE RUN</kbd> stores the seed and the exact command list in
`user://save.json`. The game also autosaves at every dawn. The title screen then
offers <kbd>CONTINUE</kbd>, which replays those commands to the saved tick in
small chunks behind a loading bar, so a long run never freezes the window.
Saves carry a rules-and-map fingerprint: after a balance or map change, an old
save is refused instead of replaying into a different valley. The test suite
asserts that a restored run has the same `state_hash()`.

## 🧠 The neuron, exactly

```
z    = b + Σ w[i]·x[i]          i = 0..7
y    = 1 / (1 + exp(-z))         # faith
err  = target - y
w[i] += LR · err · x[i]          # LR = 0.06, clamp ±3
b    += LR · err
```

| i | Feature | Value |
|:---:|:---|:---|
| 0 | fear | fear / 100 |
| 1 | hunger | (100 − satiety) / 100 |
| 2 | recent miracle | 1 for 20 s after witnessing one |
| 3 | omen fulfilled | 1 true · 0 false · 0.5 pending or none |
| 4 | peer faith | mean faith of others within 12 tiles |
| 5 | trust | trust in the highest-faith other |
| 6 | loneliness | 1 − neighbours within 15 tiles / 3, clamped |
| 7 | charisma | charisma of the last villager who spoke about you |

At most one update per villager every 2 s; the strongest pending event wins. Miracles and deaths snapshot the eight inputs at the moment they are witnessed. An omen snapshots at **resolution**, because the label itself is `x[3]`: a failed omen is learned with `omen = 0`, a true one with `omen = 1`, and the learner's trust is already updated.

The starving convert who prays instead of eating, the faith cascade, the lasting skeptic and the accidental prophet are not scripted. They fall out of those eight numbers.

## 🔍 Reading a mind

| Where | What you see |
|:---|:---|
| The eight rows | feature bar `x[i]`, weight bar `w[i]`, and the signed weight |
| Tap the portrait / <kbd>W</kbd> | **WHY** sorts `w[i]·x[i]` by influence, and shows the bias and `z` |
| <kbd>C</kbd> or footer <kbd>CMP</kbd> | two villagers' weights in the same row, bone vs fire |
| A learning flash | old faith → new faith, and every changed weight lights up |
| Tap <kbd>LOG</kbd> | the selected villager's dawn faith graph and last eight events |

<img src="docs/screenshot_why.png" width="620" alt="Why view: the eight contributions sorted by influence">

Nothing here changes the simulation. The panel reads the same state the neuron uses.

## 🔬 Research

A 15-minute instrumented play session, its telemetry, the bug list, and a 40-seed re-test of the 1.1 rules are written up in **[RESEARCH.md](RESEARCH.md)** — with figures generated from the raw `run.json`.

Headline: in the 1.1 40-seed re-test, doing nothing wins **2.5 %**, spamming every affordable act wins **42.5 %**, and the mixed strategy wins **62.5 %** — the first build where silence is a losing strategy and an active god has to keep working for it.

## 🚀 Quick start

Requires **Godot 4.7.2 stable** (standard build, not .NET).

```bash
git clone https://github.com/Avdh512/one-neuron.git
cd one-neuron
godot --headless --editor --quit     # first import
godot --path .                        # play
```

Tests and the balance bot:

```bash
godot --headless -s tests/run_tests.gd   # 52 checks
godot --headless -s tests/bot.gd         # 50 seeds x 3 strategies
python tools/balance.py --seeds 200      # the same bot, split across processes
godot --path . -s tools/playtest.gd      # 15 min session with telemetry
```

## 🌍 Deploy

Live at **[avdh512.github.io/one-neuron](https://avdh512.github.io/one-neuron/)**.
Every push to `main` runs the tests, exports the web build, injects the loading
screen and deploys to Pages (`.github/workflows/deploy.yml`).

```bash
godot --headless --export-release "Web" build/web/index.html
python tools/check_pack.py build/web/index.pck
godot --headless --main-pack build/web/index.pck -s "$PWD/tools/check_export.gd"
python tools/polish_web.py build/web/index.html
```

The two checks are also CI steps: the deploy fails if `data/map.txt` is missing
from the pack or if the packed map has no trees.

## 🗺 How a run works

```mermaid
flowchart LR
  A[🌅 dawn] --> B[🧠 each villager scores 14 actions]
  B --> C[🚶 walks the best one]
  C --> D{act succeeds?}
  D -- seen --> E[✏️ neuron learns<br/>target 1 or 0]
  D -- not seen --> F[🤷 no update]
  E --> G[🌙 night · wolves]
  F --> G
  G --> H[🏠 homes shelter the faithful]
  H --> I[👶 births at dawn]
  I --> A
  style A fill:#2f4a32,stroke:#8a9a52,color:#d9d4c7
  style E fill:#24405c,stroke:#39d0d8,color:#d9d4c7
  style G fill:#2a2438,stroke:#4a4458,color:#d9d4c7
```

## 📊 Balance at a glance

| Strategy (40 seeds) | Wins | Mean faith |
|:---|:---:|:---:|
| always silent | 1/40 (2.5 %) | 0.24 |
| spam every affordable act | 17/40 (42.5 %) | 0.56 |
| mixed | **25/40 (62.5 %)** | 0.71 |

## 🧾 Assumptions and deviations

The README of the build log lives in [`RESEARCH.md#7-bugs-and-deviations`](RESEARCH.md). The short version:

- health regenerates slowly when fed and warm; the spec had no healing
- eating gets an urgency nudge below satiety 22, otherwise `gather` always outscores `eat`
- gathering stops when the shared store is full
- named villagers, personal homes and births were added at the owner's request, over the original "no named characters" rule
- `bias_offset` ships at −1.0 and a wolf bite is 18, both tuned with the bot
- omen cost 4, one lie in five, no overlapping omens; doubt drift and believer-only births are the 1.1 rebalance
- promises, rumours, the day-8 doubter and four seasons are roadmap additions

## 🧭 Two builds, one valley

This repository carries two takes on the same premise:

| Branch | Look | Play it |
|:---|:---|:---|
| **main / 2.5d** | hand-drawn pixel art, y-sorted upright props, shader night | [Pages](https://avdh512.github.io/one-neuron/) · [Surge mirror](https://one-neuron-2-5d.surge.sh) |
| **3d** | true 3D valley with modelled trees, characters and houses | [Surge](https://one-neuron-3d.surge.sh) · [branch](https://github.com/Avdh512/one-neuron/tree/3d) |

The 2.5D build on GitHub Pages is the canonical one and always has the newest
export; the Surge mirrors are copies and may lag a deploy behind.

## 🌱 Standing on the shoulders of a valley

<div align="center">

**Engine** — [Godot 4.7.2](https://godotengine.org) · **Font** — [Silkscreen](https://fonts.google.com/specimen/Silkscreen) by Jason Kottke (OFL)
<br>
**Art and audio** — generated by `tools/make_assets.py`, no third-party sprites or samples
<br>
**Made with care by [Avdh512](https://github.com/Avdh512)**

<br>

<a href="https://opencode.ai"><img src="https://img.shields.io/badge/Built_with-OpenCode-111111?style=for-the-badge&logo=terminal&logoColor=white" alt="OpenCode"></a>
<a href="https://deepseek.com"><img src="https://img.shields.io/badge/Model-DeepSeek_V4.1_Flash_1017_(high)-4D6BFE?style=for-the-badge&logo=openai&logoColor=white" alt="DeepSeek V4.1 Flash 1017"></a>

<br><br>

**License** — [MIT](LICENSE) · **Credits** — [CREDITS.md](CREDITS.md) · **Security** — none needed, it is a static page

</div>

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:39d0d8,100:2f4a32&height=90&section=footer" width="100%" alt="footer">

<sub>⭐ If the valley made you feel something, star the repo — belief is contagious.</sub>

</div>
