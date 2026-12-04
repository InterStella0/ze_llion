# All rights reserved, not under the AGPL: see ASSETS.md.
"""An original hooded human in a gas mask, facing right: a 6-frame idle with breathing, a lens pulse and filter breath."""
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
        self.dy = 0

    def put(self, x, y, c, part=None):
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


LENS = {0: ("6", "7"), 1: ("7", "w"), 2: ("w", "w")}


def build(breath, level):
    s = Sprite()
    # Legs and boots do not move with the breath.
    s.rect(8, 17, 10, 23, "2", "legb")
    s.rect(7, 24, 10, 25, "1", "legb")
    s.put(9, 20, "3", "legb")
    s.rect(11, 17, 13, 23, "3", "legf")
    s.rect(13, 17, 13, 23, "4", "legf")
    s.rect(12, 20, 14, 21, "5", "legf", True)       # knee pad
    s.put(13, 20, "6", "legf")
    s.rect(11, 24, 15, 25, "1", "legf")
    s.rect(13, 24, 15, 24, "2", "legf")
    s.front("legf")
    s.dy = breath
    s.rect(5, 9, 8, 14, "2", "pack", True)          # small pack on the back
    s.rect(6, 10, 7, 10, "3", "pack")
    s.put(6, 12, "R", "pack")
    s.rect(8, 8, 15, 15, "3", "torso", True)        # jacket
    s.rect(9, 9, 15, 14, "g", "vest")               # plate carrier
    s.rect(14, 10, 15, 11, "g", "vest"); s.rect(15, 10, 15, 11, "G", "vest")             # chest pouches
    s.rect(14, 13, 15, 14, "g", "vest"); s.rect(15, 13, 15, 14, "G", "vest")
    s.put(15, 10, "G", "vest"); s.put(15, 13, "G", "vest")
    s.rect(9, 9, 10, 14, "G", "vest")
    s.rect(9, 12, 15, 12, "1", "vest")
    s.front("vest", "1")
    s.rect(8, 15, 15, 16, "1", "belt")
    s.put(14, 15, "6", "belt")
    s.rect(8, 1, 15, 8, "3", "hood", True)          # hood
    s.rect(9, 1, 14, 1, "4", "hood")
    s.rect(10, 2, 13, 2, "4", "hood")
    s.rect(12, 2, 12, 6, "5", "hood")               # lit rim of the hood
    s.rect(7, 6, 9, 10, "3", "hood")                # hood falling to the shoulders
    s.put(7, 6, ".", None)
    s.rect(13, 3, 16, 7, "2", "mask", True)         # gas mask
    s.rect(14, 3, 15, 4, LENS[level][0], "mask")    # near lens
    s.put(15, 3, LENS[level][1], "mask")
    s.put(16, 4, "1", "mask")
    s.rect(15, 6, 17, 7, "5", "mask")               # filter
    s.put(17, 6, "6", "mask"); s.put(17, 7, "4", "mask")
    s.front("mask", "2")
    s.rect(11, 9, 13, 15, "4", "arm")               # arm
    s.rect(13, 9, 13, 14, "5", "arm")
    s.rect(11, 9, 13, 9, "5", "arm")
    s.put(13, 9, "6", "arm")
    s.rect(11, 16, 13, 17, "2", "arm", True)        # glove
    s.put(13, 16, "3", "arm")
    s.front("arm")
    s.outline()
    s.dy = 0
    return s


# Per frame: (breath, lens level, filter breath puff pixels).
FRAMES = [
    (0, 0, []),
    (0, 1, []),
    (1, 2, []),
    (1, 2, [(19, 7, "5"), (18, 8, "4")]),
    (1, 1, [(19, 6, "4"), (20, 7, "5")]),
    (0, 0, [(20, 5, "3")]),
]
HALO = [0.35, 0.6, 0.95, 0.95, 0.6, 0.35]
PAD = 6


def render(s, level, f, scale, bg, lens):
    w, h = W + PAD * 2, H + PAD * 2
    img = Image.new("RGB", (w, h), bg)
    px = img.load()
    for y, r in enumerate(s.g):
        for x, c in enumerate(r):
            if c != ".":
                px[x + PAD, y + PAD] = RGB[c]
    for yy in range(h):
        for xx in range(w):
            sx, sy = xx - PAD, yy - PAD
            if (sx, sy) in lens:
                continue
            add = 0.0
            for x, y in lens:
                d = ((sx - x) ** 2 + (sy - y) ** 2) ** 0.5
                if d < 4.5:
                    add += HALO[f] * (1 - d / 4.5) ** 2 * 0.3
            if add:
                c0 = px[xx, yy]
                px[xx, yy] = tuple(min(255, int(c0[i] + RGB["7"][i] * add)) for i in range(3))
    return img.resize((w * scale, h * scale), Image.NEAREST)


out = sys.argv[1]
sprites = []
for f, (breath, level, puff) in enumerate(FRAMES):
    s = build(breath, level)
    for x, y, c in puff:
        if s.g[y + breath][x] == ".":
            s.g[y + breath][x] = c
    sprites.append((s, level, f, [(14, 3 + breath), (15, 3 + breath), (14, 4 + breath), (15, 4 + breath)]))
for name, scale in (("hood_x10", 10), ("hood_x3", 3)):
    imgs = [render(s, lv, f, scale, RGB["1"], lens) for s, lv, f, lens in sprites]
    imgs[0].save(f"{out}/{name}.gif", save_all=True, append_images=imgs[1:], duration=110, loop=0, disposal=2)
sheet = Image.new("RGBA", (W * len(sprites), H), (0, 0, 0, 0))
with open(f"{out}/hood_frames.txt", "w") as fh:
    for i, (s, *_r) in enumerate(sprites):
        fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in s.g) + "],\n")
        for y, r in enumerate(s.g):
            for x, c in enumerate(r):
                if c != ".":
                    sheet.putpixel((i * W + x, y), RGB[c] + (255,))
sheet.save(f"{out}/hood_sheet_1x.png")
contact = Image.new("RGB", (0, 0))
frames = [render(s, lv, f, 10, RGB["1"], lens) for s, lv, f, lens in sprites]
fw, fh_ = frames[0].size
contact = Image.new("RGB", (fw * 3, fh_ * 2))
for i, im in enumerate(frames):
    contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
contact.save(f"{out}/hood_contact.png")
print("\n".join("".join(r) for r in sprites[0][0].g))
