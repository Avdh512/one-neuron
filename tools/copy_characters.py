"""Copy the CC0 character models the game uses into assets/models/characters/.

Source: KayKit Adventurers Character Pack 1.0 (CC0 1.0), Kay Lousberg.
https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0
"""
import os, shutil, sys

SRC = r"C:\Users\avdh\AppData\Local\Temp\opencode\oneuron3d\adventurers\KayKit-Character-Pack-Adventures-1.0-main\addons\kaykit_character_pack_adventures"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, "assets", "models", "characters")
os.makedirs(DST, exist_ok=True)

WANTED = ["Barbarian.glb", "Knight.glb", "Mage.glb", "Rogue.glb", "Rogue_Hooded.glb"]
for name in WANTED:
    src = os.path.join(SRC, "Characters", "gltf", name)
    if not os.path.exists(src):
        print("MISSING", src); sys.exit(1)
    shutil.copy(src, os.path.join(DST, name))
    print("copied", name, round(os.path.getsize(src) / 1024), "KB")

lic = os.path.join(SRC, "LICENSE.txt")
if os.path.exists(lic):
    shutil.copy(lic, os.path.join(ROOT, "assets", "models", "KAYKIT-CC0-LICENSE.txt"))
    print("license copied")
