// All rights reserved, not under the AGPL: see ASSETS.md.
/**
 * The Mars base, as design/environments/mars.py draws it: eight sections of 240 columns from left to right, the floor
 * near the bottom and the walls going up to the ceiling at the top. The game makes it at the height of its own frame,
 * so this is that script's drawing, step for step. Change the art there and port the change here;
 * design/environments/check.ts says whether the two still draw the same.
 */

/** The backdrop's colours, after the game's 22. "K" is the game's own void, colour 0. */
type Name = "K" | `S${0 | 1 | 2 | 3 | 4 | 5 | 6}` | "W" | `B${0 | 1 | 2 | 3}` | `R${0 | 1 | 2 | 3 | 4}` | "D0" | "D1" | "N1" | "N2" | "N3" | "C0" | "C1" | "Y" | "X";
export const COLORS: [name: Name, hex: string][] = [
  ["K", "#05060b"],
  ["S0", "#111917"], ["S1", "#1c2624"], ["S2", "#2a3531"], ["S3", "#3b4741"],
  ["S4", "#505d55"], ["S5", "#6c7b6f"], ["S6", "#9cab9c"], ["W", "#f2f6ec"],
  ["B0", "#0a111e"], ["B1", "#182539"], ["B2", "#2d4772"], ["B3", "#76a6dc"],
  ["R0", "#2b150d"], ["R1", "#4d2516"], ["R2", "#723822"], ["R3", "#9a5133"], ["R4", "#c47d50"],
  ["D0", "#e1d0a4"], ["D1", "#f7efcf"],
  ["N1", "#6b5135"], ["N2", "#94744f"], ["N3", "#bc9d6b"],
  ["C0", "#48422a"], ["C1", "#7e7548"],
  ["Y", "#d6b02c"], ["X", "#7e1616"],
];
const { K, S0, S1, S2, S3, S4, S5, S6, W, B0, B1, B2, B3, R0, R1, R2, R3, R4, D0, D1, N1, N2, N3, C0, C1, Y, X } = Object.fromEntries(COLORS.map(([name], i) => [name, i])) as Record<Name, number>;

export const SECTION = 240;
export const SECTIONS = 8;
/** The whole base, before it repeats. */
export const LENGTH = SECTION * SECTIONS;

/**
 * The base climbs: up the stairs in the shutter hall to the tunnel and the airlock one floor up, up in the lift to the
 * vending room one more (`UPSTAIRS`), and up the ramp into the bunker. `LEVEL` rows a floor; a run of the base climbs
 * `CLIMB`, and the next run starts as high as the last ended. The drawing is `CLIMB` rows taller than the frame, the
 * ground floor at the bottom.
 */
export const LEVEL = 42;
export const UPSTAIRS = 2 * LEVEL;
/**
 * The way into the bunker, the last section, in columns from the way in: the foot of the ramp, how long it is (it climbs
 * half a row a column, under the bunker's floor and up through an opening in it), and where a round ends: the humans
 * stop there to hold the bunker, and its floor door slides shut over the ramp behind them. The opening starts `under`
 * columns up the ramp: below that the ramp is under the bunker's floor, low enough to stand on under it.
 */
export const RAMP = { from: 7 * SECTION + 20, run: 80, to: 7 * SECTION + 226, under: 8 };
/** How far the ramp climbs: the bunker's floor is this far above the vending room's. */
export const RAISE = RAMP.run / 2;
export const CLIMB = UPSTAIRS + RAISE;
/** Each section's floor, in floors up from the ground, where it begins, and how many more floors high it is. */
const LEVELS = [0, 0, 0, 1, 1, 1, 2, 2];
const TALL = [0, 0, 1, 0, 0, 1, 0, 0];
/** The stairs in the shutter hall, in columns from the way in: where they start, and each step's depth and height. The last step is the landing. */
export const STAIRS = { from: 2 * SECTION + 124, step: 8, rise: 6, steps: 7 };
/** The lift's shaft, in columns from the way in: its car carries whoever is in it up a floor. */
export const SHAFT = { from: 5 * SECTION + 36, to: 5 * SECTION + 202 };
/**
 * What holds the humans back until it is done, as a ZE map's doors do: once the foremost of them is `trigger` columns
 * from the way in, it waits `wait` seconds and then takes `open` seconds; until it is done none goes past `stop`. Both
 * count to a human's middle. The airlock's door slides open; the lift's car goes up.
 */
export type Gate = { section: number; trigger: number; stop: number; wait: number; open: number };
export const GATES: Gate[] = [
  { section: 4, trigger: 4 * SECTION + 17, stop: 4 * SECTION + 66, wait: 1.6, open: 1.4 },
  { section: 5, trigger: SHAFT.to - 40, stop: SHAFT.to - 34, wait: 0.3, open: 1.8 },
];

/**
 * How many rows above the ground floor the floor is, `local` columns from the way in (within one run of the base).
 * `state` says how far each section's gate has gone: the lift's car is as high as it has gone up.
 */
export function riseAt(local: number, state: (section: number) => number): number {
  if (local < STAIRS.from) return 0;
  if (local < STAIRS.from + (STAIRS.steps - 1) * STAIRS.step) return (div(local - STAIRS.from, STAIRS.step) + 1) * STAIRS.rise;
  if (local < SHAFT.from) return LEVEL;
  if (local <= SHAFT.to) return LEVEL + int(state(5) * LEVEL);
  if (local < RAMP.from) return UPSTAIRS;
  if (local < RAMP.from + RAMP.run) return UPSTAIRS + div(local - RAMP.from + 1, 2);
  return CLIMB;
}

// One step lighter and one step darker, for the light pools and shadows: the first ramp to name a step wins.
const RAMPS = [[K, S0, S1, S2, S3, S4, S5, S6, W], [B0, B1, B2, B3, W], [R0, R1, R2, R3, R4, D0, D1], [N1, N2, N3, D0], [C0, C1, N3]];
const UP = new Map<number, number>();
const DOWN = new Map<number, number>();
for (const ramp of RAMPS) {
  for (let i = 0; i + 1 < ramp.length; i++) {
    if (!UP.has(ramp[i]!)) UP.set(ramp[i]!, ramp[i + 1]!);
    if (!DOWN.has(ramp[i + 1]!)) DOWN.set(ramp[i + 1]!, ramp[i]!);
  }
}
const down = (c: number) => DOWN.get(c) ?? c;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** The game's ordered dither: true for a fraction t of pixels. */
function dither(x: number, y: number, t: number): boolean {
  return t * 16 > BAYER[(y & 3) * 4 + (x & 3)]! + 0.5;
}
/** The script's own hash, which is not quite the game's. */
function rnd(a: number, b: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const div = (a: number, b: number) => Math.floor(a / b);
const int = Math.trunc;

/** What is drawn of one section: its colours by row, and the colour each glowing pixel blooms in, plus one (0 where none). */
export type Drawn = { color: Uint8Array; glow: Uint8Array };

/**
 * The columns from `left` for `w`, `h` rows high, the ground floor's walking surface at row `ground`. What falls outside
 * is not drawn. `floor` and `ceil` are the section being drawn's: see `at`.
 */
class Strip {
  /** The walking surface, and the ceiling slab's lower edge. */
  floor: number;
  ceil = 20;
  readonly color: Uint8Array;
  readonly glow: Uint8Array;
  constructor(
    readonly left: number,
    readonly w: number,
    readonly h: number,
    readonly ground: number,
  ) {
    this.floor = ground;
    this.color = new Uint8Array(w * h);
    this.glow = new Uint8Array(w * h);
  }

  /** Section `i`'s floor and ceiling: a floor higher a level up, the ceiling over the top floor it reaches (the bunker's over its own raised floor). */
  section(i: number) {
    this.floor = this.ground - LEVEL * LEVELS[i]!;
    this.ceil = 20 + CLIMB - LEVEL * (LEVELS[i]! + TALL[i]!) - (i === SECTIONS - 1 ? RAISE : 0);
  }

  private at(x: number, y: number): number {
    const i = x - this.left;
    return i >= 0 && i < this.w && y >= 0 && y < this.h ? y * this.w + i : -1;
  }
  put(x: number, y: number, c: number) {
    const i = this.at(x, y);
    if (i >= 0) this.color[i] = c;
  }
  emit(x: number, y: number, c: number, bloom: number) {
    const i = this.at(x, y);
    if (i < 0) return;
    this.color[i] = c;
    this.glow[i] = bloom + 1;
  }
  /** A glow on a pixel without changing its colour. */
  shine(x: number, y: number, bloom: number) {
    const i = this.at(x, y);
    if (i >= 0) this.glow[i] = bloom + 1;
  }
  shade(x: number, y: number, steps: number) {
    const i = this.at(x, y);
    if (i < 0 || this.glow[i]) return;
    let c = this.color[i]!;
    for (let k = 0; k < Math.abs(steps); k++) c = (steps > 0 ? UP.get(c) : DOWN.get(c)) ?? c;
    this.color[i] = c;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: number) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y1 + 1); y++) for (let x = x0; x <= x1; x++) this.put(x, y, c);
  }
  /** A pool of light: pixels near (cx, cy) step up their ramp, dithered at the edge. */
  pool(cx: number, cy: number, rx: number, ry: number, strength: number, from?: number, to?: number) {
    const x0 = from === undefined ? cx - rx : Math.max(from, cx - rx);
    const x1 = to === undefined ? cx + rx : Math.min(to, cx + rx);
    for (let y = Math.max(0, cy - ry); y < Math.min(this.h, cy + ry + 1); y++) {
      for (let x = x0; x <= x1; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d >= 1) continue;
        const a = strength * (1 - d ** 0.5) ** 1.3;
        const steps = int(a) + (dither(x, y, a - int(a)) ? 1 : 0);
        if (steps) this.shade(x, y, steps);
      }
    }
  }
  /** Darkens a box; with `fade`, the darkening thins out over that many columns on each side. */
  dark(x0: number, y0: number, x1: number, y1: number, steps: number, fade = 0) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y1 + 1); y++) {
      for (let x = x0; x <= x1; x++) {
        const t = fade ? Math.min(1, (x - x0 + 1) / fade, (x1 - x + 1) / fade) : 1;
        if (dither(x, y, t)) this.shade(x, y, -steps);
      }
    }
  }

  // Shared pieces ---------------------------------------------------------------------------------------------------

  /** The ceiling slab, 20 rows deep, and the concrete of the floors above it. */
  ceiling(x0: number, x1: number, base = S2, seam = S1, speck = S3, panel = 48) {
    const slab = this.ceil - 20;
    for (let y = 0; y < slab; y++) {
      for (let x = x0; x < x1; x++) this.put(x, y, (slab - y) % 16 === 0 ? K : rnd(div(x, 3), div(y, 3)) < 0.12 ? S1 : S0);
    }
    for (let y = Math.max(0, slab); y <= this.ceil; y++) {
      for (let x = x0; x < x1; x++) {
        let c = base;
        if (rnd(x, y * 7) < 0.08) c = speck;
        if ((x - x0) % panel === 0 || y === this.ceil - 1) c = seam;
        if (y === this.ceil) c = K;
        this.put(x, y, c);
      }
    }
  }
  corrugated(x0: number, x1: number, ramp = [S2, S3, S3, S3, S3, S2], seam = S1, top = this.ceil + 1) {
    for (let y = top; y < this.floor; y++) {
      const up = this.floor - y;
      for (let x = x0; x < x1; x++) {
        let c = ramp[(x - x0) % ramp.length]!;
        if (up % 44 === 0) c = seam;
        else if (up % 44 === 1) c = down(c);
        else if (rnd(div(x, 3), div(y, 14)) < 0.025 && dither(x, y, 0.5)) c = down(c); // streaks of grime
        this.put(x, y, c);
      }
    }
    // A baseboard.
    this.rect(x0, this.floor - 7, x1 - 1, this.floor - 1, seam);
    this.rect(x0, this.floor - 8, x1 - 1, this.floor - 8, S4);
  }
  /** Diamond plate: the walking surface, then the floor's front edge down to the bottom of the drawing. */
  plate(x0: number, x1: number, [lo, mid, hi, top] = [S1, S3, S4, S5], face = [S0, S1, S2]) {
    for (let y = this.floor; y < this.floor + 9; y++) {
      for (let x = x0; x < x1; x++) {
        let c = mid!;
        const k = (x + (y - this.floor) * 2) % 6;
        if ((y - this.floor) % 3 === 1 && (k === 0 || k === 1)) c = hi!;
        else if ((y - this.floor) % 3 === 2 && (k === 0 || k === 1)) c = lo!;
        if (y === this.floor) c = top!;
        this.put(x, y, c);
      }
    }
    for (let y = this.floor + 9; y < this.h; y++) {
      for (let x = x0; x < x1; x++) {
        let c = y > this.floor + 10 ? face[0]! : face[2]!;
        if (y > this.floor + 10 && (x - x0) % 16 === 4 && (y - this.floor) % 8 === 5) c = face[2]!; // rivets
        this.put(x, y, c);
      }
    }
  }
  tube(x: number, y: number, length: number, glass = W, bloom = W, cap = S4) {
    this.rect(x - 1, y - 1, x + length, y - 1, S1);
    this.put(x - 1, y, cap);
    this.put(x + length, y, cap);
    for (let i = 0; i < length; i++) this.emit(x + i, y, glass, bloom);
  }
  crate(x: number, w: number, h: number, [dark, body, light] = [C0, C1, N3]) {
    const y1 = this.floor - 1;
    const y0 = y1 - h + 1;
    this.rect(x, y0, x + w - 1, y1, body!);
    for (let yy = y0; yy <= y1; yy++) for (const xx of [x, x + 1, x + w - 2, x + w - 1]) this.put(xx, yy, dark!);
    for (let xx = x; xx < x + w; xx++) {
      for (const yy of [y0, y0 + 1, y1 - 1, y1]) this.put(xx, yy, dark!);
      this.put(xx, y0, light!);
    }
    for (let xx = x + 2; xx < x + w - 2; xx++) {
      if ((xx - x) % 6 === 0) for (let yy = y0 + 2; yy < y1 - 1; yy++) this.put(xx, yy, down(body!)); // planks
    }
    for (let xx = x - 1; xx < x + w + 2; xx++) {
      this.shade(xx, this.floor, -2); // contact shadow
      this.shade(xx, this.floor + 1, -1);
    }
  }
  switchBox(x: number, y: number, pipeFrom = this.ceil + 1, button = X) {
    for (let yy = pipeFrom; yy < y; yy++) {
      this.put(x + 2, yy, S1);
      this.put(x + 3, yy, yy % 14 ? S4 : S5); // brackets on the pipe
    }
    this.rect(x, y, x + 5, y + 9, S2);
    this.rect(x, y, x + 5, y, S4);
    for (const yy of [y + 3, y + 6]) {
      this.emit(x + 2, yy, button, X);
      this.put(x + 3, yy, R3);
    }
  }
  shutter(x0: number, x1: number, y0: number, window = false) {
    this.rect(x0 - 3, y0 - 3, x1 + 3, this.floor - 1, S0);
    for (let y = y0; y < this.floor; y++) {
      const c = [S4, S3, S2][(y - y0) % 3]!;
      for (let x = x0; x <= x1; x++) this.put(x, y, c);
    }
    if (!window) return;
    const wy = y0 + div(this.floor - y0, 3);
    this.rect(x0 + 5, wy, x1 - 5, wy + 7, S1);
    for (let y = wy + 1; y < wy + 7; y++) for (let x = x0 + 6; x < x1 - 5; x++) this.put(x, y, (x + y) % 4 === 0 || (x - y) % 4 === 0 ? S3 : S0);
  }
  vent(x: number, y: number, w: number, h: number) {
    this.rect(x, y, x + w - 1, y + h - 1, S5);
    for (let yy = y + 1; yy < y + h - 1; yy++) this.rect(x + 1, yy, x + w - 2, yy, yy % 2 ? W : S2);
  }
  hazard(x0: number, y0: number, x1: number, y1: number, band = 3) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.put(x, y, div(x + y, band) % 2 ? Y : K);
  }
  /** The frame between two sections: a steel column with hazard stripes at its foot. */
  bulkhead(x: number) {
    this.rect(x - 5, 0, x + 4, this.floor - 1, S1);
    this.rect(x - 5, 0, x - 5, this.floor - 1, S3);
    this.rect(x + 4, 0, x + 4, this.floor - 1, K);
    for (let y = 6; y < this.floor - 12; y += 12) {
      this.put(x - 2, y, S4);
      this.put(x + 1, y, S4);
    }
    this.hazard(x - 4, this.floor - 12, x + 3, this.floor - 1);
  }
}

// The sections -----------------------------------------------------------------------------------------------------

function cargoBay(s: Strip, x0: number) {
  s.ceiling(x0, x0 + SECTION);
  s.corrugated(x0, x0 + SECTION);
  s.plate(x0, x0 + SECTION);
  // A slatted, rusting vent panel on the left wall.
  for (let y = s.floor - 70; y < s.floor - 8; y++) {
    for (let x = x0 + 6; x < x0 + 40; x++) s.put(x, y, y % 4 < 3 ? [R1, S2, C0, S1][(div(y, 2) + div(x, 17)) % 4]! : S0);
  }
  s.shutter(x0 + 70, x0 + 125, s.floor - 58);
  s.switchBox(x0 + 54, s.floor - 50);
  s.switchBox(x0 + 136, s.floor - 50);
  s.tube(x0 + 160, s.floor - 54, 18);
  s.pool(x0 + 169, s.floor - 54, 46, 40, 2.6);
  s.crate(x0 + 158, 22, 20);
  s.crate(x0 + 196, 28, 18);
}

function redYard(s: Strip, x0: number) {
  const skyBottom = s.floor - 56;
  // The dome overhead: dusty light with a faint grid and smudges.
  for (let y = 0; y < s.floor; y++) {
    for (let x = x0; x < x0 + SECTION; x++) {
      let c = D1;
      if ((x % 16 === 0 || (s.floor - y) % 14 === 0) && dither(x, y, 0.5)) c = D0;
      if (rnd(div(x, 14), div(y, 8)) < 0.16 && dither(x, y, 0.4 * rnd(div(x, 14) + 3, div(y, 8)))) c = rnd(div(x, 14), div(y, 8) + 1) < 0.3 ? N3 : D0;
      s.put(x, y, c);
    }
  }
  // A far ridge on the right, rising out of shot.
  for (let x = x0 + 130; x < x0 + SECTION; x++) {
    const top = skyBottom - int((x - x0 - 130) * 0.55) - int(4 * rnd(div(x, 6), 1));
    for (let y = Math.max(0, top); y < s.floor; y++) s.put(x, y, y - top > 6 && dither(x, y, 0.25 + 0.2 * rnd(div(x, 9), div(y, 7))) ? R1 : R2);
    s.put(x, top, R3);
    s.put(x, top + 1, x % 2 ? R3 : R2);
  }
  // A distant scaffold platform.
  s.rect(x0 + 96, skyBottom - 14, x0 + 150, skyBottom - 12, R3);
  s.rect(x0 + 98, skyBottom - 22, x0 + 100, skyBottom - 1, R3);
  s.rect(x0 + 146, skyBottom - 22, x0 + 148, skyBottom - 1, R3);
  s.rect(x0 + 98, skyBottom - 11, x0 + 148, skyBottom - 8, R1);
  // A block of the base on the left, with louvred vents.
  s.rect(x0, skyBottom - 60, x0 + 70, s.floor, R2);
  s.rect(x0 + 70, skyBottom - 60, x0 + 72, s.floor, R1);
  for (const vx of [x0 + 10, x0 + 38]) {
    s.rect(vx, skyBottom - 50, vx + 22, skyBottom - 30, R1);
    for (let y = skyBottom - 49; y < skyBottom - 30; y += 2) s.rect(vx + 1, y, vx + 21, y, R4);
  }
  // The yard wall: lit rust, scratched, and in shadow on the right.
  for (let y = skyBottom; y < s.floor; y++) {
    for (let x = x0; x < x0 + SECTION; x++) {
      let c = R2;
      if (y === skyBottom) c = R4;
      else if (y === skyBottom + 1) c = R3;
      else if (rnd(div(x, 2), div(y, 2)) < 0.07) c = R1;
      s.put(x, y, c);
    }
  }
  for (let k = 0; k < 9; k++) {
    const sx = x0 + 18 + k * 25;
    for (let i = 0; i < 8; i++) {
      s.put(sx + div(i, 2), skyBottom + 8 + i, R0);
      s.put(sx + 3 + div(i, 2), skyBottom + 7 + i, R1);
    }
  }
  s.dark(x0 + 170, skyBottom, x0 + SECTION - 1, s.floor - 1, 1, 12);
  // A doorway back into the base on the left, lit inside.
  s.rect(x0 + 4, s.floor - 42, x0 + 34, s.floor - 1, S1);
  s.rect(x0 + 7, s.floor - 39, x0 + 31, s.floor - 1, S2);
  for (let x = x0 + 9; x < x0 + 31; x += 4) s.rect(x, s.floor - 38, x, s.floor - 1, S3);
  s.tube(x0 + 13, s.floor - 34, 12);
  s.plate(x0, x0 + SECTION, [R1, R2, R3, R4], [R0, R1, R2]);
  for (let x = x0; x < x0 + SECTION; x++) {
    if (rnd(div(x, 7), 3) < 0.3) s.shade(x, s.floor + 3 + int(rnd(x, 9) * 4), -1); // boot scuffs
  }
}

function shutterHall(s: Strip, x0: number) {
  // Two floors high: the ground floor on the left, the stairs, and the landing a floor up on the right.
  s.ceiling(x0, x0 + SECTION, S2, S1, S3, 60);
  s.corrugated(x0, x0 + SECTION);
  s.plate(x0, x0 + SECTION);
  // An observation window with a dirty mesh, and a smear on the glass.
  const [wx0, wx1, wy0, wy1] = [x0 + 24, x0 + 88, s.floor - 56, s.floor - 34];
  s.rect(wx0 - 2, wy0 - 2, wx1 + 2, wy1 + 2, S1);
  for (let y = wy0; y <= wy1; y++) for (let x = wx0; x <= wx1; x++) s.put(x, y, (x + y) % 5 === 0 || (x - y) % 5 === 0 ? S3 : S0);
  for (const [x, y] of [[58, 6], [59, 7], [60, 6], [62, 9], [64, 8], [67, 11], [57, 10]] as const) s.put(x0 + x, wy0 + y, X);
  // A trail of blood across the floor, to the foot of the stairs.
  for (let x = x0 + 20; x < x0 + 110; x++) {
    const n = rnd(div(x, 3), 5);
    for (let y = s.floor + 1; y < s.floor + 2 + int(n * 3 * (1 - Math.abs(x - x0 - 65) / 50)); y++) s.put(x, y, n > 0.25 ? X : R1);
  }
  // The stairs, climbing to the right: each step a block on the floor, its nose lit.
  const from = x0 + (STAIRS.from % SECTION);
  for (let i = 0; i < STAIRS.steps - 1; i++) {
    const top = s.floor - STAIRS.rise * (i + 1);
    const left = from + STAIRS.step * i;
    s.rect(left, top, x0 + SECTION - 1, s.floor - 1, S1);
    s.rect(left, top, x0 + SECTION - 1, top, S4);
    s.rect(left, top + 1, x0 + SECTION - 1, top + 1, S2);
  }
  // The landing, a floor up, and a shutter at the back of it with its switch.
  const ground = s.floor;
  s.floor = ground - LEVEL;
  s.plate(from + STAIRS.step * (STAIRS.steps - 1), x0 + SECTION);
  s.shutter(x0 + 186, x0 + 220, s.floor - 62, true);
  s.switchBox(x0 + 227, s.floor - 50);
  s.floor = ground;
  // A ceiling light over the stairs.
  s.rect(x0 + 136, s.ceil + 1, x0 + 164, s.ceil + 2, S4);
  for (let x = x0 + 138; x < x0 + 163; x++) s.emit(x, s.ceil + 3, W, W);
  s.pool(x0 + 150, s.ceil + 4, 90, 70, 2.2, x0, x0 + SECTION - 1);
}

function concreteTunnel(s: Strip, x0: number) {
  s.ceiling(x0, x0 + SECTION, S3, S2, S4, 32);
  s.corrugated(x0, x0 + SECTION);
  s.plate(x0, x0 + SECTION);
  // Pipes along the wall.
  [S5, S3, S1].forEach((c, i) => {
    s.rect(x0, s.floor - 64 + i, x0 + 70, s.floor - 64 + i, c);
    s.rect(x0, s.floor - 60 + i, x0 + 70, s.floor - 60 + i, c);
  });
  // A dark tunnel mouth with steam drifting out of it.
  const [tx0, tx1] = [x0 + 74, x0 + 108];
  for (let y = s.ceil + 6; y < s.floor; y++) for (let x = tx0; x < tx1; x++) s.put(x, y, x - tx0 < 4 ? S1 : S0);
  for (let y = s.floor - 56; y < s.floor - 16; y++) {
    for (let x = tx0 - 16; x < tx1 + 12; x++) {
      const d = ((x - tx0 - 10) / 26) ** 2 + ((y - s.floor + 36 + 0.25 * (x - tx0)) / 12) ** 2;
      if (d < 1 && dither(x, y, (1 - d) * 0.55 * (0.6 + 0.4 * rnd(div(x, 5), div(y, 4))))) s.put(x, y, d > 0.35 ? S5 : S6);
    }
  }
  // A vent above two crates.
  s.vent(x0 + 14, s.floor - 50, 28, 12);
  s.crate(x0 + 10, 22, 16);
  s.crate(x0 + 34, 22, 16);
  s.tube(x0 + 128, s.floor - 58, 16);
  s.pool(x0 + 136, s.floor - 58, 44, 44, 2.6);
  // A heavy beam dropping from the ceiling, and its pillar.
  s.rect(x0 + 160, s.ceil - 2, x0 + SECTION - 1, s.ceil + 12, S1);
  s.rect(x0 + 160, s.ceil + 13, x0 + SECTION - 1, s.ceil + 13, K);
  for (let y = s.ceil + 14; y < s.floor; y++) {
    for (let x = x0 + 172; x < x0 + 192; x++) s.put(x, y, (x - x0) % 3 ? S1 : S2);
    s.put(x0 + 172, y, S4);
  }
  s.dark(x0 + 193, s.ceil + 14, x0 + 206, s.floor - 1, 1, 6);
}

/** The airlock's round door, in columns from the section's start, and its radius. */
const DOOR = { cx: 90, r: 54 };

/** `open` is how far its door has slid aside, from 0 (shut) to 1 (open). */
function airlock(s: Strip, x0: number, open: number) {
  s.ceiling(x0, x0 + SECTION, S1, S0, S2);
  s.corrugated(x0, x0 + SECTION, [S1, S2, S2, S3, S2, S1], S0);
  s.plate(x0, x0 + SECTION);
  // A mesh grate under the ceiling.
  for (let y = s.ceil + 1; y < s.ceil + 14; y++) {
    for (let x = x0; x < x0 + SECTION; x++) if ((x + y) % 4 === 0 || (x - y) % 4 === 0) s.put(x, y, S3);
  }
  // The round door: an octagon of pale steel with a hazard band down it. It slides to the left, into the wall, and
  // the way through behind it is a round passage with a light at its far end.
  const { r } = DOOR;
  const cx = x0 + DOOR.cx;
  const cy = s.floor - r - 2;
  const cut = int(r * 0.42);
  const by = int(open * (2 * r + 4));
  const inside = (x: number, y: number) => Math.abs(x - cx) + Math.abs(y - cy) <= 2 * r - cut;
  const edge = (x: number, y: number) => {
    const [dx, dy] = [Math.abs(x - cx), Math.abs(y - cy)];
    return dx + dy > 2 * r - cut - 2 || dx >= r - 1 || dy >= r - 1;
  };
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!inside(x, y)) continue;
      let c: number;
      const from = x + by; // where on the door this is, as it has slid
      if (edge(x, y)) c = K;
      else if (from <= cx + r && inside(from, y)) {
        if (edge(from, y)) c = K;
        else if (from >= cx - 22 && from <= cx - 15 && y >= cy - r + 2 && y <= cy + r - 2) c = div(from + y, 3) % 2 ? Y : K;
        else {
          c = from < cx - 10 ? S5 : S4;
          if (rnd(div(from, 4), div(y, 4)) < 0.05) c = DOWN.get(c)!;
        }
      } else {
        const [dx, dy] = [Math.abs(x - cx), Math.abs(y - cy)];
        const q = Math.max(dx / r, dy / r, (dx + dy) / (2 * r - cut));
        c = q > 0.8 ? S1 : q > 0.55 ? S0 : q > 0.3 ? K : q > 0.18 ? S2 : S4;
        if (q > 0.3 && Math.abs(q - 0.68) < 0.02) c = S2; // a rib of the passage
      }
      s.put(x, y, c);
    }
  }
  // A warning lamp over the door, red while it is shut, amber as it moves and blue once it is open.
  s.rect(cx - 5, cy - r - 4, cx + 5, cy - r - 3, S1);
  const [lit, rim, bloom] = open >= 1 ? [W, B3, B3] : open > 0 ? [D1, Y, Y] : [R4, R3, X];
  for (const [y, half] of [[cy - r - 8, 2], [cy - r - 7, 3], [cy - r - 6, 4], [cy - r - 5, 4]] as const) {
    for (let x = cx - half; x <= cx + half; x++) s.emit(x, y, Math.abs(x - cx) < half ? lit : rim, bloom);
  }
  // The door's switch, on a pipe before it.
  s.switchBox(x0 + 14, s.floor - 66, s.ceil + 14);
  s.pool(cx, cy - r - 5, 60, 30, 1.6);
}

/** `up` is how far the car has gone up its shaft, from 0 (at the floor the humans come in on) to 1 (a floor up). */
function lift(s: Strip, x0: number, up: number) {
  // Two floors high: the floor in on the left, the shaft, and the floor out on the right, a floor up.
  s.ceiling(x0, x0 + SECTION, S1, S0, S2);
  // Dark stone around the shaft.
  for (let y = s.ceil + 1; y < s.floor; y++) {
    for (let x = x0; x < x0 + SECTION; x++) {
      let c = S1;
      if ((s.floor - y) % 30 === 0 || (x - x0 + div(s.floor - y, 30) * 20) % 40 === 0) c = S0;
      else if (rnd(div(x, 2), div(y, 2)) < 0.1) c = S2;
      s.put(x, y, c);
    }
  }
  const [sx0, sx1] = [x0 + (SHAFT.from % SECTION), x0 + (SHAFT.to % SECTION)];
  const ground = s.floor;
  s.plate(x0, sx0);
  s.floor = ground - LEVEL;
  s.plate(sx1 + 1, x0 + SECTION);
  // The shaft: dark, with a rail down each side.
  for (let y = s.ceil + 1; y < s.h; y++) {
    for (let x = sx0; x <= sx1; x++) s.put(x, y, y < ground ? (x - sx0) % 12 === 0 ? S0 : S1 : K);
    for (const x of [sx0 + 2, sx1 - 2]) s.put(x, y, y % 6 ? S2 : S4);
  }
  // The car: bright inside, seen through its open doorway, as high as it has gone.
  s.floor = ground - int(up * LEVEL);
  const [lx0, lx1, ly0] = [sx0 + 6, sx1 - 6, s.floor - 92];
  for (const x of [lx0 + 40, lx1 - 40]) for (let y = s.ceil + 1; y < ly0 - 10; y++) s.put(x, y, S4); // its cables
  s.rect(lx0 - 6, ly0 - 10, lx1 + 6, s.floor + 3, S2);
  s.rect(lx0 - 6, ly0 - 10, lx1 + 6, ly0 - 7, S4); // door track
  s.rect(lx0 - 6, ly0 - 6, lx1 + 6, ly0 - 6, S5);
  s.rect(lx0 - 6, s.floor + 1, lx1 + 6, s.floor + 3, S1); // under the car
  s.rect(lx0, ly0, lx1, s.floor - 1, W);
  const [inset, top] = [24, 18];
  for (let y = ly0; y < s.floor; y++) {
    const t = (y - ly0) / Math.max(1, s.floor - ly0);
    for (let x = lx0; x <= lx1; x++) {
      const side = x < lx0 + inset || x > lx1 - inset;
      if (y < ly0 + top) {
        const k = (y - ly0) / top;
        if (x < lx0 + inset * k || x > lx1 - inset * k) s.put(x, y, S5);
        else s.put(x, y, (x + 2 * y) % 4 ? S4 : S5); // plate roof
      } else if (side) s.put(x, y, dither(x, y, 0.15 + 0.35 * t) ? S5 : S6);
      else s.put(x, y, dither(x, y, Math.max(0, t - 0.55) * 1.4) || rnd(x, y) < 0.015 ? S6 : W);
    }
    if (y > s.floor - 12) for (let x = lx0 + 1; x < lx1; x++) s.put(x, y, (x + y) % 3 ? S5 : S4); // the car's floor
  }
  for (let x = lx0; x <= lx1; x++) s.put(x, s.floor, S5); // the car's sill, where its floor is walked on
  for (let x = lx0 + 50; x < lx1 - 50; x++) s.emit(x, ly0 + top - 3, W, W);
  // The call panel: up and down.
  const [px, py] = [lx0 + 30, ly0 + 40];
  s.rect(px, py, px + 6, py + 15, S0);
  const arrows = [
    [2, [[3, 0], [2, 1], [3, 1], [4, 1], [3, 2], [3, 3]]],
    [9, [[3, 0], [3, 1], [2, 2], [3, 2], [4, 2], [3, 3]]],
  ] as const;
  for (const [oy, arrow] of arrows) {
    s.rect(px + 1, py + oy, px + 5, py + oy + 4, B2);
    for (const [ax, ay] of arrow) s.emit(px + ax, py + oy + ay, W, B3);
  }
  s.pool(x0 + 119, s.floor - 2, 110, 20, 1.6);
  s.floor = ground;
}

function vendingRoom(s: Strip, x0: number) {
  s.ceiling(x0, x0 + SECTION, B1, B0, B2);
  for (let y = s.ceil + 1; y < s.floor; y++) {
    for (let x = x0; x < x0 + SECTION; x++) s.put(x, y, (x - x0) % 30 === 0 || (s.floor - y) % 36 === 0 ? S0 : dither(x, y, 0.5) ? S1 : B1);
  }
  s.plate(x0, x0 + SECTION, [B0, B1, B2, B3], [K, B0, B1]);
  s.crate(x0 + 4, 26, 20, [K, S0, S2]);
  // Four drinks machines, one with its light on.
  for (let i = 0; i < 4; i++) {
    const mx = x0 + 96 + i * 30;
    const top = s.floor - 58;
    const bright = i === 2;
    s.rect(mx, top, mx + 27, s.floor - 1, B0);
    s.rect(mx + 2, top + 2, mx + 19, s.floor - 9, bright ? B3 : B2);
    for (let y = top + 2; y < s.floor - 8; y++) {
      for (let x = mx + 2; x < mx + 20; x++) if (rnd(x, y) < 0.05) s.put(x, y, bright ? W : B3); // condensation
      s.put(mx + 13 + int(4 * ((y - top) / 50) ** 2), y, W); // a swoosh down the front
      if (bright) for (let x = mx + 2; x < mx + 20; x++) s.shine(x, y, B3);
    }
    s.rect(mx + 21, top + 6, mx + 25, top + 30, S2);
    for (let y = top + 8; y < top + 28; y += 4) s.emit(mx + 23, y, B3, B3);
    s.rect(mx + 5, s.floor - 7, mx + 16, s.floor - 4, K);
  }
  s.pool(x0 + 165, s.floor - 30, 90, 46, 2.2);
}

/**
 * The bunker the humans hold: the ramp climbs from the vending room, under the bunker's floor, and comes up through an
 * opening in it. A horizontal blast door slides across the opening to shut the ramp off from the zombies: `shut` is how
 * far it has slid, from 0 (in its pocket in the floor, open) to 1 (the opening sealed).
 */
function bunker(s: Strip, x0: number, shut: number) {
  const entry = s.floor; // the vending room's floor, where the ramp starts
  const [rise, run] = [RAISE, RAMP.run];
  const slab = 8; // the bunker floor's thickness
  const rx0 = x0 + (RAMP.from % SECTION);
  const rx1 = rx0 + run;
  const top = entry - rise; // the bunker's floor
  const [ox0, ox1] = [rx0 + RAMP.under, rx1]; // the opening: where the ramp is too high to walk under the floor
  s.ceiling(x0, x0 + SECTION, N1, R0, N2, 60);
  for (let y = s.ceil + 1; y < top; y++) {
    for (let x = x0; x < x0 + SECTION; x++) s.put(x, y, (top - y) % 40 === 0 || (rnd(div(x, 9), div(y, 6)) < 0.22 && dither(x, y, 0.22)) ? N1 : N2);
  }
  // Under the bunker's floor: the steel passage the ramp climbs out of.
  for (let y = top; y < entry; y++) for (let x = x0; x < rx1; x++) s.put(x, y, (x - x0) % 4 === 0 ? S2 : S1);
  s.plate(x0, rx1, [N1, N2, N3, D0], [R0, N1, N2]);
  for (let x = rx0; x < rx1; x++) {
    const surface = entry - div(x - rx0 + 1, 2);
    for (let y = surface; y < entry; y++) {
      const d = y - surface;
      s.put(x, y, d === 0 ? D0 : d < 3 ? ((x + 2 * y) % 5 ? N3 : N2) : dither(x, y, Math.min(1, (d - 3) / 10)) ? R0 : N1);
    }
  }
  // The bunker's floor over the passage, and the shadow under it.
  for (let y = top; y < top + slab; y++) {
    const d = y - top;
    for (let x = x0; x < ox0; x++) s.put(x, y, d === 0 ? D0 : d < 3 && (x + 2 * y) % 5 ? N3 : d < 3 ? N2 : N1);
  }
  s.rect(x0, top + slab, ox0 - 1, top + slab, K);
  s.rect(ox0 - 1, top, ox0 - 1, top + slab - 1, N3); // the opening's edge
  // The bunker's floor past the opening, solid down to the entry's floor.
  s.floor = top;
  s.plate(ox1, x0 + SECTION, [N1, N2, N3, D0], [R0, N1, N2]);
  s.rect(ox1, top + 9, x0 + SECTION - 1, entry - 1, N1);
  s.rect(ox1, top, ox1, top + slab - 1, N3);
  // The blast door: a steel slab sliding out of its pocket in the floor, its leading edge striped.
  const lead = ox1 - int((ox1 - ox0) * shut);
  if (lead < ox1) {
    for (let y = top; y < top + 6; y++) {
      const d = y - top;
      for (let x = lead; x < ox1; x++) s.put(x, y, d === 0 ? S5 : d === 5 ? S1 : (x - lead) % 12 ? S3 : S2);
    }
    s.hazard(lead, top + 1, Math.min(ox1 - 1, lead + 5), top + 4, 2);
    s.rect(lead, top + 6, ox1 - 1, top + 6, K); // its shadow on the ramp
  }
  s.rect(ox1 - 2, top + 1, ox1 + 2, top + 4, S0); // the pocket's mouth
  // A red lamp on the wall over the opening, warning the door is closing.
  const lx = div(ox0 + ox1, 2);
  s.rect(lx - 4, top - 30, lx + 4, top - 29, S1);
  for (const [y, half] of [[top - 34, 2], [top - 33, 3], [top - 32, 3], [top - 31, 3]] as const) {
    for (let x = lx - half; x <= lx + half; x++) s.emit(x, y, Math.abs(x - lx) < half ? R4 : R3, X);
  }
  s.pool(lx, top - 32, 44, 30, 1.4);
  // Inside: a pilaster with a warm light, a pipe down to a switch box, and the end wall the humans hold against.
  s.rect(x0 + 116, s.ceil + 1, x0 + 152, top - 1, N3);
  s.rect(x0 + 153, s.ceil + 1, x0 + 154, top - 1, N1);
  s.tube(x0 + 122, top - 60, 24, D1, D1, N1);
  s.pool(x0 + 134, top - 60, 70, 60, 2.0);
  for (let yy = s.ceil + 1; yy < top - 50; yy++) s.put(x0 + 188, yy, R2);
  s.rect(x0 + 185, top - 50, x0 + 191, top - 42, R2);
  s.emit(x0 + 188, top - 47, R4, X);
  s.rect(x0 + 226, s.ceil + 1, x0 + SECTION - 1, top - 1, N1);
  s.rect(x0 + 226, s.ceil + 1, x0 + 226, top - 1, N3);
  for (let y = s.ceil + 4; y < top - 2; y += 10) {
    s.put(x0 + 232, y, N2);
    s.put(x0 + 236, y, N2);
  }
}

const DRAW: ((s: Strip, x0: number, state: number) => void)[] = [redYard, cargoBay, shutterHall, concreteTunnel, airlock, lift, vendingRoom, bunker];

/**
 * Section `i` (0 to 7), `h` rows high with the ground floor's walking surface at row `ground`, the floors above it
 * `LEVEL` rows apart: in the script's own colours, which `COLORS` lists. It is drawn as the script draws the whole base
 * and cut out, the bulkheads either side included. `state` is how far the section's gate (`GATES`) has gone, from 0 to 1.
 */
export function drawSection(i: number, h: number, ground: number, state = 0): Drawn {
  const x0 = i * SECTION;
  const s = new Strip(x0, SECTION, h, ground);
  s.section(i);
  DRAW[i]!(s, x0, state);
  for (const at of [i, i + 1]) {
    if (at < 1 || at >= SECTIONS) continue;
    s.section(at);
    s.bulkhead(at * SECTION);
  }
  return { color: s.color, glow: s.glow };
}
