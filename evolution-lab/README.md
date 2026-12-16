<div align="center">

<h1>🧬 Evolution Lab</h1>

<p><em>Fifty blobs. One neuron each. A hundred metres of sky.</em><br>
A browser-based 3D artificial-life laboratory where mutation, inheritance, selection,<br>
lifetime learning and physics decide whether anything ever learns to walk, jump, glide or fly.<br>
<strong>Nothing about flight is scripted.</strong></p>

<a href="https://avdh512.github.io/one-neuron/evolution-lab/dist/">
  <img src="https://img.shields.io/badge/%E2%96%B6%20PLAY%20NOW-GitHub%20Pages-2ea44f?style=for-the-badge&logo=github&logoColor=white" height="40" alt="Play now on GitHub Pages">
</a>
<a href="https://evolution-lab.surge.sh">
  <img src="https://img.shields.io/badge/MIRROR-Surge-f97316?style=for-the-badge&logo=lightning&logoColor=white" height="40" alt="Surge mirror">
</a>
<a href="https://github.com/Avdh512/one-neuron/tree/main/evolution-lab">
  <img src="https://img.shields.io/badge/SOURCE-GitHub-181717?style=for-the-badge&logo=github&logoColor=white" height="40" alt="Source on GitHub">
</a>

<br>

<img src="https://readme-typing-svg.demolab.com?font=Space+Grotesk&weight=600&size=19&pause=1100&color=7DD3A8&center=true&vCenter=true&width=580&lines=one+neuron+%C2%B7+fifty+founders;mutate+%C2%B7+learn+%C2%B7+grow+%C2%B7+evolve;watch+the+altitude+champion+replay;100+m+is+not+scripted" alt="Evolution Lab typing animation">

<br>

<img src="docs/world-overview.jpg" width="860" alt="Evolution Lab 3D world with Selection Watch, live organisms and the altitude ladder">

<br><br>

<a href="https://avdh512.github.io/one-neuron/evolution-lab/dist/"><b>Live</b></a> &nbsp;·&nbsp;
<a href="https://evolution-lab.surge.sh"><b>Mirror</b></a> &nbsp;·&nbsp;
<a href="../trailer/evolution-lab-trailer.mp4"><b>Trailer</b></a> &nbsp;·&nbsp;
<a href="../trailer/evolution-lab-gameplay.gif"><b>GIF</b></a> &nbsp;·&nbsp;
<a href="https://github.com/Avdh512/one-neuron/tree/main/evolution-lab"><b>Source</b></a> &nbsp;·&nbsp;
<a href="docs/altitude-replay.jpg"><b>Champion replay</b></a> &nbsp;·&nbsp;
<a href="LICENSE"><b>License</b></a>

<br><br>

![License](https://img.shields.io/badge/license-MIT-2ea44f?style=for-the-badge)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r180-000000?style=for-the-badge&logo=three.js&logoColor=white)
![Worker](https://img.shields.io/badge/simulation-60%20Hz%20worker-0ea5e9?style=for-the-badge&logo=webassembly&logoColor=white)
![Tests](https://img.shields.io/badge/tests-30%20passing-22c55e?style=for-the-badge&logo=vitest&logoColor=white)
![Founders](https://img.shields.io/badge/founders-50%20%C3%97%20one%20neuron-8b5cf6?style=for-the-badge)
![Frontier](https://img.shields.io/badge/100%20m%20apple-not%20yet%20reached-f59e0b?style=for-the-badge)
![Stars](https://img.shields.io/github/stars/Avdh512/one-neuron?style=for-the-badge&color=2ea44f)
![Last commit](https://img.shields.io/github/last-commit/Avdh512/one-neuron?style=for-the-badge)

</div>

---

<div align="center">

> **"From one neuron to flight — and the receipts to prove what actually happened."**

</div>

---

## ✨ What is inside

- 🧠 **One neuron means one neuron** — 50 spherical, limbless founders each start with a single tanh neuron, 5 connections (3 senses → neuron → 2 motor readouts) and 0 appendages. Legs, wing buds and membranes exist only if a mutation creates them.
- 🌱 **Visible lifetime growth** — every organism hatches at roughly 55% of its adult linear size and grows to its genetic adult form over about 12 well-fed seconds. Growth costs energy; turgor slims starving adults. Body, appendages, wing area, mass, shadows, selection ring and the close-up all scale with growth.
- 🧬 **NEAT-style neuroevolution** — weight/bias/activation mutation, add and delete connections, add neurons by splitting connections, innovation-aligned crossover, compatibility-based speciation, named species and full ancestry.
- 🏕️ **Demes with individual founders** — 10 initial populations by default. Every founder gets an independent genome (brain weights, body proportions, density, colour). Protected reproductive slots for each species, periodic juvenile migration, viability checks and archive rescue if a species would otherwise vanish.
- 🎨 **Only five colours** — **Green, Red, Blue, Black, Pink**. Colour is a discrete heritable gene; children keep a parent's palette colour or mutate to another palette colour.
- 🏷️ **Every organism is `Name Colour`** — deterministic, unique, pronounceable names such as *Yadear Black*, *Glonir Red*, *Rozoen Pink* or *Piroen Green*. Used in world labels, Selection Watch, Inspector, family tree, species cards and exports.
- 🎥 **Click-to-follow camera** — click any name in Selection Watch, the Inspector heading or a species card to select that organism and attach a close overhead chase camera. Drag or scroll to take over; click again to re-attach.
- 👀 **Selection Watch** — the top 3 leaders and bottom 3 strugglers by live achievement fitness, with species code, **metres travelled**, food eaten and score. Distance contributes to live fitness, so wandering is observable even before the first apple.
- 🏆 **Saved altitude champion + replay** — whenever an organism sets a new all-time maximum altitude AGL, its genome, effective + inherited weights, stats, growth and capture time are frozen. **Only that champion's trajectory is recorded** (12 Hz, up to 8 s lead-up + 3 s after the record) and can be watched as a 3D ghost replay with trail, ground ring and attached overhead camera, or downloaded alone as JSON.
- ⚙️ **Deterministic 60 Hz physics in a Web Worker** — custom impulse rigid-body solver, terrain and collider contacts, jump impulse, drag, wind, passive wing lift, active flapping thrust, energy accounting and a strict definition of controlled flight.
- 🍎 **Environmental altitude ladder** — apples rise through 0.2, 0.5, 1, 2, 5, 10, 20, 50 and 100 m, each tier placed beside a parent apple one tier below. Unlock is earned by sustained feeding, never by generation number.
- 🧪 **Three experiment modes** — Natural Evolution, Experimental Laboratory and Flight Challenge, with full environment and evolution controls.
- ⏩ **Speed up to 500×** — the `▶▶` button cycles 0.5×, 1×, 2×, 5×, 10×, 25×, 50×, 100×, 200× and 500×; measured throughput is shown in the HUD.
- 📊 **Analytics + exports** — live summary, six interactive charts, CSV, genomes JSON, best archived organism JSON, altitude champion JSON, replay-only JSON, full save JSON import/export.
- 📱 **Responsive, local-first** — three-column desktop layout, slide-in drawers below 1200 px, mobile layout, IndexedDB autosave and manual saves. No backend, no LLM, no external AI service at runtime.

---

## 📸 Screenshots

<div align="center">

| 3D World — Selection Watch | Altitude champion replay |
|:---:|:---:|
| <img src="docs/world-overview.jpg" width="420" alt="3D world with Selection Watch"> | <img src="docs/altitude-replay.jpg" width="420" alt="3D altitude replay of the saved champion"> |
| **Organism Inspector — grows with the organism** | **Mobile layout** |
| <img src="docs/inspector.jpg" width="420" alt="Organism inspector with name, lineage and growth"> | <img src="docs/mobile.jpg" width="190" alt="Mobile layout"> |

</div>

> Screenshots come from the current build. The simulation is alive, so colours, names, scores and champion records naturally differ from run to run.

---

## 🚀 Quick start

Requirements: **Node.js 20.19+** (or 22.12+) and a WebGL2-capable browser.

```bash
git clone https://github.com/Avdh512/one-neuron.git
cd one-neuron/evolution-lab
npm install
npm run dev        # open the printed http://127.0.0.1:5173 address
```

Production build, preview and tests:

```bash
npm run build      # tsc --noEmit && vite build → dist/
npm run preview
npm test           # 30 Vitest tests across 7 suites
```

Open a fixed experiment directly with query parameters:

```text
/?seed=42
/?seed=42&mode=flight&target=100
/?seed=1234&mode=laboratory
```

`seed` is decimal or 8-digit hex. The seed, settings, genomes, RNG state and history are saved with an experiment, so runs are reproducible. Different seeds and different code versions take different evolutionary paths — **no seed guarantees flight**.

---

## 🎮 Controls

| Action | How |
|:---|:---|
| Play / pause | Play button or <kbd>Space</kbd> |
| Step +0.2 s | Step button or <kbd>S</kbd> |
| Reset same seed + settings | Circular-arrow button in the timeline |
| Speed | `▶▶` cycles 0.5× → 1× → 2× → 5× → 10× → 25× → 50× → 100× → 200× → 500× (wraps to 0.5×), or pick from the speed selector |
| Follow camera | Click any name in Selection Watch, the Inspector heading, a species card, or the Follow button. Drag/wheel takes over; click again to re-attach |
| Altitude replay | Controls → World → Saved altitude champion → **Watch replay** (play/pause, restart, scrub, Close/<kbd>Esc</kbd> to return). **Save replay** downloads only that trajectory as JSON |
| Inspect organism | Click it in the world, a Selection Watch row, a lineage card or a species card |
| Inspect / edit apple | Click its world label/model or a row in Food sources |
| Add apple | Food tab → height → **Place apple** → click terrain inside the 29 m arena |
| Move apple | Select apple → **Relocate on terrain** or **Relocate selected** → click terrain |
| Add obstacle | World tab → Boulder / Tree (random clear spot) |
| Switch mode | World tab → Natural Evolution / Experimental Laboratory / Flight Challenge (confirms preset + restart) |
| Save / load | Top-bar icons; autosave appears at the top of the load list |
| Switch views | Top tabs or <kbd>1</kbd>–<kbd>4</kbd> |
| Cancel / close | <kbd>Esc</kbd> cancels placement, closes dialogs or exits replay |
| Orbit / free camera | Orbit: drag rotate, right-drag pan, wheel zoom. Free camera: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, <kbd>Q</kbd>/<kbd>E</kbd>, <kbd>Shift</kbd> faster; drag to look |

---

## 🔬 How a run works

```mermaid
flowchart LR
  A["50 spherical founders<br/>one neuron each"] --> B["forage · grow<br/>learn during life"]
  B --> C{"enough energy<br/>and age?"}
  C -- "yes" --> D["reproduce<br/>mutate + crossover"]
  C -- "no" --> E["die<br/>archive genome"]
  D --> F["speciation · demes<br/>selection"]
  F --> B
  B --> G["eat apples<br/>unlock higher tiers"]
  G --> H{"evolve wing area,<br/>flapping & control?"}
  H -- "not yet" --> B
  H -- "yes" --> I["controlled glide<br/>powered flight"]
  style A fill:#e8f5ee,stroke:#2ea44f,color:#10231a
  style D fill:#fff7e0,stroke:#f59e0b,color:#241a12
  style G fill:#e0f2fe,stroke:#0ea5e9,color:#10231a
  style I fill:#efe7ff,stroke:#8b5cf6,color:#1d1233
```

### Experiment modes

| Mode | Preset |
|:---|:---|
| **Natural Evolution** | Adaptive vertical ladder from 0.2 m / 0.5 m; observe without choosing who reproduces. |
| **Experimental Laboratory** | Adaptive progression off; all tiers available manually; full environment and evolution control. |
| **Flight Challenge** | Adaptive ladder with a selected target (20, 50 or 100 m; default 100 m). |

Switching mode applies the environmental preset and restarts generation 1 with the same seed. No mode encodes an evolutionary outcome.

### The altitude ladder

| Tier | 0.2 m | 0.5 m | 1 m | 2 m | 5 m | 10 m | 20 m | 50 m | 100 m |
|:---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Role** | first step | frontier start | next rung | next rung | next rung | next rung | next rung | next rung | target apple |

In adaptive mode the next tier unlocks only after the frontier tier has been consistently eaten by at least *N* organisms for *K* consecutive generations — never because a generation counter was reached. Each higher apple is placed near a parent apple one tier below, so the challenge grows directly out of existing feeding sites without guiding any organism.

### What has actually been observed

- Aerodynamic regimes, flight qualification and energy accounting are covered by automated tests; **no flyer is ever granted by rule**.
- In 48-generation headless runs on an **earlier build before lifetime growth and fully individual founder genomes**, seed 1 evolved first sustained controlled flight (generation 26), first qualifying powered flight (32) and first qualifying glide (40); seed 42 unlocked 1 m and ate apples at 1 m (generations 38 and 43). Because those later changes alter early development and population trajectories, those generation numbers are **not claimed for the current build**.
- The 100 m apple has **not been reached** in our short automated runs on any build. Whether it is reachable depends on the population unlocking every tier through sustained feeding and a lineage evolving enough wing area, flapping power, pitch control and energy efficiency to climb there. The interface shows **zero flyers** if none qualify.

---

## 🧠 Under the hood

### One neuron, to begin with

Every founder genome has:

- **1 hidden neuron** (tanh, random bias).
- **5 connections**: three senses (food proximity, food bearing sine, energy) → that neuron, and neuron → two motor readouts (forward, turn).
- **Spherical, limbless juvenile body**: body length, width, height, density and palette colour vary independently in every founder (roughly 16–26 cm adult length, 0.80–1.14 width ratio, 0.72–0.96 height/width, 68–114 kg/m³). Founders are recognisably the same primitive blob plan — no two have the same controller or proportions.
- **0 appendages**. Legs, limb buds and wing-like membranes exist only if a mutation creates them.
- **Lifetime growth**: hatches around 55% of adult linear size; grows toward the adult genetic form over roughly 12 well-fed seconds. Growth costs energy; recent energy adds turgor, so a starving adult visibly slims. Body scale feeds into phenotype mass, wing area, 3D model, close-up, selection ring and Genome view.

Sensors and actuators are I/O readout devices, not counted as neurons.

### Body plan (heritable)

Body length, width, height, density, palette colour and up to five appendage pairs. Each appendage gene encodes span, chord, rest angle, body position, flexibility, flap amplitude, flap frequency, base wing pitch and muscle strength. Mass, wing area, aspect ratio, leg contribution, ground power, jump impulse and centre of mass are derived from those genes. Appendages are never granted by a timer or generation counter.

### NEAT-style neuroevolution

- Weight mutation (perturb or reset), bias mutation, activation mutation (`tanh`, `sigmoid`, `relu`, `sin`, `gauss`, `linear`).
- Add / delete connection, add neuron by splitting a connection; historical innovation numbers keyed by from→to, shared across lineages for crossover alignment.
- Crossover between compatible parents; asexual cloning is also possible.
- Compatibility distance combines excess/disjoint genes, matching weight differences, neuron biases/activations, actuator biases and body-plan differences.
- Speciation with named species (`SP-01 Terra saltans` …), ancestry, age, population/fitness history and extinction tracking.
- **Demes:** 10 initial populations by default. Each deme keeps its own founding species identity, while every individual founder has an independent genome. One protected reproductive slot is kept for each species present in each deme; periodic juvenile migration; energy/age-based viability at generation end; archive reintroduction if no viable reproducer remains (logged honestly as an extinction/rescue event).
- No neuron-count bonus in fitness and no automatic complexity growth. Neurons and connections cost energy every second.

### Lifetime learning vs inherited evolution

- Each organism has its own effective connection-weight vector, initialized from its inherited genome.
- During life, **reward-modulated Hebbian plasticity** updates phenotype weights using decaying eligibility traces and a reward built from progress toward food, food gained, energy cost and collisions.
- The inherited genome stored on the organism is **never modified by learning**.
- Offspring inherit the genome, not the parent's learned weights, by default.
- The Evolution panel has an explicit **“Inherit learned traits”** experiment (off by default) that blends a configurable fraction of a parent's learned weights into its gamete, clearly flagged in the UI as Lamarckian / cultural inheritance.

### Physics & flight — honest and mechanistic

The simulation runs at a **fixed 1/60 s timestep** in a Web Worker. It is a deterministic, impulse-based rigid-body model written specifically for this project.

- Gravity, mass, linear/angular velocity, momentum, ground contact, boundary and obstacle collisions (grid-accelerated colliders), ground friction, jump impulse, muscle force, drag and two-axis wind.
- Wing-like appendages produce **passive lift** from relative airflow using angle of attack, wing area, lift curve with stall, induced + profile drag, aspect ratio and air density — **gliding**.
- Active flapping changes wing pitch, adds a quasi-steady stroke lift/thrust force proportional to swept area, stroke speed, air density and pitch, and drains energy — **powered flight**.
- **Jumping** is a leg/body-generated ground impulse. **Ballistic hops are never counted as flight.**
- Controlled flight requires being airborne > 0.6 s, positive wing support, horizontal speed > 0.8 m/s, altitude > 0.3 m AGL and sink rate > −6 m/s.
- A **qualifying glider** needs a continuous controlled glide of ≥ 1.2 s covering ≥ 1.0 m. A **qualifying powered flyer** needs a continuous controlled powered run of ≥ 1.5 s with ≥ 0.30 m altitude gain and ≥ 0.8 m horizontal distance. Runs are tracked separately; jumping or falling from a height does not qualify.
- Food actually consumed determines the altitude term of fitness. Neuron count never appears in the fitness function.

### Named organisms, Selection Watch, champion & replay

- **Only five colours:** Green, Red, Blue, Black and Pink. Colour is a discrete heritable gene snapped to the palette; the 3D body, wing/belly tints, species swatches and UI all use those five families.
- **Every organism receives a unique individual name followed by its colour**, e.g. *Yadear Blue*, *Rozoen Pink*, *Duvas Green*. Names are deterministic, unique, stored with genome lineage and archive, and used everywhere a name appears.
- **Selection Watch** shows the top 3 leaders and bottom 3 strugglers by live achievement fitness, with species code, metres travelled, food eaten and score. Distance travelled is part of live fitness (`min(distance/35, 2.2)`, capped and offset by an unproductive-wandering penalty if no food is eaten). Click a row to select that organism **and attach the follow camera**.
- **Saved altitude champion:** when an organism sets a new all-time maximum altitude AGL, the engine freezes a full record of that exact individual at that instant: genome, effective phenotype weights (inherited + lifetime learning), inherited weights, full achievement stats, growth, species, activity and capture time.
- **Only the champion's replay is saved:** the engine keeps a runtime-only rolling motion buffer per organism and records **only the record-holder's trajectory** at 12 samples/s — up to 8 s before the record and 3 s after it, with position, orientation, growth, energy, altitude, flapping pose and activity. Other organisms' buffers are never serialized or exported.
- **Watch replay:** Controls → World → Saved altitude champion → **Watch replay**. Live simulation pauses, a ghost is rebuilt from the frozen genome at the captured growth, its flight trail and ground ring appear, and an overhead camera attaches. The replay HUD offers play/pause, restart, scrubbing, relative time (`−2.0 s`, `record`, `+1.2 s`) and live altitude, behaviour, energy and growth readouts. **Close** or <kbd>Esc</kbd> restores the previous camera and run state; pressing Play/<kbd>Space</kbd> exits and resumes the live simulation.
- **Export alone:** **Save replay** downloads only the replay JSON (`kind: "altitude-replay"`, info + frames); **Altitude champion** downloads the frozen genome, both weight sets, stats and replay. The champion record and replay survive death, generation turnover and save/load.
- The Inspector shows the name prominently (clickable to follow), with ID, origin, family tree, live growth and relatives' names. Species cards show the current top member's name.

### Environment editor & analytics

- Add, remove, relocate and resize apples; set energy and regen interval; raise/lower via the apple inspector or place new apples at any height.
- Add boulders/trees (real colliders), remove individual obstacles, clear added ones.
- Gravity, air density, two-axis wind, time-of-day lighting.
- Population size (10–200), number of demes (1–20), generation length, lifespan, reproduction threshold, minimum reproductive age, starting energy.
- Mutation rates, speciation threshold, crossover rate, learning toggle/rate, learned-trait inheritance toggle/blend.
- Live summary: generation, living, species, best altitude, sustained flight, powered flyers, food height, food reaches, neural complexity, mutation success, genetic diversity, fitness.
- Six interactive charts: neural complexity over generations, altitude over generations, population over time, fitness over generations, species diversity, flight-performance distribution. Hover for crosshair tooltips; histogram bars have native tooltips.
- Exports: per-generation CSV (40 columns), genomes JSON, best archived organism JSON, altitude champion JSON, replay-only JSON, experiment save JSON export/import, IndexedDB save/load and autosave.

### Inspection views

1. **3D World** — procedural terrain, hills, ponds, instanced trees/rocks/bushes/grass, drifting clouds, sky dome, soft sun, blob shadows, subtle bloom (high quality) or direct rendering (low-performance mode); orbit, attached follow and free-fly cameras; alive organisms visibly grow from small juveniles into their genetic adult shapes; metric 1 m grid; labels; physics debug overlay; horizontal altitude gauge; click-to-follow names; placement raycasting.
2. **Neural Net** — interactive SVG graph of the selected phenotype: sensors, neurons, actuators, effective weights (green excitatory / coral inhibitory), animated dashed signal flow scaled by |weight × source activation|, node activation fills, pan/zoom/fit, click any node or connection to inspect values (inherited vs effective weight, lifetime Δw, bias, activation function, signal).
3. **Genome** — side-profile body schematic generated from morphology genes, derived phenotype readouts, appendage gene cards, motor bias bars, genealogy chips, connection weight table (inherited vs lifetime change).
4. **Statistics** — analytics dashboard described above.
5. **Close-up inspector** — right-panel secondary WebGL view of the selected organism with its own lighting, drag-to-orbit and scroll zoom; energy, collapsible Overview / Flight & brain / Lineage sections; motor readout bars; parents/offspring.

The simulation worker keeps running regardless of which view is open; analytics views simply poll snapshots.

---

## 📱 Interface & responsive layout

- Dark laboratory visual language: deep green-black backgrounds, muted green accents, restrained cyan, fine borders, glass overlays, tabular mono numerals, **Inter + JetBrains Mono**.
- **Desktop wide (≥1680 px, including 1920×1080):** three-column layout with widened 340 px controls, fluid world, 368 px inspector, larger world overlays.
- **Laptop (~1366–1420 px):** three columns tighten to 288/304 px; labels stay out of each other's way.
- **Below 1200 px:** both sidebars become smooth slide-in drawers toggled from the top bar (`Controls`, `Inspector`) with a blurred backdrop, giving the 3D world full width.
- **Mobile (≤760 px and ≤540 px):** drawers go nearly full-width, top bar collapses to brand + icon actions, view tabs become icon-only, the main HUD card spans the width, Selection Watch relocates beneath it, the altimeter is hidden, camera controls shrink to icons, and the timeline becomes a compact controls bar plus four key stats. Modals become bottom sheets. Uses fluid grid/flex sizing and `100dvh`.
- All primary actions have text/aria labels or tooltips; keyboard shortcuts listed in the controls table above.

---

## 🏗️ Technical architecture

```text
evolution-lab/
├─ index.html
├─ package.json / package-lock.json / tsconfig.json / vite.config.ts
├─ .github/workflows/pages.yml      tests → build → deploy dist/ to GitHub Pages
├─ src/
│  ├─ main.ts / styles.css
│  ├─ core/
│  │  ├─ SimulationEngine.ts        deterministic 60 Hz world, growth, energy, reproduction, species, archive, champion replay
│  │  ├─ SimulationClock.ts         fixed-step accumulator; pause & speed
│  │  ├─ config.ts                  SimConfig, defaults, mode presets, sanitisation
│  │  ├─ rng.ts                     serialisable mulberry32
│  │  ├─ terrain.ts                 shared analytic terrain + cached pond shapes
│  │  └─ types.ts                   snapshot / persistence contracts
│  ├─ ai/                           constants, genome, innovation registry, neural network, mutation, crossover
│  ├─ organisms/                    Organism (+ rolling replay buffer), Morphology & growth, Metabolism, OrganismStats, names, five-colour palette
│  ├─ evolution/                    speciation compatibility, fitness evaluator
│  ├─ physics/                      aerodynamics, flight qualification helpers
│  ├─ environment/                  world layout (trees/rocks/ponds/apple slots), food defaults
│  ├─ worker/                       protocol, sim.worker.ts, SimulationClient
│  ├─ rendering/                    SceneManager, WorldRenderer, organismModel, AppleRenderer, InspectorView, colors
│  ├─ ui/                           App, LeftPanel, InspectorPanel, Timeline, NeuralView, GenomeView, StatsView, charts, icons
│  ├─ storage/                      SaveManager (IndexedDB + localStorage/memory fallback)
│  └─ tests/                        30 Vitest tests across 7 suites
└─ docs/                            reference screenshots (world, replay, inspector, mobile)
```

### Simulation / rendering separation

- `SimulationEngine` has no Three.js import. It runs only in the worker and returns immutable snapshots.
- The main thread sends at most one `advance` request at a time. While the worker is busy it keeps accumulating simulated time and dispatches the backlog as the next batch, so render frame rate does not directly throttle evolution; measured throughput is shown in the HUD.
- Snapshots include live organism state, morphology, summary metrics, species, food, tiers, history, samples, events and (only for the selected organism) the genome, effective weights, activations, lineage and fitness breakdown. Whole genomes are not shipped every frame.
- Rendering interpolates actor positions, shares unit geometries/materials, uses `InstancedMesh` for grass/rocks/trunks/foliage, blob shadows for organisms, a single shadow-casting sun for large vegetation and capped pixel ratio.

### Determinism & persistence

- All simulation randomness comes from one serialisable seeded RNG. UI/renderer randomness (clouds, grass, layout) uses separate seeded RNGs from the same base seed and never touches the simulation RNG.
- Engine state (including RNG state, neural network eligibility traces/previous activations, current selection, history, events, archive, hall of fame, apples, tiers, species, counters, altitude champion and its replay) serialises to plain JSON and restores exactly. Continuing a restored run gives bit-identical physical/evolution results (tested). Per-organism rolling replay buffers are intentionally runtime-only; only the champion's frozen replay is persisted.
- Browser saves live in IndexedDB (`evolution-lab` → `experiments`), with an autosave slot updated every 45 s of running real time and a localStorage/memory fallback. Saves can be loaded, duplicated, exported as JSON, imported and deleted.

### Technical choices, honestly explained

- **Rapier** was evaluated for rigid-body physics. The project needs deterministic, worker-safe, serialisable, variable-topology muscle/aerodynamic dynamics for dozens of tiny creatures at 60 Hz. A dedicated fixed-step impulse rigid-body solver plus a quasi-steady blade-element-inspired wing model was chosen so that (a) every force is testable in isolation, (b) save state reproduces trajectories exactly and (c) workers need no WASM lifecycle. This is a simplified physical model — single rigid body, joint ranges and muscle forces represented through leg contribution, jump impulse and animated/aerodynamic appendages rather than a full articulated multibody tree. It is not intended for engineering-grade aerodynamics.
- **SVG charts and neural graph** are hand-built with no charting library, keeping bundle size and dependencies small.
- **Three.js r180**, **Vite 8** (Rolldown/Oxc), **TypeScript 5.9**, **Vitest 5**. No LLM, external AI API or network service is used by organisms or the UI at runtime.

---

## ✅ Tests (30 passing)

| Suite | Covers |
|:---|:---|
| `neural.test.ts` | one-neuron computation, multi-hop & direct propagation, phenotype learning separate from inherited weights, weight mutation, add-neuron split, add-connection |
| `genome.test.ts` | one-neuron/limbless spherical founders, heritable mutation without altering parents, innovation-aligned crossover validity, compatibility distance |
| `evolution.test.ts` | complete offspring population, parent links, dead organisms excluded even with high fitness/energy, live summaries & generation records accurate/consistent, achievement fitness without neuron rewards, individually varied one-neuron founders |
| `growth-champion.test.ts` | juvenile-to-adult lifetime growth, growth energy cost & starvation condition, five-colour palette & `Name Colour` names, all-time altitude champion frozen with genome/weights/stats, replay trajectory recording, bounded post-record window & JSON round-trip |
| `physics.test.ts` | gravity strength response, jump impulse & cost, airflow/air-density/wind lift response, gliding vs powered flapping regimes, sustained controlled flight thresholds vs ballistic hops |
| `energy.test.ts` | metabolic cost composition, apple consumption energy/records/regrowth, pause stops progression, speed accumulator |
| `persistence.test.ts` | identical seeds → identical state; JSON save/load → exact future trajectory; invalid state rejection; CSV/genome/best exports |

Mapping to the requested validation list: (1) `neural` 1-neuron output; (2) propagation; (3) weight mutations; (4) add-neuron structural mutation; (5–6, 8) genome inheritance, valid reproduction & dead can't reproduce; (7) energy; (9) gravity; (10) jump impulse; (11) aero vs airflow; (12) glide vs powered; (13) sustained flight criteria; (14) food/energy; (15) stats; (16) save/load; (17) seed determinism; (18) pause stops progression.

---

## 🚢 Deploy

Live at **[avdh512.github.io/one-neuron/evolution-lab/dist](https://avdh512.github.io/one-neuron/evolution-lab/dist/)** (GitHub Pages, inside the One Neuron site) · mirrored at **[evolution-lab.surge.sh](https://evolution-lab.surge.sh)** (Surge).

```bash
# GitHub Pages: the built dist/ site is committed and served by the One Neuron Pages site
npm run build
git add dist && git commit -m "Update Evolution Lab build" && git push

# Surge mirror: publish the same dist/ if GitHub Pages is unavailable
npx surge dist evolution-lab.surge.sh
```

The Vite base is relative (`base: './'`), so the same `dist/` works from a user site, a project subpath or a Surge domain.

---

## ⚠️ Known limitations / notes

- **Known hard frontier:** the 100 m apple has not been reached in our short automated runs. It is reachable in the interface (all tiers can be unlocked, and Flight Challenge focuses on 20/50/100 m), but whether a lineage evolves the morphology, energy budget and control to climb there is left to the simulation over longer runs. The app never pretends otherwise.
- The simulation is a model, not a statement about real biology. **“Mutation success”** means the share of a generation whose fitness exceeds the previous generation's mean. **“Flight efficiency”** is a normalised 0–1 index, not a physical efficiency measurement.
- The simulation worker is typically tens of times faster than real time for 50 organisms; measured throughput is displayed in the HUD and may be limited by CPU and browser rendering speed. Rendering quality can be reduced with **Low-performance mode** (recommended on phones and software-rendered browsers).
- Browser autosaves and manual saves are local to the browser profile; export a save JSON if you need to keep or share it elsewhere.
- Node.js `npm install` may run lifecycle scripts in some environments; all runtime dependencies here (Vite 8/Rolldown, Three, fonts, Vitest) installed cleanly in development with `--ignore-scripts` and need no post-install step.

---

<div align="center">

**Made with care by [Avdh512](https://github.com/Avdh512)**

<br>

<a href="https://opencode.ai"><img src="https://img.shields.io/badge/Built_with-OpenCode-111111?style=for-the-badge&logo=terminal&logoColor=white" alt="OpenCode"></a>
<a href="https://deepseek.com"><img src="https://img.shields.io/badge/Model-DeepSeek_V4.1_Flash_1214-4D6BFE?style=for-the-badge" alt="DeepSeek V4.1 Flash"></a>

<br><br>

**Simulation** — TypeScript + Web Worker · **World** — Three.js r180 · **UI** — Vite 8 · **License** — [MIT](LICENSE)

</div>

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:2EA44F,100:0EA5E9&height=90&section=footer" width="100%" alt="footer">

<sub>If this made you curious, star the repo — the frontier grows faster that way. 🍎</sub>

</div>
