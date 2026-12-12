"""Copy the CC0 scenery models used by One Neuron into assets/models/.

Source: Kenney Nature Kit + Survival Kit + Fantasy Town Kit (all CC0 1.0).
Only the files the game instances are copied so repo and web export stay small.
"""
import os, shutil

BASE = r"C:\Users\avdh\AppData\Local\Temp\opencode\kenney3d"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, "assets", "models")
os.makedirs(DST, exist_ok=True)

NATURE = os.path.join(BASE, "nature-kit", "Models", "GLTF format")
SURVIVAL = os.path.join(BASE, "survival-kit", "Models", "GLB format")
TOWN = os.path.join(BASE, "fantasy-town-kit", "Models", "GLB format")

COPIES = [
    (NATURE, "tree_pineRoundA.glb", "tree_pine.glb"),
    (NATURE, "tree_default.glb", "tree_round.glb"),
    (NATURE, "rock_largeA.glb", "rock.glb"),
    (NATURE, "rock_smallA.glb", "rock_small.glb"),
    (NATURE, "plant_bush.glb", "bush.glb"),
    (NATURE, "grass_large.glb", "grass.glb"),
    (NATURE, "mushroom_red.glb", "mushroom.glb"),
    (NATURE, "statue_column.glb", "altar.glb"),
    (NATURE, "statue_head.glb", "altar_top.glb"),
    (SURVIVAL, "campfire.glb", "campfire.glb"),
    (SURVIVAL, "tent-canvas.glb", "tent.glb"),
    (SURVIVAL, "fence.glb", "fence.glb"),
    (TOWN, "fountain-round.glb", "well.glb"),
    (TOWN, "lantern.glb", "lantern.glb"),
]

for src_dir, src_name, dst_name in COPIES:
    src = os.path.join(src_dir, src_name)
    if not os.path.exists(src):
        print("MISSING", src)
        continue
    shutil.copy(src, os.path.join(DST, dst_name))
    print("copied", dst_name, round(os.path.getsize(src) / 1024, 1), "KB")
