# Six Embers — a 400-run play study

> **Web version:** [avdh512.github.io/one-neuron/research](https://avdh512.github.io/one-neuron/research/) · mirror: [one-neuron.surge.sh/research](https://one-neuron.surge.sh/research/) · standalone: [one-neuron-research.surge.sh](https://one-neuron-research.surge.sh/)

**Question.** Does a god who reads the circle actually keep more fires than a
god who performs miracles? And if belief is an output, how much of a run is
decided by the eight weights and how much by the weather?

**Short answer.** Doing nothing wins 6% of runs. Spamming flares wins 25%.
Blindly promising omens wins 38%. Playing the band — kindling for time, ash for
zealots, a promise only when the circle can keep it — wins 55%, and spends the
fewest embers per win.

![A rainy night in the clearing](screenshot.png)

---

## 1. Setup

| | |
|---|---|
| Runs | **100 per policy**, 400 runs total |
| Seeds | `1000 + 7919·k`, k = 0…99 (deterministic) |
| Simulation | the real `js/sim.js`, headless, `dt = 0.05` |
| Nights | 12, ~62 s each, weather from night 1 (frost from 6) |
| Bot input | perfect state read, one action every 2.5 s |
| Generated | `node tools/study.js 100` · raw data `docs/study.json` |

The four policies:

| policy | what it does |
|---|---|
| **idle** | never acts |
| **flare** | flares whenever it can afford one |
| **ritual** | keeps an omen burning, falls back to flare |
| **adaptive** | kindling below 30 fuel, ash at two zealots, speak through a doubter when zeal is high, warmth when hungry, flare only when doubters outnumber zealots, omen only when three or more are tending |

The adaptive policy never sees anything a player cannot see in the panel. It is
a competent player, not an oracle.

---

## 2. Results

![Win rate by policy](winrate.svg)

| policy | wins | 95% CI | mean nights | mean final trust | feeds/run | embers/run | wins per 100 embers |
|---|---|---|---|---|---|---|---|
| idle | 6/100 | 3–13% | 7.5 ± 2.8 | 0.50 | 136 | 0.0 | — |
| flare | 25/100 | 18–34% | 6.0 ± 4.8 | 0.46 | 113 | 6.0 | 4.2 |
| ritual | 38/100 | 29–48% | 9.3 ± 3.7 | 0.54 | 193 | 6.0 | 6.3 |
| **adaptive** | **55/100** | **45–64%** | **11.2 ± 1.4** | **0.59** | **245** | **5.1** | **10.8** |

![Runs still alive at the start of each night](survival.svg)

The median adaptive run reaches night 11; the median flare run dies on night 5.

---

## 3. Where their time went

![Villager-seconds by trust band](bands.svg)

| policy | doubt | tending | zeal |
|---|---|---|---|
| idle | 29% | 71% | 0% |
| flare | 22% | 51% | **27%** |
| ritual | 15% | 85% | 0% |
| adaptive | 0% | **99%** | 1% |

This is the whole game in one table. The winning policy keeps almost every
villager inside the 0.38–0.72 band, almost all night. The flare policy spends
more than a quarter of its villager-time above 0.72 — praying, not carrying.

---

## 4. Findings

**1. Silence is not a strategy, but it is not nothing.** 6% of silent runs still
survive twelve nights, because four of the six villagers start in the tending
band and will keep a fire alive if nobody interferes. The valley is not a
machine that fails without you; it is a machine you can break.

**2. Belief has an optimum, and miracles overshoot it.** Every flare teaches
1.0 to everyone who sees it. Three flares move a villager from doubt to zeal.
The flare policy spends 27% of its time in zeal and averages 6.0 nights, the
worst of any policy that acts at all.

**3. A promise is a read, not a spell.** The omen teaches the band centre
(0.60), which is exactly what the fire needs — but it only pays if the circle
actually delivers three logs in twenty seconds. The ritual policy keeps 80.4% of
its omens (160/199) and wins 38%. Its 39 broken promises leave 15% of
villager-time in doubt, which is worse than the 6% doubt of doing nothing.

**4. The cheapest act buys time, not belief.** Adaptive spends 0.11 kindling per
run, and those runs sit below 20 fuel for only 17 seconds on average, against
32 seconds for idle. Kindling never changes a mind, so it never fixes the reason
the fire was low — but it is the difference between a bad night and a lost one.

**5. Embers are a bad currency to hoard.** The adaptive policy spends 5.1
embers per run and wins 10.8 runs per 100 embers. The flare policy spends more
(6.0) and wins 4.2. Efficiency, not volume, separates them.

**6. The fire kills late.** No adaptive run was lost before night 6. Losses
cluster on nights 10–12 (31 of 45), when the drain ramp and the weather stack.
The early game is a tutorial whether you want one or not.

**7. Weather is a tax, not a coin flip.** Adaptive dawn fuel falls from 51 on
clear nights to 44 in rain and 35 in frost. (Frost only appears from night 6, so
part of that gap is the night ramp, not the sky.)

![Dawn fuel by weather](weather.svg)

**8. Nobody ever leaves.** Across 400 runs, zero villagers walked out of the
clearing. The departure rule (trust < 0.12 at dawn) is unreachable in practice:
the fire dies first. It is kept in the code as a rare failure state, not a
regular pressure.

---

## 5. The bug the study found

The first run of this study used an omen window of **4 logs in 15 s**. The
telemetry said the promise was almost unkeepable:

| | 4 logs / 15 s (first study) | 3 logs / 20 s (this study) |
|---|---|---|
| ritual keep-rate | 27.0% | 80.4% |
| adaptive keep-rate | 1.1% (88 cast, 87 broken) | 100% (88 cast, 0 broken) |
| ritual wins | 14% | 38% |
| adaptive wins | 53% | 55% |

A careful god who cast the omen only when the circle was stable still broke it
87 times out of 88, because four deliveries in fifteen seconds is faster than
the wood queue can physically move. The omen was not a scalpel; it was a trap
that punished the player for using it correctly.

The window was widened to three logs in twenty seconds, the ember refund was
removed, and the late drain ramp was raised (0.058 → 0.065 per night) to keep
the twelve-night arc tense. The result is the table above: the omen is now a
real read, and blind omen spam is still 17 points behind reading the circle.

---

## 6. Limits

- **Bots are not people.** They act every 2.5 s with perfect knowledge and no
  misclicks. A human should expect a lower win rate; the ordering of policies is
  the transferable result, not the absolute percentages.
- **One policy per archetype.** "Ritual" is a deliberately blunt omen spammer,
  not the best possible omen play.
- **Weather is confounded with night** (frost only from night 6), so the frost
  row should be read as "late nights are hard", not "snow is expensive".
- **No mid-night saves.** The study runs the whole twelve nights in one pass;
  it does not model a player who stops and resumes.
- **`study.json` is the source of truth.** Every figure here is derived from it;
  the SVG charts are generated by `tools/study.js`, not drawn by hand.

---

## 7. Reproduce

```
node tools/study.js 100     # 400 runs, writes docs/study.json + 4 svg charts
node tools/analyze.js       # prints the tables above
node tools/tests.js         # 53 self-checks
node tools/balance.js 100   # the three-policy sanity bot
```

Everything is deterministic: the same seed and the same command list produce
the same state hash, so any run in the JSON can be replayed exactly.

---

## 8. What changed because of this

- Omen: 4 logs / 15 s → **3 logs / 20 s**, refund removed.
- Nightly drain ramp: 0.058 → **0.065** per night.
- Kindling and Speak were added before the study; adaptive uses kindling 0.11
  and speak 0.00 times per run on average, which is a hint that Speak is
  underused by this policy, not that it is weak.
- The leaving rule is documented as a rare state instead of a pressure.

*Study generated from `docs/study.json`. Numbers are for the build in this
repository; re-run `tools/study.js` after any balance change.*
