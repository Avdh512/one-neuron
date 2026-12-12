#!/usr/bin/env python3
"""Build One Neuron's tiles.png + villagers.png + wolf.png from committed sources.

Sources:
- Mini Roguelike 8x8 sheet (CC0, assets/source/miniroguelike-8x8.png):
  trees, rocks, well, altar shrine, shelter props, wolf, villager variants.
- Legacy 8x8 cells (assets/source/legacy/): grass, dirt, water, fog, corpse
  ground bases from the previous sheet.

Atlas layout is unchanged (tiles 64x24 @8px, villagers 104x72 @8x12 cells,
wolf 84x8 @12x8 frames) so sim/view code needs no remapping. Villager and
wolf sprites are single poses repeated across frames; the 3D view bobs them
while walking. Other sheets (fire, omen, miracle, punish, icons, light,
logo, ui_panel, icon_512) and all audio are committed adopted assets and
are not regenerated here. Deterministic: no randomness.
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
LEG = os.path.join(A, "source", "legacy")
MINI = Image.open(os.path.join(A, "source", "miniroguelike-8x8.png")).convert("RGBA")

def mini_cell(idx):
    return MINI.crop(((idx % 16) * 8, (idx // 16) * 8, (idx % 16) * 8 + 8, (idx // 16) * 8 + 8))

def legacy_cell(name):
    return Image.open(os.path.join(LEG, name + ".png")).convert("RGBA")

# Atlas index -> cell image (layout matches sim/world.gd tile constants).
TILE_MAP = {
    0: legacy_cell("grass1"), 1: legacy_cell("grass2"), 2: legacy_cell("grass3"),
    3: legacy_cell("dirt1"), 4: legacy_cell("dirt2"),
    5: legacy_cell("water1"), 6: legacy_cell("water2"),
    7: mini_cell(40), 8: mini_cell(41),          # rocks
    9: mini_cell(68), 10: mini_cell(70),         # trees: round, pine
    11: mini_cell(69), 12: mini_cell(58),        # berry bush full / picked tuft
    13: mini_cell(17),                           # stone well
    14: mini_cell(57), 15: mini_cell(57),        # altar shrine (active tinted in view)
    16: legacy_cell("fog1"), 17: legacy_cell("fog2"),
    18: mini_cell(53), 19: mini_cell(55), 20: mini_cell(36),  # shelter: crate, table, door
    21: legacy_cell("corpse"),
    22: legacy_cell("grass_dark"), 23: legacy_cell("dirt_dark"),
}

def build_tiles():
    sheet = Image.new("RGBA", (64, 24), (0, 0, 0, 0))
    for idx, cell in TILE_MAP.items():
        sheet.paste(cell, ((idx % 8) * 8, (idx // 8) * 8), cell)
    path = os.path.join(A, "tiles.png")
    sheet.save(path, optimize=False)
    print("tiles.png", sheet.size, os.path.getsize(path))

CHAR_CELLS = [144, 146, 148, 152, 154, 156]  # V0..V5 distinct front-facing villagers

def build_villagers():
    sheet = Image.new("RGBA", (104, 72), (0, 0, 0, 0))
    for v, idx in enumerate(CHAR_CELLS):
        cell = mini_cell(idx)
        for c in range(13):
            # 8x8 sprite anchored to the feet of the 8x12 cell.
            sheet.paste(cell, (c * 8, v * 12 + 4), cell)
    path = os.path.join(A, "villagers.png")
    sheet.save(path, optimize=False)
    print("villagers.png", sheet.size, os.path.getsize(path))

def build_wolf():
    sheet = Image.new("RGBA", (84, 8), (0, 0, 0, 0))
    cell = mini_cell(21)  # quadruped, side profile
    for c in range(7):
        sheet.paste(cell, (c * 12 + 2, 0), cell)
    path = os.path.join(A, "wolf.png")
    sheet.save(path, optimize=False)
    print("wolf.png", sheet.size, os.path.getsize(path))

def write_manifest():
    lines = [
        "# Asset manifest",
        "",
        "`tiles.png`, `villagers.png` and `wolf.png` are built by `tools/make_assets.py`",
        "from committed sources in `assets/source/` (Mini Roguelike 8x8 CC0 sheet +",
        "legacy ground cells). All other sheets are committed adopted assets",
        "(see `screenshots/assets_preview.png`).",
        "",
    ]
    for name in sorted(os.listdir(A)):
        if name.endswith(".png") and os.path.isfile(os.path.join(A, name)):
            im = Image.open(os.path.join(A, name))
            lines.append(f"- `{name}` {im.width}x{im.height}")
    lines.append("- `audio/*.wav` — 16-bit mono 22050 Hz loops/one-shots")
    lines.append("- `font/Silkscreen-Regular.ttf` + `font/OFL.txt` — Silkscreen (SIL OFL 1.1)")
    lines.append("- `source/miniroguelike-8x8.png` + `source/MiniRoguelike-CC0.txt` — CC0 source sheet")
    lines.append("- `source/legacy/*.png` — grass/dirt/water/fog/corpse ground cells")
    with open(os.path.join(A, "MANIFEST.md"), "w", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    print("MANIFEST.md rewritten")

if __name__ == "__main__":
    build_tiles()
    build_villagers()
    build_wolf()
    write_manifest()
