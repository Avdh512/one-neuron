# Credits

- **Engine:** Godot 4.7.2 stable (MIT), https://godotengine.org
- **Characters:** KayKit Adventurers Character Pack 1.0 by Kay Lousberg — **CC0 1.0**
  https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0
  (license text: `assets/models/KAYKIT-CC0-LICENSE.txt`). The pack is trimmed to the
  clips the game uses by `tools/trim_glb.py`.
- **Props:** Kenney Nature Kit, Survival Kit and Fantasy Town Kit — **CC0 1.0**
  https://kenney.nl/assets (campfire, tent, fence, fountain-well, statue altar,
  lantern, and the reference models behind the procedural forest).
- **Audio:** committed WAVs from the supplied asset sheet (`assets/audio/`).
- **Font:** Silkscreen by Jason Kottke / The Silkscreen Project — **SIL OFL 1.1**
  (`assets/font/OFL.txt`).
- **Tiles/2D sheets:** Mini Roguelike 8x8 (CC0) plus legacy cells, used by
  `tools/make_assets.py` for the 2D fallback sheets (`assets/source/`).

## Not included — needs a manual download

- **Wolf (Quaternius Ultimate Animated Animals, CC0)**
  https://quaternius.com/packs/ultimateanimatedanimals.html
  The site exposes no direct file URL; downloading needs a browser click.
  Drop the wolf GLB into `assets_raw/` (any name containing "wolf") and tell me;
  until then the wolves are a primitive low-poly placeholder.

## Design-skill notes

Principles from the `impeccable` and `ui-ux-pro-max` projects were used to
critique spacing, hierarchy and contrast. No web code was pasted into the game;
the palette and font above take precedence.
