# Design pass

Screens captured from the built game at 480×270 (shown at 2× = 960×540) and one
1920×1080 upscale of the same integer-scaled frame:

| Screen | File |
|---|---|
| Title | `docs/title.png` (960×540) |
| Game, day 1 | `docs/screenshot.png` (960×540) |
| Game, night (see `build/night.png` while developing) | — |
| Pause | `docs/pause.png` (960×540) |
| End | `docs/end.png` (960×540) |
| Game at 4× | `docs/screenshot_1920.png` (1920×1080) |

## Round 1 — what was wrong

1. **The world drew over the pause menu.** Props and villagers had `z_index`
   1–5 in the same canvas layer as the HUD, so trees appeared on top of the
   pause buttons. Fixed by moving the HUD into a `CanvasLayer` (layer 1) and
   keeping the `WorldView` in the root.
2. **Every tile except grass, dirt and water rendered black.** The tile atlas
   used sheet indices as atlas coordinates; anything past column 7 was invalid.
   Fixed by converting indices to `(i % 8, i / 8)`.
3. **Stretched noise blobs in the side panel.** The nine-patch panel cell had
   random dark pixels that became 6×10 px blocks when stretched to 160×270.
   The panel cell is now a clean plate; the button cells keep their grain.
4. **Panel text collided.** `HUNGER` ran under its feature bar, and the weight
   readout touched the value column. Labels were shortened (`HUNGR`, `MIRC`,
   `TRST`, `CHAR`), the feature bar moved to x=34 and the weight bar to x=92.
5. **The seed field was invisible on the title.** The LineEdit had no border;
   the theme now gives it a 1 px stone border on a dark fill.
6. **The valley was a wall of trees.** 24 % forest plus 2.5D canopies hid the
   map. Forest density is 13 % and the plaza has a cleared ring.
7. **The pause screen never showed the seed.** The label was built before
   `start()` and never updated; it now refreshes when the run starts.

## Round 2 — after the fixes

Re-captured every screen. Hierarchy: the eye lands on the fire and the
villagers at the plaza, the action bar is the second read, the panel third.
Spacing follows an 8 px rhythm (rows 8–9 px, panel gutters 5 px, action bar
30 px tall). Text is `#d9d4c7` on `#2a2438` (contrast ≈ 9:1) and `#7d7a86` for
secondary text (≈ 4.6:1). Disabled acts are hatched, dimmed *and* named in the
status line, so state never depends on colour. Touch targets: action bar
53×30 base (≈ 53 CSS px at 1.75× fractional scaling), pause buttons 140×24
(≈ 42 CSS px — one pixel under the 44 px guideline at 1.75×).

## What remains

- Pause buttons are 24 px tall; at small fractional scales they fall just
  under the 44 CSS px touch guideline. They should be 26–28 px.
- The log is clipped to 30 characters per line. Longer lines end in `..`
  instead of wrapping.
- The night mask's fire glow is generous (64 px texture); at dusk the valley
  reads darker than at night around the plaza.
- No phone-landscape capture was possible in this environment. The layout is
  fixed at 480×270 with fractional scaling below 2×, and the rotate screen is
  implemented but untested on a device.
- The ninth tile cell and the last props cells are blank; the sheet reserves
  room for more decoration.
