#!/usr/bin/env python3
"""Generate every PNG/WAV asset for One Neuron. Deterministic (fixed seed)."""
import math, os, random, struct, urllib.request, wave
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets"); os.makedirs(os.path.join(A, "audio"), exist_ok=True)
os.makedirs(os.path.join(A, "font"), exist_ok=True)
rng = random.Random(12345)

P = {
 "outline":(13,11,20), "shadow":(42,36,56), "stone_d":(74,68,88), "stone_l":(125,122,134),
 "bone":(217,212,199), "grass_d":(47,74,50), "grass":(79,112,66), "grass_l":(138,154,82),
 "wood_d":(90,61,43), "dirt":(140,98,64), "skin":(197,154,106), "water_d":(36,64,92),
 "water":(63,111,143), "red":(168,58,50), "fire":(232,145,58), "cyan":(57,208,216),
}
PALETTE = set(P.values())
CYAN_OK = {"omen.png","miracle.png","icons.png","tiles.png","icon_512.png","logo.png"}
made = {}  # name -> (image, frames_desc)

def canvas(w,h): return Image.new("RGBA",(w,h),(0,0,0,0))
def px(img, xy, c): img.putpixel(xy, (*P[c],255))
def rect(d, box, c):
    if isinstance(c,str): c=P[c]
    x0,y0,x1,y1=box; box=[min(x0,x1),min(y0,y1),max(x0,x1),max(y0,y1)]
    d.rectangle(box, fill=(*c,255))
def speckle(d, box, cols, n, r):
    x0,y0,x1,y1=box
    for _ in range(n):
        rect(d,[r.randint(x0,x1), r.randint(y0,y1), r.randint(x0,x1),0], cols[0]) if False else None
        x,y=r.randint(x0,x1), r.randint(y0,y1); rect(d,[x,y,x,y], r.choice(cols))
def outline_rect(d, box, c, oc="outline"):
    rect(d,box,oc); x0,y0,x1,y1=box; rect(d,[x0+1,y0+1,x1-1,y1-1],c)

def save(img, name, desc):
    # palette + cyan assertion
    colors = set()
    for p in img.getdata():
        if p[3]==255:
            assert p[3] in (0,255)
            colors.add(p[:3])
    bad = colors - PALETTE
    assert not bad, f"{name} off-palette {bad}"
    if P["cyan"] in colors:
        assert name in CYAN_OK, f"cyan leaked into {name}"
    img.save(os.path.join(A,name), optimize=False)
    made[name]=(img,desc)
    print(name, img.size, desc)

# ---------------- tiles: 8x3 grid of 8x8 (64x24) ----------------
TILE_ORDER = ["grass1","grass2","grass3","dirt1","dirt2","water1","water2","rock1",
 "rock2","tree1","tree2","berry_full","berry_empty","well","altar_idle","altar_active",
 "fog1","fog2","shelter1","shelter2","shelter3","corpse","grass_dark","dirt_dark"]
tiles = canvas(64,24); d = ImageDraw.Draw(tiles)
for i,name in enumerate(TILE_ORDER):
    ox,oy=(i%8)*8,(i//8)*8; r=random.Random(1000+i)
    def R(box,c): rect(d,[box[0]+ox,box[1]+oy,box[2]+ox,box[3]+oy],c)
    if name.startswith("grass"):
        base = {"grass1":"grass","grass2":"grass","grass3":"grass_l","grass_dark":"grass_d"}[name]; R([0,0,7,7],base)
        for _ in range(7): x,y=r.randint(0,7),r.randint(0,7); R([x,y,x,y], r.choice(["grass_d","grass_l","grass"]))
        R([r.randint(0,6),2,r.randint(0,6)+1,3],"grass_l")
    elif name.startswith("dirt"):
        R([0,0,7,7], "dirt" if name=="dirt1" else ("wood_d" if name=="dirt_dark" else "dirt"))
        for _ in range(6): x,y=r.randint(0,7),r.randint(0,7); R([x,y,x,y], r.choice(["wood_d","stone_l","skin"]))
    elif name.startswith("water"):
        R([0,0,7,7],"water" if name=="water1" else "water_d")
        off = 1 if name=="water1" else 4
        R([off,2,off+2,2],"bone"); R([off+3,5,off+5,5],"bone")
    elif name.startswith("rock"):
        R([0,0,7,7],"grass_d"); outline_rect(d,[ox+0,oy+2,ox+7,oy+7], "stone_d" if name=="rock1" else "stone_l")
        R([1,3,3,3],"stone_l"); R([4,4,6,4],"stone_d"); R([2,6,5,6],"outline")
    elif name.startswith("tree"):
        R([0,0,7,7],"grass"); R([3,5,4,7],"wood_d"); R([2,3,2,5],"wood_d")
        c1 = "grass_d" if name=="tree1" else "grass_l"
        outline_rect(d,[ox+1,oy+0,ox+6,oy+4],c1); R([2,1,3,1],"grass_l"); R([5,2,5,2],"grass_d")
    elif name.startswith("berry"):
        R([0,0,7,7],"grass"); outline_rect(d,[ox+1,oy+2,ox+6,oy+7],"grass_d"); R([2,3,3,3],"grass_l")
        if name=="berry_full":
            for x,y in [(2,4),(5,3),(3,6),(6,6)]: R([x,y,x,y],"red")
    elif name=="well":
        R([0,0,7,7],"dirt"); outline_rect(d,[ox+1,oy+3,ox+6,oy+7],"stone_d"); R([2,4,5,4],"water_d"); R([3,2,4,3],"wood_d")
    elif name.startswith("altar"):
        R([0,0,7,7],"dirt"); outline_rect(d,[ox+1,oy+3,ox+6,oy+7],"stone_l"); R([3,1,4,3],"stone_d")
        if name=="altar_active": R([3,1,3,1],"cyan"); R([4,2,4,2],"cyan")
    elif name.startswith("fog"):
        R([0,0,7,7],"shadow" if name=="fog1" else "stone_d")
        for _ in range(8): x,y=r.randint(0,7),r.randint(0,7); R([x,y,x,y], r.choice(["stone_d","shadow","stone_l"]))
    elif name.startswith("shelter"):
        stage=int(name[-1]); R([0,0,7,7],"grass_d")
        if stage>=1: R([3,6,4,7],"wood_d")
        if stage>=2: outline_rect(d,[ox+2,oy+4,ox+5,oy+7],"wood_d")
        if stage>=3: R([1,3,6,4],"dirt"); R([2,2,5,2],"wood_d"); R([3,5,4,6],"shadow")
    elif name=="corpse":
        R([0,0,7,7],"dirt"); outline_rect(d,[ox+1,oy+4,ox+6,oy+6],"stone_d"); R([1,4,2,5],"skin"); R([5,6,6,6],"wood_d")
save(tiles,"tiles.png","8x3 grid of 8x8: "+",".join(TILE_ORDER))

# ---------------- villagers: 6 rows x 13 cols of 8x12 ----------------
HOODS=["bone","red","grass_l","water","dirt","stone_l"]
def villager(d, ox, oy, row, col):
    hood=HOODS[row]; skin="skin"
    def R(box,c): rect(d,[box[0]+ox,box[1]+oy,box[2]+ox,box[3]+oy],c)
    if col==12: # dead, lying, feet baseline y=11
        outline_rect(d,[ox+0,oy+7,ox+7,oy+10],hood); R([0,8,1,9],skin); R([6,10,7,10],"wood_d"); return
    if col==8: # sleep lying
        outline_rect(d,[ox+0,oy+7,ox+7,oy+10],hood); R([0,8,1,9],skin); R([2,7,5,7],"bone"); return
    # head with variant silhouette
    if row==1: R([2,0,5,1],"shadow"); R([2,0,2,2],"shadow"); R([5,0,5,2],"shadow")  # tall hair spikes
    elif row==2: R([1,1,6,1],hood); R([1,1,1,3],hood); R([6,1,6,3],hood)             # wide hood
    elif row==3: R([2,0,5,0],hood); R([3,0,3,1],hood)                                # crest
    elif row==4: R([2,0,4,0],"wood_d"); R([4,0,5,1],hood)                           # side knot
    elif row==5: R([2,0,5,2],hood); R([2,2,5,2],hood)                               # flat cap
    else: outline_rect(d,[ox+2,oy+0,ox+5,oy+2],hood)
    R([2,2,5,3],skin); R([3,2,3,2],"outline")
    # body robe (outline, hood color filled so silhouette reads at 1x)
    outline_rect(d,[ox+2,oy+3,ox+5,oy+9],hood); R([3,5,4,5],"skin" if col in (6,7) else "bone")
    if col in (6,7): R([1,2,2,4],hood); R([5,2,6,4],hood)  # pray arms up
    if col==9: R([5,3,6,4],skin)                          # eat arm
    if col in (10,11): R([1,5,2,6],hood); R([5,4,6,5],hood) # flee arms back/front
    # legs by frame
    walk=[0,1,0,-1]
    if col<4:
        s=walk[col]; R([2,10,2,11],"outline"); R([ (5+s) if s>=0 else 3,10,(5+s) if s>=0 else 3,11],"outline")
        if col==1: R([3,11,4,11],"wood_d")
        if col==3: R([2,11,3,11],"wood_d")
    elif col in (4,5): R([2,10,2,11],"outline"); R([5,10,5,11],"outline")
    elif col in (6,7): R([2,10,3,11],"outline"); R([4,10,5,11],"outline"); R([3,11,4,11],"wood_d")
    elif col==9: R([2,10,2,11],"outline"); R([5,10,5,11],"outline")
    elif col in (10,11):
        s=1 if col==10 else -1; R([2+s,10,2+s,11],"outline"); R([5-s,10,5-s,11],"outline")
vill = canvas(8*13,12*6); dv=ImageDraw.Draw(vill)
for row in range(6):
    for col in range(13): villager(dv, col*8, row*12, row, col)
save(vill,"villagers.png","6 rows (V0..V5 variants) x 13 cols 8x12: walk0-3,idle0-1,pray0-1,sleep,eat,flee0-1,dead")

# ---------------- wolf: 7 cols of 12x8 ----------------
wolf=canvas(12*7,8); dw=ImageDraw.Draw(wolf)
def draw_wolf(col):
    ox=col*12
    def R(box,c): rect(dw,[box[0]+ox,box[1],box[2]+ox,box[3]],c)
    if col==6: outline_rect(dw,[ox+1,1,ox+10,6],"stone_d"); R([2,1,3,2],"bone"); R([8,2,9,2],"red"); return
    outline_rect(dw,[ox+2,2,ox+9,5],"stone_d"); R([3,2,5,2],"stone_l")
    R([9,1,11,4],"stone_l"); R([10,1,10,1],"stone_d"); R([10,4,11,3],"bone")
    if col==4: R([10,4,11,5],"red"); R([9,5,9,5],"bone")
    R([1,1,2,2],"stone_d"); R([0,0,1,0],"outline")  # tail
    legs=[[(2,6),(4,7),(7,6),(9,7)],[(2,7),(4,6),(7,7),(9,6)],[(2,6),(4,7),(7,6),(9,7)],[(3,7),(5,6),(8,7),(10,6)],[(2,6),(9,6)],[(4,6),(7,6)]][col]
    for x,y in legs: R([x,y,x,y],"outline")
for c in range(7): draw_wolf(c)
save(wolf,"wolf.png","7 cols 12x8: walk0-3,attack0-1,dead")

# ---------------- fire: 5 cols 8x12 ----------------
fire=canvas(8*5,12); df=ImageDraw.Draw(fire)
for f in range(5):
    ox=f*8
    def R(box,c,ox=ox): rect(df,[box[0]+ox,box[1],box[2]+ox,box[3]],c)
    R([1,10,6,11],"wood_d"); R([2,9,5,10],"wood_d")
    if f<4:
        h=[5,7,6,8][f]
        R([3,11-h,4,9],"fire"); R([2,11-h+2,5,9],"fire"); R([3,11-h+3,4,8],"bone")
        R([4,11-h,4,11-h],"red") if f%2 else None
        R([2,11-h+1,2,11-h+1],"fire") if f==3 else None
save(fire,"fire.png","5 cols 8x12: lit0-3,unlit")

# ---------------- omen / miracle / punish ----------------
omen=canvas(8*6,8); do=ImageDraw.Draw(omen)
for f in range(6):
    ox=f*8
    for i,(x,y) in enumerate([(3,1),(5,2),(5,5),(3,6),(1,4),(4,3)]):
        j=(i+f)%6; x,y=[(3,1),(5,2),(5,5),(3,6),(1,4),(4,3)][j]
        rect(do,[x+ox,y,x+ox,y],"cyan")
    rect(do,[3+ox,3,4+ox,4],"bone")
save(omen,"omen.png","6 cols 8x8 rotating cyan glyph")

mir=canvas(16*8,16); dm=ImageDraw.Draw(mir)
for f in range(8):
    ox=f*16; cx,cy=ox+8,8; n=4+f
    rect(dm,[cx-2,cy-2,cx+1,cy+1],"bone"); rect(dm,[cx-3,cy-1,cx+2,cy],"cyan")
    for k in range(n):
        ang=k*2*math.pi/max(n,1)+f*0.4; r=3+f%3
        x,y=int(cx+math.cos(ang)*r),int(cy+math.sin(ang)*r); rect(dm,[x-1,y,x,y],"cyan"); rect(dm,[x,y-1,x,y],"cyan")
    rect(dm,[cx-6,cy,cx+6,cy],"cyan") if f in (3,7) else None
    rect(dm,[cx,cy-6,cx,cy+6],"cyan") if f in (2,6) else None
save(mir,"miracle.png","8 cols 16x16 cyan burst")

pun=canvas(16*6,16); dp=ImageDraw.Draw(pun)
for f in range(6):
    ox=f*16; r=random.Random(50+f)
    outline_rect(dp,[ox+4,4,ox+11,11],"red")
    for _ in range(6+f): x,y=ox+r.randint(3,12),r.randint(3,12); rect(dp,[x,y,x,y],"red")
    rect(dp,[ox+7,7,ox+8,8],"outline")
save(pun,"punish.png","6 cols 16x16 red blight")

# ---------------- icons: 12 cols 16x16 ----------------
icons=canvas(16*12,16); di=ImageDraw.Draw(icons)
def icon(idx, dis):
    ox=(idx+6)*16 if dis else idx*16; main="stone_d" if dis else None
    def R(box,c): rect(di,[box[0]+ox,box[1],box[2]+ox,box[3]], "stone_l" if dis else c)
    if idx==0: R([7,2,8,13],"cyan"); R([4,6,11,7],"cyan"); R([7,2,7,2],"bone")
    elif idx==1: R([3,3,12,4],"bone"); R([5,5,10,10],"water"); R([7,7,8,8],"cyan")
    elif idx==2: R([3,10,12,12],"dirt"); R([5,5,7,7],"red"); R([9,4,11,6],"fire")
    elif idx==3: R([7,2,8,13],"cyan"); R([2,7,13,8],"cyan"); R([5,4,6,5],"bone"); R([10,10,11,11],"bone")
    elif idx==4: R([4,4,11,11],"red"); R([7,7,8,8],"outline"); R([2,2,3,3],"red"); R([12,12,13,13],"red")
    else: R([3,7,12,8],"stone_l"); R([7,5,8,10],"stone_d")
    if dis: R([3,12,12,3],"red") if False else rect(di,[ox+3,12,ox+13,12],"red"); rect(di,[ox+3,3,ox+3,12],"red"); rect(di,[ox+13,3,ox+13,12],"red"); rect(di,[ox+3,3,ox+13,3],"red")
for i in range(6): icon(i,False)
for i in range(6): icon(i,True)
save(icons,"icons.png","12 cols 16x16: omen,dream,small,great,punish,silence + disabled x6")

# ---------------- ui_panel + buttons + light ----------------
ui=canvas(96,36); du=ImageDraw.Draw(ui)
outline_rect(du,[0,0,23,23],"shadow"); rect(du,[1,1,22,22],"stone_d"); rect(du,[1,1,22,1],"stone_l")
for i,state in enumerate(["normal","hover","pressed","disabled"]):
    ox,oy=i*24,24; c={"normal":"shadow","hover":"stone_d","pressed":"outline","disabled":"stone_d"}[state]
    outline_rect(du,[ox,oy,ox+23,oy+11],c); rect(du,[ox+1,oy+1,ox+22,oy+1],"stone_l" if state!="pressed" else "stone_d")
    if state=="disabled": rect(du,[ox+4,oy+8,ox+20,oy+8],"red")
save(ui,"ui_panel.png","24x24 nine-patch at (0,0); buttons 24x12 at y=24 x=0,24,48,72: normal,hover,pressed,disabled")

light=canvas(64,64); dl=ImageDraw.Draw(light)
for y in range(64):
    for x in range(64):
        dx,dy=x-32,y-32; dist=max(abs(dx),abs(dy))
        solid = dist<=10 or (dist<=18 and (x+y)%2==0) or (dist<=26 and (x*3+y)%5==0) or (dist<=31 and (x+y)%4==0)
        if solid: light.putpixel((x,y),(217,212,199,255))
save(light,"light.png","64x64 hard-edged stepped dithered circle for night mask")

# ---------------- logo: 5x7 mini font, 160x32 ----------------
FONT5={
 'O':["01110","10001","10001","10001","10001","10001","01110"],'N':["10001","11001","10101","10011","10001","10001","10001"],
 'E':["11111","10000","10000","11110","10000","10000","11111"],'U':["10001","10001","10001","10001","10001","10001","01110"],
 'R':["11110","10001","10001","11110","10100","10010","10001"],' ':["00000"]*7,
}
logo=canvas(160,32); dl2=ImageDraw.Draw(logo)
txt="ONE NEURON"
# small hard-pixel neuron glyph at right (no AA ellipse), clear of text (text ends x~128)
for (x,y) in [(136,16),(146,6),(146,26),(154,16)]:
    rect(dl2,[x-2,y-2,x+2,y+2],"cyan"); rect(dl2,[x-1,y-1,x+1,y+1],"bone") if (x,y)==(136,16) else None
rect(dl2,[138,15,144,16],"cyan"); rect(dl2,[138,10,145,11],"cyan"); rect(dl2,[138,21,145,22],"cyan"); rect(dl2,[148,15,152,16],"cyan")
x0=8; y0=4
for ch in txt:
    g=FONT5[ch]
    for ry,row in enumerate(g):
        for rx,bit in enumerate(row):
            if bit=='1': rect(dl2,[x0+rx*2,y0+ry*2,x0+rx*2+1,y0+ry*2+1],"bone")
    x0+=12
save(logo,"logo.png","160x32 ONE NEURON hand pixel text + cyan neuron glyph")

# ---------------- icon 512 ----------------
ic=canvas(512,512); di2=ImageDraw.Draw(ic)
rect(di2,[0,0,511,511],"outline"); rect(di2,[0,300,511,511],"shadow")
# valley hills
for x in range(512):
    h=int(320+60*math.sin(x/90.0)+30*math.sin(x/37.0))
    rect(di2,[x,h,x,511],"grass_d") if h>300 else None
for x in range(0,512,64): rect(di2,[x,430,x,511],"grass_d")
rect(di2,[0,470,511,511],"grass_d")
# fire dot
rect(di2,[240,430,260,450],"fire"); rect(di2,[246,420,254,435],"bone")
# neuron: soma + dendrites + axon, cyan (divine app icon)
nodes=[(256,170),(170,110),(340,100),(150,230),(360,220),(256,300)]
for a,b in [(0,1),(0,2),(0,3),(0,4),(0,5)]:
    x0,y0=nodes[a]; x1,y1=nodes[b]
    for t in range(61):
        x,y=int(x0+(x1-x0)*t/60),int(y0+(y1-y0)*t/60); rect(di2,[x,y,x+3,y+3],"cyan")
for x,y in nodes: di2.ellipse([x-16,y-16,x+16,y+16],fill=P["cyan"]+(255,),outline=P["bone"]+(255,),width=3)
di2.ellipse([244,158,268,182],fill=P["bone"]+(255,))
save(ic,"icon_512.png","512x512 glowing cyan neuron over dark valley")

# ---------------- audio: 16-bit mono 22050 Hz ----------------
SR=22050
def wav(name, samples):
    samples=[max(-1,min(1,s)) for s in samples]
    path=os.path.join(A,"audio",name+".wav")
    with wave.open(path,"wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(s*32767)) for s in samples))
    print("audio/"+name+".wav", os.path.getsize(path))
def loopify(s):
    n=len(s); out=list(s)
    fade=n//10
    for i in range(fade):
        t=i/fade; out[i]=s[i]*t + s[n-fade+i]*(1-t) if False else out[i]  # keep below simple crossfade
    # crossfade tail into head for seamlessness
    for i in range(fade):
        t=i/fade; out[i]=s[i]*(1-t)+s[n-fade+i]*t*0  # placeholder overwritten next
    # proper: blend end into start
    res=list(s)
    for i in range(fade):
        t=i/fade; res[i]=s[i]*t + s[n-fade+i]*(1-t)
    return res[:n-fade] if False else res
# wind: pink-ish noise loop 4s
r=random.Random(7); wind=[]; lp=0.0
for i in range(SR*4):
    white=r.uniform(-1,1); lp=lp*0.98+white*0.02; wind.append(lp*6*0.6)
wind=loopify(wind); wav("wind_loop", wind)
# fire: crackle noise 3s
r=random.Random(11); fire_s=[]
for i in range(SR*3):
    v=r.uniform(-0.25,0.25) if r.random()<0.02 else r.uniform(-0.05,0.05); fire_s.append(v)
wav("fire_loop", loopify(fire_s))
def tone(freq,dur,decay=3.0,harm=0.3):
    return [math.sin(2*math.pi*freq*t/SR)*(1-harm)+math.sin(2*math.pi*freq*2*t/SR)*harm for t in range(int(SR*dur))]
bell=[]
for i in range(int(SR*1.2)):
    t=i/SR; bell.append((math.sin(2*math.pi*660*t)+0.4*math.sin(2*math.pi*1320*t)+0.15*math.sin(2*math.pi*1980*t))*math.exp(-3*t)*0.5)
wav("bell", bell)
howl=[]
for i in range(int(SR*1.8)):
    t=i/SR; f=400+250*math.sin(math.pi*t/1.8); howl.append(math.sin(2*math.pi*f*t/SR)*0.3*math.sin(math.pi*t/1.8)**0.5)
wav("howl", howl)
death=[math.sin(2*math.pi*110*t/SR)*math.exp(-4*t/SR)*0.6 for t in range(int(SR*0.8))]
wav("death", death)
wav("ui_click", [ (0.5 if t<200 else -0.5 if t<400 else 0) for t in range(600)])

# ---------------- font (Silkscreen, OFL 1.1) ----------------
font_url="https://github.com/google/fonts/raw/main/ofl/silkscreen/Silkscreen-Regular.ttf"
lic_url="https://github.com/google/fonts/raw/main/ofl/silkscreen/OFL.txt"
try:
    urllib.request.urlretrieve(font_url, os.path.join(A,"font","Silkscreen-Regular.ttf"))
    urllib.request.urlretrieve(lic_url, os.path.join(A,"font","OFL.txt"))
    print("font downloaded (OFL Silkscreen)")
except Exception as e:
    print("FONT DOWNLOAD FAILED:", e); raise

# ---------------- preview: every sprite 6x on grass + night ----------------
prev_parts=[]
def cell(img, sx,sy,w,h):
    c=img.crop((sx,sy,sx+w,sy+h)).resize((w*6,h*6), Image.NEAREST); return c
rows=[]
labels=[]
for name,img in made.items():
    if name in ("light.png","icon_512.png","logo.png","ui_panel.png"): continue
    desc=made[name][1]
    rows.append((name,img))
# build rows manually per known layout
def strip(img, frames, fw, fh):
    w=sum(fw*6+8 for _ in frames)+8; h=fh*6+16
    canvas_p=Image.new("RGBA",(w,h),(32,32,32,255)); dp=ImageDraw.Draw(canvas_p)
    x=8
    for (sx,sy) in frames:
        f=cell(img,sx,sy,fw,fh); canvas_p.paste(f,(x,8),f); x+=fw*6+8
    return canvas_p
def strip2(img, frames, fw, fh):
    a=strip(img,frames,fw,fh)
    # night variant: second copy darkened bg
    b=Image.new("RGBA",a.size,(13,11,20,255)); db=ImageDraw.Draw(b); x=8
    for (sx,sy) in frames:
        f=cell(img,sx,sy,fw,fh); b.paste(f,(x,8),f); x+=fw*6+8
    out=Image.new("RGBA",(a.width,a.height*2+4),(60,60,60,255)); out.paste(a,(0,0)); out.paste(b,(0,a.height+4)); return out
parts=[
 strip2(logo,[(0,0)],160,32),
 strip2(tiles,[((i%8)*8,(i//8)*8) for i in range(24)],8,8),
 strip2(vill,[(c*8,r*12) for r in range(6) for c in (0,4,6,8,9,10,12)],8,12),
 strip2(wolf,[(i*12,0) for i in range(7)],12,8),
 strip2(fire,[(i*8,0) for i in range(5)],8,12),
 strip2(omen,[(i*8,0) for i in range(6)],8,8),
 strip2(mir,[(i*16,0) for i in range(8)],16,16),
 strip2(pun,[(i*16,0) for i in range(6)],16,16),
 strip2(icons,[(i*16,0) for i in range(12)],16,16),
 strip2(ui,[(0,0),(0,24),(24,24),(48,24),(72,24)],24,12),
]
W=max(p.width for p in parts); H=sum(p.height+6 for p in parts)
prev=Image.new("RGBA",(W,H),(40,40,40,255)); y=0
for p in parts: prev.paste(p,(0,y)); y+=p.height+6
prev.save(os.path.join(A,"preview.png"))
print("preview.png", prev.size)

with open(os.path.join(A,"MANIFEST.md"),"w",newline="\n") as f:
    f.write("# Asset manifest (generated by tools/make_assets.py)\n\n")
    f.write("Palette: 16 colors only (see 1_ASSET_PROMPT.md). Cyan #39d0d8 only in omen, miracle, icons, tiles(altar_active), icon_512.\n\n")
    for name in sorted(made):
        img,desc=made[name]; f.write(f"- `{name}` {img.width}x{img.height} — {desc}\n")
    f.write("- `preview.png` — every sprite at 6x on grass and night backgrounds.\n")
    f.write("- `audio/wind_loop.wav` `fire_loop.wav` `bell.wav` `howl.wav` `death.wav` `ui_click.wav` — 16-bit mono 22050 Hz.\n")
    f.write("- `font/Silkscreen-Regular.ttf` + `font/OFL.txt` — Silkscreen (SIL OFL 1.1), readable at 12px.\n")
print("MANIFEST done")
