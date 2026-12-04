# All rights reserved, not under the AGPL: see ASSETS.md.
"""The Mars base: an original side-on backdrop for the sideways run, in eight sections from left to right.

It takes its mood from a ZE Mars escape (cold green-grey steel, a red outdoor yard under a dusty dome, a blue-lit
vending room, a warm bunker at the end), not its layout or textures. The floor is anchored to the bottom and the walls
repeat upward, so the same art fits a short desktop frame or a tall phone one.

Run as `python3 -I mars.py <out dir>`: writes mars_1x.png (the whole strip at game size), mars_x3.png, mars_sections.png
(each section at 2x, with its name), mars_game.png (one desktop frame with a human and a zombie), mars_phone.png (a tall
phone frame) and mars_palette.png.
"""
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter
import re
import os

# The backdrop's own colours. They are meant as a block added after the game's 22, so that the humans, zombies and
# words keep theirs on every day's theme.
MARS = {
    "K": "#05060b",                                                               # void
    "S0": "#111917", "S1": "#1c2624", "S2": "#2a3531", "S3": "#3b4741",          # steel, dark to light
    "S4": "#505d55", "S5": "#6c7b6f", "S6": "#9cab9c", "W": "#f2f6ec",
    "B0": "#0a111e", "B1": "#182539", "B2": "#2d4772", "B3": "#76a6dc",          # vending-room blue
    "R0": "#2b150d", "R1": "#4d2516", "R2": "#723822", "R3": "#9a5133", "R4": "#c47d50",  # Mars rust
    "D0": "#e1d0a4", "D1": "#f7efcf",                                             # dust, dome light
    "N1": "#6b5135", "N2": "#94744f", "N3": "#bc9d6b",                            # bunker sand
    "C0": "#48422a", "C1": "#7e7548",                                             # crate olive
    "Y": "#d6b02c", "X": "#7e1616",                                               # hazard yellow, blood red
}
NAMES = list(MARS)
RGB = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for k, v in MARS.items()}

# One step lighter and one step darker, for the light pools and shadows.
RAMPS = [["K", "S0", "S1", "S2", "S3", "S4", "S5", "S6", "W"], ["B0", "B1", "B2", "B3", "W"],
         ["R0", "R1", "R2", "R3", "R4", "D0", "D1"], ["N1", "N2", "N3", "D0"], ["C0", "C1", "N3"]]
UP, DOWN = {}, {}
for ramp in RAMPS:
    for a, b in zip(ramp, ramp[1:]):
        UP.setdefault(a, b)
        DOWN.setdefault(b, a)

BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]


def dither(x, y, t):
    """The game's ordered dither: true for a fraction t of pixels."""
    return t * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5


def rnd(a, b):
    h = (a * 374761393 + b * 668265263) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967296


SEC = 240
SECTIONS = ["Red yard", "Cargo bay", "Shutter hall", "Concrete tunnel", "Airlock", "Lift", "Vending room", "Bunker"]


class Strip:
    def __init__(self, h):
        self.w, self.h = SEC * len(SECTIONS), h
        self.g = [["K"] * self.w for _ in range(h)]
        self.lit = set()   # glowing pixels: (x, y) -> bloom colour
        self.glow = {}
        self.floor = h - 30      # the walking surface: feet stand on this row
        self.ceil = 20           # the ceiling slab's lower edge

    def put(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.g[y][x] = c

    def get(self, x, y):
        return self.g[y][x] if 0 <= x < self.w and 0 <= y < self.h else None

    def rect(self, x0, y0, x1, y1, c):
        for y in range(max(0, y0), min(self.h, y1 + 1)):
            for x in range(max(0, x0), min(self.w, x1 + 1)):
                self.g[y][x] = c

    def emit(self, x, y, c, bloom):
        self.put(x, y, c)
        if 0 <= x < self.w and 0 <= y < self.h:
            self.glow[(x, y)] = bloom

    def shade(self, x, y, steps):
        c = self.get(x, y)
        if c is None or (x, y) in self.glow:
            return
        for _ in range(abs(steps)):
            c = (UP if steps > 0 else DOWN).get(c, c)
        self.g[y][x] = c

    def pool(self, cx, cy, rx, ry, strength, x0=None, x1=None):
        """A pool of light: pixels near (cx, cy) step up their ramp, dithered at the edge."""
        x0 = cx - rx if x0 is None else max(x0, cx - rx)
        x1 = cx + rx if x1 is None else min(x1, cx + rx)
        for y in range(max(0, cy - ry), min(self.h, cy + ry + 1)):
            for x in range(x0, x1 + 1):
                d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
                if d >= 1:
                    continue
                a = strength * (1 - d ** 0.5) ** 1.3
                steps = int(a) + (1 if dither(x, y, a - int(a)) else 0)
                if steps:
                    self.shade(x, y, steps)

    def dark(self, x0, y0, x1, y1, steps, fade=0):
        """Darkens a box; with `fade`, the darkening thins out over that many columns on each side."""
        for y in range(max(0, y0), min(self.h, y1 + 1)):
            for x in range(x0, x1 + 1):
                t = 1.0
                if fade:
                    t = min(1.0, (x - x0 + 1) / fade, (x1 - x + 1) / fade)
                if dither(x, y, t):
                    self.shade(x, y, -steps)

    # Shared pieces ---------------------------------------------------------------------------------------------------

    def ceiling(self, x0, x1, base="S2", seam="S1", speck="S3", panel=48):
        for y in range(0, self.ceil + 1):
            for x in range(x0, x1):
                c = base
                if rnd(x, y * 7) < 0.08:
                    c = speck
                if (x - x0) % panel == 0 or y == self.ceil - 1:
                    c = seam
                if y == self.ceil:
                    c = "K"
                self.g[y][x] = c

    def corrugated(self, x0, x1, ramp=("S2", "S3", "S3", "S3", "S3", "S2"), seam="S1", top=None):
        top = self.ceil + 1 if top is None else top
        for y in range(top, self.floor):
            up = self.floor - y
            for x in range(x0, x1):
                c = ramp[(x - x0) % len(ramp)]
                if up % 44 == 0:
                    c = seam
                elif up % 44 == 1:
                    c = DOWN.get(c, c)
                elif rnd(x // 3, y // 14) < 0.025 and dither(x, y, 0.5):
                    c = DOWN.get(c, c)       # streaks of grime
                self.g[y][x] = c
        # A baseboard.
        self.rect(x0, self.floor - 7, x1 - 1, self.floor - 1, seam)
        self.rect(x0, self.floor - 8, x1 - 1, self.floor - 8, "S4")

    def plate(self, x0, x1, ramp=("S1", "S3", "S4", "S5"), face=("S0", "S1", "S2")):
        """Diamond plate: the walking surface, then the floor's front edge down to the bottom of the frame."""
        lo, mid, hi, top = ramp
        for y in range(self.floor, self.floor + 9):
            for x in range(x0, x1):
                c = mid
                k = (x + (y - self.floor) * 2) % 6
                if (y - self.floor) % 3 == 1 and k in (0, 1):
                    c = hi
                elif (y - self.floor) % 3 == 2 and k in (0, 1):
                    c = lo
                if y == self.floor:
                    c = top
                self.g[y][x] = c
        for y in range(self.floor + 9, self.h):
            for x in range(x0, x1):
                c = face[0] if y > self.floor + 10 else face[2]
                if y > self.floor + 10 and (x - x0) % 16 == 4 and (y - self.floor) % 8 == 5:
                    c = face[2]   # rivets
                self.g[y][x] = c

    def tube(self, x, y, length, glass="W", bloom="W", cap="S4"):
        self.rect(x - 1, y - 1, x + length, y - 1, "S1")
        self.put(x - 1, y, cap)
        self.put(x + length, y, cap)
        for i in range(length):
            self.emit(x + i, y, glass, bloom)

    def crate(self, x, w, h, ramp=("C0", "C1", "N3")):
        dark, body, light = ramp
        y1 = self.floor - 1
        y0 = y1 - h + 1
        self.rect(x, y0, x + w - 1, y1, body)
        for yy in range(y0, y1 + 1):
            for xx in (x, x + 1, x + w - 2, x + w - 1):
                self.put(xx, yy, dark)
        for xx in range(x, x + w):
            for yy in (y0, y0 + 1, y1 - 1, y1):
                self.put(xx, yy, dark)
            self.put(xx, y0, light)
        for xx in range(x + 2, x + w - 2):
            if (xx - x) % 6 == 0:
                for yy in range(y0 + 2, y1 - 1):
                    self.put(xx, yy, DOWN.get(body, body))   # planks
        for xx in range(x - 1, x + w + 2):
            self.shade(xx, self.floor, -2)              # contact shadow
            self.shade(xx, self.floor + 1, -1)

    def switch_box(self, x, y, pipe_from=None, button="X"):
        pipe_from = self.ceil + 1 if pipe_from is None else pipe_from
        for yy in range(pipe_from, y):
            self.put(x + 2, yy, "S1")
            self.put(x + 3, yy, "S4" if yy % 14 else "S5")   # brackets on the pipe
        self.rect(x, y, x + 5, y + 9, "S2")
        self.rect(x, y, x + 5, y, "S4")
        for yy in (y + 3, y + 6):
            self.emit(x + 2, yy, button, "X")
            self.put(x + 3, yy, "R3")

    def shutter(self, x0, x1, y0, window=False):
        self.rect(x0 - 3, y0 - 3, x1 + 3, self.floor - 1, "S0")
        for y in range(y0, self.floor):
            c = ("S4", "S3", "S2")[(y - y0) % 3]
            for x in range(x0, x1 + 1):
                self.g[y][x] = c
        if window:
            wy = y0 + (self.floor - y0) // 3
            self.rect(x0 + 5, wy, x1 - 5, wy + 7, "S1")
            for y in range(wy + 1, wy + 7):
                for x in range(x0 + 6, x1 - 5):
                    self.g[y][x] = "S3" if (x + y) % 4 == 0 or (x - y) % 4 == 0 else "S0"

    def vent(self, x, y, w, h):
        self.rect(x, y, x + w - 1, y + h - 1, "S5")
        for yy in range(y + 1, y + h - 1):
            self.rect(x + 1, yy, x + w - 2, yy, "W" if yy % 2 else "S2")

    def hazard(self, x0, y0, x1, y1, band=3):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.put(x, y, "Y" if ((x + y) // band) % 2 else "K")

    def bulkhead(self, x):
        """The frame between two sections: a steel column with hazard stripes at its foot."""
        self.rect(x - 5, 0, x + 4, self.floor - 1, "S1")
        self.rect(x - 5, 0, x - 5, self.floor - 1, "S3")
        self.rect(x + 4, 0, x + 4, self.floor - 1, "K")
        for y in range(6, self.floor - 12, 12):
            self.put(x - 2, y, "S4")
            self.put(x + 1, y, "S4")
        self.hazard(x - 4, self.floor - 12, x + 3, self.floor - 1)


# The sections -----------------------------------------------------------------------------------------------------


def cargo_bay(s, x0):
    s.ceiling(x0, x0 + SEC)
    s.corrugated(x0, x0 + SEC)
    s.plate(x0, x0 + SEC)
    # A slatted, rusting vent panel on the left wall.
    for y in range(s.floor - 70, s.floor - 8):
        for x in range(x0 + 6, x0 + 40):
            c = ("R1", "S2", "C0", "S1")[(y // 2 + x // 17) % 4] if y % 4 < 3 else "S0"
            s.put(x, y, c)
    s.shutter(x0 + 70, x0 + 125, s.floor - 58)
    s.switch_box(x0 + 54, s.floor - 50)
    s.switch_box(x0 + 136, s.floor - 50)
    s.tube(x0 + 160, s.floor - 54, 18)
    s.pool(x0 + 169, s.floor - 54, 46, 40, 2.6)
    s.crate(x0 + 158, 22, 20)
    s.crate(x0 + 196, 28, 18)


def red_yard(s, x0):
    sky_bottom = s.floor - 56
    # The dome overhead: dusty light with a faint grid and smudges.
    for y in range(0, s.floor):
        for x in range(x0, x0 + SEC):
            c = "D1"
            if ((x % 16 == 0) or ((s.floor - y) % 14 == 0)) and dither(x, y, 0.5):
                c = "D0"
            if rnd(x // 14, y // 8) < 0.16 and dither(x, y, 0.4 * rnd(x // 14 + 3, y // 8))  :
                c = "N3" if rnd(x // 14, y // 8 + 1) < 0.3 else "D0"
            s.g[y][x] = c
    # A far ridge on the right, rising out of shot.
    for x in range(x0 + 130, x0 + SEC):
        top = sky_bottom - int((x - x0 - 130) * 0.55) - int(4 * rnd(x // 6, 1))
        for y in range(max(0, top), s.floor):
            s.g[y][x] = "R1" if (y - top) > 6 and dither(x, y, 0.25 + 0.2 * rnd(x // 9, y // 7)) else "R2"
        s.put(x, top, "R3")
        s.put(x, top + 1, "R3" if x % 2 else "R2")
    # A distant scaffold platform.
    s.rect(x0 + 96, sky_bottom - 14, x0 + 150, sky_bottom - 12, "R3")
    s.rect(x0 + 98, sky_bottom - 22, x0 + 100, sky_bottom - 1, "R3")
    s.rect(x0 + 146, sky_bottom - 22, x0 + 148, sky_bottom - 1, "R3")
    s.rect(x0 + 98, sky_bottom - 11, x0 + 148, sky_bottom - 8, "R1")
    # A block of the base on the left, with louvred vents.
    s.rect(x0, sky_bottom - 60, x0 + 70, s.floor, "R2")
    s.rect(x0 + 70, sky_bottom - 60, x0 + 72, s.floor, "R1")
    for vx in (x0 + 10, x0 + 38):
        s.rect(vx, sky_bottom - 50, vx + 22, sky_bottom - 30, "R1")
        for y in range(sky_bottom - 49, sky_bottom - 30, 2):
            s.rect(vx + 1, y, vx + 21, y, "R4")
    # The yard wall: lit rust, scratched, and in shadow on the right.
    for y in range(sky_bottom, s.floor):
        for x in range(x0, x0 + SEC):
            c = "R2"
            if y == sky_bottom:
                c = "R4"
            elif y == sky_bottom + 1:
                c = "R3"
            elif rnd(x // 2, y // 2) < 0.07:
                c = "R1"
            s.g[y][x] = c
    for k in range(9):
        sx = x0 + 18 + k * 25
        for i in range(8):
            s.put(sx + i // 2, sky_bottom + 8 + i, "R0")
            s.put(sx + 3 + i // 2, sky_bottom + 7 + i, "R1")
    s.dark(x0 + 170, sky_bottom, x0 + SEC - 1, s.floor - 1, 1, fade=12)
    # A doorway back into the base on the left, lit inside.
    s.rect(x0 + 4, s.floor - 42, x0 + 34, s.floor - 1, "S1")
    s.rect(x0 + 7, s.floor - 39, x0 + 31, s.floor - 1, "S2")
    for x in range(x0 + 9, x0 + 31, 4):
        s.rect(x, s.floor - 38, x, s.floor - 1, "S3")
    s.tube(x0 + 13, s.floor - 34, 12)
    s.plate(x0, x0 + SEC, ramp=("R1", "R2", "R3", "R4"), face=("R0", "R1", "R2"))
    for x in range(x0, x0 + SEC):
        if rnd(x // 7, 3) < 0.3:
            s.shade(x, s.floor + 3 + int(rnd(x, 9) * 4), -1)   # boot scuffs


def shutter_hall(s, x0):
    s.ceiling(x0, x0 + SEC, panel=60)
    s.corrugated(x0, x0 + SEC)
    s.plate(x0, x0 + SEC)
    # Stairs climbing to the left.
    for i in range(7):
        top = s.floor - 6 * (i + 1)
        right = x0 + 52 - i * 7
        s.rect(x0, top, right, s.floor - 1, "S1")
        s.rect(x0, top, right, top, "S4")
        s.rect(x0, top + 1, right, top + 1, "S2")
    # An observation window with a dirty mesh, and a smear on the glass.
    wx0, wx1, wy0, wy1 = x0 + 78, x0 + 142, s.floor - 56, s.floor - 34
    s.rect(wx0 - 2, wy0 - 2, wx1 + 2, wy1 + 2, "S1")
    for y in range(wy0, wy1 + 1):
        for x in range(wx0, wx1 + 1):
            s.g[y][x] = "S3" if (x + y) % 5 == 0 or (x - y) % 5 == 0 else "S0"
    for x, y in ((112, 6), (113, 7), (114, 6), (116, 9), (118, 8), (121, 11), (111, 10)):
        s.put(x0 + x, wy0 + y, "X")
    s.shutter(x0 + 158, x0 + 200, s.floor - 62, window=True)
    s.switch_box(x0 + 216, s.floor - 50)
    # A ceiling light.
    s.rect(x0 + 112, s.ceil + 1, x0 + 140, s.ceil + 2, "S4")
    for x in range(x0 + 114, x0 + 139):
        s.emit(x, s.ceil + 3, "W", "W")
    s.pool(x0 + 126, s.ceil + 4, 80, 56, 2.2, x0, x0 + SEC - 1)
    # A trail of blood across the floor.
    for x in range(x0 + 60, x0 + 150):
        n = rnd(x // 3, 5)
        for y in range(s.floor + 1, s.floor + 2 + int(n * 3 * (1 - abs(x - x0 - 105) / 50))):
            s.put(x, y, "X" if n > 0.25 else "R1")


def concrete_tunnel(s, x0):
    s.ceiling(x0, x0 + SEC, base="S3", seam="S2", speck="S4", panel=32)
    s.corrugated(x0, x0 + SEC)
    s.plate(x0, x0 + SEC)
    # Pipes along the wall.
    for i, c in enumerate(("S5", "S3", "S1")):
        s.rect(x0, s.floor - 64 + i, x0 + 70, s.floor - 64 + i, c)
        s.rect(x0, s.floor - 60 + i, x0 + 70, s.floor - 60 + i, c)
    # A dark tunnel mouth with steam drifting out of it.
    tx0, tx1 = x0 + 74, x0 + 108
    for y in range(s.ceil + 6, s.floor):
        for x in range(tx0, tx1):
            s.g[y][x] = "S1" if x - tx0 < 4 else "S0"
    for y in range(s.floor - 56, s.floor - 16):
        for x in range(tx0 - 16, tx1 + 12):
            d = ((x - tx0 - 10) / 26) ** 2 + ((y - s.floor + 36 + 0.25 * (x - tx0)) / 12) ** 2
            if d < 1 and dither(x, y, (1 - d) * 0.55 * (0.6 + 0.4 * rnd(x // 5, y // 4))):
                s.g[y][x] = "S5" if d > 0.35 else "S6"
    # A vent above two crates.
    s.vent(x0 + 14, s.floor - 50, 28, 12)
    s.crate(x0 + 10, 22, 16)
    s.crate(x0 + 34, 22, 16)
    s.tube(x0 + 128, s.floor - 58, 16)
    s.pool(x0 + 136, s.floor - 58, 44, 44, 2.6)
    # A heavy beam dropping from the ceiling, and its pillar.
    s.rect(x0 + 160, s.ceil - 2, x0 + SEC - 1, s.ceil + 12, "S1")
    s.rect(x0 + 160, s.ceil + 13, x0 + SEC - 1, s.ceil + 13, "K")
    for y in range(s.ceil + 14, s.floor):
        for x in range(x0 + 172, x0 + 192):
            s.g[y][x] = "S1" if (x - x0) % 3 else "S2"
        s.put(x0 + 172, y, "S4")
    s.dark(x0 + 193, s.ceil + 14, x0 + 206, s.floor - 1, 1, fade=6)


def airlock(s, x0):
    s.ceiling(x0, x0 + SEC, base="S1", seam="S0", speck="S2")
    s.corrugated(x0, x0 + SEC, ramp=("S1", "S2", "S2", "S3", "S2", "S1"), seam="S0")
    s.plate(x0, x0 + SEC)
    # A mesh grate under the ceiling.
    for y in range(s.ceil + 1, s.ceil + 14):
        for x in range(x0, x0 + SEC):
            if (x + y) % 4 == 0 or (x - y) % 4 == 0:
                s.g[y][x] = "S3"
    # The round door: an octagon of pale steel with a hazard band down it.
    cx, r = x0 + 90, 54
    cy = s.floor - r - 2
    cut = int(r * 0.42)
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            dx, dy = abs(x - cx), abs(y - cy)
            if dx + dy > 2 * r - cut:
                continue
            edge = dx + dy > 2 * r - cut - 2 or dx >= r - 1 or dy >= r - 1
            c = "K" if edge else ("S5" if x < cx - 10 else "S4")
            if not edge and rnd(x // 4, y // 4) < 0.05:
                c = DOWN[c]
            s.put(x, y, c)
    s.hazard(cx - 22, cy - r + 2, cx - 15, cy + r - 2)
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - 22, cx - 14):
            dx, dy = abs(x - cx), abs(y - cy)
            if dx + dy > 2 * r - cut - 2 or dy >= r - 1:
                s.put(x, y, "K")
    # A warning lamp over the door, and the door's buttons on a pipe.
    s.rect(cx - 5, cy - r - 4, cx + 5, cy - r - 3, "S1")
    for y, half in ((cy - r - 8, 2), (cy - r - 7, 3), (cy - r - 6, 4), (cy - r - 5, 4)):
        for x in range(cx - half, cx + half + 1):
            s.emit(x, y, "R4" if abs(x - cx) < half else "R3", "X")
    s.switch_box(x0 + 176, s.floor - 66, pipe_from=s.ceil + 14)
    s.pool(cx, cy - r - 5, 60, 30, 1.6)


def lift(s, x0):
    s.ceiling(x0, x0 + SEC, base="S1", seam="S0", speck="S2")
    # Dark stone around the shaft.
    for y in range(s.ceil + 1, s.floor):
        for x in range(x0, x0 + SEC):
            c = "S1"
            if (s.floor - y) % 30 == 0 or (x - x0 + ((s.floor - y) // 30) * 20) % 40 == 0:
                c = "S0"
            elif rnd(x // 2, y // 2) < 0.1:
                c = "S2"
            s.g[y][x] = c
    s.plate(x0, x0 + SEC)
    # The car: bright inside, seen through its open doorway.
    lx0, lx1, ly0 = x0 + 42, x0 + 196, s.floor - 92
    s.rect(lx0 - 6, ly0 - 10, lx1 + 6, s.floor - 1, "S2")
    s.rect(lx0 - 6, ly0 - 10, lx1 + 6, ly0 - 7, "S4")   # door track
    s.rect(lx0 - 6, ly0 - 6, lx1 + 6, ly0 - 6, "S5")
    s.rect(lx0, ly0, lx1, s.floor - 1, "W")
    inset, top = 24, 18
    for y in range(ly0, s.floor):
        t = (y - ly0) / max(1, s.floor - ly0)
        for x in range(lx0, lx1 + 1):
            side = x < lx0 + inset or x > lx1 - inset
            roof = y < ly0 + top
            if roof:
                k = (y - ly0) / top
                if x < lx0 + inset * k or x > lx1 - inset * k:
                    s.g[y][x] = "S5"
                    continue
                s.g[y][x] = "S4" if (x + 2 * y) % 4 else "S5"     # plate roof
            elif side:
                s.g[y][x] = "S5" if dither(x, y, 0.15 + 0.35 * t) else "S6"
            else:
                s.g[y][x] = "S6" if dither(x, y, max(0.0, t - 0.55) * 1.4) or rnd(x, y) < 0.015 else "W"
        if y > s.floor - 12:
            for x in range(lx0 + 1, lx1):
                s.g[y][x] = "S5" if (x + y) % 3 else "S4"   # the car's floor
    for x in range(lx0 + 50, lx1 - 50):
        s.emit(x, ly0 + top - 3, "W", "W")
    # The call panel: up and down.
    px, py = lx0 + 30, ly0 + 40
    s.rect(px, py, px + 6, py + 15, "S0")
    for oy, arrow in ((2, ((3, 0), (2, 1), (3, 1), (4, 1), (3, 2), (3, 3))),
                      (9, ((3, 0), (3, 1), (2, 2), (3, 2), (4, 2), (3, 3)))):
        s.rect(px + 1, py + oy, px + 5, py + oy + 4, "B2")
        for ax, ay in arrow:
            s.emit(px + ax, py + oy + ay, "W", "B3")
    s.pool(x0 + 119, s.floor - 2, 110, 20, 1.6)


def vending_room(s, x0):
    s.ceiling(x0, x0 + SEC, base="B1", seam="B0", speck="B2")
    for y in range(s.ceil + 1, s.floor):
        for x in range(x0, x0 + SEC):
            c = "S1" if dither(x, y, 0.5) else "B1"
            if (x - x0) % 30 == 0 or (s.floor - y) % 36 == 0:
                c = "S0"
            s.g[y][x] = c
    s.plate(x0, x0 + SEC, ramp=("B0", "B1", "B2", "B3"), face=("K", "B0", "B1"))
    s.crate(x0 + 4, 26, 20, ramp=("K", "S0", "S2"))
    # Four drinks machines, one with its light on.
    for i in range(4):
        mx = x0 + 96 + i * 30
        top = s.floor - 58
        bright = i == 2
        s.rect(mx, top, mx + 27, s.floor - 1, "B0")
        s.rect(mx + 2, top + 2, mx + 19, s.floor - 9, "B3" if bright else "B2")
        for y in range(top + 2, s.floor - 8):
            for x in range(mx + 2, mx + 20):
                if rnd(x, y) < 0.05:
                    s.put(x, y, "W" if bright else "B3")   # condensation
            sx = mx + 13 + int(4 * ((y - top) / 50) ** 2)
            s.put(sx, y, "W")                            # a swoosh down the front
            if bright:
                for x in range(mx + 2, mx + 20):
                    s.glow[(x, y)] = "B3"
        s.rect(mx + 21, top + 6, mx + 25, top + 30, "S2")
        for y in range(top + 8, top + 28, 4):
            s.emit(mx + 23, y, "B3", "B3")
        s.rect(mx + 5, s.floor - 7, mx + 16, s.floor - 4, "K")
    s.pool(x0 + 165, s.floor - 30, 90, 46, 2.2)


def bunker(s, x0):
    s.ceiling(x0, x0 + SEC, base="N1", seam="R0", speck="N2", panel=60)
    for y in range(s.ceil + 1, s.floor):
        for x in range(x0, x0 + SEC):
            c = "N1" if rnd(x // 9, y // 6) < 0.22 and dither(x, y, 0.22) else "N2"
            if (s.floor - y) % 40 == 0:
                c = "N1"
            s.g[y][x] = c
    # A pilaster with a warm light on it, and a pipe down to a switch box.
    s.rect(x0 + 50, s.ceil + 1, x0 + 90, s.floor - 1, "N3")
    s.rect(x0 + 91, s.ceil + 1, x0 + 92, s.floor - 1, "N1")
    s.tube(x0 + 58, s.floor - 70, 24, glass="D1", bloom="D1", cap="N1")
    s.pool(x0 + 70, s.floor - 70, 70, 60, 2.0)
    for yy in range(s.ceil + 1, s.floor - 60):
        s.put(x0 + 112, yy, "R2")
    s.rect(x0 + 109, s.floor - 60, x0 + 115, s.floor - 52, "R2")
    s.emit(x0 + 112, s.floor - 57, "R4", "X")
    s.plate(x0, x0 + SEC, ramp=("N1", "N2", "N3", "D0"), face=("R0", "N1", "N2"))
    # The way down: an opening in the floor, a ramp sloping down to the right, and a door at its foot.
    hx0, hx1 = x0 + 116, x0 + 202
    run = 52                      # the ramp's length; it drops half a row a column
    land = s.floor + run // 2     # the landing at the foot of the ramp
    for y in range(s.floor, s.h):
        for x in range(hx0, hx1):
            c = "S2" if (x - hx0) % 4 == 0 else "S1"      # the steel wall of the passage below
            if y < s.floor + 3:
                c = "K"                                    # the shadow under the floor's edge
            s.g[y][x] = c
    for x in range(hx0, hx1):
        top = s.floor + min(x - hx0, run) // 2
        for y in range(top, s.h):
            d = y - top
            if d == 0:
                c = "D0" if x - hx0 < run else "N3"
            elif d < 3:
                c = "N3" if (x + 2 * y) % 5 else "N2"        # the ramp's plate
            else:
                c = "N1" if not dither(x, y, min(1.0, (d - 3) / 10)) else "R0"
            s.put(x, y, c)
    s.rect(hx0 - 2, s.floor - 1, hx0 - 1, s.floor + 2, "N3")   # the lip at the top of the ramp
    # The door at the bottom: a steel frame under a hazard lintel, with a lit window.
    dx0, dx1 = hx1 - 18, hx1 - 2
    s.hazard(dx0 - 2, s.floor + 3, dx1 + 1, s.floor + 4, band=2)
    s.rect(dx0 - 2, s.floor + 5, dx1 + 1, land - 1, "S0")
    s.rect(dx0, s.floor + 5, dx1 - 1, land - 1, "S4")
    s.rect(dx0 + 7, s.floor + 5, dx0 + 8, land - 1, "S2")           # where the two leaves meet
    for y in range(s.floor + 8, s.floor + 12):
        for x in (dx0 + 3, dx0 + 4, dx0 + 11, dx0 + 12):
            s.emit(x, y, "B3", "B3")
    s.pool((dx0 + dx1) // 2, s.floor + 10, 30, 14, 1.4, hx0, hx1 - 1)
    # The way out closing at the far right: a blast door coming down.
    bx = x0 + 204
    s.rect(bx, s.ceil + 1, x0 + SEC - 1, s.floor - 26, "S3")
    for y in range(s.ceil + 1, s.floor - 26):
        if y % 8 == 0:
            s.rect(bx, y, x0 + SEC - 1, y, "S2")
    s.hazard(bx, s.floor - 33, x0 + SEC - 1, s.floor - 26)
    s.rect(bx, s.floor - 25, x0 + SEC - 1, s.floor - 1, "K")


DRAW = [red_yard, cargo_bay, shutter_hall, concrete_tunnel, airlock, lift, vending_room, bunker]


def build(h):
    s = Strip(h)
    for i, draw in enumerate(DRAW):
        draw(s, i * SEC)
    for i in range(1, len(DRAW)):
        s.bulkhead(i * SEC)
    return s


# Rendering --------------------------------------------------------------------------------------------------------


def render(s, scale, x0=0, x1=None, sprites=()):
    x1 = s.w if x1 is None else x1
    w = x1 - x0
    img = Image.new("RGB", (w, s.h))
    em = Image.new("RGB", (w, s.h))
    px, ep = img.load(), em.load()
    for y in range(s.h):
        for x in range(x0, x1):
            px[x - x0, y] = RGB[s.g[y][x]]
    for (x, y), c in s.glow.items():
        if x0 <= x < x1:
            ep[x - x0, y] = RGB[c]
    for sprite, sx, sy, palette in sprites:
        for yy, row in enumerate(sprite):
            for xx, ch in enumerate(row):
                if ch != "." and 0 <= sx + xx - x0 < w and 0 <= sy + yy < s.h:
                    px[sx + xx - x0, sy + yy] = palette[ch]
    big = img.resize((w * scale, s.h * scale), Image.NEAREST)
    bloom = em.filter(ImageFilter.GaussianBlur(3)).resize(big.size, Image.BILINEAR).point(lambda v: int(v * 0.9))
    bloom2 = em.filter(ImageFilter.GaussianBlur(1)).resize(big.size, Image.BILINEAR).point(lambda v: int(v * 0.5))
    return ImageChops.add(ImageChops.add(big, bloom), bloom2)


GAME = ["#05060b", "#0a0d18", "#0f1526", "#16223b", "#1f3352", "#2e4a6e", "#4d7396", "#9cc0d6", "#17525e", "#2fa39a",
        "#6fe3c1", "#d6fff0", "#43202a", "#8c3b2a", "#d9772f", "#f5c15a", "#fff1c2", "#5b3a78", "#c2415c", "#1d3b26",
        "#3d7a3a", "#8cc45a"]
GAME_RGB = {k: tuple(int(GAME[i][j:j + 2], 16) for j in (1, 3, 5)) for k, i in zip("01234567tTmwrRoacvxgGl", range(22))}


def first_frame(path, name):
    """The first frame of a human or zombie, read from its TypeScript file."""
    text = open(path).read()
    body = text[text.index(f"  {name}: {{"):]
    block = body[body.index("frames: [") + len("frames: ["):]
    block = block[block.index("[") + 1:block.index("]")]
    return re.findall(r'"([^"]+)"', block)


def label(img, text):
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 8 + 6 * len(text), 14), fill=(5, 6, 11))
    d.text((4, 2), text, fill=(242, 246, 236))
    return img


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
strip = build(180)
render(strip, 1).save(f"{out}/mars_1x.png")
render(strip, 3).save(f"{out}/mars_x3.png")

parts = [label(render(strip, 2, i * SEC, (i + 1) * SEC), f"{i + 1}. {n}") for i, n in enumerate(SECTIONS)]
sheet = Image.new("RGB", (parts[0].width * 2 + 8, parts[0].height * 4 + 24), (5, 6, 11))
for i, p in enumerate(parts):
    sheet.paste(p, ((i % 2) * (p.width + 8), (i // 2) * (p.height + 8)))
sheet.save(f"{out}/mars_sections.png")

# One desktop frame: a human running right through the cargo bay, a zombie behind.
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "web", "pixel")
human = first_frame(os.path.join(root, "humans.ts"), "armoured")
zombie = first_frame(os.path.join(root, "zombies.ts"), "shambler")
feet = strip.floor + 3
render(strip, 3, 0, SEC, [(zombie, 22, feet - len(zombie), GAME_RGB), (human, 96, feet - len(human), GAME_RGB)]) \
    .save(f"{out}/mars_game.png")

# A phone held upright: about 150 columns and twice as many rows. The walls simply go higher.
tall = build(300)
render(tall, 2, 7 * SEC + 40, 7 * SEC + 190, [(human, 7 * SEC + 70, tall.floor + 3 - len(human), GAME_RGB)]) \
    .save(f"{out}/mars_phone.png")

sw = Image.new("RGB", (len(NAMES) * 24, 40), (5, 6, 11))
d = ImageDraw.Draw(sw)
for i, n in enumerate(NAMES):
    d.rectangle((i * 24, 0, i * 24 + 23, 23), fill=RGB[n])
    d.text((i * 24 + 2, 26), n, fill=(242, 246, 236))
sw.save(f"{out}/mars_palette.png")
