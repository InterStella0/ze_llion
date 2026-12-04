# All rights reserved, not under the AGPL: see ASSETS.md.
"""Zombies, side on and facing right, each a 6-frame idle laid out pixel by pixel in layers that move apart:
the brute, the demon, the hoodie, the parasite and the skeleton.

Run as `python3 -I layered.py <out dir>`: writes <name>.gif (10x, with the eyes' glow), <name>_x3.gif,
<name>_frames.txt, <name>_sheet_1x.png and <name>_contact.png for each, and layered_contact.png with all of them.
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


def cells(rows):
    """Rows of (y, first x, pixels), "." for none, into {(x, y): colour}. "E" marks an eye."""
    return {(x0 + i, y): c for y, x0, s in rows for i, c in enumerate(s) if c != "."}


def compose(layers, eye):
    """Paint `layers` back to front as (cells, dx, dy, seam): a seam darkens what the layer covers at its edges."""
    g = [["."] * W for _ in range(H)]
    o = [[None] * W for _ in range(H)]
    eyes = []
    for n, (cs, dx, dy, seam) in enumerate(layers):
        for (x, y), c in cs.items():
            x, y = x + dx, y + dy
            if 0 <= x < W and 0 <= y < H:
                if c == "E":
                    eyes.append((x, y))
                    c = eye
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
    return g, eyes


# The brute: huge, hunched and bald, pale skin soaked in blood around the neck and chest, a torn jaw, one fist at the
# chest gripping a knife point down, the other arm reaching; bloodied khaki trousers, heavy boots.
BRUTE = {
    "far": cells([(11, 19, "77"), (12, 15, "6677R7"), (13, 20, "6")]),
    "legs": cells([(16, 7, "RcccxccR"), (17, 7, "RRxcccxc"), (18, 6, "RRxR.ccxcc"), (19, 6, "RxRR..cccxc"),
                   (20, 5, "RRxR....cxcc"), (21, 5, "RxRR....xcRc"), (22, 5, "rRRx....RxRR"), (23, 4, "rrRR.....RRxR"),
                   (24, 3, "rrrrR.....rrRRR"), (25, 3, "rrrrrr....rrrrrr")]),
    "body": cells([(4, 8, "7ww"), (5, 6, "7wwww7"), (6, 5, "7wwwww77"), (7, 4, "7ww7x777ww"), (8, 4, "7w777777wxx"),
                   (9, 4, "7w7777777xr"), (10, 4, "77777777wxx"), (11, 4, "6777777wwww"), (12, 5, "6777777wxw"),
                   (13, 5, "6777777www"), (14, 6, "67777xww"), (15, 6, "6777www7")]),
    "head": cells([(6, 15, "www"), (7, 15, "7wwww"), (8, 15, "7wwEw"), (9, 15, "7wwwww"), (10, 16, "xr00"),
                   (11, 17, "xr")]),
    "near": cells([(7, 6, "wwww"), (8, 6, "wwww"), (9, 6, "wwww"), (10, 6, "www"), (11, 7, "wwx"), (12, 7, "xxRww"),
                   (13, 11, "ww"), (14, 12, "7"), (15, 12, "7"), (16, 12, "w")]),
}

def brute(up, nod, far, near):
    b = BRUTE
    return [(b["far"], 0, up + far, None), (b["legs"], 0, 0, None), (b["body"], 0, up, None),
            (b["head"], 0, up + nod, None), (b["near"], 0, up + near, "6")]


# The demon: slick red flesh under dark crusted plates, spiked plates rising off its back like wings, quills swept back
# off its skull, a gaping jaw of fangs and amber eyes; one arm out with a blade, the other clawing low.
DEMON = {
    "spikes": cells([(2, 3, "R"), (3, 3, "rR"), (4, 4, "rR"), (5, 4, "rrR"), (6, 5, "rrR"), (7, 6, "rrR"), (8, 7, "rrR"),
                     (1, 7, "R"), (2, 7, "rR"), (3, 8, "rR"), (4, 8, "rR"), (5, 9, "rR"), (6, 9, "rR")]),
    "far": cells([(12, 15, "RRx"), (13, 17, "xx")]),
    "legs": cells([(17, 8, "rxR.xxx"), (18, 7, "rxR...xxo"), (19, 7, "rrR...rxx"), (20, 6, "rrR....rx"),
                   (21, 6, "rR.....rr"), (22, 6, "rr.....rR"), (23, 6, "rr.....rr"), (24, 5, "rrR.....rrR"),
                   (25, 4, "rrrrR....rrrrr")]),
    "body": cells([(7, 10, "rRxxr"), (8, 9, "rxxxxxr"), (9, 9, "rxxxxxo"), (10, 9, "rRxxxxo"), (11, 9, "rxxxxx"),
                   (12, 9, "rRxxxo"), (13, 9, "rxxxx"), (14, 8, "rRxxx"), (15, 8, "rxxxx"), (16, 8, "rRxx")]),
    "quills": cells([(1, 10, "rr"), (2, 9, "rr.r"), (3, 11, "rr")]),
    "head": cells([(2, 14, "xxx"), (3, 13, "xxxxo"), (4, 13, "rxxEx"), (5, 13, "rxxxxxo"), (6, 14, "rw0w0"),
                   (7, 14, "r0ww"), (8, 15, "rr"), (9, 15, "r")]),
    "near": cells([(9, 12, "xxx"), (10, 13, "xxxrr"), (9, 18, "xx"), (10, 18, "x"), (8, 20, "R"), (9, 20, "R")]),
}

def demon(up, nod, quill, reach):
    d = DEMON
    return [(d["spikes"], 0, up, None), (d["far"], -reach, up, None), (d["legs"], 0, 0, None), (d["body"], 0, up, None),
            (d["quills"], quill, up + nod, None), (d["head"], 0, up + nod, None), (d["near"], reach, up, "r")]


# The hoodie: a rotting face with empty sockets and bared teeth, a hood bunched at the back of the neck, a long jacket
# cinched with a belt, both arms out in front, grasping; dark trousers and shoes. All of it stained red.
HOODIE = {
    "far": cells([(7, 18, "R"), (8, 14, "xxxxRR")]),
    "legs": cells([(17, 9, "rr.RR"), (18, 9, "rr..RR"), (19, 8, "rr...RR"), (20, 8, "rr...Rx"), (21, 8, "rr....Rx"),
                   (22, 7, "rr.....Rx"), (23, 7, "rr.....Rx"), (24, 6, "333.....444"), (25, 5, "3333.....4443")]),
    "body": cells([(5, 11, "R"), (6, 10, "RR"), (7, 9, "RrRR"), (8, 9, "Rrxxx"), (9, 9, "RRxxxx"), (10, 9, "RRxxxx"),
                   (11, 9, "RRxxxx"), (12, 9, "RRxxxx"), (13, 9, "rrrrar"), (14, 9, "RRxxxx"), (15, 9, "RRxxxR"),
                   (16, 9, "R.xxR")]),
    "head": cells([(2, 13, "xxx"), (3, 12, "Rxxxx"), (4, 12, "Rxx0x"), (5, 12, "RRxRxx"), (6, 12, "RRx0c"),
                   (7, 13, "RRr")]),
    "near": cells([(9, 12, "xx"), (10, 12, "xxxxxx"), (11, 14, "RRRR"), (10, 18, "RR"), (11, 18, "R.R")]),
}

def hoodie(sway, nod, far, near):
    h = HOODIE
    return [(h["far"], sway, far, None), (h["legs"], 0, 0, None), (h["body"], sway, 0, None),
            (h["head"], sway, nod, None), (h["near"], sway, near, "r")]

# The parasite: a pale, fleshy thing clamped over its host's head, legs hanging down past the bloodied face; a white
# shirt soaked red, blue jeans, both arms out in front, grasping.
PARASITE = {
    "far": cells([(9, 14, "7777"), (8, 18, "7"), (9, 18, "7")]),
    "legs": cells([(17, 9, "55.566"), (18, 8, "55..566"), (19, 8, "54...566"), (20, 7, "55....56"),
                   (21, 7, "54.....56"), (22, 7, "55.....56"), (23, 7, "45.....56"), (24, 6, "222.....222"),
                   (25, 5, "2222.....2222")]),
    "body": cells([(8, 10, "7www"), (9, 9, "7wwwxw"), (10, 8, "7wwwxxw"), (11, 8, "7wwwwxw"), (12, 8, "7wxwwww"),
                   (13, 8, "7wwwwww"), (14, 9, "7wwxww"), (15, 9, "7wwwww"), (16, 9, "7wwwww")]),
    "head": cells([(1, 13, "ccc"), (2, 12, "xcccc"), (3, 11, "xxccccx"), (4, 11, "Rr777xR"), (5, 11, "R77x70"),
                   (6, 12, "7xRR"), (7, 13, "RR")]),
    "near": cells([(10, 12, "www"), (11, 14, "wxxx"), (10, 18, "7"), (11, 18, "77"), (12, 19, "7")]),
}


def parasite(up, nod, far, near):
    h = PARASITE
    return [(h["far"], 0, up + far, None), (h["legs"], 0, 0, None), (h["body"], 0, up, None),
            (h["head"], 0, up + nod, None), (h["near"], 0, up + near, "7")]


# The skeleton: bare, bloodied bones, a ribcage full of gore, a grinning skull with empty sockets, one bony hand
# reaching out and the other low.
SKELETON = {
    "far": cells([(11, 15, "aaaa"), (10, 19, "a"), (12, 19, "a")]),
    "legs": cells([(16, 9, "ccccc"), (17, 9, "c...c"), (18, 9, "x....c"), (19, 8, "c.....c"), (20, 8, "c......c"),
                   (21, 8, "a......a"), (22, 7, "c.......r"), (23, 7, "c.......c"), (24, 7, "c.......c"),
                   (25, 5, "ccc.......cccc")]),
    "body": cells([(8, 12, "c"), (9, 10, "ccccc"), (10, 9, "crxrrc"), (11, 9, "cccccc"), (12, 9, "crrxrc"),
                   (13, 10, "cccc"), (14, 11, "c"), (15, 11, "c")]),
    "head": cells([(2, 13, "ccc"), (3, 12, "ccccc"), (4, 12, "cc00c"), (5, 12, "accc0c"), (6, 13, "c0c0c"),
                   (7, 13, "ccc")]),
    "near": cells([(9, 14, "ccccc"), (8, 19, "c"), (9, 19, "cc"), (10, 19, "c")]),
}


def skeleton(up, nod, far, near):
    s = SKELETON
    return [(s["far"], 0, up + far, None), (s["legs"], 0, 0, None), (s["body"], 0, up, None),
            (s["head"], 0, up + nod, None), (s["near"], 0, up + near, "r")]



# Per zombie: how its layers move each frame, its eye colour each frame, the colour that glows (used nowhere else on
# that zombie, so only the eyes glow) and the frame time in ms.
ZOMBIES = {
    "brute": (brute, [(0, 0, 0, 0), (0, 0, -1, 0), (1, 0, -1, 1), (1, 1, 0, 1), (1, 0, 0, 0), (0, 0, 1, 0)],
              ["R", "o", "o", "o", "o", "R"], "o", 160),
    "demon": (demon, [(0, 0, 0, 0), (0, 0, 1, 1), (1, 1, 1, 1), (1, 1, 0, 0), (1, 0, -1, 0), (0, 0, 0, 0)],
              ["R", "a", "a", "a", "a", "R"], "a", 130),
    "hoodie": (hoodie, [(0, 0, 0, 0), (0, 1, -1, 0), (1, 1, -1, 1), (1, 0, 0, 1), (0, 0, 1, 0), (0, 1, 0, -1)],
               ["0"] * 6, None, 150),
    "parasite": (parasite, [(0, 0, 0, 0), (0, 0, -1, 0), (1, 1, -1, 1), (1, 1, 0, 1), (0, 0, 1, 0), (0, 0, 0, -1)],
                 ["0"] * 6, None, 150),
    "skeleton": (skeleton, [(0, 0, 0, 0), (0, 1, 0, -1), (1, 1, 1, -1), (1, 0, 1, 0), (0, 0, 0, 1), (0, 1, -1, 0)],
                 ["0"] * 6, None, 140),
}
GLOW = [0.3, 0.6, 0.95, 0.95, 0.6, 0.3]
PAD = 5


def render(g, eyes, f, glow, scale, bg):
    w, h = W + PAD * 2, H + PAD * 2
    img = Image.new("RGB", (w, h), bg)
    px = img.load()
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                px[x + PAD, y + PAD] = RGB[c]
    if glow:
        for yy in range(h):
            for xx in range(w):
                sx, sy = xx - PAD, yy - PAD
                if (sx, sy) in eyes:
                    continue
                add = sum(GLOW[f] * (1 - d / 3.5) ** 2 * 0.35 for d in (
                    ((sx - x) ** 2 + (sy - y) ** 2) ** 0.5 for x, y in eyes) if d < 3.5)
                if add:
                    c0 = px[xx, yy]
                    px[xx, yy] = tuple(min(255, int(c0[i] + RGB[glow][i] * add)) for i in range(3))
    return img.resize((w * scale, h * scale), Image.NEAREST)


out = sys.argv[1]
rows = []
for name, (layers, frames, eye, glow, ms) in ZOMBIES.items():
    built = [compose(layers(*f), eye[i]) for i, f in enumerate(frames)]
    for suffix, scale in (("", 10), ("_x3", 3)):
        imgs = [render(g, e, i, glow, scale, RGB["1"]) for i, (g, e) in enumerate(built)]
        imgs[0].save(f"{out}/{name}{suffix}.gif", save_all=True, append_images=imgs[1:], duration=ms, loop=0, disposal=2)
    sheet = Image.new("RGBA", (W * len(built), H), (0, 0, 0, 0))
    with open(f"{out}/{name}_frames.txt", "w") as fh:
        for i, (g, _) in enumerate(built):
            fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in g) + "],\n")
            for y, r in enumerate(g):
                for x, c in enumerate(r):
                    if c != ".":
                        sheet.putpixel((i * W + x, y), RGB[c] + (255,))
    sheet.save(f"{out}/{name}_sheet_1x.png")
    big = [render(g, e, i, glow, 10, RGB["1"]) for i, (g, e) in enumerate(built)]
    fw, fh_ = big[0].size
    contact = Image.new("RGB", (fw * 3, fh_ * 2))
    for i, im in enumerate(big):
        contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
    contact.save(f"{out}/{name}_contact.png")
    rows.append(big[:3])
fw, fh_ = rows[0][0].size
allc = Image.new("RGB", (fw * 3, fh_ * len(rows)))
for j, r in enumerate(rows):
    for i, im in enumerate(r):
        allc.paste(im, (i * fw, j * fh_))
allc.save(f"{out}/layered_contact.png")
