# All rights reserved, not under the AGPL: see ASSETS.md.
"""The Mars base: an original side-on backdrop for the sideways run, in eight sections from left to right.

It takes its mood from a ZE Mars escape (cold green-grey steel, a red outdoor yard under a dusty dome, a blue-lit
vending room, a warm bunker at the end), not its layout or textures. The floor is anchored to the bottom and the walls
repeat upward, so the same art fits a short desktop frame or a tall phone one.

Run as `python3 -I mars.py <out dir>`: writes mars_1x.png (the whole strip at game size), mars_x3.png, mars_sections.png
(each section at 2x, with its name), mars_game.png (one desktop frame with a human and a zombie), mars_phone.png (a tall
phone frame), mars_gates.png (the airlock's door and the lift's car as they open and go up), mars_bunker.png (the
bunker's floor door as it slides shut) and mars_palette.png.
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

# The base climbs: up the stairs in the shutter hall to the tunnel and the airlock a floor up, then up in the lift to the
# vending room and the bunker one more. LEVEL rows a floor; the drawing is CLIMB rows taller than a frame, the ground
# floor at the bottom.
LEVEL = 42
UPSTAIRS = 2 * LEVEL                 # the vending room's floor, where the lift goes up to
RAMP_FROM, RAMP_RUN = 20, 80          # in the bunker: the foot of the ramp up into it, and its length
RAMP_UNDER = 8                        # how far up the ramp, under the bunker's floor, its opening starts
RAISE = RAMP_RUN // 2                 # the ramp climbs half a row a column, to the bunker's floor
CLIMB = UPSTAIRS + RAISE
LEVELS = [0, 0, 0, 1, 1, 1, 2, 2]   # each section's floor where it begins, in floors up from the ground
TALL = [0, 0, 1, 0, 0, 1, 0, 0]     # how many more floors high it is
STAIRS_FROM, STAIR_STEP, STAIR_RISE, STAIR_STEPS = 124, 8, 6, 7   # in the shutter hall; the last step is the landing
SHAFT_FROM, SHAFT_TO = 36, 202                                    # the lift's shaft, in its section
DOOR_CX, DOOR_R = 90, 54                                          # the airlock's round door


class Strip:
    def __init__(self, h):
        self.w, self.h = SEC * len(SECTIONS), h
        self.g = [["K"] * self.w for _ in range(h)]
        self.lit = set()   # glowing pixels: (x, y) -> bloom colour
        self.glow = {}
        self.ground = h - 30     # the ground floor's walking surface: feet stand on this row
        self.floor = self.ground # the section being drawn's walking surface (see at)
        self.ceil = 20           # and its ceiling slab's lower edge

    def at(self, i):
        """Section i's floor and ceiling: a floor higher a level up, the ceiling over the top floor it reaches."""
        self.floor = self.ground - LEVEL * LEVELS[i]
        self.ceil = 20 + CLIMB - LEVEL * (LEVELS[i] + TALL[i]) - (RAISE if i == len(SECTIONS) - 1 else 0)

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
        """The ceiling slab, 20 rows deep, and the concrete of the floors above it."""
        slab = self.ceil - 20
        for y in range(0, slab):
            for x in range(x0, x1):
                self.put(x, y, "K" if (slab - y) % 16 == 0 else ("S1" if rnd(x // 3, y // 3) < 0.12 else "S0"))
        for y in range(max(0, slab), self.ceil + 1):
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
        """Diamond plate: the walking surface, then the floor's front edge down to the bottom of the drawing."""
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
    # Two floors high: the ground floor on the left, the stairs, and the landing a floor up on the right.
    s.ceiling(x0, x0 + SEC, panel=60)
    s.corrugated(x0, x0 + SEC)
    s.plate(x0, x0 + SEC)
    # An observation window with a dirty mesh, and a smear on the glass.
    wx0, wx1, wy0, wy1 = x0 + 24, x0 + 88, s.floor - 56, s.floor - 34
    s.rect(wx0 - 2, wy0 - 2, wx1 + 2, wy1 + 2, "S1")
    for y in range(wy0, wy1 + 1):
        for x in range(wx0, wx1 + 1):
            s.put(x, y, "S3" if (x + y) % 5 == 0 or (x - y) % 5 == 0 else "S0")
    for x, y in ((58, 6), (59, 7), (60, 6), (62, 9), (64, 8), (67, 11), (57, 10)):
        s.put(x0 + x, wy0 + y, "X")
    # A trail of blood across the floor, to the foot of the stairs.
    for x in range(x0 + 20, x0 + 110):
        n = rnd(x // 3, 5)
        for y in range(s.floor + 1, s.floor + 2 + int(n * 3 * (1 - abs(x - x0 - 65) / 50))):
            s.put(x, y, "X" if n > 0.25 else "R1")
    # The stairs, climbing to the right: each step a block on the floor, its nose lit.
    start = x0 + STAIRS_FROM
    for i in range(STAIR_STEPS - 1):
        top = s.floor - STAIR_RISE * (i + 1)
        left = start + STAIR_STEP * i
        s.rect(left, top, x0 + SEC - 1, s.floor - 1, "S1")
        s.rect(left, top, x0 + SEC - 1, top, "S4")
        s.rect(left, top + 1, x0 + SEC - 1, top + 1, "S2")
    # The landing, a floor up, and a shutter at the back of it with its switch.
    ground = s.floor
    s.floor = ground - LEVEL
    s.plate(start + STAIR_STEP * (STAIR_STEPS - 1), x0 + SEC)
    s.shutter(x0 + 186, x0 + 220, s.floor - 62, window=True)
    s.switch_box(x0 + 227, s.floor - 50)
    s.floor = ground
    # A ceiling light over the stairs.
    s.rect(x0 + 136, s.ceil + 1, x0 + 164, s.ceil + 2, "S4")
    for x in range(x0 + 138, x0 + 163):
        s.emit(x, s.ceil + 3, "W", "W")
    s.pool(x0 + 150, s.ceil + 4, 90, 70, 2.2, x0, x0 + SEC - 1)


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


def airlock(s, x0, open_=0.0):
    """open_ is how far its door has slid aside, from 0 (shut) to 1 (open)."""
    s.ceiling(x0, x0 + SEC, base="S1", seam="S0", speck="S2")
    s.corrugated(x0, x0 + SEC, ramp=("S1", "S2", "S2", "S3", "S2", "S1"), seam="S0")
    s.plate(x0, x0 + SEC)
    # A mesh grate under the ceiling.
    for y in range(s.ceil + 1, s.ceil + 14):
        for x in range(x0, x0 + SEC):
            if (x + y) % 4 == 0 or (x - y) % 4 == 0:
                s.g[y][x] = "S3"
    # The round door: an octagon of pale steel with a hazard band down it. It slides to the left, into the wall, and the
    # way through behind it is a round passage with a light at its far end.
    r = DOOR_R
    cx = x0 + DOOR_CX
    cy = s.floor - r - 2
    cut = int(r * 0.42)
    by = int(open_ * (2 * r + 4))

    def inside(x, y):
        return abs(x - cx) + abs(y - cy) <= 2 * r - cut

    def edge(x, y):
        dx, dy = abs(x - cx), abs(y - cy)
        return dx + dy > 2 * r - cut - 2 or dx >= r - 1 or dy >= r - 1

    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            if not inside(x, y):
                continue
            src = x + by     # where on the door this is, as it has slid
            if edge(x, y):
                c = "K"
            elif src <= cx + r and inside(src, y):
                if edge(src, y):
                    c = "K"
                elif cx - 22 <= src <= cx - 15 and cy - r + 2 <= y <= cy + r - 2:
                    c = "Y" if ((src + y) // 3) % 2 else "K"
                else:
                    c = "S5" if src < cx - 10 else "S4"
                    if rnd(src // 4, y // 4) < 0.05:
                        c = DOWN[c]
            else:
                dx, dy = abs(x - cx), abs(y - cy)
                q = max(dx / r, dy / r, (dx + dy) / (2 * r - cut))
                c = "S1" if q > 0.8 else "S0" if q > 0.55 else "K" if q > 0.3 else "S2" if q > 0.18 else "S4"
                if q > 0.3 and abs(q - 0.68) < 0.02:
                    c = "S2"     # a rib of the passage
            s.put(x, y, c)
    # A warning lamp over the door, red while it is shut, amber as it moves and blue once it is open.
    s.rect(cx - 5, cy - r - 4, cx + 5, cy - r - 3, "S1")
    lit, rim, bloom = ("W", "B3", "B3") if open_ >= 1 else ("D1", "Y", "Y") if open_ > 0 else ("R4", "R3", "X")
    for y, half in ((cy - r - 8, 2), (cy - r - 7, 3), (cy - r - 6, 4), (cy - r - 5, 4)):
        for x in range(cx - half, cx + half + 1):
            s.emit(x, y, lit if abs(x - cx) < half else rim, bloom)
    # The door's switch, on a pipe before it.
    s.switch_box(x0 + 14, s.floor - 66, pipe_from=s.ceil + 14)
    s.pool(cx, cy - r - 5, 60, 30, 1.6)


def lift(s, x0, up=0.0):
    """up is how far the car has gone up its shaft, from 0 (at the floor the humans come in on) to 1 (a floor up)."""
    # Two floors high: the floor in on the left, the shaft, and the floor out on the right, a floor up.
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
    sx0, sx1 = x0 + SHAFT_FROM, x0 + SHAFT_TO
    ground = s.floor
    s.plate(x0, sx0)
    s.floor = ground - LEVEL
    s.plate(sx1 + 1, x0 + SEC)
    # The shaft: dark, with a rail down each side.
    for y in range(s.ceil + 1, s.h):
        for x in range(sx0, sx1 + 1):
            s.put(x, y, ("S0" if (x - sx0) % 12 == 0 else "S1") if y < ground else "K")
        for x in (sx0 + 2, sx1 - 2):
            s.put(x, y, "S2" if y % 6 else "S4")
    # The car: bright inside, seen through its open doorway, as high as it has gone.
    s.floor = ground - int(up * LEVEL)
    lx0, lx1, ly0 = sx0 + 6, sx1 - 6, s.floor - 92
    for x in (lx0 + 40, lx1 - 40):
        for y in range(s.ceil + 1, ly0 - 10):
            s.put(x, y, "S4")                                # its cables
    s.rect(lx0 - 6, ly0 - 10, lx1 + 6, s.floor + 3, "S2")
    s.rect(lx0 - 6, ly0 - 10, lx1 + 6, ly0 - 7, "S4")   # door track
    s.rect(lx0 - 6, ly0 - 6, lx1 + 6, ly0 - 6, "S5")
    s.rect(lx0 - 6, s.floor + 1, lx1 + 6, s.floor + 3, "S1")   # under the car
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
                    s.put(x, y, "S5")
                    continue
                s.put(x, y, "S4" if (x + 2 * y) % 4 else "S5")     # plate roof
            elif side:
                s.put(x, y, "S5" if dither(x, y, 0.15 + 0.35 * t) else "S6")
            else:
                s.put(x, y, "S6" if dither(x, y, max(0.0, t - 0.55) * 1.4) or rnd(x, y) < 0.015 else "W")
        if y > s.floor - 12:
            for x in range(lx0 + 1, lx1):
                s.put(x, y, "S5" if (x + y) % 3 else "S4")   # the car's floor
    for x in range(lx0, lx1 + 1):
        s.put(x, s.floor, "S5")                              # the car's sill, where its floor is walked on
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
    s.floor = ground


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


def bunker(s, x0, shut=0.3):
    """The bunker the humans hold: a ramp climbs from the vending room, under the bunker's floor, and comes up through
    an opening in it. A horizontal blast door slides across the opening to shut the ramp off from the zombies.
    shut is how far it has slid across, from 0 (in its pocket in the floor, open) to 1 (the opening sealed)."""
    entry = s.floor                       # the vending room's floor, where the ramp starts
    rise, run = RAISE, RAMP_RUN           # the ramp climbs half a row a column
    slab = 8                              # the bunker floor's thickness
    rx0 = x0 + RAMP_FROM
    rx1 = rx0 + run
    top = entry - rise                    # the bunker's floor
    ox0, ox1 = rx0 + RAMP_UNDER, rx1      # the opening: where the ramp is too high to walk under the floor
    s.ceiling(x0, x0 + SEC, base="N1", seam="R0", speck="N2", panel=60)
    for y in range(s.ceil + 1, top):
        for x in range(x0, x0 + SEC):
            c = "N1" if rnd(x // 9, y // 6) < 0.22 and dither(x, y, 0.22) else "N2"
            if (top - y) % 40 == 0:
                c = "N1"
            s.g[y][x] = c
    # Under the bunker's floor: the steel passage the ramp climbs out of.
    for y in range(top, entry):
        for x in range(x0, rx1):
            s.g[y][x] = "S2" if (x - x0) % 4 == 0 else "S1"
    s.plate(x0, rx1, ramp=("N1", "N2", "N3", "D0"), face=("R0", "N1", "N2"))
    for x in range(rx0, rx1):
        surface = entry - (x - rx0 + 1) // 2
        for y in range(surface, entry):
            d = y - surface
            if d == 0:
                c = "D0"
            elif d < 3:
                c = "N3" if (x + 2 * y) % 5 else "N2"        # the ramp's plate
            else:
                c = "N1" if not dither(x, y, min(1.0, (d - 3) / 10)) else "R0"
            s.put(x, y, c)
    # The bunker's floor over the passage, and the shadow under it.
    for y in range(top, top + slab):
        for x in range(x0, ox0):
            d = y - top
            s.g[y][x] = "D0" if d == 0 else ("N3" if d < 3 and (x + 2 * y) % 5 else ("N2" if d < 3 else "N1"))
    s.rect(x0, top + slab, ox0 - 1, top + slab, "K")
    s.rect(ox0 - 1, top, ox0 - 1, top + slab - 1, "N3")              # the opening's edge
    # The bunker's floor past the opening, solid down to the entry's floor.
    s.floor = top
    s.plate(ox1, x0 + SEC, ramp=("N1", "N2", "N3", "D0"), face=("R0", "N1", "N2"))
    s.rect(ox1, top + 9, x0 + SEC - 1, entry - 1, "N1")
    s.rect(ox1, top, ox1, top + slab - 1, "N3")
    # The blast door: a steel slab sliding out of its pocket in the floor, its leading edge striped.
    lead = ox1 - int((ox1 - ox0) * shut)
    if lead < ox1:
        for y in range(top, top + 6):
            for x in range(lead, ox1):
                d = y - top
                s.g[y][x] = "S5" if d == 0 else ("S1" if d == 5 else ("S3" if (x - lead) % 12 else "S2"))
        s.hazard(lead, top + 1, min(ox1 - 1, lead + 5), top + 4, band=2)
        s.rect(lead, top + 6, ox1 - 1, top + 6, "K")                   # its shadow on the ramp
    s.rect(ox1 - 2, top + 1, ox1 + 2, top + 4, "S0")                   # the pocket's mouth
    # A red lamp on the wall over the opening, warning the door is closing.
    lx = (ox0 + ox1) // 2
    s.rect(lx - 4, top - 30, lx + 4, top - 29, "S1")
    for y, half in ((top - 34, 2), (top - 33, 3), (top - 32, 3), (top - 31, 3)):
        for x in range(lx - half, lx + half + 1):
            s.emit(x, y, "R4" if abs(x - lx) < half else "R3", "X")
    s.pool(lx, top - 32, 44, 30, 1.4)
    # Inside: a pilaster with a warm light, a pipe down to a switch box, and the end wall the humans hold against.
    s.rect(x0 + 116, s.ceil + 1, x0 + 152, top - 1, "N3")
    s.rect(x0 + 153, s.ceil + 1, x0 + 154, top - 1, "N1")
    s.tube(x0 + 122, top - 60, 24, glass="D1", bloom="D1", cap="N1")
    s.pool(x0 + 134, top - 60, 70, 60, 2.0)
    for yy in range(s.ceil + 1, top - 50):
        s.put(x0 + 188, yy, "R2")
    s.rect(x0 + 185, top - 50, x0 + 191, top - 42, "R2")
    s.emit(x0 + 188, top - 47, "R4", "X")
    s.rect(x0 + 226, s.ceil + 1, x0 + SEC - 1, top - 1, "N1")
    s.rect(x0 + 226, s.ceil + 1, x0 + 226, top - 1, "N3")
    for y in range(s.ceil + 4, top - 2, 10):
        s.put(x0 + 232, y, "N2")
        s.put(x0 + 236, y, "N2")


DRAW = [red_yard, cargo_bay, shutter_hall, concrete_tunnel, airlock, lift, vending_room, bunker]


def build(h, door=0.0, car=0.0, shut=0.3):
    """The whole base, h rows high; door is how far the airlock's door is open, car how far the lift has gone up and
    shut how far the bunker's blast door has slid across its ramp."""
    s = Strip(h)
    for i, draw in enumerate(DRAW):
        s.at(i)
        if draw is airlock:
            draw(s, i * SEC, door)
        elif draw is lift:
            draw(s, i * SEC, car)
        elif draw is bunker:
            draw(s, i * SEC, shut)
        else:
            draw(s, i * SEC)
    for i in range(1, len(DRAW)):
        s.at(i)
        s.bulkhead(i * SEC)
    s.floor = s.ground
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
strip = build(180 + CLIMB)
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
tall = build(300 + CLIMB)
render(tall, 2, 7 * SEC + 40, 7 * SEC + 190, [(human, 7 * SEC + 150, tall.ground - CLIMB + 3 - len(human), GAME_RGB)]) \
    .save(f"{out}/mars_phone.png")

# The airlock's door and the lift's car, shut and down, half way, and open and up.
steps = [build(180 + CLIMB, k, k) for k in (0.0, 0.5, 1.0)]
gates = [label(render(b, 2, 4 * SEC, 6 * SEC), f"door and car at {k}") for b, k in zip(steps, (0.0, 0.5, 1.0))]
sheet = Image.new("RGB", (gates[0].width, (gates[0].height + 8) * len(gates)), (5, 6, 11))
for i, p in enumerate(gates):
    sheet.paste(p, (0, i * (p.height + 8)))
sheet.save(f"{out}/mars_gates.png")

# The bunker's floor door, open, half way across and shut.
steps = [build(180 + CLIMB, shut=k) for k in (0.0, 0.5, 1.0)]
doors = [label(render(b, 2, 6 * SEC + 160, 8 * SEC), f"floor door at {k}") for b, k in zip(steps, (0.0, 0.5, 1.0))]
sheet = Image.new("RGB", (doors[0].width, (doors[0].height + 8) * len(doors)), (5, 6, 11))
for i, p in enumerate(doors):
    sheet.paste(p, (0, i * (p.height + 8)))
sheet.save(f"{out}/mars_bunker.png")

sw = Image.new("RGB", (len(NAMES) * 24, 40), (5, 6, 11))
d = ImageDraw.Draw(sw)
for i, n in enumerate(NAMES):
    d.rectangle((i * 24, 0, i * 24 + 23, 23), fill=RGB[n])
    d.text((i * 24 + 2, 26), n, fill=(242, 246, 236))
sw.save(f"{out}/mars_palette.png")
