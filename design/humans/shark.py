# All rights reserved, not under the AGPL: see ASSETS.md.
"""A human in a pale grey shark costume, side on and facing right: a huge head leaning forward over a chubby body, a
big worried eye, black gill stripes, a fin on the back of the head, a rifle held out in its flippers. A 6-frame idle:
it bobs, the gun drifts and it blinks.

Run as `python3 -I shark.py <out dir>`: writes shark.gif (10x), shark_x3.gif, shark_sheet_1x.png, shark_frames.txt
and shark_contact.png.
"""
import sys
from PIL import Image

P = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
     "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
     "#3d7a3a", "#8cc45a"]
K = dict(zip("01234567tTmwrRoacvxgGl", range(22)))
RGB = {k: tuple(int(P[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in K.items()}
W, H = 21, 28
NEAR = ((1, 0), (-1, 0), (0, 1), (0, -1))


def px(*runs):
    """(x, y, colours) runs, left to right, into {(x, y): colour}."""
    return {(x + i, y): c for x, y, s in runs for i, c in enumerate(s) if c != "."}


def compose(layers):
    """Paint `layers` back to front as (cells, dx, dy, seam): a seam marks what the layer covers at its edges."""
    g = [["."] * W for _ in range(H)]
    o = [[None] * W for _ in range(H)]
    for n, (cs, dx, dy, seam) in enumerate(layers):
        for (x, y), c in cs.items():
            x, y = x + dx, y + dy
            if 0 <= x < W and 0 <= y < H:
                g[y][x], o[y][x] = c, n
        if seam:
            hits = [(x + ex, y + ey) for y in range(H) for x in range(W) if o[y][x] == n for ex, ey in NEAR
                    if 0 <= x + ex < W and 0 <= y + ey < H and o[y + ey][x + ex] not in (None, n)]
            for x, y in hits:
                g[y][x] = seam
    edge = [(x, y) for y in range(H) for x in range(W) if g[y][x] == "." and any(
        0 <= x + ex < W and 0 <= y + ey < H and g[y + ey][x + ex] != "." for ex, ey in NEAR)]
    for x, y in edge:
        g[y][x] = "0"
    return g


def span(rows, light="w", shade="7", edge=2):
    """{y: (left, right)} filled light, its left `edge` columns shaded."""
    return {(x, y): shade if x < a + edge else light for y, (a, b) in rows.items() for x in range(a, b + 1)}


HEAD = span({0: (13, 16), 1: (11, 18), 2: (9, 19), 3: (8, 19), 4: (7, 19), 5: (6, 18), 6: (6, 17), 7: (5, 16),
             8: (5, 15), 9: (5, 14), 10: (5, 13)})
HEAD.update(px((14, 7, "77"), (13, 8, "777"), (12, 9, "777"), (11, 10, "777")))           # the underside of the snout
HEAD.update(px((8, 5, "00"), (7, 7, "000"), (7, 9, "000")))                            # gill stripes
# The big eye, its heavy lid half down: worried. Shut, it is a line.
EYE = px((13, 2, "000"), (12, 3, "06660"), (12, 4, "0w000"), (12, 5, "0ww00"), (13, 6, "000"))
SHUT = px((13, 2, "777"), (12, 3, "7www7"), (12, 4, "00000"), (12, 5, "7ww77"), (13, 6, "777"))
FIN = px((4, 0, "7"), (4, 1, "77"), (4, 2, "777"), (5, 3, "777"))
BODY = span({11: (5, 12), 12: (5, 12), 13: (4, 12), 14: (4, 12), 15: (4, 12), 16: (4, 12), 17: (4, 12), 18: (5, 12),
             19: (5, 11)})
BODY.update(px((4, 14, "g"), (4, 15, "G"), (5, 17, "3")))                                 # a grenade and a pistol
LEGS = px((5, 20, "777"), (5, 21, "77w"), (5, 22, "77w"), (5, 23, "77w"), (5, 24, "77ww"), (4, 25, "77www"),
          (9, 20, "7ww"), (10, 21, "7ww"), (10, 22, "7ww"), (11, 23, "7ww"), (11, 24, "7ww"), (11, 25, "7wwww"))
GUN = px((13, 9, "44555556"), (15, 10, "44"), (18, 8, "5"))
ARM = px((7, 11, "ww"), (7, 12, "wwwww"), (8, 13, "7wwwwwww"), (10, 12, "..wwwww"), (15, 11, "wwww"), (17, 10, "w"))


def build(up, gun, blink):
    return compose([(cs, dx, dy + 1, seam) for cs, dx, dy, seam in [(FIN, 0, up, None), (LEGS, 0, 0, None), (BODY, 0, up, None), (HEAD, 0, up, None),
                    (SHUT if blink else EYE, 0, up, None), (GUN, 0, up + gun, None), (ARM, 0, up + gun, "7")]])


# Per frame: (bob, gun drift, blink).
FRAMES = [(0, 0, 0), (0, 0, 0), (1, 0, 0), (1, 1, 0), (1, 1, 1), (0, 0, 0)]
PAD = 5


def render(g, scale, bg):
    img = Image.new("RGB", (W + PAD * 2, H + PAD * 2), bg)
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                img.putpixel((x + PAD, y + PAD), RGB[c])
    return img.resize(((W + PAD * 2) * scale, (H + PAD * 2) * scale), Image.NEAREST)


out = sys.argv[1]
sprites = [build(*f) for f in FRAMES]
for name, scale in (("shark", 10), ("shark_x3", 3)):
    imgs = [render(g, scale, RGB["1"]) for g in sprites]
    imgs[0].save(f"{out}/{name}.gif", save_all=True, append_images=imgs[1:], duration=150, loop=0, disposal=2)
sheet = Image.new("RGBA", (W * len(sprites), H), (0, 0, 0, 0))
with open(f"{out}/shark_frames.txt", "w") as fh:
    for i, g in enumerate(sprites):
        fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in g) + "],\n")
        for y, r in enumerate(g):
            for x, c in enumerate(r):
                if c != ".":
                    sheet.putpixel((i * W + x, y), RGB[c] + (255,))
sheet.save(f"{out}/shark_sheet_1x.png")
big = [render(g, 10, RGB["1"]) for g in sprites]
fw, fh_ = big[0].size
contact = Image.new("RGB", (fw * 3, fh_ * 2))
for i, im in enumerate(big):
    contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
contact.save(f"{out}/shark_contact.png")
