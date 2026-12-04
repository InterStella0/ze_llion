# All rights reserved, not under the AGPL: see ASSETS.md.
"""Builds an original armoured human sprite, facing right, in Hadal's sprite text format, and renders it."""
import sys
from PIL import Image

PALETTE = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
           "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
           "#3d7a3a", "#8cc45a"]
KEYS = {"0": 0, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "t": 8, "T": 9, "m": 10, "w": 11, "r": 12,
        "R": 13, "o": 14, "a": 15, "c": 16, "v": 17, "x": 18, "g": 19, "G": 20, "l": 21}
W, H = 21, 27
grid = [["." for _ in range(W)] for _ in range(H)]
owner = [[None for _ in range(W)] for _ in range(H)]


def put(x, y, c, part=None):
    if 0 <= x < W and 0 <= y < H:
        grid[y][x] = c
        if part:
            owner[y][x] = part


def rect(x0, y0, x1, y1, c, part, round_corners=False):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if round_corners and (x in (x0, x1)) and (y in (y0, y1)):
                continue
            put(x, y, c, part)


def front(part):
    """Draw a dark seam on whatever lies behind the edges of `part`."""
    seams = []
    for y in range(H):
        for x in range(W):
            if owner[y][x] != part:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H and owner[ny][nx] not in (None, part):
                    seams.append((nx, ny))
    for x, y in seams:
        grid[y][x] = "1"


# Back to front.
rect(4, 7, 7, 14, "3", "pack", True)          # power pack on the back
for y in (9, 11, 13):
    put(5, y, "R", "pack"); put(6, y, "R", "pack")
rect(4, 3, 6, 6, "5", "coil", True)            # coil
for y in (3, 5):
    rect(4, y, 6, y, "6", "coil")
put(5, 3, "7", "coil")
rect(7, 17, 9, 20, "3", "legb")                # back leg
rect(6, 21, 9, 23, "3", "legb")
rect(5, 24, 9, 25, "2", "legb")
put(7, 21, "4", "legb")                        # knee plate
rect(7, 8, 15, 15, "4", "torso", True)         # torso
rect(13, 9, 15, 13, "5", "torso")              # lit chest plate
put(15, 9, "6", "torso")
rect(8, 15, 15, 16, "r", "belt")
rect(8, 15, 15, 15, "R", "belt")
put(13, 15, "o", "belt")
front("belt")
rect(11, 17, 14, 20, "4", "legf")              # front leg
rect(13, 17, 14, 20, "5", "legf")
rect(12, 21, 15, 23, "4", "legf")
rect(14, 21, 15, 23, "5", "legf")
rect(12, 24, 17, 25, "3", "legf")
rect(14, 24, 17, 24, "4", "legf")
put(14, 21, "6", "legf")                       # knee plate
front("legf")
rect(9, 1, 16, 7, "4", "helm", True)           # helmet
rect(10, 1, 15, 1, "5", "helm")
put(9, 1, ".", None); put(16, 1, ".", None)
grid[1][9] = "."; grid[1][16] = "."
owner[1][9] = None; owner[1][16] = None
rect(11, 2, 14, 2, "5", "helm")
rect(14, 3, 16, 4, "l", "helm")                # visor
put(15, 3, "m", "helm"); put(16, 3, "w", "helm")
put(13, 3, "1", "helm"); put(13, 4, "1", "helm")
for x in (14, 16):
    put(x, 6, "2", "helm")                     # grille
put(15, 6, "R", "helm")
put(9, 5, "3", "helm"); put(9, 6, "3", "helm"); put(10, 6, "3", "helm")
front("helm")
rect(9, 8, 15, 11, "5", "pad", True)           # shoulder pad
rect(10, 8, 14, 8, "6", "pad")
put(12, 9, "6", "pad")
rect(12, 12, 14, 15, "5", "arm")               # arm
put(14, 12, "6", "arm"); put(14, 13, "6", "arm")
rect(12, 16, 15, 17, "4", "arm", True)         # gauntlet
put(14, 16, "5", "arm")
front("arm")
front("pad")

# Outline: every empty pixel touching the sprite.
outline = []
for y in range(H):
    for x in range(W):
        if grid[y][x] != ".":
            continue
        if any(0 <= x + dx < W and 0 <= y + dy < H and grid[y + dy][x + dx] not in (".",)
               for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            outline.append((x, y))
for x, y in outline:
    grid[y][x] = "0"

# Sparks around the coil and pack, drawn after the outline so they float.
for x, y, c in ((5, 0, "w"), (4, 1, "7"), (6, 1, "7"), (3, 2, "7"), (7, 2, "6"), (2, 9, "7"), (2, 10, "w"), (1, 11, "7"), (3, 7, "6"),
                (17, 10, "7"), (18, 9, "6")):
    if grid[y][x] == ".":
        grid[y][x] = c

rows = ["".join(r) for r in grid]
open(sys.argv[1] + ".txt", "w").write("\n".join(f'"{r}",' for r in rows) + "\n")

scale = 12
pad = 4
img = Image.new("RGB", ((W + pad * 2) * scale * 2, (H + pad * 2) * scale), "#0a0d18")
right = Image.new("RGB", ((W + pad * 2) * scale, (H + pad * 2) * scale), "#2e4a6e")
img.paste(right, ((W + pad * 2) * scale, 0))
for ox in (0, (W + pad * 2) * scale):
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c == ".":
                continue
            col = PALETTE[KEYS[c]]
            for yy in range(scale):
                for xx in range(scale):
                    img.putpixel((ox + (x + pad) * scale + xx, (y + pad) * scale + yy), tuple(int(col[i:i + 2], 16) for i in (1, 3, 5)))
img.save(sys.argv[1] + "_x12.png")
one = Image.new("RGBA", (W, H), (0, 0, 0, 0))
for y, r in enumerate(rows):
    for x, c in enumerate(r):
        if c != ".":
            col = PALETTE[KEYS[c]]
            one.putpixel((x, y), tuple(int(col[i:i + 2], 16) for i in (1, 3, 5)) + (255,))
one.save(sys.argv[1] + "_1x.png")
print("\n".join(rows))
