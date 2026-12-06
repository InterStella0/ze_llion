import { dayOf, numberOf } from "../../../shared/day";
import { BUTTON_NAMES, type Button } from "../../buttons";
import type { Surface } from "../../sfx";
import type { Frame } from "../frame";
import * as mars from "./mars";

/**
 * A map the dive goes through, one a day: drawn in sections from the way in onwards, left to right, repeating past its
 * last. Each section is drawn at the frame's height with the floor where the divers' floor is.
 */
export type Theme = {
  /** The key of its places in the words (`places`). */
  id: "mars";
  /** Its colours, in order, as "#rrggbb": the first is the game's void, colour 0. */
  colors: string[];
  /** Its name, as a ZE map's. */
  name: string;
  section: number;
  sections: number;
  /**
   * Section `i`, `height` rows high with the ground floor at row `ground`: `climb` rows taller than what is seen of it.
   * `state` is how far the section's gate has gone, from 0 to 1.
   */
  draw: (i: number, height: number, ground: number, state: number) => mars.Drawn;
  /** The ramp up into the bunker a round ends at, in columns from the way in, in the first run of the sections: see `mars.RAMP`. */
  ramp: { from: number; run: number; to: number; under: number };
  /** How many rows a run of the sections climbs: the next run starts as high as the last ended. */
  climb: number;
  /** How many rows above the start of its run the floor is, `local` columns into it, with its gates as `state` says. */
  rise: (local: number, state: (section: number) => number) => number;
  /** What holds the humans back until it is done: see `mars.GATES`. At most one a section. */
  gates: mars.Gate[];
  /**
   * What the floor is made of, for the footsteps on it: from `from` columns into a run of the sections, till the next
   * entry's `from`, in order. The sounds are the game's own (`SURFACES`): a map only names them.
   */
  surfaces: { from: number; surface: Surface }[];
  /**
   * The map's buttons, by name from the game's generic bank (`BUTTON_NAMES`), as a Source map names the sounds it
   * plays: one of `pressed` as each prompt comes up, and one of `denied` as a wrong guess is refused.
   */
  buttons: { pressed: Button[]; denied: Button[] };
};

/** The buttons that refuse: a buzzer, or a lock that will not give. */
export const DENIED: Button[] = ["button2", "button8", "combine_button_locked"];

export const THEMES: Theme[] = [
  {
    id: "mars",
    name: "ze_mars_escape_p",
    colors: mars.COLORS.map(([, hex]) => hex),
    section: mars.SECTION,
    sections: mars.SECTIONS,
    draw: mars.drawSection,
    ramp: mars.RAMP,
    climb: mars.CLIMB,
    rise: mars.riseAt,
    gates: mars.GATES,
    surfaces: [
      { from: 0, surface: "metal" }, // the cargo bay's diamond plate
      { from: mars.SECTION, surface: "dirt" }, // the red yard, open to the sky: Mars dust over its plate
      { from: 2 * mars.SECTION, surface: "metal" }, // the shutter hall
      { from: mars.STAIRS.from, surface: "grate" }, // its open steel stairs
      { from: mars.STAIRS.from + mars.STAIRS.step * (mars.STAIRS.steps - 1), surface: "metal" }, // their landing
      { from: 3 * mars.SECTION, surface: "concrete" }, // the concrete tunnel
      { from: 4 * mars.SECTION, surface: "metal" }, // the airlock
      { from: mars.SHAFT.from, surface: "grate" }, // the lift's car
      { from: mars.SHAFT.to, surface: "metal" },
      { from: 6 * mars.SECTION, surface: "tile" }, // the vending room
      { from: 7 * mars.SECTION, surface: "concrete" }, // the bunker
      { from: mars.RAMP.from, surface: "metal" }, // its ramp
      { from: mars.RAMP.from + mars.RAMP.run, surface: "concrete" }, // its floor
    ],
    // Every button of the bank (button24 is button14 again), the refusing ones kept for wrong guesses.
    buttons: { pressed: BUTTON_NAMES.filter((name) => name !== "button24" && !DENIED.includes(name)), denied: DENIED },
  },
];

/** What the floor is made of `along` columns from the way in: the first entry's before it. */
export function surfaceAt(theme: Theme, along: number): Surface {
  const length = theme.section * theme.sections;
  const local = ((along % length) + length) % length;
  return theme.surfaces.findLast((one) => one.from <= local)?.surface ?? theme.surfaces[0]!.surface;
}

/** How far each gate has gone, by the run of the sections it is in and its section, from 0 to 1. */
export type GateState = (run: number, section: number) => number;
export const SHUT: GateState = () => 0;

/** How many rows above the way in the floor is `along` columns from it: each run of the sections climbs on from the last. */
export function riseAt(theme: Theme, along: number, state: GateState = SHUT): number {
  if (along < 0) return 0;
  const length = theme.section * theme.sections;
  const run = Math.floor(along / length);
  return run * theme.climb + theme.rise(along - run * length, (section) => state(run, section));
}

/** The game's own colours come first: the themes' come after them, each theme's after the one before. */
export const BASE_COLORS = 22;
const bases = new Map<Theme, number>();
THEMES.reduce((at, theme) => (bases.set(theme, at), at + theme.colors.length - 1), BASE_COLORS);
/** Every theme's colours but the first, its void: what the palette adds after the game's 22. */
export const THEME_PALETTE = THEMES.flatMap((theme) => theme.colors.slice(1));

/** The theme of a day: they take turns, a day each, from daily dive #1. */
export function themeOf(day: string): Theme {
  const n = THEMES.length;
  return THEMES[(((numberOf(day) - 1) % n) + n) % n]!;
}

let today: { minute: number; theme: Theme } | null = null;
/** Today's theme, looked at again once a minute, so a session that runs past midnight takes the new day's. */
export function todaysTheme(now = Date.now()): Theme {
  const minute = Math.floor(now / 60_000);
  if (today?.minute !== minute) today = { minute, theme: themeOf(dayOf(now)) };
  return today.theme;
}

/** Sections drawn lately, by theme, section, height and floor: a frame keeps to the same few. */
const drawn = new Map<string, mars.Drawn>();
const KEPT = 64;
/** A gate is drawn in this many steps as it goes. */
const GATE_STEPS = 32;

function section(theme: Theme, i: number, height: number, floor: number, gate: number): mars.Drawn {
  const state = Math.round(Math.min(1, Math.max(0, gate)) * GATE_STEPS) / GATE_STEPS;
  const key = `${theme.id}:${i}:${height}:${floor}:${state}`;
  let got = drawn.get(key);
  if (got) {
    drawn.delete(key);
    drawn.set(key, got);
    return got;
  }
  const own = theme.draw(i, height, floor, state);
  // From the theme's own colours to the palette's.
  const base = bases.get(theme)!;
  const at = (c: number) => (c === 0 ? 0 : base + c - 1);
  got = { color: own.color.map(at), glow: own.glow.map((g) => (g ? at(g - 1) + 1 : 0)) };
  drawn.set(key, got);
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value!);
  return got;
}

/**
 * The theme behind everything: `along(x)` is how far a column of the frame is from the way in, where the theme starts;
 * left of it there is nothing. `floor` is the row the divers' floor is on where the camera is, `rise` rows above the way
 * in (see `riseAt`); `state` is how far its gates have gone. The floor and what is under it block the soft light, as
 * the rock did. Where `behindWords` says words stood last frame, the map is dark, so they can be read over its
 * brightest parts.
 */
export function drawBackdrop(frame: Frame, theme: Theme, along: (x: number) => number, floor: number, behindWords: (x: number, y: number) => boolean, rise = 0, state: GateState = SHUT) {
  const { width: W, height: H } = frame;
  const height = Math.max(H, floor + 30) + theme.climb;
  const length = theme.section * theme.sections;
  for (let x = 0; x < W; x++) {
    const a = along(x);
    if (a < 0) {
      for (let y = 0; y < H; y++) frame.put(x, y, 0);
      continue;
    }
    const run = Math.floor(a / length);
    const wrapped = a - run * length;
    const i = Math.floor(wrapped / theme.section);
    const local = wrapped - i * theme.section;
    const { color, glow } = section(theme, i, height, floor + theme.climb, state(run, i));
    // The drawing's rows, from the frame's: its ground floor is as far under the camera's floor as the camera is above it.
    const shift = theme.climb - rise + run * theme.climb;
    const solid = floor + rise - riseAt(theme, a, state);
    for (let y = 0; y < H; y++) {
      const k = Math.min(height - 1, Math.max(0, y + shift)) * theme.section + local;
      if (behindWords(x, y)) {
        frame.emit = 0;
        frame.block = -1;
        frame.put(x, y, 1);
        continue;
      }
      const bloom = glow[k]!;
      frame.emit = bloom ? 200 : 0;
      frame.block = y >= solid ? 224 : -1;
      frame.put(x, y, color[k]!);
      if (bloom && frame.glowColor[y * W + x]) frame.glowColor[y * W + x] = bloom;
    }
  }
  frame.emit = 0;
  frame.block = -1;
}

/** Where each section of a theme begins, from the way in: `places` names them in the same order. */
export function sectionStart(theme: Theme, n: number): number {
  return n * theme.section;
}
