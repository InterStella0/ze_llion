# All rights reserved, not under the AGPL: see ASSETS.md.
"""The kill feed's icons, drawn for ze_llion (not traced from any game): a skull and crossbones for a death by one's own
hand or by the map, a zombie for an infection, a Negev and an AK-47, and a headshot. Each is drawn in "W" (the icon's
white), "D" (its dark detail), "E" (an eye) and "X" (blood or eyes); a dark outline is added round each.

The feed's names are the players on zegraph's busiest server right now (a ZE round is one server's players).

Run as `python3 -I killfeed.py <out dir>`: writes icons.png (10x), feed.png (a kill feed at 4x), icons.txt, and the game-size icons-small.txt and icons-small.png.
"""
import json
import random
import re
import sys
import urllib.request
from collections import Counter
from pathlib import Path
from PIL import Image

P = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
     "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
     "#3d7a3a", "#8cc45a"]
K = dict(zip("01234567tTmwrRoacvxgGl", range(22)))
RGB = {k: tuple(int(P[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in K.items()}
INK = {"W": "c", "S": "7", "X": "x", "D": "6", "E": "0"}
NEAR = ((1, 0), (-1, 0), (0, 1), (0, -1))

SKULL = [
    "W.........W",
    "WW.WWWWW.WW",
    ".WWWWWWWWW.",
    "..WWWWWWW..",
    "..W..W..W..",
    "..W..W..W..",
    "..WWW.WWW..",
    "...WWWWW...",
    ".WWW.W.WWW.",
    "WW.......WW",
    "W.........W",
]

ZOMBIE = [
    "...WW.......",
    "..WWWW......",
    "..WWXW......",
    "...WW.......",
    "..WWWWWWWWW.",
    ".WWWWW......",
    ".WWWWWWWWWW.",
    ".WWWW.......",
    ".WWWW.......",
    "..WWW.......",
    "..W.WW......",
    ".WW..WW.....",
    ".W....W.....",
    "WW....WW....",
]

AK47 = [
    "...........................W...",
    ".........WWWWWWWWWWWWWWWWWWWW..",
    "WW......WWWWWWWWWWWWWWWWWWWWWWW",
    "WWWWWWWWWWWWWWWWWWWWWWWWW......",
    "WWWWWWWW.WWWWWWWW..............",
    "WWWW....WWW.WWW................",
    "WW......WWW..WWW...............",
    ".......WWW....WWW..............",
    "...............WWW.............",
    "................WW.............",
]

NEGEV = [
    "..............WWWWW.................",
    "..............W...W..............W..",
    "WW......WWWWWWWWWWWWWWWWWWWWWWWWWWWW",
    "WWWWWWWWWWWWWWWWWWWDWDWDWDWDWW......",
    "WWWWWWWWWWWWWWWWWWWWWWWWWWWWW.......",
    "WWW.....WW.WWWWWW....WWWWWWWWW......",
    "WW......WW.WDDDDW...................",
    "W......WW..WDDDDW...................",
    ".......WW..WWWWWW...................",
]

HEADSHOT = [
    "...WWWW......",
    "..WWWWWW..X..",
    ".WWWWW...W..X",
    ".WWWWWW.....X",
    "WWWWWWWW.X...",
    "..EWWWWW.....",
    "WWWWWWWW.....",
    ".WWWWWWW.....",
    "..WWWWWW.....",
    ".WWWWWWW.....",
    "....WWWW.....",
    "....WWWW.....",
]

ICONS = {"skull": SKULL, "zombie": ZOMBIE, "negev": NEGEV, "ak47": AK47, "headshot": HEADSHOT}

# The same icons at the game's size, seven rows high, so a line of the feed is as tall as its words.
SMALL = {
    "skull": [
        "W.....W",
        ".WWWWW.",
        "WW.W.WW",
        ".WWWWW.",
        "..W.W..",
        ".W...W.",
        "W.....W",
    ],
    "zombie": [
        ".WW.....",
        ".WX.....",
        "WWWWWWW.",
        ".WW.....",
        ".WW.....",
        ".W.W....",
        "W...W...",
    ],
    "negev": [
        "........WWW.......W.",
        "WW...WWWWWWWWWWWWWWW",
        "WWWWWWWWWDWDWDWWW...",
        "WWW..WW.WDDW........",
        "WW...W..WDDW........",
        "........WWWW........",
    ],
    "ak47": [
        "................W.",
        "......WWWWWWWWWWWW",
        "WW...WWWWWWWWWWW..",
        "WWWWWWWWWW.WW.....",
        "WWW...WW...WW.....",
        "......W.....W.....",
    ],
    "headshot": [
        "..WWW..X.",
        ".WWWWW..X",
        "WWWWW...X",
        ".EWWW.X..",
        "WWWWW....",
        ".WWWW....",
        "..WW.....",
    ],
}


def finish(rows):
    """Colours an icon and adds its outline, one pixel all round."""
    w, h = max(map(len, rows)) + 2, len(rows) + 2
    g = [["."] * w for _ in range(h)]
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c != ".":
                g[y + 1][x + 1] = INK[c]
    edge = [(x, y) for y in range(h) for x in range(w) if g[y][x] == "." and any(
        0 <= x + dx < w and 0 <= y + dy < h and g[y + dy][x + dx] not in ".0" for dx, dy in NEAR)]
    for x, y in edge:
        g[y][x] = "0"
    return ["".join(r) for r in g]


def medium_font():
    source = (Path(__file__).parent / "../../src/web/pixel/font.ts").read_text()
    block = source[source.index("const MEDIUM = {"):]
    block = block[:block.index("};")]
    glyphs = {}
    for key, rows in re.findall(r'(?:"((?:\\.|[^"])+)"|\'(.)\'|(\w)): "([^"]+)"', block) and [
            (a or b or c, r) for a, b, c, r in re.findall(r'(?:"((?:\\.|[^"])+)"|\'(.)\'|(\w)): "([^"]+)"', block)]:
        glyphs[key.replace('\\"', '"')] = rows.split("/")
    return glyphs


FONT = medium_font()


def text_rows(text):
    """The words as sprite rows (7 high plus descenders) in a single colour "#"."""
    out = [[] for _ in range(9)]
    for i, ch in enumerate(text):
        if ch == " ":
            for r in out:
                r.extend("." * 4)
            continue
        g = FONT[ch]
        w = len(g[0])
        for y in range(9):
            out[y].extend(g[y] if y < len(g) else "." * w)
            out[y].append(".")
    return ["".join(r) for r in out]


def paste(canvas, rows, x, y, colour=None):
    for dy, row in enumerate(rows):
        for dx, c in enumerate(row):
            if c != "." and 0 <= y + dy < len(canvas) and 0 <= x + dx < len(canvas[0]):
                canvas[y + dy][x + dx] = colour if c == "#" else c


def save(canvas, path, scale):
    h, w = len(canvas), len(canvas[0])
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            px[x, y] = RGB[canvas[y][x]]
    img.resize((w * scale, h * scale), Image.NEAREST).save(path)


HUMAN, ZED, PLAIN = "7", "a", "c"
PLAYING = "https://zegraph.xyz/data/api/communities/all/players/playing"


def zegraph_names():
    """The names of the players on zegraph's busiest server, leaving out anyone anonymous or hidden."""
    with urllib.request.urlopen(urllib.request.Request(PLAYING, headers={"User-Agent": "ze_llion-design"}), timeout=20) as r:
        playing = json.load(r)["data"]
    busiest = Counter(p["server_id"] for p in playing).most_common(1)[0][0]
    return [d["name"] for p in playing if p["server_id"] == busiest for d in [p["player_detail"]]
            if not d["is_anonymous"] and not d["hidden_from_others"] and d["name"] != "Anonymous"]


def feed_lines(names):
    """Who, how and whom for each line of the feed, as in the game. Only names this script's font can draw are used,
    and long ones are cut as the game's feed would."""
    usable = [n if len(n) <= 14 else n[:13].rstrip() + "..." for n in names if n.strip() and all(c == " " or c in FONT for c in n)]
    a, b, c, d, e, f, g = random.Random(len(usable)).sample(usable, 7)
    return [
        [(a, HUMAN), ("skull",), (a, HUMAN)],
        [(b, ZED), ("zombie",), (c, ZED)],
        [("world", PLAIN), ("skull",), (d, ZED)],
        [(e, HUMAN), ("negev",), ("headshot",), (f, ZED)],
        [(g, HUMAN), ("ak47",), ("headshot",), (b, ZED)],
    ]


WIDE = 220


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    done = {name: finish(rows) for name, rows in ICONS.items()}
    (out / "icons.txt").write_text("".join(f"{name}:\n" + "\n".join(rows) + "\n\n" for name, rows in done.items()))
    small = {name: finish(rows) for name, rows in SMALL.items()}
    (out / "icons-small.txt").write_text("".join(f"{name}:\n" + "\n".join(rows) + "\n\n" for name, rows in small.items()))
    sheet = [["2"] * (sum(len(r[0]) for r in small.values()) + 4 * 6) for _ in range(9 + 8)]
    x = 4
    for rows in small.values():
        paste(sheet, rows, x, 4)
        x += len(rows[0]) + 4
    save(sheet, out / "icons-small.png", 10)

    gap = 4
    width = sum(len(r[0]) for r in done.values()) + gap * (len(done) + 1)
    height = max(len(r) for r in done.values()) + gap * 2
    sheet = [["2"] * width for _ in range(height)]
    x = gap
    for rows in done.values():
        paste(sheet, rows, x, gap + (height - gap * 2 - len(rows)) // 2)
        x += len(rows[0]) + gap
    save(sheet, out / "icons.png", 10)

    lines = feed_lines(zegraph_names())
    line = 18
    feed = [["1"] * WIDE for _ in range(line * len(lines) + 6)]
    for i, parts in enumerate(lines):
        pieces = []
        for part in parts:
            if len(part) == 2:
                pieces.append((text_rows(part[0]), part[1], 1))
            else:
                pieces.append((done[part[0]], None, 0))
        total = sum(len(rows[0]) for rows, _, _ in pieces) + 3 * (len(pieces) - 1)
        top = 3 + i * line
        x = WIDE - 4 - total
        for y in range(top, top + line - 2):
            for bx in range(x - 3, WIDE - 1):
                feed[y][bx] = "2"
        for rows, colour, is_text in pieces:
            y = top + (3 if is_text else (line - 2 - len(rows)) // 2)
            paste(feed, rows, x, y, colour)
            x += len(rows[0]) + 3
    save(feed, out / "feed.png", 4)


if __name__ == "__main__":
    main(sys.argv[1])
