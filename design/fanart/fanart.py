# Fan art: these characters belong to their owners, and the reservation in ASSETS.md does not cover them.
"""Fan-art humans, side on and facing right, each a 6-frame idle laid out pixel by pixel in layers that move apart:
the troll (a stick figure with the trollface, as in the :ujel: emote) and the brawler (Tifa Lockhart).

Run as `python3 -I fanart.py <out dir>`: writes <name>.gif (10x), <name>_x3.gif, <name>_frames.txt,
<name>_sheet_1x.png and <name>_contact.png for each.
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
    """Rows of (y, first x, pixels), "." for none, into {(x, y): colour}."""
    return {(x0 + i, y): c for y, x0, s in rows for i, c in enumerate(s) if c != "."}


def compose(layers):
    """Paint `layers` back to front as (cells, dx, dy, seam): a seam darkens what the layer covers at its edges."""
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


# The troll: a stick figure of thin dark lines, grey gloves round a small submachine gun, and the trollface, laid out
# whole: a big head wider than it is tall, heavy lids over eyes glancing aside, a curled nose, and a grin from cheek
# to cheek with its corners turned up, a row of top teeth, a dark gap and a row of bottom teeth pushed off to the
# right, over a chin off to the right too.
TROLL_FACE = [
    "...wwwwwwwww...",
    ".wwwwwwwwwwwww.",
    "7w0000www0000ww",
    "7w00wwwww00wwww",
    "7ww77w0ww77wwww",
    "70wwwww0wwwww0w",
    "7w00000000000ww",
    "7w0ww7www7ww0ww",
    "..7w000000000w.",
    "...7ww0ww7ww0w.",
    ".....7w00000w..",
    "......7wwwww...",
    "........7ww....",
]
TROLL = {
    "legs": cells([(17, 12, "4"), (18, 12, "4"), (19, 11, "4"), (20, 11, "4"), (21, 10, "4"), (22, 10, "4"),
                   (23, 9, "4"), (24, 9, "4"), (25, 7, "444"), (17, 14, "4"), (18, 15, "4"), (19, 16, "4"),
                   (20, 16, "4"), (21, 16, "4"), (22, 16, "4"), (23, 16, "4"), (24, 16, "4"), (25, 16, "4444")]),
    "body": cells([(y, 13, "4") for y in range(14, 17)]),
    "arms": cells([(14, 14, "44"), (15, 14, "444"), (14, 16, "6"), (15, 17, "6"), (14, 17, "5556"), (13, 18, "4"),
                   (15, 18, "4"), (16, 18, "4")]),
    "head": {(6 + x, 1 + y): c for y, r in enumerate(TROLL_FACE) for x, c in enumerate(r) if c != "."},
}


def troll(up, gun, glance):
    t = TROLL
    head = dict(t["head"])
    if glance:                                 # the eyes slide toward the other side
        head[(9, 4)], head[(10, 4)], head[(16, 4)], head[(17, 4)] = "w", "0", "w", "0"
    return [(t["legs"], 0, 0, None), (t["body"], 0, up, None), (t["arms"], 0, up + gun, None), (head, 0, up, None)]


# The brawler, laid out whole: long dark hair down her back to the waist, bangs across the brow, a strand beside a
# flat-fronted face, a lashed eye with a red-brown iris; a white crop top with a black brace, a bare midriff, a black
# belt and short flared skirt; fists up, the near one forward in a black glove with a steel elbow guard; black
# thigh-high socks, white cuffs and red boots.
BRAWLER = [
    ".....................",
    "..........22222......",
    ".........2344442.....",
    "........223444422....",
    "........22342c00c....",
    "........23422cwRc....",
    "........22422cccc....",
    "........2322cccxc....",
    "........2422ccc.35...",
    "........2427c3ww33...",
    "........2247c3www.35.",
    "........2427c3773333.",
    "........224c6733.....",
    ".........22cccc......",
    ".........2333633.....",
    "..........3353335....",
    ".........335333533...",
    "..........cc.cc......",
    "..........35.35......",
    ".........35...35.....",
    ".........35...35.....",
    "........35.....35....",
    "........35.....35....",
    "........ww.....ww....",
    "........xx.....xx....",
    "........rxxx...rxxx..",
    ".....................",
]
UPPER = 17  # rows above this bob


def brawler(up, jab, blink):
    g = {(x, y): c for y, r in enumerate(BRAWLER) for x, c in enumerate(r) if c != "."}
    if jab:                                            # the near fist punches out a pixel
        for y in (10, 11):
            g[(20, y)] = g[(19, y)]
            g[(19, y)] = g[(18, y)]
    if blink:
        g[(14, 5)], g[(15, 5)] = "c", "c"
    moved = {(x, y + (up if y < UPPER else 0)): c for (x, y), c in g.items() if y < UPPER}
    still = {k: c for k, c in g.items() if k[1] >= UPPER}
    return [(still, 0, 0, None), (moved, 0, 0, None)]


# Per human: how its layers move each frame and the frame time in ms.
HUMANS = {
    "troll": (troll, [(0, 0, 0), (0, -1, 0), (1, 0, 1), (1, 1, 1), (1, 0, 0), (0, 0, 0)], 140),
    "brawler": (brawler, [(0, 0, 0), (0, 0, 0), (1, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 0)], 120),
}
PAD = 5


def render(g, scale, bg):
    img = Image.new("RGB", (W + PAD * 2, H + PAD * 2), bg)
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c != ".":
                img.putpixel((x + PAD, y + PAD), RGB[c])
    return img.resize(((W + PAD * 2) * scale, (H + PAD * 2) * scale), Image.NEAREST)


out = sys.argv[1]
for name, (layers, frames, ms) in HUMANS.items():
    built = [compose(layers(*f)) for f in frames]
    for suffix, scale in (("", 10), ("_x3", 3)):
        imgs = [render(g, scale, RGB["1"]) for g in built]
        imgs[0].save(f"{out}/{name}{suffix}.gif", save_all=True, append_images=imgs[1:], duration=ms, loop=0, disposal=2)
    sheet = Image.new("RGBA", (W * len(built), H), (0, 0, 0, 0))
    with open(f"{out}/{name}_frames.txt", "w") as fh:
        for i, g in enumerate(built):
            fh.write(f"// frame {i}\n[\n" + "".join(f'  "{"".join(r)}",\n' for r in g) + "],\n")
            for y, r in enumerate(g):
                for x, c in enumerate(r):
                    if c != ".":
                        sheet.putpixel((i * W + x, y), RGB[c] + (255,))
    sheet.save(f"{out}/{name}_sheet_1x.png")
    big = [render(g, 10, RGB["1"]) for g in built]
    fw, fh_ = big[0].size
    contact = Image.new("RGB", (fw * 3, fh_ * 2))
    for i, im in enumerate(big):
        contact.paste(im, ((i % 3) * fw, (i // 3) * fh_))
    contact.save(f"{out}/{name}_contact.png")
