# Can Six Embers be written up as a research paper?

*Feasibility memo · 2026-12-15 · One Neuron / Six Embers*

## Verdict

**Yes — feasible now as a short systems/design paper + arXiv preprint, without any new
human data. A full peer-reviewed HCI/games paper is feasible too, but it needs a
human-subjects study (2–4 months). It is not an ML-algorithm paper.**

The specific artifact — every NPC is literally one logistic neuron, its full weights are
readable by the player, the player can only teach through witnessed in-world events, and
the game makes "too much belief" a losing state — does not appear in the literature.
The ingredients do. So the contribution is a **design + testbed + evidence** paper, not a
new algorithm.

---

## 1. Has it been done before?

Four separate bodies of work are adjacent; none of them is this.

### 1.1 Teachable agents (learning by teaching)

Students teach an agent and learn by teaching it. The agent is usually a symbolic
concept map or a rule-based/RL learner; the outcome measured is the **student's** learning.

- Biswas, Segedy, Bunchongchit — *Betty's Brain* / teachable agents (Stanford AAA Lab)
- Thomaz & Breazeal (2006), *Teachable Characters: User Studies, Design Principles, and
  Learning Performance*, IVA 2006, LNCS 4133 — people teaching a reinforcement-learning
  character; design lessons for teachable agents
- Gulz et al. (2020), *Preschoolers' Understanding of a Teachable Agent-Based Game*,
  IJAIED — teachable agents for young children

**Difference:** those agents are not a single legible neuron, the player does not read
weights, and the goal is learning, not keeping a fire alive.

### 1.2 Neural-network games (AI as play)

- Zhu, Villareale, Javvaji, Risi, Löwe, Weigelt, Harteveld (2021), *Player-AI Interaction:
  What Neural Network Games Reveal About AI as Play*, CHI 2021 / arXiv:2101.06220 —
  survey of **38 neural-network games**, interaction metaphors and patterns
- *Open Player Modeling* (arXiv:2110.05810) — transparency of player models
- *Towards Explainable NPCs: A Relational Exploration Learning Agent* (AAAI workshop) —
  NPCs that can explain their actions

**Difference:** this is the closest umbrella. Six Embers would sit inside their taxonomy
as a neural-network game whose model is legible by construction rather than explained
after the fact. Their survey is an obvious citation and the place reviewers will look.

### 1.3 Players training game agents (not a neuron you can read)

- Stanley, Bryant, Miikkulainen (2005), *Evolving Neural Network Agents in the NERO Video
  Game* (CIG 2005) — the player trains a team through exercises; neuroevolution, opaque to
  the player
- Evans (2002), *Varieties of Learning*, AI Game Programming Wisdom — the **Black & White**
  creature (Lionhead, 2001): the player is a god who shapes a learning creature with
  reward and punishment. The definitive commercial prior art for "a god teaches a learner".
- *Teachable Characters* (above) is also in this family

**Difference:** Black & White and NERO learn opaque models. Six Embers' whole claim is
that the model is small enough to read, so the teaching is a reasoning task, not a
tuning task. Also: the god's miracles **overshoot** — every flare teaches 1.0, which is
the band where villagers stop working. That trade-off is the design contribution.

### 1.4 Games for AI/ML education

- Lee et al. (2021), *The Contour to Classification Game*, AAAI-21 / EAAI — teaches
  supervised learning to middle-schoolers; descends from the *Human Neural Network Game*
  (Schuman et al.)
- *Traversing the Pass: A Serious Game Teaching Students How Neural Networks Learn*
  (Würzburg, 2022)
- *Breakable Machine* (AAAI 2026) — K-12 classroom game on XAI through adversarial play
- *A Systematic Literature Review of Game-Based Learning in Artificial Intelligence
  Education* (Interactive Learning Environments, 2023)

**Difference:** those games teach ML as a subject. Six Embers uses one neuron as the
**NPC behaviour model**; any learning happens as a side effect.

### 1.5 What is actually new

1. **Legibility by construction** — no hidden layer, no unreadable state; the panel is
   the simulation.
2. **Teaching through witnessed events only** — acts are witnesses, not sliders; the
   learner's input snapshot at witness time is the lesson.
3. **The band as a game mechanic** — the same neuron maps to doubt / tending / zeal, so
   "faith" is an inverted-U, not a resource to max. The god is the reason the fire dies.
4. **An omen that is a promise** — the study showed a promise that cannot be kept is a
   trap (27% keep-rate, 1% for careful play) and the fix changed the game: 3 logs in 20 s.
5. **A deterministic, open testbed** — seed + command list = state hash; a headless sim,
   a bot harness, and raw per-tick data (`docs/study.json`).

---

## 2. What a paper would claim

| # | Contribution | Status |
|---|---|---|
| C1 | Design pattern: *the neuron as an NPC* — legible by construction, taught by witnessed events, with the band trade-off | done (the game) |
| C2 | Deterministic, reproducible testbed + open data + 53 self-checks | done |
| C3 | Computational evaluation: 4 policies × 100 seeds; band occupancy; efficiency per ember; the omen calibration finding | done (partial) |
| C4 | Ablations & sensitivity: learning rate, band thresholds, costs, weather, kindling | **not yet — cheap, can run** |
| C5 | Human study: do players form accurate mental models? does the band produce "aha" moments? concept gains on sigmoid/weights? | **not started — needs participants & ethics** |

Title candidates:

- *Teaching a Sigmoid: One Neuron per Villager as a Legible NPC Model*
- *Six Embers: A Deterministic Testbed for Player-Taught Single-Neuron Agents*
- *Too Much Faith Kills the Fire: Designing an Inverted-U Belief Mechanic around One Neuron*

---

## 3. Three realistic paper options

| Option | What it needs | Time | Where it can go |
|---|---|---|---|
| **A. Short systems / design paper + arXiv** | Existing artifact + study; add ablations (C4); 6–8 pages; references; figures from the SVG charts | 2–3 weeks of writing + a day of compute | arXiv cs.HC / cs.AI; workshop or Work-in-Progress (CHI PLAY WIP, FDG WiP, IEEE CoG short, AAAI education workshop) |
| **B. Full games / HCI paper** | Option A + a human-subjects study: N ≈ 24–40, ethics/IRB if affiliated, think-aloud + telemetry + pre/post concept test + short interviews, thematic + statistical analysis | 3–5 months | CHI PLAY full papers (deadline ~February), FDG, IEEE Transactions on Games |
| **C. Learning-science paper** | Classroom or controlled pre/post study vs a control group; teacher/student access | 6+ months | EAAI, AIED, AAAI symposium on AI education |

Venue timing as of December 2026: CHI PLAY 2026 has passed (York, Nov 2–5, 2026); CHI
PLAY 2027 full papers are expected around February 2027 with companion/WIP around June.
FDG and CoG deadlines typically fall in winter–spring. **arXiv has no deadline** and is
the only option that makes the work citable this month (arXiv may ask a first-time
submitter in cs.HC for an endorsement).

---

## 4. What I would add before submitting (no humans needed)

| Experiment | Question it answers |
|---|---|
| Learning-rate sweep (LR 0.1 – 0.8) | Is the winning band an artefact of LR = 0.40, or robust? |
| Threshold sweep (doubt / zeal cut-offs) | Does the optimum move with the band, as the design claims? |
| Mechanic ablations: no weather, no kindling, omen 4 logs / 15 s, no embers cap | How much of the policy gap does each mechanic carry? |
| Policy grid (threshold policies) + a noisy "human-like" bot | Where in policy space does the band strategy win? Not just four hand-written bots |
| Weight trajectories over a run | Do the learned weights stay interpretable? Does "zeal" show up as a bias drift? |
| Logistic regression of win on night-3 fuel / zeal share | What predicts a win, and when is it too late? |

All of these are bot runs in the existing harness — minutes each, deterministic, and
they would turn the present 400-run study into a proper evaluation section.

---

## 5. Honest weaknesses a reviewer will raise

- **Bots are not people.** Four hand-authored policies; no human data. Frame C3 as a
  computational study of the *game*, not of players, until a user study exists.
- **The model is simple on purpose.** A logistic neuron is 1958 technology. Do not
  claim ML novelty; the claim is legibility and game design.
- **One game, one scenario.** Position it as a testbed and a design pattern that others
  can replicate, and open-source all of it.
- **A 12-night run is fully determined by its seed and commands**, so variance comes from
  seeds; report per-seed clusters and CIs (the study already does Wilson intervals).
- **Departures never fired** in 400 runs — either tune the rule or report it as a
  negative result about the mechanic.

---

## 6. Recommendation

1. **Do Option A now.** Run the ablations in §4 (one day), write a 6–8 page paper around
   C1–C4, put it on arXiv, and submit it as a short paper / WIP to the next games venue.
2. **Design Option B in parallel.** A human study of "do players understand the neuron?"
   is the paper that would make this more than a neat artefact — the game already logs
   everything needed (acts, panel opens, seeds, outcomes).
3. **Do not** aim this at an ML conference as-is; the contribution is HCI / games.

---

## References (checked while writing this memo)

- Zhu, J., Villareale, J., Javvaji, N., Risi, S., Löwe, M., Weigelt, R., Harteveld, C.
  (2021). *Player-AI Interaction: What Neural Network Games Reveal About AI as Play.* CHI
  2021. arXiv:2101.06220. https://arxiv.org/abs/2101.06220
- Thomaz, A. L., Breazeal, C. (2006). *Teachable Characters: User Studies, Design
  Principles, and Learning Performance.* IVA 2006, LNCS 4133, 395–406.
  https://doi.org/10.1007/11821830_32
- Stanley, K. O., Bryant, B. D., Miikkulainen, R. (2005). *Evolving Neural Network Agents
  in the NERO Video Game.* IEEE CIG 2005.
- Evans, R. (2002). *Varieties of Learning.* In Rabin, S. (ed.), AI Game Programming
  Wisdom, Charles River Media — the Black & White creature.
- Lee, I. et al. (2021). *The Contour to Classification Game.* AAAI-21 / EAAI.
  https://doi.org/10.1609/aaai.v35i17.17835
- Gulz, A. et al. (2020). *Preschoolers' Understanding of a Teachable Agent-Based Game.*
  IJAIED. https://doi.org/10.1007/s40593-020-00193-4
- *Towards Explainable NPCs: A Relational Exploration Learning Agent.* AAAI workshop.
- *Open Player Modeling: Empowering Players through Data Transparency.* arXiv:2110.05810.
- *A Systematic Literature Review of Game-Based Learning in Artificial Intelligence
  Education.* Interactive Learning Environments (2023).
  https://doi.org/10.1080/10494820.2022.2115077
- *Breakable Machine: A K–12 Classroom Game for Transformative AI Literacy.* AAAI 2026.
- CHI PLAY 2026 call for papers. https://chiplay.acm.org/2026/full-papers
