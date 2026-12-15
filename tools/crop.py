import sys
from PIL import Image
# usage: crop.py in out x y w h [zoom]   (coords in 1152x648 display space)
src, out = sys.argv[1], sys.argv[2]
x, y, w, h = [float(v) for v in sys.argv[3:7]]
zoom = float(sys.argv[7]) if len(sys.argv) > 7 else 2.0
im = Image.open(src)
k = im.size[0] / 1152.0
box = (int(x * k), int(y * k), int((x + w) * k), int((y + h) * k))
c = im.crop(box)
c = c.resize((int(w * zoom), int(h * zoom)), Image.NEAREST)
c.save(out)
print('saved', out, c.size)
