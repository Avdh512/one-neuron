# Glimmer Isle

An island after dark, drawn in two colours of ink and coloured light — where **every neuron
is a little person**. One neuron per person, one colour per person, and the people are a
tiny working town:

- they **walk everywhere** (real path-finding over the tile map — nobody teleports),
- they **chop pines for logs** and **cut stone at the quarry**,
- every house has its **own material bill** (a cottage costs about 4–8 trees; a big house
  about 26–30 trees, plus stone), every road tile costs stone,
- they **hammer houses together** with a visible build timer, paving lanes between them,
- **new neighbours arrive as babies**, grow into children, then adults who join the crew,
- there is a **day/night cycle**: the crew works by day, walks home at dusk and sleeps
  while the windows glow,
- **dogs, hens, sheep and gulls** potter about,
- and the whole thing only works **while the page is open** — close it and time stops;
  reopen it and your person and everyone else resume exactly where they were.

No images, no downloaded fonts, no network calls, no build step. Open `index.html` and it runs.

**Play online:** https://avdh512.github.io/one-neuron/glimmer-isle/ (GitHub Pages) · mirror: https://glimmer-isle.surge.sh (if GitHub Pages is down)
**Repo:** https://github.com/Avdh512/one-neuron/tree/main/glimmer-isle
**Trailer:** [`../trailer/glimmer-isle-trailer.mp4`](../trailer/glimmer-isle-trailer.mp4) — the breakdown reel with intro and end card, plus an original ambient bed (28.9 s, 1280×720, 30 fps, H.264/AAC).
**GIF:** [`../trailer/glimmer-isle-gameplay.gif`](../trailer/glimmer-isle-gameplay.gif) — 6-second, 30 fps loop.

## Run it

Double-click **`index.html`** (or `open.bat`). Works offline from `file://`.

## A day on the island (one full cycle = 2.5 minutes real time)

| Time | What happens |
| --- | --- |
| 04:20 – 06:15 | Dawn. Sleepers wake, wander out, claim the next jobs |
| 06:15 – 17:15 | Day. The crew walks to sites, logs, quarries, builds, paves. (In the **Final** view `1`, daylight turns the island into white paper with coloured names & glows) |
| 17:15 – 19:15 | Dusk. Light fades, the lamps take over |
| 19:15 – 04:20 | Night. Everyone walks home, goes inside and sleeps; houses glow in their colours; the lighthouse beam sweeps. (Babies are tucked in at home) |

Opening the page counts as a new day (`Day N` in the status strip), everything else is
real-time.

## The people & the economy

Every person is a real tiny neuron, re-rolled from a seed:

```
out = tanh( 1.15 · ( w0·bias + w1·neighbours + w2·water + w3·heights + w4·town mood + w5·own rhythm ) )
activation = (out + 1) / 2
```

- **Output** drives how brightly their colour burns; **weights** double as temperament
  (bold / social / coastal / hill-goer / moody / restless) and decide where a placed
  newcomer settles, what house they get, how long it takes and how much timber & stone
  it costs.
- **Colours**: `hue = 24° + i · 137.508°` — every newcomer gets a distinct hue.
- **Names** float above every person's head; click a person or house for the mind card
  (activation, sparkline, temperament, the actual inputs × weights, age & current task).
- **Ages**: newborns arrive as **babies** (tiny, stay near home), become **children**
  after half a day and **grown-ups** after a full day — adults join the crew.
  `You` and the six seeded neighbours (Ada, Bram, Cleo, Dax, Emi, Finn) start grown-up.

**Jobs on the board** (163 house jobs + 9 lane jobs at the start, growing with gathering work):

| Job | Cost | Time on site | Result |
| --- | --- | --- | --- |
| House (1×1 / 2×1 / 2×2) | ~10–16 / 20–26 / 53–60 **logs** + stone (~20–30% of logs) | 14–32 s depending on size & boldness | a neighbour (a baby) moves in, house lights up, street lantern appears |
| Road lane (3–4 tiles) | **2 stone per tile** | 2.6 s per tile, tiles appear one by one | opens 2–4 fresh plots along the lane |
| Logging | — | 1.9 s per pine (3 pines per trip) | +2–3 logs per tree felled, stump left behind |
| Quarry | — | 3.2 s | +5 stone |

- Workers claim the nearest affordable job (or gather what the next jobs are short of).
  They **walk** there along an A* tile path, hammer for the job's duration while a label
  shows `HOUSE 42% · 6.4s` / `LOGGING 66% · 1.9s` / `QUARRY 50% · 1.6s` / `ROAD 2/4`, then
  walk to the next one. At night the current job is released (progress kept) and they go home.
- Stock is visible as a **log stack + stone heap on the plaza** and in the top-left status
  strip (`Day · clock · logs · stone · grown/little · houses built`).
- **Quarries**: two rock pits (west and east) where stone is cut. **Forests**: ~95 choppable
  pines around the edges; chopped trees leave stumps.

## Controls (no on-screen buttons — keyboard + mouse only)

| Input | Action |
| --- | --- |
| Click empty plot | Move a person in (type a name, `Enter` confirms, `Esc` cancels) — they take over that plot's house job and start right away |
| Click a person / house | Mind card |
| Drag / wheel | Pan the camera |
| `W A S D` / arrows | Pan the camera |
| Click minimap | Jump the camera there |
| `N` | Quick newcomer — picks their own open plot |
| `1` – `5` | Layer view: Final · World · Darkness · Lights · Beam — **World is the default (blueprint) view**; `Final` shows the day/night, coloured light and lamps |
| `B` | Breakdown reel (`Esc` leaves and restores your layer) |
| `Space` | Pause / resume (freezes the world clock too) |
| `C` | Ink palette: Paper · Pure · Charcoal · Sepia |
| `S` | Generated ambience (surf, pad, far bell buoy) |
| `R` | Record the canvas to `glimmer-isle.webm` |
| `M` | Toggle minimap |
| `F` | Fullscreen |

URL parameters: `?layer=final`, `?pal=1`, `?t=2.0`, `?paused=1`, `?cam=300,200`,
`?morning=0`, `?map=0`, `?reel=8.6&paused=1`, `?fresh=1` (temporary island, never saves),
`?reset=1` (wipe the save, new random island seed).

## Randomness & variety

Each fresh start picks a random `worldSeed` (saved with the world) which feeds the critter
placement and is stored for future flourishes; every person is rolled from their own seed,
so houses vary in size, height, roof, chimney, yard decor (bush / barrel / signpost) and
lantern spot. Forest pockets, boulders, the stone pits and house plots are scrambled by the
seeded generators rather than hand-placed.

## Persistence

The entire live world is saved to `localStorage` every second and when the tab hides or
closes: clock & day, stock, every person (name, colour, weights-seed, age, position, job),
every job (type, cost, paid state, progress, chopped trees, quarry), paved lanes, felled
trees, counters and `worldSeed`. Nothing advances while the page is closed. `?reset=1`
wipes it; `?fresh=1` runs without touching the save.

## How it works

- **World** (`src/pen.js`, `src/world.js`) — 768×432 logical world through a 384×216 camera,
  whole-pixel upscaled. Terrain, cliffs, knolls, roads, plaza, lighthouse, keeper's cottage,
  church, windmill, pier, boats, mountains, ~130 street plots, 9 planned lanes + their plots,
  quarries, boulders, choppable pines (`TREES`), stockpile spot. `paveTile` paints road
  tiles; `houseCrop`/`stampCrop` materialise houses into the static ink bitmap.
- **Crew & simulation** (`src/neuron.js`) — neuron maths, temperaments, day/night clock,
  A* path-finding, job queue (house / road / chop / quarry), material costs & stores,
  claiming and gathering logic, building stages, aging, critters (dogs, hens, sheep, gulls),
  save/restore.
- **Render** (`src/render.js`) — each frame: copy ink, animate waves/flags/sails/smoke/boats,
  draw pines (shake while being chopped), stumps, boulders, live stockpile, rising houses
  (dithered bottom-up reveal), animals, and the little people (baby 5×6, child 5×8, adult
  5×10, 2-frame walk, hammer arm). Light: a day/night ambient (paper-white day ↔ dark night),
  warm civic lamps, and every neuron's colour for windows, doors, hearth-lamps, work-lamps and
  carried lights; a warm-white lighthouse beam sweeps back and forth. An 8×8 ordered-dither
  composite turns the summed light into coloured ink. Layers Dark / Lights / Beam render the
  same fields alone.
- **App** (`src/app.js`) — view compositing, camera & pointer input, morning roll-call, name
  prompt, mind card, name labels, staggered job timers, status HUD, minimap, breakdown reel,
  keys, palette, recording.

## Files

```
index.html      entry point (open this)
style.css       page background only — no UI chrome
src/pen.js      1-bit raster toolkit, world/view constants, Bayer matrix
src/world.js    island art, plots, lanes, quarries, trees, paving, stockpile spot, light registry
src/render.js   camera, frame art (trees, people, animals, stockpile), light fields, composite
src/neuron.js   neurons, walking, jobs, materials, day/night, aging, critters, persistence
src/audio.js    optional WebAudio ambience (no samples)
src/app.js      overlays (roll-call, names, timers, HUD, mind card, minimap, reel), input, boot
tools/          dev helpers
open.bat        opens index.html
```

## Dev helpers (optional — need `playwright` and `ffmpeg-static`)

```
node tools/export.js   # re-render the 30 fps breakdown reel to out/glimmer-isle-breakdown.{webm,mp4}
node tools/test.js     # smoke test: keys, pan, newcomer, full reel
node tools/flow.js     # click plot -> name -> watch them gather/build -> mind card -> reload
node tools/live.js     # watches 30 s of live growth, logs economy / jobs / critters
node tools/persist.js  # save / close / reopen: checks work resumes where it stopped
node tools/shot.js out.png "fresh=1&layer=world&paused=1&t=1&cam=0,0" 1560 1000 view
```
