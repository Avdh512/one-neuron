# One Neuron — trailers & 30 fps gameplay

The trailer room for every web world in One Neuron. Watch them all at
**[avdh512.github.io/one-neuron/trailer/](https://avdh512.github.io/one-neuron/trailer/)**.

Every trailer is real gameplay from the live build, stepped at a fixed 1/30 s clock and
captured frame-by-frame — a smooth, exact **30.000 fps** with no screen recording, dropped
frames or interpolation. Each master is **1280×720, H.264 High, yuv420p, 30 fps** with an
original ambient bed synthesized in code (AAC stereo, 160 kbps). Each GIF is a **6-second,
30 fps** loop at 640×360.

| # | game | trailer | gameplay GIF | poster |
|---|---|---|---|---|
| 00 | **Six Embers** | [`six-embers-trailer.mp4`](six-embers-trailer.mp4) · 22.0 s | [`six-embers-gameplay.gif`](six-embers-gameplay.gif) | [`six-embers-poster.jpg`](six-embers-poster.jpg) |
| 01 | **Evolution Lab** | [`evolution-lab-trailer.mp4`](evolution-lab-trailer.mp4) · 27.5 s | [`evolution-lab-gameplay.gif`](evolution-lab-gameplay.gif) | [`evolution-lab-poster.jpg`](evolution-lab-poster.jpg) |
| 02 | **Deep Blue** | [`deep-blue-trailer.mp4`](deep-blue-trailer.mp4) · 28.5 s | [`deep-blue-gameplay.gif`](deep-blue-gameplay.gif) | [`deep-blue-poster.jpg`](deep-blue-poster.jpg) |
| 03 | **Glimmer Isle** | [`glimmer-isle-trailer.mp4`](glimmer-isle-trailer.mp4) · 28.9 s | [`glimmer-isle-gameplay.gif`](glimmer-isle-gameplay.gif) | [`glimmer-isle-poster.jpg`](glimmer-isle-poster.jpg) |

## What is in each cut

- **Six Embers (22 s)** — the in-game title screen, then live play: selecting a villager
  and reading the eight-input mind panel, a Flare, Warmth, WHY-sorting, a Kindling bundle
  carried by Ivo, and the quiet clearing around the fire. End card.
- **Evolution Lab (27.5 s)** — title card → 3D World with Selection Watch and the specimen
  inspector → follow-cam close-up on the leading organism → live Neural Net with pulsing
  signal → Genome (body plan + inherited blueprint) → Statistics dashboard → back to Orbit
  view. End card.
- **Deep Blue (28.5 s)** — title card → Ocean View overview → Close-up follow camera on
  *Aurelia aureliensis* → Neural Networks live graph → Species & Lineage Explorer →
  Analytics dashboard as the first speciation event lands (population 50 → 86) → Surface
  cam → overview. End card.
- **Glimmer Isle (28.9 s)** — title card → the in-engine breakdown reel at 30 fps
  (*Making night with only two colors*, the four layers World / Darkness / Lights / Beam,
  put together, *Every window is a neuron*) → end card. The game's own `tools/export.js`
  now also records a 30 fps WebM/MP4.

## GIF timing note

GIF frame delays are stored in hundredths of a second, so 33.333 ms cannot be written as a
single delay. The GIFs use a repeating **3, 3, 4 centiseconds** delay pattern (10 cs per
3 frames = 3.333 cs/frame), which averages to exactly **30.000 fps** and keeps the full
6.00 s duration.

## Play the games

| game | GitHub Pages | Surge mirror |
|---|---|---|
| Six Embers | https://avdh512.github.io/one-neuron/ | https://one-neuron.surge.sh |
| Evolution Lab | https://avdh512.github.io/one-neuron/evolution-lab/dist/ | https://evolution-lab.surge.sh |
| Deep Blue | https://avdh512.github.io/one-neuron/deep-blue/docs/ | https://deep-blue-avdh512.surge.sh |
| Glimmer Isle | https://avdh512.github.io/one-neuron/glimmer-isle/ | https://glimmer-isle.surge.sh |

MIT, like the games. The previous 24 fps Six Embers cut and the 60 fps Glimmer Isle WebM
were retired in favour of these 30 fps masters.
