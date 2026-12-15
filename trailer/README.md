# Six Embers — launch trailer

A 48-second, 16:9 launch trailer for **[Six Embers](https://github.com/Avdh512/one-neuron)** — six
villagers, one artificial neuron each, one fire, twelve nights, in the browser.

**Watch:** https://avdh512.github.io/one-neuron/trailer/ · **Play:** https://avdh512.github.io/one-neuron/

| file | what |
|---|---|
| `six-embers-trailer-1080p.mp4` | 48 s · 1920×1080 · 24 fps · stereo AAC · the master |
| `six-embers-trailer-share.mp4` | same cut, smaller, for sharing |
| `stills/01…09.png` | nine 1920×1080 frames from the cut |

## The cut

Cold open (*six villagers / one fire*) → the clearing, *"you cannot lift a log. They can."* → the mind
(eight inputs, one sigmoid, no dial) → **the band**: doubt / tend / zeal, with the real 0.38 and 0.72
ticks → seven acts with embers burning down → act seven, *Silence, free*, held huge → embers 00 → the
drop → **the turn: "The god is the reason the fire dies"** (every flare teaches 1.0, and 1.0 is zeal) →
close on the fire → the game's own **"THE FIRE WENT OUT"** card, then a typed receipt of the silent run
→ the evidence (silent 6 %, flare spam 25 %, ritual 38 %, read the band 55 %) → end card.

## How it is made

Drawn and scored in code — no video editor, no stock anything.

- Everything lives on the game's own grid: its art is 480×270, so the film draws on a 960×540 canvas at
  1920×1080 (2 screen px per grid px) in the game's palette (ink, moss, wood, fire `#ffb648`, cyan `#6fe3d4`).
- Real gameplay is in it: three shots are spritesheets cut from the live build (villagers tending the
  fire in the wind, and a Flare — *the fire leaps, 6 faces turn toward it*), packed at 12 fps in the art's
  native resolution so nothing is resampled.
- The stills and panels are the game's own screens: the clearing, the mind panel with WHY, the loss card.
- The score is synthesised in code (D minor, 120 BPM): wind, a 55 Hz drone, a fire bed, three stabs where
  the bands are named, a hard stop at 22 s, the payoff hit at 25 s, four rising chimes for 6/25/38/55,
  then a decay.

## Checks

| check | result |
|---|---|
| cuts on the 120 BPM 8th grid | 12 / 12, 0 frames off |
| story arc (payoff loudest, silence drop, peak cut rate, decay) | 6 / 6 |
| text (cut-off / overlap / safe area) | 0 issues over 205 sampled frames |
| dead beats | 0 |
| loudness | −13.9 LUFS integrated, true peak −0.8 dBFS |
| master | 5.2 MB, H.264 High, PSNR-near-lossless vs the PNG frames |

## Credits

Game, art and sounds: [Avdh512](https://github.com/Avdh512). Trailer: cut, drawn and scored by an agent
in [OpenCode](https://opencode.ai) from the repository's own screenshots and a recorded play session.
MIT, like the game.
