# All rights reserved, not under the AGPL: see ASSETS.md.
"""Animates the armoured human's glow: visor pulse, coil charge and sparks, with a soft halo. Writes GIFs, a 1x sheet and frame text."""
import sys
from PIL import Image

P = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
     "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
     "#3d7a3a", "#8cc45a"]
K = dict(zip("01234567tTmwrRoacvxgGl", range(22)))
RGB = {k: tuple(int(P[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in K.items()}
out = sys.argv[1]
base = [list(r.strip().strip('",')) for r in open(out + "/armour.txt")]
W, H = len(base[0]), len(base)
for x, y in ((5, 0), (4, 1), (6, 1), (3, 2), (7, 2), (2, 9), (2, 10), (1, 11), (3, 7), (17, 10), (18, 9)):
    base[y][x] = "."

VISOR = [(x, y) for y in (3, 4) for x in (14, 15, 16)]
# Visor brightness per frame: 0 dim, 1 mid, 2 bright.
LEVELS = [0, 1, 2, 2, 1, 0]
VISOR_LOOK = {
    0: {(15, 3): "l", (16, 3): "m"},
    1: {(15, 3): "m", (16, 3): "w"},
    2: {(15, 3): "w", (16, 3): "w", (14, 3): "m", (15, 4): "m", (16, 4): "m"},
}
VISOR_EDGE = {0: "G", 1: "l", 2: "l"}
# Which coil row carries the charge, climbing to the top.
CHARGE = [6, 5, 4, 3, None, 4]
# Sparks per frame: (x, y, colour). Only drawn on empty pixels.
SPARKS = [
    [(5, 0, "w"), (4, 1, "7"), (6, 1, "7"), (17, 10, "7"), (18, 9, "6")],
    [(6, 0, "w"), (5, 1, "7"), (3, 1, "7"), (2, 10, "7")],
    [(4, 0, "w"), (5, 0, "7"), (7, 1, "7"), (3, 2, "7"), (1, 9, "7"), (2, 10, "w")],
    [(5, 1, "w"), (4, 0, "7"), (6, 0, "7"), (17, 10, "w"), (18, 11, "7")],
    [(2, 9, "7"), (2, 10, "w"), (1, 11, "7")],
    [(7, 0, "w"), (6, 1, "7"), (2, 12, "7"), (1, 13, "w")],
]
HALO = {"visor": (RGB["l"], [0.35, 0.6, 0.9, 0.9, 0.6, 0.35]), "spark": (RGB["7"], None)}

frames = []
for f in range(len(LEVELS)):
    g = [r[:] for r in base]
    level = LEVELS[f]
    for x, y in VISOR:
        g[y][x] = VISOR_EDGE[level]
    for (x, y), c in VISOR_LOOK[level].items():
        g[y][x] = c
    for y in range(3, 7):
        for x in range(4, 7):
            if g[y][x] in "567":
                g[y][x] = "6" if y in (3, 5) else "5"
    if CHARGE[f] is not None:
        for x in range(4, 7):
            if g[CHARGE[f]][x] != "0":
                g[CHARGE[f]][x] = "7"
        g[CHARGE[f]][5] = "w"
    sparks = []
    for x, y, c in SPARKS[f]:
        if g[y][x] == ".":
            g[y][x] = c
            sparks.append((x, y, c))
    frames.append((g, level, sparks, f))

PAD = 6


def render(g, level, sparks, f, scale, bg):
    w, h = W + PAD * 2, H + PAD * 2
    img = Image.new("RGB", (w, h), bg)
    px = img.load()
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                px[x + PAD, y + PAD] = RGB[c]
    # Halo: light added around each glowing pixel, falling off over a few pixels.
    sources = [(x, y, HALO["visor"][0], HALO["visor"][1][f]) for x, y in VISOR]
    sources += [(x, y, HALO["spark"][0], 0.9 if c == "w" else 0.5) for x, y, c in sparks]
    if CHARGE[f] is not None:
        sources.append((5, CHARGE[f], HALO["spark"][0], 0.6))
    radius = 4.5
    for yy in range(h):
        for xx in range(w):
            sx, sy = xx - PAD, yy - PAD
            if 0 <= sx < W and 0 <= sy < H and g[sy][sx] in "lmwG7":
                continue
            add = [0.0, 0.0, 0.0]
            for x, y, col, s in sources:
                d = ((sx - x) ** 2 + (sy - y) ** 2) ** 0.5
                if d < radius:
                    k = s * (1 - d / radius) ** 2 * 0.22
                    for i in range(3):
                        add[i] += col[i] * k
            if any(add):
                r0 = px[xx, yy]
                px[xx, yy] = tuple(min(255, int(r0[i] + add[i])) for i in range(3))
    return img.resize((w * scale, h * scale), Image.NEAREST)


for name, scale in (("glow_x10", 10), ("glow_x3", 3)):
    imgs = [render(*fr, scale, RGB["1"]) for fr in frames]
    imgs[0].save(f"{out}/{name}.gif", save_all=True, append_images=imgs[1:], duration=100, loop=0, disposal=2)

sheet = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
for i, (g, *_rest) in enumerate(frames):
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                sheet.putpixel((i * W + x, y), RGB[c] + (255,))
sheet.save(f"{out}/glow_sheet_1x.png")
with open(f"{out}/glow_frames.txt", "w") as fh:
    for i, (g, *_rest) in enumerate(frames):
        fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in g) + "],\n")
print("frames:", len(frames))
