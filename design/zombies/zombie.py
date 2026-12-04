# All rights reserved, not under the AGPL: see ASSETS.md.
"""A zombie, side on and facing right: a 6-frame idle, upright and twitching, with fists up and red eyes that pulse.

Run as `python3 -I zombie.py <out dir>`: writes zombie.gif (10x, with the eyes' glow), zombie_sheet_1x.png and zombie_frames.txt.
"""
import sys
from PIL import Image

P = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
     "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
     "#3d7a3a", "#8cc45a"]
K = dict(zip("01234567tTmwrRoacvxgGl", range(22)))
RGB = {k: tuple(int(P[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in K.items()}
W, H = 21, 27
NEAR = ((1, 0), (-1, 0), (0, 1), (0, -1))


class Sprite:
    def __init__(self):
        self.g = [["."] * W for _ in range(H)]
        self.o = [[None] * W for _ in range(H)]
        self.dx = self.dy = 0

    def put(self, x, y, c, part=None):
        x += self.dx
        y += self.dy
        if 0 <= x < W and 0 <= y < H:
            self.g[y][x] = c
            self.o[y][x] = part

    def rect(self, x0, y0, x1, y1, c, part, rounded=False):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if rounded and x in (x0, x1) and y in (y0, y1):
                    continue
                self.put(x, y, c, part)

    def dots(self, cells, c, part):
        for x, y in cells:
            self.put(x, y, c, part)

    def front(self, part, seam="1"):
        hits = [(x + dx, y + dy) for y in range(H) for x in range(W) if self.o[y][x] == part for dx, dy in NEAR
                if 0 <= x + dx < W and 0 <= y + dy < H and self.o[y + dy][x + dx] not in (None, part)]
        for x, y in hits:
            self.g[y][x] = seam

    def outline(self):
        edge = [(x, y) for y in range(H) for x in range(W) if self.g[y][x] == "." and any(
            0 <= x + dx < W and 0 <= y + dy < H and self.g[y + dy][x + dx] != "." for dx, dy in NEAR)]
        for x, y in edge:
            self.g[y][x] = "0"


EYES = {0: "r", 1: "x", 2: "x"}


def build(sway, nod, near, far, eye):
    s = Sprite()
    # Torn olive trousers, legs apart; bare, pale feet.
    s.dots([(9, 18), (10, 18), (11, 18), (9, 19), (10, 19), (11, 19), (8, 20), (9, 20), (10, 20), (8, 21), (9, 21),
            (10, 21), (7, 22), (8, 22), (9, 22), (8, 23), (9, 23)], "g", "legb")
    s.dots([(9, 20), (8, 22)], "r", "legb")                     # blood through the tears
    s.dots([(7, 24), (8, 24), (6, 25), (7, 25), (8, 25)], "5", "legb")
    s.put(8, 25, "6", "legb")
    s.dots([(12, 18), (13, 18), (14, 18), (12, 19), (13, 19), (14, 19), (12, 20), (13, 20), (14, 20), (13, 21), (14, 21),
            (15, 21), (13, 22), (14, 22), (15, 22), (13, 23), (15, 23)], "G", "legf")
    s.dots([(14, 18), (14, 19), (15, 21), (15, 22)], "l", "legf")
    s.dots([(13, 20), (13, 21)], "r", "legf")
    s.dots([(14, 24), (15, 24), (14, 25), (15, 25), (16, 25), (17, 25)], "6", "legf")
    s.dots([(16, 25), (17, 25)], "7", "legf")
    s.front("legf")
    s.dx = sway
    # Far arm: elbow bent, gloved fist held low in front.
    s.dy = far
    s.dots([(14, 14), (15, 14)], "7", "farm")
    s.dots([(16, 14), (17, 14), (16, 15)], "2", "farm")
    s.dy = 0
    # A long white jacket, upright, to the hips.
    for y in range(8, 18):
        a, b = (10, 14) if y == 8 else (9, 15) if y == 17 else (9, 14)
        for x in range(a, b + 1):
            s.put(x, y, "7" if x == a else "w", "torso")
    s.dots([(12, 8), (13, 8), (14, 9), (14, 10)], "G", "torso")             # green collar, open at the front
    s.dots([(10, 9), (10, 10), (10, 11), (10, 12), (10, 13), (10, 14)], "r", "torso")    # far strap
    s.dots([(13, 9), (13, 10), (13, 11), (13, 12), (13, 13), (13, 14)], "R", "torso")    # near strap
    s.dots([(9, 15), (10, 15), (11, 15), (12, 15), (13, 15), (14, 15)], "R", "torso")   # belt
    s.put(14, 15, "a", "torso")
    s.dots([(12, 13), (14, 16)], "x", "torso")                                         # blood
    s.dots([(11, 16)], "r", "torso")
    s.put(10, 17, ".", None); s.put(13, 17, ".", None)                      # ragged hem
    # Skull of a head, bald and rotting, grinning teeth, red eyes in dark sockets.
    s.dy = nod
    s.dots([(12, 7), (13, 7)], "5", "neck")
    s.rect(11, 1, 15, 6, "6", "head", True)
    s.dots([(11, 2), (11, 3), (11, 4), (11, 5), (12, 6), (12, 1)], "5", "head")       # shade at the back
    s.dots([(15, 2), (14, 1)], "7", "head")                                            # brow catching the light
    s.dots([(12, 4), (12, 5)], "R", "head")                                            # rot on the cheek
    s.dots([(13, 1), (12, 2), (14, 2)], "R", "head")                                   # crusted scalp
    s.dots([(13, 3), (14, 3), (14, 4)], "0", "head")                                   # socket
    s.put(15, 4, "0", "head")                                                          # nose hole
    s.dots([(13, 5), (14, 5), (15, 5)], "w", "head")                                   # teeth bared
    s.dots([(14, 6), (15, 6)], "0", "head")
    s.dots([(13, 6), (15, 7)], "w", "head")
    s.front("head", "5")
    s.put(15, 3, "x", "eye")                                                           # red eyes, brighter at the peak
    s.put(14, 3, "x" if eye else "r", "eye")
    if eye == 2:
        s.put(15, 3, "c", "eye")
    s.dy = 0
    # Near arm: sleeve with a red armband, elbow bent, gloved fist forward gripping a knife.
    s.dy = near
    s.dots([(11, 9), (12, 9), (11, 10), (12, 10), (11, 11), (12, 11), (12, 12)], "w", "narm")
    s.dots([(11, 10), (12, 10)], "x", "narm")
    s.dots([(13, 12), (14, 12), (15, 12)], "w", "narm")
    s.dots([(16, 11), (17, 11), (16, 12), (17, 12)], "1", "narm")
    s.dots([(18, 12), (19, 13), (20, 14)], "7", "narm")                                # blade
    s.front("narm", "7")
    s.dy = 0
    s.dx = 0
    s.outline()
    return s


# Per frame: (sway, head nod, near arm, far arm, eye glow).
FRAMES = [(0, 0, 0, 0, 0), (0, 1, 0, 1, 1), (1, 1, -1, 1, 2), (1, 0, -1, 0, 2), (0, 0, 0, -1, 1), (0, 1, 1, 0, 0)]
GLOW = [0.3, 0.6, 0.95, 0.95, 0.6, 0.3]
PAD = 5


def eye_at(s):
    return [(x, y) for y in range(H) for x in range(W) if s.o[y][x] == "eye" and s.g[y][x] in "xc"]


def render(s, f, scale, bg):
    w, h = W + PAD * 2, H + PAD * 2
    img = Image.new("RGB", (w, h), bg)
    px = img.load()
    for y, r in enumerate(s.g):
        for x, c in enumerate(r):
            if c != ".":
                px[x + PAD, y + PAD] = RGB[c]
    lights = eye_at(s)
    for yy in range(h):
        for xx in range(w):
            sx, sy = xx - PAD, yy - PAD
            if (sx, sy) in lights:
                continue
            add = sum(GLOW[f] * (1 - d / 3.5) ** 2 * 0.35 for d in (((sx - x) ** 2 + (sy - y) ** 2) ** 0.5 for x, y in lights) if d < 3.5)
            if add:
                c0 = px[xx, yy]
                px[xx, yy] = tuple(min(255, int(c0[i] + RGB["x"][i] * add)) for i in range(3))
    return img.resize((w * scale, h * scale), Image.NEAREST)


out = sys.argv[1]
sprites = [build(*f) for f in FRAMES]
imgs = [render(s, f, 10, RGB["1"]) for f, s in enumerate(sprites)]
imgs[0].save(f"{out}/zombie.gif", save_all=True, append_images=imgs[1:], duration=150, loop=0, disposal=2)
small = [render(s, f, 3, RGB["1"]) for f, s in enumerate(sprites)]
small[0].save(f"{out}/zombie_x3.gif", save_all=True, append_images=small[1:], duration=150, loop=0, disposal=2)
sheet = Image.new("RGBA", (W * len(sprites), H), (0, 0, 0, 0))
with open(f"{out}/zombie_frames.txt", "w") as fh:
    for i, s in enumerate(sprites):
        fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in s.g) + "],\n")
        for y, r in enumerate(s.g):
            for x, c in enumerate(r):
                if c != ".":
                    sheet.putpixel((i * W + x, y), RGB[c] + (255,))
sheet.save(f"{out}/zombie_sheet_1x.png")
fw, fh_ = imgs[0].size
contact = Image.new("RGB", (fw * 3, fh_ * 2))
for i, im in enumerate(imgs):
    contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
contact.save(f"{out}/zombie_contact.png")
