# One Neuron — asset brief

This is the exact hand-off for new art. The build uses **native pixel art**, no
anti-aliasing, no gradients, transparent PNG backgrounds, and a fixed 16-colour
palette. Keep every sprite at its native size; do not upscale.

**Licence:** use only assets you generated yourself, commissioned, or bought
with a licence that allows redistribution in an MIT repository. Do **not** copy
the LimeZu Modern Interiors/Exteriors sprites or the Sprout Lands pack from the
reference project; their licences forbid redistribution/commercial use. If an
AI generator made it, keep a short provenance note (tool, date, prompt).

## 1. Current atlas layout (what the code already expects)

| File | Cell | Grid | Frames / order |
|---|---|---|---|
| `assets/tiles.png` | 8×8 | 8 × 9 = 72 | 0 grass a, 1 grass b, 2 grass c, 3 dirt a, 4 dirt b, 5 water a, 6 water b, 7 rock big, 8 rock small, 9 tree pine, 10 tree round, 11 bush full, 12 bush empty, 13 well, 14 altar idle, 15 altar active, 16 fog a, 17 fog b, 18 shelter 0, 19 shelter 1, 20 shelter 2, 21 corpse, 22 grass flower, 23 blank, 24–39 dirt/grass edge masks 0–15, 40–55 water/bank phase A masks 0–15, 56–71 water/bank phase B masks 0–15 |
| `assets/villagers_hd.png` | 24×32 | 16 × 6 | walk 0–3, idle 0–1, pray 0–1, sleep, eat, flee 0–1, dead, gather, build, comfort. Six rows = six variants. Feet on row 31. Sliced from `tools/art_source/villagers_grid.jpg` by `tools/import_villagers.py`. |
| `assets/villagers.png` | 8×12 | 16 × 6 | legacy generated sheet; kept for the preview, not loaded. |
| `assets/props.png` | 24×28 | 8 × 4 = 32 | 0 tree a, 1 tree b, 2 rock a, 3 rock b, 4 bush full, 5 bush empty, 6 well, 7 altar idle, 8 altar active, 9–11 shelter stages, 12 corpse, 13–16 fire lit 0–3, 17–19 blank, 20 fire unlit, 21–22 blank, 23 home stage 0, 24 home stage 1, 25 home stage 2, 26 home finished, 27 obelisk, 28 lantern, 29 bench, 30 fence, 31 planter. Base sits on the bottom row. |
| `assets/icons.png` | 16×16 | 6 × 2 | omen, dream, small miracle, great miracle, punish, silence; row 0 normal, row 1 disabled |
| `assets/panel` / `ui_panel.png` | 24×24 | 5 | panel, button, hover, pressed, disabled |
| `assets/light.png` | 64×64 | 1 | dithered stepped light mask |
| `assets/shadow.png` | 12×5 | 1 | dithered ground shadow |
| `assets/smoke.png` | 8×8 | 3 | chimney smoke |
| `assets/omen.png` | 8×8 | 6 | rotating glyph |
| `assets/miracle.png` | 16×16 | 8 | burst |
| `assets/punish.png` | 16×16 | 6 | blight |
| `assets/villagers_hd.png` is the loaded character sheet; portraits are cropped from frame 4 of it. |

## 2. Preferred delivery (easier than a perfect atlas)

Individual transparent PNGs are better than one sheet:

```
tiles/grass_a.png  grass_b.png  grass_c.png  dirt_a.png  dirt_b.png
tiles/water_a.png  water_b.png  rock_a.png  rock_b.png  tree_a.png
tiles/tree_b.png  bush_full.png  bush_empty.png  well.png  altar_idle.png
tiles/altar_active.png  fog_a.png  fog_b.png  shelter_0.png  shelter_1.png
tiles/shelter_2.png  corpse.png  flower.png
tiles/edge_dirt_0.png ... edge_dirt_15.png
tiles/edge_water_a_0.png ... edge_water_a_15.png
tiles/edge_water_b_0.png ... edge_water_b_15.png

props/tree_a.png ... props/planter.png    (24×28, names above)
villagers/v0_walk0.png ... villagers/v5_comfort.png  (24×32)
icons/omen.png ... icons/silence_disabled.png  (16×16)
fx/omen_0.png ... fx/punish_5.png
```

Send the folders as a zip or drop them in `assets/incoming/`; I will pack them,
check the palette/alpha, wire the atlas, regenerate previews and run the tests.

## 3. Palette (exact)

```
#0d0b14 outline   #2a2438 shadow    #4a4458 stone dark  #7d7a86 stone light
#d9d4c7 bone      #2f4a32 grass dark #4f7042 grass      #8a9a52 grass light
#5a3d2b wood      #8c6240 dirt      #c59a6a skin       #24405c water deep
#3f6f8f water     #a83a32 blood     #e8913a fire       #39d0d8 divine only
```

`#39d0d8` is reserved for omens, miracles, the altar-active frame, the selected
bracket, the obelisk glow and UI highlights.

## 4. Prompt templates

**Tiles (8×8):**
> 8×8 pixel-art top-down valley tile, [grass/dirt/water/rock/tree/bush], cold
> medieval valley palette, hard pixels, 1px dark outline, transparent
> background, no anti-aliasing, no text, no shadow outside the cell.

**Villager (24×32):**
> 24×32 pixel-art villager, 3/4 top-down, [red/blue/cream/brown/orange/purple]
> robe with a bright contrasting sash, [hood/pointed hood/long hair/bald
> beard/wide hat/cap], feet on the bottom row, 1px dark outline and a pale rim,
> transparent background, no anti-aliasing, no text. Six variants; 16 poses:
> walk 0–3, idle 0–1, pray 0–1, sleep, eat, flee 0–1, dead, gather, build,
> comfort.

**Prop (24×28):**
> 24×28 pixel-art [tree/rock/bush/well/altar/shelter/house/obelisk/lantern/
> bench/fence/planter], upright 2.5D object, base on the bottom row, 1px dark
> outline, baked dithered ground shadow, cold valley palette, transparent
> background, no text.

**Portraits (optional, 32×48):**
> 32×48 pixel-art bust of the same villager, same robe/sash and palette, 1px
> outline, shoulders and head, transparent background. Same six variants.

## 5. If you want the reference's 48×48 look

That is a different renderer scale, not a drop-in:

- change `view/world_view.gd` `TILE`, `VIEW_W`, `VIEW_H`, `PROP_CELL`;
- regenerate every map tile at 48×48 and rescale props/villagers (~3–6×);
- update `data/map.txt`, camera clamps, the night shader `world_size`, ambient
  and rain pools, and the UI hit-testing;
- re-measure performance.

I can do that pass after you provide a consistent **48×48 tileset + 32×48
characters + 48×56 props** set. For now, 8×8/8×12/24×28 is the fastest path to a
better-looking build without breaking the simulation.

## 6. What I need from you

1. A zip with the folders above, or a link to the generated pack.
2. The generator/tool name and a one-line licence statement.
3. Whether you want the existing **16-colour** palette enforced or a new one.

Until then, the environment art comes from `tools/make_assets.py`, the villager
atlas is imported from the supplied sheet by `tools/import_villagers.py`, and
the reference project is credited for design ideas only (speech bubbles, name
tags, larger village, furniture), not for assets.
