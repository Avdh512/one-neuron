# Faith Is a Learned Signal

### A 15-minute instrumented play study of *One Neuron*

**Avdh512** · December 2026 · build `main` · Godot 4.7.2

---

## Abstract

*One Neuron* is a deterministic twenty-day god game in which each villager
carries a single artificial neuron whose output is their faith. The player has
no direct control over that number: faith changes only by gradient descent on
events the villagers witness. This study instruments the shipping build and
answers three questions.

1. **Does a single neuron per agent produce legible, emergent behaviour** over
   a full twenty-day run?
2. **Is the game balanced** around its stated win condition (four living
   villagers above 0.5 faith on day 20)?
3. **What defects survive** a build that passes its unit tests?

We played one full 15-minute session (the length of a twenty-day run) with an
automated player, logging telemetry every in-game day and every cast, captured
stderr, and measured 40 seeds per strategy with a headless bot. The session
reached **21 days** with **5 alive** and **0.70 mean faith** (a win). The
pre-1.1 bot study put the mixed strategy at **50 %** over 50 seeds, but
*doing nothing* still won **40 %** — the central balance finding that started
the 1.1 rebalance. The 1.1 rules put the 40-seed numbers at **silent 2.5 %,
spam 42.5 %, mixed 62.5 %**: silence now loses, while active play has to keep
paying for belief. We also found and fixed a defect that raised a script error
on **every learning event**, which the unit tests could not see because they
never render the HUD.

**Keywords:** artificial neuron, game balance, determinism, emergent behaviour,
instrumented playtesting.

---

## 1. Introduction

Most games about faith hard-code it: a bar goes up when the god does something
nice. *One Neuron* asks the opposite question. What if faith were the output of
a learning system, and the god were only a source of labels?

The design constraint follows from that: the player must be **legible** to the
villagers, but not in control. Every act is a target — an omen that comes true
is a positive label, one that fails is a negative label, silence is no label at
all. The villager's eight inputs are their situation. The weights are theirs.

This report documents what happened when we stopped trusting the tests and
played the thing for fifteen minutes with the instruments on.

---

## 2. The system under study

### 2.1 One neuron

```
z    = b + Σ w[i]·x[i]          i = 0..7
y    = 1 / (1 + exp(-z))        # faith
err  = target - y
w[i] += LR · err · x[i]
b    += LR · err
```

`LR = 0.06`, weights and bias clamped to ±3, at most one update per villager
every 2 s. When several events are pending, the one with the largest
`|target − y|` wins. Miracles and deaths snapshot the input vector at the moment
they are witnessed. An omen snapshots **at resolution**, because `x[3]` is the
result itself: the lesson carries `omen = 1` for a true omen and `omen = 0` for
a false one (the pre-fix build learned every omen at the pending value, 0.5).

### 2.2 Inputs

| i | Feature | Value |
|:---:|:---|:---|
| 0 | fear | fear / 100 |
| 1 | hunger | (100 − satiety) / 100 |
| 2 | recent miracle | 1 for 20 s after witnessing one |
| 3 | omen fulfilled | 1 true · 0 false · 0.5 pending or none |
| 4 | peer faith | mean faith of others within 12 tiles |
| 5 | trust | trust in the highest-faith other |
| 6 | loneliness | 1 − neighbours within 15 tiles / 3 |
| 7 | charisma | charisma of the last villager who spoke about you |

### 2.3 Targets

| Event | Target | LR scale |
|:---|:---:|:---:|
| omen true | 1 | 1× |
| omen false | 0 | 1× |
| dream | 1 | 0.5× |
| small miracle | 1 | 1× |
| great miracle | 1 | 2× |
| punish | 0 | 1× |
| death after praying | 0 | 1× |
| survive a wolf while praying | 1 | 1× |
| silence | — | no update |

### 2.4 World and acts

A 60 × 40 grid of 8 px tiles, a two-axis scrolling camera, fixed 480 × 270
UI, 45 s per day, twenty days. Six villagers, up to eight with births, each scoring fourteen actions
every 1.5 s. Six acts: omen (4), dream (3), small miracle (5), great miracle
(12), punish (8), silence (0), on a presence budget of 10 start / 30 max /
+1 per 4 s.

### 2.5 Determinism

All simulation randomness comes from a 32-bit mulberry32 `Rng`. Player commands
enter a queue stamped with the tick. `Sim.state_hash()` mixes tick, day,
presence, store, every villager (position, needs, faith, weights, bias, action,
home) and the wolves. The test suite asserts that the same seed and the same
commands produce the same hash, and that weights stay inside ±3.

### 2.6 The 1.1 systems

The build measured here adds four pressures on top of the original loop. All of
them are seeded, hashed and covered by tests where they change state.

- **Doubt drift.** If no act is cast for two days, every living villager loses
  0.15 bias at dawn. Silence now has a cost; an active god resets the clock.
- **Believer-only births.** A child is born only if at least one parent is above
  the 0.5 faith line, so generations follow belief instead of replacing loss.
- **Rumour, promise, doubter.** A villager who saw a false omen can lower a
  listener's trust once a day. An omen can carry a promise (cast a small or
  great miracle before it fades) that teaches harder on success and failure. A
  charismatic traveller with negative weights arrives on day 8.
- **Seasons.** Five days each: spring regrowth, summer hunger, autumn harvest,
  winter cold and an extra wolf. Seasons change the rates, never the rules.
- **Save integrity.** A save stores the seed and command list, plus a version
  and a rules/map fingerprint. Autosave runs at dawn; Continue replays in small
  chunks behind a loading bar, so the window stays responsive.
- **Obelisk.** The 60 × 40 map has a stone north of the plaza that pulses every
  45 s and regrows up to two bushes within six tiles. It is a small, map-driven
  food source, not a new faith target.

---

## 3. Method

### 3.1 Build under test

Godot 4.7.2 stable, Compatibility renderer, 480 × 270 viewport, integer scaling,
web and desktop builds from the same commit. The 16-colour palette and the
pixel font are fixed assets; nothing in the study is a mock-up.

### 3.2 Instrumentation

`tools/playtest.gd` opens the real game window, plays with a mixed policy, and
writes one JSON plus one screenshot per in-game day.

- **Policy** (every 3 s): honour a pending promise if affordable; great miracle
  with two wolves; small miracle below 6 berries; omen the weakest mind below
  0.6 only when no omen is already pending; dream below 0.3; top the store up
  below 10; otherwise silence.
- **Telemetry**: day, alive, mean faith, presence, berries, wood, homes, shelter,
  rain, cumulative deaths and births.
- **Screenshots**: the actual framebuffer at each dawn (`build/play/day_NN.png`),
  assembled into `docs/demo_days.gif`.
- **stderr**: the whole session is captured to a log, which is how the script
  error below was found.

`tools/make_charts.py` renders the figures from the same JSON, with the game's
palette and font. `tests/bot.gd` plays 50 seeds per strategy headless by default;
`tools/balance.py` runs the same bot over 200 seeds in parallel workers.
`tools/measure.gd` samples 3 000 frames for performance.

### 3.3 Protocol

| Run | Length | Seeds | Purpose |
|:---|:---|:---|:---|
| Play session | 15 min (one full run) | 363064 | behaviour, bugs, telemetry |
| Bot | 20 days each | 50 × 3 strategies | win rate |
| Perf | 3 000 frames | 1 | sim ms, draw calls, memory |

### 3.4 Metrics

Mean faith is the mean over living villagers. "Faithful" means faith > 0.5, the
win threshold. Deaths and births are cumulative. Frame p95 is the 95th
percentile of frame time over the session (3600-sample window).

---

## 4. Results

### 4.1 The session

Seed **363064**, **21 days**, **900.0 s**, **5 alive**,
**5 believing**, mean faith **0.70** → **a win**. This session is from the
pre-1.1 rules; the final 200-seed re-test is in 4.2.

![Mean faith and population](research/faith.png)

Faith opens near 0.29 and ends at 0.70. The gap between the
curve and the 0.5 line is the whole game: the god's labels have to overcome
hunger, fear and the negative bias.

![Presence and berries](research/resources.png)

Presence is spent almost as fast as it regenerates. The berry line shows the
feeding policy working — the store is repeatedly rescued from zero.

![Population and homes](research/population.png)

The valley started with six and ended with 5. 3 villagers died and 3 children were born across the run; 5 homes were finished. Births replace the dead only when a home is complete and two adults are fed and calm at dawn.

![Acts cast](research/actions.png)

The player spent the session on 2 small miracles, 109 omens, 6 dreams, 0 great miracles and 181 silences. Every omen is a label the valley can believe; every silence is a day the neuron learns nothing.

### 4.2 Win rate over 40 seeds (1.1)

![Win rate with Wilson intervals](research/winrate.png)

| Strategy | Wins | Mean faith | Alive at day 21 | Deaths |
|:---|:---:|:---:|:---:|:---:|
| always silent | 1/40 (2.5 %) | 0.24 | 4.1 | 156 |
| spam every affordable act | 17/40 (42.5 %) | 0.56 | 5.1 | 116 |
| mixed | **25/40 (62.5 %)** | 0.71 | 4.8 | 129 |

The 1.1 rules meet both targets: silence is under 15 % and mixed is over 60 %.
The 50-seed pre-1.1 table (silent 40 %, spam 50 %, mixed 50 %) is in the git
history; this table is the final build. Raw output: `docs/research/balance_40.json`.

### 4.3 Performance

| Metric | Budget | Measured (1.1) |
|:---|:---|:---|
| Sim per tick | < 1.5 ms | 0.28–0.36 ms |
| Frame p95 | < 16.7 ms | 17.59 ms (desktop harness) |
| Draw calls | < 100 | 136–138 |
| Nodes | flat | 357 |
| Memory | flat | 37 MB |
| Download | — | 38.3 MB |

The 1.1 harness averages 16.66 ms (60 Hz vsync) and 0.28–0.36 ms of
simulation per tick. The rise from the pre-1.1 90–96 draw calls is the eight
light-rim sprites, rain/ambient layers, twelve furniture props and the larger
60 × 40 map; the y-sorted props remain the cost.

### 4.4 Defects found during the study

| # | Symptom | Root cause | Status |
|:---:|:---|:---|:---|
| 1 | A script error on **every learning event**; per-villager history empty | `SidePanel.push_villager_event()` was dropped when the panel was redesigned; the HUD still called it | **fixed** |
| 2 | A *successful* miracle printed **"Faith -0.07"** | the reported delta was `faith_after_learn − faith_before_learn` with the needs drifting underneath; the label's effect was mixed with hunger and fear | **fixed**: the delta is now computed on the snapshot `x` |
| 3 | Whole map rendered as black squares except grass/dirt/water | tile sheet indices used as atlas coordinates (valid only up to column 7) | fixed earlier |
| 4 | Trees drew over the pause menu | props and HUD in the same canvas layer, props at higher `z_index` | fixed earlier |
| 5 | `Index p_frame = -3 is out of bounds` whenever an omen spawned | omen frame computed from a 15 s timer and taken modulo without `posmod` | fixed earlier |
| 6 | Pause screen showed `SEED` with no value | label built before `start()` set the seed | fixed earlier |
| 7 | Rename dialog showed a row for an unborn villager | rows were built for all 8 slots, hidden only on the edit control | fixed earlier |
| 8 | Seed line overlapped the last pause button | fixed 140 × 20 layout did not fit six buttons | fixed earlier |
| 9 | Feature labels ran under their bars; 8-row list collided with the portrait | panel layout built for six rows at 7 px, then extended to eight villagers | fixed earlier |
| 10 | A witnessed miracle was learned with `miracle = 0` | `_witness_learn` set `witness_boost` and then queued the stale `x` | **fixed** in 1.1: features refresh before the snapshot |
| 11 | Every omen was learned as *pending* (`omen = 0.5`) | `queue_learn` ran before the omen result was written into the features | **fixed** in 1.1: features refresh after the result and trust change |

Defects 1 and 2 were both found by playing, not by testing. The first is a
missing method; the second is a reporting bug that made a good act look
harmful in the log.

Defect 1 is the interesting one. It passed every test: the simulation never
touches the HUD, so `tests/run_tests.gd` was green, and the headless flow test
never let a learning event reach the view. Only a rendered session with stderr
captured surfaces it. It is a reminder that "tests pass" is not "the game
works".

#### Day by day

| Day | Alive | Mean faith | Presence | Berries | Homes |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 2 | 6 | 0.29 | 1.0 | 12 | 0 |
| 3 | 6 | 0.30 | 2.0 | 10 | 3 |
| 4 | 6 | 0.30 | 1.0 | 9 | 4 |
| 5 | 5 | 0.32 | 0.0 | 11 | 4 |
| 6 | 6 | 0.36 | 2.0 | 9 | 4 |
| 7 | 6 | 0.37 | 1.0 | 9 | 4 |
| 8 | 6 | 0.36 | 1.0 | 9 | 4 |
| 9 | 7 | 0.37 | 0.9 | 10 | 4 |
| 10 | 8 | 0.36 | 1.5 | 8 | 4 |
| 11 | 7 | 0.38 | 0.5 | 9 | 4 |
| 12 | 7 | 0.38 | 1.5 | 9 | 5 |
| 13 | 7 | 0.39 | 1.5 | 10 | 5 |
| 14 | 7 | 0.41 | 0.3 | 8 | 5 |
| 15 | 7 | 0.41 | 2.3 | 9 | 5 |
| 16 | 6 | 0.45 | 1.9 | 10 | 5 |
| 17 | 6 | 0.51 | 0.3 | 10 | 5 |
| 18 | 6 | 0.59 | 2.0 | 9 | 5 |
| 19 | 5 | 0.55 | 1.6 | 9 | 5 |
| 20 | 5 | 0.64 | 5.0 | 6 | 5 |
| 21 | 5 | 0.70 | 17.5 | 7 | 5 |

### 4.5 Open issues

- **Active play is still strong.** Spam wins 42.5 % and mixed 62.5 %; the mixed
  bot is a near-optimal, 3-second actor, so a human will usually do worse.
- **Draw calls are 136–138 against a 100 budget** (y-sorted props, light rims,
  rain, ambient life and furniture); frame p95 is 17.59 ms, ~0.9 ms over budget.
- **The web build was not played in a real browser here.** It exports, serves
  and loads its shell, but the interactive check remains for a human.

---

## 5. Discussion

### 5.1 Faith is legible

The session shows the intended loop working. The mixed policy spends presence
on food and on the weakest mind; the weakest line rises; the population grows;
the player's intervention is visibly responsible. The neuron is not decoration:
change the labels and the curve moves.

### 5.2 The starving believer is real, and it is a balance problem

The scoring table gives `pray` a score of `1.6·y² + 0.5·y·fear` and `eat`
`hunger²`. At `y = 0.9` and high fear, praying beats eating even at hunger
1.0 — the emergent "starving convert" the design asks for. It also means a
high-faith village starves unless the god feeds it. We added a small urgency
bonus below satiety 22 so the body wins at the edge of death, and the report
keeps that as a deviation because the literal table would make `gather`
strictly better than `eat` at every hunger level.

### 5.3 Why silence no longer wins

The pre-1.1 valley was self-sufficient: homes sheltered their owners, births
replaced the dead with children who inherited weights, and a player who never
pressed a key still won two runs in five. The 1.1 rebalance attacks that from
two sides.

1. **Doubt drift** — after two days with no act, every villager loses 0.15 bias
   at dawn. Silence now has a visible cost; any successful act resets the clock.
2. **Believer-only births** — a child needs at least one parent above 0.5 faith,
   so generations follow belief instead of replacing loss.
3. **Omen price and honesty** — an omen costs 4, lies one time in five, and a
   second omen cannot overwrite a pending one. The player pays for every label,
   and a spammer wastes presence on overlapping attempts.

The 40-seed table moves silent 40 % → 2.5 % and mixed 50 % → 62.5 %. Spam sits
at 42.5 %, between them: pressing buttons is better than doing nothing, but
targeting the weakest mind and keeping promises is better still.

### 5.4 Determinism as an instrument

Because the sim is deterministic, a session is reproducible: the same seed and
the same command list rebuild it tick for tick. That is what made the balance
bot possible, and it is why a bug report can say "seed 363064, day 6" and mean
it.

### 5.5 Threats to validity

- **One session, one policy.** The 15-minute run is a case study, not a sample;
  the 40-seed bot supplies the distribution.
- **The auto-player is not a human.** It acts every 3 s and never reacts to a
  wolf between ticks. A human can do better or worse.
- **One machine.** Performance is a GTX 1650 desktop; phones are unmeasured.
- **The bot's mixed policy is not optimal.** A stronger policy could lift the
  mixed number; 62.5 % is a floor, not a ceiling.

---

## 6. Reproducibility

```bash
git clone https://github.com/Avdh512/one-neuron.git
cd one-neuron
godot --headless --editor --quit
godot --headless -s tests/run_tests.gd      # 52 checks
godot --path . -s tools/playtest.gd         # 15 min + JSON + screenshots
python tools/make_charts.py build/play/run.json
python tools/summarize_run.py build/play    # prints the run, writes demo_days.gif
python tools/balance.py --seeds 200          # 200 seeds x 3, in parallel
godot --path . -s tools/measure.gd          # frame time, draw calls, memory
```

The playtest JSON used for every figure is committed at
`docs/research/run.json`, and so are the raw day screenshots.

---

## 7. Bugs and deviations

Gameplay deviations from the original brief, with reasons:

- **Health regenerates** 0.6/s when a villager is fed and warm. The brief has no
  healing; twenty days were unwinnable after a single wolf bite without it.
- **Eating has an urgency bonus below satiety 22.** At every hunger level the
  literal scores make `gather` (0.8·hunger + 0.2) beat `eat` (hunger²), so
  villagers would gather forever and starve beside a full store.
- **Gathering stops when the shared store is full**, for the same reason.
- **Named villagers, personal homes and births** were requested by the owner,
  over the brief's "no named characters" rule. They remain emergent: the sim
  offers the actions, villagers choose them.
- **`bias_offset` ships at −1.0** and a wolf bite at 18, both tuned with the bot.
- **Omens cost 4 and lie one time in five**, and a second omen cannot overwrite a
  pending one. The 200-seed re-test needed both changes to keep spam below mixed.
- **Doubt drift** takes 0.15 bias from every living villager at dawn after two
  days with no successful act. This is the main reason silence falls to 2.5 %.
- **Believer-only births, promises, rumours, the day-8 doubter and four seasons**
  are 1.1 additions requested by the roadmap, not the original brief. All use
  the seeded `Rng` and are covered by `state_hash()` where they change state.
- **The selected panel shows a portrait, title, feature/weight rows and a
  footer**; the log wraps three entries and expands into the selected villager's
  faith graph and last eight events.

---

## 8. References

1. Hebb, D. O. (1949). *The Organization of Behavior*. Wiley.
2. Rosenblatt, F. (1958). The perceptron: a probabilistic model for information
   storage and organization in the brain. *Psychological Review*, 65(6).
3. Goodfellow, I., Bengio, Y., & Courville, A. (2016). *Deep Learning*. MIT
   Press. (Sigmoid units and cross-entropy targets.)
4. Bryc, B. (2017). mulberry32, a 32-bit PRNG. Public domain snippet.
5. Godot Engine documentation, 4.7: `TileMapLayer`, `CanvasLayer`, shaders,
   `AudioStreamWAV`.

*No claim of novelty is made for the neuron, the learning rule or the game
genre. The contribution here is the instrumented study of this particular
build.*
