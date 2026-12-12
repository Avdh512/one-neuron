# Credits

- **Engine:** Godot 4.7.2 stable (MIT License), https://godotengine.org
- **Font:** Silkscreen (Regular) by Jason Kottke / The Silkscreen Project,
  licensed under the SIL Open Font License 1.1 — see `assets/font/OFL.txt`.
  Downloaded from the Google Fonts repository.
- **Art (tiles, villagers, wolf):** Mini Roguelike 8x8 Tiles from
  OpenGameArt (CC0 1.0, https://opengameart.org/content/mini-roguelike-8x8-tiles);
  source sheet committed at `assets/source/miniroguelike-8x8.png`, see
  `assets/source/MiniRoguelike-CC0.txt`. Kenney's CC0 Tiny Town/Tiny Dungeon
  were evaluated first but their 16px art muddies at this game's 8px tile
  scale, so they are not used.
- **Art (fire, effects, icons, logo, UI) and audio:** adopted sprite sheets
  supplied with the project (see `screenshots/assets_preview.png`);
  `tools/make_assets.py` (Python 3 + Pillow) rebuilds tiles/villagers/wolf
  deterministically from the committed sources.
- **Design-skill notes** (principles only, no code imported): hierarchy,
  spacing, contrast, states, accessibility and motion guidance from the
  `impeccable` and `ui-ux-pro-max` skill projects was used to critique the
  loading/HUD layout. Their web styles were not pasted into the game; the
  game's 16-color palette and Silkscreen font override any skill suggestion,
  per the project prompts.
- **Game code:** written for this project (see README).
