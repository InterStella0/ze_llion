# All rights reserved, not under the AGPL: see ASSETS.md.
"""A human in chrome armour with a gold visor, side on and facing right, holding a light machine gun at the hip:
a 6-frame idle, breathing, with light sliding across the visor.

Run as `python3 -I chrome.py <out dir>`: writes chrome.gif (10x), chrome_x3.gif, chrome_sheet_1x.png,
chrome_frames.txt and chrome_contact.png.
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


# Frame 0 before the outline, pixel by pixel: rounded chrome helmet with a gold visor, shoulder plate, black undersuit at
# the joints, an olive box magazine under the gun, legs braced apart.
BASE = [
    ".....................",
    "...........7ww7......",
    "..........566667.....",
    "..........567777w....",
    "..........566oaaa....",
    "..........566Rooo....",
    "..........5665777....",
    "...........55566.....",
    ".........6www72......",
    "......555777767......",
    "......56567766w......",
    "......555116767......",
    "......5656667144.....",
    "......555662665555555",
    ".......556644244442..",
    ".........22221gG.....",
    ".........22266gg.....",
    ".........555677......",
    ".........551667......",
    ".........5516667.....",
    "........222..26ww....",
    "........556...667....",
    ".......556....567....",
    ".......556....667....",
    ".....45554....56667..",
    ".....44444....55555..",
    ".....................",
]
UPPER = 17  # rows above this move with the breath


def outline(g):
    edge = [(x, y) for y in range(H) for x in range(W) if g[y][x] == "." and any(
        0 <= x + dx < W and 0 <= y + dy < H and g[y + dy][x + dx] != "." for dx, dy in NEAR)]
    for x, y in edge:
        g[y][x] = "0"


def build(bob, glint):
    g = [list(r) for r in BASE]
    for x, y in glint:
        g[y][x] = "c"
    if bob:
        top = [r[:] for r in g[:UPPER]]
        g[0] = ["."] * W
        for y, r in enumerate(top):
            for x, c in enumerate(r):
                if c != "." or y + 1 < UPPER:
                    g[y + 1][x] = c
    outline(g)
    return g


# Per frame: (breath, visor glint cells).
FRAMES = [(0, [(16, 4)]), (0, [(15, 4), (16, 5)]), (1, [(14, 4), (15, 5)]), (1, [(13, 4), (14, 5)]), (1, []), (0, [])]
PAD = 5


def render(s, scale, bg):
    img = Image.new("RGB", (W + PAD * 2, H + PAD * 2), bg)
    for y, r in enumerate(s):
        for x, c in enumerate(r):
            if c != ".":
                img.putpixel((x + PAD, y + PAD), RGB[c])
    return img.resize(((W + PAD * 2) * scale, (H + PAD * 2) * scale), Image.NEAREST)


out = sys.argv[1]
sprites = [build(*f) for f in FRAMES]
for name, scale in (("chrome", 10), ("chrome_x3", 3)):
    imgs = [render(s, scale, RGB["1"]) for s in sprites]
    imgs[0].save(f"{out}/{name}.gif", save_all=True, append_images=imgs[1:], duration=140, loop=0, disposal=2)
sheet = Image.new("RGBA", (W * len(sprites), H), (0, 0, 0, 0))
with open(f"{out}/chrome_frames.txt", "w") as fh:
    for i, s in enumerate(sprites):
        fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in s) + "],\n")
        for y, r in enumerate(s):
            for x, c in enumerate(r):
                if c != ".":
                    sheet.putpixel((i * W + x, y), RGB[c] + (255,))
sheet.save(f"{out}/chrome_sheet_1x.png")
big = [render(s, 10, RGB["1"]) for s in sprites]
fw, fh_ = big[0].size
contact = Image.new("RGB", (fw * 3, fh_ * 2))
for i, im in enumerate(big):
    contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
contact.save(f"{out}/chrome_contact.png")
