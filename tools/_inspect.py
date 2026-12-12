import os, zipfile
from PIL import Image, ImageDraw

BASE = r"C:\Users\avdh\AppData\Local\Temp\opencode\kenney"
for slug in ["tiny-town", "tiny-dungeon"]:
    dest = os.path.join(BASE, slug)
    os.makedirs(dest, exist_ok=True)
    with zipfile.ZipFile(os.path.join(BASE, slug + ".zip")) as z:
        z.extractall(dest)
    print(slug, "extracted")

def numbered_sheet(tile_files, out, cols=14, scale=3, label_h=14):
    rows = (len(tile_files) + cols - 1) // cols
    W = cols * (16 * scale + 4) + 4
    H = rows * (16 * scale + label_h + 4) + 4
    img = Image.new("RGBA", (W, H), (40, 44, 40, 255))
    d = ImageDraw.Draw(img)
    for i, f in enumerate(tile_files):
        t = Image.open(f).convert("RGBA").resize((16 * scale, 16 * scale), Image.NEAREST)
        x = 4 + (i % cols) * (16 * scale + 4)
        y = 4 + (i // cols) * (16 * scale + label_h + 4)
        img.paste(t, (x, y), t)
        d.text((x + 2, y + 16 * scale + 2), str(i), fill=(255, 255, 0, 255))
    img.save(out)
    print(out, img.size, "tiles:", len(tile_files))

tt = sorted(os.path.join(BASE, "tiny-town", "Tiles", f) for f in os.listdir(os.path.join(BASE, "tiny-town", "Tiles")) if f.endswith(".png"))
numbered_sheet(tt, os.path.join(BASE, "town_tiles_numbered.png"))
td = sorted(os.path.join(BASE, "tiny-dungeon", "Tiles", f) for f in os.listdir(os.path.join(BASE, "tiny-dungeon", "Tiles")) if f.endswith(".png"))
numbered_sheet(td, os.path.join(BASE, "dungeon_tiles_numbered.png"))
# tilemap info
for p in [os.path.join(BASE, "tiny-town", "Tilemap", "tilemap.png"), os.path.join(BASE, "tiny-town", "Tilemap", "tilemap_packed.png"), os.path.join(BASE, "tiny-town", "Preview.png")]:
    if os.path.exists(p):
        print(p, Image.open(p).size)
txt = os.path.join(BASE, "tiny-town", "Tilesheet.txt")
if os.path.exists(txt):
    print(open(txt).read()[:500])
