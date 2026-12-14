# One Neuron -- asset manifest

Every generated file here comes from `tools/make_assets.py` (Python 3 +
Pillow, seed 20261212). `villagers_hd.png` is the exception: `tools/import_villagers.py`
slices the supplied sheet in `tools/art_source/villagers_grid.jpg` and quantizes
it to the same palette. Re-running either tool produces identical bytes.
Palette: 16 colours, hard pixels, no anti-aliasing, alpha is 0 or 255.
`#39d0d8` is divine-only and is asserted by both tools.

## Sprites
| File | Frame | Frames | Order |
|---|---|---|---|
| `tiles.png` | 8x8 | 24 (8x3) | 0:grass_a, 1:grass_b, 2:grass_c, 3:dirt_a, 4:dirt_b, 5:water_0, 6:water_1, 7:rock_big, 8:rock_small, 9:tree_pine, 10:tree_round, 11:bush_full, 12:bush_empty, 13:well, 14:altar_idle, 15:altar_active, 16:fog_0, 17:fog_1, 18:shelter_0, 19:shelter_1, 20:shelter_2, 21:corpse, 22:grass_flower, 23:blank |
| `villagers.png` | 8x12 | 16x6 | legacy generated sheet (not loaded); same frame order |
| `villagers_hd.png` | 24x32 | 16x6 | walk 0-3, idle 0-1, pray 0-1, sleep, eat, flee 0-1, dead, gather, build, comfort; imported and quantized |
| `wolf.png` | 12x8 | 7 | walk 0-3, attack 0-1, dead |
| `fire.png` | 8x12 | 5 | lit 0-3, unlit |
| `omen.png` | 8x8 | 6 | rotating glyph 0-5 |
| `miracle.png` | 16x16 | 8 | burst 0-7 |
| `punish.png` | 16x16 | 6 | blight 0-5 |
| `icons.png` | 16x16 | 6x2 | omen, dream, small miracle, great miracle, punish, silence; row 0 normal, row 1 disabled |
| `ui_panel.png` | 24x24 | 5 (24x120) | panel bg, button normal, hover, pressed, disabled |
| `light.png` | 64x64 | 1 | dithered stepped circle for the night mask |
| `logo.png` | 160x32 | 1 | title wordmark |
| `icon_512.png` | 512x512 | 1 | app icon (divine asset) |
| `props.png` | 24x28 | 32 (8x4) | 2.5D upright props: tree a/b, rock a/b, bush full/empty, well, altar idle/active, shelter 0-2, corpse, fire lit 0-3, fire unlit, personal home 0-2, obelisk, lantern, bench, fence, planter |
| `tiles.png` rows 3-8 | 8x8 | 48 | ground transitions, one per 4-bit neighbour mask: 16 dirt-with-grass, 32 water-with-bank (two animation phases) |
| `decor.png` | 16x16 | 10 (4x3) | flat ground detail: tuft, flower, pebbles, mushroom, stump, leaves, bones, puddle, reeds, lily pad |
| `smoke.png` | 8x8 | 3 | chimney smoke above finished homes |
| `canopy_shadow.png` | 32x16 | 1 | soft dithered shadow under tree canopies |
| `vignette.png` | 320x240 | 1 | dithered corner darkening for the valley |
| `title_bg.png` | 480x270 | 1 | title screen background (neural web, horizon, stars) |
| `shadow.png` | 12x5 | 1 | baked ground shadow under characters |

Villager rows are variants V0..V5, told apart by hood/hair silhouette as well
as robe colour. The loaded HD atlas uses 24x32 cells with the feet on row 31;
the legacy generated sheet uses 8x12 cells with the feet on row 11. Source
art: `tools/art_source/villagers_grid.jpg` (6 variants x 5 poses).

## Audio (`audio/`, 16-bit mono, 22050 Hz)
| File | Length | Use |
|---|---|---|
| `wind_loop.wav` | 4.0 s | seamless ambience |
| `fire_loop.wav` | 3.0 s | seamless campfire |
| `bell.wav` | 2.6 s | divine acts |
| `howl.wav` | 2.4 s | wolf |
| `death.wav` | 1.3 s | villager death |
| `ui_click.wav` | 0.07 s | UI |

## Font
`font/Silkscreen-Regular.ttf`, Silkscreen by Jason Kottke, SIL Open Font
License 1.1 (`font/OFL.txt`, fetched unmodified from google/fonts).

## Preview
`preview.png` is the designed contact sheet (sections, labels, 2.5D props).
`preview_readability.png` shows every sprite at readable scale on grass and on
the night background, which is the readability check for Prompt 1.
