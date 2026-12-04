# All rights reserved, not under the AGPL: see ASSETS.md. The fan art's characters belong to their owners.
"""Walk cycles for every human, zombie and fan-art character, drawn from frame 0 of their idle in src/web/pixel.

The body above the hips is kept as it is and bobs; each leg is cut out of the idle row by row, stood straight, then
bent at the knee into the 6 poses of a stride (contact, down, passing, for one leg and then the other), the far leg
behind with a seam where the near one crosses it.

Run as `python3 -I walk.py <repo> <out dir>`: writes <name>.gif (10x), <name>_frames.txt and all_contact.png.
"""
import re
import sys
from PIL import Image

P = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
     "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
     "#3d7a3a", "#8cc45a"]
K = dict(zip("01234567tTmwrRoacvxgGl", range(22)))
RGB = {k: tuple(int(P[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in K.items()}
NEAR = ((1, 0), (-1, 0), (0, 1), (0, -1))
AROUND = NEAR + ((1, 1), (1, -1), (-1, 1), (-1, -1))

# Per character: its file, the row its legs start on, the first column of the near leg, how far a foot reaches
# forward and back, and how high the passing foot is lifted. Zombies shuffle: short steps, feet barely off the floor.
WHO = {
    "armoured": ("humans", 17, 11, 3, 2),
    "hooded": ("humans", 17, 11, 3, 2),
    "shark": ("humans", 21, 9, 3, 2),
    "chrome": ("humans", 17, 12, 2, 2),
    "shambler": ("zombies", 18, 12, 2, 1),
    "brute": ("zombies", 18, 11, 2, 1),
    "demon": ("zombies", 17, 12, 3, 2),
    "hoodie": ("zombies", 17, 12, 2, 1),
    "parasite": ("zombies", 17, 12, 2, 1),
    "skeleton": ("zombies", 18, 12, 2, 1),
    "troll": ("fanart", 17, 13, 3, 2),
    "brawler": ("fanart", 17, 13, 3, 2),
}
# Per frame: the body's drop, then (foot forward, knee forward, lift) for the near leg and the far one.
STRIDE = [
    (0, (1, 0.7, 0), (-1, -0.3, 0)),       # contact: near foot out in front
    (1, (0.7, 0.7, 0), (-1, -0.7, 1)),     # down: weight on it, the far heel coming up
    (0, (0, 0, 0), (0, 0.7, 1)),           # passing: the far foot swings through
    (0, (-1, -0.3, 0), (1, 0.7, 0)),       # and the same with the legs the other way
    (1, (-1, -0.7, 1), (0.7, 0.7, 0)),
    (0, (0, 0.7, 1), (0, 0, 0)),
]


def idle(repo, file, name):
    src = open(f"{repo}/src/web/pixel/{file}.ts").read()
    body = re.search(rf"\n  {name}: \{{(.*?)\n  \}},", src, re.S).group(1)
    first = re.search(r'\[\n((?:\s+"[^"]*",\n)+)\s*\]', body).group(1)
    return re.findall(r'"([^"]*)"', first)


def strip(rows):
    """The sprite's own pixels: its outline peeled off from outside in, and loose sparks dropped."""
    g = [list(r) for r in rows]
    h, w = len(g), len(g[0])
    while True:
        peel = [(x, y) for y in range(h) for x in range(w) if g[y][x] == "0" and any(
            not (0 <= x + ex < w and 0 <= y + ey < h) or g[y + ey][x + ex] == "." for ex, ey in NEAR)]
        if not peel:
            break
        for x, y in peel:
            g[y][x] = "."
    cells = {(x, y): c for y in range(h) for x in range(w) if (c := g[y][x]) != "."}
    seen, parts = set(), []
    for start in cells:
        if start in seen:
            continue
        part, todo = [], [start]
        seen.add(start)
        while todo:
            x, y = todo.pop()
            part.append((x, y))
            for ex, ey in AROUND:
                n = (x + ex, y + ey)
                if n in cells and n not in seen:
                    seen.add(n)
                    todo.append(n)
        parts.append(part)
    keep = set(max(parts, key=len))
    return {k: c for k, c in cells.items() if k in keep}, w, h


def leg(cells, hip, ground, near, split):
    """A leg's rows from the hip to the floor as [(left, pixels)], each row's own run of pixels."""
    out = []
    for y in range(hip, ground + 1):
        xs = sorted(x for (x, yy) in cells if yy == y and (x >= split) == near)
        if not xs:
            out.append(None)
            continue
        out.append((xs[0], "".join(cells.get((x, y), ".") for x in range(xs[0], xs[-1] + 1))))
    # A row the idle left empty, as where the legs cross, takes the one above it.
    for i, r in enumerate(out):
        if r is None:
            out[i] = out[i - 1] if i else next(o for o in out if o)
    return out


def straight(rows):
    """The leg stood straight: the shin and thigh under the hip, the foot where it was under the ankle."""
    feet = 2
    top = rows[0][0]
    up = [(top, s) for _, s in rows[:-feet]]
    ankle = rows[-feet - 1][0]
    return up, [(x - ankle + top, s) for x, s in rows[-feet:]]


def pose(up, feet, hip, drop, reach, foot, knee, lift):
    """{(x, y): colour} for a leg bent so that its foot is `foot` strides forward and `lift` rows up."""
    keep = list(up)
    k = len(keep) // 2
    for _ in range(drop + lift):                           # bending at the knee shortens the leg
        del keep[min(k, len(keep) - 1)]
    n = len(keep)
    k = n // 2
    out = {}
    for i, (x, s) in enumerate(keep):
        if i <= k:
            dx = knee * reach * i / max(k, 1)
        else:
            dx = knee * reach + (foot - knee) * reach * (i - k) / max(n - 1 - k, 1)
        for j, c in enumerate(s):
            if c != ".":
                out[(x + round(dx) + j, hip + drop + i)] = c
    for i, (x, s) in enumerate(feet):
        for j, c in enumerate(s):
            if c != ".":
                out[(x + round(foot * reach) + j, hip + drop + n + i)] = c
    return out


def compose(layers, w, h):
    """Paint (cells, seam) back to front, a seam marking what a layer covers at its edges, then outline it all."""
    g = [["."] * w for _ in range(h)]
    o = [[None] * w for _ in range(h)]
    for n, (cs, seam) in enumerate(layers):
        for (x, y), c in cs.items():
            if 0 <= x < w and 0 <= y < h:
                g[y][x], o[y][x] = c, n
        if seam:
            hits = [(x + ex, y + ey) for y in range(h) for x in range(w) if o[y][x] == n for ex, ey in NEAR
                    if 0 <= x + ex < w and 0 <= y + ey < h and o[y + ey][x + ex] not in (None, n)]
            for x, y in hits:
                g[y][x] = seam
    edge = [(x, y) for y in range(h) for x in range(w) if g[y][x] == "." and any(
        0 <= x + ex < w and 0 <= y + ey < h and g[y + ey][x + ex] != "." for ex, ey in NEAR)]
    for x, y in edge:
        g[y][x] = "0"
    return ["".join(r) for r in g]


def walk(rows, hip, split, reach, lift):
    cells, w, h = strip(rows)
    ground = max(y for _, y in cells)
    body = {k: c for k, c in cells.items() if k[1] < hip}
    near = straight(leg(cells, hip, ground, True, split))
    far = straight(leg(cells, hip, ground, False, split))
    frames = []
    for drop, (nf, nk, nl), (ff, fk, fl) in STRIDE:
        frames.append(compose([
            (pose(*far, hip, drop, reach, ff, fk, min(fl, lift)), None),
            (pose(*near, hip, drop, reach, nf, nk, min(nl, lift)), "0"),
            ({(x, y + drop): c for (x, y), c in body.items()}, None),
        ], w, h))
    return frames


PAD = 5


def render(g, scale):
    w, h = len(g[0]), len(g)
    img = Image.new("RGB", (w + PAD * 2, h + PAD * 2), RGB["1"])
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                img.putpixel((x + PAD, y + PAD), RGB[c])
    return img.resize(((w + PAD * 2) * scale, (h + PAD * 2) * scale), Image.NEAREST)


repo, out = sys.argv[1], sys.argv[2]
sheets = []
for name, (file, hip, split, reach, lift) in WHO.items():
    frames = walk(idle(repo, file, name), hip, split, reach, lift)
    imgs = [render(g, 10) for g in frames]
    imgs[0].save(f"{out}/{name}.gif", save_all=True, append_images=imgs[1:], duration=110, loop=0, disposal=2)
    with open(f"{out}/{name}_frames.txt", "w") as fh:
        for i, g in enumerate(frames):
            fh.write(f"// frame {i}\n[\n" + "".join(f'  "{r}",\n' for r in g) + "],\n")
    sheets.append([render(g, 4) for g in frames])
fw, fh_ = sheets[0][0].size
contact = Image.new("RGB", (fw * 6, sum(s[0].size[1] for s in sheets)), RGB["1"])
top = 0
for j, row in enumerate(sheets):
    for i, im in enumerate(row):
        contact.paste(im, (i * fw, top))
    top += row[0].size[1]
contact.save(f"{out}/all_contact.png")
